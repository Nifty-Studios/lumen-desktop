; Lumen in Windows' "Open with" list for PDF, Word and ePub files, and under Default apps, so
; the person can pick it. It never takes over as the default app on its own: only OpenWithProgids
; and Capabilities are written, never the extension's own default.
; (Tauri's `fileAssociations` would set the default, so it isn't used on Windows.)

!macro LUMEN_KIND EXT PROGID NAME
  WriteRegStr SHCTX "Software\Classes\${PROGID}" "" "${NAME}"
  WriteRegStr SHCTX "Software\Classes\${PROGID}" "FriendlyTypeName" "${NAME}"
  WriteRegStr SHCTX "Software\Classes\${PROGID}\DefaultIcon" "" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr SHCTX "Software\Classes\${PROGID}\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  WriteRegStr SHCTX "Software\Classes\.${EXT}\OpenWithProgids" "${PROGID}" ""
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".${EXT}" ""
  WriteRegStr SHCTX "Software\Nifty Studio\Lumen\Capabilities\FileAssociations" ".${EXT}" "${PROGID}"
!macroend

!macro LUMEN_UNKIND EXT PROGID
  DeleteRegValue SHCTX "Software\Classes\.${EXT}\OpenWithProgids" "${PROGID}"
  DeleteRegKey SHCTX "Software\Classes\${PROGID}"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !insertmacro LUMEN_KIND "pdf" "Lumen.pdf" "PDF document"
  !insertmacro LUMEN_KIND "docx" "Lumen.docx" "Word document"
  !insertmacro LUMEN_KIND "epub" "Lumen.epub" "ePub book"
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "Lumen"
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
  WriteRegStr SHCTX "Software\Nifty Studio\Lumen\Capabilities" "ApplicationName" "Lumen"
  WriteRegStr SHCTX "Software\Nifty Studio\Lumen\Capabilities" "ApplicationDescription" "Notes, documents and reading over a living sky."
  WriteRegStr SHCTX "Software\RegisteredApplications" "Lumen" "Software\Nifty Studio\Lumen\Capabilities"
  ; Tell Explorer the associations changed.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro LUMEN_UNKIND "pdf" "Lumen.pdf"
  !insertmacro LUMEN_UNKIND "docx" "Lumen.docx"
  !insertmacro LUMEN_UNKIND "epub" "Lumen.epub"
  DeleteRegKey SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  DeleteRegValue SHCTX "Software\RegisteredApplications" "Lumen"
  DeleteRegKey SHCTX "Software\Nifty Studio\Lumen"
  DeleteRegKey /ifempty SHCTX "Software\Nifty Studio"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
