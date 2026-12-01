# Live view of the current (or last) conversion started by auto-run.ps1. Ctrl+C to stop watching;
# the conversion keeps running. Reads a local log file only: no API calls, no credits.
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File C:\Users\PC\Desktop\subs\scripts\watch-convert.ps1

$log = "C:\Users\PC\Documents\subtitle\auto-run-logs\convert-progress.log"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
if (-not (Test-Path $log)) {
    Write-Host "No conversion has run yet ($log not found)."
    exit 0
}
Get-Content -Path $log -Encoding UTF8 -Tail 30 -Wait
