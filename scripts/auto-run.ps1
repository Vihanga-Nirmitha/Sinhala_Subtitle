# Unattended pipeline: /scan-skill -> /convert-skill -> /upload-skill, one after the other.
# Made for Windows Task Scheduler: never asks questions, logs everything, skips steps with nothing to do.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File C:\Users\PC\Desktop\subs\scripts\auto-run.ps1
#   ... -Criteria "2025 korean series"     scan something specific (default: latest releases)
#   ... -SkipScan / -SkipConvert / -SkipUpload
#
# Priorities (owner's rules):
#   scan    : searchfirst.txt first (site searches that found nothing), then IMDb latest releases (last ~3 months), most-rated first, unless -Criteria says otherwise;
#             theatre-copy movies (even "HD" cam/TC) also get the original WEB/BluRay subtitle when it exists;
#             use ALL remaining free OpenSubtitles downloads
#   convert : NLLB on a Modal cloud T4 GPU (-ModalGpu), this PC's NLLB as fallback (no Google Translate);
#             -LocalOnly converts on this PC only
#   upload  : hosted site first, local dev server (http://localhost:3000) only as fallback
#   posters : every title gets a poster/banner image if one can be found
#
# Logs: C:\Users\PC\Documents\subtitle\auto-run-logs\<yyyy-MM-dd_HHmm>\  (run.log + one log per step)

param(
    [string]$Criteria = "latest",
    [string]$HostSite = "https://www.sinhalasubtitle.com",
    [string]$LocalSite = "http://localhost:3000",
    [string]$NllbModel = "D:\nllb\nllb-1.3B-int8",
    [string]$ModalGpu = "T4",          # GPU for the Modal engine ("" = Modal CPU machines)
    [switch]$SkipScan,
    [switch]$SkipConvert,
    [switch]$SkipUpload,
    [switch]$LocalOnly
)

$ErrorActionPreference = "Continue"
$Repo     = Split-Path -Parent $PSScriptRoot
$Docs     = "C:\Users\PC\Documents\subtitle"
$English  = Join-Path $Docs "english"
$New      = Join-Path $Docs "new"
$LogRoot  = Join-Path $Docs "auto-run-logs"
$RunDir   = Join-Path $LogRoot (Get-Date -Format "yyyy-MM-dd_HHmm")
$RunLog   = Join-Path $RunDir "run.log"
$Skills   = Join-Path $Repo ".claude\skills"
$ProgressLog = Join-Path $LogRoot "convert-progress.log"   # always the latest conversion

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
            "Bash(python -I scripts/translate_subs.py:*)", "Bash(curl.exe -sSfL -o:*)",
            "Bash(ls:*)", "Bash(cat:*)", "Bash(head:*)", "Bash(tail:*)", "Bash(wc:*)", "Bash(find:*)",
            "Bash(grep:*)", "Bash(mkdir:*)", "Bash(unzip:*)", "Bash(tasklist:*)",
        "--disallowedTools", "AskUserQuestion", "PowerShell", "Bash(rm:*)", "Bash(git:*)",
        # No MCP servers: the skills don't use them. (Safeguard: headless runs loaded none as of
        # 2026-12-02, but any server added later would cost tokens on every turn.)
        "--strict-mcp-config",
        # One JSON result at the end: the skill's report plus token usage for the summary.
        "--output-format", "json"
    )
    Write-Log "claude: $skill --auto $arguments  (log: $logFile)"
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
    Write-Log "=== auto-run start (criteria: '$Criteria', host: $HostSite) ==="

    # --- 1. scan ------------------------------------------------------------------
    if ($SkipScan) {
        Write-Log "1/3 scan: skipped (-SkipScan)"
    } else {
        # Searches on the site that found nothing -> searchfirst.txt (plain script, no Claude).
        $code = Invoke-Step (Join-Path $RunDir "search-first.log") "node" @("scripts/search-first.mjs", "export", "--site", $HostSite)
        Write-Log "search-first: exit code $code (list: $(Join-Path $Docs 'searchfirst.txt'))"
        Write-Log "1/3 scan"
        $null = Invoke-Skill "scan-skill" $Criteria ""
    }

    # --- 2. convert (NLLB: Modal cloud GPU first, this PC as fallback) --------------------------------------------
    if ($SkipConvert) {
        Write-Log "2/3 convert: skipped (-SkipConvert)"
    } elseif ((Get-PendingSrt).Count -eq 0) {
        Write-Log "2/3 convert: nothing waiting in $English"
    } elseif (Get-CimInstance Win32_Process -Filter "Name like 'python%'" | Where-Object { $_.CommandLine -match "translate_subs" }) {
        Write-Log "2/3 convert: a translate_subs conversion is already running; skipped"
    } elseif (-not (Test-Path $NllbModel)) {
        Write-Log "2/3 convert: local NLLB model not found at $NllbModel; skipped (Google is not used in auto runs)"
    } else {
        $n = (Get-PendingSrt).Count
        $engines = if ($LocalOnly) { "nllb" } else { "modal,nllb" }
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

            # Host refused some folders (e.g. server error)? Retry what is left on the local site.
            $left = Get-NewFolders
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

    # --- IMDb ratings for published titles (new ones get theirs, old ones are refreshed) ---
    if (-not $SkipUpload -and (Test-Site $HostSite)) {
        $code = Invoke-Step (Join-Path $RunDir "imdb-ratings.log") "node" @("scripts/imdb-ratings.mjs", "backfill", "--site", $HostSite)
        Write-Log "imdb ratings: exit code $code (details in imdb-ratings.log)"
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
