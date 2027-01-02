// Text for the languages Zam can be shown in. Zam sets <html lang> to the
// language picked in its settings and reloads when it changes, so this is
// looked up once. Keep this translator() in step with src/plugin-i18n/index.ts.
export const MESSAGES = {
  en: {
    "label.avatarDecoration": "Avatar decoration",
    "label.profileEffect": "Profile effect",
    "label.frameTop": "Profile frame (top)",
    "label.frameBottom": "Profile frame (bottom)",
    "label.nameplate": "Nameplate",
    "hint.avatarDecoration": "Overlays your avatar in member lists, timelines, and profiles. Square transparent PNG, GIF, WebP, AVIF, JPEG XL, or SVG.",
    "hint.profileEffect": "Animated overlay across your profile card. Transparent PNG, GIF, WebP, AVIF, JPEG XL, or SVG.",
    "hint.frameTop": "Art above your profile card.",
    "hint.frameBottom": "Art below your profile card.",
    "hint.nameplate": "Background for your rows in member lists and DMs. Image or looping WebM.",
    "fileType.image": "Use a PNG, JPEG, GIF, WebP, AVIF, JPEG XL, or SVG file.",
    "fileType.nameplate": "Use a PNG, JPEG, GIF, WebP, AVIF, JPEG XL, SVG, or WebM file.",
    "fileEmpty": "That file looks empty.",
    "fileTooBig": "Files must be under {mb} MB.",
    "invalidDecoration": "That decoration is not valid.",
    "sectionTitle": "Profile decorations",
    "note": "Flair for your avatar, profile card, and member rows. Uploads go to your homeserver's media store; people running this plugin see them on servers with extended profiles, and your own decorations sync to your devices.",
    "refreshStores": "Refresh decoration stores",
    "refreshStoresTitle": "Add more stores in this plugin's settings.",
    "pickOne": "Or pick one:",
    "upload": "Upload",
    "remove": "Remove",
    "removing": "Removing…",
    "removed": "Removed.",
    "applying": "Applying…",
    "preparing": "Preparing…",
    "saved": "Saved: showing everywhere for people with this plugin.",
    "uploading": "Uploading… ({kb} KB)",
    "logIn": "Log in before uploading decorations.",
    "uploadFailed": "Upload failed.",
    "couldNotApply": "Could not apply that decoration.",
    "somethingWrong": "Something went wrong.",
    "storeLoadFailed": "Couldn't load the store at {host}: {error}",
    "unknownError": "unknown error",
    "thirdParty": "{name} · {host} (third-party store, not reviewed)",
    "notStoreIndex": "Not a decoration store index.",
    "fileTooLarge": "File is too large.",
    "httpError": "HTTP {status}",
    "noWebCrypto": "Can't check store files here (no WebCrypto).",
    "storeMismatch": "That decoration's file doesn't match its store listing.",
    "noneYet": "No decorations yet.",
    "equippedUse": "Equipped flair, rendered by this plugin. Use copies one into your own decorations.",
    "equipped": "Equipped flair, rendered by this plugin.",
    "nothingEquipped": "Nothing equipped. Upload flair in Settings → Account → Profile decorations.",
    "equippedBtn": "Equipped",
    "use": "Use",
    "replace": "Replace?",
    "saving": "Saving…",
    "failed": "Failed",
    "download.avatarDecoration": "Download this avatar decoration",
    "download.profileEffect": "Download this profile effect",
    "download.frameTop": "Download this profile frame (top)",
    "download.frameBottom": "Download this profile frame (bottom)",
    "download.nameplate": "Download this nameplate",
    "alreadyYours.avatarDecoration": "Already your avatar decoration",
    "alreadyYours.profileEffect": "Already your profile effect",
    "alreadyYours.frameTop": "Already your profile frame (top)",
    "alreadyYours.frameBottom": "Already your profile frame (bottom)",
    "alreadyYours.nameplate": "Already your nameplate",
    "replaceYours.avatarDecoration": "Replace your avatar decoration with this one",
    "replaceYours.profileEffect": "Replace your profile effect with this one",
    "replaceYours.frameTop": "Replace your profile frame (top) with this one",
    "replaceYours.frameBottom": "Replace your profile frame (bottom) with this one",
    "replaceYours.nameplate": "Replace your nameplate with this one",
    "useAs.avatarDecoration": "Use as your avatar decoration",
    "useAs.profileEffect": "Use as your profile effect",
    "useAs.frameTop": "Use as your profile frame (top)",
    "useAs.frameBottom": "Use as your profile frame (bottom)",
    "useAs.nameplate": "Use as your nameplate"
  },
  aii: {
    "label.avatarDecoration": "ܨܒܬܐ ܕܨܘܪܬܐ",
    "label.profileEffect": "ܡܥܒܕܢܘܬܐ ܕܦܪܨܘܦܐ",
    "label.frameTop": "ܬܚܘܡܐ ܕܦܪܨܘܦܐ (ܠܥܠ)",
    "label.frameBottom": "ܬܚܘܡܐ ܕܦܪܨܘܦܐ (ܠܬܚܬ)",
    "label.nameplate": "ܠܘܚܐ ܕܫܡܐ",
    "hint.avatarDecoration": "ܚܙܝܐ ܝܠܗ̇ ܥܠ ܨܘܪܬܐ ܕܝܘܟ ܓܘ ܪܫܝܡ̈ܬܐ ܕܗܕܡ̈ܐ، ܓܘܡ̈ܐ ܘܦܪܨܘܦ̈ܐ. ܨܘܪܬܐ ܡܪܒܥܬܐ ܕܠܐ ܒܣܬܪܐ: PNG، GIF، WebP، AVIF، JPEG XL ܝܢ SVG.",
    "hint.profileEffect": "ܨܘܪܬܐ ܡܬܬܙܝܥܢܝܬܐ ܥܠ ܦܬܩܐ ܕܦܪܨܘܦܐ ܕܝܘܟ. ܕܠܐ ܒܣܬܪܐ: PNG، GIF، WebP، AVIF، JPEG XL ܝܢ SVG.",
    "hint.frameTop": "ܨܘܪܬܐ ܠܥܠ ܡܢ ܦܬܩܐ ܕܦܪܨܘܦܐ ܕܝܘܟ.",
    "hint.frameBottom": "ܨܘܪܬܐ ܠܬܚܬ ܡܢ ܦܬܩܐ ܕܦܪܨܘܦܐ ܕܝܘܟ.",
    "hint.nameplate": "ܒܣܬܪܐ ܕܣܪ̈ܓܐ ܕܝܘܟ ܓܘ ܪܫܝܡ̈ܬܐ ܕܗܕܡ̈ܐ ܘܐܓܪ̈ܬܐ ܫܪܝܪ̈ܬܐ. ܨܘܪܬܐ ܝܢ WebM.",
    "fileType.image": "ܦܠܚ ܒܦܐܝܠ PNG، JPEG، GIF، WebP، AVIF، JPEG XL ܝܢ SVG.",
    "fileType.nameplate": "ܦܠܚ ܒܦܐܝܠ PNG، JPEG، GIF، WebP، AVIF، JPEG XL، SVG ܝܢ WebM.",
    fileEmpty: "ܗܘ ܦܐܝܠ ܣܦܝܩܐ ܝܠܗ.",
    fileTooBig: "ܦܐܝܠ̈ܐ ܣܢܝܩ̈ܐ ܝܢ ܕܗܘܝ ܒܨܝܪ ܡܢ {mb} MB.",
    invalidDecoration: "ܗܝ ܨܒܬܐ ܠܐ ܝܠܗ̇ ܬܪܝܨܬܐ.",
    sectionTitle: "ܨܒ̈ܬܐ ܕܦܪܨܘܦܐ",
    note: "ܨܒ̈ܬܐ ܩܐ ܨܘܪܬܐ، ܦܬܩܐ ܕܦܪܨܘܦܐ ܘܣܪ̈ܓܐ ܕܝܘܟ. ܦܐܝܠ̈ܐ ܟܐ ܣܠܩܝ ܠܣܝܪܒܪ ܕܒܝܬܐ ܕܝܘܟ؛ ܢܫ̈ܐ ܕܐܝܬ ܠܗܘܢ ܗܕܐ ܬܘܣܦܬܐ ܚܙܝ ܠܗܘܢ ܥܠ ܣܝܪܒܪ̈ܐ ܕܡܣܝܥܝ ܦܪܨܘܦ̈ܐ ܪܘܝܚ̈ܐ، ܘܨܒ̈ܬܐ ܕܝܘܟ ܚܙܝܢ ܥܠ ܟܠ ܡܐܢ̈ܐ ܕܝܘܟ.",
    refreshStores: "ܚܕܬ ܚܢܘ̈ܬܐ ܕܨܒ̈ܬܐ",
    refreshStoresTitle: "ܐܘܣܦ ܚܢܘ̈ܬܐ ܐܚܪ̈ܢܐ ܓܘ ܛܘܝܒ̈ܐ ܕܗܕܐ ܬܘܣܦܬܐ.",
    pickOne: "ܝܢ ܓܒܝ ܚܕܐ:",
    upload: "ܐܣܩ",
    remove: "ܫܩܘܠ",
    removing: "ܒܫܩܠܐ…",
    removed: "ܫܩܝܠܬܐ ܝܠܗ̇.",
    applying: "ܒܦܠܚܐ…",
    preparing: "ܒܛܘܝܒܐ…",
    saved: "ܢܛܝܪܬܐ: ܚܙܝܬܐ ܝܠܗ̇ ܒܟܠ ܕܘܟܐ ܩܐ ܢܫ̈ܐ ܕܐܝܬ ܠܗܘܢ ܗܕܐ ܬܘܣܦܬܐ.",
    uploading: "ܒܐܣܩܐ… ({kb} KB)",
    logIn: "ܥܘܠ ܩܕܡ ܐܣܩܬܐ ܕܨܒ̈ܬܐ.",
    uploadFailed: "ܐܣܩܬܐ ܠܐ ܦܠܚܠܗ̇.",
    couldNotApply: "ܦܠܚܬܐ ܕܗܝ ܨܒܬܐ ܠܐ ܦܠܚܠܗ̇.",
    somethingWrong: "ܡܕܡ ܠܐ ܦܠܚܠܗ.",
    storeLoadFailed: "ܛܥܢܐ ܕܚܢܘܬܐ ܡܢ {host} ܠܐ ܦܠܚܠܗ: {error}",
    unknownError: "ܦܘܕܐ ܠܐ ܝܕܝܥܐ",
    thirdParty: "{name} · {host} (ܚܢܘܬܐ ܕܐܚܪ̈ܢܐ، ܠܐ ܒܨܝܬܐ)",
    notStoreIndex: "ܗܢܐ ܠܐ ܝܠܗ ܪܫܝܡܬܐ ܕܚܢܘܬܐ ܕܨܒ̈ܬܐ.",
    fileTooLarge: "ܦܐܝܠ ܪܒܐ ܝܠܗ ܝܬܝܪ.",
    httpError: "HTTP {status}",
    noWebCrypto: "ܒܘܨܝܐ ܕܦܐܝܠ̈ܐ ܕܚܢܘܬܐ ܠܐ ܦܠܚ ܗܪܟܐ (ܠܝܬ WebCrypto).",
    storeMismatch: "ܦܐܝܠ ܕܗܝ ܨܒܬܐ ܠܐ ܡܙܕܘܓ ܥܡ ܪܫܝܡܬܐ ܕܚܢܘܬܐ.",
    noneYet: "ܠܝܬ ܨܒ̈ܬܐ ܗܠ ܗܫܐ.",
    equippedUse: "ܨܒ̈ܬܐ ܦܠܝܚ̈ܬܐ، ܚܙܝ̈ܬܐ ܒܝܕ ܗܕܐ ܬܘܣܦܬܐ. \"ܦܠܚ\" ܢܣܚ ܚܕܐ ܠܨܒ̈ܬܐ ܕܝܘܟ.",
    equipped: "ܨܒ̈ܬܐ ܦܠܝܚ̈ܬܐ، ܚܙܝ̈ܬܐ ܒܝܕ ܗܕܐ ܬܘܣܦܬܐ.",
    nothingEquipped: "ܠܝܬ ܡܕܡ ܦܠܝܚܐ. ܐܣܩ ܨܒ̈ܬܐ ܓܘ ܛܘܝܒ̈ܐ ← ܚܘܫܒܢܐ ← ܨܒ̈ܬܐ ܕܦܪܨܘܦܐ.",
    equippedBtn: "ܦܠܝܚܬܐ",
    use: "ܦܠܚ",
    replace: "ܫܚܠܦ؟",
    saving: "ܒܢܛܪܐ…",
    failed: "ܠܐ ܦܠܚܠܗ",
    "download.avatarDecoration": "ܐܚܬ ܗܕܐ ܨܒܬܐ ܕܨܘܪܬܐ",
    "download.profileEffect": "ܐܚܬ ܗܕܐ ܡܥܒܕܢܘܬܐ ܕܦܪܨܘܦܐ",
    "download.frameTop": "ܐܚܬ ܗܢܐ ܬܚܘܡܐ ܕܦܪܨܘܦܐ (ܠܥܠ)",
    "download.frameBottom": "ܐܚܬ ܗܢܐ ܬܚܘܡܐ ܕܦܪܨܘܦܐ (ܠܬܚܬ)",
    "download.nameplate": "ܐܚܬ ܗܢܐ ܠܘܚܐ ܕܫܡܐ",
    "alreadyYours.avatarDecoration": "ܡܢ ܩܕܡ ܨܒܬܐ ܕܨܘܪܬܐ ܕܝܘܟ ܝܠܗ̇",
    "alreadyYours.profileEffect": "ܡܢ ܩܕܡ ܡܥܒܕܢܘܬܐ ܕܦܪܨܘܦܐ ܕܝܘܟ ܝܠܗ̇",
    "alreadyYours.frameTop": "ܡܢ ܩܕܡ ܬܚܘܡܐ ܕܦܪܨܘܦܐ ܕܝܘܟ (ܠܥܠ) ܝܠܗ",
    "alreadyYours.frameBottom": "ܡܢ ܩܕܡ ܬܚܘܡܐ ܕܦܪܨܘܦܐ ܕܝܘܟ (ܠܬܚܬ) ܝܠܗ",
    "alreadyYours.nameplate": "ܡܢ ܩܕܡ ܠܘܚܐ ܕܫܡܐ ܕܝܘܟ ܝܠܗ",
    "replaceYours.avatarDecoration": "ܫܚܠܦ ܨܒܬܐ ܕܨܘܪܬܐ ܕܝܘܟ ܒܗܕܐ",
    "replaceYours.profileEffect": "ܫܚܠܦ ܡܥܒܕܢܘܬܐ ܕܦܪܨܘܦܐ ܕܝܘܟ ܒܗܕܐ",
    "replaceYours.frameTop": "ܫܚܠܦ ܬܚܘܡܐ ܕܦܪܨܘܦܐ ܕܝܘܟ (ܠܥܠ) ܒܗܢܐ",
    "replaceYours.frameBottom": "ܫܚܠܦ ܬܚܘܡܐ ܕܦܪܨܘܦܐ ܕܝܘܟ (ܠܬܚܬ) ܒܗܢܐ",
    "replaceYours.nameplate": "ܫܚܠܦ ܠܘܚܐ ܕܫܡܐ ܕܝܘܟ ܒܗܢܐ",
    "useAs.avatarDecoration": "ܦܠܚ ܐܝܟ ܨܒܬܐ ܕܨܘܪܬܐ ܕܝܘܟ",
    "useAs.profileEffect": "ܦܠܚ ܐܝܟ ܡܥܒܕܢܘܬܐ ܕܦܪܨܘܦܐ ܕܝܘܟ",
    "useAs.frameTop": "ܦܠܚ ܐܝܟ ܬܚܘܡܐ ܕܦܪܨܘܦܐ ܕܝܘܟ (ܠܥܠ)",
    "useAs.frameBottom": "ܦܠܚ ܐܝܟ ܬܚܘܡܐ ܕܦܪܨܘܦܐ ܕܝܘܟ (ܠܬܚܬ)",
    "useAs.nameplate": "ܦܠܚ ܐܝܟ ܠܘܚܐ ܕܫܡܐ ܕܝܘܟ",
  },
  de: {
    "label.avatarDecoration": "Avatar-Dekoration",
    "label.profileEffect": "Profileffekt",
    "label.frameTop": "Profilrahmen (oben)",
    "label.frameBottom": "Profilrahmen (unten)",
    "label.nameplate": "Namensschild",
    "hint.avatarDecoration": "Legt sich in Mitgliederlisten, Verläufen und Profilen über deinen Avatar. Quadratisches, transparentes PNG, GIF, WebP, AVIF, JPEG XL oder SVG.",
    "hint.profileEffect": "Animierte Überlagerung über deiner Profilkarte. Transparentes PNG, GIF, WebP, AVIF, JPEG XL oder SVG.",
    "hint.frameTop": "Grafik über deiner Profilkarte.",
    "hint.frameBottom": "Grafik unter deiner Profilkarte.",
    "hint.nameplate": "Hintergrund für deine Zeilen in Mitgliederlisten und Direktnachrichten. Bild oder WebM-Schleife.",
    "fileType.image": "Wähle eine Datei im Format PNG, JPEG, GIF, WebP, AVIF, JPEG XL oder SVG.",
    "fileType.nameplate": "Wähle eine Datei im Format PNG, JPEG, GIF, WebP, AVIF, JPEG XL, SVG oder WebM.",
    "fileEmpty": "Die Datei scheint leer zu sein.",
    "fileTooBig": "Dateien müssen kleiner als {mb} MB sein.",
    "invalidDecoration": "Diese Dekoration ist ungültig.",
    "sectionTitle": "Profil-Dekorationen",
    "note": "Schmuck für deinen Avatar, deine Profilkarte und Mitgliederzeilen. Uploads landen im Medienspeicher deines Homeservers. Personen mit diesem Plugin sehen sie auf Servern mit erweiterten Profilen, und deine Dekorationen werden auf deine Geräte synchronisiert.",
    "refreshStores": "Dekorations-Stores aktualisieren",
    "refreshStoresTitle": "Weitere Stores in den Einstellungen dieses Plugins hinzufügen.",
    "pickOne": "Oder wähle eine aus:",
    "upload": "Hochladen",
    "remove": "Entfernen",
    "removing": "Wird entfernt…",
    "removed": "Entfernt.",
    "applying": "Wird angewendet…",
    "preparing": "Wird vorbereitet…",
    "saved": "Gespeichert: wird für Personen mit diesem Plugin überall angezeigt.",
    "uploading": "Wird hochgeladen… ({kb} KB)",
    "logIn": "Melde dich an, bevor du Dekorationen hochlädst.",
    "uploadFailed": "Hochladen fehlgeschlagen.",
    "couldNotApply": "Diese Dekoration konnte nicht angewendet werden.",
    "somethingWrong": "Etwas ist schiefgelaufen.",
    "storeLoadFailed": "Der Store unter {host} konnte nicht geladen werden: {error}",
    "unknownError": "unbekannter Fehler",
    "thirdParty": "{name} · {host} (Drittanbieter-Store, nicht geprüft)",
    "notStoreIndex": "Kein Dekorations-Store-Index.",
    "fileTooLarge": "Die Datei ist zu groß.",
    "httpError": "HTTP {status}",
    "noWebCrypto": "Store-Dateien können hier nicht geprüft werden (kein WebCrypto).",
    "storeMismatch": "Die Datei dieser Dekoration stimmt nicht mit ihrem Store-Eintrag überein.",
    "noneYet": "Noch keine Dekorationen.",
    "equippedUse": "Angelegter Schmuck, dargestellt von diesem Plugin. Mit „Verwenden“ kopierst du eine davon in deine eigenen Dekorationen.",
    "equipped": "Angelegter Schmuck, dargestellt von diesem Plugin.",
    "nothingEquipped": "Nichts angelegt. Lade Schmuck unter Einstellungen → Konto → Profil-Dekorationen hoch.",
    "equippedBtn": "Angelegt",
    "use": "Verwenden",
    "replace": "Ersetzen?",
    "saving": "Wird gespeichert…",
    "failed": "Fehlgeschlagen",
    "download.avatarDecoration": "Diese Avatar-Dekoration herunterladen",
    "download.profileEffect": "Diesen Profileffekt herunterladen",
    "download.frameTop": "Diesen Profilrahmen (oben) herunterladen",
    "download.frameBottom": "Diesen Profilrahmen (unten) herunterladen",
    "download.nameplate": "Dieses Namensschild herunterladen",
    "alreadyYours.avatarDecoration": "Bereits deine Avatar-Dekoration",
    "alreadyYours.profileEffect": "Bereits dein Profileffekt",
    "alreadyYours.frameTop": "Bereits dein Profilrahmen (oben)",
    "alreadyYours.frameBottom": "Bereits dein Profilrahmen (unten)",
    "alreadyYours.nameplate": "Bereits dein Namensschild",
    "replaceYours.avatarDecoration": "Deine Avatar-Dekoration durch diese ersetzen",
    "replaceYours.profileEffect": "Deinen Profileffekt durch diesen ersetzen",
    "replaceYours.frameTop": "Deinen Profilrahmen (oben) durch diesen ersetzen",
    "replaceYours.frameBottom": "Deinen Profilrahmen (unten) durch diesen ersetzen",
    "replaceYours.nameplate": "Dein Namensschild durch dieses ersetzen",
    "useAs.avatarDecoration": "Als deine Avatar-Dekoration verwenden",
    "useAs.profileEffect": "Als dein Profileffekt verwenden",
    "useAs.frameTop": "Als dein Profilrahmen (oben) verwenden",
    "useAs.frameBottom": "Als dein Profilrahmen (unten) verwenden",
    "useAs.nameplate": "Als dein Namensschild verwenden"
  },
  es: {
    "label.avatarDecoration": "Decoración del avatar",
    "label.profileEffect": "Efecto de perfil",
    "label.frameTop": "Marco del perfil (arriba)",
    "label.frameBottom": "Marco del perfil (abajo)",
    "label.nameplate": "Placa de nombre",
    "hint.avatarDecoration": "Se superpone a tu avatar en listas de miembros, cronologías y perfiles. PNG, GIF, WebP, AVIF, JPEG XL o SVG cuadrado y transparente.",
    "hint.profileEffect": "Superposición animada sobre tu tarjeta de perfil. PNG, GIF, WebP, AVIF, JPEG XL o SVG transparente.",
    "hint.frameTop": "Imagen sobre tu tarjeta de perfil.",
    "hint.frameBottom": "Imagen debajo de tu tarjeta de perfil.",
    "hint.nameplate": "Fondo de tus filas en listas de miembros y MD. Imagen o WebM en bucle.",
    "fileType.image": "Usa un archivo PNG, JPEG, GIF, WebP, AVIF, JPEG XL o SVG.",
    "fileType.nameplate": "Usa un archivo PNG, JPEG, GIF, WebP, AVIF, JPEG XL, SVG o WebM.",
    fileEmpty: "Ese archivo parece vacío.",
    fileTooBig: "Los archivos deben pesar menos de {mb} MB.",
    invalidDecoration: "Esa decoración no es válida.",
    sectionTitle: "Decoraciones de perfil",
    note: "Adornos para tu avatar, tu tarjeta de perfil y las filas de miembros. Las subidas van al almacén multimedia de tu servidor; las personas con este plugin las ven en servidores con perfiles extendidos, y tus decoraciones se sincronizan con tus dispositivos.",
    refreshStores: "Actualizar tiendas de decoraciones",
    refreshStoresTitle: "Añade más tiendas en los ajustes de este plugin.",
    pickOne: "O elige una:",
    upload: "Subir",
    remove: "Quitar",
    removing: "Quitando…",
    removed: "Quitado.",
    applying: "Aplicando…",
    preparing: "Preparando…",
    saved: "Guardado: se muestra en todas partes para las personas con este plugin.",
    uploading: "Subiendo… ({kb} KB)",
    logIn: "Inicia sesión antes de subir decoraciones.",
    uploadFailed: "Error al subir.",
    couldNotApply: "No se pudo aplicar esa decoración.",
    somethingWrong: "Algo salió mal.",
    storeLoadFailed: "No se pudo cargar la tienda de {host}: {error}",
    unknownError: "error desconocido",
    thirdParty: "{name} · {host} (tienda de terceros, sin revisar)",
    notStoreIndex: "No es un índice de tienda de decoraciones.",
    fileTooLarge: "El archivo es demasiado grande.",
    httpError: "HTTP {status}",
    noWebCrypto: "No se pueden comprobar los archivos de la tienda aquí (sin WebCrypto).",
    storeMismatch: "El archivo de esa decoración no coincide con su ficha en la tienda.",
    noneYet: "Aún no hay decoraciones.",
    equippedUse: "Adornos equipados, mostrados por este plugin. «Usar» copia uno en tus propias decoraciones.",
    equipped: "Adornos equipados, mostrados por este plugin.",
    nothingEquipped: "No hay nada equipado. Sube adornos en Ajustes → Cuenta → Decoraciones de perfil.",
    equippedBtn: "Equipado",
    use: "Usar",
    replace: "¿Reemplazar?",
    saving: "Guardando…",
    failed: "Error",
    "download.avatarDecoration": "Descargar esta decoración del avatar",
    "download.profileEffect": "Descargar este efecto de perfil",
    "download.frameTop": "Descargar este marco del perfil (arriba)",
    "download.frameBottom": "Descargar este marco del perfil (abajo)",
    "download.nameplate": "Descargar esta placa de nombre",
    "alreadyYours.avatarDecoration": "Ya es tu decoración del avatar",
    "alreadyYours.profileEffect": "Ya es tu efecto de perfil",
    "alreadyYours.frameTop": "Ya es tu marco del perfil (arriba)",
    "alreadyYours.frameBottom": "Ya es tu marco del perfil (abajo)",
    "alreadyYours.nameplate": "Ya es tu placa de nombre",
    "replaceYours.avatarDecoration": "Reemplazar tu decoración del avatar por esta",
    "replaceYours.profileEffect": "Reemplazar tu efecto de perfil por este",
    "replaceYours.frameTop": "Reemplazar tu marco del perfil (arriba) por este",
    "replaceYours.frameBottom": "Reemplazar tu marco del perfil (abajo) por este",
    "replaceYours.nameplate": "Reemplazar tu placa de nombre por esta",
    "useAs.avatarDecoration": "Usar como tu decoración del avatar",
    "useAs.profileEffect": "Usar como tu efecto de perfil",
    "useAs.frameTop": "Usar como tu marco del perfil (arriba)",
    "useAs.frameBottom": "Usar como tu marco del perfil (abajo)",
    "useAs.nameplate": "Usar como tu placa de nombre",
  },
  fr: {
    "label.avatarDecoration": "Décoration d'avatar",
    "label.profileEffect": "Effet de profil",
    "label.frameTop": "Cadre de profil (haut)",
    "label.frameBottom": "Cadre de profil (bas)",
    "label.nameplate": "Plaque de nom",
    "hint.avatarDecoration": "Se superpose à votre avatar dans les listes de membres, les fils et les profils. PNG, GIF, WebP, AVIF, JPEG XL ou SVG carré et transparent.",
    "hint.profileEffect": "Superposition animée sur votre carte de profil. PNG, GIF, WebP, AVIF, JPEG XL ou SVG transparent.",
    "hint.frameTop": "Visuel au-dessus de votre carte de profil.",
    "hint.frameBottom": "Visuel sous votre carte de profil.",
    "hint.nameplate": "Fond de vos lignes dans les listes de membres et les MP. Image ou WebM en boucle.",
    "fileType.image": "Choisissez un fichier PNG, JPEG, GIF, WebP, AVIF, JPEG XL ou SVG.",
    "fileType.nameplate": "Choisissez un fichier PNG, JPEG, GIF, WebP, AVIF, JPEG XL, SVG ou WebM.",
    fileEmpty: "Ce fichier semble vide.",
    fileTooBig: "Les fichiers doivent faire moins de {mb} Mo.",
    invalidDecoration: "Cette décoration n'est pas valide.",
    sectionTitle: "Décorations de profil",
    note: "Ornements pour votre avatar, votre carte de profil et vos lignes de membre. Les fichiers envoyés sont stockés sur votre serveur d'accueil ; les personnes qui utilisent ce plugin les voient sur les serveurs prenant en charge les profils étendus, et vos décorations se synchronisent sur vos appareils.",
    refreshStores: "Actualiser les boutiques de décorations",
    refreshStoresTitle: "Ajoutez d'autres boutiques dans les paramètres de ce plugin.",
    pickOne: "Ou choisissez-en une :",
    upload: "Envoyer",
    remove: "Retirer",
    removing: "Retrait en cours…",
    removed: "Retiré.",
    applying: "Application en cours…",
    preparing: "Préparation…",
    saved: "Enregistré : visible partout pour les personnes qui ont ce plugin.",
    uploading: "Envoi en cours… ({kb} ko)",
    logIn: "Connectez-vous avant d'envoyer des décorations.",
    uploadFailed: "Échec de l'envoi.",
    couldNotApply: "Impossible d'appliquer cette décoration.",
    somethingWrong: "Une erreur s'est produite.",
    storeLoadFailed: "Impossible de charger la boutique sur {host} : {error}",
    unknownError: "erreur inconnue",
    thirdParty: "{name} · {host} (boutique tierce, non vérifiée)",
    notStoreIndex: "Ce n'est pas un index de boutique de décorations.",
    fileTooLarge: "Le fichier est trop volumineux.",
    httpError: "HTTP {status}",
    noWebCrypto: "Impossible de vérifier les fichiers de la boutique ici (pas de WebCrypto).",
    storeMismatch: "Le fichier de cette décoration ne correspond pas à sa fiche dans la boutique.",
    noneYet: "Aucune décoration pour le moment.",
    equippedUse: "Ornements équipés, affichés par ce plugin. « Utiliser » en copie un dans vos propres décorations.",
    equipped: "Ornements équipés, affichés par ce plugin.",
    nothingEquipped: "Rien d'équipé. Envoyez des ornements dans Paramètres → Compte → Décorations de profil.",
    equippedBtn: "Équipé",
    use: "Utiliser",
    replace: "Remplacer ?",
    saving: "Enregistrement…",
    failed: "Échec",
    "download.avatarDecoration": "Télécharger cette décoration d'avatar",
    "download.profileEffect": "Télécharger cet effet de profil",
    "download.frameTop": "Télécharger ce cadre de profil (haut)",
    "download.frameBottom": "Télécharger ce cadre de profil (bas)",
    "download.nameplate": "Télécharger cette plaque de nom",
    "alreadyYours.avatarDecoration": "Déjà votre décoration d'avatar",
    "alreadyYours.profileEffect": "Déjà votre effet de profil",
    "alreadyYours.frameTop": "Déjà votre cadre de profil (haut)",
    "alreadyYours.frameBottom": "Déjà votre cadre de profil (bas)",
    "alreadyYours.nameplate": "Déjà votre plaque de nom",
    "replaceYours.avatarDecoration": "Remplacer votre décoration d'avatar par celle-ci",
    "replaceYours.profileEffect": "Remplacer votre effet de profil par celui-ci",
    "replaceYours.frameTop": "Remplacer votre cadre de profil (haut) par celui-ci",
    "replaceYours.frameBottom": "Remplacer votre cadre de profil (bas) par celui-ci",
    "replaceYours.nameplate": "Remplacer votre plaque de nom par celle-ci",
    "useAs.avatarDecoration": "Utiliser comme décoration d'avatar",
    "useAs.profileEffect": "Utiliser comme effet de profil",
    "useAs.frameTop": "Utiliser comme cadre de profil (haut)",
    "useAs.frameBottom": "Utiliser comme cadre de profil (bas)",
    "useAs.nameplate": "Utiliser comme plaque de nom",
  },
  ja: {
    "label.avatarDecoration": "アバターの装飾",
    "label.profileEffect": "プロフィールエフェクト",
    "label.frameTop": "プロフィールフレーム（上）",
    "label.frameBottom": "プロフィールフレーム（下）",
    "label.nameplate": "ネームプレート",
    "hint.avatarDecoration": "メンバー一覧、タイムライン、プロフィールでアバターに重ねて表示されます。透明な正方形の PNG、GIF、WebP、AVIF、JPEG XL、SVG。",
    "hint.profileEffect": "プロフィールカードに重ねて表示されるアニメーション。透明な PNG、GIF、WebP、AVIF、JPEG XL、SVG。",
    "hint.frameTop": "プロフィールカードの上に表示される画像。",
    "hint.frameBottom": "プロフィールカードの下に表示される画像。",
    "hint.nameplate": "メンバー一覧とDMで自分の行の背景になります。画像またはループする WebM。",
    "fileType.image": "PNG、JPEG、GIF、WebP、AVIF、JPEG XL、SVG のファイルを選んでください。",
    "fileType.nameplate": "PNG、JPEG、GIF、WebP、AVIF、JPEG XL、SVG、WebM のファイルを選んでください。",
    "fileEmpty": "このファイルは空のようです。",
    "fileTooBig": "ファイルは {mb} MB 未満である必要があります。",
    "invalidDecoration": "この装飾は無効です。",
    "sectionTitle": "プロフィールの装飾",
    "note": "アバター、プロフィールカード、メンバーの行に付ける装飾です。アップロードはホームサーバーのメディアストアに保存されます。このプラグインを使う人は、拡張プロフィールに対応したサーバー上でそれを見られ、あなたの装飾は端末間で同期されます。",
    "refreshStores": "装飾ストアを更新",
    "refreshStoresTitle": "このプラグインの設定でストアを追加できます。",
    "pickOne": "または選択:",
    "upload": "アップロード",
    "remove": "削除",
    "removing": "削除中…",
    "removed": "削除しました。",
    "applying": "適用中…",
    "preparing": "準備中…",
    "saved": "保存しました。このプラグインを使う人には、どこにでも表示されます。",
    "uploading": "アップロード中… ({kb} KB)",
    "logIn": "装飾をアップロードする前にログインしてください。",
    "uploadFailed": "アップロードに失敗しました。",
    "couldNotApply": "この装飾を適用できませんでした。",
    "somethingWrong": "問題が発生しました。",
    "storeLoadFailed": "{host} のストアを読み込めませんでした: {error}",
    "unknownError": "不明なエラー",
    "thirdParty": "{name} · {host}（サードパーティのストア、未審査）",
    "notStoreIndex": "装飾ストアのインデックスではありません。",
    "fileTooLarge": "ファイルが大きすぎます。",
    "httpError": "HTTP {status}",
    "noWebCrypto": "ここではストアのファイルを確認できません（WebCrypto がありません）。",
    "storeMismatch": "この装飾のファイルは、ストアの掲載内容と一致しません。",
    "noneYet": "装飾はまだありません。",
    "equippedUse": "装着中の装飾です。このプラグインで表示されます。「使用」を押すと、その装飾を自分の装飾にコピーできます。",
    "equipped": "装着中の装飾です。このプラグインで表示されます。",
    "nothingEquipped": "装着中の装飾はありません。設定 → アカウント → プロフィールの装飾 からアップロードできます。",
    "equippedBtn": "装着中",
    "use": "使用",
    "replace": "置き換えますか？",
    "saving": "保存中…",
    "failed": "失敗",
    "download.avatarDecoration": "このアバターの装飾をダウンロード",
    "download.profileEffect": "このプロフィールエフェクトをダウンロード",
    "download.frameTop": "このプロフィールフレーム（上）をダウンロード",
    "download.frameBottom": "このプロフィールフレーム（下）をダウンロード",
    "download.nameplate": "このネームプレートをダウンロード",
    "alreadyYours.avatarDecoration": "すでに設定中のアバターの装飾です",
    "alreadyYours.profileEffect": "すでに設定中のプロフィールエフェクトです",
    "alreadyYours.frameTop": "すでに設定中のプロフィールフレーム（上）です",
    "alreadyYours.frameBottom": "すでに設定中のプロフィールフレーム（下）です",
    "alreadyYours.nameplate": "すでに設定中のネームプレートです",
    "replaceYours.avatarDecoration": "設定中のアバターの装飾を、これに置き換えます",
    "replaceYours.profileEffect": "設定中のプロフィールエフェクトを、これに置き換えます",
    "replaceYours.frameTop": "設定中のプロフィールフレーム（上）を、これに置き換えます",
    "replaceYours.frameBottom": "設定中のプロフィールフレーム（下）を、これに置き換えます",
    "replaceYours.nameplate": "設定中のネームプレートを、これに置き換えます",
    "useAs.avatarDecoration": "アバターの装飾として使用",
    "useAs.profileEffect": "プロフィールエフェクトとして使用",
    "useAs.frameTop": "プロフィールフレーム（上）として使用",
    "useAs.frameBottom": "プロフィールフレーム（下）として使用",
    "useAs.nameplate": "ネームプレートとして使用"
  },
  pt: {
    "label.avatarDecoration": "Decoração de avatar",
    "label.profileEffect": "Efeito de perfil",
    "label.frameTop": "Moldura do perfil (topo)",
    "label.frameBottom": "Moldura do perfil (base)",
    "label.nameplate": "Placa de nome",
    "hint.avatarDecoration": "Aparece sobre seu avatar nas listas de membros, linhas do tempo e perfis. PNG, GIF, WebP, AVIF, JPEG XL ou SVG quadrado e transparente.",
    "hint.profileEffect": "Sobreposição animada no seu cartão de perfil. PNG, GIF, WebP, AVIF, JPEG XL ou SVG transparente.",
    "hint.frameTop": "Arte acima do seu cartão de perfil.",
    "hint.frameBottom": "Arte abaixo do seu cartão de perfil.",
    "hint.nameplate": "Fundo das suas linhas nas listas de membros e nas DMs. Imagem ou WebM em loop.",
    "fileType.image": "Use um arquivo PNG, JPEG, GIF, WebP, AVIF, JPEG XL ou SVG.",
    "fileType.nameplate": "Use um arquivo PNG, JPEG, GIF, WebP, AVIF, JPEG XL, SVG ou WebM.",
    fileEmpty: "Este arquivo parece vazio.",
    fileTooBig: "Os arquivos devem ter menos de {mb} MB.",
    invalidDecoration: "Essa decoração não é válida.",
    sectionTitle: "Decorações de perfil",
    note: "Detalhes para seu avatar, cartão de perfil e linhas de membros. Os envios ficam no armazenamento de mídia do seu homeserver; as pessoas que usam este plugin os veem em servidores com perfis estendidos, e suas decorações sincronizam entre seus dispositivos.",
    refreshStores: "Atualizar lojas de decorações",
    refreshStoresTitle: "Adicione mais lojas nas configurações deste plugin.",
    pickOne: "Ou escolha um:",
    upload: "Enviar",
    remove: "Remover",
    removing: "Removendo…",
    removed: "Removido.",
    applying: "Aplicando…",
    preparing: "Preparando…",
    saved: "Salvo: aparece em todos os lugares para as pessoas com este plugin.",
    uploading: "Enviando… ({kb} KB)",
    logIn: "Entre antes de enviar decorações.",
    uploadFailed: "Falha ao enviar.",
    couldNotApply: "Não foi possível aplicar essa decoração.",
    somethingWrong: "Algo deu errado.",
    storeLoadFailed: "Não foi possível carregar a loja em {host}: {error}",
    unknownError: "erro desconhecido",
    thirdParty: "{name} · {host} (loja de terceiros, não revisada)",
    notStoreIndex: "Não é um índice de loja de decorações.",
    fileTooLarge: "O arquivo é grande demais.",
    httpError: "HTTP {status}",
    noWebCrypto: "Não é possível verificar os arquivos da loja aqui (sem WebCrypto).",
    storeMismatch: "O arquivo desta decoração não corresponde à sua listagem na loja.",
    noneYet: "Nenhuma decoração ainda.",
    equippedUse: "Enfeites equipados, exibidos por este plugin. \"Usar\" copia um para suas próprias decorações.",
    equipped: "Enfeites equipados, exibidos por este plugin.",
    nothingEquipped: "Nada equipado. Envie enfeites em Configurações → Conta → Decorações de perfil.",
    equippedBtn: "Equipado",
    use: "Usar",
    replace: "Substituir?",
    saving: "Salvando…",
    failed: "Falhou",
    "download.avatarDecoration": "Baixar esta decoração de avatar",
    "download.profileEffect": "Baixar este efeito de perfil",
    "download.frameTop": "Baixar esta moldura do perfil (topo)",
    "download.frameBottom": "Baixar esta moldura do perfil (base)",
    "download.nameplate": "Baixar esta placa de nome",
    "alreadyYours.avatarDecoration": "Já é sua decoração de avatar",
    "alreadyYours.profileEffect": "Já é seu efeito de perfil",
    "alreadyYours.frameTop": "Já é sua moldura do perfil (topo)",
    "alreadyYours.frameBottom": "Já é sua moldura do perfil (base)",
    "alreadyYours.nameplate": "Já é sua placa de nome",
    "replaceYours.avatarDecoration": "Substituir sua decoração de avatar por esta",
    "replaceYours.profileEffect": "Substituir seu efeito de perfil por este",
    "replaceYours.frameTop": "Substituir sua moldura do perfil (topo) por esta",
    "replaceYours.frameBottom": "Substituir sua moldura do perfil (base) por esta",
    "replaceYours.nameplate": "Substituir sua placa de nome por esta",
    "useAs.avatarDecoration": "Usar como sua decoração de avatar",
    "useAs.profileEffect": "Usar como seu efeito de perfil",
    "useAs.frameTop": "Usar como sua moldura do perfil (topo)",
    "useAs.frameBottom": "Usar como sua moldura do perfil (base)",
    "useAs.nameplate": "Usar como sua placa de nome",
  },
  ru: {
    "label.avatarDecoration": "Декорация аватара",
    "label.profileEffect": "Эффект профиля",
    "label.frameTop": "Рамка профиля (сверху)",
    "label.frameBottom": "Рамка профиля (снизу)",
    "label.nameplate": "Табличка с именем",
    "hint.avatarDecoration": "Накладывается на аватар в списках участников, лентах и профилях. Квадратный прозрачный PNG, GIF, WebP, AVIF, JPEG XL или SVG.",
    "hint.profileEffect": "Анимированное наложение поверх карточки профиля. Прозрачный PNG, GIF, WebP, AVIF, JPEG XL или SVG.",
    "hint.frameTop": "Изображение над карточкой профиля.",
    "hint.frameBottom": "Изображение под карточкой профиля.",
    "hint.nameplate": "Фон для строк в списках участников и личных чатах. Изображение или зацикленный WebM.",
    "fileType.image": "Выберите файл PNG, JPEG, GIF, WebP, AVIF, JPEG XL или SVG.",
    "fileType.nameplate": "Выберите файл PNG, JPEG, GIF, WebP, AVIF, JPEG XL, SVG или WebM.",
    fileEmpty: "Файл, похоже, пустой.",
    fileTooBig: "Файлы должны быть меньше {mb} МБ.",
    invalidDecoration: "Эта декорация недопустима.",
    sectionTitle: "Декорации профиля",
    note: "Украшения для аватара, карточки профиля и строк участников. Загрузки хранятся в медиахранилище вашего домашнего сервера. Люди с этим плагином видят их на серверах с расширенными профилями, а ваши декорации синхронизируются между устройствами.",
    refreshStores: "Обновить магазины декораций",
    refreshStoresTitle: "Добавить магазины можно в настройках этого плагина.",
    pickOne: "Или выберите:",
    upload: "Загрузить",
    remove: "Удалить",
    removing: "Удаление…",
    removed: "Удалено.",
    applying: "Применение…",
    preparing: "Подготовка…",
    saved: "Сохранено: отображается у всех, у кого есть этот плагин.",
    uploading: "Загрузка… ({kb} КБ)",
    logIn: "Войдите, прежде чем загружать декорации.",
    uploadFailed: "Не удалось загрузить.",
    couldNotApply: "Не удалось применить эту декорацию.",
    somethingWrong: "Что-то пошло не так.",
    storeLoadFailed: "Не удалось загрузить магазин на {host}: {error}",
    unknownError: "неизвестная ошибка",
    thirdParty: "{name} · {host} (сторонний магазин, не проверен)",
    notStoreIndex: "Это не индекс магазина декораций.",
    fileTooLarge: "Файл слишком большой.",
    httpError: "HTTP {status}",
    noWebCrypto: "Здесь нельзя проверить файлы магазина (нет WebCrypto).",
    storeMismatch: "Файл этой декорации не совпадает с описанием в магазине.",
    noneYet: "Декораций пока нет.",
    equippedUse: "Используемые украшения; их показывает этот плагин. «Использовать» копирует украшение в ваши декорации.",
    equipped: "Используемые украшения; их показывает этот плагин.",
    nothingEquipped: "Украшений нет. Загрузите их в разделе «Настройки → Учётная запись → Декорации профиля».",
    equippedBtn: "Используется",
    use: "Использовать",
    replace: "Заменить?",
    saving: "Сохранение…",
    failed: "Ошибка",
    "download.avatarDecoration": "Скачать эту декорацию аватара",
    "download.profileEffect": "Скачать этот эффект профиля",
    "download.frameTop": "Скачать эту рамку профиля (сверху)",
    "download.frameBottom": "Скачать эту рамку профиля (снизу)",
    "download.nameplate": "Скачать эту табличку с именем",
    "alreadyYours.avatarDecoration": "Уже ваша декорация аватара",
    "alreadyYours.profileEffect": "Уже ваш эффект профиля",
    "alreadyYours.frameTop": "Уже ваша рамка профиля (сверху)",
    "alreadyYours.frameBottom": "Уже ваша рамка профиля (снизу)",
    "alreadyYours.nameplate": "Уже ваша табличка с именем",
    "replaceYours.avatarDecoration": "Заменить вашу декорацию аватара на эту",
    "replaceYours.profileEffect": "Заменить ваш эффект профиля на этот",
    "replaceYours.frameTop": "Заменить вашу рамку профиля (сверху) на эту",
    "replaceYours.frameBottom": "Заменить вашу рамку профиля (снизу) на эту",
    "replaceYours.nameplate": "Заменить вашу табличку с именем на эту",
    "useAs.avatarDecoration": "Использовать как вашу декорацию аватара",
    "useAs.profileEffect": "Использовать как ваш эффект профиля",
    "useAs.frameTop": "Использовать как вашу рамку профиля (сверху)",
    "useAs.frameBottom": "Использовать как вашу рамку профиля (снизу)",
    "useAs.nameplate": "Использовать как вашу табличку с именем",
  },
  uk: {
    "label.avatarDecoration": "Декорація аватара",
    "label.profileEffect": "Ефект профілю",
    "label.frameTop": "Рамка профілю (зверху)",
    "label.frameBottom": "Рамка профілю (знизу)",
    "label.nameplate": "Табличка з іменем",
    "hint.avatarDecoration": "Накладається на аватар у списках учасників, стрічках і профілях. Квадратний прозорий PNG, GIF, WebP, AVIF, JPEG XL або SVG.",
    "hint.profileEffect": "Анімоване накладання поверх картки профілю. Прозорий PNG, GIF, WebP, AVIF, JPEG XL або SVG.",
    "hint.frameTop": "Зображення над карткою профілю.",
    "hint.frameBottom": "Зображення під карткою профілю.",
    "hint.nameplate": "Тло для ваших рядків у списках учасників і особистих чатах. Зображення або зациклений WebM.",
    "fileType.image": "Виберіть файл PNG, JPEG, GIF, WebP, AVIF, JPEG XL або SVG.",
    "fileType.nameplate": "Виберіть файл PNG, JPEG, GIF, WebP, AVIF, JPEG XL, SVG або WebM.",
    fileEmpty: "Здається, файл порожній.",
    fileTooBig: "Файли мають бути меншими за {mb} МБ.",
    invalidDecoration: "Ця декорація недійсна.",
    sectionTitle: "Декорації профілю",
    note: "Прикраси для вашого аватара, картки профілю та рядків учасників. Завантаження зберігаються в медіасховищі вашого домашнього сервера. Люди з цим плагіном бачать їх на серверах із розширеними профілями, а ваші декорації синхронізуються між пристроями.",
    refreshStores: "Оновити магазини декорацій",
    refreshStoresTitle: "Додати більше магазинів можна в налаштуваннях цього плагіна.",
    pickOne: "Або оберіть:",
    upload: "Вивантажити",
    remove: "Вилучити",
    removing: "Вилучення…",
    removed: "Вилучено.",
    applying: "Застосування…",
    preparing: "Підготовка…",
    saved: "Збережено: показується всюди для тих, хто має цей плагін.",
    uploading: "Вивантаження… ({kb} КБ)",
    logIn: "Увійдіть, перш ніж вивантажувати декорації.",
    uploadFailed: "Не вдалося вивантажити.",
    couldNotApply: "Не вдалося застосувати цю декорацію.",
    somethingWrong: "Щось пішло не так.",
    storeLoadFailed: "Не вдалося завантажити магазин на {host}: {error}",
    unknownError: "невідома помилка",
    thirdParty: "{name} · {host} (сторонній магазин, не перевірено)",
    notStoreIndex: "Це не індекс магазину декорацій.",
    fileTooLarge: "Файл завеликий.",
    httpError: "HTTP {status}",
    noWebCrypto: "Тут не можна перевірити файли магазину (немає WebCrypto).",
    storeMismatch: "Файл цієї декорації не відповідає опису в магазині.",
    noneYet: "Декорацій поки немає.",
    equippedUse: "Встановлені прикраси; їх показує цей плагін. «Використати» копіює прикрасу до ваших декорацій.",
    equipped: "Встановлені прикраси; їх показує цей плагін.",
    nothingEquipped: "Нічого не встановлено. Вивантажте прикраси в розділі «Налаштування → Обліковий запис → Декорації профілю».",
    equippedBtn: "Встановлено",
    use: "Використати",
    replace: "Замінити?",
    saving: "Збереження…",
    failed: "Помилка",
    "download.avatarDecoration": "Завантажити цю декорацію аватара",
    "download.profileEffect": "Завантажити цей ефект профілю",
    "download.frameTop": "Завантажити цю рамку профілю (зверху)",
    "download.frameBottom": "Завантажити цю рамку профілю (знизу)",
    "download.nameplate": "Завантажити цю табличку з іменем",
    "alreadyYours.avatarDecoration": "Вже ваша декорація аватара",
    "alreadyYours.profileEffect": "Вже ваш ефект профілю",
    "alreadyYours.frameTop": "Вже ваша рамка профілю (зверху)",
    "alreadyYours.frameBottom": "Вже ваша рамка профілю (знизу)",
    "alreadyYours.nameplate": "Вже ваша табличка з іменем",
    "replaceYours.avatarDecoration": "Замінити вашу декорацію аватара цією",
    "replaceYours.profileEffect": "Замінити ваш ефект профілю цим",
    "replaceYours.frameTop": "Замінити вашу рамку профілю (зверху) цією",
    "replaceYours.frameBottom": "Замінити вашу рамку профілю (знизу) цією",
    "replaceYours.nameplate": "Замінити вашу табличку з іменем цією",
    "useAs.avatarDecoration": "Використати як вашу декорацію аватара",
    "useAs.profileEffect": "Використати як ваш ефект профілю",
    "useAs.frameTop": "Використати як вашу рамку профілю (зверху)",
    "useAs.frameBottom": "Використати як вашу рамку профілю (знизу)",
    "useAs.nameplate": "Використати як вашу табличку з іменем",
  },
  zh: {
    "label.avatarDecoration": "头像装饰",
    "label.profileEffect": "个人资料特效",
    "label.frameTop": "个人资料边框（上）",
    "label.frameBottom": "个人资料边框（下）",
    "label.nameplate": "名牌",
    "hint.avatarDecoration": "叠加在成员列表、时间线和个人资料中的头像上。正方形透明 PNG、GIF、WebP、AVIF、JPEG XL 或 SVG。",
    "hint.profileEffect": "覆盖在个人资料卡片上的动画。透明 PNG、GIF、WebP、AVIF、JPEG XL 或 SVG。",
    "hint.frameTop": "显示在个人资料卡片上方的图案。",
    "hint.frameBottom": "显示在个人资料卡片下方的图案。",
    "hint.nameplate": "成员列表和私信中你所在行的背景。图片或循环 WebM。",
    "fileType.image": "请选择 PNG、JPEG、GIF、WebP、AVIF、JPEG XL 或 SVG 文件。",
    "fileType.nameplate": "请选择 PNG、JPEG、GIF、WebP、AVIF、JPEG XL、SVG 或 WebM 文件。",
    "fileEmpty": "该文件似乎是空的。",
    "fileTooBig": "文件必须小于 {mb} MB。",
    "invalidDecoration": "该装饰无效。",
    "sectionTitle": "个人资料装饰",
    "note": "用于你的头像、个人资料卡片和成员行的装饰。上传的文件会存入你的主服务器媒体库；使用此插件的人在支持扩展资料的服务器上可以看到它们，你的装饰会同步到你的设备。",
    "refreshStores": "刷新装饰商店",
    "refreshStoresTitle": "可在此插件的设置中添加更多商店。",
    "pickOne": "或选择一个：",
    "upload": "上传",
    "remove": "移除",
    "removing": "正在移除…",
    "removed": "已移除。",
    "applying": "正在应用…",
    "preparing": "正在准备…",
    "saved": "已保存，对使用此插件的人全部可见。",
    "uploading": "正在上传…（{kb} KB）",
    "logIn": "上传装饰前请先登录。",
    "uploadFailed": "上传失败。",
    "couldNotApply": "无法应用该装饰。",
    "somethingWrong": "出了点问题。",
    "storeLoadFailed": "无法加载 {host} 上的商店：{error}",
    "unknownError": "未知错误",
    "thirdParty": "{name} · {host}（第三方商店，未经审核）",
    "notStoreIndex": "这不是装饰商店索引。",
    "fileTooLarge": "文件太大。",
    "httpError": "HTTP {status}",
    "noWebCrypto": "无法在此检查商店文件（没有 WebCrypto）。",
    "storeMismatch": "该装饰的文件与其商店列表不符。",
    "noneYet": "还没有装饰。",
    "equippedUse": "已佩戴的装饰，由此插件显示。“使用”会将其复制到你自己的装饰中。",
    "equipped": "已佩戴的装饰，由此插件显示。",
    "nothingEquipped": "未佩戴任何装饰。请在 设置 → 账户 → 个人资料装饰 中上传。",
    "equippedBtn": "已佩戴",
    "use": "使用",
    "replace": "替换？",
    "saving": "正在保存…",
    "failed": "失败",
    "download.avatarDecoration": "下载此头像装饰",
    "download.profileEffect": "下载此个人资料特效",
    "download.frameTop": "下载此个人资料边框（上）",
    "download.frameBottom": "下载此个人资料边框（下）",
    "download.nameplate": "下载此名牌",
    "alreadyYours.avatarDecoration": "已是你的头像装饰",
    "alreadyYours.profileEffect": "已是你的个人资料特效",
    "alreadyYours.frameTop": "已是你的个人资料边框（上）",
    "alreadyYours.frameBottom": "已是你的个人资料边框（下）",
    "alreadyYours.nameplate": "已是你的名牌",
    "replaceYours.avatarDecoration": "用此替换你的头像装饰",
    "replaceYours.profileEffect": "用此替换你的个人资料特效",
    "replaceYours.frameTop": "用此替换你的个人资料边框（上）",
    "replaceYours.frameBottom": "用此替换你的个人资料边框（下）",
    "replaceYours.nameplate": "用此替换你的名牌",
    "useAs.avatarDecoration": "用作你的头像装饰",
    "useAs.profileEffect": "用作你的个人资料特效",
    "useAs.frameTop": "用作你的个人资料边框（上）",
    "useAs.frameBottom": "用作你的个人资料边框（下）",
    "useAs.nameplate": "用作你的名牌"
  }
};

