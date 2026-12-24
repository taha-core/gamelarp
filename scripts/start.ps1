# Starts GameLarp: MySQL (portable, in ..\tools), then the Spring Boot server, then opens the site.
# First run: downloads the tools, creates the database and builds the site (a few minutes).
# Later runs only rebuild what changed. Press Ctrl+C to stop the server; MySQL keeps running
# until you run stop.cmd.
[CmdletBinding()]
param(
    [switch]$NoBrowser,
    # Rebuild the site and the server even if nothing changed.
    [switch]$Rebuild,
    # Make this player the first administrator. Only works while there is none.
    [string]$Admin,
    # Fill the still empty database on Supabase with everything from the MySQL on this computer.
    [switch]$CopyToSupabase
)
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "common.ps1")

function Write-Step([string]$Text) { Write-Host "`n== $Text" -ForegroundColor Cyan }

# --- 1. Tools ---------------------------------------------------------------------------------
if (-not ((Test-Path $Java) -and (Test-Path $Mvn) -and (Test-Path (Join-Path $MySqlBin "mysqld.exe")))) {
    Write-Step "Downloading Java, Maven and MySQL into $Tools (one time, about 500 MB)"
    & (Join-Path $PSScriptRoot "setup-tools.ps1") -Tools $Tools
}
$env:JAVA_HOME = $JavaHome

# --- 2. MySQL ---------------------------------------------------------------------------------
if ($CopyToSupabase -and -not $OnSupabase) { throw "Fill in Supabase's lines in $LocalProperties first (README, `"Supabase`")." }
if ($CopyToSupabase -and -not (Test-Path $DbProperties)) { throw "There is no MySQL database on this computer to copy." }
$NeedsMySql = $CopyToSupabase -or -not $OnSupabase
$mysqld = Join-Path $MySqlBin "mysqld.exe"
$mysql = Join-Path $MySqlBin "mysql.exe"

function Start-MySql {
    New-Item -ItemType Directory -Force $MySqlLogs | Out-Null
    Start-Process -FilePath $mysqld -ArgumentList "--defaults-file=`"$MySqlIni`"" -WindowStyle Hidden | Out-Null
    for ($i = 0; $i -lt 60; $i++) {
        if (Test-Port $MySqlPort) { return }
        Start-Sleep -Milliseconds 500
    }
    throw "MySQL did not start. See $MySqlLogs\mysqld.err"
}

