# S2-12: reads .cache/toeic-work/<band>/audio-scripts.json and writes public/audio/toeic/*.mp3
# with the Windows voices (free, offline), then ffmpeg to mono 32 kbps. Existing files are kept.
#   powershell -ExecutionPolicy Bypass -File scripts/self-learn-etl/toeic-audio.ps1 -Band 650
param([Parameter(Mandatory = $true)][ValidateSet('450', '650')][string]$Band)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech

$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$scripts = Join-Path $root ".cache\toeic-work\$Band\audio-scripts.json"
$out = Join-Path $root 'public\audio\toeic'
$tmp = Join-Path $root ".cache\toeic-work\$Band\wav"
New-Item -ItemType Directory -Force $out, $tmp | Out-Null
$ffmpeg = (Get-Command ffmpeg -ErrorAction SilentlyContinue).Source
if (-not $ffmpeg) { throw 'ffmpeg not found: winget install Gyan.FFmpeg, then open a new terminal.' }

$voices = @{ M = 'Microsoft David Desktop'; W = 'Microsoft Zira Desktop' }
# The lower band speaks a little slower.
$rate = if ($Band -eq '450') { -2 } else { 0 }
$made = 0
foreach ($item in (Get-Content $scripts -Raw -Encoding utf8 | ConvertFrom-Json)) {
  $mp3 = Join-Path $out $item.file
  if (Test-Path $mp3) { continue }
  $wav = Join-Path $tmp ($item.file -replace '\.mp3$', '.wav')
  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $synth.Rate = $rate
  $synth.SetOutputToWaveFile($wav)
  foreach ($line in $item.lines) {
    $synth.SelectVoice($voices[[string]$line.voice])
    $synth.Speak([string]$line.text)
    $pause = New-Object System.Speech.Synthesis.PromptBuilder
    $pause.AppendBreak([TimeSpan]::FromMilliseconds(700))
    $synth.Speak($pause)
  }
  $synth.Dispose()
  & $ffmpeg -loglevel error -y -i $wav -ac 1 -ar 22050 -b:a 32k $mp3
  if ($LASTEXITCODE -ne 0) { throw "ffmpeg failed on $($item.file)" }
  Remove-Item $wav
  $made++
}
Write-Output "[toeic-audio] $made new files in $out"
