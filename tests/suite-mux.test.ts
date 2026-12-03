// SPDX-License-Identifier: GPL-2.0-or-later
// The suite plugin's message router (src/suite/mux.ts, docs/SUITE.md): which child hears a message, how VJster's action ids are
// translated, and how the one stored settings object is shared.
import { describe, expect, it } from "vitest";
import { VJSTER_ACTIONS, VJSTER_KINDS, VJSTER_NAMESPACE, suiteActionId, vjsterActionId } from "../src/suite/actions.js";
import { WATCHDOG, parseLaunchArgs, registersChild } from "../src/suite/launch-args.js";
import { SUITE_GLOBAL_EVENT, SuiteMux, type Child, type Message } from "../src/suite/mux.js";
import { GlobalSettingsStore } from "../src/settings/global-store.js";
import { vjsterPortFrom } from "../src/obs/setup-checklist.js";

const PLUGIN = "io.github.jbrick2070.fadester-for-obs.sdPlugin";
const FADE = "io.github.jbrick2070.fadester-for-obs.obs-fade";
const SPEED = suiteActionId("speed");

function rig() {
  const host: Message[] = [];
  const children: Record<Child, Message[]> = { fadester: [], vjster: [] };
  const mux = new SuiteMux({
    pluginUuid: PLUGIN,
    vjsterActions: VJSTER_ACTIONS,
    namespace: VJSTER_NAMESPACE,
    toHost: (message) => host.push(message),
    toChild: (child, message) => children[child].push(message)
  });
  return { mux, host, children };
}

describe("the action ids", () => {
  it("pair each of VJster's eight actions with the suite's name for it", () => {
    expect(Object.keys(VJSTER_ACTIONS)).toHaveLength(8);
    for (const kind of VJSTER_KINDS) expect(VJSTER_ACTIONS[suiteActionId(kind)]).toBe(vjsterActionId(kind));
    expect(suiteActionId("speed")).toBe("io.github.jbrick2070.fadester-for-obs.vjster-speed");
    expect(vjsterActionId("speed")).toBe("com.jbrick2070.vjster.speed");
    expect(suiteActionId("loop")).toBe("io.github.jbrick2070.fadester-for-obs.vjster-loop");
    expect(vjsterActionId("loop")).toBe("com.jbrick2070.vjster.loop");
  });
});

describe("messages from the host", () => {
  it("go to the plugin that owns the action, VJster's with its own id", () => {
    const { mux, children } = rig();
    mux.fromHost({ event: "willAppear", action: FADE, context: "c1", device: "d", payload: {} });
    mux.fromHost({ event: "willAppear", action: SPEED, context: "c2", device: "d", payload: {} });
    expect(children.fadester).toEqual([{ event: "willAppear", action: FADE, context: "c1", device: "d", payload: {} }]);
    expect(children.vjster).toEqual([{ event: "willAppear", action: "com.jbrick2070.vjster.speed", context: "c2", device: "d", payload: {} }]);
  });

  it("send a message with no action to the owner of its context, and anything else to both", () => {
    const { mux, children } = rig();
    mux.fromHost({ event: "willAppear", action: SPEED, context: "c2", payload: {} });
    children.vjster.length = 0;
    mux.fromHost({ event: "titleParametersDidChange", context: "c2", payload: {} });
    expect(children.vjster).toHaveLength(1);
    expect(children.fadester).toHaveLength(0);
    mux.fromHost({ event: "deviceDidConnect", device: "d" });
    mux.fromHost({ event: "systemDidWakeUp" });
    expect(children.fadester.map((m) => m.event)).toEqual(["deviceDidConnect", "systemDidWakeUp"]);
    expect(children.vjster.map((m) => m.event)).toEqual(["titleParametersDidChange", "deviceDidConnect", "systemDidWakeUp"]);
  });

  it("forget a context when its key goes away", () => {
    const { mux, children } = rig();
    mux.fromHost({ event: "willAppear", action: SPEED, context: "c2" });
    mux.fromHost({ event: "willDisappear", action: SPEED, context: "c2" });
    children.vjster.length = 0;
    mux.fromHost({ event: "titleParametersDidChange", context: "c2" });
    expect(children.vjster).toHaveLength(1);
    expect(children.fadester).toHaveLength(1); // no owner any more: both hear it
  });

  it("do not mistake a prototype name for a VJster action", () => {
    const { mux, children } = rig();
    mux.fromHost({ event: "keyDown", action: "constructor", context: "c9" });
    mux.fromHost({ event: "keyDown", action: "__proto__", context: "c9" });
    expect(children.fadester).toHaveLength(2);
    expect(children.vjster).toHaveLength(0);
  });
});

