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

`.docx`, `.xlsx`, `.pptx`, `.odt`, `.ods` and `.odp` files have a pencil button,
**Open in web editor**. After you confirm, the file opens in
[ranuts/document](https://github.com/ranuts/document) (the ONLYOFFICE editors
running in your browser). "Save and send" posts the edited copy to the room as a
new file.

The editor's server only serves static files: the document is handed to the page
and is not uploaded. You do have to trust that page, because it can read the
documents you open in it.

The default address is `https://documentpreview.victorewik.es`. Change it in the
plugin settings (`off` hides the button), or set it for everyone using a Zam
with `"docs_web_editor": { "url": "https://editor.example.org" }` in its
`config.json`.
[Host your own](https://github.com/az4521/zam-plugins/tree/main/src/docspreview/editor).
