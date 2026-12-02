// SPDX-License-Identifier: GPL-2.0-or-later
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

// A small DOM model executes the shipped inspector script, including delayed
// callbacks and bubbling form events. It needs no browser or OBS process.
class Element {
  id = "";
  type = "";
  className = "";
  htmlFor = "";
  checked = false;
  disabled = false;
  selected = false;
  open = true;
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  attributes: Record<string, string> = {};
  checkbox?: Element;
  parent?: Element;
  children: Element[] = [];
  listeners = new Map<string, Array<() => void>>();
  private text = "";
  private rawValue = "";

  constructor(public tag: string) {}
  appendChild(child: Element): Element {
    child.parent = this;
    this.children.push(child);
    return child;
  }
  set innerHTML(_value: string) { this.children = []; this.text = ""; }
  set textContent(value: string) { this.text = value; this.children = []; }
  get textContent(): string { return this.text + this.children.map((x) => x.textContent).join(""); }
  get options(): Element[] { return this.descendants().filter((x) => x.tag === "option"); }
  get value(): string {
    return this.tag === "select"
      ? (this.options.find((x) => x.selected) ?? this.options[0])?.value ?? ""
      : this.rawValue;
  }
  set value(value: string) {
    this.rawValue = String(value);
    if (this.tag === "select") this.options.forEach((x) => { x.selected = x.value === this.rawValue; });
  }
  descendants(): Element[] { return this.children.flatMap((x) => [x, ...x.descendants()]); }
  contains(other: Element | null): boolean { return other === this || (other !== null && this.descendants().includes(other)); }
  addEventListener(type: string, fn: () => void): void {
    this.listeners.set(type, [...this.listeners.get(type) ?? [], fn]);
  }
  setAttribute(name: string, value: string): void { this.attributes[name] = value; }
  fire(type: string): void {
    for (const fn of this.listeners.get(type) ?? []) fn();
    if (type === "input" || type === "change") this.parent?.fire(type);
  }
}

type RecordValue = Record<string, any>;
const overview = {
  filter_hosts: [{ source: "A", filter_count: 1 }, { source: "B", filter_count: 1 }],
  scenes: [], audio_sources: []
};
function detail(source: string): RecordValue {
  return { filters: [{ name: `${source} Filter`, enabled: true, properties: [
    { name: "amount", label: "Amount", min: 0, max: 100, suffix: "%", current: 40 }
  ] }] };
}
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  return { promise: new Promise<T>((r) => { resolve = r; }), resolve: (value) => resolve(value) };
}
async function flush(): Promise<void> { await Promise.resolve(); await Promise.resolve(); }