describe("the one stored settings object", () => {
  const stored = { host: "127.0.0.1", port: 4455, password: "pw", language: "de", vjster: { port: 48160, obsToken: "t" } };

  it("is read by Fadester without VJster's part (only the port VJster's link is set to) and by VJster as its own part with the plugin's Language, each answer carrying the read's id", () => {
    const { mux, host, children } = rig();
    mux.fromChild("fadester", { event: "getGlobalSettings", id: "f-1", context: PLUGIN });
    mux.fromChild("vjster", { event: "getGlobalSettings", id: "v-1", context: PLUGIN });
    expect(host).toEqual([{ event: "getGlobalSettings", context: PLUGIN, id: "suite-global-settings" }]); // one read for both
    mux.fromHost({ event: "didReceiveGlobalSettings", id: "suite-global-settings", payload: { settings: stored } });
    expect(children.fadester).toEqual([{ event: "didReceiveGlobalSettings", id: "f-1", payload: { settings: { host: "127.0.0.1", port: 4455, password: "pw", language: "de", vjsterPort: 48160 } } }]);
    expect(children.vjster).toEqual([{ event: "didReceiveGlobalSettings", id: "v-1", payload: { settings: { port: 48160, obsToken: "t", language: "de" } } }]);
  });

  it("answers a later read from what it knows, without asking the host again", () => {
    const { mux, host, children } = rig();
    mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: stored } });
    children.fadester.length = 0;
    mux.fromChild("fadester", { event: "getGlobalSettings", id: "f-2" });
    expect(host).toEqual([]);
    expect(children.fadester).toHaveLength(1);
    expect(children.fadester[0].id).toBe("f-2");
  });

  it("tells both when the host says the settings changed (news carries no id)", () => {
    const { mux, children } = rig();
    mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: stored } });
    expect(children.fadester[0].id).toBeUndefined();
    expect(children.vjster[0].id).toBeUndefined();
  });

  it("keeps VJster's part when Fadester saves, and Fadester's keys when VJster saves", () => {
    const { mux, host } = rig();
    mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: stored } });
    host.length = 0;
    // Fadester writes the object it knows, which has no vjster part.
    mux.fromChild("fadester", { event: "setGlobalSettings", context: PLUGIN, payload: { host: "10.0.0.2", port: 4455, password: "new", language: "de" } });
    expect(host[0]).toEqual({ event: "setGlobalSettings", context: PLUGIN, payload: { host: "10.0.0.2", port: 4455, password: "new", language: "de", vjster: { port: 48160, obsToken: "t" } } });
    // VJster writes its own whole object.
    mux.fromChild("vjster", { event: "setGlobalSettings", context: PLUGIN, payload: { port: 48170, obsToken: "t2" } });
    expect(host[1]).toEqual({ event: "setGlobalSettings", context: PLUGIN, payload: { host: "10.0.0.2", port: 4455, password: "new", language: "de", vjster: { port: 48170, obsToken: "t2" } } });
    expect(mux.settings).toEqual(host[1].payload);
  });

  it("saves what VJster's settings page asks for under VJster's name, tells VJster (and Fadester of a new port), and does not pass the request on", () => {
    const { mux, host, children } = rig();
    mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: stored } });
    host.length = 0;
    children.vjster.length = 0;
    children.fadester.length = 0;
    mux.fromHost({ event: "sendToPlugin", action: SPEED, context: "c2", payload: { event: SUITE_GLOBAL_EVENT, settings: { port: 48199 } } });
    expect(host).toEqual([{ event: "setGlobalSettings", context: PLUGIN, payload: { host: "127.0.0.1", port: 4455, password: "pw", language: "de", vjster: { port: 48199 } } }]);
    expect(children.vjster).toEqual([{ event: "didReceiveGlobalSettings", payload: { settings: { port: 48199, language: "de" } } }]);
    expect(children.fadester).toEqual([{ event: "didReceiveGlobalSettings", payload: { settings: { host: "127.0.0.1", port: 4455, password: "pw", language: "de", vjsterPort: 48199 } } }]);
    // The same port again is no news.
    children.fadester.length = 0;
    mux.fromHost({ event: "sendToPlugin", action: SPEED, context: "c2", payload: { event: SUITE_GLOBAL_EVENT, settings: { port: 48199 } } });
    expect(children.fadester).toEqual([]);
  });

  describe("has one Language setting for both halves (U2-19)", () => {
    const newsFor = (messages: Message[]) => messages.filter((m) => m.event === "didReceiveGlobalSettings" && m.id === undefined).map((m) => (m.payload as { settings: Record<string, unknown> }).settings);

    it("a language picked in a Fadester page reaches VJster at once, and is stored once, at the top", () => {
      const { mux, host, children } = rig();
      mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: stored } });
      host.length = 0; children.vjster.length = 0; children.fadester.length = 0;
      mux.fromChild("fadester", { event: "setGlobalSettings", context: PLUGIN, payload: { host: "127.0.0.1", port: 4455, password: "pw", language: "ja" } });
      expect(host[0].payload).toEqual({ host: "127.0.0.1", port: 4455, password: "pw", language: "ja", vjster: { port: 48160, obsToken: "t" } });
      expect(newsFor(children.vjster)).toEqual([{ port: 48160, obsToken: "t", language: "ja" }]);
      expect(children.fadester).toEqual([]); // the one that saved is not told what it just said
    });

    it("a language picked in a VJster page reaches Fadester at once, and never stays inside VJster's part", () => {
      const { mux, host, children } = rig();
      mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: stored } });
      host.length = 0; children.vjster.length = 0; children.fadester.length = 0;
      mux.fromChild("vjster", { event: "setGlobalSettings", context: PLUGIN, payload: { port: 48160, obsToken: "t", language: "tr" } });
      expect(host[0].payload).toEqual({ host: "127.0.0.1", port: 4455, password: "pw", language: "tr", vjster: { port: 48160, obsToken: "t" } });
      expect(newsFor(children.fadester)).toEqual([{ host: "127.0.0.1", port: 4455, password: "pw", language: "tr", vjsterPort: 48160 }]);
      expect(children.vjster).toEqual([]);
    });

    it("a save that does not change the language tells nobody, and a VJster save without one keeps the plugin's", () => {
      const { mux, host, children } = rig();
      mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: stored } });
      host.length = 0; children.vjster.length = 0; children.fadester.length = 0;
      mux.fromChild("vjster", { event: "setGlobalSettings", context: PLUGIN, payload: { port: 48160, obsToken: "t2", language: "de" } });
      mux.fromChild("vjster", { event: "setGlobalSettings", context: PLUGIN, payload: { port: 48160 } });
      mux.fromChild("fadester", { event: "setGlobalSettings", context: PLUGIN, payload: { host: "10.0.0.9", port: 4455, password: "pw", language: "de" } });
      expect(children.fadester).toEqual([]);
      expect(children.vjster).toEqual([]);
      expect(mux.settings).toEqual({ host: "10.0.0.9", port: 4455, password: "pw", language: "de", vjster: { port: 48160 } });
    });

    it("Automatic chosen on one side is Automatic on the other", () => {
      const { mux, children } = rig();
      mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: stored } });
      children.vjster.length = 0;
      mux.fromChild("fadester", { event: "setGlobalSettings", context: PLUGIN, payload: { host: "127.0.0.1", port: 4455, password: "pw", language: "auto" } });
      expect(newsFor(children.vjster)).toEqual([{ port: 48160, obsToken: "t", language: "auto" }]);
    });

    it("settings saved with two Language choices become one: Fadester's when it picked a language, else VJster's", () => {
      for (const [top, theirs, kept] of [["de", "fr", "de"], [undefined, "fr", "fr"], ["auto", "fr", "fr"], ["de", "auto", "de"], [undefined, "auto", undefined], ["auto", undefined, "auto"]] as const) {
        const { mux, host, children } = rig();
        const old = { host: "h", ...(top !== undefined ? { language: top } : {}), vjster: { port: 48160, ...(theirs !== undefined ? { language: theirs } : {}) } };
        mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: old } });
        const label = `${String(top)} and ${String(theirs)}`;
        expect(mux.settings.language, label).toBe(kept);
        expect(mux.settings.vjster, label).toEqual({ port: 48160 });
        // Written back once when VJster's part held a choice, so the next start reads one setting.
        expect(host.filter((m) => m.event === "setGlobalSettings").map((m) => m.payload), label).toEqual(theirs !== undefined ? [mux.settings] : []);
        expect(newsFor(children.fadester)[0].language, label).toBe(kept);
        expect(newsFor(children.vjster)[0].language, label).toBe(kept);
        expect("vjster" in newsFor(children.fadester)[0], label).toBe(false);
      }
    });

    it("a language the page's copy carries is the plugin's too", () => {
      const { mux, children } = rig();
      mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: stored } });
      children.fadester.length = 0;
      mux.fromHost({ event: "sendToPlugin", action: SPEED, context: "c2", payload: { event: SUITE_GLOBAL_EVENT, settings: { port: 48199, language: "ko" } } });
      expect(mux.settings).toEqual({ host: "127.0.0.1", port: 4455, password: "pw", language: "ko", vjster: { port: 48199 } });
      expect(newsFor(children.fadester)).toEqual([{ host: "127.0.0.1", port: 4455, password: "pw", language: "ko", vjsterPort: 48199 }]);
    });
  });

  it("shows Fadester the port VJster's link is set to, read only, and tells it when VJster's port changes (setup checklist)", () => {
    const newsFor = (messages: Message[]) => messages.filter((m) => m.event === "didReceiveGlobalSettings" && m.id === undefined).map((m) => (m.payload as { settings: Record<string, unknown> }).settings);
    const { mux, host, children } = rig();
    mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: stored } });
    host.length = 0; children.fadester.length = 0;
    // Fadester saves the object it was shown, port hint included: the hint is not stored, at the top or anywhere.
    mux.fromChild("fadester", { event: "setGlobalSettings", context: PLUGIN, payload: { host: "10.0.0.3", port: 4455, password: "pw", language: "de", vjsterPort: 1 } });
    expect(host[0].payload).toEqual({ host: "10.0.0.3", port: 4455, password: "pw", language: "de", vjster: { port: 48160, obsToken: "t" } });
    expect(children.fadester).toEqual([]);
    // VJster moves its port: Fadester hears the new one.
    mux.fromChild("vjster", { event: "setGlobalSettings", context: PLUGIN, payload: { port: 48151, obsToken: "t" } });
    expect(newsFor(children.fadester)).toEqual([{ host: "10.0.0.3", port: 4455, password: "pw", language: "de", vjsterPort: 48151 }]);
    // No port saved for VJster (its default applies): no hint, and a hint stored at the top by an old save is not shown.
    const bare = rig();
    bare.mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: { host: "h", vjsterPort: 50000, vjster: { obsToken: "t" } } } });
    expect(newsFor(bare.children.fadester)).toEqual([{ host: "h" }]);
  });

  it("treats a page's save with nothing in it as an empty part, not an error", () => {
    const { mux, host } = rig();
    mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: {} } });
    mux.fromHost({ event: "sendToPlugin", action: SPEED, context: "c2", payload: { event: SUITE_GLOBAL_EVENT, settings: "nonsense" } });
    expect(host[0].payload).toEqual({ vjster: {} });
  });

  it("holds a save made before the stored object is known, so it cannot replace keys it has not seen", () => {
    const { mux, host, children } = rig();
    // VJster saves, then Fadester saves, before the host has answered.
    mux.fromChild("vjster", { event: "setGlobalSettings", context: PLUGIN, payload: { port: 48180 } });
    mux.fromHost({ event: "sendToPlugin", action: SPEED, context: "c2", payload: { event: SUITE_GLOBAL_EVENT, settings: { port: 48181 } } });
    mux.fromChild("fadester", { event: "setGlobalSettings", context: PLUGIN, payload: { host: "10.1.1.1", port: 4455, password: "pw", language: "de" } });
    expect(host.filter((m) => m.event === "setGlobalSettings")).toEqual([]);
    expect(host.filter((m) => m.event === "getGlobalSettings").length).toBeGreaterThan(0);
    expect(children.vjster).toEqual([]);
    mux.fromHost({ event: "didReceiveGlobalSettings", id: "suite-global-settings", payload: { settings: { host: "127.0.0.1", port: 4455, password: "pw", language: "de", vjster: { obsToken: "t" } } } });
    const writes = host.filter((m) => m.event === "setGlobalSettings").map((m) => m.payload as Record<string, unknown>);
    expect(writes).toHaveLength(3);
    // Every write kept every key the stored object had, and the last one has both children's latest.
    for (const write of writes) expect(write).toMatchObject({ host: expect.any(String), password: "pw", language: "de" });
    expect(writes[2]).toEqual({ host: "10.1.1.1", port: 4455, password: "pw", language: "de", vjster: { port: 48181 } });
  });

  it("answers each read a child has waiting with that read's own id, even when one child asks twice", () => {
    const { mux, children } = rig();
    mux.fromChild("fadester", { event: "getGlobalSettings", id: "a" });
    mux.fromChild("fadester", { event: "getGlobalSettings", id: "b" });
    mux.fromChild("vjster", { event: "getGlobalSettings", id: "c" });
    mux.fromHost({ event: "didReceiveGlobalSettings", id: "suite-global-settings", payload: { settings: stored } });
    expect(children.fadester.map((m) => m.id)).toEqual(["a", "b"]);
    expect(children.vjster.map((m) => m.id)).toEqual(["c"]);
  });

  it("does not tell a child the settings arrived when only the suite's own read was answered", () => {
    const { mux, children } = rig();
    mux.start();
    mux.fromHost({ event: "didReceiveGlobalSettings", id: "suite-global-settings", payload: { settings: stored } });
    expect(children.fadester).toEqual([]);
    expect(children.vjster).toEqual([]);
    mux.fromChild("fadester", { event: "getGlobalSettings", id: "late" });
    expect(children.fadester.map((m) => m.id)).toEqual(["late"]);
  });

  it("ignores a second answer to its own read once the settings are known and may have been saved since", () => {
    const { mux, host } = rig();
    mux.start();
    mux.fromHost({ event: "didReceiveGlobalSettings", id: "suite-global-settings", payload: { settings: stored } });
    mux.fromChild("vjster", { event: "setGlobalSettings", context: PLUGIN, payload: { port: 48190 } });
    host.length = 0;
    // The host answers the timer's second read with what it held before the save.
    mux.fromHost({ event: "didReceiveGlobalSettings", id: "suite-global-settings", payload: { settings: stored } });
    expect(mux.settings).toMatchObject({ vjster: { port: 48190 } });
    mux.fromChild("fadester", { event: "setGlobalSettings", context: PLUGIN, payload: { host: "h" } });
    expect(host[0].payload).toEqual({ host: "h", vjster: { port: 48190 } });
  });

  it("asks the host again each time it is told to, until the settings are known", () => {
    const { mux, host } = rig();
    mux.start();
    mux.start();
    expect(host.filter((m) => m.event === "getGlobalSettings")).toHaveLength(2);
    mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: stored } });
    mux.start();
    expect(host.filter((m) => m.event === "getGlobalSettings")).toHaveLength(2);
  });

  it("does not take a settings-save message from a Fadester action", () => {
    const { mux, host, children } = rig();
    mux.fromHost({ event: "sendToPlugin", action: FADE, context: "c1", payload: { event: SUITE_GLOBAL_EVENT, settings: { port: 1 } } });
    expect(host).toEqual([]);
    expect(children.fadester).toHaveLength(1);
  });
});