if (-not $NeedsMySql) {
    Write-Step "Using the database on Supabase"
} elseif (-not (Test-Path $MySqlData)) {
    Write-Step "Creating the MySQL database (one time)"
    if (Test-Port $MySqlPort) {
        throw "Port $MySqlPort is already used by another program (another MySQL?). Stop it and run this again."
    }
    $base = (Join-Path $Tools $MySqlFolder).Replace("\", "/")
    Write-AsciiFile $MySqlIni @"
# GameLarp's portable MySQL. Listens on this computer only (127.0.0.1).
[mysqld]
basedir=$base
datadir=$($MySqlData.Replace("\", "/"))
port=$MySqlPort
bind-address=127.0.0.1
mysqlx=OFF
character-set-server=utf8mb4
collation-server=utf8mb4_0900_ai_ci
log-error=$($MySqlLogs.Replace("\", "/"))/mysqld.err
innodb_redo_log_capacity=32M
"@
    New-Item -ItemType Directory -Force $MySqlLogs | Out-Null
    Invoke-Native { & $mysqld "--defaults-file=$MySqlIni" --initialize-insecure }
    if ($LASTEXITCODE -ne 0) { throw "MySQL could not create its data folder. See $MySqlLogs\mysqld.err" }
    Start-MySql

    $rootPassword = New-Password
    $appPassword = New-Password
    $sql = @"
ALTER USER 'root'@'localhost' IDENTIFIED BY '$rootPassword';
CREATE DATABASE IF NOT EXISTS gamelarp CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS 'gamelarp'@'localhost' IDENTIFIED BY '$appPassword';
GRANT ALL PRIVILEGES ON gamelarp.* TO 'gamelarp'@'localhost';
"@
    Invoke-Native { $sql | & $mysql --user=root --skip-password --protocol=TCP --port=$MySqlPort }
    if ($LASTEXITCODE -ne 0) { throw "Could not set up the gamelarp database." }

    Write-AsciiFile $RootCnf "# MySQL root login for GameLarp's local database.`r`n[client]`r`nuser=root`r`npassword=$rootPassword`r`nhost=127.0.0.1`r`nport=$MySqlPort`r`n"
    Write-AsciiFile $DbProperties "# GameLarp's login to its local MySQL database (created by scripts\start.ps1).`r`nspring.datasource.username=gamelarp`r`nspring.datasource.password=$appPassword`r`n"
    Write-Host "  Database 'gamelarp' created. Logins saved in $RootCnf and $DbProperties"
} elseif (-not (Test-Path $RootCnf)) {
    throw "The MySQL data folder $MySqlData exists but setup did not finish ($RootCnf is missing). Delete the mysql-data folder and run this again to recreate the database."
} elseif (Test-MySqlReady) {
    Write-Step "MySQL is already running"
} else {
    if (Test-Port $MySqlPort) {
        throw "Port $MySqlPort is used by another program that is not GameLarp's MySQL. Stop it and run this again."
    }
    Write-Step "Starting MySQL"
    Start-MySql
}
for ($i = 0; $NeedsMySql -and -not (Test-MySqlReady); $i++) {
    if ($i -ge 40) { throw "MySQL is not answering. See $MySqlLogs\mysqld.err" }
    Start-Sleep -Milliseconds 500
}

# Switches and keys for this computer. Made once, yours to edit afterwards.
if (-not (Test-Path $LocalProperties)) {
    Write-AsciiFile $LocalProperties @"
# GameLarp on this computer (made by scripts\start.ps1, read on every start). Not part of the project.
# All of the newer parts of the site are on. FEATURE_COMMUNITY=false and so on turns one off.
FEATURES=true
# Test emails, and pictures that were uploaded before they went into the database.
DATA_DIR=$($DataDir.Replace("\", "/"))
# Emails are written to files in DATA_DIR/mail. Nothing is sent.
MAIL_MODE=folder
# Encrypts authenticator secrets. If it changes, players have to set up two-factor login again.
SECRET_KEY=$(New-Password)$(New-Password)

# Keys of other services. Each stays off until its lines are filled in. See docs\gamelarp-expansion.md.
#STEAM_API_KEY=
#DISCORD_CLIENT_ID=
#DISCORD_CLIENT_SECRET=
#EPIC_CLIENT_ID=
#EPIC_CLIENT_SECRET=
#IGDB_CLIENT_ID=
#IGDB_CLIENT_SECRET=
#ITAD_API_KEY=
#PRICE_REGIONS=US,PK

# The database on Supabase instead of this computer. Fill in all four. See README, "Supabase".
#spring.profiles.active=supabase
#DB_URL=jdbc:postgresql://HOST:5432/postgres?sslmode=require
#DB_USERNAME=
#DB_PASSWORD=
"@
}

# A copy of everybody's data before a newer version changes the tables for the first time.
$tables = if ($NeedsMySql) {
    Invoke-Native {
        & $mysql "--defaults-extra-file=$RootCnf" --batch --skip-column-names -e "SELECT table_name FROM information_schema.tables WHERE table_schema = 'gamelarp'"
    }
}
if ($tables -contains "users" -and $tables -notcontains "flyway_schema_history") {
    Write-Step "Copying the database before its first upgrade"
    Write-Host "  Saved as $(Backup-Database)"
}

# --- 3. Build what changed --------------------------------------------------------------------
function Get-Newest([string[]]$Paths) {
    $files = foreach ($p in $Paths) {
        $full = Join-Path $ProjectRoot $p
        if (Test-Path $full -PathType Container) { Get-ChildItem $full -Recurse -File } elseif (Test-Path $full) { Get-Item $full }
    }
    ($files | Measure-Object -Property LastWriteTimeUtc -Maximum).Maximum
}

$siteIndex = Join-Path $ProjectRoot "backend\src\main\resources\static\index.html"
$frontendInputs = @("src", "public", "index.html", "package.json", "vite.config.ts", "tsconfig.json")
if ($Rebuild -or -not (Test-Path $siteIndex) -or (Get-Newest $frontendInputs) -gt (Get-Item $siteIndex).LastWriteTimeUtc) {
    Write-Step "Building the site (React)"
    Push-Location $ProjectRoot
    try {
        if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw "Node.js is needed to build the site. Install it from https://nodejs.org and run this again." }
        if (-not (Test-Path "node_modules")) { Invoke-Native { npm ci --no-audit --no-fund }; if ($LASTEXITCODE -ne 0) { throw "npm ci failed" } }
        Invoke-Native { npm run build }
        if ($LASTEXITCODE -ne 0) { throw "The site build failed (see above)." }
    } finally { Pop-Location }
}

$backendInputs = @("backend\src\main", "backend\pom.xml", "src\data\catalog.json", "src\data\facts.json")
if ($Rebuild -or -not (Test-Path $Jar) -or (Get-Newest $backendInputs) -gt (Get-Item $Jar).LastWriteTimeUtc) {
    Write-Step "Building the server (Spring Boot)"
    if (Test-Port $AppPort) { throw "The server is running on port $AppPort, so it can't be rebuilt now. Stop it (Ctrl+C in its window, or stop.cmd) and run this again." }
    Invoke-Native { & $Mvn -B -q -ntp "-Dmaven.repo.local=$MavenRepo" -DskipTests -f (Join-Path $ProjectRoot "backend\pom.xml") package }
    if ($LASTEXITCODE -ne 0) { throw "The server build failed (see above)." }
}

# --- 4. Run -------------------------------------------------------------------------------------
if (Test-Port $AppPort) {
    Write-Step "Something is already running on $AppUrl"
    Write-Host "  If it is GameLarp, it is ready. Otherwise set another port first, e.g.  set PORT=8095"
    if (-not $NoBrowser) { Start-Process $AppUrl }
    exit 0
}

Write-Step "Starting GameLarp on $AppUrl  (press Ctrl+C to stop)"
Write-Host "  This takes 10 to 60 seconds, depending on how busy the computer is."
$properties = if ($OnSupabase) { $LocalProperties } else { $DbProperties, $LocalProperties }
if ($CopyToSupabase) {
    $login = @{}
    Get-Content $DbProperties | ForEach-Object { if ($_ -match "^spring\.datasource\.(\w+)=(.*)$") { $login[$Matches[1]] = $Matches[2] } }
    $env:COPY_FROM = "jdbc:mysql://127.0.0.1:$MySqlPort/gamelarp?sslMode=DISABLED&allowPublicKeyRetrieval=true&serverTimezone=UTC&characterEncoding=UTF-8"
    $env:COPY_USERNAME = $login["username"]
    $env:COPY_PASSWORD = $login["password"]
}
$propertiesUrl = ($properties | ForEach-Object { "file:" + $_.Replace("\", "/") }) -join ","
if ($Admin) { $env:FIRST_ADMIN = $Admin }
# Only this computer can open the site. To try it from a phone on the same network, set
# GAMELARP_ADDRESS=0.0.0.0 first (Windows will ask whether to allow Java through the firewall).
$address = if ($env:GAMELARP_ADDRESS) { $env:GAMELARP_ADDRESS } else { "127.0.0.1" }
$app = Start-Process -FilePath $Java -NoNewWindow -PassThru -WorkingDirectory (Join-Path $ProjectRoot "backend") -ArgumentList @(
    "-jar", "`"$Jar`"", "--server.port=$AppPort", "--server.address=$address", "`"--spring.config.additional-location=$propertiesUrl`""
)
$null = $app.Handle  # keeps the exit code readable after the server stops
$ready = $false
# Wait up to about 3 minutes for the server, then open the browser. The check uses 127.0.0.1:
# Windows PowerShell tries "localhost" as IPv6 (::1) first, and a refused connection there takes
# about 2 seconds on Windows, which would use up each attempt.
$probeHost = if ($address -eq "0.0.0.0" -or $address -eq "127.0.0.1") { "127.0.0.1" } else { $address }
$probeUrl = "http://${probeHost}:$AppPort"
for ($i = 0; $i -lt 360 -and -not $app.HasExited; $i++) {
    try {
        $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 "$probeUrl/api/games/elden-ring/reviews"
        if ($r.StatusCode -eq 200) { $ready = $true; break }
    } catch { }
    Start-Sleep -Milliseconds 500
}
if ($ready) {
    Write-Host "`n  GameLarp is running: $AppUrl`n" -ForegroundColor Green
    if (-not $NoBrowser) { Start-Process $AppUrl }
}
$app.WaitForExit()
exit $app.ExitCode
