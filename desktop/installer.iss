; Inno Setup script: iscc /DAppVersion=x.y.z desktop\installer.iss
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
[Setup]
AppId={{6E0B5D1C-6B0E-4E0B-9C5A-2D7F2C1B8A43}
AppName=OpenCAD Pro
AppVersion={#AppVersion}
AppPublisher=OpenCAD Pro
DefaultDirName={autopf}\OpenCAD Pro
DefaultGroupName=OpenCAD Pro
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
LicenseFile=..\LICENSE
SetupIconFile=opencad.ico
UninstallDisplayIcon={app}\OpenCAD Pro.exe
OutputDir=..\dist
OutputBaseFilename=OpenCAD-Pro-Kurulum-{#AppVersion}
Compression=lzma2/fast
SolidCompression=yes
[Languages]
Name: "tr"; MessagesFile: "compiler:Languages\Turkish.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"
[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"
[Files]
Source: "..\dist\OpenCAD Pro\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
[Icons]
Name: "{group}\OpenCAD Pro"; Filename: "{app}\OpenCAD Pro.exe"
Name: "{autodesktop}\OpenCAD Pro"; Filename: "{app}\OpenCAD Pro.exe"; Tasks: desktopicon
[Run]
Filename: "{app}\OpenCAD Pro.exe"; Description: "{cm:LaunchProgram,OpenCAD Pro}"; Flags: nowait postinstall skipifsilent
