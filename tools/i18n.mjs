// Keeps the interface's translations in step with its English text. Generic: the settings below are
// the only part that knows about this app.
//
//   node tools/i18n.mjs status            per language: strings that are new, changed or removed in English
//   node tools/i18n.mjs todo [out.json]   write just those strings, with what they were, for translating
//   node tools/i18n.mjs apply <in.json>   take translations back in: checked, stored with the English
//                                         they translate, removed strings dropped
//   node tools/i18n.mjs check             exit 1 if a language is out of date, a placeholder doesn't
//                                         match, or the code uses a key en.json lacks (or the reverse)
//
// English (i18n/en.json) is the source of truth: { key: text } or, for a count, { key: { one, other } }.
// Each language's file is { strings: { key: translation }, source: { key: the English it translates } }.
// Keeping the English itself (not a hash) means a changed string can be shown as before and after,
// so its translation can be updated as little as the English changed. See tools/i18n-guide.md.
import fs from "node:fs";
import path from "node:path";

// ---------- settings ----------
const ROOT = path.resolve(import.meta.dirname, "..");
const DIR = path.join(ROOT, "public/i18n");
const LANGUAGES = ["es-ES", "es-419", "de", "fr", "pt-BR", "pt-PT", "it", "nl"]; // besides English
const CODE = ["public/index.html"]; // where keys are used
// ----------------------------------

const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const write = (file, data) => fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
const english = read(path.join(DIR, "en.json"));
const langFile = (lang) => path.join(DIR, lang + ".json");
const load = (lang) => (fs.existsSync(langFile(lang)) ? read(langFile(lang)) : { strings: {}, source: {} });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// What a language lacks: new (never translated), changed (English changed since), removed.
function diff(lang) {
  const { strings, source } = load(lang);
  const out = { new: [], changed: [], removed: [] };
  for (const key of Object.keys(english)) {
    if (!(key in strings)) out.new.push(key);
    else if (!same(source[key], english[key])) out.changed.push(key);
  }
  for (const key of Object.keys(strings)) if (!(key in english)) out.removed.push(key);
  return out;
}

// The placeholders of a text, or of each form of a plural: {name} and {0}.
const holes = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
function placeholderErrors(lang, key, text) {
  const en = english[key], errs = [];
  if (typeof en === "object") {
    if (typeof text !== "object" || !text.other) return [`${lang} ${key}: a count needs forms, at least "other"`];
    for (const [form, s] of Object.entries(text)) if (holes(s) !== holes(en.other)) errs.push(`${lang} ${key}.${form}: placeholders {${holes(s)}}, English has {${holes(en.other)}}`);
  } else if (typeof text !== "string") errs.push(`${lang} ${key}: should be text`);
  else if (holes(text) !== holes(en)) errs.push(`${lang} ${key}: placeholders {${holes(text)}}, English has {${holes(en)}}`);
  return errs;
}

// Keys the code uses (t("…"), data-i18n…="…", and key-like strings that en.json has, such as a
// table of status keys).
function usedKeys() {
  const used = new Set(), missing = new Set();
  for (const file of CODE) {
    const src = fs.readFileSync(path.join(ROOT, file), "utf8");
    for (const m of src.matchAll(/\bt\(\s*"([\w.]+)"|data-i18n(?:-svg)?="([\w.]+)"|data-i18n-attr="([^"]+)"/g)) {
      const keys = m[3] ? m[3].trim().split(/\s+/).map((p) => p.split(":")[1]) : [m[1] ?? m[2]];
      for (const k of keys) (k in english ? used : missing).add(k);
    }
    for (const m of src.matchAll(/"([a-z][\w]*(?:\.[\w]+)+)"/g)) if (m[1] in english) used.add(m[1]);
  }
  return { used, missing };
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === "status" || cmd === "check") {
  let problems = 0;
  for (const lang of LANGUAGES) {
    const d = diff(lang);
    const { strings } = load(lang);
    const errs = Object.entries(strings).filter(([k]) => k in english).flatMap(([k, v]) => placeholderErrors(lang, k, v));
    const n = d.new.length + d.changed.length + d.removed.length + errs.length;
    problems += n;
    console.log(`${lang.padEnd(7)} ${n ? `${d.new.length} new, ${d.changed.length} changed, ${d.removed.length} removed` : "up to date"}`
      + (errs.length ? `, ${errs.length} placeholder problems` : ""));
    if (cmd === "status") for (const [what, keys] of Object.entries(d)) if (keys.length && keys.length <= 20) console.log(`          ${what}: ${keys.join(", ")}`);
    for (const e of errs) console.log("          " + e);
  }
  const { used, missing } = usedKeys();
  const unused = Object.keys(english).filter((k) => !used.has(k));
  if (missing.size) { problems += missing.size; console.log(`keys the code uses that en.json lacks: ${[...missing].join(", ")}`); }
  if (unused.length) { problems += unused.length; console.log(`keys in en.json the code doesn't use: ${unused.join(", ")}`); }
  if (cmd === "check" && problems) { console.log("\nTo update: node tools/i18n.mjs todo, translate, node tools/i18n.mjs apply (see tools/i18n-guide.md)."); process.exit(1); }
} else if (cmd === "todo") {
  // For each language, only what needs translating: the English now and, for a changed string, the
  // English before and its translation then, so the change can be carried over.
  const todo = { _howto: "Fill in \"translation\" for each string (keep every {placeholder}; a count needs its forms). Then: node tools/i18n.mjs apply <this file>. Guide: tools/i18n-guide.md" };
  let count = 0;
  for (const lang of LANGUAGES) {
    const d = diff(lang), { strings, source } = load(lang), items = {};
    for (const key of d.new) items[key] = { english: english[key], translation: null };
    for (const key of d.changed) items[key] = { english: english[key], englishBefore: source[key], translationBefore: strings[key], translation: null };
    if (Object.keys(items).length) { todo[lang] = items; count += Object.keys(items).length; }
  }
  const out = arg ?? "i18n-todo.json";
  write(out, todo);
  console.log(`${count} strings to translate, in ${out}`);
} else if (cmd === "apply") {
  // Accepts the todo file filled in ({ lang: { key: { translation } } }) or plain { lang: { key: text } }.
  const input = read(arg);
  const errs = [];
  for (const lang of LANGUAGES) {
    const data = load(lang), given = input[lang] ?? {};
    for (const [key, v] of Object.entries(given)) {
      const text = v && typeof v === "object" && "translation" in v ? v.translation : v;
      if (!(key in english)) { errs.push(`${lang} ${key}: not in en.json`); continue; }
      if (text == null) continue;
      const e = placeholderErrors(lang, key, text);
      if (e.length) { errs.push(...e); continue; }
      data.strings[key] = text;
      data.source[key] = english[key];
    }
    // Same order as en.json; strings English no longer has are dropped.
    const order = (obj) => Object.fromEntries(Object.keys(english).filter((k) => k in obj).map((k) => [k, obj[k]]));
    write(langFile(lang), { language: lang, strings: order(data.strings), source: order(data.source) });
  }
  for (const e of errs) console.log("not applied: " + e);
  console.log(errs.length ? `${errs.length} not applied` : "applied");
  process.exit(errs.length ? 1 : 0);
} else {
  console.log("node tools/i18n.mjs status | todo [out.json] | apply <in.json> | check");
  process.exit(2);
}