// The translator of src/plugin-i18n/index.ts, as plain JS.
function pluralLanguage(language) {
  return language === "aii" ? "en" : language;
}
function translator(catalogues, tag = globalThis.document?.documentElement.lang ?? "") {
  const base = tag.toLowerCase().split("-")[0];
  const language = Object.hasOwn(catalogues, base) ? base : "en";
  const plurals = new Intl.PluralRules(pluralLanguage(language));
  return (key, params = {}) => {
    const message = catalogues[language][key] ?? catalogues.en[key];
    const text = typeof message === "string" ? message : (message[plurals.select(Number(params.count))] ?? message.other ?? "");
    return text.replace(/\{(\w+)\}/g, (whole, name) => name in params ? String(params[name]) : whole);
  };
}
var t = translator(MESSAGES);

// src/profile-decorations/decorations.ts
// A transparent poster for every <video> we create: Android WebView otherwise
// paints its own gray play-button placeholder until the first frame decodes,
// which on mobile (no hover to start playback) can be never.
var BLANK_POSTER = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
var ACCOUNT_DATA_KEY = "org.zam.community.profile-decorations";
var PROFILE_FIELD_KEY = "org.zam.community.decorations";
var STORAGE_KEY = "decorations";
var MAX_FILE_BYTES = 8 * 1024 * 1024;
var SLOTS = [
  "avatarDecoration",
  "profileEffect",
  "frameTop",
  "frameBottom",
  "nameplate"
];
var IMAGE_MIMES = /* @__PURE__ */ new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/jxl",
  // Shown only through Zam's sanitizer (see DecorationStore.imageUrl).
  "image/svg+xml"
  // Browsers report animated PNG/WebP under the still-image MIME types, so
  // no extra entries are needed for the APNG test assets.
]);
var VIDEO_MIMES = /* @__PURE__ */ new Set(["video/webm"]);
var SVG_MIME = "image/svg+xml";
function isSvgMime(mime) {
  return typeof mime === "string" && mime.toLowerCase() === SVG_MIME;
}
// The name a decoration is saved under (see uploadFile), which other users read:
// kept in English. The screen text is t("label.<slot>").
var SLOT_LABELS = {
  avatarDecoration: "Avatar decoration",
  profileEffect: "Profile effect",
  frameTop: "Profile frame (top)",
  frameBottom: "Profile frame (bottom)",
  nameplate: "Nameplate"
};
function slotLabel(slot) {
  return t(`label.${slot}`);
}
function slotHint(slot) {
  return t(`hint.${slot}`);
}
function slotAccept(slot) {
  const images = "image/png,image/jpeg,image/gif,image/webp,image/avif,image/jxl,image/svg+xml,.avif,.jxl,.svg";
  return slot === "nameplate" ? `${images},video/webm` : images;
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isMxcUrl(value) {
  return typeof value === "string" && parseMxc(value) !== null;
}
function parseMxc(value) {
  if (!value.startsWith("mxc://")) return null;
  const rest = value.slice("mxc://".length);
  if (!rest || rest.includes("?") || rest.includes("#")) return null;
  const slash = rest.indexOf("/");
  if (slash <= 0 || slash === rest.length - 1) return null;
  const serverName = rest.slice(0, slash);
  const mediaId = rest.slice(slash + 1);
  if (!serverName || !mediaId) return null;
  if (mediaId.includes("/") || mediaId === "." || mediaId === ".." || serverName.includes("/")) {
    return null;
  }
  return { serverName, mediaId };
}
function mxcToHttpUrl(baseUrl, mxc, width = 0, height, method = "crop") {
  let base;
  try {
    base = new URL(baseUrl);
  } catch {
    return null;
  }
  if (base.protocol !== "http:" && base.protocol !== "https:") return null;
  const parsed = parseMxc(mxc);
  if (!parsed) return null;
  const server = encodeURIComponent(parsed.serverName);
  const media = encodeURIComponent(parsed.mediaId);
  const origin = `${base.protocol}//${base.host}`;
  if (width > 0) {
    const h3 = height ?? width;
    return `${origin}/_matrix/client/v1/media/thumbnail/${server}/${media}?width=${width}&height=${h3}&method=${method}&animated=true`;
  }
  return `${origin}/_matrix/client/v1/media/download/${server}/${media}`;
}
function fileProblem(slot, mime, size) {
  const allowed = slot === "nameplate" ? /* @__PURE__ */ new Set([...IMAGE_MIMES, ...VIDEO_MIMES]) : IMAGE_MIMES;
  if (!allowed.has(mime.toLowerCase())) {
    return slot === "nameplate" ? t("fileType.nameplate") : t("fileType.image");
  }
  if (!Number.isFinite(size) || size <= 0) return t("fileEmpty");
  if (size > MAX_FILE_BYTES)
    return t("fileTooBig", { mb: MAX_FILE_BYTES / 1024 / 1024 });
  return null;
}
function sanitizeMime(mime) {
  if (typeof mime !== "string") return null;
  const lower = mime.toLowerCase();
  if (IMAGE_MIMES.has(lower) || VIDEO_MIMES.has(lower)) return lower;
  return null;
}
function sanitizeDecorationValue(value) {
  if (!isRecord(value)) return null;
  if (!isMxcUrl(value.mxc)) return null;
  const mime = sanitizeMime(value.mime);
  if (!mime) return null;
  const name = typeof value.name === "string" && value.name.trim() ? value.name.trim().slice(0, 128) : "decoration";
  const out = { mxc: value.mxc, mime, name };
  // Optional per-decoration size, as a whole percent of the avatar (Matrix
  // events reject floats). Older versions ignore it and draw at 130%.
  if (Number.isInteger(value.scalePct) && value.scalePct >= 100 && value.scalePct <= 250) {
    out.scalePct = value.scalePct;
  }
  return out;
}
function sanitizeDecorations(value) {
  const out = {};
  if (!isRecord(value)) return out;
  for (const slot of SLOTS) {
    const clean = sanitizeDecorationValue(value[slot]);
    if (!clean) continue;
    if (slot !== "nameplate" && VIDEO_MIMES.has(clean.mime)) continue;
    out[slot] = clean;
  }
  return out;
}
function sameDecorations(a, b) {
  return SLOTS.every(
    (slot) => (a[slot]?.mxc ?? null) === (b[slot]?.mxc ?? null)
  );
}
function buildProfileField(decorations) {
  const out = {};
  for (const slot of SLOTS) {
    const value = decorations[slot];
    if (value) out[slot] = { ...value };
  }
  return out;
}
function parseProfileField(value) {
  return sanitizeDecorations(value);
}
/** Escapes a value for a double-quoted CSS string, e.g. inside url("..."). */
function cssString(value) {
  return String(value).replace(/[\\"\n\r\f]/g, (ch) => `\\${ch.charCodeAt(0).toString(16)} `);
}
function isVideoValue(value) {
  return value.mime.startsWith("video/");
}

// src/profile-decorations/store.ts
var OTHERS_TTL_MS = 10 * 60 * 1e3;
/** Longest side of a hover-to-animate still; avatars show at most 160 px x 2. */
var POSTER_MAX_PX = 416;
// Video nameplate stills span a whole row or the account panel, so they keep
// more pixels than avatar stills.
var VIDEO_POSTER_MAX_PX = 1024;
var VIDEO_POSTER_TIMEOUT_MS = 15e3;
// How long to keep polling for our own set after load (see reloadOwn).
var OWN_POLL_MS = 12e4;
function unsafeClientOf(zam) {
  try {
    const client = zam.unsafe.getClient();
    if (!client || typeof client !== "object") return null;
    return client;
  } catch {
    return null;
  }
}
/**
 * PNG of a video blob's first frame, or null. Decoded off-screen from a blob:
 * URL, which loads without a user gesture. Some mobile engines stop at
 * metadata, so a tiny seek is made to force the first frame to decode.
 */
function firstFrameOf(blob) {
  const source = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeAttribute("src");
      try {
        video.load();
      } catch {
      }
      URL.revokeObjectURL(source);
      resolve(result);
    };
    const grab = () => {
      if (settled || video.readyState < 2) return;
      const w = video.videoWidth, h3 = video.videoHeight;
      if (!w || !h3) return finish(null);
      try {
        const scale = Math.min(1, VIDEO_POSTER_MAX_PX / Math.max(w, h3));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h3 * scale));
        canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((png) => finish(png), "image/png");
      } catch {
        finish(null);
      }
    };
    const timer = setTimeout(() => finish(null), VIDEO_POSTER_TIMEOUT_MS);
    video.addEventListener("error", () => finish(null), { once: true });
    video.addEventListener("loadedmetadata", () => {
      try {
        video.currentTime = 1e-3;
      } catch {
      }
    }, { once: true });
    video.addEventListener("loadeddata", grab);
    video.addEventListener("seeked", grab);
    video.addEventListener("canplay", grab);
    video.src = source;
    video.load();
  });
}
function homeserverBaseUrl(zam) {
  const client = unsafeClientOf(zam);
  if (!client) return null;
  try {
    if (typeof client.getHomeserverUrl === "function") {
      const url = client.getHomeserverUrl();
      if (typeof url === "string" && url) return url;
    }
    if (typeof client.baseUrl === "string" && client.baseUrl) {
      return client.baseUrl;
    }
  } catch {
  }
  return null;
}
function selfUserId(zam) {
  try {
    return zam.matrix.getCurrentUserId();
  } catch {
    return null;
  }
}
/** Local cache of the own set, per account: plugin storage is shared by
 *  every account on the device. */
