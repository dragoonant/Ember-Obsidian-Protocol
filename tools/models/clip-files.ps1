param([Parameter(ValueFromRemainingArguments=$true)][string[]]$Paths)
Add-Type -AssemblyName System.Windows.Forms
$col = New-Object System.Collections.Specialized.StringCollection
foreach ($p in $Paths) {
    $full = (Resolve-Path $p).Path
    [void]$col.Add($full)
}
[System.Windows.Forms.Clipboard]::SetFileDropList($col)
Write-Output ("Clipboard file list loaded (" + $col.Count + " files): " + ($col -join ", "))
