// 拴畜樁 (hitching post): tie leashed animals to a post so they cannot wander.
//
// Use the post while leading animals: every animal you lead within 10 blocks
// is tied to it. Use it again with nothing leashed to you: the tied animals
// are handed back to you on their leads. Breaking the post drops the leads.
// With the herding horn in hand it only becomes your rally point (workAnimals.js).
//
// ## Bedrock only lets entities hold leads, so each post keeps one invisible
// ## "hitch knot" entity (kaleidoscope_ranching:hitch_knot) on top of it and
// ## the animals are leashed to that. The knot's id is stored in block data.

import { world } from "@minecraft/server";
import { getBlockData, setBlockData, takeBlockData } from "../core/blockStore.js";
import { isRanchAnimal, keep } from "../core/animal.js";
import { rid } from "../core/ids.js";
import { cue, refuse } from "../core/feedback.js";
import { nextTick } from "../core/interact.js";
import { mainHand } from "../core/inventory.js";
import { pointRally } from "./workAnimals.js";

const POST = rid("hitching_post");
export const KNOT = rid("hitch_knot");
/** ## The engine refuses a lead longer than the animals' leashable max_distance (tools/gen_entities.mjs). */
const GATHER_RADIUS = 10;

const knotSpot = (location) => ({ x: location.x + 0.5, y: location.y + 0.9, z: location.z + 0.5 });

export function findKnot(block) {
  const id = getBlockData(block, {}).knot;
  const known = id && world.getEntity(id);
  if (known?.isValid) return known;
  // The stored id can be stale after a reload; look for a knot right on the post.
  return block.dimension.getEntities({ type: KNOT, location: knotSpot(block.location), maxDistance: 0.6 })[0];
}

export function ensureKnot(block) {
  let knot = findKnot(block);
  if (!knot) knot = block.dimension.spawnEntity(KNOT, knotSpot(block.location));
  setBlockData(block, { knot: knot.id });
  return knot;
}

export const leash = (entity) => entity.getComponent("minecraft:leashable");

/**
 * Hands the animal's lead to `holder` (a knot or a player). Returns false when it cannot reach:
 * ## leashTo throws for a lead over 10 blocks, also when a tied animal and the player stand on
 * ## opposite sides of the post. The animal then keeps the holder it has.
 */
export function tieTo(animal, holder) {
  try {
    leash(animal).leashTo(holder);
    keep(animal); // a player's animal, whoever put it on the lead
    return true;
  } catch {
    return false;
  }
}

/** Ranch animals within reach of the post at `location` whose lead is held by `holder`. */
export function ledBy(holder, dimension, location) {
  return dimension
    .getEntities({ location: knotSpot(location), maxDistance: GATHER_RADIUS })
    .filter((entity) => isRanchAnimal(entity) && leash(entity)?.leashHolder?.id === holder.id);
}

function use(block, player) {
  const led = ledBy(player, block.dimension, block.location);
  if (led.length) {
    const knot = ensureKnot(block);
    if (!led.filter((animal) => tieTo(animal, knot)).length) return refuse(player);
    block.dimension.playSound("leashknot.place", block.location);
    return;
  }
  const knot = findKnot(block);
  const tied = knot ? ledBy(knot, block.dimension, block.location) : [];
  if (!tied.length) return refuse(player); // nobody tied here
  if (!tied.filter((animal) => tieTo(animal, player)).length) return refuse(player); // all too far from you
  cue(block, "leashknot.break");
}

export function free(dimension, location, typeId) {
  const data = takeBlockData(dimension, location, null, typeId);
  const knot = (data?.knot && world.getEntity(data.knot)) || dimension.getEntities({ type: KNOT, location: knotSpot(location), maxDistance: 0.6 })[0];
  if (!knot?.isValid) return;
  const tied = ledBy(knot, dimension, location);
  // ## unleash() drops the lead item the way a snapped lead does; no extra drop.
  for (const animal of tied) leash(animal).unleash();
  knot.remove();
}

const brokenType = (event) => event.brokenBlockPermutation?.type?.id;

export const hitchingPostComponent = {
  onPlayerInteract({ block, player }) {
    // ## Broken in the same tick, the post may be gone before it hears of the click.
    if (!player || block.typeId !== POST) return;
    if (mainHand(player)?.getItem()?.typeId === rid("herding_horn")) return pointRally(player, block);
    nextTick(block, player, use);
  },
  onPlayerBreak(event) {
    free(event.dimension ?? event.block.dimension, event.block.location, brokenType(event));
  },
  onBreak(event) {
    free(event.dimension ?? event.block.dimension, event.block.location, brokenType(event));
  },
};
