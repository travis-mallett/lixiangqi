[CmdletBinding()]
param(
  [string]$InstallDirectory = (Join-Path $env:LOCALAPPDATA 'LiXiangQi/JungleTraining'),
  [string]$SourceDirectory = (Join-Path $PSScriptRoot '../../.tools/jungle-katago-src'),
  [ValidateRange(1, 32)][int]$BuildJobs = 8
)

$ErrorActionPreference = 'Stop'
$install = [IO.Path]::GetFullPath($InstallDirectory)
$source = [IO.Path]::GetFullPath($SourceDirectory)
$build = Join-Path $install 'build-opencl'
$ucrt = Join-Path $install 'jungle-training-deps/msys64/ucrt64'
$cmake = Join-Path $ucrt 'bin/cmake.exe'
$patch = Join-Path $PSScriptRoot 'katagomo.patch'
$revision = 'f7743af9e29bdc27c1dcef17e42086edf07cb076'

function Invoke-Native {
  param([string]$Executable, [string[]]$Arguments)
  & $Executable @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Executable exited with code $LASTEXITCODE" }
}

if (!(Test-Path -LiteralPath $cmake -PathType Leaf)) {
  throw "Portable MSYS2 UCRT64 toolchain is missing at $ucrt. See scripts/jungle-katago/README.md."
}
if (!(Test-Path -LiteralPath $source)) {
  $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $source)
  Invoke-Native git @('clone', '--no-checkout', '--config', 'core.autocrlf=false',
    'https://github.com/hzyhhzy/KataGomo.git', $source)
  Invoke-Native git @('-C', $source, 'checkout', '--detach', $revision)
}

$actualRevision = Invoke-Native git @('-C', $source, 'rev-parse', 'HEAD')
if ($actualRevision -ne $revision) { throw "KataGomo source must be at $revision. Found $actualRevision." }
$changes = @(Invoke-Native git @('-C', $source, 'status', '--porcelain'))
if (!$changes) {
  Invoke-Native git @('-C', $source, '-c', 'core.autocrlf=false', 'apply', '--index', $patch)
}

# Starting from the pinned tree, accept exactly the diff shipped with the launcher.
if (Invoke-Native git @('-C', $source, 'ls-files', '--others', '--exclude-standard')) {
  throw "Use a dedicated KataGomo checkout. Unexpected untracked files in $source."
}
$actualPatch = Join-Path ([IO.Path]::GetTempPath()) ("jungle-source-" + [guid]::NewGuid() + '.patch')
try {
  Invoke-Native git @('-C', $source, '-c', 'core.autocrlf=false', 'diff', '--binary', "--output=$actualPatch", 'HEAD')
  $patchHash = (Get-FileHash -LiteralPath $patch).Hash
  if ((Get-FileHash -LiteralPath $actualPatch).Hash -ne $patchHash) {
    throw "The KataGomo checkout differs from the requested patch. Use a fresh checkout at $source."
  }
} finally {
  if (Test-Path -LiteralPath $actualPatch) { Remove-Item -LiteralPath $actualPatch }
}

$oldPath = $env:Path
try {
  $env:Path = "$(Join-Path $ucrt 'bin');$oldPath"
  Invoke-Native $cmake @('-S', (Join-Path $source 'cpp'), '-B', $build, '-G', 'Ninja',
    '-DCMAKE_BUILD_TYPE=Release', '-DUSE_BACKEND=OPENCL', "-DCMAKE_PREFIX_PATH=$ucrt",
    '-DCMAKE_POLICY_VERSION_MINIMUM=3.5')
  Invoke-Native $cmake @('--build', $build, '--parallel', $BuildJobs)
  $engine = Join-Path $build 'katago.exe'
  Invoke-Native $engine @('lixiangqi-rules-test')
  $engineHash = (Get-FileHash -LiteralPath $engine).Hash
  $trainingSource = Join-Path $source 'scripts/animalchess3'
  $trainingFiles = @(Get-ChildItem -LiteralPath (Join-Path $trainingSource 'trainsgd') -Filter '*.py' -File)
  $trainingFiles += Get-Item -LiteralPath (Join-Path $trainingSource 'selfplay.cfg')
  $trainingHashes = @{}
  foreach ($file in $trainingFiles) {
    $trainingHashes[$file.Name] = (Get-FileHash -LiteralPath $file.FullName).Hash.ToLowerInvariant()
  }
  [IO.File]::WriteAllText((Join-Path $build 'provenance.json'), (@{
    revision = $revision
    patchSha256 = $patchHash.ToLowerInvariant()
    engineSha256 = $engineHash.ToLowerInvariant()
    trainingSources = $trainingHashes
  } | ConvertTo-Json -Depth 3))
} finally {
  $env:Path = $oldPath
}
