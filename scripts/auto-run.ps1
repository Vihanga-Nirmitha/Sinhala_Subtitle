# Unattended pipeline: /scan-skill -> /convert-skill -> /upload-skill, one after the other.
# Made for Windows Task Scheduler: never asks questions, logs everything, skips steps with nothing to do.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File C:\Users\PC\Desktop\subs\scripts\auto-run.ps1
#   ... -Criteria "2025 korean series"     scan something specific (default: latest releases)
#   ... -Limit 3                           downloads per run (default 12; 0 = the whole free allowance)
#   ... -Engine claude | nllb              convert with the Claude translator agent / this PC's NLLB instead of Modal
#   ... -WindowBudget 10.5 -BatchCost 0.40 how much of the Claude plan's 5-hour limit the Claude convert may use
#   ... -SkipScan / -SkipConvert / -SkipUpload
#
# Every Claude step is its own headless "claude -p" process: a brand-new context each time (like /clear),
# nothing carried over from earlier steps or earlier runs, and no session saved to disk
# (--no-session-persistence). The translator agents it launches are fresh too. To keep the context
# (and so the prompt cache that is re-read on every turn) small: no MCP servers, only the tools the
# skills need, medium effort.
#
# Priorities (owner's rules):
#   quota   : when OpenSubtitles and SubDL both have 0 downloads left, the scan (a Claude session) is skipped
#   scan    : searchfirst.txt first (site searches that found nothing), then IMDb 2026 releases only, most-rated first, unless -Criteria says otherwise;
#             theatre-copy movies (even "HD" cam/TC) also get the original WEB/BluRay subtitle when it exists;
#             at most -Limit downloads per run (default 12), OpenSubtitles first, then SubDL
#   convert : NLLB-1.3B (Meta's original) on a Modal cloud T4 GPU (-ModalGpu) by default (-Engine modal),
#             with the same model on this PC as fallback (owner's choice, 2026-12-18);
#             -Engine claude = Claude "translator" agent (Sonnet 5.5, inside the Claude plan), only as many
#             whole files as fit in what is left of the plan's 5-hour limit (see Get-ClaudeBudget);
#             -Engine nllb (or -LocalOnly) = this PC's NLLB only. Never Google Translate.
#   upload  : hosted site first, local dev server (http://localhost:3000) only as fallback
#             folders with new\<film>\HOLD.txt (or a word from scripts\sinhala-blocklist.txt) are held back
#   posters : every title gets a poster/banner image if one can be found
#
# Logs: C:\Users\PC\Documents\subtitle\auto-run-logs\<yyyy-MM-dd_HHmm>\  (run.log + one log per step)
# Download counts: the first run of each day appends the site's total downloads to
#   C:\Users\PC\Documents\subtitle\download-counts.csv  (timestamp,totalDownloads,subtitles)
# Schedule: Task Scheduler task "SinhalaSubs auto-run", every 3 hours.

param(
    [string]$Criteria = "latest",
    [string]$HostSite = "https://www.sinhalasubtitle.com",
    [string]$LocalSite = "http://localhost:3000",
    [string]$NllbModel = "D:\nllb\nllb-1.3B-int8",
    [string]$ModalGpu = "T4",          # GPU for the Modal engine ("" = Modal CPU machines)
    [int]$Limit = 12,                  # max subtitle downloads per run (each movie / episode = 1); 0 = no limit
    [ValidateSet("claude", "modal", "nllb")]
    [string]$Engine = "modal",         # modal = NLLB-1.3B on Modal (+ local fallback); claude = translator agent; nllb = this PC
    # Claude plan's 5-hour limit, in the API-price-equivalent dollars that "claude -p" reports.
    # Measured 2026-12-16: the limit was hit after $10.68 (scan $0.90 + convert $9.78 for 24 batches).
    [double]$WindowBudget = 10.5,
    [double]$BatchCost = 0.40,         # one 250-line batch through the translator agent (~$0.38-0.41 measured)
    [double]$ConvertOverhead = 0.8,    # the convert session itself (collect, export, import, build, checks)
    [switch]$SkipScan,
    [switch]$SkipConvert,
    [switch]$SkipUpload,
    [switch]$LocalOnly
)

