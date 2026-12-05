# Notes for AI agents working on this repo

## The page's text is translated

Every piece of text the page shows is in `public/i18n/en.json` and translated into eight
languages (`public/i18n/<lang>.json`). The page refers to text by key: `data-i18n="key"` in the
HTML, `t("key", { values })` in the script. Don't write visible English into the HTML or the
script.

When you add, change or remove visible text:

1. Change `public/i18n/en.json` (add the key where the page uses it).
2. `node tools/i18n.mjs todo` writes `i18n-todo.json` with only the strings that are new or
   changed, per language, and for a changed one the English before and its translation then.
3. Translate those, following `tools/i18n-guide.md`. For a changed string, change only what the
   English change needs.
4. `node tools/i18n.mjs apply i18n-todo.json`, then delete `i18n-todo.json`.
5. `node tools/i18n.mjs check` must pass; `npm test` runs it first.
