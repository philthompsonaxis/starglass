# Adds one narrow Windows Firewall rule for Star Glass. "allow-devices.bat remove" takes it away again.
# The Windows app runs this too: -Mode check changes nothing and prints what it found, and -Unattended never asks.
param(
  [ValidateSet('add', 'remove', 'check')][string]$Mode = 'add',
  [ValidateRange(1024, 65535)][int]$Port = 4271,
  [string]$Program = '',
  [switch]$TurnOffBlocks,
  [switch]$Unattended
)
$ErrorActionPreference = 'Stop'
$Name = 'Star Glass (home devices)'

function Find-Blocks {
  # Choosing Cancel when Windows asked about the program leaves a rule that blocks it, and a block always wins.
  if ($Program) { $programs = @($Program) } else {
    $programs = @((Get-Command node -ErrorAction SilentlyContinue).Source, "$env:LOCALAPPDATA\Programs\Star Glass\Star Glass.exe")
  }
  foreach ($p in $programs | Where-Object { $_ }) {
    Get-NetFirewallApplicationFilter -Program $p -ErrorAction SilentlyContinue | Get-NetFirewallRule |
      Where-Object { "$($_.Direction)" -eq 'Inbound' -and "$($_.Action)" -eq 'Block' -and "$($_.Enabled)" -eq 'True' -and "$($_.Profile)" -match 'Private|Any' }
  }
}

if ($Mode -eq 'check') {
  $rule = Get-NetFirewallRule -DisplayName $Name -ErrorAction SilentlyContinue |
    Where-Object { "$($_.Enabled)" -eq 'True' -and "$($_.Action)" -eq 'Allow' } | Select-Object -First 1
  $open = 0
  if ($rule) { $open = [int]($rule | Get-NetFirewallPortFilter).LocalPort }
  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
  ConvertTo-Json -Compress @{ port = $open; blocked = @(Find-Blocks | ForEach-Object { "$($_.DisplayName)" }) }
  exit 0
}

Get-NetFirewallRule -DisplayName $Name -ErrorAction SilentlyContinue | Remove-NetFirewallRule
if ($Mode -eq 'remove') { Write-Host 'Removed. Devices can no longer reach Star Glass through this rule.'; exit 0 }

New-NetFirewallRule -DisplayName $Name -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port -Profile Private -RemoteAddress LocalSubnet | Out-Null
Write-Host "Done. Devices on your home network can now reach Star Glass on port $Port."

$blocked = @(Find-Blocks)
if ($blocked.Count) {
  Write-Host ''
  Write-Host 'Windows also has a rule that blocks Star Glass on private networks:'
  $blocked | ForEach-Object { Write-Host "  $($_.DisplayName) ($($_.Profile))" }
  if ($TurnOffBlocks -or (-not $Unattended -and (Read-Host 'Devices cannot connect while it is on. Turn that rule off? (y/n)') -match '^y')) {
    $blocked | Disable-NetFirewallRule
    Write-Host 'Turned off.'
  }
}
if ($Unattended) { exit 0 }

$public = @(Get-NetConnectionProfile | Where-Object { "$($_.NetworkCategory)" -eq 'Public' })
foreach ($p in $public) {
  Write-Host ''
  Write-Host "Windows treats '$($p.InterfaceAlias)' as a public network, so devices on it stay blocked."
  Write-Host 'If it is your home network: Settings > Network & internet > its properties > Private network.'
}
exit 0
