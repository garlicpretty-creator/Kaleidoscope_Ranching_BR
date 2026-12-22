// The ranch clock: Ranching's only recurring task.
//
// ## Most timers are lazy (compared when a player interacts). A few things must
// ## happen on their own: a pregnant cow gives birth, an egg hatches, a nest box
// ## pushes eggs into a hopper. Those systems keep a bounded registry of what
// ## they are waiting on and register a task here. The clock never scans the
// ## world; each task only visits its own registry, and anything in an unloaded
// ## chunk is skipped until it loads again.

import { system, world } from "@minecraft/server";
import { dp } from "./ids.js";

/** Interval between clock runs, in ticks (30 seconds). */
export const CLOCK_INTERVAL = 600;

/** Keys kept in one dynamic property: a string property holds at most 32767 characters. */
export const REGISTRY_CHUNK = 512;
/** Upper bound for any registry (8 properties), so a broken world cannot grow it forever. */
export const REGISTRY_LIMIT = REGISTRY_CHUNK * 8;

const tasks = [];
let started = false;

/** Registers `run()` to be called every CLOCK_INTERVAL ticks. */
export function registerClockTask(id, run) {
  tasks.push({ id, run });
  if (started) return;
  started = true;
  system.runInterval(() => {
    for (const task of tasks) {
      try {
        task.run();
      } catch (error) {
        console.warn(`[kaleidoscope_ranching] clock task ${task.id} failed: ${error}`);
      }
    }
  }, CLOCK_INTERVAL);
}

/**
 * A persisted list of string keys (entity ids or block keys), REGISTRY_CHUNK to a property:
 * `registry:<name>` (the only one before 1.2.1), then `registry:<name>:1`, `:2`...
 * ## Full, it refuses the new key and says so; it never drops one that is already working.
 */
export function createRegistry(name) {
  const property = (n) => dp(`registry:${name}${n ? `:${n}` : ""}`);
  const chunks = REGISTRY_LIMIT / REGISTRY_CHUNK;
  const read = (n) => {
    const raw = world.getDynamicProperty(property(n));
    if (typeof raw !== "string") return [];
    try {
      const list = JSON.parse(raw);
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  };
  // An emptied extra property is removed; the first stays, as it always has.
  const write = (n, list) => world.setDynamicProperty(property(n), n && !list.length ? undefined : JSON.stringify(list));
  const all = () => {
    const keys = [];
    for (let n = 0; n < chunks; n++) for (const key of read(n)) keys.push(key);
    return keys;
  };
  return {
    all,
    /** Returns whether the key is listed now: false only when the registry is full. */
    add(key) {
      let free = -1;
      let into;
      for (let n = 0; n < chunks; n++) {
        const list = read(n);
        // ## Already listed: nothing to write (animated blocks step their states every few ticks).
        if (list.includes(key)) return true;
        if (free < 0 && list.length < REGISTRY_CHUNK) {
          free = n;
          into = list;
        }
      }
      if (free < 0) return false;
      into.push(key);
      write(free, into);
      return true;
    },
    remove(key) {
      for (let n = 0; n < chunks; n++) {
        const list = read(n);
        const next = list.filter((entry) => entry !== key);
        if (next.length !== list.length) write(n, next);
      }
    },
  };
}
