// SPDX-License-Identifier: GPL-2.0-or-later
// OBS 33's own T-bar slider on Windows and macOS, moved in-process from a dedicated worker thread via Windows UI
// Automation (uia-worker.ts) or macOS Accessibility AXUIElement (ax-worker.ts). OBS ignores obs-websocket's
// SetTBarPosition for its visible slider (obsproject/obs-studio#11372), and its release reads that slider: so a throw
// that moves the real slider is the one that follows on screen and finishes or cancels cleanly with a single release.
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import type { UiaWorkerCallReply, UiaWorkerMessage, UiaWorkerRequest, WorkerRefusalReason } from "./uia/uia-worker.js";
import { AX_READ_MARGIN_MS, AX_TRAVERSAL_BUDGET_MS } from "./native-tbar-limits.js";
import { isLoopbackObsHost } from "../../packages/streamdeck-fadester-shared/src/obs/obs-websocket-config.js";

/** OBS's slider range: 0 (Program) to 1023 (Preview fully faded in). */
export const NATIVE_TBAR_MAX = 1023;
/** Per-call UI Automation / Accessibility movement deadline on the main thread (~80 ms). */
export const UIA_CALL_TIMEOUT_MS = 80;
/** Cold discovery / setup read deadline on the main thread for Windows UI Automation. */
export const UIA_READ_TIMEOUT_MS = 500;
/**
 * The same on macOS: above the AX worker's own search budget, so a slow first search after a reset (a large OBS window,
 * a busy Mac) ends in the worker's answer, found or not, instead of a main-thread timeout that taints the backend.
 */
export const AX_READ_TIMEOUT_MS = AX_TRAVERSAL_BUDGET_MS + AX_READ_MARGIN_MS;

/** The read deadline for the platform whose worker answers it. */
export function nativeReadTimeoutMs(platform: string): number {
  return platform === "darwin" ? AX_READ_TIMEOUT_MS : UIA_READ_TIMEOUT_MS;
}
/** Initial worker thread + koffi load budget before the first call is raced. */
export const UIA_BOOT_TIMEOUT_MS = 1500;
/** Maximum wait for a busy-tainted worker's late reply before reconciliation gives up on native slider recovery. */
export const UIA_TAINT_DRAIN_MS = 1200;
/** A worker closed while a call was still running gets this long to finish it and release its handles by itself. */
export const UIA_STUCK_TERMINATE_MS = 10000;

/** Ensures macOS Accessibility consent is requested at most once per plugin process lifetime across OBS reconnects. */
let darwinAxPromptBudget = true;

/**
 * Why nothing was written. The worker's reasons, and Midi Fadester's (native-tbar-vendor.ts): `step` is a plain refusal
 * (the step is dropped), `noStart` a first move OBS did not start (Preview and Program the same, or undone).
 */
export type NativeTbarRefusalReason = WorkerRefusalReason | "step" | "noStart";

/** Nothing was written: OBS is as it was (slider moved by hand, OBS closed/minimised, admin on Win, or AX denied on Mac). */
export class NativeTbarRefusal extends Error {
  public constructor(
    message: string,
    public readonly reason: NativeTbarRefusalReason = "refused",
    /** Where Midi Fadester found the slider, on a "moved" refusal, when it said so with a whole tick 0..1023. */
    public readonly actual?: number,
    /** Midi Fadester's `error_code`, when Midi Fadester itself refused. */
    public readonly code?: string
  ) {
    super(message);
  }
}

/** The UIA backend itself could not load (missing addon or COM UIA2 unavailable); nothing was written. */
export class NativeTbarUnavailable extends NativeTbarRefusal {
  public constructor(message: string) {
    super(message, "unavailable");
  }
}

/** A write may or may not have reached OBS: it is never replayed, and the throw reconciles via read(). */
export class NativeTbarUncertain extends Error {}

/** The backend did not answer within its deadline: uncertain until the late reply arrives and a fresh read succeeds. */
export class NativeTbarTimeout extends NativeTbarUncertain {}

/** The end a release puts OBS's T-bar on before it lets go (Midi Fadester's `tbar_release`). */
export type TbarEnd = "take" | "cancel";

