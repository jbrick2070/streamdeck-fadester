/* SPDX-License-Identifier: GPL-2.0-or-later */
/* global window, document */
/**
 * The plugin's version at the foot of every settings page, so a screenshot
 * says which build it is. direct-pi.js and pi-common.js call it with the
 * version the plugin sends in its state. On the direct pages the same version
 * is also in the line that opens the plugin's settings (direct-pi.js), which
 * is in view without opening anything.
 */
window.showFadesterPluginVersion = function (version) {
  if (!version || !document.body) return;
  let line = document.getElementById("plugin-version");
  if (!line) {
    line = document.createElement("p");
    line.id = "plugin-version";
    line.className = "muted";
    document.body.appendChild(line);
  }
  line.textContent = "Fadester for OBS v" + version;
};

/**
 * Quiet foot line shown just above the plugin version when GitHub has a newer
 * Fadester for OBS release (update-kit/DESIGN.md). Always links the fixed
 * releases/latest page, never a URL built from `update`.
 */
window.showFadesterUpdate = function (update, words, send) {
  if (!document.body) return;
  var releaseUrl = "https://github.com/jbrick2070/streamdeck-fadester/releases/latest";
  var line = document.getElementById("update-banner");
  var textEl = document.getElementById("update-text");
  var linkEl = document.getElementById("update-download");
  if (!line) {
    line = document.createElement("p");
    line.setAttribute("id", "update-banner");
    line.setAttribute("class", "muted");
    textEl = document.createElement("span");
    textEl.setAttribute("id", "update-text");
    linkEl = document.createElement("a");
    linkEl.setAttribute("id", "update-download");
    linkEl.setAttribute("href", releaseUrl);
    line.appendChild(textEl);
    line.appendChild(linkEl);
    document.body.appendChild(line);
  }
  if (linkEl) {
    linkEl.setAttribute("href", releaseUrl);
    linkEl.onclick = function (event) {
      if (event && typeof event.preventDefault === "function") event.preventDefault();
      if (typeof send === "function") send({ event: "openUrl", payload: { url: releaseUrl } });
      return false;
    };
  }
  var show = Boolean(update && typeof update === "object" && update.enabled !== false && typeof update.latest === "string" && update.latest.length > 0);
  if (show) {
    if (textEl) textEl.textContent = ((words && words.text) || "") + " ";
    if (linkEl) linkEl.textContent = (words && words.link) || "";
    line.style.display = "";
  } else {
    line.style.display = "none";
  }
};
