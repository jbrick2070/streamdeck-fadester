/* SPDX-License-Identifier: GPL-2.0-or-later */
/* global window, document */
/**
 * The Help link at the top of every Fadester for OBS settings page (onboarding design v2, decision 3). It opens the help
 * home's page for the deck this key or dial is on (Stream Deck +, 15 keys, Mini; any other deck: the Stream Deck page;
 * in OpenDeck: the OpenDeck page), in the plugin's language, on the web: Stream Deck opens it with openUrl (a settings
 * page cannot navigate away, and openUrl does not open file:// pages). The addresses are the help home's
 * (docs/help-src/pages.json, built by scripts/help/build-help.ts); tests/help-home.test.ts keeps them the same.
 * The VJster page has its own (vjster.js), which opens the VJster page.
 */
(function () {
  "use strict";
  var SITE = "https://jbrick2070.github.io/streamdeck-fadester/help/";
  // Stream Deck's device types: 0 the 15-key Stream Deck, 1 the Mini, 7 the Stream Deck +.
  var DEVICE_PAGES = { 0: "stream-deck-15", 1: "stream-deck-mini", 7: "stream-deck-plus" };
  var HUB = "stream-deck";
  var OPENDECK = "opendeck";
  var LANGUAGES = ["en", "de", "es", "fr", "it", "ja", "ko", "nl", "pt-BR", "ru", "tr", "zh-CN", "zh-TW"];
  // The mounted link and what its address is made from (refresh() makes it again after a language change).
  var mounted = null;

  function parse(value) {
    try {
      return typeof value === "string" ? JSON.parse(value) : value || {};
    } catch (error) {
      return {};
    }
  }

  /** The type of the device the action is on, from Stream Deck's registration info; undefined when it does not say. */
  function deviceType(inInfo, inActionInfo) {
    var info = parse(inInfo);
    var action = parse(inActionInfo);
    var devices = info.devices || [];
    for (var i = 0; i < devices.length; i += 1) {
      if (devices[i] && devices[i].id === action.device) return devices[i].type;
    }
    return undefined;
  }

  /** Whether the registration info names OpenDeck as the host (the plugin also says so, see setOpenDeck). */
  function infoSaysOpenDeck(inInfo) {
    var application = parse(inInfo).application;
    return Boolean(application) && /opendeck/i.test(JSON.stringify(application));
  }

  /** The help page's address for a plugin language (zh_CN, pt_BR, …), a device type, and whether the host is OpenDeck. */
  function url(language, type, openDeck) {
    var code = String(language || "en").replace("_", "-");
    if (LANGUAGES.indexOf(code) === -1) code = "en";
    var page = openDeck ? OPENDECK : Object.prototype.hasOwnProperty.call(DEVICE_PAGES, type) ? DEVICE_PAGES[type] : HUB;
    return SITE + code + "/" + page + ".html";
  }

  /** OpenDeck when either says so: Stream Deck's registration info or the plugin; a "no" from one never undoes the other's "yes". */
  function inOpenDeck() {
    return Boolean(mounted && (mounted.infoOpenDeck || mounted.pluginOpenDeck));
  }

  function current() {
    return mounted ? url(mounted.options.language(), mounted.type, inOpenDeck()) : "";
  }

  /** The link's address again, in the page's language now (after a Language change, so hovering shows the right one). */
  function refresh() {
    if (mounted) mounted.link.setAttribute("href", current());
  }

  /** What the plugin says (its install folder is OpenDeck's): Help then opens the OpenDeck page. */
  function setOpenDeck(openDeck) {
    if (!mounted || mounted.pluginOpenDeck === Boolean(openDeck)) return;
    mounted.pluginOpenDeck = Boolean(openDeck);
    refresh();
  }

  /**
   * Puts the bar with Help at the very top of the page, once. `send` sends one message to Stream Deck; `language`
   * says the page's language when Help is clicked (it can change while the page is open).
   */
  function mount(options) {
    if (!document || !document.body || typeof document.createElement !== "function") return null;
    var existing = document.getElementById("pi-help");
    if (existing) return existing;
    var bar = document.createElement("div");
    bar.setAttribute("class", "pi-topbar");
    var link = document.createElement("a");
    mounted = { link: link, options: options, type: deviceType(options.info, options.actionInfo), infoOpenDeck: infoSaysOpenDeck(options.info), pluginOpenDeck: false };
    link.setAttribute("id", "pi-help");
    link.setAttribute("class", "pi-help");
    link.setAttribute("href", current());
    link.setAttribute("data-i18n", options.i18nKey || "helpLink");
    link.textContent = options.label ? options.label() : "Help";
    if (typeof link.addEventListener === "function") {
      link.addEventListener("click", function (event) {
        if (event && typeof event.preventDefault === "function") event.preventDefault();
        refresh();
        options.send({ event: "openUrl", payload: { url: current() } });
      });
    }
    bar.appendChild(link);
    var body = document.body;
    if (typeof body.insertBefore === "function" && body.firstChild) body.insertBefore(bar, body.firstChild);
    else body.appendChild(bar);
    return link;
  }

  window.FadesterHelp = { url: url, deviceType: deviceType, mount: mount, refresh: refresh, setOpenDeck: setOpenDeck };
})();
