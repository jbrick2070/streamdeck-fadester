// SPDX-License-Identifier: GPL-2.0-or-later
// VJster extension texts (docs/vjster/REQUIREMENTS.md R-I18N-1, R-I18N-3;
// PLAN.md 8.5). Chrome picks the language from `_locales/<lang>/messages.json`
// and falls back to English (`default_locale`); this module only puts the
// messages into the options page and the popup and points their Help links at
// Fadester Help. No `chrome.*` here, so it is tested with a
// stand-in `getMessage` (R-TST-3).

/** chrome.i18n.getMessage: the message, with `$1`... filled, or "" when there is none. */
export type GetMessage = (name: string, substitutions?: string[]) => string;

/** The parts of the options page's and the popup's document this module touches. */
export interface PageLike {
  readonly documentElement: { setAttribute(name: string, value: string): void };
  querySelectorAll(selector: string): ArrayLike<{
    getAttribute(name: string): string | null;
    setAttribute(name: string, value: string): void;
    textContent: string | null;
  }>;
}

/** Fadester Help, the site every Help link opens (help-everywhere design v2, A2). */
export const HELP_SITE = "https://jbrick2070.github.io/streamdeck-fadester/help/";

/** The help site's 13 language folders, as `htmlLang` names them (the extension's `_locales`, `_` written `-`). */
export const HELP_LANGS = ["en", "de", "es", "fr", "it", "ja", "ko", "nl", "pt-BR", "ru", "tr", "zh-CN", "zh-TW"] as const;

/** The help folder for Chrome's `htmlLang` message: one of the 13 codes as it is, anything else English (A0, A14.4). */
export function helpLang(htmlLang: string): string {
  return (HELP_LANGS as readonly string[]).includes(htmlLang) ? htmlLang : "en";
}

/** A page of Fadester Help in that language, such as `vjster.html` or `vjster.html#not-connected`. */
export function helpHref(htmlLang: string, page: string): string {
  return `${HELP_SITE}${helpLang(htmlLang)}/${page}`;
}

/** A message, or `fallback` when Chrome has none (an empty result). */
export function message(get: GetMessage, name: string, substitutions: string[] = [], fallback = name): string {
  const text = get(name, substitutions);
  return text === "" ? fallback : text;
}

/**
 * Put every `data-i18n` element of the page in Chrome's language; one without a message keeps its English text. Every
 * Help link (`a[data-help]`, its page in that attribute) then points at that page of Fadester Help in the same
 * language; its `href` in the HTML is the English page, for the moment before this runs.
 */
export function translatePage(doc: PageLike, get: GetMessage): void {
  const lang = get("htmlLang");
  if (lang !== "") doc.documentElement.setAttribute("lang", lang);
  const links = doc.querySelectorAll("a[data-help]");
  for (let i = 0; i < links.length; i++) {
    const page = links[i].getAttribute("data-help");
    if (page) links[i].setAttribute("href", helpHref(lang, page));
  }
  const nodes = doc.querySelectorAll("[data-i18n]");
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const name = node.getAttribute("data-i18n");
    if (name === null) continue;
    const text = get(name);
    if (text !== "") node.textContent = text;
  }
}
