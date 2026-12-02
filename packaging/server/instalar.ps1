param([ValidateSet('Install','Stop','Remove')][string]$Action='Install')
$ErrorActionPreference='Stop'
$installRoot=$PSScriptRoot
$dataRoot=Join-Path $env:ProgramData 'RestauranteGrupo9'
$configPath=Join-Path $dataRoot 'servidor.json'
function Executar([string]$file,[string[]]$arguments) {
    & $file @arguments
    if ($LASTEXITCODE -ne 0) { throw "Falha ao executar $([IO.Path]::GetFileName($file)). Consulte os logs da instalação." }
}
function Parar {
    foreach ($name in @('RestauranteApi','RestauranteMySQL')) {
        $service=Get-Service -Name $name -ErrorAction SilentlyContinue
        if ($service -and $service.Status -ne 'Stopped') { Stop-Service -Name $name; $service.WaitForStatus('Stopped',[TimeSpan]::FromSeconds(45)) }
    }
}
if ($Action -eq 'Stop') { Parar; exit 0 }
if ($Action -eq 'Remove') {
    Parar
    foreach ($name in @('RestauranteApi','RestauranteMySQL')) { if (Get-Service $name -ErrorAction SilentlyContinue) { Executar sc.exe @('delete',$name) } }
    Get-NetFirewallRule -Name 'RestauranteGrupo9-API' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
    # Dados e credenciais são preservados deliberadamente.
    exit 0
}
$existing=Test-Path -LiteralPath $configPath
if ($existing) {
    $config=Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
    if ($config.installation -ne 'restaurante-grupo9-v1') { throw 'Diretório pertence a outra instalação.' }
    if ($config.state -ne 'ready') {
        # Retomar apenas quando o provisionamento MySQL já terminou.
        # Nunca repetir initialize-insecure nem substituir credenciais/dados.
        if ($config.state -ne 'initializing' -or !(Test-Path (Join-Path $dataRoot 'my.ini')) -or !(Test-Path (Join-Path $dataRoot 'mysql/auto.cnf')) -or (Test-Path (Join-Path $dataRoot 'initialize.sql')) -or !(Get-Service RestauranteMySQL -ErrorAction SilentlyContinue)) {
            throw 'Provisionamento MySQL incompleto. Dados preservados; consulte o diagnóstico antes de reparar.'
        }
    }
    Parar
    # Reinstalação preserva o banco mesmo após remoção dos serviços.
    $iniPath=Join-Path $dataRoot 'my.ini'
    $ini=[IO.File]::ReadAllText($iniPath)
    $ini=[regex]::Replace($ini,'(?m)^basedir=.*$',('basedir='+(Join-Path $installRoot 'mysql').Replace('\','/')))
    [IO.File]::WriteAllText($iniPath,$ini,(New-Object Text.UTF8Encoding($false)))
    if (!(Get-Service RestauranteMySQL -ErrorAction SilentlyContinue)) { Executar (Join-Path $installRoot 'mysql/bin/mysqld.exe') @('--install','RestauranteMySQL',"--defaults-file=$iniPath") }
} else {
    if (Test-Path -LiteralPath $dataRoot) { throw 'Diretório de dados já existe sem configuração válida. Nenhum dado foi alterado.' }
    foreach ($name in @('RestauranteApi','RestauranteMySQL')) { if (Get-Service $name -ErrorAction SilentlyContinue) { throw "Serviço $name já existe." } }
    foreach ($port in @(3333,33306)) { if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { throw "Porta $port em uso. Encerre o servidor de desenvolvimento ou escolha outro PC antes de instalar." } }
    New-Item -ItemType Directory -Path $dataRoot | Out-Null
    # Somente administradores e SYSTEM acessam credenciais e arquivos do banco.
    Executar icacls.exe @($dataRoot,'/inheritance:r','/grant:r','*S-1-5-18:(OI)(CI)F','*S-1-5-32-544:(OI)(CI)F')
    foreach ($dir in @('mysql','logs','assets')) { New-Item -ItemType Directory -Path (Join-Path $dataRoot $dir) | Out-Null }
    function Segredo { $b=New-Object byte[] 32; $rng=[Security.Cryptography.RandomNumberGenerator]::Create(); try {$rng.GetBytes($b)} finally {$rng.Dispose()}; return ([BitConverter]::ToString($b)).Replace('-','').ToLowerInvariant() }
    $rootPassword=Segredo; $apiPassword=Segredo; $migratePassword=Segredo
    $config=[ordered]@{installation='restaurante-grupo9-v1';state='initializing';port=3333;databaseUrl="mysql://restaurante_app:${apiPassword}@127.0.0.1:33306/restaurante";migrationUrl="mysql://restaurante_migrate:${migratePassword}@127.0.0.1:33306/restaurante";recepcaoToken=(Segredo);mesas=@{'1'=(Segredo)}}
    $config | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $configPath -Encoding UTF8
    $mysqlRoot=(Join-Path $installRoot 'mysql').Replace('\','/')
    $mysqlData=(Join-Path $dataRoot 'mysql').Replace('\','/')
    $ini="[mysqld]`r`nbasedir=$mysqlRoot`r`ndatadir=$mysqlData`r`nport=33306`r`nbind-address=127.0.0.1`r`nmysqlx=0`r`ncharacter-set-server=utf8mb4`r`ncollation-server=utf8mb4_unicode_ci`r`n"
    $iniPath=Join-Path $dataRoot 'my.ini'; [IO.File]::WriteAllText($iniPath,$ini,(New-Object Text.UTF8Encoding($false)))
    Executar (Join-Path $installRoot 'mysql/bin/mysqld.exe') @("--defaults-file=$iniPath",'--initialize-insecure')
    # Init-file é local, protegido por ACL e removido após inicialização. Sem senha em argv/logs.
    $sqlPath=Join-Path $dataRoot 'initialize.sql'
    $initializeSql=@"
ALTER USER 'root'@'localhost' IDENTIFIED BY '$rootPassword';
CREATE DATABASE restaurante CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'restaurante_app'@'127.0.0.1' IDENTIFIED BY '$apiPassword';
CREATE USER 'restaurante_migrate'@'127.0.0.1' IDENTIFIED BY '$migratePassword';
GRANT SELECT,INSERT,UPDATE,DELETE ON restaurante.* TO 'restaurante_app'@'127.0.0.1';
GRANT ALL PRIVILEGES ON restaurante.* TO 'restaurante_migrate'@'127.0.0.1';
"@
    [IO.File]::WriteAllText($sqlPath,$initializeSql,(New-Object Text.UTF8Encoding($false)))
    [IO.File]::AppendAllText($iniPath,('init-file='+$sqlPath.Replace('\','/')+"`r`n"),(New-Object Text.UTF8Encoding($false)))
    Executar (Join-Path $installRoot 'mysql/bin/mysqld.exe') @('--install','RestauranteMySQL',"--defaults-file=$iniPath")
    Start-Service RestauranteMySQL
    (Get-Service RestauranteMySQL).WaitForStatus('Running',[TimeSpan]::FromSeconds(45))
    # Testa autenticação real antes de remover o init-file e avançar para migrations.
    $env:RESTAURANTE_DATA_DIR=$dataRoot
    Push-Location $installRoot
    try { Executar (Join-Path $installRoot 'node.exe') @('wait-database.mjs') } finally { Pop-Location }
    [IO.File]::WriteAllText($iniPath,$ini,(New-Object Text.UTF8Encoding($false)))
    Remove-Item -LiteralPath $sqlPath
    Copy-Item -Path (Join-Path $installRoot 'assets/*') -Destination (Join-Path $dataRoot 'assets') -Recurse -Force
}
if ((Get-Service RestauranteMySQL).Status -ne 'Running') { Start-Service RestauranteMySQL }
Start-Transcript -Path (Join-Path $dataRoot 'logs/instalacao.log') -Append | Out-Null
$env:RESTAURANTE_DATA_DIR=$dataRoot
Push-Location $installRoot
try {
    Executar (Join-Path $installRoot 'node.exe') @('wait-database.mjs')
    $argsMigration=@('migrate.mjs'); if (!$existing -or $config.state -eq 'initializing') {$argsMigration+='--initial'}
    Executar (Join-Path $installRoot 'node.exe') $argsMigration
} finally { Pop-Location }
$xmlPath=Join-Path $installRoot 'RestauranteApi.xml'
$escapedData=[Security.SecurityElement]::Escape($dataRoot)
@"
<service>
 <id>RestauranteApi</id><name>Restaurante — Servidor</name>
 <description>API local do sistema de restaurante</description>
 <executable>%BASE%\node.exe</executable><arguments>"%BASE%\launch.mjs"</arguments>
 <workingdirectory>%BASE%</workingdirectory><env name="RESTAURANTE_DATA_DIR" value="$escapedData" />
 <depend>RestauranteMySQL</depend><startmode>Automatic</startmode>
 <onfailure action="restart" delay="10 sec" /><stoptimeout>30 sec</stoptimeout>
 <logpath>$escapedData\logs</logpath><log mode="roll-by-size"><sizeThreshold>10240</sizeThreshold><keepFiles>5</keepFiles></log>
</service>
"@ | Set-Content -LiteralPath $xmlPath -Encoding UTF8
if (!(Get-Service RestauranteApi -ErrorAction SilentlyContinue)) { Executar (Join-Path $installRoot 'RestauranteApi.exe') @('install') }
if (!(Get-NetFirewallRule -Name 'RestauranteGrupo9-API' -ErrorAction SilentlyContinue)) { New-NetFirewallRule -Name 'RestauranteGrupo9-API' -DisplayName 'Restaurante API (rede privada)' -Direction Inbound -Protocol TCP -LocalPort 3333 -RemoteAddress LocalSubnet -Profile Private -Action Allow | Out-Null }
Start-Service RestauranteApi
$ready=$false
for ($i=0;$i -lt 30;$i++) { try { $r=Invoke-RestMethod 'http://127.0.0.1:3333/api/ready' -TimeoutSec 2; if ($r.database -eq 'connected') {$ready=$true;break} } catch {}; Start-Sleep -Seconds 1 }
if (!$ready) { throw 'Servidor instalado, mas não ficou pronto. Consulte os logs; os dados foram preservados.' }
$config.state='ready'; $config | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $configPath -Encoding UTF8
Stop-Transcript | Out-Null
