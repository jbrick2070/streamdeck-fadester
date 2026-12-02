// SPDX-License-Identifier: GPL-2.0-or-later
// OBS's T-bar through Midi Fadester (its vendor requests `tbar_read`, `tbar_move`, `tbar_release`; Midi Fadester
// docs/SCRIPTING.md): the route chosen at sign-in when Midi Fadester 1.6.0 says it has them. Midi Fadester writes
// OBS's own slider on OBS's thread, so OBS as administrator, minimised, on another computer or with any transition
// selected all work, and nothing here starts a helper. The answers are read by one table (readTbarAnswer); a write
// whose answer is unclear is never sent again, and the next thing sent is a fenced read.
import { isObsNotReady, OBS_VENDOR_NOT_FOUND } from "../../packages/streamdeck-fadester-shared/src/obs/obs-vendor-client.js";
import {
  NATIVE_TBAR_MAX,
  NativeTbar,
  NativeTbarRefusal,
  NativeTbarUncertain,
  TbarEnd,
  nativeTick
} from "./native-tbar.js";

export const TBAR_VENDOR_NAME = "midi-fadester";
/** Turns the Midi Fadester route off for an emergency: every connection takes today's path, and no hello is sent. */
export const TBAR_VENDOR_ROUTE_ENABLED = true;
/** Time limits of one vendor call (design 5): a move or release 700 ms, a read or the hello 1000 ms. */
export const TBAR_VENDOR_MOVE_TIMEOUT_MS = 700;
export const TBAR_VENDOR_READ_TIMEOUT_MS = 1000;
/** The hello and the sign-in fence are each asked up to three times. */
export const TBAR_VENDOR_SIGN_IN_TRIES = 3;
/** A throw's name and Midi Fadester's `instance` are 1..64 characters. */
export const TBAR_NAME_MAX = 64;
/** OBS 33's release zones (OBSBasic_Transitions.cpp, T_BAR_CLAMP): Midi Fadester writes 1 or 1023 before it lets go. */
export const TBAR_RELEASE_TICK: Readonly<Record<TbarEnd, number>> = { take: NATIVE_TBAR_MAX, cancel: 1 };

/**
 * The eleven "nothing was written" answers (design section 2). Anything else on a move or a release — `tbar_unconfirmed`,
 * an empty or odd reply, an unknown code, no reply, a lost link — may have written.
 */
export const TBAR_NOTHING_WRITTEN_CODES: ReadonlySet<string> = new Set([
  "tbar_moved",
  "tbar_no_throw",
  "tbar_no_studio_mode",
  "tbar_no_slider",
  "tbar_busy",
  "tbar_no_start",
  "tbar_stale",
  "tbar_timeout",
  "shutting_down",
  "missing_parameter",
  "invalid_parameter"
]);
/** Answers that come from OBS's own thread: a fenced read answered with one of these (or ok) proves the fence. */
export const TBAR_OBS_THREAD_CODES: ReadonlySet<string> = new Set([
  "tbar_moved",
  "tbar_no_throw",
  "tbar_no_studio_mode",
  "tbar_no_slider",
  "tbar_busy",
  "tbar_no_start"
]);

/** One raw vendor call: resolves with Midi Fadester's reply as written, rejects with obs-websocket's error. */
export type TbarVendorCall = (requestType: string, requestData: Record<string, unknown>, timeoutMs: number) => Promise<Record<string, unknown>>;

/** What `tbar_read` says: the slider, the transition on OBS's output 0, the open throw's name and the fence counter. */
export interface TbarVendorRead {
  tick: number;
  position: number;
  active: boolean;
  cursor: number;
  /** The throw Midi Fadester has open, or "". */
  throwName: string;
  epoch: number;
}

/** Midi Fadester's *open*: a transition is running on output 0 and its cursor has not reached the end. */
export function tbarReadOpen(read: Pick<TbarVendorRead, "active" | "cursor">): boolean {
  return read.active && read.cursor < 1;
}

const isWhole = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);
const isTick = (value: unknown): value is number => isWhole(value) && value >= 0 && value <= NATIVE_TBAR_MAX;

