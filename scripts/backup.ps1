# Copies GameLarp's database and uploads to ..\tools\backups. MySQL has to run (start.cmd).
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "common.ps1")

if ($OnSupabase) { throw "The database is on Supabase, so this can't copy it. README, `"Supabase`", says how to." }
if (-not (Test-MySqlReady)) { throw "GameLarp's MySQL is not running. Run start.cmd first." }
$file = Backup-Database
Write-Host "Database: $file"
if (Test-Path $DataDir) {
    $zip = $file -replace "\.sql$", "-uploads.zip"
    Compress-Archive -Path (Join-Path $DataDir "*") -DestinationPath $zip
    Write-Host "Uploads:  $zip"
}
Write-Host "Keep $LocalProperties as well: it has the key for two-factor logins."
