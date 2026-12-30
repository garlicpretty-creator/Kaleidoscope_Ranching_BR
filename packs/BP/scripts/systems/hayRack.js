// 乾草架 (hay rack): a store of hay that doubles as a low-tier trough.
//
// It takes only grass-kind feed (hay bales, wheat, forage, alfalfa and grass
// feeds other add-ons register), holds much more than a trough and feeds every
// grass eater in range once a day at feed tier 1. A feed bag of grass feed pours
// into it as into a trough. It runs on the shared block
// clock after M2's troughs, so an animal with a trough in reach eats the better
// trough feed first.
//
// ## It reuses M2's care state (care/state.js) the same way a trough does, so a
// ## pen with only a hay rack still gets its daily settlement and cleanliness
// ## check. It does not change any M2 file.

import { playAtBlock } from "../core/actions.js";
import { settleIfDue, isMarkedToday, mark, cleanNeedEnabled } from "../care/state.js";
import { MANURE_BLOCK } from "../custom_components/manure.js";
import { CARE } from "../data/care_config.js";
import { FEEDS, KIND, KIND_TIER } from "../data/feeds.js";
import { SPECIES } from "../data/species.js";
import { FEED_BAG, readBag, writeBag } from "../events/feed_bag.js";
import { clockBlockEvents, defineClockBlock, startBlockClock } from "../core/blockClock.js";
import { getBlockData, setBlockData, takeBlockData } from "../core/blockStore.js";
import { consumeMainHand, dropItems, mainHand } from "../core/inventory.js";
import { rid } from "../core/ids.js";
import { today } from "../core/time.js";
import { animalsNear, countBlocksNear } from "../utils/world_util.js";
import { levelPitch, refuse } from "../core/feedback.js";

export const HAY_RACK = rid("hay_rack");
/** Feed units a hay rack holds: four hay bales. */
export const HAY_RACK_CAPACITY = 36;
const HAY_STATE = "kaleidoscope_ranching:hay";
const FORAGE = rid("forage");

const unitsOf = (block) => getBlockData(block, { units: 0 }).units ?? 0;

function store(block, units) {
  setBlockData(block, { ...getBlockData(block, {}), units });
  const stage = units <= 0 ? 0 : units <= 12 ? 1 : units <= 24 ? 2 : 3;
  block.setPermutation(block.permutation.withState(HAY_STATE, stage));
}

const fillSound = (block) => block.dimension.playSound("block.composter.fill", block.location, { pitch: levelPitch(unitsOf(block), HAY_RACK_CAPACITY) });

/** A feed bag of grass feed: as much as the rack has room for. */
function pourBag(block, player, bag) {
  const { kind, units: inBag } = readBag(bag);
  const units = unitsOf(block);
  const poured = kind === KIND.GRASS ? Math.min(inBag, HAY_RACK_CAPACITY - units) : 0;
  if (poured <= 0) return refuse(player); // empty, another feed, or a full rack
  writeBag(player, bag, kind, inBag - poured);
  store(block, units + poured);
  fillSound(block);
}

function fill(block, player) {
  const held = mainHand(player)?.getItem();
  if (held?.typeId === FEED_BAG) return pourBag(block, player, held);
  const feed = held && FEEDS[held.typeId];
  if (!feed) return; // the hay shows in the rack (hay state)
  if (feed.kind !== KIND.GRASS) return refuse(player); // grass feed only
  const units = unitsOf(block);
  const room = Math.floor((HAY_RACK_CAPACITY - units) / feed.units);
  const count = Math.min(room, player.isSneaking ? held.amount : 1);
  if (count <= 0) return refuse(player); // full
  consumeMainHand(player, count);
  store(block, units + count * feed.units);
  fillSound(block);
}

// ## Only a clean pen is remembered for the day, as in the trough: clearing the manure counts at once.
function penIsClean(block, day) {
  const data = getBlockData(block, { units: 0 });
  if (data.clean_day === day && data.clean_ok === true) return true;
  const ok = countBlocksNear(block, MANURE_BLOCK) <= CARE.MANURE_DIRTY_THRESHOLD;
  setBlockData(block, { ...data, clean_day: day, clean_ok: ok });
  return ok;
}

/** One clock pass: feeds every grass eater in range that has not eaten today. */
export function tickHayRack(block) {
  const animals = animalsNear(block);
  if (!animals.length) return;
  const day = today();
  let units = unitsOf(block);
  const before = units;
  // 1.1 動物動作: grass eaters at the rack are seen eating.
  if (units > 0) playAtBlock(block, animals, "eat", (e) => SPECIES[e.typeId]?.eats.includes(KIND.GRASS));
  const checkClean = cleanNeedEnabled();
  let clean = null;
  for (const animal of animals) {
    const species = SPECIES[animal.typeId];
    if (!species) continue;
    settleIfDue(animal, day);
    if (checkClean && !isMarkedToday(animal, "clean")) {
      if (clean === null) clean = penIsClean(block, day);
      if (clean) mark(animal, "clean");
    }
    if (units > 0 && species.eats.includes(KIND.GRASS) && !isMarkedToday(animal, "fed")) {
      mark(animal, "fed", { fed_tier: KIND_TIER[KIND.GRASS] ?? 1, fed_kind: KIND.GRASS });
      units--;
    }
  }
  if (units !== before) store(block, units);
}

/**
 * Gives back what is stored, a forage for each unit.
 * ## Never hay or wheat: the chaff cutter makes 18 forage of a bale, so bales handed back for
 * ## forage put in would double the hay every round.
 */
function spill(dimension, location, typeId) {
  const data = takeBlockData(dimension, location, null, typeId);
  const units = data?.units ?? 0;
  if (units <= 0) return;
  dropItems(dimension, FORAGE, units, { x: location.x + 0.5, y: location.y + 0.5, z: location.z + 0.5 });
}

const brokenType = (event) => event.brokenBlockPermutation?.type?.id;

export const hayRackComponent = {
  ...clockBlockEvents({
    onPlayerInteract({ block, player }) {
      if (player) fill(block, player);
    },
    onPlayerBreak(event) {
      spill(event.dimension ?? event.block.dimension, event.block.location, brokenType(event));
    },
  }),
  onBreak(event) {
    spill(event.dimension ?? event.block.dimension, event.block.location, brokenType(event));
  },
};

export function startHayRacks() {
  defineClockBlock(HAY_RACK, "hay_racks", tickHayRack);
  startBlockClock();
}