/** A `tbar_read` reply that is ok and whole, or null. */
export function parseTbarRead(reply: Record<string, unknown>): TbarVendorRead | null {
  if (reply.ok !== true) return null;
  const { tick, epoch, active, cursor } = reply;
  const name = reply.throw;
  if (!isTick(tick) || !isWhole(epoch) || epoch < 0 || typeof active !== "boolean") return null;
  if (typeof cursor !== "number" || !Number.isFinite(cursor) || cursor < 0 || cursor > 1) return null;
  if (typeof name !== "string" || name.length > TBAR_NAME_MAX) return null;
  if (reply.max !== undefined && reply.max !== NATIVE_TBAR_MAX) return null;
  return { tick, position: tick / NATIVE_TBAR_MAX, active, cursor, throwName: name, epoch };
}

/**
 * Whether an ok answer to a move or release carries every field the contract gives a T-bar answer, well formed: a
 * whole `tick` 0..1023, `epoch`, `throw` (1..64 characters or ""), `active`, `cursor` 0..1. Anything less is unclear.
 */
export function tbarWriteAnswerWhole(reply: Record<string, unknown>): boolean {
  const { tick, epoch, active, cursor } = reply;
  const name = reply.throw;
  return reply.ok === true && isTick(tick) && isWhole(epoch) && epoch >= 0 && typeof active === "boolean" &&
    typeof cursor === "number" && Number.isFinite(cursor) && cursor >= 0 && cursor <= 1 &&
    typeof name === "string" && name.length <= TBAR_NAME_MAX;
}

/** Midi Fadester's error code, when the reply is a refusal. */
export function tbarErrorCode(reply: Record<string, unknown>): string {
  return reply.ok !== true && typeof reply.error_code === "string" ? reply.error_code : "";
}

/** Whether a fenced read was answered from OBS's thread: ok, or one of the refusals OBS's thread gives. */
export function tbarAnsweredFromObsThread(reply: Record<string, unknown>): boolean {
  if (parseTbarRead(reply)) return true;
  return TBAR_OBS_THREAD_CODES.has(tbarErrorCode(reply)) && isWhole(reply.epoch) && reply.epoch >= 0;
}

/** The outcome of the `presence` hello at sign-in, as the route table reads it (design 4.1). */
export type TbarHelloOutcome =
  | { kind: "reply"; data: Record<string, unknown> }
  | { kind: "error"; error: unknown };

/** Which way the T-bar goes on a connection: Midi Fadester, today's path, or off. */
export type TbarRoute = "vendor" | "today" | "off";

/**
 * obs-websocket's answer to CallVendorRequest for no such vendor or request (Midi Fadester missing, or older than 1.6.0):
 * 600 (ResourceNotFound) for both, "No vendor was found by that name." or "No request was found by that name.". Any other
 * code is not that answer (as the Companion's VendorTBar.NoSuchVendor).
 */
export function isTbarNoSuchVendor(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === OBS_VENDOR_NOT_FOUND;
}

/**
 * The route table (design 4.1) for an outcome that decides: a valid `tbar` and `instance` → Midi Fadester (after the
 * sign-in fence); "no such vendor / request", or `ok` with no `tbar` field at all → today's path; anything else → off.
 * A lost connection, a stopping app and NotReady decide nothing and are the caller's to pass up.
 */
export function tbarRouteForHello(outcome: TbarHelloOutcome): TbarRoute {
  if (outcome.kind === "error") return isTbarNoSuchVendor(outcome.error) ? "today" : "off";
  const data = outcome.data;
  if (data.ok !== true) return "off";
  if (!("tbar" in data)) return "today";
  const instance = data.instance;
  if (!isWhole(data.tbar) || data.tbar < 1) return "off";
  if (typeof instance !== "string" || instance.length === 0 || instance.length > TBAR_NAME_MAX) return "off";
  return "vendor";
}

/** A new throw name: a UUID, made by the app when it starts a throw from rest. */
export function newThrowName(): string {
  return globalThis.crypto.randomUUID();
}

