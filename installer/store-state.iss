{ Fadester Companion's Microsoft Store edition, looked up in one user's settings: present, absent, or unknown.
  Included in the [Code] of FadesterSuite.iss and FadesterCompanion.iss (one copy, so the two decide alike; Codex
  review 3). The including script defines PackagesKey (the user's package list under their settings), CmdValue
  (a /NAME=value switch) and StorePrefix (the package family, an ISPP define).

  Only "not found" proves absence. RegOpenKeyExW says why a key cannot be opened; Inno Setup's RegKeyExists and
  RegGetSubkeyNames return False for every error alike (access denied too), so they are never read as "absent"
  (Codex reviews 1 and 2). Whoever calls this decides which user's settings to look in; unknown is never absent:
  setup refuses, and settings are kept. }

const
  StoreAbsent = 0;
  StorePresent = 1;
  StoreUnknown = -1;
  { RegOpenKeyExW's answers: opened, or not there (the only one that proves absence). KEY_READ in the 64-bit view,
    as Inno Setup reads in 64-bit install mode. }
  RegOk = 0;
  RegNotFound = 2;
  KeyReadWow64 = $20119;

function RegOpenKeyExW(Root: Integer; SubKey: String; Options: DWORD; Access: DWORD; var Handle: Integer): Integer;
  external 'RegOpenKeyExW@advapi32.dll stdcall';
function RegCloseKey(Handle: Integer): Integer;
  external 'RegCloseKey@advapi32.dll stdcall';

#ifdef LEFT_SILENT_TEST
var
  { CI only: set while a script looks a second time, right before deleting settings (/COTESTSTOREKEYLATE). }
  StoreLateLook: Boolean;
#endif

{ Where a user's Store packages are listed, under their settings. }
function PackagesPath(): String;
begin
  Result := PackagesKey;
#ifdef LEFT_SILENT_TEST
  { CI only (the test-only builds, which refuse to run elsewhere): another key in its place, one the test denies read
    access to, so the real "could not be read" branch runs (Codex reviews 2 and 3). }
  if CmdValue('/COTESTSTOREKEY') <> '' then Result := CmdValue('/COTESTSTOREKEY');
  { The second look only, right before deleting settings: the list changes after the approval (Codex review 6). }
  if StoreLateLook and (CmdValue('/COTESTSTOREKEYLATE') <> '') then Result := CmdValue('/COTESTSTOREKEYLATE');
#endif
end;

{ Fadester Companion's Store package under one user's settings (HKCU and '', or HKEY_USERS and '<SID>\'):
  StorePresent; StoreAbsent only when that is established (Windows says the package list is not there, or it was
  read and holds none); else StoreUnknown. }
function StoreState(Root: Integer; const Prefix: String): Integer;
var
  Names: TArrayOfString;
  I, Code, Handle: Integer;
  Path: String;
begin
  Path := Prefix + PackagesPath();
  Handle := 0;
  Code := RegOpenKeyExW(Root, Path, 0, KeyReadWow64, Handle);
  if Code = RegNotFound then
  begin
    Result := StoreAbsent;
    Exit;
  end;
  if Code <> RegOk then
  begin
    Log('STORE-EDITION: the package list could not be opened (' + SysErrorMessage(Code) + '): ' + Path);
    Result := StoreUnknown;
    Exit;
  end;
  RegCloseKey(Handle);
  if RegGetSubkeyNames(Root, Path, Names) then
  begin
    Result := StoreAbsent;
    for I := 0 to GetArrayLength(Names) - 1 do
      if Pos('{#StorePrefix}', Names[I]) = 1 then Result := StorePresent;
  end
  else
  begin
    Log('STORE-EDITION: the package list could not be read: ' + Path);
    Result := StoreUnknown;
  end;
end;