function ownStorageKey(zam) {
  const self = selfUserId(zam);
  return self ? `${STORAGE_KEY}:${self}` : null;
}
var DecorationStore = class {
  constructor(zam) {
    this.zam = zam;
    // Zam 1.70.7+ shares its on-disk profile cache. Older versions: the
    // plugin fetches profiles itself (see fetchUser).
    this.sharedProfiles = typeof zam.matrix.getCachedProfile === "function" && typeof zam.matrix.onProfileChange === "function";
    // Disposed by Zam when the plugin unloads.
    if (this.sharedProfiles)
      zam.matrix.onProfileChange((userId) => {
        const previous = this.others.get(userId)?.decorations ?? {};
        const next = this.adoptShared(userId) ?? previous;
        if (JSON.stringify(previous) !== JSON.stringify(next)) this.emit();
      });
  }
  own = {};
  others = /* @__PURE__ */ new Map();
  inflight = /* @__PURE__ */ new Map();
  extendedProfilesSupported = null;
  /** JSON of the set last written to the profile field ("" = deleted). */
  publishedSig = null;
  baseUrl = null;
  /** Host image state per mxc, see imageUrl(). */
  images = /* @__PURE__ */ new Map();
  /** Still first frames per full image URL, see posterUrl(). */
  posters = /* @__PURE__ */ new Map();
  /** Videos fetched with the session token per download URL, see videoBlobUrl(). */
  videos = /* @__PURE__ */ new Map();
  listeners = /* @__PURE__ */ new Set();
  /** The account `own` and the caches below were loaded for. */
  loadedSelf = void 0;
  /**
   * Notice an account switch (or logout) and reload: otherwise the
   * previous profile's decorations keep showing on the new profile.
   * Cheap — one id read — so paint paths call it every repaint.
   */
  syncAccount() {
    let self = null;
    try {
      self = this.zam.matrix.getCurrentUserId();
    } catch {
      self = null;
    }
    if (this.loadedSelf === void 0) {
      this.loadedSelf = self;
      return false;
    }
    if (this.loadedSelf === self) return false;
    this.loadedSelf = self;
    this.reset();
    this.loadOwn();
    this.republishOwn();
    this.emit();
    return true;
  }
  /** Reload the account's own decorations; notifies when they changed. */
  loadOwn() {
    let raw;
    try {
      raw = this.zam.matrix.getAccountData(ACCOUNT_DATA_KEY);
    } catch {
      raw = void 0;
    }
    let next = sanitizeDecorations(raw);
    const key = ownStorageKey(this.zam);
    // The local cache only stands in while account data has not arrived:
    // once it has, an empty set means flair was cleared (maybe on another
    // device) and must not come back from a stale cache.
    if (raw == null && Object.keys(next).length === 0 && key) {
      try {
        next = sanitizeDecorations(
          this.zam.storage.get(key, {})
        );
      } catch {
        next = {};
      }
    }
    if (!sameDecorations(this.own, next)) {
      this.own = next;
      this.emit();
      // Account data often lands after onload's publish ran with nothing,
      // so publish again once the real set shows up.
      this.republishOwn();
    }
    return this.own;
  }
  getOwn() {
    return { ...this.own };
  }
  /**
   * Persist one slot (or clear it with null) to local storage and account
   * data, then publish the whole set to the extended profile best-effort so
   * other plugin users can see it. Resolves with the new own set.
   */
  async saveSlot(slot, value) {
    let clean = null;
    if (value) {
      clean = sanitizeDecorationValue(value);
      if (!clean || (slot !== "nameplate" && VIDEO_MIMES.has(clean.mime))) {
        throw new Error(t("invalidDecoration"));
      }
    }
    const next = { ...this.own };
    if (clean) next[slot] = clean;
    else delete next[slot];
    this.own = next;
    try {
      const key = ownStorageKey(this.zam);
      if (key) this.zam.storage.set(key, next);
    } catch {
    }
    try {
      await this.zam.matrix.setAccountData(ACCOUNT_DATA_KEY, { ...next });
    } catch (error) {
      console.warn(
        "[profile-decorations] could not sync account data",
        error
      );
    }
    await this.publishOwn(true);
    this.emit();
    return this.getOwn();
  }
  /**
   * Publish the own set to the extended profile. An empty set only removes
   * the profile field when `clearing` (the user removed their last slot):
   * an empty set at startup usually means account data has not synced yet,
   * and deleting then wiped everyone's view of the flair.
   */
  async publishOwn(clearing = false) {
    const client = unsafeClientOf(this.zam);
    if (!client) return;
    const empty = Object.keys(this.own).length === 0;
    if (empty && !clearing) return;
    const sig = empty ? "" : JSON.stringify(buildProfileField(this.own));
    if (!clearing && sig === this.publishedSig) return;
    try {
      if (typeof client.doesServerSupportExtendedProfiles === "function") {
        const supported = await client.doesServerSupportExtendedProfiles();
        this.extendedProfilesSupported = supported;
        if (!supported) return;
      }
      if (typeof client.setExtendedProfileProperty !== "function") return;
      if (empty) {
        if (typeof client.deleteExtendedProfileProperty === "function") {
          await client.deleteExtendedProfileProperty(
            PROFILE_FIELD_KEY
          );
        }
        this.publishedSig = "";
        return;
      }
      await client.setExtendedProfileProperty(
        PROFILE_FIELD_KEY,
        buildProfileField(this.own)
      );
      this.publishedSig = sig;
    } catch (error) {
      console.warn(
        "[profile-decorations] could not publish profile decorations",
        error
      );
    }
  }
  /** Republish after login; harmless when logged out. */
  republishOwn() {
    void this.publishOwn();
  }
  /**
   * Take a user's decorations from Zam's shared profile cache, or null when
   * it has no profile for them yet. Asking also makes Zam load or refresh the
   * profile in the background; onProfileChange reports what that brings.
   */
  adoptShared(userId) {
    let profile = null;
    try {
      profile = this.zam.matrix.getCachedProfile(userId);
    } catch {
      return null;
    }
    if (!profile) return null;
    const decorations = parseProfileField(profile[PROFILE_FIELD_KEY]);
    this.others.set(userId, { at: Date.now(), decorations });
    return decorations;
  }
  /** Synchronously cached decorations for a user (own data needs no fetch). */
  getCached(userId) {
    const self = selfUserId(this.zam);
    if (self && userId === self) {
      return Object.keys(this.own).length > 0 ? this.getOwn() : null;
    }
    const hit = this.others.get(userId);
    if (this.sharedProfiles) {
      const known = hit && Date.now() - hit.at < OTHERS_TTL_MS ? hit.decorations : this.adoptShared(userId) ?? hit?.decorations;
      return known ? { ...known } : null;
    }
    // Stale strangers still answer at once; a background refresh follows.
    if (hit && Date.now() - hit.at >= OTHERS_TTL_MS && !this.inflight.has(userId)) {
      void this.fetchUser(userId);
    }
    return hit ? { ...hit.decorations } : null;
  }
  /**
   * Fetch (and cache) another user's decorations from their extended
   * profile. Resolves with null when unsupported, unknown, or empty (a
   * failed request keeps the cached set);
   * concurrent callers share one request. Notifies when the decorations
   * differ from the cached ones. `options.force` skips a fresh cache hit.
   */
  fetchUser(userId, options = {}) {
    const self = selfUserId(this.zam);
    if (!userId || self && userId === self) {
      return Promise.resolve(
        Object.keys(this.own).length > 0 ? this.getOwn() : null
      );
    }
    if (this.sharedProfiles) {
      // Zam does the fetching; a later arrival reaches us by onProfileChange.
      const known = this.getCached(userId);
      return Promise.resolve(
        known && Object.keys(known).length > 0 ? known : null
      );
    }
    const hit = this.others.get(userId);
    if (hit && !options.force && Date.now() - hit.at < OTHERS_TTL_MS) {
      return Promise.resolve({ ...hit.decorations });
    }
    const running = this.inflight.get(userId);
    if (running)
      return running.then(
        (d) => Object.keys(d).length > 0 ? { ...d } : null
      );
    const request = this.readProfileField(userId).then((found) => {
      this.inflight.delete(userId);
      const previous = this.others.get(userId)?.decorations ?? {};
      // A failed read (null) keeps the cached set rather than wiping it.
      const decorations = found ?? previous;
      this.others.set(userId, { at: Date.now(), decorations });
      if (JSON.stringify(previous) !== JSON.stringify(decorations)) this.emit();
      return decorations;
    });
    this.inflight.set(userId, request);
    return request.then(
      (d) => Object.keys(d).length > 0 ? { ...d } : null
    );
  }
  async readProfileField(userId) {
    const client = unsafeClientOf(this.zam);
    if (!client || typeof client.getExtendedProfile !== "function")
      return {};
    try {
      if (this.extendedProfilesSupported === null && typeof client.doesServerSupportExtendedProfiles === "function") {
        this.extendedProfilesSupported = await client.doesServerSupportExtendedProfiles();
      }
      if (this.extendedProfilesSupported === false) return {};
      const profile = await client.getExtendedProfile(userId);
      if (!profile || typeof profile !== "object") return {};
      const raw = profile[PROFILE_FIELD_KEY];
      if (raw === void 0) return {};
      return parseProfileField(raw);
    } catch {
      return null;
    }
  }
  /** Forget cached strangers (account switch); own data reloads on demand. */
  reset() {
    this.others.clear();
    this.inflight.clear();
    this.extendedProfilesSupported = null;
    this.publishedSig = null;
    this.baseUrl = null;
    this.images.clear();
    for (const poster of this.posters.values()) {
      if (poster.url) URL.revokeObjectURL(poster.url);
    }
    this.posters.clear();
    for (const video of this.videos.values()) {
      if (video.url) URL.revokeObjectURL(video.url);
    }
    this.videos.clear();
  }
  /**
   * HTTP URL for an mxc, for `<img>`/`<video src>`. Avatar decorations and
   * profile effects are animated and callers pass no width: their
   * `animated=true` crop thumbnails render as black silhouettes on some
   * homeservers.
   */
  httpUrl(mxc, width = 0) {
    if (!this.baseUrl) this.baseUrl = homeserverBaseUrl(this.zam);
    if (!this.baseUrl) return null;
    return mxcToHttpUrl(this.baseUrl, mxc, width);
  }
  /** Whether the host has zam.matrix.getImageUrl (Zam with the image API). */
  hasImageApi() {
    return typeof this.zam?.matrix?.getImageUrl === "function";
  }
  /**
   * Full-size URL of an image for `<img src>` and CSS `url()`. With the host
   * API it is a blob: URL the host made (JPEG XL is decoded there, which a
   * plain URL cannot be). Until the host answers this is null, and the store
   * repaints when it does. Without the API, or after the host failed to load
   * the image (retried after a minute), it is the plain authed download URL.
   * Every call also re-asks the host, so a URL the host evicted is replaced.
   */
  imageUrl(mxc, mime) {
    // An SVG is shown only as the host's blob, which Zam runs through its SVG
    // sanitizer (DOMPurify's SVG profile); never as a raw media URL.
    const svg = isSvgMime(mime);
    if (!this.hasImageApi()) return svg ? null : this.httpUrl(mxc);
    let entry = this.images.get(mxc);
    if (!entry) {
      entry = { url: null, failed: false, busy: false, retryAt: 0 };
      this.images.set(mxc, entry);
    }
    if (!entry.busy && (!entry.failed || Date.now() >= entry.retryAt)) {
      entry.busy = true;
      Promise.resolve().then(() => this.zam.matrix.getImageUrl(mxc)).then(
        (url) => {
          entry.busy = false;
          entry.failed = false;
          if (url !== entry.url) {
            entry.url = url;
            this.emit();
          }
        },
        () => {
          entry.busy = false;
          const first = !entry.failed;
          entry.failed = true;
          entry.url = null;
          entry.retryAt = Date.now() + 6e4;
          if (first) this.emit();
        }
      );
    }
    if (entry.url) return entry.url;
    return entry.failed && !svg ? this.httpUrl(mxc) : null;
  }
  /**
   * A still of the image's first frame (a PNG blob: URL), for decorations
   * that only animate on hover. Null while it is being made (the store
   * notifies when it is ready); the full image URL when no still can be made
   * (e.g. a cross-origin URL that taints the canvas), so it still shows.
   */
  posterUrl(mxc, mime) {
    const full = this.imageUrl(mxc, mime);
    if (!full) return null;
    let poster = this.posters.get(full);
    if (poster) return poster.url ?? (poster.failed ? full : null);
    poster = { url: null, failed: false };
    this.posters.set(full, poster);
    const img = new Image();
    img.decoding = "async";
    img.src = full;
    const done = (url) => {
      if (this.posters.get(full) !== poster) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      if (url) poster.url = url;
      else poster.failed = true;
      this.emit();
    };
    img.decode().then(() => {
      const scale = Math.min(1, POSTER_MAX_PX / Math.max(img.naturalWidth, img.naturalHeight, 1));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    }).then((blob) => done(blob ? URL.createObjectURL(blob) : null), () => done(null));
    return null;
  }
  /**
   * A still of a video's first frame (a PNG blob: URL), used as the poster of
   * video nameplates. Mobile WebViews neither autoplay nor preload them, so
   * without it nothing is drawn until the row is tapped. The file is fetched
   * and decoded off-screen (a blob: source loads without a user gesture).
   * Null while it is being made or when it can't be (the store notifies when
   * it is ready).
   */
  videoPosterUrl(mxc) {
    const src = this.httpUrl(mxc);
    if (!src) return null;
    const key = `video:${src}`;
    let poster = this.posters.get(key);
    if (poster && (poster.url || poster.busy || Date.now() < poster.retryAt)) {
      return poster.url;
    }
    poster = { url: null, failed: false, busy: true, retryAt: 0 };
    this.posters.set(key, poster);
    const done = (url) => {
      if (this.posters.get(key) !== poster) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      poster.busy = false;
      if (url) {
        poster.url = url;
        this.emit();
      } else {
        poster.failed = true;
        poster.retryAt = Date.now() + 6e4;
      }
    };
    this.videoBlobUrl(mxc).then(() => {
      const blob = this.videos.get(src)?.blob;
      return blob ? firstFrameOf(blob) : null;
    }).then((png) => done(png ? URL.createObjectURL(png) : null), () => done(null));
    return null;
  }
  /**
   * Fetches a video with the session token, once, and resolves its blob: URL
   * (null on failure, retried after a minute). Matrix media needs the token
   * (authenticated media, MSC3916), which a <video src> can't send: where no
   * service worker adds it (as on mobile, and some desktop clients) the plain
   * download URL is answered 401 and the video never loads.
   */
  videoBlobUrl(mxc) {
    const src = this.httpUrl(mxc);
    if (!src) return Promise.resolve(null);
    const known = this.videos.get(src);
    if (known && !(known.failed && Date.now() >= known.retryAt)) return known.promise;
    const entry = { url: null, blob: null, failed: false, retryAt: 0, promise: null };
    this.videos.set(src, entry);
    const headers = {};
    try {
      const token = unsafeClientOf(this.zam)?.getAccessToken?.();
      if (typeof token === "string" && token) headers.Authorization = `Bearer ${token}`;
    } catch {
    }
    entry.promise = fetch(src, { headers }).then((res) => res.ok ? res.blob() : null).then((blob) => {
      if (!blob || !blob.size) throw new Error("no video");
      if (this.videos.get(src) !== entry) return null;
      entry.blob = blob;
      entry.url = URL.createObjectURL(blob);
      this.emit();
      return entry.url;
    }).catch(() => {
      entry.failed = true;
      entry.retryAt = Date.now() + 6e4;
      if (this.videos.get(src) === entry) this.emit();
      return null;
    });
    return entry.promise;
  }
  /**
   * The original file of a decoration, fetched with the session token (see
   * videoBlobUrl() for why), for the Download button. Rejects on failure.
   */
  async fetchOriginal(mxc) {
    const src = this.httpUrl(mxc);
    if (!src) throw new Error("no media URL");
    const headers = {};
    try {
      const token = unsafeClientOf(this.zam)?.getAccessToken?.();
      if (typeof token === "string" && token) headers.Authorization = `Bearer ${token}`;
    } catch {
    }
    const res = await fetch(src, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (!blob.size) throw new Error("empty file");
    return blob;
  }
  /**
   * Source for a video nameplate: its blob: URL (see videoBlobUrl()). Null
   * while it is being fetched (the store notifies when it is ready); the
   * plain download URL if the fetch failed, for clients that add the token.
   */
  videoUrl(mxc) {
    const src = this.httpUrl(mxc);
    if (!src) return null;
    void this.videoBlobUrl(mxc);
    const entry = this.videos.get(src);
    if (entry?.url) return entry.url;
    return entry?.failed ? src : null;
  }
  /**
   * URL for a preview tile. With the image API every image is the host's
   * blob (see imageUrl()): a bare thumbnail URL in <img src> carries no
   * session token, so where no service worker adds it the tile was a 401.
   * Null until the host answers; the store repaints when it does. Without
   * the API it is the plain thumbnail. A video's is the plain download URL,
   * only authedVideo()'s fallback.
   */
  previewUrl(value, width) {
    if (isVideoValue(value)) return this.httpUrl(value.mxc, width);
    if (isSvgMime(value.mime) || this.hasImageApi()) return this.imageUrl(value.mxc, value.mime);
    return this.httpUrl(value.mxc, width);
  }
  /** Convenience for renderers: resolved URL for a slot, or null. */
  slotUrl(decorations, slot, width = 0) {
    const value = decorations[slot];
    if (!value || slot !== "nameplate" && isVideoValue(value))
      return null;
    if (isSvgMime(value.mime)) return this.imageUrl(value.mxc, value.mime);
    return this.httpUrl(value.mxc, width);
  }
  onChange(listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  emit() {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch (error) {
        console.error("[profile-decorations] listener threw", error);
      }
    }
  }
};

// src/profile-decorations/accountSection.ts
var MOUNT_ATTR = "data-pd-account-mounted";
function h(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== void 0) el.textContent = text;
  return el;
}
function isProfileSection(el) {
  try {
    return el.querySelector('input[type="file"]') !== null && el.querySelector('input[maxlength="255"]') !== null;
  } catch {
    return false;
  }
}
function installAccountSection(zam, store) {
  let disposed = false;
  const disposables = [];
  let form = null;
  function mount(root) {
    if (disposed) return;
    try {
      store.syncAccount();
    } catch {
    }
    if (form && !form.isAlive()) {
      try {
        form.dispose();
      } catch {
      }
      form = null;
    }
    if (form) return;
    const profile = [...root.querySelectorAll("section")].find(
      isProfileSection
    );
    const parent = profile?.parentElement;
    if (!profile || !parent) return;
    if (parent.hasAttribute(MOUNT_ATTR)) return;
    parent.setAttribute(MOUNT_ATTR, "yes");
    form = mountForm(zam, store, (section) => profile.after(section), parent);
  }
  disposables.push(
    zam.dom.observe("section", {
      added(el) {
        mount(el.ownerDocument ?? document);
      }
    })
  );
  mount(document);
  disposables.push(
    zam.dom.observe('[data-zam-profile-card="preview"]', {
      added(card) {
        return dressCardPreview(zam, store, card);
      }
    })
  );
  return () => {
    disposed = true;
    try {
      form?.dispose();
    } catch {
    }
    form = null;
    document.querySelectorAll(`[${MOUNT_ATTR}]`).forEach((el) => {
      try {
        el.removeAttribute(MOUNT_ATTR);
      } catch {
      }
    });
    for (const disposable of disposables) {
      try {
        disposable.dispose();
      } catch {
      }
    }
    disposables.length = 0;
  };
}
/**
 * Settings → Account's "Card preview": Zam draws your card inline there and
 * leaves plugin profile sections out, so the card is dressed from here with
 * your own decorations (what is equipped right now, unsaved picks included).
 * Returns the cleanup, run when the preview leaves the page.
 */
