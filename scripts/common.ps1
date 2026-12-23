# Shared settings for the GameLarp scripts. Dot-source it: . (Join-Path $PSScriptRoot "common.ps1")

$JdkVersion = "21.0.13.1+2"
$MavenVersion = "3.9.16"
$MySqlVersion = "8.4.13"
$JdkFolder = "jdk-$JdkVersion"
$MavenFolder = "apache-maven-$MavenVersion"
$MySqlFolder = "mysql-$MySqlVersion-winx64"

$ProjectRoot = Split-Path -Parent $PSScriptRoot
if (-not $Tools) {
    $Tools = if ($env:GAMELARP_TOOLS) { $env:GAMELARP_TOOLS } else { Join-Path $ProjectRoot "..\tools" }
}
$Tools = [IO.Path]::GetFullPath($Tools)

$JavaHome = Join-Path $Tools $JdkFolder
$Java = Join-Path $JavaHome "bin\java.exe"
$Mvn = Join-Path $Tools "$MavenFolder\bin\mvn.cmd"
$MavenRepo = Join-Path $Tools "m2"
$MySqlBin = Join-Path $Tools "$MySqlFolder\bin"
$MySqlData = Join-Path $Tools "mysql-data"
$MySqlLogs = Join-Path $Tools "mysql-logs"
$MySqlIni = Join-Path $Tools "my.ini"
# Client option file with the MySQL root password, so it never appears on a command line.
$RootCnf = Join-Path $Tools "mysql-root.cnf"
# The app's database login, passed to Spring Boot with --spring.config.additional-location.
$DbProperties = Join-Path $Tools "gamelarp-db.properties"

# The newer parts of the site on this computer: switches, keys, where uploads are kept.
$LocalProperties = Join-Path $Tools "gamelarp-local.properties"
$DataDir = Join-Path $Tools "gamelarp-data"
$Backups = Join-Path $Tools "backups"
# On once the database is on Supabase: see README, "Supabase".
$OnSupabase = (Test-Path $LocalProperties) -and (Select-String -Path $LocalProperties -Pattern "^\s*spring\.profiles\.active\s*=.*supabase" -Quiet)

$MySqlPort = 3306
$AppPort = if ($env:PORT) { [int]$env:PORT } else { 8090 }
$AppUrl = "http://localhost:$AppPort"
$Jar = Join-Path $ProjectRoot "backend\target\gamelarp.jar"

function Test-Port([int]$Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $connect = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
        return $connect.AsyncWaitHandle.WaitOne(300) -and $client.Connected
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Write-AsciiFile([string]$Path, [string]$Text) {
    # MySQL option files must not start with a byte-order mark, which Windows PowerShell adds
    # to UTF-8 files, so these files are written as plain ASCII.
    [IO.File]::WriteAllText($Path, $Text, [Text.Encoding]::ASCII)
}

function New-Password {
    $alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
    $bytes = New-Object byte[] 24
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    return -join ($bytes | ForEach-Object { $alphabet[$_ % $alphabet.Length] })
}

# Copies the whole database into a file that mysql.exe can read back (see restore in the docs).
function Backup-Database {
    New-Item -ItemType Directory -Force $Backups | Out-Null
    $file = Join-Path $Backups ("gamelarp-{0}.sql" -f (Get-Date -Format "yyyyMMdd-HHmmss"))
    Invoke-Native {
        & (Join-Path $MySqlBin "mysqldump.exe") "--defaults-extra-file=$RootCnf" --single-transaction --routines --hex-blob `
            --default-character-set=utf8mb4 "--result-file=$file" gamelarp
    }
    if ($LASTEXITCODE -ne 0) {
        Remove-Item $file -ErrorAction SilentlyContinue
        throw "The database could not be copied to $file. Is the disk full?"
    }
    return $file
}

function Test-MySqlReady {
    if (-not (Test-Path $RootCnf)) { return $false }
    # mysqladmin prints to stderr when MySQL is down. With "Stop", Windows PowerShell would turn
    # that into an exception, so errors only continue inside this function.
    $ErrorActionPreference = "Continue"
    try {
        & (Join-Path $MySqlBin "mysqladmin.exe") "--defaults-extra-file=$RootCnf" --connect-timeout=2 ping 2>&1 | Out-Null
        return $LASTEXITCODE -eq 0
    } catch {
        return $false
    }
}

# Runs a program such as npm, mvn or mysql. Their warnings go to stderr, which Windows
# PowerShell would otherwise turn into a script-stopping error when output is redirected.
# Check $LASTEXITCODE afterwards.
function Invoke-Native([scriptblock]$Command) {
    $ErrorActionPreference = "Continue"
    & $Command
}
