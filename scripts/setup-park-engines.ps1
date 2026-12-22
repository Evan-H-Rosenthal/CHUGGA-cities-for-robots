param([string]$Root = (Join-Path $env:LOCALAPPDATA 'Temp/chugga-park-upstreams'))
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $Root | Out-Null
function Get-Upstream($Name,$Url,$Revision,$Sparse = '') {
  $target = Join-Path $Root $Name
  if (-not (Test-Path -LiteralPath $target)) {
    if ($Sparse) {
      git clone --filter=blob:none --sparse --no-checkout $Url $target
      if ($LASTEXITCODE) { throw "Clone failed for $Name" }
      git -C $target sparse-checkout set $Sparse
    } else {
      git clone --filter=blob:none --no-checkout $Url $target
      if ($LASTEXITCODE) { throw "Clone failed for $Name" }
    }
    git -C $target checkout --detach $Revision
    if ($LASTEXITCODE) { throw "Could not checkout $Name revision" }
  } else {
    $actual = git -C $target rev-parse HEAD
    if ($actual -ne $Revision) { throw "$Name exists at $actual instead of $Revision; use a different setup root." }
  }
}
Get-Upstream 'ParkManager' 'https://github.com/tomkpunkt/ParkManager.git' '914d2ed06bd130d8a4a43afa1ab30cf13ca2ed92'
Get-Upstream 'PlaceMaker' 'https://github.com/jackwrichards/placemaker.git' '51b39d1f9ce88094da26583c04175be327052b41'
Get-Upstream 'GreenSpaces' 'https://github.com/Shao-Kui/3DScenePlatform.git' '7f9e0e542d75b3f7a6d8b819b573a2d30a3179b3' 'layoutmethods/greenspace'
# Add output-only placement metadata from the native records; do not change planning.
$mock = Join-Path $Root 'ParkManager/tests/PlazaBatch/MockServer.cs'
$mockText = Get-Content -LiteralPath $mock -Raw
if ($mockText -notmatch 'rotation = x.Rotation') {
  $mockText = $mockText.Replace('x = x.Position.x, y = x.Position.y,','x = x.Position.x, y = x.Position.y, rotation = x.Rotation, size = x.Size,')
  Set-Content -LiteralPath $mock -Value $mockText
}
dotnet build (Join-Path $Root 'ParkManager/tests/PlazaBatch/PlazaBatch.csproj') -c Release
if ($LASTEXITCODE) { throw 'ParkManager build failed' }
$unity = Join-Path $Root 'ParkManager/tests/PlazaBatch/bin/Release/net8.0'
dotnet build (Join-Path $Root 'PlaceMaker/UI/mock/host/MockHost.csproj') -c Release "-p:ManagedPath=$unity"
if ($LASTEXITCODE) { throw 'PlaceMaker build failed' }
python -m pip install --target (Join-Path $Root 'python') numpy networkx shapely matplotlib tqdm scikit-learn triangle
if ($LASTEXITCODE) { throw 'Green Spaces dependencies failed' }
Write-Host "External GPL engines ready at $Root. Use CHUGGA_PARK_UPSTREAMS if this is a custom location."
