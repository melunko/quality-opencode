param([ValidateSet('read', 'write')][string]$Mode)
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Windows.Forms
$format = 'application/x-opencode-prompt+json'

try {
    if ($Mode -eq 'write') {
        $json = [Console]::In.ReadToEnd()
        $packet = $json | ConvertFrom-Json
        $data = New-Object System.Windows.Forms.DataObject
        $data.SetData([System.Windows.Forms.DataFormats]::UnicodeText, $false, [string]$packet.text)
        $data.SetData($format, $false, $json)
        [System.Windows.Forms.Clipboard]::SetDataObject($data, $true, 10, 30)
        [Console]::Write('true')
    } else {
        $data = [System.Windows.Forms.Clipboard]::GetDataObject()
        if ($null -eq $data -or !$data.GetDataPresent($format, $false)) {
            [Console]::Write('null')
        } else {
            $json = $data.GetData($format, $false)
            if ($json -isnot [string]) { [Console]::Write('null'); exit 0 }
            $packet = $json | ConvertFrom-Json
            $text = $data.GetData([System.Windows.Forms.DataFormats]::UnicodeText, $false)
            if ($text -isnot [string] -or $text -cne $packet.text) { [Console]::Write('null'); exit 0 }
            [Console]::Write($json)
        }
    }
} catch {
    [Console]::Error.Write($_.Exception.Message)
    exit 1
}