function dressCardPreview(zam, store, card) {
  const cleanups = [];
  let alive = true;
  let frame = null;
  const paint = () => {
    if (!alive || !card.isConnected) return;
    let decorations = null;
    try {
      store.syncAccount();
      decorations = store.getOwn();
    } catch {
      decorations = null;
    }
    try {
      dressCard(zam, store, card, "", decorations, cleanups, card);
    } catch (error) {
      console.warn("[profile-decorations] could not dress the card preview", error);
    }
    makeRoom(decorations);
  };
  // In a popover a frame overhangs onto the room; inline, it would cover the
  // "Card preview" label and the field under the card, so make room for it.
  let room = null;
  let roomKey = "";
  const makeRoom = (decorations) => {
    const width = card.clientWidth;
    const scale = width > 0 ? width / FRAME_DESIGN_INNER_WIDTH : 0;
    const top = decorations?.frameTop && !isVideoValue(decorations.frameTop) ? Math.ceil(FRAME_OVERFLOW_TOP * scale) : 0;
    const bottom = decorations?.frameBottom && !isVideoValue(decorations.frameBottom) ? Math.ceil(FRAME_OVERFLOW_BOTTOM * scale) : 0;
    const side = top || bottom ? Math.ceil(FRAME_OVERFLOW_X * scale) : 0;
    const key = `${top}|${bottom}|${side}`;
    if (key === roomKey) return;
    roomKey = key;
    try {
      room?.dispose();
    } catch {
    }
    room = null;
    if (!top && !bottom) return;
    try {
      room = zam.dom.style(card, {
        "margin-top": `${top}px`,
        "margin-bottom": `${bottom}px`,
        "margin-left": `${side}px`,
        "margin-right": `${side}px`
      });
    } catch {
      room = null;
    }
  };
  const schedule = () => {
    if (!alive || frame !== null) return;
    frame = window.requestAnimationFrame(() => {
      frame = null;
      paint();
    });
  };
  const stopListening = store.onChange(schedule);
  window.addEventListener("resize", schedule);
  // The margins follow the card's width, which it may not have yet.
  const sizer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
  sizer?.observe(card);
  // Svelte re-renders the card's avatar as the draft changes; redraw if a
  // kept overlay was dropped or the avatar was replaced under it.
  const health = window.setInterval(() => {
    const kept = cleanups.dressing;
    if (kept && kept.nodes.every((node) => node.isConnected)) return;
    cleanups.dressing = null;
    paint();
  }, 2e3);
  paint();
  return () => {
    alive = false;
    try {
      stopListening();
    } catch {
    }
    window.removeEventListener("resize", schedule);
    sizer?.disconnect();
    window.clearInterval(health);
    if (frame !== null) window.cancelAnimationFrame(frame);
    clearDressing(cleanups);
    try {
      room?.dispose();
    } catch {
    }
    room = null;
  };
}
/**
 * Builds the decorations form and hands the section to `place`, which decides
 * where it goes. `parent`, when given, is the element carrying MOUNT_ATTR
 * (the Settings → Account DOM sniff); its marker is cleared on dispose.
 */
function mountForm(zam, store, place, parent) {
  const section = h("section", "zam-pd-section");
  section.append(
    h("h3", "zam-pd-title", t("sectionTitle")),
    h("p", "zam-pd-note", t("note"))
  );
  const objectUrls = [];
  let alive = true;
  const rows = /* @__PURE__ */ new Map();
  const hooks = {
    onPreviewUrl: (url) => objectUrls.push(url),
    register: (slotKey, refs) => rows.set(slotKey, refs)
  };
  const pickers = [];
  for (const slot of SLOTS) {
    section.appendChild(buildRow(zam, store, slot, hooks));
    const picker = buildStockPicker(zam, store, rows.get(slot), hooks.onPreviewUrl, slot, slot === SLOTS[0]);
    pickers.push(picker);
    section.appendChild(picker.el);
  }
  const reloadPickers = () => {
    if (!alive) return;
    for (const picker of pickers) picker.reload();
  };
  const refreshButton = h("button", "zam-pd-stores-refresh", t("refreshStores"));
  refreshButton.type = "button";
  refreshButton.title = t("refreshStoresTitle");
  refreshButton.addEventListener("click", () => {
    for (const url of storeUrls(zam)) void loadStore(zam, url, true).catch(() => {
    });
    reloadPickers();
  });
  section.appendChild(refreshButton);
  // Adding or removing a store in the plugin settings rebuilds the pickers.
  let lastStores = storeUrls(zam).join("\n");
  let stopSettings = null;
  try {
    const sub = zam.settings?.onChange?.(() => {
      const next = storeUrls(zam).join("\n");
      if (next === lastStores) return;
      lastStores = next;
      reloadPickers();
    });
    stopSettings = sub ? () => sub.dispose() : null;
  } catch {
  }
  const refresh = () => {
    if (!alive) return;
    for (const [slot, refs] of rows) {
      const value = store.getOwn()[slot];
      paintPreview(refs.preview, value ?? null, store, slot);
      refs.fileName.textContent = value ? value.name : "";
      if (!refs.status.dataset.keep) refs.status.textContent = "";
    }
  };
  const stopListening = store.onChange(refresh);
  refresh();
  place(section);
  return {
    isAlive() {
      try {
        return section.isConnected;
      } catch {
        return false;
      }
    },
    dispose() {
      alive = false;
      try {
        stopListening();
      } catch {
      }
      try {
        stopSettings?.();
      } catch {
      }
      for (const url of objectUrls) {
        try {
          URL.revokeObjectURL(url);
        } catch {
        }
      }
      try {
        section.remove();
      } catch {
      }
      try {
        parent?.removeAttribute(MOUNT_ATTR);
      } catch {
      }
    }
  };
}
function buildRow(zam, store, slot, hooks) {
  const row = h("div", "zam-pd-row");
  const preview = h("div", "zam-pd-preview zam-pd-preview--empty", "\u2726");
  const meta = h("div", "zam-pd-meta");
  const fileName = h("span", "zam-pd-file");
  const status = h("p", "zam-pd-status");
  meta.append(
    h("div", "zam-pd-name", slotLabel(slot)),
    h("p", "zam-pd-hint", slotHint(slot)),
    fileName,
    status
  );
  const actions = h("div", "zam-pd-actions");
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = slotAccept(slot);
  fileInput.style.display = "none";
  const change = h(
    "button",
    "zam-pd-btn zam-pd-btn--primary",
    t("upload")
  );
  change.type = "button";
  const remove = h("button", "zam-pd-btn", t("remove"));
  remove.type = "button";
  actions.append(change, remove, fileInput);
  row.append(preview, meta, actions);
  hooks.register(slot, { preview, status, fileName });
  change.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (!file) return;
    void uploadFile(
      zam,
      store,
      slot,
      file,
      { preview, status, fileName },
      hooks.onPreviewUrl
    );
  });
  remove.addEventListener("click", () => {
    setStatus(status, "busy", t("removing"));
    void store.saveSlot(slot, null).then(() => setStatus(status, "ok", t("removed"))).catch((error) => setStatus(status, "error", messageOf(error)));
  });
  return row;
}
/**
 * A muted looping preview <video> of a Matrix video, played from the store's
 * token-authenticated blob (see DecorationStore.videoBlobUrl); `fallback`,
 * the plain download URL, only if that fetch fails.
 */
function authedVideo(store, mxc, fallback) {
  const video = document.createElement("video");
  video.poster = BLANK_POSTER;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  void store.videoBlobUrl(mxc).then((url) => {
    video.src = url ?? fallback;
    void video.play().catch(() => {
    });
  });
  return video;
}
function previewHttpUrl(store, value, slot) {
  const width = slot === "frameTop" || slot === "frameBottom" ? 96 : 0;
  return store.previewUrl(value, width);
}
function paintPreview(preview, value, store, slot) {
  preview.textContent = "";
  if (!value) {
    preview.classList.add("zam-pd-preview--empty");
    preview.textContent = "\u2726";
    return;
  }
  preview.classList.remove("zam-pd-preview--empty");
  const url = previewHttpUrl(store, value, slot);
  if (!url) {
    preview.textContent = "\u2026";
    return;
  }
  if (isVideoValue(value)) {
    preview.appendChild(authedVideo(store, value.mxc, url));
    return;
  }
  const img = document.createElement("img");
  img.src = url;
  img.alt = "";
  img.draggable = false;
  preview.appendChild(img);
}
function setStatus(el, kind, text) {
  el.className = `zam-pd-status zam-pd-status--${kind}`;
  el.textContent = text;
  if (kind === "busy") el.dataset.keep = "yes";
  else delete el.dataset.keep;
}
/** Uploads a file into a slot. Resolves with the mxc on success, else null. */
async function uploadFile(zam, store, slot, file, refs, onPreviewUrl, extra = {}) {
  const mime = fileMime(file);
  const problem = fileProblem(slot, mime, file.size);
  if (problem) {
    setStatus(refs.status, "error", problem);
    return null;
  }
  if (!selfUserId(zam)) {
    setStatus(refs.status, "error", t("logIn"));
    return null;
  }
  const kb = Math.max(1, Math.round(file.size / 1024));
  setStatus(refs.status, "busy", t("uploading", { kb }));
  refs.fileName.textContent = file.name || "";
  if (isSvgMime(mime)) {
    // The picked file is unsanitized; the preview appears once it is uploaded
    // and Zam has sanitized it.
    refs.preview.textContent = "\u2026";
  } else {
    const localUrl = URL.createObjectURL(file);
    onPreviewUrl(localUrl);
    paintLocalPreview(refs.preview, mime, localUrl);
  }
  try {
    const { mxcUrl } = await zam.matrix.uploadMedia(file, {
      name: file.name || `${slot}${guessExtension(mime)}`,
      type: mime
    });
    await store.saveSlot(slot, {
      mxc: mxcUrl,
      mime,
      // A generic label: the local filename is not published.
      name: SLOT_LABELS[slot] ?? "decoration",
      ...extra
    });
    setStatus(refs.status, "ok", t("saved"));
    return mxcUrl;
  } catch (error) {
    setStatus(refs.status, "error", messageOf(error, t("uploadFailed")));
    return null;
  }
}

