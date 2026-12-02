#ifndef SourceRoot
 #define SourceRoot ".."
#endif
[Setup]
AppId=RestauranteGrupo9Servidor
AppName=Restaurante — Servidor
AppVersion=0.2.1
DefaultDirName={autopf}\Restaurante Servidor
DefaultGroupName=Restaurante
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.22000
OutputDir={#SourceRoot}\release\instaladores
OutputBaseFilename=Restaurante-Servidor-0.2.1
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
[Languages]
Name: "portuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"
[Files]
Source: "{#SourceRoot}\release\servidor\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
[Icons]
Name: "{autodesktop}\Restaurante Servidor"; Filename: "{app}\Restaurante Servidor.exe"
[Code]
function RunManagement(Action: String): Boolean;
var Code: Integer;
begin
 Result := Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
  '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\instalar.ps1') + '" -Action ' + Action,
  ExpandConstant('{app}'), SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0);
end;
function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
 Result := '';
 if FileExists(ExpandConstant('{app}\instalar.ps1')) then
  if not RunManagement('Stop') then Result := 'Não foi possível parar os serviços. A atualização foi interrompida.';
end;
procedure CurStepChanged(CurStep: TSetupStep);
var Code: Integer;
begin
 if CurStep = ssPostInstall then begin
  if not Exec(ExpandConstant('{app}\vc_redist.x64.exe'), '/install /quiet /norestart', '', SW_HIDE, ewWaitUntilTerminated, Code) then
   RaiseException('Não foi possível instalar o runtime Microsoft Visual C++.');
  if (Code <> 0) and (Code <> 3010) and (Code <> 1638) then
   RaiseException('Falha no pré-requisito Microsoft Visual C++. Código: ' + IntToStr(Code));
  if not RunManagement('Install') then RaiseException('Falha na configuração do servidor. Consulte ProgramData\RestauranteGrupo9 e execute o diagnóstico antes de tentar novamente. Não apague os dados.');
 end;
end;
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
 if CurUninstallStep = usUninstall then
  if not RunManagement('Remove') then RaiseException('Não foi possível remover os serviços. Desinstalação interrompida; dados preservados.');
end;
