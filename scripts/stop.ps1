# Stops GameLarp: the Spring Boot server (if it is running in the background) and MySQL.
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "common.ps1")

# The server: only a java.exe from this project's tools folder that is running gamelarp.jar.
$javaPath = $Java.ToLowerInvariant()
$servers = Get-CimInstance Win32_Process -Filter "Name = 'java.exe'" |
    Where-Object { $_.ExecutablePath -and $_.ExecutablePath.ToLowerInvariant() -eq $javaPath -and $_.CommandLine -like "*gamelarp.jar*" }
foreach ($p in $servers) {
    Write-Host "Stopping the GameLarp server (process $($p.ProcessId))"
    Stop-Process -Id $p.ProcessId -Force
}
if (-not $servers) { Write-Host "The GameLarp server is not running." }

if (Test-MySqlReady) {
    Write-Host "Stopping MySQL"
    Invoke-Native { & (Join-Path $MySqlBin "mysqladmin.exe") "--defaults-extra-file=$RootCnf" shutdown }
    for ($i = 0; $i -lt 40 -and (Test-Port $MySqlPort); $i++) { Start-Sleep -Milliseconds 500 }
} else {
    Write-Host "GameLarp's MySQL is not running."
}
Write-Host "Stopped."