describe("messages from a child", () => {
  it("never register a second time", () => {
    const { mux, host } = rig();
    mux.fromChild("vjster", { event: "registerPlugin", uuid: PLUGIN });
    expect(host).toEqual([]);
  });

  it("reach the host with VJster's action ids turned into the suite's", () => {
    const { mux, host } = rig();
    mux.fromChild("vjster", { event: "sendToPropertyInspector", action: "com.jbrick2070.vjster.speed", context: "c2", payload: { event: "status" } });
    mux.fromChild("vjster", { event: "setImage", context: "c2", payload: { image: "data:" } });
    mux.fromChild("fadester", { event: "switchToProfile", context: PLUGIN, device: "d", payload: { profile: "profiles/x" } });
    expect(host[0].action).toBe(SPEED);
    expect(host[1]).toEqual({ event: "setImage", context: "c2", payload: { image: "data:" } });
    expect(host[2]).toEqual({ event: "switchToProfile", context: PLUGIN, device: "d", payload: { profile: "profiles/x" } });
  });
});

describe("a child that starts again", () => {
  it("is given the decks, the settings and its own keys and dials, not the other's", () => {
    const { mux } = rig();
    mux.fromHost({ event: "deviceDidConnect", device: "d1", deviceInfo: {} });
    mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: { host: "h", vjster: { port: 48160 } } } });
    mux.fromHost({ event: "willAppear", action: FADE, context: "c1", device: "d1", payload: {} });
    mux.fromHost({ event: "willAppear", action: SPEED, context: "c2", device: "d1", payload: {} });
    mux.fromHost({ event: "willAppear", action: SPEED, context: "c3", device: "d1", payload: {} });
    mux.fromHost({ event: "willDisappear", action: SPEED, context: "c3", device: "d1", payload: {} });
    expect(mux.replayFor("vjster").map((m) => `${m.event}:${m.context ?? ""}`)).toEqual(["deviceDidConnect:", "didReceiveGlobalSettings:", "willAppear:c2"]);
    expect(mux.replayFor("vjster")[2].action).toBe("com.jbrick2070.vjster.speed");
    expect(mux.replayFor("fadester").map((m) => `${m.event}:${m.context ?? ""}`)).toEqual(["deviceDidConnect:", "didReceiveGlobalSettings:", "willAppear:c1"]);
    mux.fromHost({ event: "deviceDidDisconnect", device: "d1" });
    expect(mux.replayFor("vjster").map((m) => m.event)).toEqual(["didReceiveGlobalSettings", "willAppear"]);
  });

  it("is told its settings page is open, after the key it belongs to, and only while it is open", () => {
    const shown = (messages: Message[]) => messages.map((m) => `${m.event}:${m.context ?? ""}`);
    const pages = (messages: Message[]) => shown(messages).filter((m) => m.startsWith("propertyInspector"));
    const { mux } = rig();
    mux.fromHost({ event: "willAppear", action: SPEED, context: "c2", device: "d1", payload: {} });
    mux.fromHost({ event: "willAppear", action: FADE, context: "c1", device: "d1", payload: {} });
    mux.fromHost({ event: "propertyInspectorDidAppear", action: SPEED, context: "c2", device: "d1" });
    const vjster = mux.replayFor("vjster");
    expect(shown(vjster)).toEqual(["willAppear:c2", "propertyInspectorDidAppear:c2"]);
    expect(vjster.at(-1)?.action).toBe("com.jbrick2070.vjster.speed");
    expect(pages(mux.replayFor("fadester"))).toEqual([]);
    // Closed: no page event is replayed.
    mux.fromHost({ event: "propertyInspectorDidDisappear", action: SPEED, context: "c2", device: "d1" });
    expect(pages(mux.replayFor("vjster"))).toEqual([]);
    // Its key went away while the page was open: not replayed, also after the key comes back.
    mux.fromHost({ event: "propertyInspectorDidAppear", action: SPEED, context: "c2", device: "d1" });
    mux.fromHost({ event: "willDisappear", action: SPEED, context: "c2", device: "d1", payload: {} });
    expect(pages(mux.replayFor("vjster"))).toEqual([]);
    mux.fromHost({ event: "willAppear", action: SPEED, context: "c2", device: "d1", payload: {} });
    expect(pages(mux.replayFor("vjster"))).toEqual([]);
    // A page opened on a Fadester key goes to Fadester only; a late "disappear" for another key's page leaves it open.
    mux.fromHost({ event: "propertyInspectorDidAppear", action: FADE, context: "c1", device: "d1" });
    mux.fromHost({ event: "propertyInspectorDidDisappear", action: SPEED, context: "c2", device: "d1" });
    expect(shown(mux.replayFor("fadester"))).toEqual(["willAppear:c1", "propertyInspectorDidAppear:c1"]);
    expect(pages(mux.replayFor("vjster"))).toEqual([]);
  });
});