$ErrorActionPreference = "Continue"
if ($LocalOnly) { $Engine = "nllb" }   # old switch, same as -Engine nllb
$Repo     = Split-Path -Parent $PSScriptRoot
$Docs     = "C:\Users\PC\Documents\subtitle"
$English  = Join-Path $Docs "english"
$New      = Join-Path $Docs "new"
$LogRoot  = Join-Path $Docs "auto-run-logs"
$RunDir   = Join-Path $LogRoot (Get-Date -Format "yyyy-MM-dd_HHmm")
$RunLog   = Join-Path $RunDir "run.log"
$Skills   = Join-Path $Repo ".claude\skills"
$ProgressLog = Join-Path $LogRoot "convert-progress.log"   # always the latest conversion
$UsageLedger = Join-Path $Docs "claude-usage.csv"          # every Claude step of every run: start,end,step,cost,limitHit

New-Item -ItemType Directory -Force $RunDir | Out-Null
Set-Location $Repo

# UTF-8 everywhere so Sinhala text survives the pipes.
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$env:PYTHONIOENCODING = "utf-8"
$env:PYTHONUTF8 = "1"
# Modal converts on this GPU (scripts/modal_nllb.py reads NLLB_MODAL_GPU): a T4 is ~20-50x faster
# than Modal's CPU machines at about the same price per hour, so the monthly credit lasts far longer.
$env:NLLB_MODAL_GPU = $ModalGpu

function Write-Log([string]$msg) {
    $line = "[{0}] {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $msg
    Write-Host $line
    $line | Out-File -FilePath $RunLog -Append -Encoding utf8
}

# Downloads left today on each source. OsLeft / SdlLeft are $null when unknown (then the scan runs).
# Neither check uses a download: OpenSubtitles has a quota call, SubDL's state is saved by subdl.mjs.
function Get-DownloadQuota {
    $r = [ordered]@{ OsLeft = $null; OsText = "unknown"; SdlLeft = $null; SdlText = "unknown" }
    try {
        $os = (& node scripts/opensubtitles.mjs quota 2>$null | Out-String) | ConvertFrom-Json
        if ($os.ok) {
            $r.OsLeft = [int]$os.remaining_downloads
            $r.OsText = "$($os.remaining_downloads) left (reset in $($os.reset_time))"
        }
    } catch {}
    try {
        $sd = (& node scripts/subdl.mjs quota 2>$null | Out-String) | ConvertFrom-Json
        if ($sd.ok -and $sd.known -and $null -ne $sd.remaining) {
            $r.SdlLeft = [int]$sd.remaining
            $r.SdlText = if ($sd.reset_in) { "$($sd.remaining) left (reset in $($sd.reset_in))" } else { "$($sd.remaining) left" }
        } elseif ($sd.ok) { $r.SdlText = "not known yet" }
    } catch {}
    [pscustomobject]$r
}

# Runs a native command, streams its output to the console and to $logFile, returns the exit code.
function Invoke-Step([string]$logFile, [string]$exe, [string[]]$argList, [string]$mirrorFile = "") {
    "`n>>> $exe $($argList -join ' ')`n" | Out-File -FilePath $logFile -Append -Encoding utf8
    & $exe @argList 2>&1 | ForEach-Object {
        $s = "$_"
        Write-Host $s
        $s | Out-File -FilePath $logFile -Append -Encoding utf8
        if ($mirrorFile) { $s | Out-File -FilePath $mirrorFile -Append -Encoding utf8 }
    }
    return $LASTEXITCODE
}

