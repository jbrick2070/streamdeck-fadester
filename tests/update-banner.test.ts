// SPDX-License-Identifier: GPL-2.0-or-later
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { DirectObsClient } from "../src/obs/direct-obs-client.js";
import { FadesterClient } from "../src/obs/fadester-client.js";
import { DirectObsPropertyInspectorBridge } from "../src/pi/direct-obs-bridge.js";
import { PropertyInspectorBridge } from "../src/pi/pi-bridge.js";
import { FadesterStore } from "../src/state/fadester-store.js";
import { documentFromPage } from "./helpers/mini-dom.js";

const RELEASE_URL = "https://github.com/jbrick2070/streamdeck-fadester/releases/latest";
const UI_DIR = resolve(process.cwd(), "io.github.jbrick2070.fadester-for-obs.sdPlugin", "ui");

function loadPluginVersionScript() {
  const doc = documentFromPage("<html><body></body></html>");
  const win: Record<string, unknown> = {};
  const src = readFileSync(resolve(UI_DIR, "plugin-version.js"), "utf8");
  runInNewContext(src, { window: win, document: doc });
  return {
    doc,
    showFadesterUpdate: win.showFadesterUpdate as (
      update: unknown,
      words: { text: string; link: string },
      send: (payload: unknown) => void
    ) => void,
    showFadesterPluginVersion: win.showFadesterPluginVersion as (version: string) => void
  };
}

describe("showFadesterUpdate banner on settings pages", () => {
  it("shows the banner with fixed release link and opens it via openUrl on click", () => {
    const { doc, showFadesterUpdate, showFadesterPluginVersion } = loadPluginVersionScript();
    const sent: unknown[] = [];
    const send = (payload: unknown) => sent.push(payload);

    showFadesterUpdate(
      { enabled: true, latest: "1.9.0" },
      { text: "Fadester for OBS 1.9.0 is out.", link: "Download" },
      send
    );

    const banner = doc.getElementById("update-banner");
    const text = doc.getElementById("update-text");
    const link = doc.getElementById("update-download");
    expect(banner).not.toBeNull();
    expect(banner!.style.display).toBe("");
    expect(text!.textContent).toBe("Fadester for OBS 1.9.0 is out. ");
    expect(link!.textContent).toBe("Download");
    expect(link!.href).toBe(RELEASE_URL);

    let prevented = false;
    (link!.onclick as unknown as (event: { preventDefault(): void }) => unknown)({
      preventDefault() {
        prevented = true;
      }
    });
    expect(prevented).toBe(true);
    expect(sent).toEqual([{ event: "openUrl", payload: { url: RELEASE_URL } }]);

    // Sits before #plugin-version among body's children
    showFadesterPluginVersion("1.8.5");
    const ids = doc.body!.children.map((el) => el.id);
    expect(ids.indexOf("update-banner")).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf("plugin-version")).toBeGreaterThan(ids.indexOf("update-banner"));
  });

  it("hides when disabled, empty, or missing, reuses the single element, and never builds URLs from update", () => {
    const { doc, showFadesterUpdate } = loadPluginVersionScript();
    const sent: unknown[] = [];
    const send = (payload: unknown) => sent.push(payload);

    showFadesterUpdate(
      { enabled: true, latest: "https://evil.example/" },
      { text: "Fadester for OBS https://evil.example/ is out.", link: "Download" },
      send
    );
    const link = doc.getElementById("update-download");
    expect(link!.href).toBe(RELEASE_URL);
    (link!.onclick as unknown as (event: { preventDefault(): void }) => unknown)({ preventDefault() {} });
    expect(sent).toEqual([{ event: "openUrl", payload: { url: RELEASE_URL } }]);

    for (const hidden of [{ enabled: false, latest: "1.9.0" }, { enabled: true, latest: "" }, undefined]) {
      showFadesterUpdate(hidden, { text: "x", link: "Download" }, send);
      expect(doc.getElementById("update-banner")!.style.display).toBe("none");
    }

    const banners = doc.body!.descendants().filter((el) => el.id === "update-banner");
    expect(banners).toHaveLength(1);
  });

  it("supports MiniElement id setter for getElementById", () => {
    const doc = documentFromPage("<html><body></body></html>");
    const el = doc.createElement("p");
    el.id = "x";
    doc.body!.appendChild(el);
    expect(doc.getElementById("x")).toBe(el);
  });
});

