; Additions to electron-builder's installer.
!include "getProcessInfo.nsh"
Var pid

; For this user only: no choice, and no administrator rights.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; What the app does, its limits and its use of data, before anything is installed.
!macro customWelcomePage
  !define MUI_PAGE_HEADER_TEXT "Before you install"
  !define MUI_PAGE_HEADER_SUBTEXT "What Star Glass does, its limits and your data"
  !define MUI_LICENSEPAGE_TEXT_TOP "Scroll down to read all of it."
  !define MUI_LICENSEPAGE_TEXT_BOTTOM "Star Glass is installed for you only. No administrator rights are needed."
  !define MUI_LICENSEPAGE_BUTTON "Next >"
  !insertmacro MUI_PAGE_LICENSE "${PROJECT_DIR}\dist\before-you-install.txt"
!macroend

!macro customUnWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Remove Star Glass"
  !define MUI_WELCOMEPAGE_TEXT "Your settings, logbook and paired devices are kept in $LOCALAPPDATA\Star Glass. Delete that folder yourself if you do not want them."
  !insertmacro MUI_UNPAGE_WELCOME
!macroend

; Lets a running copy save its logbook before the usual check ends it.
!macro customCheckAppRunning
  ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --quit'
    Sleep 1500
  ${EndIf}
  !insertmacro IS_POWERSHELL_AVAILABLE
  !insertmacro _CHECK_APP_RUNNING
!macroend

; An update runs the old uninstaller silently, and must keep these.
!macro customUnInstall
  ${IfNot} ${Silent}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Star Glass"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Star Glass"
    nsExec::Exec `"$PowerShellPath" -NoProfile -NonInteractive -C "if (Get-NetFirewallRule -DisplayName 'Star Glass (home devices)' -ErrorAction SilentlyContinue) { exit 10 }"`
    Pop $R0
    ${If} $R0 == 10
      MessageBox MB_YESNO|MB_ICONQUESTION "Also remove the Windows Firewall rule that lets devices reach Star Glass? Windows will ask for permission." IDNO keepRule
      ExecShellWait "runas" "$PowerShellPath" '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$INSTDIR\resources\app.asar.unpacked\tools\allow-devices.ps1" -Mode remove -Unattended' SW_HIDE
      keepRule:
    ${EndIf}
  ${EndIf}
!macroend
