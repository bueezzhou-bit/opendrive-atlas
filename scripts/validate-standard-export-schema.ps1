param([Parameter(Mandatory)][string]$Stage,[int]$Shard=-1,[int]$ShardCount=4)
$ErrorActionPreference='Stop'
$stageRoot=[System.IO.Path]::GetFullPath($Stage)
Test-Json -Json '{}' -Schema '{"type":"object"}' | Out-Null
$schemaText=Get-Content -LiteralPath (Join-Path $PSScriptRoot '../src/domain/data/scenario-label-schema.json') -Raw
$schema=[Json.Schema.JsonSchema]::FromText($schemaText)
$options=[Json.Schema.EvaluationOptions]::new()
$options.OutputFormat='Flag'
$count=0
foreach($file in Get-ChildItem -LiteralPath (Join-Path $stageRoot 'labels') -File -Filter '*.json.gz'){
 if($Shard -ge 0 -and [int]($file.Name.Split('.')[0])%$ShardCount -ne $Shard){continue}
 $stream=[System.IO.File]::OpenRead($file.FullName)
 $gzip=[System.IO.Compression.GZipStream]::new($stream,[System.IO.Compression.CompressionMode]::Decompress)
 $reader=[System.IO.StreamReader]::new($gzip,[System.Text.Encoding]::UTF8)
 try{
  if(-not $schema.Evaluate([System.Text.Json.Nodes.JsonNode]::Parse($reader.ReadToEnd()),$options).IsValid){throw ('Invalid label schema: '+$file.Name)}
 }finally{$reader.Dispose();$gzip.Dispose();$stream.Dispose()}
 $count++
 if($count%1000 -eq 0){@{validated=$count}|ConvertTo-Json -Compress}
}
$build=Get-Content -LiteralPath (Join-Path $stageRoot 'build.json') -Raw | ConvertFrom-Json
$expected=if($Shard -ge 0){[int][Math]::Floor(($build.scenes-1-$Shard)/$ShardCount)+1}else{$build.scenes}
if($count -ne $expected){throw 'Incomplete label schema validation'}
$suffix=if($Shard -ge 0){'-'+$Shard}else{''}
@{passed=$true;validated=$count;schema='JSON Schema 2020-12';engine='JsonSchema.Net'}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $stageRoot ('schema-validation'+$suffix+'.json')) -Encoding utf8
