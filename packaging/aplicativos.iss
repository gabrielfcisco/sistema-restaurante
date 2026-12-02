#ifndef SourceRoot
 #define SourceRoot ".."
#endif
[Setup]
AppId=RestauranteGrupo9Aplicativos
AppName=Restaurante — Aplicativos
AppVersion=0.2.0
DefaultDirName={localappdata}\Programs\Restaurante
DefaultGroupName=Restaurante
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.22000
OutputDir={#SourceRoot}\release\instaladores
OutputBaseFilename=Restaurante-Aplicativos-0.2.0
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
[Languages]
Name: "portuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"
[Types]
Name: "completa"; Description: "Todos os aplicativos"
Name: "personalizada"; Description: "Escolher aplicativos"; Flags: iscustom
[Components]
Name: "recepcao"; Description: "Recepção"; Types: completa
Name: "caixa"; Description: "Caixa"; Types: completa
Name: "administracao"; Description: "Administração"; Types: completa
Name: "cozinha"; Description: "Cozinha"; Types: completa
Name: "bar"; Description: "Bar"; Types: completa
[Files]
Source: "{#SourceRoot}\apps\recepcao\release\win-unpacked\*"; DestDir: "{app}\recepcao"; Components: recepcao; Flags: recursesubdirs ignoreversion
Source: "{#SourceRoot}\apps\caixa\release\win-unpacked\*"; DestDir: "{app}\caixa"; Components: caixa; Flags: recursesubdirs ignoreversion
Source: "{#SourceRoot}\apps\administracao\release\win-unpacked\*"; DestDir: "{app}\administracao"; Components: administracao; Flags: recursesubdirs ignoreversion
Source: "{#SourceRoot}\apps\cozinha\release\win-unpacked\*"; DestDir: "{app}\cozinha"; Components: cozinha; Flags: recursesubdirs ignoreversion
Source: "{#SourceRoot}\apps\bar\release\win-unpacked\*"; DestDir: "{app}\bar"; Components: bar; Flags: recursesubdirs ignoreversion
[Icons]
Name: "{autodesktop}\Restaurante Recepção"; Filename: "{app}\recepcao\Restaurante Recepção.exe"; Components: recepcao
Name: "{autodesktop}\Restaurante Caixa"; Filename: "{app}\caixa\Restaurante Caixa.exe"; Components: caixa
Name: "{autodesktop}\Restaurante Administração"; Filename: "{app}\administracao\Restaurante Administração.exe"; Components: administracao
Name: "{autodesktop}\Restaurante Cozinha"; Filename: "{app}\cozinha\Restaurante Cozinha.exe"; Components: cozinha
Name: "{autodesktop}\Restaurante Bar"; Filename: "{app}\bar\Restaurante Bar.exe"; Components: bar
