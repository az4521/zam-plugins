# Documents preview

Documents preview is a Zam plugin that shows PDF, Office, LibreOffice, text and code files right in the chat, with a mini preview inside each message, a full viewer with zoom and page navigation, and a code editor that sends your edited version back. Previews run in your client: no conversion server and no third-party services.

Tap a card, or pick Preview in the message's menu, for the full-screen viewer.

- **PDF**
- **Office:** Word, Excel and PowerPoint, old and new formats, and RTF
- **LibreOffice / OpenOffice:** text, spreadsheets, presentations and drawings
- **Text and code:** also editable. "Save and send" posts the edited copy to
  the room as a new file.

The viewer has page numbers with a box to jump to any page. Text and code have
a switch for line numbers. `.txt` files in UTF-16 or Windows
encodings can be edited too; the copy is sent as UTF-8.

On phones the toolbar takes two lines and two fingers zoom the document.

PowerPoint files, old `.doc` files and RTF show their text (and, for the newer
PowerPoint formats, their pictures) without the original layout.

Cards load by themselves up to 8 MB (1 MB for text). The viewer opens files of
up to 30 MB. Files that unpack to much more than their size are not previewed.

The interface follows the language picked in Zam, and falls back to English.

## Editing documents

This is off until you set a web editor address (see below). Then a pencil
button, **Open editor**, opens the file in
[ranuts/document](https://github.com/ranuts/document) (the ONLYOFFICE editors
running in your browser). Before anything is loaded, a notice says which server
the editor comes from, that it can see your document, and that it is experimental.

| Kind | Editor | Saved as |
| --- | --- | --- |
| Documents | `.docx` `.doc` `.odt` `.rtf` | same; `.doc` as `.docx` |
| Spreadsheets | `.xlsx` `.xls` `.ods` | same; `.xls` as `.xlsx` |
| Presentations | `.pptx` `.ppt` `.odp` | same; `.ppt` as `.pptx` |
| PDF | `.pdf` | `.pdf` |

Text, code and `.csv` files keep the plugin's own editor. "Save and send", then
"Send to chat", posts the edited copy as a new file.

With an editor set, presentations open in it read only, because the quick preview misses
most of a slide. "Quick view" still shows that preview.

Known limits: the converter in the browser fails with some OpenDocument and old
Office files; in a spreadsheet, press Enter before sending or the cell being
typed is left out.

**Whatever server you use can see your documents unencrypted**, including files
from encrypted rooms: the page it serves is handed the decrypted document. The
editor is meant to work in your browser without uploading it, but the plugin
cannot enforce that. Only use a server you trust, or host your own.

There is no default server. Set the address in the plugin settings (`off` hides
an editor set by your Zam), or set it for everyone using a Zam
with `"docs_web_editor": { "url": "https://editor.example.org" }` in its
`config.json`.
[Host your own](https://github.com/az4521/zam-plugins/tree/main/src/docspreview/editor).
