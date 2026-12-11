<#
  Creates the first APMIS administrator (SaaS administrator + institution administrator).
  Works only while the database has no users. Prompts for every value; the password is read
  as a secure string and is never written to disk or shown on screen.

  Usage (from the repository root):
    powershell -ExecutionPolicy Bypass -File scripts\bootstrap-admin.ps1
    powershell -ExecutionPolicy Bypass -File scripts\bootstrap-admin.ps1 -ApiBase http://localhost:3000 -SecretFile .env
#>
param(
  [string]$ApiBase = "https://apmis.vercel.app",
  [string]$SecretFile = ".env.vercel.local"
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

if (-not (Test-Path $SecretFile)) { throw "Cannot find $SecretFile. Run this from the repository root or pass -SecretFile." }
$secretLine = Get-Content $SecretFile | Where-Object { $_ -match '^APMIS_BOOTSTRAP_SECRET=' } | Select-Object -First 1
if (-not $secretLine) { throw "APMIS_BOOTSTRAP_SECRET is not set in $SecretFile." }
$setupSecret = $secretLine.Substring("APMIS_BOOTSTRAP_SECRET=".Length).Trim().Trim('"')

function Read-Required([string]$prompt, [string]$pattern, [string]$hint) {
  while ($true) {
    $value = (Read-Host $prompt).Trim()
    if ($value -match $pattern) { return $value }
    Write-Host "  $hint" -ForegroundColor Yellow
  }
}

function Convert-SecureToPlain([Security.SecureString]$secure) {
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

Write-Host "Create the first APMIS administrator on $ApiBase" -ForegroundColor Cyan
$institutionName = Read-Required "Institution name (e.g. Example University)" '^.{2,160}$' "Use 2 to 160 characters."
$suggestedSlug = (($institutionName.ToLower() -replace '[^a-z0-9]+', '-').Trim('-'))
$slugInput = (Read-Host "Institution short name for links [$suggestedSlug]").Trim().ToLower()
if (-not $slugInput) { $slugInput = $suggestedSlug }
# -cmatch: PowerShell's -match ignores case, but the API only accepts lowercase.
while ($slugInput -cnotmatch '^[a-z0-9]+(-[a-z0-9]+)*$' -or $slugInput.Length -gt 70) {
  Write-Host "  Use letters, numbers and single hyphens, e.g. futa or example-university (max 70)." -ForegroundColor Yellow
  $slugInput = (Read-Host "Institution short name for links").Trim().ToLower()
}
Write-Host "  Short name: $slugInput"
$fullName = Read-Required "Your full name" '^.{2,120}$' "Use 2 to 120 characters."
$email = Read-Required "Your sign-in email" '^[^@\s]+@[^@\s]+\.[^@\s]+$' "Enter a valid email address."

while ($true) {
  $password = Convert-SecureToPlain (Read-Host "Choose a password (at least 12 characters)" -AsSecureString)
  $confirm = Convert-SecureToPlain (Read-Host "Type the password again" -AsSecureString)
  if ($password -ne $confirm) { Write-Host "  The passwords do not match." -ForegroundColor Yellow; continue }
  if ($password.Length -lt 12 -or $password.Length -gt 128) { Write-Host "  Use 12 to 128 characters." -ForegroundColor Yellow; continue }
  break
}
$confirm = $null

$body = @{ institutionName = $institutionName; institutionSlug = $slugInput; fullName = $fullName; email = $email; password = $password } | ConvertTo-Json -Compress
$password = $null
try {
  $result = Invoke-RestMethod -Method Post -Uri "$ApiBase/api/v1/auth/bootstrap" -ContentType "application/json" -Headers @{ "X-Setup-Secret" = $setupSecret } -Body $body
  $body = $null
  Write-Host ""
  Write-Host "Administrator created: $($result.fullName) <$($result.email)>" -ForegroundColor Green
  Write-Host "Institution: $($result.institution.name) ($($result.institution.slug))"
  Write-Host "Sign in at $ApiBase/login"
} catch {
  $body = $null
  $message = $_.ErrorDetails.Message
  if (-not $message) { $message = $_.Exception.Message }
  Write-Host "Setup failed: $message" -ForegroundColor Red
  exit 1
}
