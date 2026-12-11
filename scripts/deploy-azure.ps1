# Puts GameLarp online with Azure Container Apps (see README, "Put it online").
# The GitHub checks publish every tested commit of main to ghcr.io. The first run of this script
# creates the Azure resources; later runs switch the site to the image of a newer commit.
#
#   powershell -ExecutionPolicy Bypass -File scripts\deploy-azure.ps1             # this folder's commit
#   powershell -ExecutionPolicy Bypass -File scripts\deploy-azure.ps1 -Tag <commit id>
#
# Settings and passwords live in ..\tools\azure-deploy.properties, outside the repository.
# Sign in to Azure first:  ..\tools\azure-cli-2.94.1\bin\az.cmd login --use-device-code
# (with AZURE_CONFIG_DIR set to ..\tools\azure-config, as below).
param([string]$Tag = "")

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "common.ps1")

$AzureCli = Join-Path $Tools "azure-cli-2.94.1"
$env:AZURE_CONFIG_DIR = Join-Path $Tools "azure-config"
$env:AZURE_CORE_COLLECT_TELEMETRY = "no"
$env:AZ_INSTALLER = "ZIP"
$SettingsFile = Join-Path $Tools "azure-deploy.properties"

$ResourceGroup = "gamelarp-rg"
$Environment = "gamelarp-env"
$App = "gamelarp"
$AppPort = 8090

# Runs the Azure CLI with its own Python instead of az.cmd: cmd.exe would split arguments at the
# "&" characters in the database address. Never echoes the arguments, which hold passwords.
function Invoke-Az {
    $ErrorActionPreference = "Continue"
    $output = & (Join-Path $AzureCli "python.exe") -IBm azure.cli @args
    if ($LASTEXITCODE -ne 0) { throw "az $($args[0]) $($args[1]) failed (exit code $LASTEXITCODE)." }
    return $output
}

function Test-Az {
    $ErrorActionPreference = "Continue"
    & (Join-Path $AzureCli "python.exe") -IBm azure.cli @args 2>$null | Out-Null
    return $LASTEXITCODE -eq 0
}

function Read-Settings {
    if (-not (Test-Path $SettingsFile)) { throw "Missing $SettingsFile (see README, 'Put it online')." }
    $settings = @{}
    foreach ($line in Get-Content $SettingsFile) {
        if ($line -match '^\s*([A-Z_]+)\s*=\s*(.*?)\s*$') { $settings[$Matches[1]] = $Matches[2].Trim('"', "'") }
    }
    foreach ($key in "TIDB_HOST", "TIDB_USER", "TIDB_PASSWORD", "GHCR_TOKEN", "AZURE_REGION") {
        if (-not $settings[$key]) { throw "Fill in $key in $SettingsFile." }
    }
    return $settings
}

# Asks ghcr.io whether the GitHub checks have published an image for this commit yet.
function Test-Image([string]$Repository, [string]$Tag, [string]$User, [string]$Token) {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $basic = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("${User}:$Token"))
    try {
        $pull = Invoke-RestMethod -UseBasicParsing -Headers @{ Authorization = "Basic $basic" } `
            -Uri "https://ghcr.io/token?scope=repository:${Repository}:pull"
        $accept = "application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json, " +
            "application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.docker.distribution.manifest.v2+json"
        Invoke-WebRequest -UseBasicParsing -Method Head -Uri "https://ghcr.io/v2/$Repository/manifests/$Tag" `
            -Headers @{ Authorization = "Bearer $($pull.token)"; Accept = $accept } | Out-Null
        return $true
    } catch {
        return $false
    }
}

$settings = Read-Settings

# --- Which image ------------------------------------------------------------------------------
$remote = Invoke-Native { git -C $ProjectRoot remote get-url origin }
if ($remote -notmatch 'github\.com[:/]([^/]+)/([^/.]+)') { throw "The git remote is not on GitHub: $remote" }
$owner = $Matches[1]
$repository = "$($Matches[1])/$($Matches[2])".ToLowerInvariant()
$ghcrUser = if ($settings["GHCR_USER"]) { $settings["GHCR_USER"] } else { $owner }
if (-not $Tag) { $Tag = (Invoke-Native { git -C $ProjectRoot rev-parse HEAD }).Trim() }
$image = "ghcr.io/${repository}:$Tag"
if (-not (Test-Image $repository $Tag $ghcrUser $settings["GHCR_TOKEN"])) {
    throw "ghcr.io has no image $image (or the token in $SettingsFile can't read it). Push the commit and " +
        "wait for the GitHub checks to pass, or check GHCR_TOKEN."
}
Write-Host "Image: $image"