function harness() {
  const root = new Element("body");
  const add = (id: string, tag = "div", parent = root): Element => {
    const el = new Element(tag); el.id = id; parent.appendChild(el); return el;
  };
  const editor = add("assign-editor", "details");
  add("assign-mode", "select", editor);
  add("assign-fields", "div", editor);
  add("assign-result", "div", editor);
  add("assign-draft", "div", editor);
  add("assign-apply", "button", editor);
  add("assign-refresh", "button", editor);
  add("assign-discard", "button", editor);
  add("assign-sentence");
  add("ctrl-status");
  add("conn-host", "input").value = "127.0.0.1";
  add("conn-port", "input").value = "4455";
  add("conn-password", "input");
  add("conn-test-btn", "button");
  add("conn-use-obs", "button", add("conn-use-obs-row"));
  const document = {
    activeElement: null as Element | null,
    createElement: (tag: string) => new Element(tag),
    getElementById: (id: string) => root.descendants().find((x) => x.id === id) ?? null
  };
  const window: RecordValue = {};
  const source = readFileSync("io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/pi-common.js", "utf8");
  const instrumented = source.replace(/\}\)\(\);\s*$/, `
    window.testApi = { renderModeFields, collectSetSlotFields, validateFields, refreshCatalog,
      refreshEditor, bindEditor, updateControllerPanel, markEditorDirty,
      applyState, applySlotValue, resetEditorContext,
      configure(state, slot, catalog) { lastState = state; currentSettings = { slot }; overviewCatalog = catalog; },
      requestWith(fn) { request = fn; },
      realRequest: request,
      answer(reply) { const take = pendingReplies.get(reply.requestId); if (take && take(reply) !== false) pendingReplies.delete(reply.requestId); },
      bindConnectionPanel, sendWith(fn) { send = fn; },
      timersWith(fn) { setTimeout = fn; },
      isDirty() { return editorDirty; }
    };
  })();`);
  // The inspector loads ui/i18n.js before pi-common.js, as the pages do.
  const i18n = readFileSync("io.github.jbrick2070.fadester-for-obs.sdPlugin/ui/i18n.js", "utf8");
  runInNewContext(`${i18n}
${instrumented}`, { window, document, setTimeout, clearTimeout });
  const state: RecordValue = {
    status: { kind: "connected" }, connection: { host: "127.0.0.1", port: 4455 }, capabilities: { catalog: true },
    profile: { slug: "apc40mk2" }, device: {}, studioMode: true,
    knownProfiles: [{ slug: "apc40mk2", displayName: "APC40", tierLabel: "Verified" },
      { slug: "midimix", displayName: "MIDImix", tierLabel: "Beta" }],
    targetModes: [{ id: "filter_param", label: "Filter setting" }], curves: [],
    slots: ["fx_1", "fx_2"].map((id) => ({
      id, enabled: true, target_mode: "filter_param", source_a: "A",
      filter_name: "A Filter", filter_prop: "amount", from_val: 10, to_val: 80,
      bypass_at_zero: true, cal_min: 0, cal_max: 127
    }))
  };
  const api = window.testApi;
  api.configure(state, "fx_1", overview);
  api.requestWith(async (msg: RecordValue) => ({ data: msg.source ? detail(msg.source) : overview }));
  api.bindEditor();
  api.refreshEditor(state);
  const el = (id: string): Element => {
    const found = document.getElementById(id);
    if (!found) throw new Error(`Missing test element '${id}'.`);
    return found;
  };
  const change = (id: string, value: string): void => { el(id).value = value; el(id).fire("input"); el(id).fire("change"); };
  return { api, state, el, change, document };
}

