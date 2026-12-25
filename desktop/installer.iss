; Inno Setup script: iscc /DAppVersion=x.y.z desktop\installer.iss
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
[Setup]
AppId={{6E0B5D1C-6B0E-4E0B-9C5A-2D7F2C1B8A43}
AppName=CADRUN
AppVersion={#AppVersion}
AppPublisher=CADRUN
DefaultDirName={code:Folder}
UsePreviousAppDir=no
DefaultGroupName=CADRUN
UsePreviousGroup=no
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
LicenseFile=..\LICENSE
SetupIconFile=cadrun.ico
UninstallDisplayIcon={app}\CADRUN.exe
ChangesAssociations=yes
OutputDir=..\dist
OutputBaseFilename=CADRUN-Kurulum-{#AppVersion}
Compression=lzma2/fast
SolidCompression=yes
[Languages]
Name: "tr"; MessagesFile: "compiler:Languages\Turkish.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"
[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"
; an update leaves nothing of the older version behind
[InstallDelete]
Type: filesandordirs; Name: "{app}\_internal\native"
Type: filesandordirs; Name: "{app}\_internal\frontend"
[Files]
Source: "..\dist\CADRUN\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion
[Registry]
; .cadrun files (.kadran and .ocad until December 2026) belong to the program; other kinds only list it under "Open with" and keep the program they open in
Root: HKA; Subkey: "Software\Classes\CADRUN.File"; ValueType: string; ValueData: "CADRUN"; Flags: uninsdeletekey
Root: HKA; Subkey: "Software\Classes\CADRUN.File\DefaultIcon"; ValueType: string; ValueData: "{app}\CADRUN.exe,0"
Root: HKA; Subkey: "Software\Classes\CADRUN.File\shell\open\command"; ValueType: string; ValueData: """{app}\CADRUN.exe"" ""%1"""
Root: HKA; Subkey: "Software\Classes\.cadrun"; ValueType: string; ValueData: "CADRUN.File"; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.kadran"; ValueType: string; ValueData: "CADRUN.File"; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.ocad"; ValueType: string; ValueData: "CADRUN.File"; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.dwg\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.dxf\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.dwt\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.step\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.stp\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.iges\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.igs\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.fcstd\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.stl\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.3mf\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.obj\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.plt\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.sldprt\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.sldasm\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.catpart\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.prt\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.x_t\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
Root: HKA; Subkey: "Software\Classes\.x_b\OpenWithProgids"; ValueType: string; ValueName: "CADRUN.File"; ValueData: ""; Flags: uninsdeletevalue
[Icons]
Name: "{group}\CADRUN"; Filename: "{app}\CADRUN.exe"
Name: "{autodesktop}\CADRUN"; Filename: "{app}\CADRUN.exe"; Tasks: desktopicon
[Run]
Filename: "{app}\CADRUN.exe"; Description: "{cm:LaunchProgram,CADRUN}"; Flags: nowait postinstall skipifsilent
[Code]
// The program was called OpenCAD Pro and KadranCAD until December 2026. A folder of those names is not updated in place: the old
// program is uninstalled (drawings and settings are elsewhere and stay) and the new one goes into a folder of its own.
const
  Key = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{6E0B5D1C-6B0E-4E0B-9C5A-2D7F2C1B8A43}_is1';
var
  Before: String;

function Previous: String;
begin
  Result := '';
  if not RegQueryStringValue(HKA, Key, 'Inno Setup: App Path', Result) then Result := '';
end;

function OldName(Dir: String): Boolean;
begin
  Dir := ExtractFileName(RemoveBackslashUnlessRoot(Dir));
  Result := (CompareText(Dir, 'OpenCAD Pro') = 0) or (CompareText(Dir, 'KadranCAD') = 0);
end;

function Folder(Param: String): String;
begin
  Result := Previous;
  if (Result = '') or OldName(Result) then Result := ExpandConstant('{autopf}\CADRUN');
end;

function InitializeSetup: Boolean;
begin
  Before := Previous;
  Result := True;
end;

procedure RegisterExtraCloseApplicationsResources;
begin
  if OldName(Before) then begin
    RegisterExtraCloseApplicationsResource(False, Before + '\OpenCAD Pro.exe');
    RegisterExtraCloseApplicationsResource(False, Before + '\KadranCAD.exe');
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Code, I: Integer;
  Exe: String;
begin
  if (CurStep <> ssInstall) or not OldName(Before) or (CompareText(Before, ExpandConstant('{app}')) = 0) then exit;
  Exe := Before + '\unins000.exe';
  if not FileExists(Exe) then exit;
  Exec(Exe, '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART', '', SW_HIDE, ewWaitUntilTerminated, Code);
  for I := 1 to 120 do begin  // the uninstaller goes on from a copy of itself and deletes this file last
    if not FileExists(Exe) then break;
    Sleep(500);
  end;
  Sleep(500);
  RemoveDir(Before);
end;
