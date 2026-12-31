param([Parameter(Mandatory=$true)][string]$ImagePath)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$full = (Resolve-Path $ImagePath).Path
$img = [System.Drawing.Image]::FromFile($full)
[System.Windows.Forms.Clipboard]::SetImage($img)
$img.Dispose()
Write-Output "Clipboard bitmap loaded: $full"