# --- Azure ------------------------------------------------------------------------------------
if (-not (Test-Az account show)) {
    throw "Sign in to Azure first: $AzureCli\bin\az.cmd login --use-device-code (with AZURE_CONFIG_DIR=$env:AZURE_CONFIG_DIR)"
}
Write-Host "Subscription: $(Invoke-Az account show --query name -o tsv)"
Invoke-Az config set extension.use_dynamic_install=yes_without_prompt --only-show-errors | Out-Null

if ((Invoke-Az provider show -n Microsoft.App --query registrationState -o tsv) -ne "Registered") {
    Write-Host "Enabling Azure Container Apps for this subscription (a minute or two)..."
    Invoke-Az provider register -n Microsoft.App --wait | Out-Null
}

$region = $settings["AZURE_REGION"]
$dbUrl = "jdbc:mysql://$($settings['TIDB_HOST']):4000/gamelarp?createDatabaseIfNotExist=true" +
    "&sslMode=VERIFY_IDENTITY&serverTimezone=UTC&characterEncoding=UTF-8"
# The same settings render.yaml gives Render: HTTPS behind Azure's proxy, a secure login cookie,
# and a small server (few database connections, recycled before idle ones are dropped).
$envVars = @(
    "PORT=$AppPort",
    "DB_URL=$dbUrl",
    "DB_USERNAME=$($settings['TIDB_USER'])",
    "DB_PASSWORD=secretref:db-password",
    "SERVER_FORWARD_HEADERS_STRATEGY=framework",
    "SERVER_SERVLET_SESSION_COOKIE_SECURE=true",
    "SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE=5",
    "SPRING_DATASOURCE_HIKARI_MAX_LIFETIME=300000",
    "SERVER_TOMCAT_THREADS_MAX=40"
)

if (-not (Test-Az group show -n $ResourceGroup)) {
    Write-Host "Creating resource group $ResourceGroup in $region..."
    Invoke-Az group create -n $ResourceGroup -l $region -o none
}
if (-not (Test-Az containerapp env show -n $Environment -g $ResourceGroup)) {
    Write-Host "Creating the Container Apps environment (a few minutes)..."
    Invoke-Az containerapp env create -n $Environment -g $ResourceGroup -l $region --logs-destination none -o none
}

if (-not (Test-Az containerapp show -n $App -g $ResourceGroup)) {
    Write-Host "Creating the app..."
    # 0.25 CPU and 0.5 GB, always one copy running: it never sleeps. Idle time is billed at
    # Azure's reduced idle rate, mostly covered by the monthly free allowance.
    Invoke-Az containerapp create -n $App -g $ResourceGroup --environment $Environment `
        --image $image --registry-server ghcr.io --registry-username $ghcrUser `
        --registry-password $settings["GHCR_TOKEN"] `
        --ingress external --target-port $AppPort --cpu 0.25 --memory 0.5Gi `
        --min-replicas 1 --max-replicas 1 `
        --secrets "db-password=$($settings['TIDB_PASSWORD'])" --env-vars @envVars -o none
} else {
    Write-Host "Updating the app..."
    Invoke-Az containerapp secret set -n $App -g $ResourceGroup `
        --secrets "db-password=$($settings['TIDB_PASSWORD'])" -o none
    Invoke-Az containerapp registry set -n $App -g $ResourceGroup --server ghcr.io `
        --username $ghcrUser --password $settings["GHCR_TOKEN"] -o none
    Invoke-Az containerapp update -n $App -g $ResourceGroup --image $image --set-env-vars @envVars -o none
}

# --- Wait for it ------------------------------------------------------------------------------
$fqdn = Invoke-Az containerapp show -n $App -g $ResourceGroup --query properties.configuration.ingress.fqdn -o tsv
$url = "https://$fqdn"
Write-Host "Waiting for $url to answer..."
$deadline = (Get-Date).AddMinutes(6)
while ((Get-Date) -lt $deadline) {
    try {
        $me = Invoke-WebRequest -UseBasicParsing -TimeoutSec 15 -Uri "$url/api/auth/me"
        if ($me.StatusCode -eq 200) {
            Write-Host ""
            Write-Host "  GameLarp is online: $url"
            exit 0
        }
    } catch {
        Start-Sleep -Seconds 5
    }
}
throw "The site did not answer within 6 minutes. Logs: az containerapp logs show -n $App -g $ResourceGroup --follow"
