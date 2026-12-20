; Laser Tools was called Engraving Tools until 0.6.0, and copies installed then live in a folder
; of that name. The installer would keep using it (it reads the folder from the registry), and the
; folder page would even add "Laser Tools" inside it. So an old "Engraving Tools" folder is swapped
; for a "Laser Tools" folder beside it. The old version's uninstaller still runs on the old folder,
; which removes it, and the shortcuts are made again for the new place. Only the program's folder
; moves: settings and projects are in the user data folder, which keeps its name.
!macro customInit
  ${StdUtils.GetFileNamePart} $0 "$INSTDIR"
  ${If} $0 == "Engraving Tools"
    ${StdUtils.GetParentPath} $1 "$INSTDIR"
    StrCpy $INSTDIR "$1\${APP_FILENAME}"
  ${EndIf}
!macroend
