// Blocks a script takes away itself: the last bite of a dish, the last slice of a cheese wheel.
//
// ## onBreak may also fire when a script sets a block to air (the documentation is not clear on
// ## it), and it cannot tell that from a player breaking the block. The spot is remembered until
// ## the event has had time to arrive, so what was just eaten is not dropped as well.

import { system } from "@minecraft/server";

const taken = new Set(); // "dimension|x,y,z"
const keyOf = (dimension, { x, y, z }) => `${dimension.id}|${x},${y},${z}`;

/** Sets the block to air without its break handler giving anything back. */
export function takeAway(block) {
  const key = keyOf(block.dimension, block.location);
  taken.add(key);
  block.setType("minecraft:air");
  system.runTimeout(() => taken.delete(key), 2);
}

/** For the start of an onBreak handler: whether takeAway() removed this block. */
export function wasTaken({ block, dimension }) {
  return taken.has(keyOf(dimension ?? block.dimension, block.location));
}