describe("a child's own plugin id and its alerts", () => {
  it("is put back to the suite's id on plugin-level messages", () => {
    const host: Message[] = [];
    const mux = new SuiteMux({ pluginUuid: PLUGIN, vjsterActions: VJSTER_ACTIONS, namespace: VJSTER_NAMESPACE, childUuids: { fadester: "suite-f", vjster: "suite-v" }, toHost: (m) => host.push(m), toChild: () => undefined });
    mux.fromChild("fadester", { event: "switchToProfile", context: "suite-f", device: "d", payload: { profile: "p" } });
    mux.fromChild("vjster", { event: "logMessage", payload: { message: "x" } });
    mux.fromChild("vjster", { event: "setImage", context: "suite-f", payload: {} }); // another child's id on a key is left alone
    expect(host[0].context).toBe(PLUGIN);
    expect(host[1]).toEqual({ event: "logMessage", payload: { message: "x" } });
    expect(host[2].context).toBe("suite-f");
  });

  it("shows an alert on every key and dial of a child that cannot be started again, and on no other", () => {
    const { mux, host } = rig();
    mux.fromHost({ event: "willAppear", action: SPEED, context: "c2" });
    mux.fromHost({ event: "willAppear", action: FADE, context: "c1" });
    mux.showAlertsFor("vjster");
    expect(host).toEqual([{ event: "showAlert", context: "c2" }]);
  });

  it("gives a restarted child the key's settings as they are now, whoever changed them", () => {
    const { mux } = rig();
    mux.fromHost({ event: "willAppear", action: SPEED, context: "c2", payload: { settings: { step: 0.1 }, controller: "Encoder" } });
    mux.fromHost({ event: "didReceiveSettings", action: SPEED, context: "c2", payload: { settings: { step: 0.25 } } });
    expect((mux.replayFor("vjster")[0].payload as { settings: unknown; controller: unknown })).toEqual({ settings: { step: 0.25 }, controller: "Encoder" });
    mux.fromChild("vjster", { event: "setSettings", context: "c2", payload: { step: 0.5 } });
    expect((mux.replayFor("vjster")[0].payload as { settings: unknown }).settings).toEqual({ step: 0.5 });
  });
});

