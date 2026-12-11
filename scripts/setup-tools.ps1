# Downloads the portable Java 21, Maven and MySQL 8.4 that GameLarp runs on into the tools
# folder next to the project. Nothing is installed system-wide and no admin rights are needed:
# deleting the tools folder removes everything. start.ps1 runs this when tools are missing.
#
# Every download is checked against a pinned checksum before it is unpacked.
[CmdletBinding()]
param(
    # Where to put the tools. Default: ..\tools next to the project, or $env:GAMELARP_TOOLS.
    [string]$Tools
)
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "common.ps1")

New-Item -ItemType Directory -Force $Tools | Out-Null

$downloads = @(
    @{
        Name      = "Java 21 (Eclipse Temurin $JdkVersion)"
        Folder    = $JdkFolder
        Urls      = @("https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/OpenJDK21U-jdk_x64_windows_hotspot_21.0.13.1_2.zip")
        Algorithm = "SHA256"
        Hash      = "bbebea1469996b276683c9299c227b294f85c847039c82633218186a4ad4fbf2"
    },
    @{
        Name      = "Apache Maven $MavenVersion"
        Folder    = $MavenFolder
        Urls      = @("https://repo1.maven.org/maven2/org/apache/maven/apache-maven/3.9.16/apache-maven-3.9.16-bin.zip")
        Algorithm = "SHA512"
        Hash      = "ed41650d42485cfc243fad22158caf9cbb5dc408ce7a09ddb94dd42a019de929ca43065bfa450612cf12bf78b5cafa3884b96c090de326ff590448c933454af3"
    },
    @{
        Name      = "MySQL Community Server $MySqlVersion"
        Folder    = $MySqlFolder
        # Oracle moves older releases to the archive once a newer one is out.
        Urls      = @(
            "https://cdn.mysql.com/Downloads/MySQL-8.4/mysql-8.4.13-winx64.zip",
            "https://cdn.mysql.com/archives/mysql-8.4/mysql-8.4.13-winx64.zip"
        )
        Algorithm = "SHA256"
        Hash      = "e9cd98b1d23f122987b1afca26ad942efec5891481103d48ae3cde237fa3ea54"
    }
)

foreach ($d in $downloads) {
    $target = Join-Path $Tools $d.Folder
    if (Test-Path $target) {
        Write-Host "  $($d.Name): already in $target"
        continue
    }
    Write-Host "  Downloading $($d.Name)..."
    $zip = Join-Path $Tools "$($d.Folder).download.zip"
    $ok = $false
    foreach ($url in $d.Urls) {
        Invoke-Native { & curl.exe -sSfL --retry 3 --ssl-revoke-best-effort -o $zip $url }
        if ($LASTEXITCODE -eq 0) { $ok = $true; break }
    }
    if (-not $ok) { throw "Could not download $($d.Name). Check the internet connection and run this again." }

    $actual = (Get-FileHash -Algorithm $d.Algorithm $zip).Hash.ToLowerInvariant()
    if ($actual -ne $d.Hash) {
        Remove-Item $zip -Force
        throw "$($d.Name): the download does not match its published checksum, so it was deleted unused."
    }
    Write-Host "  Checksum OK. Unpacking..."
    Invoke-Native { & "$env:SystemRoot\System32\tar.exe" -xf $zip -C $Tools }
    if ($LASTEXITCODE -ne 0) { throw "Could not unpack $zip" }
    Remove-Item $zip -Force
    if (-not (Test-Path $target)) { throw "$($d.Name) did not unpack to $target" }
}

# MySQL ships ~700 MB of debug symbols (.pdb) that are only useful for debugging MySQL itself.
Get-ChildItem (Join-Path $Tools $MySqlFolder) -Recurse -Filter *.pdb -ErrorAction SilentlyContinue | Remove-Item -Force
Write-Host "  Tools are ready in $Tools"
