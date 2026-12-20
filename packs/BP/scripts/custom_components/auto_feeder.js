// 自動餵食器: sits on top of a trough. Pulls feed from the chest / hopper /
// barrel directly above it and tops the trough up.
// 1.2 M19: with a feed pipe on top it takes from any container beside the pipe's
// line instead (systems/feedPipe.js), and pellets go in before any other feed.

import { FEEDS } from "../data/feeds.js";
import { TROUGH, addToTrough, itemsThatFit } from "./trough.js";
import { clockBlockEvents } from "../core/blockClock.js";
import { feedSourcesOf } from "../systems/feedPipe.js";
import { putInto } from "../core/containers.js";
import { dropItems } from "../core/inventory.js";

// ## The clock runs every 30 s (40 times a game day), so 4 items a pass keeps
// ## up with far more animals than one trough can serve.
const MAX_ITEMS_PER_TICK = 4;

export function tickAutoFeeder(block) {
  const trough = block.below();
  if (trough?.typeId !== TROUGH) return;
  const sources = feedSourcesOf(block);
  let moved = 0;
  for (const pellets of [true, false]) {
    for (const container of sources) {
      for (let i = 0; i < container.size && moved < MAX_ITEMS_PER_TICK; i++) {
        const stack = container.getItem(i);
        const feed = stack && FEEDS[stack.typeId];
        if (!feed || !!feed.pellet !== pellets) continue;
        const n = Math.min(itemsThatFit(trough, feed, stack.amount), MAX_ITEMS_PER_TICK - moved);
        if (n <= 0) continue;
        addToTrough(trough, feed.kind, n * feed.units);
        if (stack.amount > n) {
          stack.amount -= n;
          container.setItem(i, stack);
        } else container.setItem(i, undefined);
        // The bottle goes back where the whey came from, or onto the ground.
        if (feed.returns) {
          const left = putInto(container, feed.returns, n);
          if (left) dropItems(block.dimension, feed.returns, left, { x: block.location.x + 0.5, y: block.location.y + 1, z: block.location.z + 0.5 });
        }
        moved += n;
      }
    }
  }
}

export const autoFeederComponent = clockBlockEvents();