describe("the launch line", () => {
  const info = JSON.stringify({ application: { language: "en" } });
  it("reads what Stream Deck and OpenDeck pass", () => {
    expect(parseLaunchArgs(["-port", "28196", "-pluginUUID", PLUGIN, "-registerEvent", "registerPlugin", "-info", info])).toEqual({ port: 28196, uuid: PLUGIN, registerEvent: "registerPlugin", info });
  });
  it("names what is missing or wrong", () => {
    expect(() => parseLaunchArgs([])).toThrow(/-port/);
    expect(() => parseLaunchArgs(["-port", "0", "-pluginUUID", "x", "-registerEvent", "r", "-info", "{}"])).toThrow(/not a port/);
    expect(() => parseLaunchArgs(["-port", "9", "-registerEvent", "r", "-info", "{}"])).toThrow(/-pluginUUID/);
  });
  it("knows a child's registration from anything else on its port, without throwing", () => {
    for (const message of [null, 7, "x", []]) expect(registersChild(message, "u")).toBe(false);
    expect(registersChild({ event: "registerPlugin", uuid: "other" }, "u")).toBe(false);
    expect(registersChild({ event: "x", uuid: "u" }, "u")).toBe(false);
    // No uuid given out yet: nothing registers, not even a message carrying an empty one.
    expect(registersChild({ event: "registerPlugin", uuid: "u" }, "")).toBe(false);
    expect(registersChild({ event: "registerPlugin", uuid: "" }, "")).toBe(false);
    expect(registersChild({ event: "registerPlugin", uuid: "u" }, "u")).toBe(true);
  });
  it("gives each child a line that ends it when the suite is gone", () => {
    expect(WATCHDOG).toContain("SUITE_PARENT_PID");
    expect(WATCHDOG).toContain("process.exit(0)");
    expect(() => new Function(WATCHDOG.replace("setInterval", "(()=>{})"))).not.toThrow();
  });
});