describe("Property Inspector DOM behavior", () => {
  it("preserves a single entered bound and sends explicit full-range values", async () => {
    const h = harness(); await flush();
    h.change("af-from", "25"); h.change("af-to", "");
    let fields = h.api.collectSetSlotFields("filter_param");
    expect(fields.from_val).toBe(25);
    expect(fields).not.toHaveProperty("to_val");
    expect(h.api.validateFields("filter_param", fields)).toBe("");
    h.el("af-full-range").fire("click");
    fields = h.api.collectSetSlotFields("filter_param");
    expect(fields).toMatchObject({ from_val: 0, to_val: 100 });
    expect(h.el("af-range-hint").textContent).toContain("Blank bounds keep the existing range");
  });

  it("ignores obsolete source responses and displays catalog errors beside the picker", async () => {
    const h = harness();
    const a = deferred<RecordValue>(); const b = deferred<RecordValue>();
    h.api.requestWith((msg: RecordValue) => msg.source === "A" ? a.promise : b.promise);
    h.api.renderModeFields("filter_param");
    h.change("af-source-a", "B");
    b.resolve({ data: detail("B") }); await flush();
    a.resolve({ data: detail("A") }); await flush();
    expect(h.el("af-filter").options.map((x) => x.value)).toEqual(["", "B Filter"]);
    h.api.requestWith(async () => ({ error: "No reply from the plugin after 6 s." }));
    h.change("af-source-a", "A"); await flush();
    expect(h.el("af-catalog-error").textContent).toBe("No reply from the plugin after 6 s.");
    expect(h.el("af-filter").options.map((x) => x.value)).toEqual(["", "B Filter"]);
  });

  it("retains edits when a delayed overview arrives and when lists refresh", async () => {
    const h = harness(); await flush();
    const reply = deferred<RecordValue>();
    h.api.requestWith((msg: RecordValue) => msg.source ? Promise.resolve({ data: detail(msg.source) }) : reply.promise);
    const pending = h.api.refreshCatalog(true);
    h.change("af-from", "27");
    reply.resolve({ data: overview }); await pending; await flush();
    expect(h.el("af-from").value).toBe("27");
    expect(h.api.isDirty()).toBe(true);
    h.api.applyState(h.state);
    expect(h.el("af-from").value).toBe("27");
  });

  it("does not clear newer edits or a different slot draft on delayed apply replies", async () => {
    const h = harness(); await flush();
    const reply = deferred<RecordValue>(); h.api.requestWith(() => reply.promise);
    h.change("af-from", "25"); h.el("assign-apply").fire("click");
    h.change("af-from", "30");
    reply.resolve({ ok: true, label: "Applied earlier value" }); await flush();
    expect(h.el("af-from").value).toBe("30");
    expect(h.api.isDirty()).toBe(true);
    const oldReply = deferred<RecordValue>(); h.api.requestWith(() => oldReply.promise);
    h.el("assign-apply").fire("click");
    h.api.configure(h.state, "fx_2", overview); h.api.resetEditorContext(); h.api.refreshEditor(h.state);
    h.change("af-from", "45");
    oldReply.resolve({ ok: true, label: "Wrong slot" }); await flush();
    expect(h.el("af-from").value).toBe("45");
    expect(h.el("assign-result").textContent).not.toContain("Wrong slot");
    expect(h.api.isDirty()).toBe(true);
  });

  it("takes only its own answer: an id no other page uses, and an answer of the kind it asked for (C-07)", async () => {
    const h = harness(); await flush();
    const other = harness(); await flush();
    const sent: RecordValue[] = [];
    h.api.sendWith((message: RecordValue) => { sent.push(message.payload ?? message); });
    const otherSent: RecordValue[] = [];
    other.api.sendWith((message: RecordValue) => { otherSent.push(message.payload ?? message); });
    let got: RecordValue | undefined;
    void h.api.realRequest({ event: "getCatalog", source: "A" }).then((reply: RecordValue) => { got = reply; });
    void other.api.realRequest({ event: "getCatalog", source: "A" });
    const id = sent.at(-1)!.requestId as string;
    // Two pages both count from 1, and still never share an id.
    expect(id).toMatch(/^pi_[a-z0-9]+_1$/);
    expect(otherSent.at(-1)!.requestId).not.toBe(id);
    // A late answer to the other page's request does nothing here.
    h.api.answer({ event: "catalog", requestId: otherSent.at(-1)!.requestId, data: { sources: [] } }); await flush();
    expect(got).toBeUndefined();
    // An answer with our id but of another kind (a late setSlotResult) is not the catalog we asked for.
    h.api.answer({ event: "setSlotResult", requestId: id, ok: true }); await flush();
    expect(got).toBeUndefined();
    h.api.answer({ event: "catalog", requestId: id, data: { sources: ["A"] } }); await flush();
    expect(got).toMatchObject({ event: "catalog", data: { sources: ["A"] } });
  });

  it("refreshes the live sentence without replacing an unsaved field", async () => {
    const h = harness(); await flush();
    h.change("af-from", "29");
    const field = h.el("af-from");
    h.api.applySlotValue({ slot: "fx_1", value: 0.63, display_value: "63 %" });
    expect(h.el("assign-sentence").textContent).toContain("now 63 %");
    expect(h.el("af-from")).toBe(field);
    expect(field.value).toBe("29");
    expect(h.api.isDirty()).toBe(true);
  });

  it("sends only enabled for an unchanged unavailable binding and labels the checkbox input", async () => {
    const h = harness(); await flush();
    h.el("af-enabled").checkbox!.checked = false;
    expect(h.api.collectSetSlotFields("filter_param")).toEqual({ enabled: false });
    expect(h.api.validateFields("filter_param", { enabled: false })).toBe("");
    const row = h.el("af-bypass").parent!;
    expect(row.children[0].htmlFor).toBe(h.el("af-bypass").checkbox!.id);
    expect(h.api.validateFields("filter_param", { cal_min: 127, cal_max: 0 })).toBe("Calibration maximum must be greater than minimum.");
  });

  it("preserves a disabled slot when changing its target mode", async () => {
    const h = harness(); await flush();
    const disabled = structuredClone(h.state);
    disabled.slots[0].enabled = false;
    h.api.configure(disabled, "fx_1", overview);
    h.api.resetEditorContext();
    h.api.refreshEditor(disabled); await flush();
    h.api.renderModeFields("unassigned");
    expect(h.el("af-enabled").checkbox!.checked).toBe(false);
    expect(h.api.collectSetSlotFields("unassigned")).toEqual({ target_mode: "unassigned", enabled: false });
  });

  it("can disable an existing filter while its overview is missing or fails to load", async () => {
    const h = harness(); await flush();
    const reply = deferred<RecordValue>();
    h.api.configure(h.state, "fx_1", null);
    h.api.requestWith(() => reply.promise);
    h.api.refreshEditor(h.state);
    expect(h.document.getElementById("af-filter")).toBeNull();
    h.el("af-enabled").checkbox!.checked = false;
    h.el("af-enabled").checkbox!.fire("input");
    expect(h.api.collectSetSlotFields("filter_param")).toEqual({ enabled: false });
    reply.resolve({ error: "OBS did not return a catalog." }); await flush();
    expect(h.api.collectSetSlotFields("filter_param")).toEqual({ enabled: false });
    expect(h.api.validateFields("filter_param", { enabled: false })).toBe("");
    expect(h.el("assign-result").textContent).toBe("OBS did not return a catalog.");
    expect(h.el("assign-result").attributes).toMatchObject({ role: "status", "aria-live": "polite" });
  });

  it("does not resend calibration widened elsewhere during an unrelated range edit", async () => {
    const h = harness(); await flush();
    h.change("af-from", "25");
    const widened = structuredClone(h.state);
    widened.slots[0].cal_max = 16383;
    h.api.applyState(widened);
    expect(h.el("af-cal-max").value).toBe("127");
    expect(h.api.collectSetSlotFields("filter_param")).toEqual({ from_val: 25 });
    expect(h.el("assign-apply").disabled).toBe(false);
    const rebound = structuredClone(widened);
    rebound.slots[0].source_a = "B";
    h.api.applyState(rebound);
    expect(h.el("assign-apply").disabled).toBe(true);
    expect(h.el("assign-result").textContent).toContain("assignment changed on another surface");
    expect(h.el("af-from").value).toBe("25");
  });

  it("invalidates cached catalogs and old replies on endpoint switches and reconnects", async () => {
    const h = harness(); await flush();
    h.change("af-from", "27");
    const oldReply = deferred<RecordValue>();
    h.api.requestWith(() => oldReply.promise);
    const oldRefresh = h.api.refreshCatalog(true);
    const calls: RecordValue[] = [];
    const newOverview = { ...overview, filter_hosts: [{ source: "A", filter_count: 1 }] };
    h.api.requestWith(async (msg: RecordValue) => {
      calls.push(msg);
      return { data: msg.source ? detail("New server") : newOverview };
    });
    const next = structuredClone(h.state); next.connection.port = 4456;
    h.api.applyState(next); await flush(); await flush();
    expect(calls.filter((x) => !x.source)).toHaveLength(1);
    expect(calls.filter((x) => x.source === "A")).toHaveLength(1);
    expect(h.el("af-filter").options.map((x) => x.value)).toContain("New server Filter");
    expect(h.el("af-from").value).toBe("27");
    oldReply.resolve({ data: overview }); await oldRefresh; await flush();
    expect(h.el("af-filter").options.map((x) => x.value)).toContain("New server Filter");
    const offline = structuredClone(next); offline.status.kind = "disconnected";
    h.api.applyState(offline); await flush();
    expect(calls.filter((x) => !x.source)).toHaveLength(1);
    h.api.applyState(next); await flush(); await flush();
    expect(calls.filter((x) => !x.source)).toHaveLength(2);
    expect(calls.filter((x) => x.source === "A")).toHaveLength(2);
  });

  // C-02: typing in the password field and deleting it again fires no change event (the value is as at focus), and
  // the pending "password was typed" then cleared the stored password on the next host or port save.
  it("never sends an empty password with a host or port save, and still sends a typed one", async () => {
    const h = harness(); await flush();
    const sent: RecordValue[] = [];
    h.api.sendWith((message: RecordValue) => { sent.push(message.payload ?? message); });
    h.api.bindConnectionPanel();
    const password = h.el("conn-password");
    password.value = "x"; password.fire("input");
    password.value = ""; password.fire("input");
    h.el("conn-port").value = "4456"; h.el("conn-port").fire("change");
    expect(sent.at(-1)).toEqual({ event: "updateGlobalSettings", host: "127.0.0.1", port: 4456 });
    h.el("conn-test-btn").fire("click");
    expect(sent.filter((x) => x.event === "updateGlobalSettings").every((x) => !("password" in x))).toBe(true);
    password.value = "secret"; password.fire("input"); password.fire("change");
    expect(sent.at(-1)).toEqual({ event: "updateGlobalSettings", host: "127.0.0.1", port: 4456, password: "secret" });
    // Sent once: the next save does not repeat it.
    h.el("conn-host").value = "10.0.0.5"; h.el("conn-host").fire("change");
    expect(sent.at(-1)).toEqual({ event: "updateGlobalSettings", host: "10.0.0.5", port: 4456 });
  });

  // QA-A05: an emptied password box is "no change", so the Midi Fadester pages need the explicit way back too.
  it("offers Use OBS's own password while a typed password is stored for OBS on this computer, and asks the plugin", async () => {
    const h = harness(); await flush();
    const sent: RecordValue[] = [];
    h.api.sendWith((message: RecordValue) => { sent.push(message.payload ?? message); });
    h.api.bindConnectionPanel();
    const row = h.el("conn-use-obs-row");
    const state = (connection: RecordValue): RecordValue => ({ ...h.state, connection });
    h.api.applyState(state({ host: "127.0.0.1", port: 4455, passwordSet: false, local: true, obsSaved: true }));
    expect(row.style.display).toBe("none");
    h.api.applyState(state({ host: "127.0.0.1", port: 4455, passwordSet: true, local: true, obsSaved: false }));
    expect(row.style.display).toBe("");
    // The plugin decides what is this computer (isLoopbackObsHost: all of 127.0.0.0/8), not the page.
    h.api.applyState(state({ host: "127.0.0.2", port: 4455, passwordSet: true, local: true, obsSaved: false }));
    expect(row.style.display).toBe("");
    // OBS on another computer has no saved password to go back to.
    h.api.applyState(state({ host: "10.0.0.5", port: 4455, passwordSet: true, local: false, obsSaved: false }));
    expect(row.style.display).toBe("none");
    h.el("conn-password").value = "typed"; h.el("conn-password").fire("input");
    h.el("conn-use-obs").fire("click");
    expect(sent.at(-1)).toEqual({ event: "useObsPassword" });
    expect(h.el("conn-password").value).toBe("");
    // The half-typed password is not sent with the next host or port save.
    h.el("conn-port").value = "4456"; h.el("conn-port").fire("change");
    expect(sent.at(-1)).toEqual({ event: "updateGlobalSettings", host: "10.0.0.5", port: 4456 });
  });

  // Review 2026-11-27 #13: a state message redrew the slot's fields under an open, unpicked menu, which closed it.
  it("does not redraw a slot field the operator is in; redraws once they leave it", async () => {
    const h = harness(); await flush();
    const menu = h.el("af-source-a");
    expect(menu.tag).toBe("select");
    h.document.activeElement = menu; // the operator opened the menu and has not picked yet
    h.api.applyState(structuredClone(h.state)); await flush();
    expect(h.el("af-source-a")).toBe(menu);
    // A catalog answer arriving meanwhile waits too.
    await h.api.refreshCatalog(true); await flush();
    expect(h.el("af-source-a")).toBe(menu);
    // A change made elsewhere meanwhile is drawn once the operator leaves the fields.
    const moved = structuredClone(h.state); moved.slots[0].to_val = 55;
    h.api.applyState(moved); await flush();
    expect(h.el("af-source-a")).toBe(menu);
    h.document.activeElement = null;
    h.el("assign-fields").fire("focusout");
    await new Promise((resolve) => setTimeout(resolve, 5)); await flush();
    expect(h.el("af-source-a")).not.toBe(menu);
    expect(h.el("af-to").value).toBe("55");
    // Out of the fields, a state message redraws them as before.
    const redrawn = h.el("af-source-a");
    h.api.applyState(structuredClone(moved)); await flush();
    expect(h.el("af-source-a")).not.toBe(redrawn);
  });

  // C-01: every state message redraws an open, unedited editor, and the plugin answers a failed getCatalog with two
  // more state messages. Without a memory of the failure the requests doubled each round.
  it("asks once for a source's filters when the request fails, however many state messages follow", async () => {
    const h = harness(); await flush();
    const gone = structuredClone(h.state);
    gone.slots[0].source_a = "Gone";
    const calls: RecordValue[] = [];
    h.api.requestWith(async (msg: RecordValue) => {
      calls.push(msg);
      return msg.source === "Gone" ? { error: "Source not found." } : { data: msg.source ? detail(msg.source) : overview };
    });
    h.api.configure(gone, "fx_1", overview);
    h.api.resetEditorContext();
    h.api.refreshEditor(gone); await flush();
    expect(h.el("af-source-a").value).toBe("Gone");
    expect(h.el("af-catalog-error").textContent).toBe("Source not found.");
    // The two state messages the failure causes, then two more for each of those, as the plugin would send them.
    for (let round = 0; round < 6; round += 1) { h.api.applyState(structuredClone(gone)); await flush(); }
    expect(calls.filter((x) => x.source === "Gone")).toHaveLength(1);
    expect(h.el("af-catalog-error").textContent).toBe("Source not found.");
    // Refresh is the operator asking again: once.
    h.el("assign-refresh").fire("click"); await flush(); await flush();
    expect(calls.filter((x) => x.source === "Gone")).toHaveLength(2);
    for (let round = 0; round < 3; round += 1) { h.api.applyState(structuredClone(gone)); await flush(); }
    expect(calls.filter((x) => x.source === "Gone")).toHaveLength(2);
    // A change of connection starts again too, and a source that answers is asked once and then kept.
    const next = structuredClone(gone); next.connection.port = 4456;
    h.api.applyState(next); await flush(); await flush();
    expect(calls.filter((x) => x.source === "Gone")).toHaveLength(3);
  });

  // QA-05: a request that timed out says nothing about the source; only an error answer is remembered.
  it("asks again after a request that got no answer, for a source and for the overview, and not in a flood", async () => {
    const h = harness(); await flush();
    const timers: Array<() => void> = [];
    h.api.timersWith((fn: () => void) => { timers.push(fn); return timers.length; });
    const busy = structuredClone(h.state);
    busy.slots[0].source_a = "B"; busy.slots[0].filter_name = "B Filter";
    const calls: RecordValue[] = [];
    let answering = false;
    h.api.requestWith(async (msg: RecordValue) => {
      calls.push(msg);
      if (!answering) return { error: "No reply from the plugin after 6 s.", noReply: true };
      return { data: msg.source ? detail(msg.source) : overview };
    });
    h.api.configure(busy, "fx_1", overview);
    h.api.resetEditorContext();
    h.api.refreshEditor(busy); await flush();
    expect(calls.filter((x) => x.source === "B")).toHaveLength(1);
    expect(h.el("af-catalog-error").textContent).toBe("No reply from the plugin after 6 s.");
    // One retry is waiting, however many requests time out before it runs.
    expect(timers).toHaveLength(1);
    // OBS answers again: the retry (or the next state message) fills the list, and it is then kept.
    answering = true;
    timers.shift()!(); await flush(); await flush();
    expect(calls.filter((x) => x.source === "B")).toHaveLength(2);
    expect(h.el("af-filter").options.map((x) => x.value)).toEqual(["", "B Filter"]);
    expect(h.el("af-catalog-error").textContent).toBe("");
    for (let round = 0; round < 3; round += 1) { h.api.applyState(structuredClone(busy)); await flush(); }
    expect(calls.filter((x) => x.source === "B")).toHaveLength(2);
    expect(timers).toHaveLength(0);
    // The overview the same way.
    answering = false;
    h.api.configure(busy, "fx_1", null);
    h.api.refreshEditor(busy); await flush(); await flush();
    expect(calls.filter((x) => !x.source)).toHaveLength(1);
    expect(timers).toHaveLength(1);
    answering = true;
    h.api.applyState(structuredClone(busy)); await flush(); await flush();
    expect(calls.filter((x) => !x.source)).toHaveLength(2);
    expect(h.el("af-filter").options.map((x) => x.value)).toEqual(["", "B Filter"]);
  });

  it("stops asking by itself after three tries while nothing answers, and starts again with any answer", async () => {
    const h = harness(); await flush();
    const timers: Array<() => void> = [];
    h.api.timersWith((fn: () => void) => { timers.push(fn); return timers.length; });
    const busy = structuredClone(h.state);
    busy.slots[0].source_a = "B"; busy.slots[0].filter_name = "B Filter";
    const calls: RecordValue[] = [];
    let answering = false;
    h.api.requestWith(async (msg: RecordValue) => {
      calls.push(msg);
      return answering ? { data: msg.source ? detail(msg.source) : overview } : { error: "No reply from the plugin after 6 s.", noReply: true };
    });
    h.api.configure(busy, "fx_1", overview);
    h.api.resetEditorContext();
    h.api.refreshEditor(busy); await flush();
    // The first ask and three retries, each armed by the one before; then silence.
    for (let retry = 1; retry <= 3; retry += 1) {
      expect(timers).toHaveLength(1);
      timers.shift()!(); await flush(); await flush();
      expect(calls.filter((x) => x.source === "B")).toHaveLength(1 + retry);
    }
    expect(timers).toHaveLength(0);
    // A state message still asks (the operator's OBS may be back), and an answer gives the retries back.
    answering = true;
    h.api.applyState(structuredClone(busy)); await flush(); await flush();
    expect(calls.filter((x) => x.source === "B")).toHaveLength(5);
    expect(h.el("af-filter").options.map((x) => x.value)).toEqual(["", "B Filter"]);
    answering = false;
    h.el("assign-refresh").fire("click"); await flush(); await flush();
    expect(timers).toHaveLength(1);
  });

  it("does not send a second request for a source while the first is unanswered", async () => {
    const h = harness(); await flush();
    const other = structuredClone(h.state);
    other.slots[0].source_a = "B"; other.slots[0].filter_name = "B Filter";
    const reply = deferred<RecordValue>();
    const calls: RecordValue[] = [];
    h.api.requestWith((msg: RecordValue) => { calls.push(msg); return msg.source ? reply.promise : Promise.resolve({ data: overview }); });
    h.api.configure(other, "fx_1", overview);
    h.api.resetEditorContext();
    h.api.refreshEditor(other);
    for (let round = 0; round < 5; round += 1) { h.api.applyState(structuredClone(other)); await flush(); }
    expect(calls.filter((x) => x.source === "B")).toHaveLength(1);
    reply.resolve({ data: detail("B") }); await flush(); await flush();
    expect(h.el("af-filter").options.map((x) => x.value)).toEqual(["", "B Filter"]);
    h.api.applyState(structuredClone(other)); await flush();
    expect(calls.filter((x) => x.source === "B")).toHaveLength(1);
  });

  it("asks once for the overview when it fails or is still on its way", async () => {
    const h = harness(); await flush();
    const reply = deferred<RecordValue>();
    const calls: RecordValue[] = [];
    h.api.configure(h.state, "fx_1", null);
    h.api.requestWith((msg: RecordValue) => { calls.push(msg); return reply.promise; });
    h.api.refreshEditor(h.state);
    for (let round = 0; round < 4; round += 1) { h.api.applyState(structuredClone(h.state)); await flush(); }
    expect(calls).toHaveLength(1);
    reply.resolve({ error: "OBS did not return a catalog." }); await flush(); await flush();
    for (let round = 0; round < 4; round += 1) { h.api.applyState(structuredClone(h.state)); await flush(); }
    expect(calls).toHaveLength(1);
    expect(h.el("assign-result").textContent).toBe("OBS did not return a catalog.");
    h.api.requestWith(async (msg: RecordValue) => { calls.push(msg); return { data: msg.source ? detail(msg.source) : overview }; });
    h.el("assign-refresh").fire("click"); await flush(); await flush();
    expect(calls.filter((x) => !x.source)).toHaveLength(2);
    expect(h.el("af-filter").options.map((x) => x.value)).toEqual(["", "A Filter"]);
  });
});
