param([Parameter(Mandatory)][string]$Destination)

$ErrorActionPreference = 'Stop'
$expected = $env:DOCUSAGE_TEST_GGUF_SHA256
if ($expected -notmatch '\A[0-9a-fA-F]{64}\z') {
    throw 'Set the DOCUSAGE_TEST_GGUF_SHA256 repository variable to the independently reviewed Qwen 2.5 1.5B Instruct Q4_K_M digest before running live inference.'
}

# Use a unique staging file. Only verified bytes can reach the self-test path.
$partial = "$Destination.$([guid]::NewGuid()).part"
try {
    curl.exe -fSL --proto '=https' --proto-redir '=https' --retry 3 --retry-delay 5 --max-time 480 `
        -o $partial `
        'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf'
    if ($LASTEXITCODE -ne 0) { throw "GGUF download failed with exit code $LASTEXITCODE" }
    if ((Get-FileHash -LiteralPath $partial -Algorithm SHA256).Hash -ne $expected) {
        throw 'The test GGUF does not match the reviewed digest. Refusing to load it.'
    }
    Move-Item -LiteralPath $partial -Destination $Destination -ErrorAction Stop
} finally {
    if (Test-Path -LiteralPath $partial -PathType Leaf) {
        Remove-Item -LiteralPath $partial -Force
    }
}
