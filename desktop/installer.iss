; Inno Setup script: iscc /DAppVersion=x.y.z desktop\installer.iss
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
[Setup]
AppId={{6E0B5D1C-6B0E-4E0B-9C5A-2D7F2C1B8A43}
AppName=KadranCAD
AppVersion={#AppVersion}
AppPublisher=KadranCAD
DefaultDirName={autopf}\KadranCAD
DefaultGroupName=KadranCAD
; the first versions were called OpenCAD Pro: they are updated in place, but the start menu gets the new name
UsePreviousGroup=no
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
LicenseFile=..\LICENSE
SetupIconFile=opencad.ico
UninstallDisplayIcon={app}\KadranCAD.exe
ChangesAssociations=yes
OutputDir=..\dist
OutputBaseFilename=KadranCAD-Kurulum-{#AppVersion}
Compression=lzma2/fast
SolidCompression=yes
[Languages]
Name: "tr"; MessagesFile: "compiler:Languages\Turkish.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"
[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"
[InstallDelete]
Type: files; Name: "{app}\OpenCAD Pro.exe"
Type: files; Name: "{autodesktop}\OpenCAD Pro.lnk"
Type: filesandordirs; Name: "{autoprograms}\OpenCAD Pro"
[Files]
Source: "..\dist\KadranCAD\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
[Registry]
; .ocad files belong to the program; other kinds only list it under "Open with" and keep the program they open in
Root: HKA; Subkey: "Software\Classes\OpenCADPro.File"; ValueType: string; ValueData: "KadranCAD"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\OpenCADPro.File\DefaultIcon"; ValueType: string; ValueData: "{app}\KadranCAD.exe,0"
Root: HKA; Subkey: "Software\Classes\OpenCADPro.File\shell\open\command"; ValueType: string; ValueData: """{app}\KadranCAD.exe"" ""%1"""
Root: HKA; Subkey: "Software\Classes\.ocad"; ValueType: string; ValueData: "OpenCADPro.File"; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.dwg\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.dxf\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.dwt\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.step\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.stp\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.iges\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.igs\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.fcstd\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.stl\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.3mf\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.obj\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.plt\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.sldprt\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.sldasm\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.catpart\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.prt\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.x_t\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.x_b\OpenWithProgids"; ValueType: string; ValueName: "OpenCADPro.File"; ValueData: ""; Flags: uninsdeletevalue
[Icons]
Name: "{group}\KadranCAD"; Filename: "{app}\KadranCAD.exe"
Name: "{autodesktop}\KadranCAD"; Filename: "{app}\KadranCAD.exe"; Tasks: desktopicon
[Run]
Filename: "{app}\KadranCAD.exe"; Description: "{cm:LaunchProgram,KadranCAD}"; Flags: nowait postinstall skipifsilent
