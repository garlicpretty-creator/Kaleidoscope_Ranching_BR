// Custom blocks that act on their own (M2 troughs, water troughs, auto
// feeders, salt licks; M3 nest boxes and incubators) run on the ranch clock
// instead of block ticks.
//
// ## Each block type keeps a bounded registry of placed blocks (core/clock.js).
// ## A block joins when it is placed or used and leaves when it is broken; the
// ## clock also drops entries whose block has changed. Blocks in unloaded
// ## chunks are skipped until they load again, so nothing scans the world.

import { system, world } from "@minecraft/server";
import { createRegistry, registerClockTask } from "../core/clock.js";
import { takeBlockData } from "./blockStore.js";
import { cue, refuse } from "./feedback.js";
import { shortId } from "./ids.js";

const TYPES = new Map(); // typeId → { registry, tick }

/** Declares a block type whose `tick(block)` runs on every clock pass. */
export function defineClockBlock(typeId, registryName, tick) {
  TYPES.set(typeId, { registry: createRegistry(registryName), tick });
}

function encode(dimensionId, location) {
  const { x, y, z } = location;
  return `${dimensionId}|${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`;
}
function decode(key) {
  const [dimensionId, coords] = key.split("|");
  const [x, y, z] = coords.split(",").map(Number);
  return { dimensionId, location: { x, y, z } };
}

/** Returns false when the type's registry is full: the block will not run until another one goes. */
export function trackBlock(block) {
  return TYPES.get(block.typeId)?.registry.add(encode(block.dimension.id, block.location)) ?? true;
}

export function untrackBlock(typeId, dimension, location) {
  TYPES.get(typeId)?.registry.remove(encode(dimension.id, location));
}

let passes = 0;
let pass = 0;
/** The number of the clock pass running now, 0 between passes: what is counted in one can be kept for the rest of it. */
export const clockPass = () => pass;

/** Runs one clock pass now (the clock calls this; tests may too). */
export function runBlockClock() {
  pass = ++passes;
  try {
    visitBlocks();
  } finally {
    pass = 0;
  }
}

function visitBlocks() {
  for (const [typeId, { registry, tick }] of TYPES) {
    for (const key of registry.all()) {
      const { dimensionId, location } = decode(key);
      let block;
      try {
        block = world.getDimension(dimensionId).getBlock(location);
      } catch {
        continue; // unloaded chunk
      }
      if (!block) continue;
      if (block.typeId !== typeId) {
        registry.remove(key);
        continue;
      }
      try {
        tick(block);
      } catch (error) {
        console.warn(`[kaleidoscope_ranching] ${typeId} at ${key} failed: ${error}`);
      }
    }
  }
}

/** Starts the clock task once; any milestone may call it. */
let started = false;
export function startBlockClock() {
  if (started) return;
  started = true;
  registerClockTask("blocks", runBlockClock);
  // ## A click puts a block that is missing from its registry (it was full when the block was
  // ## placed) back on the clock. Not in the blocks' onPlayerInteract: see clockBlockEvents.
  world.beforeEvents.playerInteractWithBlock.subscribe(({ block, player, isFirstEvent }) => {
    // ## Reading a block at the rim of the loaded area throws; `isValid` tells.
    if (!isFirstEvent || !block.isValid || !TYPES.has(block.typeId)) return;
    system.run(() => {
      if (block.isValid && !trackBlock(block)) refuse(player);
    });
  });
}

/** Component events shared by every clock block: join on place, leave on break. */
export function clockBlockEvents(extra = {}) {
  return {
    ...extra,
    onPlace(event) {
      // ## A state step of the same block (turn, busy, fill) is no new block: already tracked.
      // ## No room left on the clock: the "no" note, as the block will stand idle.
      if (event.previousBlock?.type?.id !== event.block.typeId && !trackBlock(event.block)) cue(event.block, "note.bass", { pitch: 0.7, volume: 0.6 });
      extra.onPlace?.(event);
    },
    // ## Only for a block with a use of its own: a block that has this event takes every click, so
    // ## no shaft could be placed against it and no item's onUseOn (machine oil) would reach it.
    // ## The game may call it after the block has gone in the same tick (a blast, another player):
    // ## what is in hand must not go into the air.
    ...(extra.onPlayerInteract && {
      onPlayerInteract(event) {
        if (shortId(event.block.typeId)) extra.onPlayerInteract(event);
      },
    }),
    onPlayerBreak(event) {
      const typeId = event.brokenBlockPermutation?.type?.id ?? event.block.typeId;
      untrackBlock(typeId, event.block.dimension, event.block.location);
      extra.onPlayerBreak?.(event);
      // ## These blocks only keep day stamps (last use, pen cleanliness); a new
      // ## block placed on the same spot must not inherit them.
      takeBlockData(event.block.dimension, event.block.location, null, typeId);
    },
    // ## onBreak fires however the block goes (explosion, command, player); the same cleanup,
    // ## so nothing is left behind. Both are safe to run twice: the data is taken once.
    onBreak(event) {
      const typeId = event.brokenBlockPermutation?.type?.id ?? event.block.typeId;
      const dimension = event.dimension ?? event.block.dimension;
      untrackBlock(typeId, dimension, event.block.location);
      extra.onBreak?.(event);
      takeBlockData(dimension, event.block.location, null, typeId);
    },
  };
}

/** `fn` also runs when the block goes by any means, before the clock's own cleanup. */
export function alsoOnBreak(component, fn) {
  const base = component.onBreak;
  component.onBreak = (event) => {
    fn(event);
    base?.(event);
  };
  return component;
}
