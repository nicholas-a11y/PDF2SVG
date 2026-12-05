# Translating the interface

The page's English text is in `public/i18n/en.json`, the source of truth. Each language has
`public/i18n/<lang>.json`: its `strings`, and in `source` the English each one was translated
from. `tools/i18n.mjs` compares the two, so only text that is new or changed in English is
translated again.

## When English text changes

1. Edit `public/i18n/en.json` (and the page, if the change adds or removes a key).
2. `node tools/i18n.mjs todo` writes `i18n-todo.json`: per language, only the strings that are
   new or changed. A changed string comes with the English before and its translation then.
3. Fill in each `"translation"`. For a changed string, carry over only what changed in the
   English: keep the rest of the old translation as it was.
4. `node tools/i18n.mjs apply i18n-todo.json`, then delete `i18n-todo.json`.
5. `node tools/i18n.mjs check` must print "up to date" for every language. `npm test` runs it.

## Languages

| Code | Language | Notes |
|---|---|---|
| es-ES | Spanish (Spain) | "ordenador", "archivo", tú forms |
| es-419 | Spanish (Latin America) | "computadora", "archivo", tú forms (not vos), no vosotros |
| de | German | du is too casual for a tool: use Sie forms or impersonal wording |
| fr | French | vous; a space before : ; ! ? is not used in the interface's short labels |
| pt-BR | Portuguese (Brazil) | "arquivo", "baixar", "tela", você |
| pt-PT | Portuguese (Portugal) | "ficheiro", "transferir", "ecrã", impersonal or você |
| it | Italian | impersonal or tu as in common software |
| nl | Dutch | je/jij, as in common software |

## How to write it

- Plain, short and friendly, like the English: the same meaning, not a word-for-word copy.
- Keep every `{placeholder}` exactly as it is (`{file}`, `{n}`, `{0}` …). `{0}`, `{1}` stand for
  links in the page; move them where the sentence needs them.
- A count is an object of forms: give at least `one` and `other`, using `{n}`.
- Keep `…`, `✓`, `×` and the quotes around option names.
- Text in quotes that names an option (`"{option}"`) is filled in with that option's own
  translation: don't translate around it.

## Words that stay as they are

LightBurn, PDF, SVG, .lbrn2, .svg, MuPDF.js, Paper.js, GitHub, Artifex Software, Inc., AGPL-3.0,
GNU AGPL-3.0, MIT, Arial, layer names (C00 … C29, C14, T1, T2), KB, mm.

## LightBurn's own words

Where the text names something in LightBurn, use the wording LightBurn's own interface uses in
that language, so people can find it:

- "Cuts / Layers" window, a "layer" (the C00 … C29 colours), a "tool layer" (T1, T2)
- the "Open" and "Import" choices LightBurn offers for a project
- the "File > New" menu command
- "Web Tools" (the menu the tool is opened from)

These are LightBurn's words (checked against its installed translations, version 2.2):

| | Open | Import | File > New | layer | tool layer | Cuts / Layers |
|---|---|---|---|---|---|---|
| es-ES, es-419 | Abrir | Importar | Archivo > Nuevo | capa | capa de herramientas | Cortes/Capas |
| de | Öffnen | Importieren | Datei > Neu | Ebene | Werkzeugebene | Schnitte/Ebenen |
| fr | Ouvrir | Importer | Fichier > Nouveau | calque | calque outil | Coupes/Calques |
| pt-BR | Abrir | Importar | Arquivo > Novo | camada | camada de ferramenta | Cortes/camadas |
| pt-PT | Abrir | Importar | Ficheiro > Novo | camada | camada de ferramenta | Cortes/camadas |
| it | Apri | Importa | File > Nuovo | livello | livello strumento | Tagli / Livelli |
| nl | Openen | Importeren | Bestand > Nieuw | laag | gereedschapslaag | Sneden/lagen |

For another LightBurn term you're unsure of, translate plainly and keep the English term in
brackets once, for example "Werkzeugebene (Tool layer)".