/** Midi Fadester's refusal of a step, by the answer table: "not yours any more", a first move OBS did not start, or plain. */
function refusalFor(code: string, reply: Record<string, unknown>): NativeTbarRefusal {
  if (code === "tbar_moved") {
    const actual = isTick(reply.actual) ? reply.actual : undefined;
    return new NativeTbarRefusal(`T-bar moved${actual !== undefined ? `; actual ${actual}` : ""}`, "moved", actual, code);
  }
  if (code === "tbar_no_throw") return new NativeTbarRefusal("The throw is no longer open in OBS.", "moved", undefined, code);
  if (code === "tbar_no_start") return new NativeTbarRefusal("OBS did not start the transition.", "noStart", undefined, code);
  return new NativeTbarRefusal(`Midi Fadester refused the T-bar step (${code}).`, "step", undefined, code);
}

/**
 * OBS's T-bar through Midi Fadester. `Closed` (the T-bar off for this connection) refuses every call without sending
 * anything. `Uncertain` (after a move or release whose answer is unclear): the next thing sent is a fenced read, and
 * nothing else goes until one is answered from OBS's thread. One call at a time.
 */
export class NativeTbarVendor implements NativeTbar {
  private closed: boolean;
  private uncertain = false;
  /** The fence counter of the latest read; a move or release carries it. */
  private epoch: number | null;
  /** After `tbar_stale`: the next write reads first (in a later action; the stale step is never sent again). */
  private needsRead = false;
  private queue: Promise<unknown> = Promise.resolve();
  /** Whether a move or release was ever sent on this backend's connection. */
  private wroteAny = false;

  public constructor(
    private readonly call: TbarVendorCall,
    options: { closed?: boolean; epoch?: number | null; moveTimeoutMs?: number; readTimeoutMs?: number } = {}
  ) {
    this.closed = options.closed === true;
    this.epoch = options.epoch ?? null;
    this.moveTimeoutMs = options.moveTimeoutMs ?? TBAR_VENDOR_MOVE_TIMEOUT_MS;
    this.readTimeoutMs = options.readTimeoutMs ?? TBAR_VENDOR_READ_TIMEOUT_MS;
  }

  private readonly moveTimeoutMs: number;
  private readonly readTimeoutMs: number;

  public isClosed(): boolean {
    return this.closed;
  }

  public isUncertain(): boolean {
    return this.uncertain;
  }

  public currentEpoch(): number | null {
    return this.epoch;
  }

  /** True once a move or release has been sent on this connection (it may still be on its way when it closes). */
  public hasSentWrites(): boolean {
    return this.wroteAny;
  }

  public async read(): Promise<number> {
    return (await this.readState()).position;
  }

  /** `tbar_read`, fenced when asked or while Uncertain. A failed read is a refusal and never sets Uncertain. */
  public readState(fence = false): Promise<TbarVendorRead> {
    return this.serial(() => this.readNow(fence));
  }

  public async move(from: number, to: number, throwName?: string): Promise<number> {
    const expected = nativeTick(from);
    const desired = nativeTick(to);
    if (expected === desired) {
      // Read and compare, as the accessibility helper does: OBS parks its slider after a release.
      for (let attempt = 0; attempt < PARK_POLLS; attempt++) {
        if ((await this.readState()).tick === desired) return to;
        await new Promise((resolve) => setTimeout(resolve, PARK_POLL_MS));
      }
      throw new NativeTbarUncertain("OBS did not park its T-bar where expected.");
    }
    return this.serial(async () => {
      if (desired < 1) throw new NativeTbarRefusal("A move to 0 is a cancel: not sent.", "step");
      await this.readyToWrite(expected);
      const reply = await this.write("tbar_move", {
        epoch: this.epoch,
        throw: throwName ?? "",
        from: expected,
        to: desired
      }, (tick, answer) => tick === desired && answer.throw === throwName);
      return reply / NATIVE_TBAR_MAX;
    });
  }