/** Moves and reads OBS's real T-bar slider, in normalised 0..1 positions. */
export interface NativeTbar {
  /** The slider's position now. */
  read(): Promise<number>;
  /**
   * Moves the slider from `from` (refused if it is no longer there) to `to`; equal values wait for it to park there.
   * `throwName` names the throw the move belongs to (Midi Fadester's route; the accessibility helper ignores it).
   */
  move(from: number, to: number, throwName?: string): Promise<number>;
  /**
   * Midi Fadester's route only: puts the slider on `end` from `from` and lets go, in one step inside OBS. The
   * accessibility helper has no release; today's path releases over obs-websocket.
   */
  release?(from: number, end: TbarEnd, throwName?: string): Promise<number>;
  /** Drops cached UIA element handles (for example when Studio Mode toggles and OBS rebuilds its T-bar). */
  invalidate?(): void;
  /** Ends the backend for good: a request after this is refused without starting it again. */
  close(): void;
}

export function nativeTick(position: number): number {
  if (!Number.isFinite(position) || position < 0 || position > 1) throw new RangeError("T-bar position outside 0..1");
  return Math.round(position * NATIVE_TBAR_MAX);
}

/** Why OBS's own slider cannot be reached from here: unsupported OS, OBS on another computer, or OBS other than 33. */
export type NativeTbarBlocker = "unsupportedOs" | "remote" | "version";

/** What keeps OBS's own slider out of reach, or undefined when the backend can try it. */
export function nativeTbarBlocker(platform: string, host: string, obsVersion: string): NativeTbarBlocker | undefined {
  if (platform !== "win32" && platform !== "darwin") return "unsupportedOs";
  if (!isLoopbackObsHost(host)) return "remote";
  if (!/^33\.\d+\.\d+(\D|$)/.test(obsVersion)) return "version";
  return undefined;
}

/**
 * Whether OBS's own slider can be reached from here: Windows or macOS, OBS on this computer, OBS 33. The backend still
 * checks the slider's names, orientation and range before each write and writes nothing to a slider it does not recognise.
 */
export function nativeTbarEligible(platform: string, host: string, obsVersion: string): boolean {
  return nativeTbarBlocker(platform, host, obsVersion) === undefined;
}

/** The bundled Windows UIA worker script next to bin/fadester.js, or undefined when running unbuilt source. */
export function bundledUiaWorkerPath(): string | undefined {
  try {
    const path = join(dirname(fileURLToPath(import.meta.url)), "uia-worker.js");
    return existsSync(path) ? path : undefined;
  } catch {
    return undefined;
  }
}

/** Resolves the built Windows UIA worker script either next to the bundle or in the repo's .sdPlugin/bin directory. */
export function builtUiaWorkerPath(): string | undefined {
  const adjacent = bundledUiaWorkerPath();
  if (adjacent) return adjacent;
  try {
    const repoBuilt = resolve(
      dirname(fileURLToPath(import.meta.url)),
      "../../io.github.jbrick2070.fadester-for-obs.sdPlugin/bin/uia-worker.js"
    );
    return existsSync(repoBuilt) ? repoBuilt : undefined;
  } catch {
    return undefined;
  }
}

/** The bundled macOS AX worker script next to bin/fadester.js, or undefined when running unbuilt source. */
export function bundledAxWorkerPath(): string | undefined {
  try {
    const path = join(dirname(fileURLToPath(import.meta.url)), "ax-worker.js");
    return existsSync(path) ? path : undefined;
  } catch {
    return undefined;
  }
}

/** Resolves the built macOS AX worker script either next to the bundle or in the repo's .sdPlugin/bin directory. */
export function builtAxWorkerPath(): string | undefined {
  const adjacent = bundledAxWorkerPath();
  if (adjacent) return adjacent;
  try {
    const repoBuilt = resolve(
      dirname(fileURLToPath(import.meta.url)),
      "../../io.github.jbrick2070.fadester-for-obs.sdPlugin/bin/ax-worker.js"
    );
    return existsSync(repoBuilt) ? repoBuilt : undefined;
  } catch {
    return undefined;
  }
}

/** Minimal worker surface used by NativeTbarUia so fake workers can exercise timeouts and taint on any OS. */
export interface UiaWorkerLike {
  postMessage(message: UiaWorkerRequest): void;
  on(event: "message", listener: (message: UiaWorkerMessage) => void): this;
  on(event: "error", listener: (error: Error) => void): this;
  on(event: "exit", listener: (code: number) => void): this;
  terminate(): Promise<number>;
}

