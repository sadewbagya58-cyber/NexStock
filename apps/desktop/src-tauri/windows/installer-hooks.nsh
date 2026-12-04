; NexStock Desktop NSIS Installer Hooks
; Enforces strict downgrade rejection in silent, passive, update, and interactive modes
; while preserving %LOCALAPPDATA%\NexStock and encrypted %APPDATA%\com.nexstock.erp data.

!define NEXSTOCK_UNINST_SUBKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\NexStock"

!macro NexStockReadInstalledVersion OUT_VAR
  StrCpy ${OUT_VAR} ""
  ReadRegStr ${OUT_VAR} HKCU "${NEXSTOCK_UNINST_SUBKEY}" "DisplayVersion"
  ${If} ${OUT_VAR} == ""
    ReadRegStr ${OUT_VAR} HKLM "${NEXSTOCK_UNINST_SUBKEY}" "DisplayVersion"
  ${EndIf}
!macroend

; Runs inside Section Install (line 611 of Tauri's installer.nsi) BEFORE CheckIfAppIsRunning,
; file extraction, WriteUninstaller, shortcuts, or Uninstall registry writes.
!macro NSIS_HOOK_PREINSTALL
  StrCpy $R7 ""
  ReadRegStr $R7 SHCTX "${UNINSTKEY}" "DisplayVersion"
  ${If} $R7 == ""
    !insertmacro NexStockReadInstalledVersion $R7
  ${EndIf}

  ${If} $R7 != ""
    nsis_tauri_utils::SemverCompare "${VERSION}" $R7
    Pop $R8
    ${If} $R8 = -1
      DetailPrint "Blocked downgrade: NexStock $R7 is installed; installer version ${VERSION} is older."
      ${If} ${Silent}
        System::Call 'kernel32::AttachConsole(i -1)i.r0'
        ${If} $0 <> 0
          System::Call 'kernel32::GetStdHandle(i -11)i.r0'
          System::Call 'kernel32::SetConsoleTextAttribute(i r0, i 0x0004)'
          FileWrite $0 "NexStock downgrade blocked: installed version $R7 is newer than installer ${VERSION}.$\r$\n"
        ${EndIf}
        SetErrorLevel 2
        Quit
      ${Else}
        ${If} $PassiveMode <> 1
          MessageBox MB_ICONSTOP|MB_OK "A newer version of ${PRODUCTNAME} ($R7) is already installed.$\r$\n$\r$\nInstalling older version ${VERSION} is not permitted. Existing installation and encrypted local data have been preserved."
        ${EndIf}
        SetErrorLevel 2
        Abort
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

; Runs at GUI initialization (.onGUIInit) BEFORE PageReinstall/PageLeaveReinstall so clicking
; Next in interactive mode cannot uninstall the newer version prior to Section Install.
!ifndef MUI_CUSTOMFUNCTION_GUIINIT
  !define MUI_CUSTOMFUNCTION_GUIINIT NexStockGuiInitDowngradeCheck
  Function NexStockGuiInitDowngradeCheck
    !insertmacro NexStockReadInstalledVersion $R7
    ${If} $R7 != ""
      ${GetFileVersion} "$EXEPATH" $R6
      ${If} $R6 != ""
        ${VersionCompare} "$R6" "$R7" $R8
        ; VersionCompare returns 2 when first version ($R6) < second ($R7)
        ${If} $R8 = 2
          ${GetOptions} $CMDLINE "/P" $R9
          ${If} ${Errors}
            ${GetOptions} $CMDLINE "/UPDATE" $R9
            ${If} ${Errors}
              MessageBox MB_ICONSTOP|MB_OK "A newer version of NexStock ($R7) is already installed.$\r$\n$\r$\nDowngrading to installer version $R6 is not permitted. Existing installation and encrypted local data have been preserved."
            ${EndIf}
          ${EndIf}
          SetErrorLevel 2
          Quit
        ${EndIf}
      ${EndIf}
    ${EndIf}
  FunctionEnd
!endif
