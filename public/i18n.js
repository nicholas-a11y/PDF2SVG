// Interface languages. The English text is in i18n/en.json, the source of truth; each language's
// translation is in i18n/<lang>.json ({ strings, source }: source is the English each string was
// translated from, which tools/i18n.mjs uses to find what is out of date). Nothing here knows about
// the app, so it can be reused by other web tools as it is.
//
// In the page:
//   <span data-i18n="key"></span>                 its text
//   <p data-i18n="key"><a href="…">x</a></p>      a text with {0}, {1}… standing for the element's own
//                                                  child elements, in order (links stay as they are)
//   <label data-i18n-attr="title:key aria-label:key2">   attributes
// In code: t("key", { name: value }); a value that is a number is written the language's way. A
// string can be a plural, { one, other, … } by Intl.PluralRules, chosen by the value n.
//
// The language: ?lang= in the address, then the one chosen last time, then the browser's languages,
// then English. A string missing in a translation shows in English.

export const LANGUAGES = {
  en: "English",
  "es-ES": "Español (España)",
  "es-419": "Español (Latinoamérica)",
  de: "Deutsch",
  fr: "Français",
  "pt-BR": "Português (Brasil)",
  "pt-PT": "Português (Portugal)",
  it: "Italiano",
  nl: "Nederlands",
};
const STORE = "i18n-language";
const DIR = new URL("./i18n/", import.meta.url);

let lang = "en", english = {}, strings = {}, plurals = new Intl.PluralRules("en"), numbers = new Intl.NumberFormat("en");
export const language = () => lang;

// One of LANGUAGES for a language tag ("de-CH" -> "de", "es-MX" -> "es-419"), or null.
export function matchLanguage(tag) {
  const t = String(tag ?? "").toLowerCase();
  if (!t) return null;
  const exact = Object.keys(LANGUAGES).find((k) => k.toLowerCase() === t);
  if (exact) return exact;
  if (t.startsWith("es")) return t === "es" ? "es-ES" : "es-419";
  if (t.startsWith("pt")) return "pt-PT"; // pt-BR matched exactly above
  const base = t.split("-")[0];
  return base in LANGUAGES ? base : null;
}

export function pickLanguage() {
  let saved = null;
  try { saved = localStorage.getItem(STORE); } catch {}
  for (const tag of [new URLSearchParams(location.search).get("lang"), saved, ...(navigator.languages ?? [navigator.language])]) {
    const m = matchLanguage(tag);
    if (m) return m;
  }
  return "en";
}

const fetchJson = async (name) => {
  const r = await fetch(new URL(name + ".json", DIR));
  if (!r.ok) throw new Error(`${name}.json: ${r.status}`);
  return r.json();
};

// Load a language (English is always loaded, for anything a translation lacks).
export async function loadLanguage(code) {
  if (!Object.keys(english).length) english = await fetchJson("en");
  strings = {};
  if (code !== "en") {
    try { strings = (await fetchJson(code)).strings ?? {}; }
    catch (e) { console.warn("Translation not loaded, using English:", e.message); code = "en"; }
  }
  lang = code;
  plurals = new Intl.PluralRules(code);
  numbers = new Intl.NumberFormat(code);
  document.documentElement.lang = code;
}

// The chosen language: kept for next time and shown in the address (?lang=), so a link opens in it.
export async function chooseLanguage(code) {
  try { localStorage.setItem(STORE, code); } catch {}
  const url = new URL(location.href);
  url.searchParams.set("lang", code);
  history.replaceState(history.state, "", url);
  await loadLanguage(code);
}

// A number the language's way, with a fixed number of decimals if given.
export const num = (n, decimals) => decimals == null ? numbers.format(n)
  : new Intl.NumberFormat(lang, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n);

export function t(key, values = {}) {
  let s = strings[key] ?? english[key];
  if (s == null) { console.warn("No text for", key); return key; }
  if (typeof s === "object") {
    const n = values.n ?? 0;
    const form = plurals.select(n);
    s = s[form] ?? s.other ?? english[key]?.[n === 1 ? "one" : "other"] ?? "";
  }
  return s.replace(/\{(\w+)\}/g, (whole, name) => {
    if (!(name in values)) return whole;
    const v = values[name];
    return typeof v === "number" ? num(v) : String(v);
  });
}

// Fill the page's marked elements with the current language.
export function translatePage(root = document) {
  for (const el of root.querySelectorAll("[data-i18n]")) {
    const text = t(el.dataset.i18n);
    el.i18nChildren ??= [...el.children];
    if (!el.i18nChildren.length) { el.textContent = text; continue; }
    const parts = text.split(/\{(\d+)\}/);
    el.replaceChildren(...parts.map((p, i) => (i % 2 ? el.i18nChildren[+p] ?? "" : p)));
  }
  for (const el of root.querySelectorAll("[data-i18n-attr]")) {
    for (const pair of el.dataset.i18nAttr.trim().split(/\s+/)) {
      const [attr, key] = pair.split(":");
      el.setAttribute(attr, t(key));
    }
  }
}