// STORES. A decoration store is a JSON index of decorations hosted anywhere
// over https, e.g. a folder in a GitHub repo; the official one is
// decorations/ in this plugin's repo, and people add others in the plugin's
// settings. The format is in decorations/README.md. Every file is checked
// against the size and SHA-256 in its index before it is uploaded, and goes
// through the same type and size rules as a file you pick yourself.
var OFFICIAL_STORE_URL = "https://raw.githubusercontent.com/az4521/zam-plugins/main/decorations/index.json";
var STORES_SETTING_KEY = "stores";
var STORE_CACHE_MS = 6 * 60 * 60 * 1e3;
var MAX_STORES = 16;
var MAX_STORE_ITEMS = 500;
var MAX_STORE_INDEX_BYTES = 512 * 1024;
var MAX_THUMB_BYTES = 256 * 1024;
var STORE_ITEM_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
var SHA256_HEX = /^[0-9a-f]{64}$/;
var THUMB_TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
function httpsUrl(value, base) {
  try {
    const url = new URL(value, base);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
/** Index URLs to show: the official store, then the user's (https only). */
function storeUrls(zam) {
  const urls = [OFFICIAL_STORE_URL];
  let rows = [];
  try {
    rows = zam.settings?.get?.(STORES_SETTING_KEY, []) ?? [];
  } catch {
  }
  if (!Array.isArray(rows)) return urls;
  for (const row of rows) {
    const url = isRecord(row) && typeof row.url === "string" ? httpsUrl(row.url.trim()) : null;
    if (url && !urls.includes(url) && urls.length < MAX_STORES) urls.push(url);
  }
  return urls;
}
/** GETs a URL without cookies or referrer, refusing bodies over maxBytes. */
async function fetchCapped(url, maxBytes) {
  const res = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer" });
  if (!res.ok) throw new Error(t("httpError", { status: res.status }));
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw new Error(t("fileTooLarge"));
  const buf = await res.arrayBuffer();
  if (buf.byteLength > maxBytes) throw new Error(t("fileTooLarge"));
  return buf;
}
async function sha256Hex(buf) {
  if (!globalThis.crypto?.subtle) throw new Error(t("noWebCrypto"));
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
function shortHash(text) {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 33 ^ text.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}
/** A store index, checked. Items that break a rule are left out. */
function parseStoreIndex(raw, indexUrl) {
  if (!isRecord(raw) || raw.format !== 1 || !Array.isArray(raw.items)) {
    throw new Error(t("notStoreIndex"));
  }
  const official = indexUrl === OFFICIAL_STORE_URL;
  const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 64) : hostOf(indexUrl);
  const items = [];
  const seen = /* @__PURE__ */ new Set();
  for (const it of raw.items.slice(0, MAX_STORE_ITEMS)) {
    if (!isRecord(it)) continue;
    const { id, slot } = it;
    if (typeof id !== "string" || !STORE_ITEM_ID.test(id) || seen.has(id)) continue;
    if (!SLOTS.includes(slot)) continue;
    const mime = sanitizeMime(it.mime);
    if (!mime || fileProblem(slot, mime, it.size)) continue;
    if (typeof it.sha256 !== "string" || !SHA256_HEX.test(it.sha256)) continue;
    const fileUrl = typeof it.file === "string" ? httpsUrl(it.file, indexUrl) : null;
    if (!fileUrl) continue;
    const thumbUrl = typeof it.thumb === "string" ? httpsUrl(it.thumb, indexUrl) : null;
    const thumbSha = typeof it.thumbSha256 === "string" && SHA256_HEX.test(it.thumbSha256) ? it.thumbSha256 : null;
    // Clamped to the range the readers accept (sanitizeDecorationValue).
    const scalePct = typeof it.scalePct === "number" && Number.isFinite(it.scalePct) ? Math.min(250, Math.max(100, Math.round(it.scalePct))) : void 0;
    seen.add(id);
    items.push({
      id,
      name: typeof it.name === "string" && it.name.trim() ? it.name.trim().slice(0, 64) : id,
      slot,
      mime,
      rev: Number.isInteger(it.rev) && it.rev > 0 ? it.rev : 1,
      size: it.size,
      sha256: it.sha256,
      fileUrl,
      thumbUrl,
      thumbSha,
      scalePct,
      // The official store keeps the built-in key, so picks made when these
      // shipped with the plugin reuse their upload.
      keyPart: official ? id : `${shortHash(indexUrl)}:${id}`
    });
  }
  return { url: indexUrl, name, official, items };
}
// Index URL -> the pending or finished load, shared by every slot's picker.
var storeLoads = /* @__PURE__ */ new Map();
/**
 * Loads a store's index: the copy kept in plugin storage while it is under
 * STORE_CACHE_MS old (unless forced), else the network, falling back to the
 * kept copy however old when the store can't be reached.
 */
function loadStore(zam, url, force = false) {
  const pending = storeLoads.get(url);
  if (pending && !force) return pending;
  const load = (async () => {
    const cacheKey = `store-index:${url}`;
    let cached = null;
    try {
      cached = zam.storage.get(cacheKey, null);
    } catch {
    }
    const fresh = isRecord(cached) && typeof cached.at === "number" && Date.now() - cached.at < STORE_CACHE_MS;
    if (fresh && !force) {
      try {
        return parseStoreIndex(cached.index, url);
      } catch {
      }
    }
    try {
      const buf = await fetchCapped(url, MAX_STORE_INDEX_BYTES);
      const raw = JSON.parse(new TextDecoder().decode(buf));
      const parsed = parseStoreIndex(raw, url);
      try {
        zam.storage.set(cacheKey, { at: Date.now(), index: raw });
      } catch {
      }
      return parsed;
    } catch (error) {
      if (isRecord(cached)) {
        try {
          return parseStoreIndex(cached.index, url);
        } catch {
        }
      }
      throw error;
    }
  })();
  storeLoads.set(url, load);
  load.catch(() => {
    if (storeLoads.get(url) === load) storeLoads.delete(url);
  });
  return load;
}
// Thumbnail URL + hash -> a blob: URL of it (raster only), or null.
var storeThumbs = /* @__PURE__ */ new Map();
function storeThumb(item) {
  if (!item.thumbUrl) return Promise.resolve(null);
  const key = `${item.thumbUrl}#${item.thumbSha ?? ""}`;
  let thumb = storeThumbs.get(key);
  if (!thumb) {
    thumb = (async () => {
      const ext = /\.([a-z]+)$/.exec(new URL(item.thumbUrl).pathname.toLowerCase())?.[1];
      const type = ext ? THUMB_TYPES[ext] : void 0;
      if (!type) return null;
      const buf = await fetchCapped(item.thumbUrl, MAX_THUMB_BYTES);
      if (item.thumbSha && await sha256Hex(buf) !== item.thumbSha) return null;
      return URL.createObjectURL(new Blob([buf], { type }));
    })().catch(() => null);
    storeThumbs.set(key, thumb);
  }
  return thumb;
}
/** A store item's file, refused unless it matches its index entry. */
async function storeItemBlob(item) {
  const buf = await fetchCapped(item.fileUrl, MAX_FILE_BYTES);
  if (buf.byteLength !== item.size || await sha256Hex(buf) !== item.sha256) {
    throw new Error(t("storeMismatch"));
  }
  return new Blob([buf], { type: item.mime });
}

// A store item in the shape the picker and applyStock use.
function storePickerItem(item) {
  return {
    name: item.name,
    slot: item.slot,
    mime: item.mime,
    keyPart: item.keyPart,
    rev: item.rev,
    fileName: `${item.id}${guessExtension(item.mime)}`,
    scalePct: item.scalePct,
    thumb: () => storeThumb(item),
    blob: () => storeItemBlob(item)
  };
}
function stockStorageKey(zam, item) {
  return `stock-mxc:${selfUserId(zam) ?? ""}:${item.keyPart}:v${item.rev}`;
}

/**
 * The "Or pick one:" strip under a slot's row: one group per store with
 * something for this slot, in store order. A pick that was
 * uploaded before reuses its remembered mxc; otherwise it is uploaded through
 * the same path as a file upload. reload() rebuilds it from storeLoads (the
 * form refreshes those first when asked to).
 */
function buildStockPicker(zam, store, refs, onPreviewUrl, slot, showErrors) {
  const wrap = h("div", "zam-pd-stock-picker");
  const buttons = /* @__PURE__ */ new Set();
  let busy = false;
  let generation = 0;
  const setBusy = (next) => {
    busy = next;
    for (const button of buttons) button.disabled = next;
  };
  const group = (label, items) => {
    const el = h("div", "zam-pd-stock");
    if (label) el.appendChild(h("span", "zam-pd-stock-label", label));
    for (const item of items) {
      const button = h("button", "zam-pd-stock-btn");
      button.type = "button";
      button.title = item.name;
      button.disabled = busy;
      const img = document.createElement("img");
      img.alt = item.name;
      img.draggable = false;
      img.width = 40;
      img.height = 40;
      button.appendChild(img);
      void item.thumb().then((src) => {
        if (src) img.src = src;
        else button.replaceChildren(h("span", "zam-pd-stock-text", item.name));
      });
      buttons.add(button);
      button.addEventListener("click", () => {
        if (busy) return;
        setBusy(true);
        void applyStock(zam, store, item, refs, onPreviewUrl).finally(() => setBusy(false));
      });
      el.appendChild(button);
    }
    return el;
  };
  const show = () => {
    wrap.hidden = wrap.querySelector(".zam-pd-stock") === null && wrap.querySelector(".zam-pd-stock-error") === null;
  };
  const reload = () => {
    const gen = ++generation;
    wrap.replaceChildren(h("span", "zam-pd-stock-label", t("pickOne")));
    buttons.clear();
    show();
    for (const url of storeUrls(zam)) {
      // A placeholder per store keeps them in order however they arrive.
      const spot = document.createElement("div");
      wrap.appendChild(spot);
      loadStore(zam, url).then(
        (found) => {
          if (gen !== generation) return;
          const items = found.items.filter((item) => item.slot === slot).map(storePickerItem);
          if (items.length === 0) return;
          const label = found.official ? found.name : t("thirdParty", { name: found.name, host: hostOf(url) });
          spot.replaceWith(group(label, items));
          show();
        },
        (error) => {
          if (gen !== generation || !showErrors) return;
          spot.replaceWith(h("p", "zam-pd-stock-error", t("storeLoadFailed", { host: hostOf(url), error: messageOf(error, t("unknownError")) })));
          show();
        }
      );
    }
  };
  reload();
  return { el: wrap, reload };
}

function stockExtra(item) {
  return item.scalePct ? { scalePct: item.scalePct } : {};
}
async function applyStock(zam, store, item, refs, onPreviewUrl) {
  const key = stockStorageKey(zam, item);
  try {
    const cached = zam.storage.get(key, null);
    if (typeof cached === "string" && isMxcUrl(cached)) {
      setStatus(refs.status, "busy", t("applying"));
      await store.saveSlot(item.slot, {
        mxc: cached,
        mime: item.mime,
        name: item.name,
        ...stockExtra(item)
      });
      setStatus(refs.status, "ok", t("saved"));
      return;
    }
    setStatus(refs.status, "busy", t("preparing"));
    const blob = await item.blob();
    const file = new File([blob], item.fileName, { type: item.mime });
    const mxcUrl = await uploadFile(zam, store, item.slot, file, refs, onPreviewUrl, stockExtra(item));
    if (mxcUrl) zam.storage.set(key, mxcUrl);
  } catch (error) {
    setStatus(refs.status, "error", messageOf(error, t("couldNotApply")));
  }
}
function paintLocalPreview(preview, mime, url) {
  preview.textContent = "";
  preview.classList.remove("zam-pd-preview--empty");
  if (mime.toLowerCase().startsWith("video/")) {
    const video = document.createElement("video");
    video.poster = BLANK_POSTER;
    video.src = url;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    void video.play().catch(() => {
    });
    preview.appendChild(video);
    return;
  }
  const img = document.createElement("img");
  img.src = url;
  img.alt = "";
  img.draggable = false;
  preview.appendChild(img);
}
/** A file's MIME type. Browsers that can't decode JPEG XL (or, older ones,
 *  AVIF) report an empty type, so fall back to the extension. */
function fileMime(file) {
  const type = (file.type || "").toLowerCase();
  if (type) return type;
  const name = (file.name || "").toLowerCase();
  if (name.endsWith(".jxl")) return "image/jxl";
  if (name.endsWith(".avif")) return "image/avif";
  if (name.endsWith(".svg")) return SVG_MIME;
  return "";
}
function guessExtension(mime) {
  switch (mime.toLowerCase()) {
    case "image/png":
      return ".png";
    case "image/jpeg":
      return ".jpg";
    case "image/gif":
      return ".gif";
    case "image/webp":
      return ".webp";
    case "image/avif":
      return ".avif";
    case "image/jxl":
      return ".jxl";
    case "image/svg+xml":
      return ".svg";
    case "video/webm":
      return ".webm";
    default:
      return "";
  }
}
function messageOf(error, fallback = t("somethingWrong")) {
  if (error instanceof Error && error.message) {
    return error.message.length > 160 ? `${error.message.slice(0, 160)}\u2026` : error.message;
  }
  return fallback;
}

// src/profile-decorations/overlays.ts
// Zam's Avatar renders an <img class="object-cover"> when the user has a
// picture, and a <span class="initials-glyph"> (their initials) when not.
// Both sit in the same square overflow-hidden box, so either one anchors the
// decoration; matching only images left picture-less users undecorated.
var AVATAR_GLYPH = "span.initials-glyph";
var AVATAR_SELECTOR = ['[data-zam-region="timeline"] [data-sender]', "[data-user-id]", '[data-zam-region="app"]', ".fixed.inset-0.isolate"].flatMap((scope) => [`${scope} img`, `${scope} ${AVATAR_GLYPH}`]).join(", ");
var MEMBER_ROW_SELECTOR = '[data-zam-region="member-list"] [data-user-id]';
// Matches room rows too: see isDmRow.
var DM_ROW_SELECTOR = '[data-zam-region="room-list"] [data-room-id]';
var AVATAR_DECOR_SCALE = 1.3;
var AVATAR_BOX_MIN_PX = 12;
var AVATAR_BOX_MAX_PX = 160;
function rowUserId(el) {
  try {
    const userRow = el.closest("[data-user-id]");
    const id = userRow?.getAttribute("data-user-id");
    if (id) return id;
    const senderRow = el.closest("[data-sender]");
    return senderRow?.getAttribute("data-sender") ?? null;
  } catch {
    return null;
  }
}
function isOwnOverlay(el) {
  try {
    return el.closest("[data-pd-avatar],[data-pd-effect],[data-pd-frame]") !== null;
  } catch {
    return false;
  }
}
// A room row's button is the row's own child; a DM row wraps its button. A
// two-person room in the Rooms list is not a DM row: no nameplate there.
function isDmRow(row) {
  return ![...row.children].some((child) => child.tagName.toLowerCase() === "button");
}
function avatarBoxOf(img) {
  try {
    const isPicture = img instanceof HTMLImageElement && img.classList.contains("object-cover");
    if (!isPicture && !img.matches(AVATAR_GLYPH)) return null;
    const box = img.parentElement;
    if (!box) return null;
    const tag = box.tagName.toLowerCase();
    if (tag !== "div" && tag !== "span") return null;
    if (!box.classList.contains("overflow-hidden")) return null;
    const width = Number.parseFloat(box.style.width);
    const height = Number.parseFloat(box.style.height);
    if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
    if (Math.abs(width - height) > 1) return null;
    if (width < AVATAR_BOX_MIN_PX || width > AVATAR_BOX_MAX_PX) return null;
    return box;
  } catch {
    return null;
  }
}
function isTimelineAvatar(img) {
  try {
    return img.closest('[data-zam-region="timeline"]') !== null;
  } catch {
    return false;
  }
}
function isRowAuthorAvatar(img, box) {
  try {
    if (img.closest("[data-receipt-key]")) return false;
    const anchor = box.parentElement;
    if (!anchor || anchor.tagName.toLowerCase() !== "button") return false;
    // Ignore the plugin's own overlay, or repaints would count it as a
    // second child and drop the decoration.
    if ([...anchor.children].filter((c) => !c.hasAttribute("data-pd-avatar")).length !== 1) return false;
    const size = Number.parseFloat(box.style.width);
    if (!Number.isFinite(size) || size < 32) return false;
    return true;
  } catch {
    return false;
  }
}
var NOT_FOOTER_SELECTOR = ["[data-chat-area]", ...["room-header", "timeline", "composer", "member-list", "call"].map((r) => `[data-zam-region="${r}"]`)].join(",");
function isFooterAvatar(img, box) {
  try {
    if (isTimelineAvatar(img)) return false;
    if (img.closest("[data-user-id],[data-room-id],[data-nav-pinned]")) return false;
    // The account menu's avatars sit in buttons too, but its rows aren't
    // the account panel: no nameplate there.
    if (img.closest(".fixed.inset-0.isolate")) return false;
    // A DM's room header has the peer's avatar in a positioned button too;
    // taken for the account panel, it put the nameplate behind the whole chat.
    if (img.closest(NOT_FOOTER_SELECTOR)) return false;
    const anchor = box.parentElement;
    if (!anchor || anchor.tagName.toLowerCase() !== "button") return false;
    return window.getComputedStyle(anchor).position !== "static";
  } catch {
    return false;
  }
}
function footerPanelOf(box) {
  try {
    const panel = box.parentElement?.parentElement?.parentElement ?? null;
    if (!panel || panel.tagName.toLowerCase() !== "div") return null;
    // The account panel is a small bar: never a wrapper around (or itself)
    // one of Zam's regions.
    if (panel.matches("[data-zam-region]") || panel.querySelector("[data-zam-region]")) return null;
    return panel;
  } catch {
    return null;
  }
}
function decorationScale(value) {
  return value?.scalePct ? value.scalePct / 100 : AVATAR_DECOR_SCALE;
}
/**
 * How much a transform on `el` or an ancestor currently scales it. Offset
 * sizes ignore transforms but are rounded, so under 1px apart is no scale.
 */
function transformScale(rectSize, offsetSize) {
  if (!offsetSize || !rectSize || Math.abs(rectSize - offsetSize) < 1) return 1;
  return rectSize / offsetSize;
}
function measureAvatarOverlay(box, anchor, scale = AVATAR_DECOR_SCALE) {
  const boxRect = box.getBoundingClientRect();
  const anchorRect = anchor.getBoundingClientRect();
  const anchorStyle = window.getComputedStyle(anchor);
  const borderLeft = Number.parseFloat(anchorStyle.borderLeftWidth) || 0;
  const borderTop = Number.parseFloat(anchorStyle.borderTopWidth) || 0;
  // Zam scales call tiles while they move to a new place in the grid. The
  // rects are scaled then but the overlay's left/top/width/height aren't, and
  // the end of a transform triggers no re-measure: undo the scale here.
  const scaleX = transformScale(anchorRect.width, anchor.offsetWidth);
  const scaleY = transformScale(anchorRect.height, anchor.offsetHeight);
  const boxWidth = boxRect.width / scaleX;
  const boxHeight = boxRect.height / scaleY;
  const x = (boxRect.left - anchorRect.left) / scaleX - borderLeft;
  const y = (boxRect.top - anchorRect.top) / scaleY - borderTop;
  const width = boxWidth * scale;
  const height = boxHeight * scale;
  return { left: `${x - (width - boxWidth) / 2}px`, top: `${y - (height - boxHeight) / 2}px`, width: `${width}px`, height: `${height}px` };
}
function applyAvatarOverlay(overlay, pos) {
  // Unchanged values are skipped so a repaint doesn't dirty the style.
  for (const prop of ["left", "top", "width", "height"]) {
    if (overlay.style[prop] !== pos[prop]) overlay.style[prop] = pos[prop];
  }
}
function placeAvatarOverlay(overlay, box, anchor, scale = AVATAR_DECOR_SCALE) {
  applyAvatarOverlay(overlay, measureAvatarOverlay(box, anchor, scale));
}
function installOverlays(zam, store) {
  let disposed = false;
  // The "Always animate" plugin setting: decorations and video nameplates
  // play all the time instead of only while their row is hovered.
  const alwaysAnimate = () => alwaysAnimateOn(zam);
  let frame = null;
  const disposables = [];
  const avatars = /* @__PURE__ */ new Map();
  // Avatar -> resolver, for avatars whose user isn't known yet.
  const unresolvedAvatars = /* @__PURE__ */ new Map();
  const memberRows = /* @__PURE__ */ new Map();
  const dmRows = /* @__PURE__ */ new Map();
  const footerAvatars = /* @__PURE__ */ new Map();
  const armedDims = /* @__PURE__ */ new Map();
  // Element -> applied inline styles, keyed by the property names. Applying
  // the same values again is a no-op: repaints used to stack a new style
  // handle (here and in Zam) on every row on every repaint.
  const inlineStyles = /* @__PURE__ */ new Map();
  const trackStyle = (el, props) => {
    let applied = inlineStyles.get(el);
    if (!applied) {
      applied = /* @__PURE__ */ new Map();
      inlineStyles.set(el, applied);
    }
    const key = Object.keys(props).sort().join(",");
    const sig = JSON.stringify(props);
    const prev = applied.get(key);
    if (prev && prev.sig === sig) return;
    if (prev) {
      try {
        prev.handle.dispose();
      } catch {
      }
    }
    try {
      applied.set(key, { sig, handle: zam.dom.style(el, props) });
    } catch {
      applied.delete(key);
    }
  };
  /** Undoes one trackStyle() call, given the property names it set. */
  const untrackStyle = (el, names) => {
    const applied = inlineStyles.get(el);
    const key = [...names].sort().join(",");
    const prev = applied?.get(key);
    if (!prev) return;
    applied.delete(key);
    try {
      prev.handle.dispose();
    } catch {
    }
  };
  /** Positions with "relative" once, without a style read on every repaint. */
  const positioned = /* @__PURE__ */ new WeakSet();
  const ensurePositioned = (el) => {
    if (positioned.has(el)) return;
    positioned.add(el);
    try {
      if (window.getComputedStyle(el).position === "static") trackStyle(el, { position: "relative" });
    } catch {
    }
  };
  // Row -> the children lifted above its video nameplate (liftRowChildren).
  const liftedChildren = /* @__PURE__ */ new Map();
  const unliftRowChildren = (row) => {
    const kids = liftedChildren.get(row);
    if (!kids) return;
    liftedChildren.delete(row);
    for (const kid of kids) clearStyles(kid);
  };
  const clearStyles = (el) => {
    disarmVideoHover(el);
    if (el.hasAttribute?.("data-pd-np")) {
      el.removeAttribute("data-pd-np");
      unmarkNameplateText(el);
    }
    unliftRowChildren(el);
    positioned.delete(el);
    const applied = inlineStyles.get(el);
    if (!applied) return;
    inlineStyles.delete(el);
    for (const { handle } of [...applied.values()].reverse()) {
      try {
        handle.dispose();
      } catch {
      }
    }
  };
  // Avatar overlays are measured in one batch: all reads, then all writes.
  // Measuring each avatar right after positioning the previous one forced a
  // full layout per decorated avatar on every repaint.
  const placements = /* @__PURE__ */ new Map();
  let placeFrame = null;
  const flushPlacements = () => {
    if (placeFrame !== null) {
      window.cancelAnimationFrame(placeFrame);
      placeFrame = null;
    }
    const jobs = [...placements.values()];
    placements.clear();
    const measured = [];
    for (const job of jobs) {
      if (!job.overlay.isConnected) continue;
      try {
        measured.push([job, measureAvatarOverlay(job.box, job.anchor, job.scale)]);
      } catch {
      }
    }
    for (const [job, pos] of measured) applyAvatarOverlay(job.overlay, pos);
  };
  // Last placement job per avatar box and anchor, so a resize re-places it.
  // Side panels resize call tiles without a window "resize" event.
  const lastPlacement = new WeakMap();
  const observedSizes = new WeakSet();
  let resizeObserver = null;
  const onAvatarResize = (entries) => {
    for (const entry of entries) {
      const job = lastPlacement.get(entry.target);
      if (!job || !job.overlay.isConnected) {
        try {
          resizeObserver?.unobserve(entry.target);
        } catch {
        }
        continue;
      }
      queuePlacement(job.overlay, job.box, job.anchor, job.scale);
    }
  };
  const observeSize = (el) => {
    if (observedSizes.has(el)) return;
    observedSizes.add(el);
    try {
      if (!resizeObserver && typeof ResizeObserver === "function") resizeObserver = new ResizeObserver(onAvatarResize);
      resizeObserver?.observe(el);
    } catch {
    }
  };
  const queuePlacement = (overlay, box, anchor, scale) => {
    const job = { overlay, box, anchor, scale };
    placements.set(overlay, job);
    lastPlacement.set(box, job);
    lastPlacement.set(anchor, job);
    observeSize(box);
    observeSize(anchor);
    if (placeFrame === null && !disposed) {
      placeFrame = window.requestAnimationFrame(() => {
        placeFrame = null;
        flushPlacements();
      });
    }
  };
  const schedule = () => {
    if (disposed || frame !== null) return;
    frame = window.requestAnimationFrame(() => {
      frame = null;
      try {
        repaintAll();
      } catch (error) {
        console.warn("[profile-decorations] could not repaint", error);
      }
    });
  };
  function hoverTargetOf(img, anchor) {
    try {
      return footerAvatars.get(img) ?? img.closest("[data-user-id],[data-room-id]") ?? img.closest("[data-sender]") ?? anchor;
    } catch {
      return anchor;
    }
  }
  // Target element -> its listeners. One pair per row or message, looking up
  // the overlays inside it when the pointer arrives, so removing an overlay
  // needs no cleanup; pairs on detached elements are dropped each repaint
  // and all of them on unload.
  const avatarHover = /* @__PURE__ */ new Map();
  function swapAvatarOverlays(target, animate) {
    let overlays = [];
    try {
      overlays = target.querySelectorAll("[data-pd-avatar]");
    } catch {
      return;
    }
    // "Always animate" is an explicit opt-in and wins; otherwise reduced
    // motion keeps list avatars on their first frame, hover or not.
    if (alwaysAnimate()) animate = true;
    else if (prefersReducedMotion()) animate = false;
    for (const overlay of overlays) {
      const next = animate ? overlay.dataset.pdAnim : overlay.dataset.pdPoster;
      if (next && overlay.getAttribute("src") !== next) overlay.src = next;
    }
  }
  /** Arms hover on `target` once; returns whether it is hovered now. */
  function hoverArmedAvatar(target) {
    let entry = avatarHover.get(target);
    if (!entry) {
      entry = { hovered: false };
      entry.enter = () => {
        entry.hovered = true;
        swapAvatarOverlays(target, true);
      };
      entry.leave = () => {
        entry.hovered = false;
        swapAvatarOverlays(target, false);
      };
      target.addEventListener("mouseenter", entry.enter);
      target.addEventListener("mouseleave", entry.leave);
      avatarHover.set(target, entry);
      try {
        entry.hovered = target.matches(":hover");
      } catch {
      }
    }
    return entry.hovered;
  }
  function pruneAvatarHover(all = false) {
    for (const [target, entry] of avatarHover) {
      if (!all && target.isConnected) continue;
      target.removeEventListener("mouseenter", entry.enter);
      target.removeEventListener("mouseleave", entry.leave);
      avatarHover.delete(target);
    }
  }
  function paintAvatar(img, trackedUserId) {
    const box = avatarBoxOf(img);
    if (box && isTimelineAvatar(img) && !isRowAuthorAvatar(img, box)) {
      box.parentElement?.querySelector(":scope > [data-pd-avatar]")?.remove();
      return;
    }
    const anchor = box?.parentElement ?? null;
    const existing = anchor?.querySelector(":scope > [data-pd-avatar]");
    const userId = rowUserId(img) ?? trackedUserId;
    const decorations = box && anchor ? store.getCached(userId) : null;
    const deco = decorations?.avatarDecoration;
    const url = deco ? store.imageUrl(deco.mxc, deco.mime) : null;
    // Like Discord, a decoration outside the profile card rests on its first
    // frame and animates only while its row or message is hovered.
    const hoverEl = anchor ? hoverTargetOf(img, anchor) : null;
    const hovered = hoverEl && url ? alwaysAnimate() || !prefersReducedMotion() && hoverArmedAvatar(hoverEl) : false;
    const poster = deco && url && !hovered ? store.posterUrl(deco.mxc, deco.mime) : url;
    if (!box || !anchor || !url || !poster) {
      if (existing) existing.remove();
      return;
    }
    ensurePositioned(anchor);
    let overlay;
    if (existing instanceof HTMLImageElement) {
      overlay = existing;
    } else {
      if (existing) existing.remove();
      overlay = document.createElement("img");
      overlay.setAttribute("data-pd-avatar", "yes");
      overlay.className = "zam-pd-avatar";
      overlay.alt = "";
      overlay.draggable = false;
      // Directly after the avatar box: positioned, it paints over the box,
      // and later siblings (presence dot, buttons) still paint over it.
      box.after(overlay);
    }
    overlay.dataset.pdAnim = url;
    overlay.dataset.pdPoster = poster;
    const shown = hovered ? url : poster;
    if (overlay.getAttribute("src") !== shown) overlay.src = shown;
    try {
      overlay.dataset.pdSrc = shown;
    } catch {
    }
    queuePlacement(overlay, box, anchor, decorationScale(decorations.avatarDecoration));
  }
  // Text over a nameplate gets a backing box in the theme's background
  // colour (see the [data-pd-np-text] rule): its own text-holding elements,
  // not the avatar and not badges that paint their own background.
  function markNameplateText(row) {
    let walker;
    try {
      walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    } catch {
      return;
    }
    const seen = /* @__PURE__ */ new Set();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.nodeValue?.trim()) continue;
      const el = node.parentElement;
      if (!el || el === row || seen.has(el)) continue;
      seen.add(el);
      if (el.hasAttribute("data-pd-np-text")) continue;
      if (el.closest("[data-pd-avatar],[data-pd-nameplate-video]")) continue;
      let bg = "";
      try {
        bg = window.getComputedStyle(el).backgroundColor;
      } catch {
      }
      if (bg && bg !== "transparent" && !/rgba\(.*,\s*0\)$/.test(bg)) continue;
      el.setAttribute("data-pd-np-text", "");
    }
    // Name over preview: the name box's bottom corners and the preview
    // box's top-start corner are square, so the two read as one shape.
    const marked = row.querySelectorAll("[data-pd-np-text]");
    marked.forEach((t, i) => {
      const role = marked.length < 2 ? "" : i === 0 ? "top" : i === 1 ? "next" : "";
      if (t.getAttribute("data-pd-np-text") !== role) t.setAttribute("data-pd-np-text", role);
    });
  }
  function unmarkNameplateText(row) {
    row.querySelectorAll("[data-pd-np-text]").forEach((t) => {
      t.removeAttribute("data-pd-np-text");
    });
  }
  function nameplateUrl(decorations) {
    const plate = decorations?.nameplate;
    if (!plate || isVideoValue(plate)) return null;
    return store.imageUrl(plate.mxc, plate.mime);
  }
  // The video nameplate is absolutely positioned and prepended, so it paints
  // above every static sibling in the row (the name, the settings button,
  // plain text). Positioned elements paint in DOM order and the video is
  // first, so making those siblings positioned too puts them back on top.
  // Reverted with the row (clearStyles / unliftRowChildren).
  // Video nameplates (often WebM with alpha, which no GPU decoder handles)
  // rest on their first-frame still. A <video> exists only while its row
  // should play (see createNameplate), so a closed drawer, an off-screen row
  // or a drawer that is moving holds no decoder.
  const nameplates = /* @__PURE__ */ new Map();
  const nameplateByWrapper = /* @__PURE__ */ new Map();
  let nameplateView = null;
  // Drawer element -> { observer, players }: one attribute observer per
  // drawer, watching only data-drawer-motion (not the whole document).
  const drawerWatch = /* @__PURE__ */ new Map();
  const NAMEPLATE_SETTLE_MS = 300;
  const DRAWER_MOTION = "data-drawer-motion";
  function nameplateViewObserver() {
    if (nameplateView || typeof IntersectionObserver !== "function") return nameplateView;
    nameplateView = new IntersectionObserver((entries) => {
      for (const entry of entries) nameplateByWrapper.get(entry.target)?.setInView(entry.isIntersecting);
    });
    return nameplateView;
  }
  // The drawer a row lives in: the closest element carrying the motion
  // attribute, else the nearest fixed ancestor (the mobile drawer is one).
  function drawerOfRow(row) {
    try {
      const marked = row.closest(`[${DRAWER_MOTION}]`);
      if (marked) return marked;
      for (let node = row.parentElement; node && node !== document.body; node = node.parentElement) {
        if (window.getComputedStyle(node).position === "fixed") return node;
      }
    } catch {
    }
    return null;
  }
  function watchDrawer(drawer, np) {
    let entry = drawerWatch.get(drawer);
    if (!entry) {
      const players = /* @__PURE__ */ new Set();
      let observer = null;
      try {
        observer = new MutationObserver(() => {
          const moving = drawer.hasAttribute(DRAWER_MOTION);
          for (const player of [...players]) player.setMoving(moving);
        });
        observer.observe(drawer, { attributes: true, attributeFilter: [DRAWER_MOTION] });
      } catch {
        observer = null;
      }
      entry = { observer, players };
      drawerWatch.set(drawer, entry);
    }
    entry.players.add(np);
  }
  function unwatchDrawer(drawer, np) {
    const entry = drawerWatch.get(drawer);
    if (!entry) return;
    entry.players.delete(np);
    if (entry.players.size) return;
    drawerWatch.delete(drawer);
    try {
      entry.observer?.disconnect();
    } catch {
    }
  }
  // One player per video nameplate row: the still (an <img>, always there
  // once made) and, only while playing, a <video> layered over it.
  function createNameplate(row, wrapper) {
    const np = {
      wrapper,
      mxc: null,
      img: null,
      video: null,
      failed: false,
      hovered: false,
      inView: false,
      settled: false,
      moving: false,
      drawer: null,
      settleTimer: null,
      disposed: false
    };
    const clearSettle = () => {
      if (np.settleTimer === null) return;
      window.clearTimeout(np.settleTimer);
      np.settleTimer = null;
    };
    const teardownVideo = () => {
      const video = np.video;
      if (!video) return;
      np.video = null;
      video.removeEventListener("playing", np.onPlaying);
      video.removeEventListener("error", np.onError);
      try {
        video.pause();
      } catch {
      }
      video.removeAttribute("data-pd-live");
      // Dropping the source and reloading releases the decoder.
      try {
        video.removeAttribute("src");
        video.load();
      } catch {
      }
      video.remove();
    };
    const wantsPlay = () => {
      if (document.hidden || !np.inView || !np.settled) return false;
      return alwaysAnimate() || !prefersReducedMotion() && np.hovered;
    };
    const ensureVideo = () => {
      if (np.video || np.failed || !np.mxc) return;
      const url = store.videoUrl(np.mxc);
      if (!url) return;
      const video = document.createElement("video");
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = "auto";
      video.setAttribute("aria-hidden", "true");
      video.addEventListener("playing", np.onPlaying);
      video.addEventListener("error", np.onError);
      video.src = url;
      // After the still in the wrapper, so it paints above it.
      wrapper.append(video);
      np.video = video;
    };
    const sync = () => {
      if (np.disposed) return;
      if (np.moving) {
        // The drawer is moving: hold on the still. Pause at once; the
        // decoder is freed once it is at rest (or the row is off screen).
        const video = np.video;
        if (video) {
          try {
            video.pause();
          } catch {
          }
          video.removeAttribute("data-pd-live");
        }
        return;
      }
      if (!wantsPlay()) {
        teardownVideo();
        return;
      }
      ensureVideo();
      if (np.video?.paused) void np.video.play().catch(() => {});
    };
    // The setting and visibility listeners (syncVideos) call this too.
    np.sync = sync;
    np.onPlaying = () => {
      np.video?.setAttribute("data-pd-live", "");
    };
    np.onError = () => {
      teardownVideo();
      np.failed = true;
    };
    np.onEnter = () => {
      np.hovered = true;
      sync();
    };
    np.onLeave = () => {
      np.hovered = false;
      sync();
    };
    np.setInView = (inView) => {
      if (np.disposed || inView === np.inView) return;
      np.inView = inView;
      clearSettle();
      np.settled = false;
      if (inView) {
        // Older Zam never sets the motion attribute: a row that just came on
        // screen (often during a slide) waits a moment before it plays.
        np.settleTimer = window.setTimeout(() => {
          np.settleTimer = null;
          np.settled = true;
          sync();
        }, NAMEPLATE_SETTLE_MS);
      } else {
        sync();
      }
    };
    np.setMoving = (moving) => {
      if (np.disposed || moving === np.moving) return;
      np.moving = moving;
      sync();
    };
    const bindDrawer = () => {
      if (np.drawer) unwatchDrawer(np.drawer, np);
      np.drawer = drawerOfRow(row);
      np.moving = !!np.drawer?.hasAttribute(DRAWER_MOTION);
      if (np.drawer) watchDrawer(np.drawer, np);
    };
    np.update = (mxc, still) => {
      if (np.disposed) return;
      if (mxc !== np.mxc) {
        teardownVideo();
        np.mxc = mxc;
        np.failed = false;
      }
      if (still) {
        if (!np.img) {
          const img = document.createElement("img");
          img.alt = "";
          img.draggable = false;
          img.setAttribute("aria-hidden", "true");
          wrapper.prepend(img);
          np.img = img;
        }
        if (np.img.getAttribute("src") !== still) np.img.src = still;
      } else if (np.img) {
        np.img.remove();
        np.img = null;
      }
      if (np.drawer && !np.drawer.isConnected) bindDrawer();
      sync();
    };
    np.dispose = () => {
      if (np.disposed) return;
      np.disposed = true;
      clearSettle();
      row.removeEventListener("mouseenter", np.onEnter);
      row.removeEventListener("mouseleave", np.onLeave);
      if (np.drawer) unwatchDrawer(np.drawer, np);
      np.drawer = null;
      teardownVideo();
      try {
        nameplateView?.unobserve(wrapper);
      } catch {
      }
      nameplateByWrapper.delete(wrapper);
      if (nameplates.get(row) === np) nameplates.delete(row);
      wrapper.remove();
    };
    bindDrawer();
    try {
      np.hovered = row.matches(":hover");
    } catch {
    }
    row.addEventListener("mouseenter", np.onEnter);
    row.addEventListener("mouseleave", np.onLeave);
    nameplateByWrapper.set(wrapper, np);
    const view = nameplateViewObserver();
    if (view) view.observe(wrapper);
    else np.setInView(true);
    return np;
  }
  function armVideoHover(row, wrapper, mxc, still) {
    nameplates.get(row)?.dispose();
    const np = createNameplate(row, wrapper);
    nameplates.set(row, np);
    np.update(mxc, still);
  }
  function disarmVideoHover(row) {
    nameplates.get(row)?.dispose();
  }
  function liftRowChildren(row, video) {
    let kids = liftedChildren.get(row);
    if (!kids) {
      kids = /* @__PURE__ */ new Set();
      liftedChildren.set(row, kids);
    }
    for (const child of row.children) {
      if (child === video || kids.has(child) || positioned.has(child)) continue;
      positioned.add(child);
      let position = "";
      try {
        position = window.getComputedStyle(child).position;
      } catch {
      }
      if (position !== "static") continue;
      trackStyle(child, { position: "relative" });
      kids.add(child);
    }
  }
  // An image nameplate's styles on a row, and on the account panel.
  const PLATE_IMAGE_PROPS = ["background-image", "background-size", "background-position", "border-radius"];
  const PLATE_BAR_PROPS = ["--pd-np-image"];
  function paintMemberRow(row, userId, options) {
    const decorations = store.getCached(userId);
    const image = nameplateUrl(decorations);
    const video = decorations?.nameplate;
    const existing = row.querySelector(
      ":scope > [data-pd-nameplate-video]"
    );
    if (!image && !(video && isVideoValue(video))) {
      clearStyles(row);
      if (existing) {
        existing.remove();
        disarmVideoHover(row);
      }
      return;
    }
    ensurePositioned(row);
    // "bar": the account panel, painted by CSS clear of its safe-area padding.
    const bar = options?.rounded === false;
    if (!row.hasAttribute("data-pd-np")) row.setAttribute("data-pd-np", bar ? "bar" : "");
    markNameplateText(row);
    if (image) {
      if (existing) {
        existing.remove();
        disarmVideoHover(row);
      }
      unliftRowChildren(row);
      if (bar) {
        trackStyle(row, { "--pd-np-image": `url("${cssString(image)}")` });
        return;
      }
      trackStyle(row, {
        "background-image": `url("${cssString(image)}")`,
        "background-size": "cover",
        "background-position": "center",
        // Member and DM rows are floating pills; the account panel
        // is a flush bar and keeps its square corners.
        "border-radius": "8px"
      });
      return;
    }
    if (video && isVideoValue(video)) {
      // The row may have had an image nameplate until now (account switched,
      // or nameplate changed): it would show through a transparent video.
      untrackStyle(row, PLATE_IMAGE_PROPS);
      untrackStyle(row, PLATE_BAR_PROPS);
      const url = store.videoUrl(video.mxc);
      const still = store.videoPosterUrl(video.mxc);
      if (!url && !still) {
        if (existing) {
          existing.remove();
          disarmVideoHover(row);
        }
        unliftRowChildren(row);
        row.removeAttribute("data-pd-np");
        unmarkNameplateText(row);
        return;
      }
      const player = nameplates.get(row);
      if (existing && player && player.wrapper === existing) {
        liftRowChildren(row, existing);
        player.update(video.mxc, still);
        return;
      }
      if (existing) {
        existing.remove();
        disarmVideoHover(row);
      }
      const wrapper = document.createElement("div");
      wrapper.setAttribute("data-pd-nameplate-video", "yes");
      wrapper.className = "zam-pd-nameplate-video";
      row.prepend(wrapper);
      liftRowChildren(row, wrapper);
      armVideoHover(row, wrapper, video.mxc, still);
    }
  }
  // The rooms m.direct lists, as a set; null when the account has no m.direct
  // data, in which case every two-person room counts as a DM, as before.
  function directRoomIds() {
    let direct = null;
    try {
      direct = zam.matrix.getAccountData("m.direct");
    } catch {
      direct = null;
    }
    if (!direct || typeof direct !== "object") return null;
    const rooms = /* @__PURE__ */ new Set();
    for (const list of Object.values(direct)) {
      if (Array.isArray(list)) for (const id of list) rooms.add(id);
    }
    return rooms;
  }
  // `directSet` is passed by repaintAll (read once per pass); undefined reads it.
  function dmPeerOf(roomId, directSet = directRoomIds()) {
    if (directSet && !directSet.has(roomId)) return null;
    let members = [];
    try {
      members = zam.matrix.getMembers(roomId);
    } catch {
      members = [];
    }
    let self = null;
    try {
      self = selfUserId(zam);
    } catch {
      self = null;
    }
    const strangers = members.map((m) => m.userId).filter((id) => id && id !== self);
    if (strangers.length !== 1) return null;
    return strangers[0];
  }
  function paintDmRow(row, roomId, directSet) {
    const peer = dmPeerOf(roomId, directSet);
    if (!peer) {
      clearStyles(row);
      row.querySelector(":scope > [data-pd-nameplate-video]")?.remove();
      return;
    }
    paintMemberRow(row, peer);
  }
  function clearFooter(img) {
    try {
      const anchor = img.parentElement?.parentElement;
      anchor?.querySelector(":scope > [data-pd-avatar]")?.remove();
      if (anchor) clearStyles(anchor);
    } catch {
    }
    const panel = footerAvatars.get(img);
    if (panel) {
      clearStyles(panel);
      try {
        panel.querySelector(":scope > [data-pd-nameplate-video]")?.remove();
      } catch {
      }
    }
  }
  function paintFooter(img) {
    const panel = footerAvatars.get(img);
    const self = selfUserId(zam);
    if (!self || !panel || !panel.isConnected) {
      clearFooter(img);
      return;
    }
    paintAvatar(img, self);
    paintMemberRow(panel, self, { rounded: false });
    armPanelDims(panel);
  }
  function armPanelDims(panel) {
    let buttons = [];
    try {
      buttons = [...panel.querySelectorAll("button")];
    } catch {
      return;
    }
    for (const button of buttons) {
      if (armedDims.has(button)) continue;
      armedDims.set(button, armButtonDim(button));
    }
    for (const [button, disarm] of armedDims) {
      if (button.isConnected) continue;
      armedDims.delete(button);
      try {
        disarm();
      } catch {
      }
    }
  }
  // A CSS :hover rule (see .zam-pd-dim) rather than mouseenter/leave
  // listeners: leave events get skipped on touch taps and when a popover
  // opens over the button, which left the dim stuck on.
  function armButtonDim(button) {
    try {
      button.setAttribute("data-pd-dim", "");
    } catch {
    }
    return () => {
      try {
        button.removeAttribute("data-pd-dim");
      } catch {
      }
    };
  }
  function repaintAll() {
    if (disposed) return;
    try {
      store.syncAccount();
      store.loadOwn();
    } catch {
    }
    retryUnresolvedAvatars();
    for (const [img, userId] of avatars) {
      if (!img.isConnected) continue;
      try {
        paintAvatar(img, userId);
      } catch {
      }
    }
    for (const [row, userId] of memberRows) {
      if (!row.isConnected) continue;
      try {
        paintMemberRow(row, userId);
      } catch {
      }
    }
    const directSet = dmRows.size ? directRoomIds() : null;
    for (const [row, roomId] of dmRows) {
      if (!row.isConnected) continue;
      try {
        paintDmRow(row, roomId, directSet);
      } catch {
      }
    }
    for (const img of footerAvatars.keys()) {
      if (!img.isConnected) {
        footerAvatars.delete(img);
        continue;
      }
      try {
        paintFooter(img);
      } catch {
      }
    }
    for (const [row, np] of [...nameplates]) {
      if (!row.isConnected || !np.wrapper.isConnected) np.dispose();
    }
    flushPlacements();
    pruneAvatarHover();
  }
  function trackAvatar(el, userId) {
    avatars.set(el, userId);
    paintAvatar(el, userId);
    if (!store.getCached(userId)) {
      void store.fetchUser(userId).then((found) => {
        if (found) schedule();
      });
    }
  }
  // The only member whose name (as Zam shows it: display name, or the
  // Matrix ID when there is none or "Show Matrix IDs" is on) is `name`.
  function memberNamed(roomId, name) {
    if (!roomId || !name) return null;
    let members = [];
    try {
      members = zam.matrix.getMembers(roomId);
    } catch {
      return null;
    }
    const byId = members.find((m) => m.userId === name);
    if (byId) return byId.userId;
    const named = members.filter((m) => (m.displayName || m.userId) === name);
    return named.length === 1 ? named[0].userId : null;
  }
  // Avatars Zam draws without a user ID in the DOM: a DM row's (its peer),
  // an unread or pinned DM's on the space rail (likewise),
  // a voice room's call roster in the room list, and the call screen's
  // participant tiles (both looked up by the name shown beside them), and the
  // account menu's avatars (its own, and the Switch Accounts rows).
  // Returns a function that resolves the user, or null when `el` is none of
  // those. Members and m.direct may not be loaded yet, hence a function.
  function lateAvatarResolver(el, box) {
    try {
      // Pinned rooms that aren't DMs resolve to nobody and stay undecorated.
      const railRoomId = el.closest("[data-nav-pinned]")?.getAttribute("data-nav-pinned");
      if (railRoomId) return () => dmPeerOf(railRoomId);
      if (el.closest('[data-zam-region="room-list"]')) {
        const button = el.closest("button");
        if (!button) return null;
        const row = button.closest("[data-room-id]");
        if (row && row.querySelector("button") === button) {
          // A room row's button is the row's own child and its avatar is
          // the room's; a DM row wraps its button (beside its call roster).
          if (button.parentElement === row) return null;
          const roomId = row.getAttribute("data-room-id");
          return () => dmPeerOf(roomId);
        }
        // Call roster entry: inside the DM row's wrapper, or (for rooms) the
        // roster block right after the room row (a drop marker may sit
        // between them).
        if (!button.hasAttribute("title")) return null;
        let roomId = row?.getAttribute("data-room-id") ?? null;
        if (!roomId) {
          let prev = button.parentElement?.previousElementSibling ?? null;
          for (let i = 0; i < 2 && prev && !prev.hasAttribute("data-room-id"); i++)
            prev = prev.previousElementSibling;
          roomId = prev?.getAttribute("data-room-id") ?? null;
        }
        const label = button.querySelector("span.truncate");
        if (!roomId || !label) return null;
        return () => memberNamed(roomId, label.textContent?.trim() ?? "");
      }
      // Account menu (a portal on document.body): your own avatar, and the
      // rows of the Switch Accounts view, whose sign-out button's title has
      // the Matrix user ID in it.
      if (el.closest(".fixed.inset-0.isolate")) {
        const anchor = box.parentElement;
        if (anchor && anchor.tagName.toLowerCase() === "div" && anchor.classList.contains("-mt-10") && anchor.classList.contains("rounded-full")) {
          return () => {
            try {
              return zam.matrix.getCurrentUserId();
            } catch {
              return null;
            }
          };
        }
        const signOut = el.closest("button")?.nextElementSibling ?? null;
        const match = signOut instanceof HTMLButtonElement ? (signOut.getAttribute("title") ?? "").match(/@[^\s:]+:[^\s]+/) : null;
        if (match) {
          const userId = match[0].replace(/[)"'.,;]+$/, "");
          return () => userId;
        }
        return null;
      }
      // Call screen tiles: the compact strip's tile carries the name as its
      // title; the big grid's has it in a label under the avatar instead.
      const tile = box.parentElement;
      if (tile && tile.closest('[data-zam-region="call"]')) {
        const tileName = () => {
          const title = tile.getAttribute("title");
          if (title) return title;
          const label = tile.querySelector(":scope > div > span.truncate");
          if (label?.textContent?.trim()) return label.textContent.trim();
          return el instanceof HTMLImageElement ? el.alt : "";
        };
        return () => {
          let roomId = null;
          try {
            roomId = zam.navigation.getActiveRoomId();
          } catch {
          }
          return memberNamed(roomId, tileName());
        };
      }
    } catch {
    }
    return null;
  }
  // Retries the avatars whose user couldn't be told yet (members not loaded).
  function retryUnresolvedAvatars() {
    for (const [el, resolve] of unresolvedAvatars) {
      if (!el.isConnected) {
        unresolvedAvatars.delete(el);
        continue;
      }
      let userId = null;
      try {
        userId = resolve();
      } catch {
      }
      if (!userId) continue;
      unresolvedAvatars.delete(el);
      try {
        trackAvatar(el, userId);
      } catch {
      }
    }
  }
  disposables.push(
    zam.dom.observe(AVATAR_SELECTOR, {
      added(el) {
        if (!(el instanceof HTMLElement) || isOwnOverlay(el))
          return;
        const box = avatarBoxOf(el);
        if (!box) return;
        try {
          // The rail's space icons are nobody's avatar; its DMs are.
          if (el.closest('[data-zam-region="space-sidebar"]') && !el.closest("[data-nav-pinned]")) return;
        } catch {
        }
        if (isTimelineAvatar(el) && !isRowAuthorAvatar(el, box)) return;
        if (isFooterAvatar(el, box)) {
          const panel = footerPanelOf(box);
          if (!panel) return;
          footerAvatars.set(el, panel);
          paintFooter(el);
          return () => {
            footerAvatars.delete(el);
            clearFooter(el);
          };
        }
        let userId = rowUserId(el);
        if (!userId) {
          const resolve = lateAvatarResolver(el, box);
          if (!resolve) return;
          userId = resolve();
          if (!userId) unresolvedAvatars.set(el, resolve);
        }
        if (userId) trackAvatar(el, userId);
        return () => {
          unresolvedAvatars.delete(el);
          avatars.delete(el);
          try {
            const anchor = el.parentElement?.parentElement;
            anchor?.querySelector(":scope > [data-pd-avatar]")?.remove();
            if (anchor) clearStyles(anchor);
            // The anchor can be a nameplate row itself: that just stripped
            // its nameplate and paused its video, so paint it back.
            if (anchor && (memberRows.has(anchor) || dmRows.has(anchor) || [...footerAvatars.values()].includes(anchor))) schedule();
          } catch {
          }
        };
      }
    }),
    zam.dom.observe(MEMBER_ROW_SELECTOR, {
      added(el) {
        const userId = el.getAttribute("data-user-id");
        if (!userId) return;
        memberRows.set(el, userId);
        paintMemberRow(el, userId);
        if (!store.getCached(userId)) {
          void store.fetchUser(userId).then((found) => {
            if (found) schedule();
          });
        }
        return () => {
          memberRows.delete(el);
          clearStyles(el);
          try {
            el.querySelector(
              ":scope > [data-pd-nameplate-video]"
            )?.remove();
          } catch {
          }
        };
      }
    }),
    zam.dom.observe(DM_ROW_SELECTOR, {
      added(el) {
        const roomId = el.getAttribute("data-room-id");
        if (!roomId || !isDmRow(el)) return;
        dmRows.set(el, roomId);
        paintDmRow(el, roomId);
        return () => {
          dmRows.delete(el);
          clearStyles(el);
          try {
            el.querySelector(
              ":scope > [data-pd-nameplate-video]"
            )?.remove();
          } catch {
          }
        };
      }
    })
  );
  const stopStore = store.onChange(schedule);
  // Toggling "Always animate" re-syncs the videos and repaints the avatars;
  // a tab going hidden or coming back re-syncs them too (hidden never plays).
  const syncVideos = () => {
    for (const np of [...nameplates.values()]) {
      try {
        np.sync();
      } catch {
      }
    }
  };
  try {
    const settingsSub = zam.settings?.onChange?.(() => {
      syncVideos();
      schedule();
    });
    if (settingsSub) disposables.push(settingsSub);
  } catch {
  }
  try {
    const onVisible = () => {
      syncVideos();
    };
    document.addEventListener("visibilitychange", onVisible);
    disposables.push({
      dispose() {
        document.removeEventListener("visibilitychange", onVisible);
      }
    });
  } catch {
  }
  disposables.push({
    dispose() {
      try {
        stopStore();
      } catch {
      }
    }
  });
  disposables.push(
    // A sync used to repaint every tracked row and avatar, several times a
    // second on a busy account. The store notifies (and so schedules a
    // repaint) when something the overlays draw actually changed.
    zam.events.on("sync", () => {
      store.syncAccount();
      store.loadOwn();
      if (unresolvedAvatars.size) retryUnresolvedAvatars();
    }),
    zam.events.on("room-enter", schedule)
  );
  // On mobile Zam's "sync" event can fire before the account data carrying
  // our own set has landed (or not again for a long while), which left our
  // own flair blank until something else repainted. Also reload it on the
  // SDK's account data event, when the app returns to the foreground, and
  // on a short poll until it shows up.
  const reloadOwn = () => {
    if (disposed) return;
    try {
      store.syncAccount();
      store.loadOwn();
    } catch {
    }
  };
  try {
    const client = unsafeClientOf(zam);
    if (client && typeof client.on === "function") {
      const onAccountData = (event) => {
        try {
          if (event?.getType?.() !== ACCOUNT_DATA_KEY) return;
        } catch {
          return;
        }
        reloadOwn();
      };
      client.on("accountData", onAccountData);
      disposables.push({
        dispose() {
          try {
            client.removeListener?.("accountData", onAccountData);
          } catch {
          }
        }
      });
    }
  } catch {
  }
  try {
    const onVisible = () => {
      if (!document.hidden) reloadOwn();
    };
    document.addEventListener("visibilitychange", onVisible);
    disposables.push({
      dispose() {
        document.removeEventListener("visibilitychange", onVisible);
      }
    });
  } catch {
  }
  {
    const started = Date.now();
    const poll = window.setInterval(() => {
      reloadOwn();
      const loaded = Object.keys(store.getOwn()).length > 0;
      if (loaded || Date.now() - started > OWN_POLL_MS) window.clearInterval(poll);
    }, 3e3);
    disposables.push({
      dispose() {
        window.clearInterval(poll);
      }
    });
  }
  try {
    const onResize = () => schedule();
    window.addEventListener("resize", onResize);
    disposables.push({
      dispose() {
        window.removeEventListener("resize", onResize);
      }
    });
  } catch {
  }
  schedule();
  return () => {
    disposed = true;
    if (frame !== null) {
      window.cancelAnimationFrame(frame);
      frame = null;
    }
    if (placeFrame !== null) {
      window.cancelAnimationFrame(placeFrame);
      placeFrame = null;
    }
    placements.clear();
    try {
      resizeObserver?.disconnect();
    } catch {
    }
    resizeObserver = null;
    pruneAvatarHover(true);
    for (const disposable of disposables) {
      try {
        disposable.dispose();
      } catch {
      }
    }
    disposables.length = 0;
    document.querySelectorAll("[data-pd-avatar],[data-pd-nameplate-video]").forEach((node) => {
      try {
        node.remove();
      } catch {
      }
    });
    for (const el of inlineStyles.keys()) clearStyles(el);
    for (const np of [...nameplates.values()]) {
      try {
        np.dispose();
      } catch {
      }
    }
    nameplates.clear();
    nameplateByWrapper.clear();
    try {
      nameplateView?.disconnect();
    } catch {
    }
    nameplateView = null;
    for (const entry of drawerWatch.values()) {
      try {
        entry.observer?.disconnect();
      } catch {
      }
    }
    drawerWatch.clear();
    liftedChildren.clear();
    for (const disarm of armedDims.values()) {
      try {
        disarm();
      } catch {
      }
    }
    armedDims.clear();
    avatars.clear();
    memberRows.clear();
    dmRows.clear();
    footerAvatars.clear();
  };
}

// src/profile-decorations/profileSection.ts
function h2(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== void 0) el.textContent = text;
  return el;
}
function findCardRoot(section) {
  let node = section.parentElement;
  for (let depth = 0; depth < 8 && node; depth += 1) {
    try {
      const position = window.getComputedStyle(node).position;
      if (position === "fixed" || position === "absolute") return node;
    } catch {
      return null;
    }
    if (node === document.body) return null;
    node = node.parentElement;
  }
  return null;
}
function needsPositioning(root) {
  try {
    return window.getComputedStyle(root).position === "static";
  } catch {
    return false;
  }
}
function installProfileSection(zam, store) {
  const section = zam.members.addProfileSection({
    id: "profile-decorations",
    render(el, ctx) {
      const cleanups = [];
      const onDispose = [];
      let alive = true;
      let open = false;
      const wrap = h2("div", "zam-pd-dropdown");
      const header = document.createElement("button");
      header.type = "button";
      header.className = "zam-pd-dropbtn";
      header.setAttribute("aria-expanded", "false");
      const chevron = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "svg"
      );
      chevron.setAttribute("viewBox", "0 0 20 20");
      chevron.setAttribute("fill", "currentColor");
      chevron.setAttribute("aria-hidden", "true");
      chevron.setAttribute("class", "zam-pd-chev");
      const chevronPath = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path"
      );
      chevronPath.setAttribute(
        "d",
        "M7.21 14.77a.75.75 0 0 1 .02-1.06L11.17 10 7.23 6.29a.75.75 0 1 1 1.04-1.08l4.5 4.25a.75.75 0 0 1 0 1.08l-4.5 4.25a.75.75 0 0 1-1.06-.02Z"
      );
      chevron.appendChild(chevronPath);
      const label = h2("span", "zam-pd-droplabel", t("sectionTitle"));
      const count = h2("span", "zam-pd-dropcount", "");
      header.append(chevron, label, count);
      const body = h2("div", "zam-pd-dropbody");
      body.hidden = true;
      const note = h2("p", "zam-pd-note", "");
      const thumbs = h2("div", "zam-pd-thumbs");
      body.append(note, thumbs);
      wrap.append(header, body);
      el.appendChild(wrap);
      onDispose.push(() => {
        try {
          wrap.remove();
        } catch {
        }
      });
      header.addEventListener("click", () => {
        open = !open;
        body.hidden = !open;
        header.setAttribute("aria-expanded", String(open));
      });
      const paint = () => {
        if (!alive) return;
        try {
          store.syncAccount();
        } catch {
        }
        let decorations = store.getCached(ctx.userId);
        paintPreview2(
          thumbs,
          note,
          count,
          ctx.userId,
          decorations,
          store
        );
        dressCard(zam, store, wrap, ctx.userId, decorations, cleanups);
        if (!decorations) {
          void store.fetchUser(ctx.userId).then((found) => {
            if (found && alive) {
              const next = store.getCached(ctx.userId);
              paintPreview2(
                thumbs,
                note,
                count,
                ctx.userId,
                next,
                store
              );
              dressCard(
                zam,
                store,
                wrap,
                ctx.userId,
                next,
                cleanups
              );
            }
          });
        }
      };
      const stopListening = store.onChange(paint);
      onDispose.push(() => {
        try {
          stopListening();
        } catch {
        }
      });
      let resizeFrame = null;
      const onResize = () => {
        if (!alive || resizeFrame !== null) return;
        resizeFrame = window.requestAnimationFrame(() => {
          resizeFrame = null;
          if (alive) paint();
        });
      };
      window.addEventListener("resize", onResize);
      onDispose.push(() => {
        window.removeEventListener("resize", onResize);
        if (resizeFrame !== null) {
          window.cancelAnimationFrame(resizeFrame);
          resizeFrame = null;
        }
      });
      const healthTimer = window.setInterval(() => {
        if (!alive) return;
        let decorations = null;
        let root = null;
        try {
          decorations = store.getCached(ctx.userId);
          root = findCardRoot(wrap);
        } catch {
          return;
        }
        if (!root) return;
        let rootWidth = 0;
        try {
          // The padding box, the same box the frames are positioned in.
          rootWidth = root.clientWidth;
        } catch {
          rootWidth = 0;
        }
        const sheet = isSheetLayout();
        const checks = [];
        if (decorations?.avatarDecoration) {
          checks.push({
            selector: "[data-pd-avatar]",
            geometry: false
          });
        }
        if (decorations?.profileEffect && !isVideoValue(decorations.profileEffect)) {
          checks.push({
            selector: "[data-pd-effect]",
            geometry: false
          });
        }
        if (decorations?.frameTop) {
          checks.push({
            selector: '[data-pd-frame="top"]',
            geometry: true,
            // In the sheet the top frame is the sheet's sibling, not its child.
            outside: sheet
          });
        }
        if (!sheet && decorations?.frameBottom) {
          checks.push({
            selector: '[data-pd-frame="bottom"]',
            geometry: true
          });
        }
        let missing = false;
        const reloadable = [];
        for (const check of checks) {
          let node = null;
          try {
            node = check.outside ? root.parentElement?.querySelector(`:scope > ${check.selector}`) ?? null : root.querySelector(check.selector);
          } catch {
            continue;
          }
          if (!(node instanceof HTMLImageElement)) {
            missing = true;
            continue;
          }
          reloadable.push(node);
          if (!check.geometry || rootWidth <= 0) continue;
          const edge = node.getAttribute("data-pd-frame") === "top" ? node.style.top : node.style.bottom;
          if (!edge) missing = true;
        }
        for (const img of reloadable) {
          let broken = false;
          try {
            broken = img.complete && img.naturalWidth === 0;
          } catch {
            broken = false;
          }
          if (!broken) continue;
          let attempts = 0;
          let base;
          try {
            attempts = Number.parseInt(
              img.dataset.pdRetries ?? "0",
              10
            );
            if (!Number.isFinite(attempts)) attempts = 0;
            base = img.dataset.pdSrc ?? void 0;
          } catch {
            attempts = 0;
            base = void 0;
          }
          // A host blob: URL cannot be retried by query string. It was
          // revoked (evicted host-side), so repaint: imageUrl() asks again.
          if (base && base.startsWith("blob:")) {
            missing = true;
            continue;
          }
          if (!base || attempts >= 2) continue;
          try {
            img.dataset.pdRetries = String(attempts + 1);
            img.src = `${base}${base.includes("?") ? "&" : "?"}pdretry=${attempts + 1}`;
          } catch {
          }
        }
        if (missing) {
          // Force a rebuild: the kept nodes are what is broken.
          cleanups.dressing = null;
          paint();
        }
      }, 2e3);
      onDispose.push(() => {
        window.clearInterval(healthTimer);
      });
      paint();
      // Opening a profile card always shows current flair; onChange repaints.
      void store.fetchUser(ctx.userId, { force: true });
      return () => {
        alive = false;
        for (const stop of onDispose.splice(0)) {
          try {
            stop();
          } catch {
          }
        }
        for (const cleanup of cleanups.splice(0)) {
          try {
            cleanup();
          } catch {
          }
        }
      };
    }
  });
  return () => {
    try {
      section.dispose();
    } catch {
    }
  };
}
function paintPreview2(thumbs, note, count, userId, decorations, store) {
  thumbs.textContent = "";
  const slots = Object.entries(decorations ?? {}).filter((entry) => entry[1]);
  count.textContent = slots.length > 0 ? `(${slots.length})` : "";
  if (slots.length === 0) {
    note.textContent = ctxNote(userId, false);
    const empty = document.createElement("span");
    empty.className = "zam-pd-hint";
    empty.textContent = t("noneYet");
    thumbs.appendChild(empty);
    return;
  }
  // Someone else's card: each decoration can be copied into your own set
  // (the same mxc:// media, so nothing is re-uploaded).
  const self = selfUserId(store.zam);
  const canTake = !!self && userId !== self;
  note.textContent = canTake ? t("equippedUse") : ctxNote(userId, true);
  for (const [slot, value] of slots) {
    const cell = document.createElement("div");
    cell.className = "zam-pd-preview";
    cell.title = slotLabel(slot) ?? slot;
    const width = slot === "avatarDecoration" || slot === "profileEffect" ? 0 : 96;
    const url = store.previewUrl(value, width);
    if (!url) continue;
    if (isVideoValue(value)) {
      cell.appendChild(authedVideo(store, value.mxc, url));
    } else {
      const img = document.createElement("img");
      img.src = url;
      img.alt = "";
      img.draggable = false;
      cell.appendChild(img);
    }
    thumbs.appendChild(decorationItem(cell, slot, value, store, canTake));
  }
}
var MIME_EXTENSIONS = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/jxl": "jxl",
  "image/svg+xml": "svg",
  "video/webm": "webm"
};
/** A file name for a downloaded decoration: its name, with an extension. */
function decorationFileName(value, slot) {
  let name = (value.name || slot).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").trim() || slot;
  const ext = MIME_EXTENSIONS[value.mime];
  if (ext && !name.toLowerCase().endsWith(`.${ext}`) && !(ext === "jpg" && /\.jpeg$/i.test(name))) name += `.${ext}`;
  return name;
}
/** The download button: fetches the original file and saves it. */
function downloadButton(slot, value, store) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "zam-pd-dlbtn";
  const idle = () => {
    button.disabled = false;
    button.textContent = "\u2193";
  };
  idle();
  button.title = t(`download.${slot}`);
  button.setAttribute("aria-label", button.title);
  button.addEventListener("click", () => {
    if (button.disabled) return;
    button.disabled = true;
    button.textContent = "\u2026";
    store.fetchOriginal(value.mxc).then(
      (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = decorationFileName(value, slot);
        link.style.display = "none";
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 6e4);
        if (button.isConnected) idle();
      },
      (error) => {
        console.warn("[profile-decorations] could not download decoration", error);
        if (!button.isConnected) return;
        button.textContent = "!";
        window.setTimeout(() => {
          if (button.isConnected) idle();
        }, 2500);
      }
    );
  });
  return button;
}
/**
 * A decoration thumb on a profile card with its buttons: Download always,
 * and on someone else's card Use, which copies it into your own slot.
 * Replacing something you already have asks first (a second click); copying
 * what you already wear just says so.
 */
