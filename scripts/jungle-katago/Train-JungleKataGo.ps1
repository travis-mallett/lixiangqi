[CmdletBinding()]
param(
  [ValidateSet('Check', 'Smoke', 'Train')]
  [string]$Mode = 'Check',
  [string]$RunDirectory,
  [string]$InstallDirectory = (Join-Path $env:LOCALAPPDATA 'LiXiangQi/JungleTraining'),
  [string]$SourceDirectory = (Join-Path $PSScriptRoot '../../.tools/jungle-katago-src'),
  [ValidateRange(0, 99999)][int]$Rounds = 0,
  [ValidateRange(0, 20000)][int]$GamesPerRound = 0,
  [ValidateRange(0, 1000000)][int]$SamplesPerRound = 0,
  [ValidateRange(0, 512)][int]$BatchSize = 0,
  [ValidateRange(0, 256)][int]$GameThreads = 0,
  [ValidateRange(0, 99999)][int]$Visits = 0,
  [ValidateRange(0, 16)][int]$Gpu = 0
)

$ErrorActionPreference = 'Stop'
$install = [IO.Path]::GetFullPath($InstallDirectory)
$python = Join-Path $install 'python/Scripts/python.exe'
if (!(Test-Path -LiteralPath $python -PathType Leaf)) {
  throw "Training Python is missing at $python. See scripts/jungle-katago/README.md for setup."
}

$trainingArgs = @(
  (Join-Path $PSScriptRoot 'train.py'), $Mode.ToLowerInvariant(),
  '--source', [IO.Path]::GetFullPath($SourceDirectory), '--install', $install, '--gpu', $Gpu
)
if ($RunDirectory) { $trainingArgs += '--run-directory', [IO.Path]::GetFullPath($RunDirectory) }
if ($Rounds) { $trainingArgs += '--rounds', $Rounds }
if ($GamesPerRound) { $trainingArgs += '--games', $GamesPerRound }
if ($SamplesPerRound) { $trainingArgs += '--samples', $SamplesPerRound }
if ($BatchSize) { $trainingArgs += '--batch', $BatchSize }
if ($GameThreads) { $trainingArgs += '--threads', $GameThreads }
if ($Visits) { $trainingArgs += '--visits', $Visits }

& $python -u @trainingArgs
exit $LASTEXITCODE