# Runs one skill headless with Claude Code. No AskUserQuestion: the skill's AUTO mode decides alone.
function Invoke-Skill([string]$skill, [string]$arguments, [string]$extra) {
    $logFile = Join-Path $RunDir "$skill.log"
    $skillFile = Join-Path $Skills "$skill\SKILL.md"
    $prompt = @"
Unattended scheduled run (Windows Task Scheduler). Nobody is watching and nobody can answer questions.
Read $skillFile and follow it exactly in AUTO mode. Its arguments (`$ARGUMENTS) are: --auto $arguments
$extra
Never ask questions or wait for confirmation: apply the AUTO mode rules of the skill, decide, and continue.
Run long commands in the foreground (Bash timeout up to 600000 ms) so they finish before you end.
End with the skill's report.
"@
    $sys = "You are running unattended from a scheduled task. Never ask the user anything; never wait for input. Work in $Repo."
    $argList = @(
        "-p", $prompt,
        "--append-system-prompt", $sys,
        "--permission-mode", "acceptEdits",
        # Only the folders the pipeline works in.
        "--add-dir", $English, $New, (Join-Path $Docs "old"), (Join-Path $Docs "english-done"),
        # Unattended + untrusted input (web pages, downloaded files): only the commands the skills
        # need. Anything else is denied automatically (nobody can approve it), never run.
        "--allowedTools",
            "Read", "Write", "Edit", "Glob", "Grep", "WebSearch", "WebFetch",
            "Bash(node scripts/opensubtitles.mjs:*)", "Bash(node scripts/subdl.mjs:*)", "Bash(node scripts/subtitle-tools.mjs:*)",
            "Bash(node scripts/sync-films.mjs:*)", "Bash(npm run sync-films:*)", "Bash(node scripts/search-first.mjs:*)",
            "Bash(python -I scripts/translate_subs.py:*)", "Bash(python -I scripts/claude_batches.py:*)",
            "Bash(curl.exe -sSfL -o:*)",
            # The convert step launches the "translator" agent (.claude/agents/translator.md).
            "Agent", "Task",
            "Bash(ls:*)", "Bash(cat:*)", "Bash(head:*)", "Bash(tail:*)", "Bash(wc:*)", "Bash(find:*)",
            "Bash(grep:*)", "Bash(mkdir:*)", "Bash(unzip:*)", "Bash(tasklist:*)",
        "--disallowedTools", "AskUserQuestion", "PowerShell", "Bash(rm:*)", "Bash(git:*)",
        # No MCP servers: the skills don't use them. (Safeguard: headless runs loaded none as of
        # 2026-12-02, but any server added later would cost tokens on every turn.)
        "--strict-mcp-config",
        # Fresh, throwaway session every time; nothing to resume, nothing kept on disk.
        "--no-session-persistence",
        # Less thinking per turn: smaller outputs and less context carried from turn to turn.
        "--effort", "medium",
        # One JSON result at the end: the skill's report plus token usage for the summary.
        "--output-format", "json"
    )
    Write-Log "claude: $skill --auto $arguments  (new session, fresh context; log: $logFile)"
    "`n>>> claude $($argList -join ' ')`n" | Out-File -FilePath $logFile -Append -Encoding utf8
    $lines = @(& claude @argList 2>&1 | ForEach-Object { "$_" })
    $code = $LASTEXITCODE
    $jsonLine = $lines | Where-Object { $_.TrimStart().StartsWith("{") } | Select-Object -Last 1
    $lines | Where-Object { $_ -ne $jsonLine } | Out-File -FilePath $logFile -Append -Encoding utf8
    $r = $null
    if ($jsonLine) { try { $r = $jsonLine | ConvertFrom-Json } catch { $r = $null } }
    if ($r) {
        "$($r.result)" | Out-File -FilePath $logFile -Append -Encoding utf8
        Write-Host "$($r.result)"
        $u = $r.usage
        $script:ClaudeUsage += [pscustomobject]@{
            Step       = $skill
            Input      = [long]($u.input_tokens)
            CacheWrite = [long]($u.cache_creation_input_tokens)
            CacheRead  = [long]($u.cache_read_input_tokens)
            Output     = [long]($u.output_tokens)
            Turns      = [int]($r.num_turns)
            Minutes    = [math]::Round([double]($r.duration_ms) / 60000, 1)
            CostUsd    = [math]::Round([double]($r.total_cost_usd), 2)
        }
    } elseif ($jsonLine) {
        $jsonLine | Out-File -FilePath $logFile -Append -Encoding utf8
    }
    # Ledger for the 5-hour budget (Get-ClaudeBudget). A usage-limit message counts as a full window.
    $end = Get-Date
    $cost = if ($r) { [double]($r.total_cost_usd) } else { 0 }
    $mins = if ($r) { [double]($r.duration_ms) / 60000 } else { 0 }
    $hit = [int](($lines -join "`n") -match "hit your .*limit|usage limit")
    if (-not (Test-Path $UsageLedger)) { "start,end,step,cost,limitHit" | Out-File -FilePath $UsageLedger -Encoding utf8 }
    ("{0},{1},{2},{3:F2},{4}" -f $end.AddMinutes(-$mins).ToString("s"), $end.ToString("s"), $skill, $cost, $hit) |
        Out-File -FilePath $UsageLedger -Append -Encoding utf8
    Write-Log "claude: $skill finished with exit code $code"
    return $code
}

# Token summary for every Claude step of this run, in run.log and usage.json.
$script:ClaudeUsage = @()
function Write-UsageSummary {
    if ($script:ClaudeUsage.Count -eq 0) { Write-Log "Claude usage: no Claude steps ran"; return }
    $f = { param($n) "{0:N0}" -f $n }
    Write-Log "=== Claude usage (tokens; cost = API price equivalent, not billed on a Claude plan) ==="
    foreach ($s in $script:ClaudeUsage) {
        Write-Log ("  {0,-14} input {1,8}  cache-write {2,9}  cache-read {3,11}  output {4,8}  turns {5,3}  {6,5} min  `${7:N2}" -f `
            $s.Step, (& $f $s.Input), (& $f $s.CacheWrite), (& $f $s.CacheRead), (& $f $s.Output), $s.Turns, $s.Minutes, $s.CostUsd)
    }
    $sum = { param($p) ($script:ClaudeUsage | Measure-Object $p -Sum).Sum }
    $total = (& $sum Input) + (& $sum CacheWrite) + (& $sum CacheRead) + (& $sum Output)
    Write-Log ("  {0,-14} input {1,8}  cache-write {2,9}  cache-read {3,11}  output {4,8}  all tokens {5}  `${6:N2}" -f `
        "TOTAL", (& $f (& $sum Input)), (& $f (& $sum CacheWrite)), (& $f (& $sum CacheRead)), (& $f (& $sum Output)), (& $f $total), (& $sum CostUsd))
    $script:ClaudeUsage | ConvertTo-Json | Out-File -FilePath (Join-Path $RunDir "usage.json") -Encoding utf8
}

function Test-Site([string]$url) {
    try {
        $r = Invoke-WebRequest -Uri $url -Method Get -UseBasicParsing -TimeoutSec 30
        return ($r.StatusCode -lt 500)
    } catch {
        $resp = $_.Exception.Response
        if ($resp -and [int]$resp.StatusCode -lt 500) { return $true }
        return $false
    }
}

# What is left of the Claude plan's 5-hour limit, from the ledger of this script's Claude steps.
# A window starts with the first step after the previous window ended and lasts 5 hours. Only this
# script's runs are counted: the owner's own Claude sessions in the same window aren't, so the budget
# is kept a little under the measured limit. Returns the number of batches the convert step may do.
function Get-ClaudeBudget {
    $rows = @()
    if (Test-Path $UsageLedger) { $rows = @(Import-Csv $UsageLedger | Sort-Object { [datetime]$_.start }) }
    $winStart = $null; $used = 0.0; $hit = $false
    foreach ($row in $rows) {
        $t = [datetime]$row.start
        if ($null -eq $winStart -or $t -ge $winStart.AddHours(5)) { $winStart = $t; $used = 0.0; $hit = $false }
        $used += [double]$row.cost
        if ($row.limitHit -eq "1") { $hit = $true }
    }
    $now = Get-Date
    if ($null -eq $winStart -or $now -ge $winStart.AddHours(5)) { $winStart = $null; $used = 0.0; $hit = $false }
    $left = if ($hit) { 0.0 } else { [math]::Max(0.0, $WindowBudget - $used) }
    $batches = [int][math]::Floor(($left - $ConvertOverhead) / $BatchCost)
    [pscustomobject]@{
        Used = [math]::Round($used, 2); Left = [math]::Round($left, 2); LimitHit = $hit
        Batches = [math]::Max(0, $batches)
        Resets = if ($winStart) { $winStart.AddHours(5).ToString("HH:mm") } else { "" }
    }
}

function Get-PendingSrt { @(Get-ChildItem -Path $English -Recurse -Filter *.srt -File -ErrorAction SilentlyContinue) }
function Get-NewFolders { @(Get-ChildItem -Path $New -Directory -ErrorAction SilentlyContinue) }

# Folders in new\ that need Claude before uploading: a new title without a usable film.json, or a
# title with no poster image in new\<film>\ or old\<film>\. Everything else is plain sync-films work.
function Get-FoldersNeedingClaude {
    $old = Join-Path $Docs "old"
    @(Get-NewFolders | Where-Object {
        $oldDir = Join-Path $old $_.Name
        $hasImage = {
            param($dir)
            [bool](Get-ChildItem -Path $dir -File -ErrorAction SilentlyContinue |
                Where-Object { $_.Extension -match '^\.(jpe?g|png|webp)$' } | Select-Object -First 1)
        }
        $needsMeta = $false
        if (-not (Test-Path $oldDir)) {
            $metaPath = Join-Path $_.FullName "film.json"
            $needsMeta = $true
            if (Test-Path $metaPath) {
                try {
                    $meta = Get-Content $metaPath -Raw -Encoding UTF8 | ConvertFrom-Json
                    if ($meta.title) { $needsMeta = $false }
                } catch { }
            }
        }
        $needsPoster = -not ((& $hasImage $_.FullName) -or (& $hasImage $oldDir))
        $needsMeta -or $needsPoster
    })
}

# --- single instance --------------------------------------------------------------
$Lock = Join-Path $LogRoot "auto-run.lock"
if (Test-Path $Lock) {
    $oldPid = (Get-Content $Lock -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($oldPid -and (Get-Process -Id $oldPid -ErrorAction SilentlyContinue)) {
        Write-Log "Another auto-run is still running (PID $oldPid). Exiting."
        exit 0
    }
}
$PID | Out-File -FilePath $Lock -Encoding ascii

$devServer = $null
try {
    $limitText = if ($Limit -gt 0) { "limit $Limit" } else { "limit all" }
    Write-Log "=== auto-run start (criteria: '$Criteria', $limitText, convert engine: $Engine, host: $HostSite) ==="

    # --- 0. total downloads on the live site: first run of the day only -------------------
    $countsFile = Join-Path $Docs "download-counts.csv"
    $today = Get-Date -Format "yyyy-MM-dd"
    $countedToday = (Test-Path $countsFile) -and [bool](Select-String -Path $countsFile -Pattern "^$today " -Quiet)
    if ($countedToday) {
        Write-Log "downloads: already saved today in $countsFile; not read again"
    } else { try {
        $stats = Invoke-RestMethod -Uri "$HostSite/api/stats/downloads" -TimeoutSec 30
        if (-not (Test-Path $countsFile)) { "timestamp,totalDownloads,subtitles" | Out-File -FilePath $countsFile -Encoding utf8 }
        "{0},{1},{2}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $stats.totalDownloads, $stats.subtitles |
            Out-File -FilePath $countsFile -Append -Encoding utf8
        Write-Log "downloads: $($stats.totalDownloads) total across $($stats.subtitles) subtitles (saved to $countsFile)"
        # Same data as a script for index.html in that folder: a page opened from disk may load a .js file but not read a .csv.
        # ReadAllText, not Get-Content: PowerShell 5.1 would put Get-Content's file properties into the JSON.
        $csvJson = ConvertTo-Json -InputObject ([System.IO.File]::ReadAllText($countsFile))
        "window.DOWNLOAD_COUNTS_CSV = $csvJson;" | Out-File -FilePath (Join-Path $Docs "download-counts.js") -Encoding utf8
    } catch {
        Write-Log "downloads: could not read $HostSite/api/stats/downloads ($($_.Exception.Message)); the next run tries again"
    } }

    # --- 1. scan ------------------------------------------------------------------
    if ($SkipScan) {
        Write-Log "1/3 scan: skipped (-SkipScan)"
    } else {
        # Searches on the site that found nothing -> searchfirst.txt (plain script, no Claude).
        $code = Invoke-Step (Join-Path $RunDir "search-first.log") "node" @("scripts/search-first.mjs", "export", "--site", $HostSite)
        Write-Log "search-first: exit code $code (list: $(Join-Path $Docs 'searchfirst.txt'))"
        $quota = Get-DownloadQuota
        Write-Log "quota: OpenSubtitles $($quota.OsText), SubDL $($quota.SdlText)"
        if ($quota.OsLeft -eq 0 -and $quota.SdlLeft -eq 0) {
            Write-Log "1/3 scan: skipped, no downloads left on OpenSubtitles or SubDL (no Claude session started)"
        } else {
            Write-Log "1/3 scan"
            # The limit goes into the criteria unless they already name one ("... limit 3").
            $scanArgs = if ($Criteria -match '\blimit\b') { $Criteria } else { "$Criteria $limitText" }
            $null = Invoke-Skill "scan-skill" $scanArgs ""
        }
    }

    # --- 2. convert (default: NLLB-1.3B on Modal; or the Claude translator agent / this PC) --------------------
    if ($SkipConvert) {
        Write-Log "2/3 convert: skipped (-SkipConvert)"
    } elseif ((Get-PendingSrt).Count -eq 0) {
        Write-Log "2/3 convert: nothing waiting in $English"
    } elseif (Get-CimInstance Win32_Process -Filter "Name like 'python%'" | Where-Object { $_.CommandLine -match "translate_subs" }) {
        Write-Log "2/3 convert: a translate_subs conversion is already running; skipped"
    } elseif ($Engine -eq "claude") {
        $n = (Get-PendingSrt).Count
        $b = Get-ClaudeBudget
        $window = if ($b.Resets) { "this 5-hour window: `$$($b.Used) used, `$$($b.Left) of `$$WindowBudget left, resets $($b.Resets)" } else { "new 5-hour window" }
        if ($b.Batches -lt 1) {
            Write-Log "2/3 convert: $n English file(s) waiting, but the Claude plan's 5-hour limit is used up ($window$(if ($b.LimitHit) { ', limit was hit' })); next run"
        } else {
            Write-Log "2/3 convert: $n English file(s) waiting; Claude budget $($b.Batches) batch(es) ($window)"
            $null = Invoke-Skill "convert-skill" "--engine claude --max-batches $($b.Batches)" "Use the Claude method (step 2C) with the translator agent, then the check and report steps. Export with --max-batches $($b.Batches) (what is left of the 5-hour limit): only the files that fit are translated this run, the rest wait. Never use NLLB or Google Translate in this run."
        }
        $left = (Get-PendingSrt).Count
        Write-Log "convert: $left English file(s) still waiting in english\ after the Claude conversion"
    } elseif (-not (Test-Path $NllbModel)) {
        Write-Log "2/3 convert: local NLLB model not found at $NllbModel; skipped (Google is not used in auto runs)"
    } else {
        $n = (Get-PendingSrt).Count
        $engines = if ($Engine -eq "nllb") { "nllb" } else { "modal,nllb" }
        Write-Log "2/3 convert: $n English file(s), NLLB engines $engines ($NllbModel)"
        $convertLog = Join-Path $RunDir "convert.log"
        # Fixed path for watching live progress (scripts\watch-convert.ps1); local python output, no credits.
        "=== convert started $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss'): $n file(s) ===" | Out-File -FilePath $ProgressLog -Encoding utf8
        $code = Invoke-Step $convertLog "python" @("-I", "scripts/translate_subs.py", "--scan", "--engine", $engines, "--nllb-model", $NllbModel) $ProgressLog
        "=== convert finished $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') (exit code $code) ===" | Out-File -FilePath $ProgressLog -Append -Encoding utf8
        Write-Log "convert: translate_subs exit code $code"
        $null = Invoke-Skill "convert-skill" "--check-only" "The conversion already ran with the NLLB model only (Modal cloud GPU and/or this PC); its full output (with the SUMMARY line) is in $convertLog. Do only the check / fix and report steps for the files it converted. Do not run the conversion again and never use Google Translate."
    }

    # --- 3. upload (host first, local fallback) ----------------------------------
    if ($SkipUpload) {
        Write-Log "3/3 upload: skipped (-SkipUpload)"
    } elseif ((Get-NewFolders).Count -eq 0) {
        Write-Log "3/3 upload: nothing waiting in $New"
    } else {
        $site = $null
        if (Test-Site $HostSite) {
            $site = $HostSite
        } else {
            Write-Log "upload: host $HostSite not reachable, trying local $LocalSite"
        }
        if (-not $site) {
            if (-not (Test-Site $LocalSite)) {
                Write-Log "upload: starting local dev server (npm run dev)"
                $devServer = Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "npm run dev" -WorkingDirectory $Repo -WindowStyle Hidden -PassThru
                for ($i = 0; $i -lt 40 -and -not (Test-Site $LocalSite); $i++) { Start-Sleep -Seconds 3 }
            }
            if (Test-Site $LocalSite) { $site = $LocalSite }
        }

        if (-not $site) {
            Write-Log "3/3 upload: neither $HostSite nor $LocalSite is reachable; folders stay in $New for the next run"
        } else {
            Write-Log "3/3 upload to $site"
            # Claude only when a folder needs film.json or a poster; otherwise the script does it all.
            $needClaude = Get-FoldersNeedingClaude
            if ($needClaude.Count -gt 0) {
                Write-Log "upload: $($needClaude.Count) folder(s) need details or a poster ($(($needClaude | ForEach-Object Name) -join ', ')); running upload-skill"
                $null = Invoke-Skill "upload-skill" "--site $site" ""
            } else {
                Write-Log "upload: every folder has film.json and a poster; running sync-films directly (no Claude)"
                $code = Invoke-Step (Join-Path $RunDir "upload.log") "node" @("scripts/sync-films.mjs", "--site", $site)
                Write-Log "upload: sync-films exit code $code (details in upload.log)"
            }

            # Held folders (new\<film>\HOLD.txt: a line to fix first, or a blocked word) are never uploaded.
            $held = @(Get-NewFolders | Where-Object { Test-Path (Join-Path $_.FullName "HOLD.txt") })
            foreach ($h in $held) {
                Write-Log "upload: HELD, not uploaded: $($h.Name) - fix the lines in $(Join-Path $h.FullName 'HOLD.txt'), then delete it"
            }

            # Host refused some folders (e.g. server error)? Retry what is left on the local site.
            $left = @(Get-NewFolders | Where-Object { -not (Test-Path (Join-Path $_.FullName "HOLD.txt")) })
            if ($left.Count -gt 0 -and $site -eq $HostSite) {
                Write-Log "upload: $($left.Count) folder(s) still in new\ after host upload; retrying on local $LocalSite"
                if (-not (Test-Site $LocalSite)) {
                    $devServer = Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "npm run dev" -WorkingDirectory $Repo -WindowStyle Hidden -PassThru
                    for ($i = 0; $i -lt 40 -and -not (Test-Site $LocalSite); $i++) { Start-Sleep -Seconds 3 }
                }
                if (Test-Site $LocalSite) {
                    $code = Invoke-Step (Join-Path $RunDir "upload-local.log") "node" @("scripts/sync-films.mjs", "--site", $LocalSite)
                    Write-Log "upload (local fallback): sync-films exit code $code"
                } else {
                    Write-Log "upload: local site not reachable either; folders stay in $New"
                }
            }
        }
    }

    # --- IMDb ratings for published titles: once a month (each changed rating costs Firestore
    #     writes and rebuilds pages). The month of the last successful update is in $imdbStamp. ---
    $imdbStamp = Join-Path $Docs "imdb-ratings-last.txt"
    $thisMonth = Get-Date -Format "yyyy-MM"
    $lastMonth = if (Test-Path $imdbStamp) { (Get-Content $imdbStamp -TotalCount 1).Trim() } else { "" }
    if ($SkipUpload) {
        # nothing
    } elseif ($lastMonth -eq $thisMonth) {
        Write-Log "imdb ratings: already updated this month ($thisMonth); next update next month"
    } elseif (Test-Site $HostSite) {
        $code = Invoke-Step (Join-Path $RunDir "imdb-ratings.log") "node" @("scripts/imdb-ratings.mjs", "backfill", "--site", $HostSite)
        Write-Log "imdb ratings: monthly update, exit code $code (details in imdb-ratings.log)"
        if ($code -eq 0) { $thisMonth | Out-File -FilePath $imdbStamp -Encoding ascii }
    }

    $left = (Get-NewFolders).Count
    $pending = (Get-PendingSrt).Count
    Write-Log "=== auto-run done: $pending English file(s) still in english\, $left folder(s) still in new\ ==="
} finally {
    Write-UsageSummary
    if ($devServer) {
        Write-Log "stopping the dev server this run started"
        & taskkill.exe /PID $devServer.Id /T /F | Out-Null
    }
    Remove-Item $Lock -Force -ErrorAction SilentlyContinue
}