export interface NativeTbarUiaOptions {
  workerPath?: string;
  workerFactory?: (port: number) => UiaWorkerLike;
  callTimeoutMs?: number;
  readTimeoutMs?: number;
  /** Whose worker answers (default: this process's platform); it sets the default read deadline. */
  platform?: string;
  bootTimeoutMs?: number;
  taintDrainMs?: number;
  /** How long a worker that was closed while still inside a call may take to end by itself before it is terminated. */
  stuckTerminateMs?: number;
}

const PARK_POLLS = 24;
const PARK_POLL_MS = 25;

interface InFlightCall {
  seq: number;
  generation: number;
  op: UiaWorkerRequest["op"];
  timedOut: boolean;
  resolve: (reply: UiaWorkerCallReply) => void;
  reject: (error: Error) => void;
  idlePromise: Promise<void>;
  markIdle: () => void;
}

/**
 * In-plugin Windows UI Automation backend (Route B). Keeps one COM MTA worker thread per OBS connection, enforces an
 * ~80 ms per-call deadline, and quarantines a timed-out call as busy-tainted until its late reply arrives and a fresh
 * read() confirms the slider's position. A call is never cut off while the connection lives; close() asks the worker
 * to release its handles and end by itself, and only a worker still stuck in a call long after that is terminated.
 */
export class NativeTbarUia implements NativeTbar {
  private readonly callTimeoutMs: number;
  private readonly readTimeoutMs: number;
  private readonly bootTimeoutMs: number;
  private readonly taintDrainMs: number;
  private readonly stuckTerminateMs: number;
  private readonly createWorker: (port: number) => UiaWorkerLike;
  private worker: UiaWorkerLike | null = null;
  private bootPromise: Promise<void> | null = null;
  private bootFailure: Error | null = null;
  private inFlight: InFlightCall | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private seq = 0;
  private generation = 1;
  private tainted = false;
  private pendingForget = false;
  private retired = false;

  public constructor(
    private readonly port: number,
    options: NativeTbarUiaOptions = {}
  ) {
    this.callTimeoutMs = options.callTimeoutMs ?? UIA_CALL_TIMEOUT_MS;
    this.readTimeoutMs = options.readTimeoutMs ?? options.callTimeoutMs ?? nativeReadTimeoutMs(options.platform ?? process.platform);
    this.bootTimeoutMs = options.bootTimeoutMs ?? UIA_BOOT_TIMEOUT_MS;
    this.taintDrainMs = options.taintDrainMs ?? UIA_TAINT_DRAIN_MS;
    this.stuckTerminateMs = options.stuckTerminateMs ?? UIA_STUCK_TERMINATE_MS;
    if (options.workerFactory) {
      this.createWorker = options.workerFactory;
    } else {
      const script =
        options.workerPath ??
        (process.platform === "darwin" ? builtAxWorkerPath() : builtUiaWorkerPath());
      this.createWorker = (targetPort: number) => {
        if (!script) throw new NativeTbarUnavailable("The in-plugin T-bar worker is not built.");
        return new Worker(script, {
          workerData: { port: targetPort, allowPrompt: darwinAxPromptBudget },
          execArgv: []
        });
      };
    }
  }

  public read(): Promise<number> {
    return this.serial(async () => {
      if (this.retired) throw new NativeTbarRefusal("The OBS T-bar UIA backend was closed.");
      await this.drainBusyWorker();
      await this.flushPendingForget();
      const tick = await this.dispatch("read");
      this.tainted = false;
      return tick / NATIVE_TBAR_MAX;
    });
  }

  public async move(from: number, to: number): Promise<number> {
    const expected = nativeTick(from);
    const desired = nativeTick(to);
    if (expected === desired) {
      // OBS parks its slider asynchronously after a release: wait for it without writing.
      for (let attempt = 0; attempt < PARK_POLLS; attempt++) {
        if (nativeTick(await this.read()) === desired) return to;
        await new Promise((resolve) => setTimeout(resolve, PARK_POLL_MS));
      }
      throw new NativeTbarUncertain("OBS did not park its T-bar where expected.");
    }
    return this.serial(async () => {
      if (this.retired) throw new NativeTbarRefusal("The OBS T-bar UIA backend was closed.");
      if (this.tainted || this.inFlight) {
        throw new NativeTbarUncertain("Prior T-bar UIA call is unconfirmed; read first.");
      }
      await this.flushPendingForget();
      const actual = await this.dispatch("move", expected, desired);
      if (actual !== desired) {
        this.tainted = true;
        throw new NativeTbarUncertain("OBS did not confirm the new T-bar position.");
      }
      return actual / NATIVE_TBAR_MAX;
    });
  }

