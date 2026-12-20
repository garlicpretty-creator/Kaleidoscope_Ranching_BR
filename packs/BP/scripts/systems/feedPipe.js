// 1.2 工業更新 M19 輸料管 feed pipe (docs/1.2_企劃書.md 四, data/machines.js FEED_PIPE).
//
// Pipes joined face to face, up to FEED_PIPE.reach of them, make one line. An auto feeder with a
// pipe of the line on top of it takes its feed from any container beside the line (a chest at
// the barn's store), instead of the container on top of it: one store serves every feeder of a
// pipe that runs past the troughs, in place of a row of hoppers. No power.
//
// A pipe shows an arm toward each pipe, auto feeder and container beside it (states pipe_<face>),
// refreshed when it is placed and on each clock pass. It is always placed facing north, so its
// arms are world directions.

import { system } from "@minecraft/server";
import { clockBlockEvents, defineClockBlock, alsoOnBreak } from "../core/blockClock.js";
import { containerOf } from "../core/containers.js";
import { rid } from "../core/ids.js";
import { FEED_PIPE } from "../data/machines.js";

export const PIPE = rid("feed_pipe");
export const AUTO_FEEDER = rid("auto_feeder");
const CARDINAL = "minecraft:cardinal_direction";

/** [state suffix, offset] for the six faces. */
export const PIPE_FACES = [
  ["n", { x: 0, y: 0, z: -1 }],
  ["s", { x: 0, y: 0, z: 1 }],
  ["e", { x: 1, y: 0, z: 0 }],
  ["w", { x: -1, y: 0, z: 0 }],
  ["u", { x: 0, y: 1, z: 0 }],
  ["d", { x: 0, y: -1, z: 0 }],
];

const keyOf = ({ x, y, z }) => `${x},${y},${z}`;
const near = (block, offset) => {
  try {
    return block.offset(offset);
  } catch {
    return undefined;
  }
};

/** Every pipe of the line `block` is in, up to FEED_PIPE.reach of them. */
export function pipeLine(block) {
  const seen = new Map([[keyOf(block.location), block]]);
  const queue = [block];
  while (queue.length) {
    const here = queue.shift();
    for (const [, offset] of PIPE_FACES) {
      const next = near(here, offset);
      if (next?.typeId !== PIPE || seen.has(keyOf(next.location))) continue;
      if (seen.size >= FEED_PIPE.reach) return [...seen.values()];
      seen.set(keyOf(next.location), next);
      queue.push(next);
    }
  }
  return [...seen.values()];
}

/** The containers beside a line of pipes (not the auto feeders it serves). */
export function pipeContainers(pipes) {
  const found = new Map();
  for (const pipe of pipes) {
    for (const [, offset] of PIPE_FACES) {
      const other = near(pipe, offset);
      if (!other || other.typeId === PIPE || other.typeId === AUTO_FEEDER) continue;
      const key = keyOf(other.location);
      if (found.has(key)) continue;
      const container = containerOf(other);
      if (container) found.set(key, container);
    }
  }
  return [...found.values()];
}

/** Where an auto feeder takes its feed from: the line of the pipe on it, else the container on it. */
export function feedSourcesOf(feeder) {
  const above = feeder.above();
  if (above?.typeId === PIPE) return pipeContainers(pipeLine(above));
  const container = containerOf(above);
  return container ? [container] : [];
}

const joins = (other) => !!other && (other.typeId === PIPE || other.typeId === AUTO_FEEDER || !!containerOf(other));

/** Sets a pipe's arms toward what it joins. */
export function showPipe(block) {
  try {
    let permutation = block.permutation;
    for (const [face, offset] of PIPE_FACES) {
      const name = rid(`pipe_${face}`);
      const value = joins(near(block, offset));
      if (permutation.getState(name) !== undefined && permutation.getState(name) !== value) permutation = permutation.withState(name, value);
    }
    if (permutation !== block.permutation) block.setPermutation(permutation);
  } catch {}
}

function showAround(block) {
  showPipe(block);
  for (const [, offset] of PIPE_FACES) {
    const other = near(block, offset);
    if (other?.typeId === PIPE) showPipe(other);
  }
}

export const feedPipeComponent = clockBlockEvents({
  beforeOnPlayerPlace(event) {
    try {
      event.permutationToPlace = event.permutationToPlace.withState(CARDINAL, "north");
    } catch {}
  },
  onPlace(event) {
    showAround(event.block);
  },
});
alsoOnBreak(feedPipeComponent, (event) => {
  for (const [, offset] of PIPE_FACES) {
    const other = near(event.block, offset);
    if (other?.typeId === PIPE) showPipe(other);
  }
});

let started = false;
export function startFeedPipe() {
  if (started) return;
  started = true;
  system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
    blockComponentRegistry.registerCustomComponent(PIPE, feedPipeComponent);
  });
  defineClockBlock(PIPE, "feed_pipes", showPipe);
}