function decorationItem(cell, slot, value, store, canTake) {
  const item = document.createElement("div");
  item.className = "zam-pd-take";
  item.append(cell, downloadButton(slot, value, store));
  if (!canTake) return item;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "zam-pd-takebtn";
  const mine = () => store.getOwn()[slot];
  const idle = () => {
    const current = mine();
    button.disabled = current?.mxc === value.mxc;
    button.textContent = button.disabled ? t("equippedBtn") : t("use");
    button.title = button.disabled ? t(`alreadyYours.${slot}`) : current ? t(`replaceYours.${slot}`) : t(`useAs.${slot}`);
    delete button.dataset.confirm;
  };
  idle();
  let resetTimer = null;
  button.addEventListener("click", () => {
    if (button.disabled) return;
    const current = mine();
    if (current && button.dataset.confirm !== "yes") {
      button.dataset.confirm = "yes";
      button.textContent = t("replace");
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        if (button.isConnected && button.dataset.confirm === "yes") idle();
      }, 4e3);
      return;
    }
    window.clearTimeout(resetTimer);
    button.disabled = true;
    button.textContent = t("saving");
    store.saveSlot(slot, value).then(
      () => {
        if (button.isConnected) idle();
      },
      (error) => {
        console.warn("[profile-decorations] could not copy decoration", error);
        if (!button.isConnected) return;
        button.disabled = false;
        button.textContent = t("failed");
        resetTimer = window.setTimeout(() => {
          if (button.isConnected) idle();
        }, 2500);
      }
    );
  });
  item.appendChild(button);
  return item;
}
function ctxNote(userId, has) {
  void userId;
  return has ? t("equipped") : t("nothingEquipped");
}
function clearDressing(cleanups) {
  cleanups.dressing = null;
  for (const cleanup of cleanups.splice(0)) {
    try {
      cleanup();
    } catch {
    }
  }
}
function findCardAvatar(root) {
  let found = null;
  try {
    for (const img of root.querySelectorAll(`img, ${AVATAR_GLYPH}`)) {
      if (!(img instanceof HTMLElement)) continue;
      if (img.closest("[data-pd-avatar],[data-pd-effect],[data-pd-frame]")) {
        continue;
      }
      if (avatarBoxOf(img)) {
        found = img;
        break;
      }
    }
  } catch {
    return null;
  }
  return found;
}
function isSheetLayout() {
  try {
    return window.matchMedia("(hover: none)").matches || window.matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}
function prefersReducedMotion() {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}
/**
 * Whether list decorations play all the time ("Always animate"). The only
 * reader of that setting. It is an explicit opt-in, so it wins over the
 * system's reduce-motion preference (which otherwise keeps everything still,
 * hover included).
 */
function alwaysAnimateOn(zam) {
  try {
    return zam.settings?.get?.(ALWAYS_ANIMATE_KEY, false) === true;
  } catch {
    return false;
  }
}
var FRAME_DESIGN_INNER_WIDTH = 1200;
var FRAME_OVERFLOW_TOP = 280;
// Design units below the card's bottom edge (202 drew the bottom frame about 15 px low on Zam's 288 px card).
var FRAME_OVERFLOW_BOTTOM = 139;
var FRAME_OVERFLOW_X = 56;
/** The card's top and bottom border widths: the padding box sits inside them. */
function frameBorderWidths(root) {
  try {
    const style = window.getComputedStyle(root);
    return {
      top: Number.parseFloat(style.borderTopWidth) || 0,
      bottom: Number.parseFloat(style.borderBottomWidth) || 0
    };
  } catch {
    return { top: 0, bottom: 0 };
  }
}
/**
 * What a dressing would draw right now: the card root and each overlay's URL.
 * Two equal signatures draw the same nodes, so a repaint can keep them.
 */
function dressingSignature(store, root, decorations, sheet) {
  const urlOf = (value) => value && !isVideoValue(value) ? store.imageUrl(value.mxc, value.mime) : null;
  return JSON.stringify([
    sheet,
    urlOf(decorations.avatarDecoration),
    decorations.avatarDecoration ? decorationScale(decorations.avatarDecoration) : null,
    urlOf(decorations.profileEffect),
    urlOf(decorations.frameTop),
    sheet ? null : urlOf(decorations.frameBottom)
  ]);
}
/**
 * `cardRoot`, when given, is the card itself (the inline Settings preview,
 * which is neither positioned nor ever the mobile sheet); otherwise the card
 * is found from `section`, an element inside it.
 */
function dressCard(zam, store, section, userId, decorations, cleanups, cardRoot = null) {
  const sheet = cardRoot ? false : isSheetLayout();
  // The mobile bottom sheet is pinned to the screen's bottom edge, so it has no
  // room for a bottom frame; the top frame is drawn above it (see below).
  const frameTop = decorations?.frameTop;
  const frameBottom = !sheet ? decorations?.frameBottom : void 0;
  const hasDressing = decorations && (decorations.avatarDecoration ?? decorations.profileEffect ?? frameTop ?? frameBottom);
  const root = hasDressing ? cardRoot ?? findCardRoot(section) : null;
  // The store notifies on every fetched user and every resolved image, so a
  // card repaints often while a room loads. Rebuilding the overlays each time
  // restarted (and on phones re-decoded) a large animated effect, which could
  // keep it blank; keep the drawn nodes when they would come out the same.
  const signature = root ? dressingSignature(store, root, decorations, sheet) : null;
  const kept = cleanups.dressing;
  if (signature && kept && kept.signature === signature && kept.root === root && kept.nodes.every((node) => node.isConnected)) {
    return;
  }
  clearDressing(cleanups);
  cleanups.dressing = null;
  if (!decorations || !hasDressing || !root) return;
  const disposables = [];
  const nodes = [];
  let complete = true;
  const remove = (node) => {
    try {
      node.remove();
    } catch {
    }
  };
  if (needsPositioning(root)) {
    try {
      disposables.push(zam.dom.style(root, { position: "relative" }));
    } catch {
    }
  }
  const overflow = (() => {
    try {
      return window.getComputedStyle(root).overflow;
    } catch {
      return "";
    }
  })();
  // The sheet scrolls, so it keeps its overflow: its top frame lives outside it.
  if (frameBottom || frameTop && !sheet) {
    if (overflow !== "visible") {
      try {
        disposables.push(zam.dom.style(root, { overflow: "visible" }));
      } catch {
      }
    }
  }
  if (decorations.avatarDecoration) {
    const img = findCardAvatar(root);
    const box = img && avatarBoxOf(img);
    const anchor = box?.parentElement ?? null;
    const url = store.imageUrl(decorations.avatarDecoration.mxc, decorations.avatarDecoration.mime);
    if (img && box && anchor && url) {
      try {
        if (window.getComputedStyle(anchor).position === "static") {
          disposables.push(
            zam.dom.style(anchor, { position: "relative" })
          );
        }
      } catch {
      }
      const overlay = document.createElement("img");
      overlay.setAttribute("data-pd-avatar", "yes");
      overlay.className = "zam-pd-avatar";
      overlay.src = url;
      try {
        overlay.dataset.pdSrc = url;
      } catch {
      }
      overlay.alt = "";
      overlay.draggable = false;
      box.after(overlay);
      try {
        placeAvatarOverlay(overlay, box, anchor, decorationScale(decorations.avatarDecoration));
      } catch {
      }
      nodes.push(overlay);
      cleanups.push(() => remove(overlay));
    } else {
      // Not drawn yet (no URL or no avatar): the next repaint must retry.
      complete = false;
    }
  }
  if (decorations.profileEffect && !isVideoValue(decorations.profileEffect)) {
    const url = store.imageUrl(decorations.profileEffect.mxc, decorations.profileEffect.mime);
    if (url) {
      const effect = document.createElement("img");
      effect.setAttribute("data-pd-effect", "yes");
      effect.className = "zam-pd-effect";
      effect.src = url;
      try {
        effect.dataset.pdSrc = url;
      } catch {
      }
      effect.alt = "";
      effect.draggable = false;
      root.appendChild(effect);
      nodes.push(effect);
      cleanups.push(() => remove(effect));
    }
  }
  // Frames are absolutely positioned against the card's padding box (inside
  // its border), so the design scale and the width use that box too. The
  // overhang is measured from the card's outer edge, so the border's width is
  // added to the offset on the side that has one.
  const frames = [];
  const layoutFrames = () => {
    const width = root.clientWidth;
    if (width <= 0) return;
    const scale = width / FRAME_DESIGN_INNER_WIDTH;
    const borders = frameBorderWidths(root);
    for (const { img, kind } of frames) {
      try {
        img.style.width = `${width + 2 * FRAME_OVERFLOW_X * scale}px`;
        if (kind === "top") {
          img.style.top = `${-FRAME_OVERFLOW_TOP * scale - borders.top}px`;
          img.style.bottom = "auto";
        } else {
          img.style.bottom = `${-FRAME_OVERFLOW_BOTTOM * scale - borders.bottom}px`;
          img.style.top = "auto";
        }
      } catch {
      }
    }
  };
  const frame = (kind, value) => {
    if (isVideoValue(value)) return;
    const url = store.imageUrl(value.mxc, value.mime);
    if (!url) return;
    const img = document.createElement("img");
    img.setAttribute("data-pd-frame", kind);
    img.className = `zam-pd-frame zam-pd-frame--${kind}`;
    img.alt = "";
    img.draggable = false;
    img.src = url;
    try {
      img.dataset.pdSrc = url;
    } catch {
    }
    frames.push({ img, kind });
    nodes.push(img);
    root.appendChild(img);
    cleanups.push(() => remove(img));
    layoutFrames();
  };
  if (frameTop && sheet) sheetFrame(store, root, frameTop, nodes, cleanups);
  else if (frameTop) frame("top", frameTop);
  if (frameBottom) frame("bottom", frameBottom);
  if (frames.length && typeof ResizeObserver !== "undefined") {
    // Re-lay out when the card resizes (or first gets a width).
    const observer = new ResizeObserver(() => layoutFrames());
    observer.observe(root);
    cleanups.push(() => observer.disconnect());
  }
  cleanups.push(() => {
    for (const disposable of disposables.splice(0)) {
      try {
        disposable.dispose();
      } catch {
      }
    }
  });
  cleanups.dressing = complete ? { signature, root, nodes } : null;
}

/**
 * The top frame on the mobile bottom sheet. The sheet is a fixed scroll
 * container (max-height 70vh, overflow-y auto), so a child hanging above its
 * edge would be clipped; the frame is instead a fixed sibling right after the
 * sheet, kept over its top edge on the same design grid as the card. The
 * sheet flies in, is dragged by swipes, and springs back, so its edge is
 * tracked each animation frame while it moves and the loop idles once it
 * has been still for a second.
 */
function sheetFrame(store, root, value, nodes, cleanups) {
  if (isVideoValue(value)) return;
  const url = store.imageUrl(value.mxc, value.mime);
  const parent = root.parentElement;
  if (!url || !parent) return;
  const img = document.createElement("img");
  img.setAttribute("data-pd-frame", "top");
  img.className = "zam-pd-frame zam-pd-frame--top zam-pd-frame--sheet";
  img.alt = "";
  img.draggable = false;
  img.src = url;
  try {
    img.dataset.pdSrc = url;
  } catch {
  }
  root.after(img);
  nodes.push(img);
  let last = "";
  const place = () => {
    const width = root.clientWidth;
    if (width <= 0) return false;
    const rect = root.getBoundingClientRect();
    const scale = width / FRAME_DESIGN_INNER_WIDTH;
    const top = rect.top - FRAME_OVERFLOW_TOP * scale;
    const left = rect.left + rect.width / 2;
    const key = `${width}|${top}|${left}`;
    if (key === last) return false;
    last = key;
    img.style.width = `${width + 2 * FRAME_OVERFLOW_X * scale}px`;
    img.style.top = `${top}px`;
    img.style.left = `${left}px`;
    img.style.bottom = "auto";
    return true;
  };
  let raf = null;
  let still = 0;
  const tick = () => {
    raf = null;
    if (!img.isConnected || !root.isConnected) return;
    try {
      still = place() ? 0 : still + 1;
    } catch {
      return;
    }
    if (still < 60) raf = window.requestAnimationFrame(tick);
  };
  const wake = () => {
    still = 0;
    if (raf === null) raf = window.requestAnimationFrame(tick);
  };
  try {
    place();
  } catch {
  }
  wake();
  const events = ["pointerdown", "pointermove", "pointerup", "touchstart", "touchmove", "touchend", "animationstart", "transitionrun", "resize"];
  const opts = { capture: true, passive: true };
  for (const type of events) window.addEventListener(type, wake, opts);
  let observer = null;
  if (typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(wake);
    observer.observe(root);
  }
  cleanups.push(() => {
    for (const type of events) window.removeEventListener(type, wake, opts);
    observer?.disconnect();
    if (raf !== null) window.cancelAnimationFrame(raf);
    raf = null;
    try {
      img.remove();
    } catch {
    }
  });
}

// src/profile-decorations/styles.ts
var PROFILE_DECORATIONS_CSS = `
.zam-pd-section {
    margin: 0;
    padding: 12px;
    border: 1px solid var(--zam-divider, #3f4147);
    border-radius: 8px;
    background: var(--zam-bg-secondary, #2b2d31);
    color: var(--zam-text-primary, #f2f3f5);
    font-size: 12px;
    line-height: 1.4;
}
.zam-pd-title {
    margin: 0 0 2px;
    font-size: 12px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--zam-text-muted, #949ba4);
}
.zam-pd-note {
    margin: 0 0 10px;
    color: var(--zam-text-muted, #949ba4);
    font-size: 11px;
}
/* Profile-card dropdown, mirroring the sessions field: a header button
   with a chevron and a count, with the previews hidden until expanded so
   the section can never overflow the card. */
.zam-pd-dropdown {
    margin: 0;
}
.zam-pd-dropbtn {
    display: flex;
    align-items: center;
    gap: 4px;
    width: 100%;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--zam-text-muted, #949ba4);
    font-size: 12px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    text-align: start;
    cursor: pointer;
}
.zam-pd-dropbtn:hover {
    color: var(--zam-text-primary, #f2f3f5);
}
.zam-pd-chev {
    flex: 0 0 auto;
    width: 12px;
    height: 12px;
    transition: transform 0.15s ease;
}
.zam-pd-dropbtn[aria-expanded="true"] .zam-pd-chev {
    transform: rotate(90deg);
}
.zam-pd-droplabel {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.zam-pd-dropcount {
    flex: 0 0 auto;
    font-weight: 600;
}
.zam-pd-dropbody {
    margin-top: 8px;
    min-width: 0;
}
.zam-pd-dropbody[hidden] {
    display: none;
}
.zam-pd-thumbs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
}
.zam-pd-take {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
    width: 64px;
}
.zam-pd-take > .zam-pd-preview {
    width: 64px;
    height: 48px;
}
.zam-pd-takebtn {
    font: inherit;
    font-size: 11px;
    line-height: 1;
    padding: 4px 0;
    border: 0;
    border-radius: 4px;
    cursor: pointer;
    color: #fff;
    background: var(--zam-accent, #5865f2);
}
/* Download: a small badge on the thumb's top-end corner. */
.zam-pd-dlbtn {
    position: absolute;
    top: 3px;
    inset-inline-end: 3px;
    width: 18px;
    height: 18px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    font: inherit;
    font-size: 11px;
    line-height: 18px;
    text-align: center;
    cursor: pointer;
    color: #fff;
    background: rgba(0, 0, 0, 0.6);
}
.zam-pd-dlbtn:hover:not(:disabled) {
    background: var(--zam-accent, #5865f2);
}
.zam-pd-dlbtn:disabled {
    cursor: default;
}
.zam-pd-takebtn:hover:not(:disabled) {
    filter: brightness(1.1);
}
.zam-pd-takebtn[data-confirm="yes"] {
    background: var(--zam-danger, #da373c);
}
.zam-pd-takebtn:disabled {
    cursor: default;
    color: var(--zam-text-muted, #949ba4);
    background: var(--zam-bg-tertiary, #1e1f22);
}
.zam-pd-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 0;
    border-top: 1px solid var(--zam-divider, #3f4147);
}
.zam-pd-row:first-of-type {
    border-top: 0;
}
.zam-pd-preview {
    position: relative;
    flex: 0 0 auto;
    width: 48px;
    height: 48px;
    overflow: hidden;
    border-radius: 8px;
    background: var(--zam-bg-tertiary, #1e1f22);
}
.zam-pd-preview img,
.zam-pd-preview video {
    width: 100%;
    height: 100%;
    object-fit: contain;
}
.zam-pd-preview--empty {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--zam-text-muted, #949ba4);
    font-size: 16px;
}
.zam-pd-meta {
    flex: 1 1 auto;
    min-width: 0;
}
.zam-pd-name {
    color: var(--zam-text-primary, #f2f3f5);
    font-size: 13px;
    font-weight: 600;
}
.zam-pd-hint {
    margin: 2px 0 0;
    color: var(--zam-text-muted, #949ba4);
    font-size: 11px;
}
.zam-pd-file {
    display: block;
    margin-top: 4px;
    max-width: 100%;
    color: var(--zam-text-muted, #949ba4);
    font-size: 11px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.zam-pd-status {
    margin: 4px 0 0;
    font-size: 11px;
}
.zam-pd-status--busy {
    color: var(--zam-text-muted, #949ba4);
}
.zam-pd-status--error {
    color: rgb(var(--zam-danger-rgb, 240, 71, 71));
}
.zam-pd-status--ok {
    color: #23a55a;
}
.zam-pd-actions {
    display: flex;
    flex: 0 0 auto;
    gap: 6px;
}
.zam-pd-btn {
    padding: 6px 10px;
    border: 0;
    border-radius: 6px;
    background: var(--zam-bg-tertiary, #1e1f22);
    color: var(--zam-text-primary, #f2f3f5);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
}
.zam-pd-btn:hover:not(:disabled) {
    background: var(--zam-bg-hover, #35373c);
}
.zam-pd-btn:disabled {
    opacity: 0.5;
    cursor: default;
}
.zam-pd-btn--primary {
    background: var(--zam-accent, #5865f2);
    color: #fff;
}
.zam-pd-btn--primary:hover:not(:disabled) {
    background: var(--zam-accent-hover, #4752c4);
}
.zam-pd-stock {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 6px;
}
.zam-pd-stock-label {
    width: 100%;
    color: var(--zam-text-muted, #949ba4);
    font-size: 11px;
}
.zam-pd-stock-btn {
    width: 40px;
    height: 40px;
    padding: 2px;
    border: 1px solid var(--zam-divider, #3f4147);
    border-radius: 8px;
    background: var(--zam-bg-tertiary, #1e1f22);
    cursor: pointer;
}
.zam-pd-stock-btn:hover:not(:disabled) {
    border-color: var(--zam-accent, #5865f2);
}
.zam-pd-stock-btn:disabled {
    opacity: 0.5;
    cursor: default;
}
.zam-pd-stock-picker[hidden] {
    display: none;
}
.zam-pd-stock-text {
    display: block;
    overflow: hidden;
    color: var(--zam-text-muted, #949ba4);
    font-size: 9px;
    line-height: 1.1;
    word-break: break-word;
}
.zam-pd-stock-error {
    margin: 6px 0 0;
    color: var(--zam-text-muted, #949ba4);
    font-size: 11px;
}
.zam-pd-stores-refresh {
    margin-top: 12px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--zam-text-link, #00a8fc);
    font-size: 12px;
    cursor: pointer;
}
.zam-pd-stores-refresh:hover {
    text-decoration: underline;
}
.zam-pd-stock-btn img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
}
/* Own nodes layered over Zam's avatars and rows. Geometry for the avatar
   decoration is measured inline (see placeAvatarOverlay): it sits on the
   avatar box's parent, outside the box's overflow-hidden squircle, so the
   art overhangs the avatar instead of being cropped to it. max-width/height
   are unset because Tailwind's preflight clamps images to 100% of their
   container, which would shrink the overhang back to the avatar footprint
   while the measured left/top still assume the full size (a left shift). */
/* 0x0 until placeAvatarOverlay sizes it (inline) on the next frame: a new
   overlay would otherwise paint once at the image's natural size, which is
   what flashed a giant decoration over the window when a message started a
   new group. */
.zam-pd-avatar {
    position: absolute;
    width: 0;
    height: 0;
    max-width: none;
    max-height: none;
    object-fit: contain;
    pointer-events: none;
}
/* The overhang still counted as scrollable overflow: on the timeline's last
   message group, when shorter than the decoration, it grew the scroll height
   and the bottom-anchored timeline pushed that message up off the composer.
   Layout containment turns the anchor's overflow into ink overflow: still
   painted, no longer scrollable. The narrow space rail has the same problem
   sideways with large decorations. */
[data-zam-region="timeline"] :has(> [data-pd-avatar]),
[data-zam-region="space-sidebar"] :has(> [data-pd-avatar]) {
    contain: layout;
}
.zam-pd-frame {
    position: absolute;
    left: 50%;
    width: 100%;
    max-width: none;
    pointer-events: none;
}
/* Frames hug the card edge by default; dressCard replaces that with
   design-grid compositing (see the FRAME_OVERFLOW_* constants) whenever
   the card width is known. */
.zam-pd-frame--top {
    bottom: 100%;
    transform: translateX(-50%);
}
.zam-pd-frame--bottom {
    top: 100%;
    transform: translateX(-50%);
}
/* Above the mobile bottom sheet (z-index 50), as its fixed sibling. */
.zam-pd-frame--sheet {
    position: fixed;
    z-index: 50;
}
.zam-pd-effect {
    position: absolute;
    z-index: 1;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
}
/* Account panel buttons over a nameplate: a frosted backdrop in the theme's
   background colour while hovered (dark in dark themes, white in light),
   for mouse pointers only so a tap on a touch screen doesn't leave it on. */
@media (hover: hover) and (pointer: fine) {
    [data-pd-dim]:hover {
        background-color: rgba(0, 0, 0, 0.55) !important;
        background-color: color-mix(in srgb, var(--zam-bg) 55%, transparent) !important;
        backdrop-filter: blur(4px);
        -webkit-backdrop-filter: blur(4px);
    }
}
/* Contrast over nameplates: behind each run of text (markNameplateText), the
   same frosted backdrop as the account panel's button hover ([data-pd-dim]):
   the theme's background colour, blurred, so it is dark in dark themes and
   white in light ones and the theme's own text colours read on it. The rest of the plate shows untouched. Text hugs its content (fit-content, whatever its tag or flex sizing);
   sideways padding is cancelled by a negative margin, so nothing moves, and
   stacked lines' boxes meet without overlapping. */
[data-pd-np-text] {
    background-color: rgba(0, 0, 0, 0.55);
    background-color: color-mix(in srgb, var(--zam-bg) 55%, transparent);
    backdrop-filter: blur(4px);
    -webkit-backdrop-filter: blur(4px);
    padding-inline: 4px;
    margin-inline: -4px;
    border-radius: 4px;
    -webkit-box-decoration-break: clone;
    box-decoration-break: clone;
}
[data-pd-np-text="top"] {
    border-end-start-radius: 0;
    border-end-end-radius: 0;
}
[data-pd-np-text="next"] {
    border-start-start-radius: 0;
}
[data-pd-np-text] {
    width: fit-content !important;
    max-width: calc(100% + 8px) !important;
    flex-grow: 0 !important;
}
/* Phones and touch screens: no backdrop blur (it is redone on every frame
   while the drawer slides). A more opaque box in the theme's background
   colour keeps the text readable instead. The plain rgba is the fallback for
   engines without color-mix. */
@media (hover: none), (pointer: coarse) {
    [data-pd-np-text] {
        background-color: rgba(0, 0, 0, 0.8);
        background-color: color-mix(in srgb, var(--zam-bg) 88%, transparent);
        backdrop-filter: none;
        -webkit-backdrop-filter: none;
    }
}
.zam-pd-nameplate-video {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
}
.zam-pd-nameplate-video > img,
.zam-pd-nameplate-video > video {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
}
/* The video is transparent until its first frame plays (data-pd-live), so
   the still shows through and there is no blank flash. */
.zam-pd-nameplate-video > video {
    opacity: 0;
}
.zam-pd-nameplate-video > video[data-pd-live] {
    opacity: 1;
}
/* The account panel: on phones Zam extends it behind the system's navigation
   bar with bottom padding. The nameplate inherits that padding and paints
   only its content box, so it covers the visible bar and not the extra strip. */
[data-pd-np="bar"] {
    isolation: isolate;
}
[data-pd-np="bar"]::before {
    content: "";
    position: absolute;
    z-index: -1;
    inset: 0;
    box-sizing: border-box;
    padding-bottom: inherit;
    background: var(--pd-np-image, none) center / cover no-repeat content-box;
    pointer-events: none;
}
[data-pd-np="bar"] > .zam-pd-nameplate-video {
    box-sizing: border-box;
    padding-bottom: inherit;
}
[data-pd-np="bar"] > .zam-pd-nameplate-video > * {
    box-sizing: border-box;
    padding-bottom: inherit;
}
/* The selected DM row paints an opaque gradient on its inner button, which
   hid the nameplate on the wrapper behind it. See-through instead, keeping
   the accent bar. Zam marks the row with .selected-room; older versions
   used an inline border style. */
[data-zam-region="room-list"] [data-room-id][style*="background-image"] button.selected-room,
[data-zam-region="room-list"] [data-room-id]:has(> [data-pd-nameplate-video]) button.selected-room,
[data-zam-region="room-list"] [data-room-id][style*="background-image"] button[style*="border-inline-start"],
[data-zam-region="room-list"] [data-room-id]:has(> [data-pd-nameplate-video]) button[style*="border-inline-start"] {
    background: linear-gradient(to var(--end-side), rgba(0, 0, 0, 0.15) 85%, transparent) !important;
    background: linear-gradient(to var(--end-side), color-mix(in srgb, var(--zam-bg-selected) 20%, transparent) 85%, transparent) !important;
}
`;

// src/profile-decorations/main.ts
var stopAll = null;
var ALWAYS_ANIMATE_KEY = "alwaysAnimate";
// Mirrors manifest.json's `settings`, so get() has its default before any edit.
var SETTINGS = [
  {
    key: ALWAYS_ANIMATE_KEY,
    type: "toggle",
    label: "Always animate",
    default: false,
    description: "Play animated avatar decorations and video nameplates all the time, instead of only while you hover their row or message. Overrides your system's reduce-motion setting, which otherwise keeps them still even on hover."
  }
];
function onload(zam) {
  try {
    zam.settings?.define?.(SETTINGS);
  } catch {
  }
  const store = new DecorationStore(zam);
  try {
    store.loadOwn();
  } catch (error) {
    console.warn("[profile-decorations] could not load decorations", error);
  }
  const styles = zam.ui.addStyles(PROFILE_DECORATIONS_CSS);
  const stopAccount = installAccountSection(zam, store);
  const stopOverlays = installOverlays(zam, store);
  const stopProfile = installProfileSection(zam, store);
  try {
    store.republishOwn();
  } catch (error) {
    console.warn(
      "[profile-decorations] could not publish decorations",
      error
    );
  }
  stopAll?.();
  stopAll = () => {
    for (const stop of [stopProfile, stopOverlays, stopAccount]) {
      try {
        stop();
      } catch {
      }
    }
    try {
      styles.dispose();
    } catch {
    }
    stopAll = null;
  };
}
function onunload() {
  try {
    stopAll?.();
  } catch {
  }
  stopAll = null;
}
var plugin = { onload, onunload };
var main_default = plugin;
export {
  main_default as default,
  onload,
  onunload
};
