param([Parameter(Mandatory)][string]$Directory)
$ErrorActionPreference = 'Stop'
$hashes = @{
    bcmls = '6824E7084F27495208DCD7FF58105D127B0DF29EE16374290EA382927D5290F9'
    bcpkix = 'A44BE2660D72ED88673372B8CC2D53A25A5AAF27122FB803ED93F07147536AA1'
    bcprov = '12D2D3DD82A9EC15E92EC7C7943EE64F6097C6DC12C07E984F1693B77565B9AA'
    bcutil = 'AF46DD381553FDC466CD0C18F8BF2144C7DBCB7337EEE3E16CAB15E96613DDF0'
}
New-Item -ItemType Directory -Path $Directory -Force | Out-Null
foreach ($name in $hashes.Keys) {
    $artifact = "$name-jdk18on"
    $file = "$artifact-1.87.jar"
    $target = Join-Path $Directory $file
    if (!(Test-Path -LiteralPath $target)) {
        Invoke-WebRequest "https://repo.maven.apache.org/maven2/org/bouncycastle/$artifact/1.87/$file" -OutFile $target -UseBasicParsing
    }
    if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $hashes[$name]) {
        throw "Hash divergente em $file"
    }
}
node research/interop/run.ts $Directory
if ($LASTEXITCODE) { throw 'Falha de interoperabilidade' }