describe("the VJster port reaches Fadester's setup checklist (runtime path)", () => {
  it("goes from the suite through Fadester's settings store to vjsterPortFrom, and Fadester's saves never store it", async () => {
    const { mux, children } = rig();
    // Fadester's store, wired to the suite as plugin.ts wires it to Stream Deck (reads and writes go through the mux).
    const settingsFor = (m: Message) => (m.payload as { settings: Record<string, unknown> }).settings;
    const store = new GlobalSettingsStore({
      getGlobalSettings: async () => settingsFor(children.fadester.filter((m) => m.event === "didReceiveGlobalSettings").at(-1)!) as never,
      setGlobalSettings: async (settings) => void mux.fromChild("fadester", { event: "setGlobalSettings", context: PLUGIN, payload: settings })
    }, 50);
    mux.fromHost({ event: "didReceiveGlobalSettings", payload: { settings: { host: "127.0.0.1", port: 4455, vjster: { port: 48151, obsToken: "t" } } } });
    await store.start();
    expect(vjsterPortFrom(store.snapshot())).toBe(48151);
    // VJster moves its port: the news reaches the store (plugin.ts onDidReceiveGlobalSettings calls replace).
    mux.fromChild("vjster", { event: "setGlobalSettings", context: PLUGIN, payload: { port: 48152, obsToken: "t" } });
    store.replace(settingsFor(children.fadester.at(-1)!) as never);
    expect(vjsterPortFrom(store.snapshot())).toBe(48152);
    // A Fadester save carries the hint it was shown; the suite stores Fadester's keys and VJster's part only.
    await store.patch({ host: "10.0.0.4" });
    expect(mux.settings).toEqual({ host: "10.0.0.4", port: 4455, vjster: { port: 48152, obsToken: "t" } });
  });
});