  public invalidate(): void {
    if (this.retired) return;
    this.generation++;
    if (this.worker) this.pendingForget = true;
  }

  public close(): void {
    if (this.retired) return;
    this.retired = true;
    this.generation++;
    this.pendingForget = false;
    const active = this.inFlight;
    if (active && !active.timedOut) {
      active.reject(new NativeTbarUncertain("The OBS T-bar UIA backend closed."));
    }
    const worker = this.worker;
    if (!worker) return;
    // An idle worker runs its "close" handler at once (it releases the slider, the process handle and COM, then closes
    // its port and ends by itself), so 60 ms is ample. A worker still inside a call cannot run that handler yet: it is
    // left to finish the call and close by itself, and is terminated only when it is still stuck long afterwards.
    const finishShutdown = (stuck: boolean): void => {
      if (this.worker !== worker) return;
      this.worker = null;
      this.bootPromise = null;
      try {
        worker.postMessage({ seq: ++this.seq, generation: this.generation, op: "close" });
      } catch {
        // worker already closed
      }
      let exited = false;
      worker.on("exit", () => {
        exited = true;
      });
      setTimeout(() => {
        if (!exited) void worker.terminate().catch(() => undefined);
      }, stuck ? this.stuckTerminateMs : 60).unref?.();
    };
    if (active) {
      const fallback = setTimeout(() => finishShutdown(true), Math.min(this.taintDrainMs, 600));
      fallback.unref?.();
      void active.idlePromise.then(() => {
        clearTimeout(fallback);
        finishShutdown(false);
      });
    } else {
      finishShutdown(false);
    }
  }

  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.queue.then(operation, operation);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async ensureWorker(): Promise<UiaWorkerLike> {
    if (this.retired) throw new NativeTbarRefusal("The OBS T-bar UIA backend was closed.");
    if (this.bootFailure) throw this.bootFailure;
    if (!this.worker || !this.bootPromise) {
      let worker: UiaWorkerLike;
      try {
        worker = this.createWorker(this.port);
      } catch (error) {
        const failure = error instanceof NativeTbarUnavailable
          ? error
          : new NativeTbarUnavailable(error instanceof Error ? error.message : String(error));
        this.bootFailure = failure;
        throw failure;
      }
      this.worker = worker;
      const boot = new Promise<void>((resolveBoot, rejectBoot) => {
        let settled = false;

        worker.on("message", (message: UiaWorkerMessage) => {
          if ("ready" in message) {
            if (settled) return;
            settled = true;
            if (message.ready) {
              resolveBoot();
            } else {
              const err = new NativeTbarUnavailable(message.message);
              this.bootFailure = err;
              if (this.worker === worker) {
                this.worker = null;
                this.bootPromise = null;
              }
              rejectBoot(err);
            }
            return;
          }
          this.handleReply(worker, message);
        });

        const onLost = (why: string): void => {
          if (this.worker === worker) {
            this.worker = null;
            this.bootPromise = null;
          }
          if (!settled) {
            settled = true;
            const err = new NativeTbarUnavailable(why);
            this.bootFailure = err;
            rejectBoot(err);
            return;
          }
          const active = this.inFlight;
          if (active) {
            this.inFlight = null;
            this.tainted = true;
            active.markIdle();
            if (!active.timedOut) {
              active.reject(new NativeTbarUncertain(why));
            }
          }
        };

        worker.on("error", (err: Error) => onLost(`T-bar UIA worker error: ${err.message}`));
        worker.on("exit", (code: number) => onLost(`T-bar UIA worker exited (${code})`));
      });
      boot.catch(() => {});
      this.bootPromise = boot;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.bootPromise,
        new Promise<never>((_, rejectTimeout) => {
          timer = setTimeout(
            () => rejectTimeout(new NativeTbarTimeout("The T-bar UIA worker did not finish starting in time.")),
            this.bootTimeoutMs
          );
          timer.unref?.();
        })
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (this.bootFailure) throw this.bootFailure;
    if (!this.worker) throw new NativeTbarUnavailable("The T-bar UIA worker exited during startup.");
    return this.worker;
  }

  private handleReply(worker: UiaWorkerLike, reply: UiaWorkerCallReply): void {
    if (this.worker !== worker) return;
    const active = this.inFlight;
    if (!active || reply.seq !== active.seq) return; // drop stale or unsolicited replies
    this.inFlight = null;
    active.markIdle();
    if (active.timedOut) return; // late reply arrived: worker is free again, but taint stays until read()
    if (reply.generation !== this.generation) {
      this.pendingForget = true;
      if (active.op === "move") {
        this.tainted = true;
        active.reject(new NativeTbarUncertain("T-bar UIA generation changed during move."));
      } else {
        active.reject(new NativeTbarRefusal("T-bar UIA generation changed during call."));
      }
      return;
    }
    active.resolve(reply);
  }

  private async drainBusyWorker(): Promise<void> {
    const active = this.inFlight;
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const drained = await Promise.race([
      active.idlePromise.then(() => true),
      new Promise<boolean>((resolveDrain) => {
        timer = setTimeout(() => resolveDrain(false), this.taintDrainMs);
        timer.unref?.();
      })
    ]);
    if (timer) clearTimeout(timer);
    if (!drained || this.inFlight) {
      throw new NativeTbarTimeout("The busy-tainted T-bar UIA worker is still blocked.");
    }
  }

  private async flushPendingForget(): Promise<void> {
    if (!this.pendingForget || !this.worker || this.inFlight) return;
    this.pendingForget = false;
    try {
      await this.dispatch("forget");
    } catch (error) {
      if (!(error instanceof NativeTbarTimeout)) {
        this.pendingForget = true;
      }
      throw error;
    }
  }

  private async dispatch(op: "read" | "move" | "forget", expected?: number, desired?: number): Promise<number> {
    const worker = await this.ensureWorker();
    if (this.retired) throw new NativeTbarRefusal("The OBS T-bar UIA backend was closed.");
    if (this.inFlight) throw new NativeTbarUncertain("Another T-bar UIA call is still in flight.");

    const seq = ++this.seq;
    const generation = this.generation;
    let markIdle!: () => void;
    const idlePromise = new Promise<void>((resolveIdle) => {
      markIdle = resolveIdle;
    });

    const deadlineMs = op === "move" ? this.callTimeoutMs : this.readTimeoutMs;
    const reply = await new Promise<UiaWorkerCallReply>((resolveReply, rejectReply) => {
      const timer = setTimeout(() => {
        if (this.inFlight?.seq === seq) {
          this.inFlight.timedOut = true;
          this.tainted = true;
        }
        rejectReply(new NativeTbarTimeout("The OBS T-bar UIA call timed out."));
      }, deadlineMs);
      timer.unref?.();

      this.inFlight = {
        seq,
        generation,
        op,
        timedOut: false,
        idlePromise,
        markIdle,
        resolve: (res) => {
          clearTimeout(timer);
          resolveReply(res);
        },
        reject: (err) => {
          clearTimeout(timer);
          rejectReply(err);
        }
      };

      worker.postMessage({ seq, generation, op, expected, desired });
    });

    if (reply.status === "ok") {
      if (!(reply.value >= 0 && reply.value <= NATIVE_TBAR_MAX)) {
        this.tainted = true;
        throw new NativeTbarUncertain("Unexpected slider value from T-bar UIA worker.");
      }
      return reply.value;
    }
    if (reply.status === "refusal") {
      if (reply.reason === "permission") darwinAxPromptBudget = false;
      if (reply.reason === "unavailable") throw new NativeTbarUnavailable(reply.message);
      throw new NativeTbarRefusal(reply.message, reply.reason);
    }
    this.tainted = true;
    throw new NativeTbarUncertain(reply.message);
  }
}

/**
 * Default in-plugin T-bar backend for local Windows or macOS OBS 33.x: loads koffi + COM IUIAutomation2 (Windows) or
 * AXUIElement / CoreFoundation (macOS) on a dedicated worker thread when built for x64 or arm64; undefined elsewhere.
 */
export function defaultNativeTbar(port: number): NativeTbar | undefined {
  if (process.arch !== "x64" && process.arch !== "arm64") return undefined;
  if (process.platform === "win32") {
    const workerPath = bundledUiaWorkerPath();
    return workerPath ? new NativeTbarUia(port, { workerPath }) : undefined;
  }
  if (process.platform === "darwin") {
    const workerPath = bundledAxWorkerPath();
    return workerPath ? new NativeTbarUia(port, { workerPath }) : undefined;
  }
  return undefined;
}
