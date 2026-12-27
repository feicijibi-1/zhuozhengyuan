# Run from the project root after building and validating both pages.
# Requires PowerShell 7. Existing archives are verified without replacing them.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$pages = @('拙政园漫游-光庭版.html','拙政园漫游-光庭对照.html')
$manifest = '拙政园漫游-光庭版-校验.txt'
$files = $pages + @($manifest,'离线漫游说明.txt')
$zip = Join-Path $PWD '拙政园漫游-光庭版-离线双页.zip'
$checks = foreach($page in $pages){
    $sum = Get-FileHash -Algorithm SHA256 -LiteralPath $page
    $sum.Hash.ToLowerInvariant() + '  ' + $page
}
$contents = ($checks -join "`n") + "`n"
if(Test-Path -LiteralPath $manifest){
    if((Get-Content -Raw -LiteralPath $manifest) -cne $contents){
        throw 'Checksums have changed. Run the light review against the new build first.'
    }
} else {
    Set-Content -LiteralPath $manifest -Value $contents -Encoding utf8NoBOM -NoNewline
}
foreach($item in $files){
    if(!(Test-Path -LiteralPath $item -PathType Leaf)){ throw "Missing $item" }
}
if(!(Test-Path -LiteralPath $zip)){
    $output = [IO.Compression.ZipFile]::Open($zip,[IO.Compression.ZipArchiveMode]::Create,[Text.Encoding]::UTF8)
    try {
        foreach($item in $files){
            $absolute = (Resolve-Path -LiteralPath $item).ProviderPath
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($output,$absolute,$item,[IO.Compression.CompressionLevel]::Optimal)
        }
    } finally { $output.Dispose() }
}
$inputZip = [IO.Compression.ZipFile]::OpenRead($zip)
try {
    if($inputZip.Entries.Count -ne $files.Count){ throw 'Unexpected archive length' }
    foreach($name in $files){
        $entry = $inputZip.GetEntry($name)
        if(!$entry){throw "Archive does not contain $name"}
        $raw = $entry.Open()
        try {
            $fromZip = Get-FileHash -InputStream $raw -Algorithm SHA256
        } finally { $raw.Dispose() }
        $local = Get-FileHash -Algorithm SHA256 -LiteralPath $name
        if($local.Hash -ne $fromZip.Hash){ throw "Content mismatch in $name" }
        Write-Output "$name $($entry.Length) bytes $($fromZip.Hash)"
    }
} finally { $inputZip.Dispose() }
Write-Output "Verified $((Get-Item -LiteralPath $zip).Length) archive bytes"