describe("bridges carry update page state", () => {
  it("PropertyInspectorBridge includes getUpdate or defaults to enabled/empty", () => {
    const client = new FadesterClient({ host: "127.0.0.1", port: 4455, password: "" });
    const store = new FadesterStore(client);
    const withUpdate = new PropertyInspectorBridge(store, client, {
      sendToPropertyInspector: () => {},
      persistGlobalSettings: async () => {},
      getUpdate: () => ({ enabled: true, latest: "1.9.0" })
    });
    expect(withUpdate.buildStatePayload().update).toEqual({ enabled: true, latest: "1.9.0" });

    const withoutUpdate = new PropertyInspectorBridge(store, client, {
      sendToPropertyInspector: () => {},
      persistGlobalSettings: async () => {}
    });
    expect(withoutUpdate.buildStatePayload().update).toEqual({ enabled: true, latest: "" });
  });

  it("DirectObsPropertyInspectorBridge includes getUpdate or defaults to enabled/empty", () => {
    const client = new DirectObsClient({ host: "127.0.0.1", port: 4455, password: "" });
    const sentWith: Record<string, unknown>[] = [];
    const withUpdate = new DirectObsPropertyInspectorBridge(client, {
      sendToPropertyInspector: (p) => sentWith.push(p),
      persistGlobalSettings: async () => {},
      getUpdate: () => ({ enabled: true, latest: "1.9.0" })
    });
    withUpdate.broadcast();
    expect(sentWith.at(-1)?.update).toEqual({ enabled: true, latest: "1.9.0" });

    const sentWithout: Record<string, unknown>[] = [];
    const withoutUpdate = new DirectObsPropertyInspectorBridge(client, {
      sendToPropertyInspector: (p) => sentWithout.push(p),
      persistGlobalSettings: async () => {}
    });
    withoutUpdate.broadcast();
    expect(sentWithout.at(-1)?.update).toEqual({ enabled: true, latest: "" });
  });
});

describe("direct-pi.js and pi-common.js update wiring", () => {
  it("wires setUpdateCheck and orders showFadesterUpdate before showFadesterPluginVersion (after updateLanguage in direct-pi)", () => {
    const direct = readFileSync(resolve(UI_DIR, "direct-pi.js"), "utf8");
    const common = readFileSync(resolve(UI_DIR, "pi-common.js"), "utf8");

    expect(direct).toContain('event: "setUpdateCheck"');
    expect(common).toContain('event: "setUpdateCheck"');

    const directStateIdx = direct.indexOf('message.payload.event === "directObsState"');
    expect(directStateIdx).toBeGreaterThan(-1);
    const directSlice = direct.slice(directStateIdx);
    const langIdx = directSlice.indexOf("updateLanguage(currentState.language)");
    const directUpdateIdx = directSlice.indexOf("showFadesterUpdate(");
    const directVerIdx = directSlice.indexOf("showFadesterPluginVersion(");
    expect(langIdx).toBeGreaterThan(-1);
    expect(directUpdateIdx).toBeGreaterThan(langIdx);
    expect(directVerIdx).toBeGreaterThan(directUpdateIdx);

    const commonStateIdx = common.indexOf('p.event === "fadesterState"');
    expect(commonStateIdx).toBeGreaterThan(-1);
    const commonSlice = common.slice(commonStateIdx);
    const commonUpdateIdx = commonSlice.indexOf("showFadesterUpdate(");
    const commonVerIdx = commonSlice.indexOf("showFadesterPluginVersion(");
    expect(commonUpdateIdx).toBeGreaterThan(-1);
    expect(commonVerIdx).toBeGreaterThan(commonUpdateIdx);
  });
});