  public async release(from: number, end: TbarEnd, throwName?: string): Promise<number> {
    const expected = nativeTick(from);
    return this.serial(async () => {
      if (expected < 1) throw new NativeTbarRefusal("A release from 0: not sent.", "step");
      if (end !== "take" && end !== "cancel") throw new NativeTbarRefusal("A release names take or cancel.", "step");
      await this.readyToWrite(expected);
      // Done only as OBS leaves it after a release: the slider parked at 0 and no throw of this name still open.
      const reply = await this.write("tbar_release", {
        epoch: this.epoch,
        throw: throwName ?? "",
        from: expected,
        end
      }, (tick, answer) => tick === 0 && answer.throw !== throwName);
      return reply / NATIVE_TBAR_MAX;
    });
  }

  public close(): void {
    this.closed = true;
  }

  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.queue.then(operation, operation);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async readNow(fence: boolean): Promise<TbarVendorRead> {
    if (this.closed) throw new NativeTbarRefusal("The T-bar is off for this connection.", "step");
    const fenced = fence || this.uncertain;
    let reply: Record<string, unknown>;
    try {
      reply = await this.call("tbar_read", fenced ? { fence: true } : {}, this.readTimeoutMs);
    } catch {
      throw new NativeTbarRefusal("Midi Fadester did not answer the T-bar read.", "step");
    }
    const read = parseTbarRead(reply);
    if (fenced && tbarAnsweredFromObsThread(reply)) {
      this.uncertain = false;
      this.needsRead = false;
      if (isWhole(reply.epoch) && reply.epoch >= 0) this.epoch = reply.epoch;
    } else if (read) {
      this.epoch = read.epoch;
      this.needsRead = false;
    }
    if (!read) {
      const code = tbarErrorCode(reply);
      throw new NativeTbarRefusal(`Midi Fadester could not read OBS's T-bar${code ? ` (${code})` : ""}.`, "step", undefined, code || undefined);
    }
    return read;
  }

  /** Before a write: closed refuses; Uncertain fences first and goes on only from `from`; a stale epoch reads first. */
  private async readyToWrite(expected: number): Promise<void> {
    if (this.closed) throw new NativeTbarRefusal("The T-bar is off for this connection.", "step");
    if (this.uncertain) {
      const read = await this.readNow(true);
      if (read.tick !== expected) {
        throw new NativeTbarRefusal("The T-bar is not where this step starts after an unclear write.", "step", read.tick);
      }
      return;
    }
    if (this.needsRead || this.epoch === null) await this.readNow(false);
  }

  /** One move or release, read by the answer table: done, a refusal (nothing written), or uncertain. */
  private async write(
    requestType: "tbar_move" | "tbar_release",
    data: Record<string, unknown>,
    tickIsRight: (tick: number, reply: Record<string, unknown>) => boolean
  ): Promise<number> {
    let reply: Record<string, unknown>;
    this.wroteAny = true;
    try {
      reply = await this.call(requestType, data, this.moveTimeoutMs);
    } catch (error) {
      // "No such vendor / request" wrote nothing; everything else (no answer, a lost link, NotReady) may have.
      if (isTbarNoSuchVendor(error)) throw new NativeTbarRefusal("Midi Fadester has no T-bar request.", "step");
      this.uncertain = true;
      throw new NativeTbarUncertain(isObsNotReady(error) ? "OBS was not ready for the T-bar step." : "The T-bar step got no answer.");
    }
    if (reply.ok === true) {
      const tick = reply.tick;
      if (tbarWriteAnswerWhole(reply) && isTick(tick) && tickIsRight(tick, reply)) return tick;
      this.uncertain = true;
      throw new NativeTbarUncertain("Midi Fadester did not confirm the T-bar position.");
    }
    const code = tbarErrorCode(reply);
    if (TBAR_NOTHING_WRITTEN_CODES.has(code)) {
      if (code === "tbar_stale") this.needsRead = true;
      throw refusalFor(code, reply);
    }
    this.uncertain = true;
    throw new NativeTbarUncertain(`The T-bar step may have landed (${code || "unclear answer"}).`);
  }
}

const PARK_POLLS = 24;
const PARK_POLL_MS = 25;
