// 水槽 (state water 0–3, one bucket fills it; one level is used per day in use)
// A water bottle adds one level; an empty hand draws from a water cauldron beside it.
// 自動飲水器 (never runs dry while touching a water source block).

import { playAtBlock } from "../core/actions.js";
import { CARE } from "../data/care_config.js";
import { SPECIES } from "../data/species.js";
import { settleIfDue, mark, isMarkedToday } from "../care/state.js";
import {
  today, getState, setStates, animalsNear, blockGet, blockSet, mainhand, setMainhand,
  isCreative,
} from "../utils/world_util.js";
import { ItemStack, system } from "@minecraft/server";
import { clockBlockEvents } from "../core/blockClock.js";
import { WASHING } from "../data/processing.js";
import { consumeMainHand, give } from "../core/inventory.js";
import { cue, refuse, levelPitch } from "../core/feedback.js";

const NS = "kaleidoscope_ranching";

const DROPS = 6;

/** Drops leaping off the water, two a tick. ## Rain's splash: it starts where it is put and needs no air there. */
function splash(block) {
  const { dimension, typeId } = block;
  const { x, y, z } = block.location;
  const off = () => (Math.random() - 0.5) * 0.7;
  for (let n = 0; n < DROPS; n++) {
    system.runTimeout(() => {
      try {
        if (dimension.getBlock({ x, y, z })?.typeId !== typeId) return;
        dimension.spawnParticle("minecraft:rain_splash_particle", { x: x + 0.5 + off(), y: y + 0.4, z: z + 0.5 + off() });
      } catch {}
    }, 1 + Math.floor(n / 2));
  }
}

/** 1.1 清洗: washes one held piece of offal for one level of water. Returns true if the held item was washable. */
function wash(block, player, held) {
  if (!held?.typeId.startsWith(`${NS}:`)) return false;
  const out = WASHING[held.typeId.slice(NS.length + 1)];
  if (!out) return false;
  const level = getState(block, "water");
  if (level <= 0) {
    refuse(player);
    return true;
  }
  consumeMainHand(player);
  give(player, `${NS}:${out}`, 1);
  setStates(block, { water: level - 1 });
  // The water left shows in the trough's model; the splash drops in pitch as it runs low.
  cue(block, "bucket.empty_water", { pitch: levelPitch(level - 1, CARE.WATER_LEVELS_PER_BUCKET) });
  splash(block);
  return true;
}

// A water bottle (minecraft:potion holding plain water) pours in one level and gives the bottle back.
/** Whether the item is a bottle of plain water. */
export function isWaterBottle(item) {
  if (item?.typeId !== "minecraft:potion") return false;
  try {
    const id = item.getComponent("minecraft:potion")?.potionEffectType?.id;
    return typeof id === "string" && id.replace(/^minecraft:/, "").toLowerCase() === "water";
  } catch {
    return false;
  }
}

function pourBottle(block, player) {
  const level = getState(block, "water") ?? 0;
  const max = CARE.WATER_LEVELS_PER_BUCKET;
  if (level >= max) return refuse(player); // already full
  const next = Math.min(max, level + CARE.WATER_LEVELS_PER_BOTTLE);
  setStates(block, { water: next });
  if (!isCreative(player)) {
    consumeMainHand(player);
    give(player, "minecraft:glass_bottle", 1);
  }
  cue(block, "bucket.empty_water", { volume: 0.6, pitch: levelPitch(next, max) });
  splash(block);
}

// Used with an empty hand next to a cauldron of water: the trough draws from it, one level
// per CAULDRON_FILL_PER_LEVEL of the cauldron, until the trough is full or the cauldron empty.
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];

/** The water cauldrons beside a block that hold at least one trough level. */
export function waterCauldronsBeside(block) {
  const { x, y, z } = block.location;
  const found = [];
  for (const [dx, dy, dz] of SIDES) {
    try {
      const b = block.dimension.getBlock({ x: x + dx, y: y + dy, z: z + dz });
      if (b?.typeId !== "minecraft:cauldron") continue;
      const liquid = b.permutation.getState("cauldron_liquid");
      if (liquid !== undefined && liquid !== "water") continue;
      if ((b.permutation.getState("fill_level") ?? 0) >= CARE.CAULDRON_FILL_PER_LEVEL) found.push(b);
    } catch {}
  }
  return found;
}

/** Fills the trough from the cauldrons beside it; false if there was nothing to draw. */
function drawFromCauldron(block, player) {
  const max = CARE.WATER_LEVELS_PER_BUCKET;
  let level = getState(block, "water") ?? 0;
  const cauldrons = waterCauldronsBeside(block);
  if (!cauldrons.length) return false;
  if (level >= max) {
    refuse(player); // already full
    return true;
  }
  for (const cauldron of cauldrons) {
    let fill = cauldron.permutation.getState("fill_level");
    while (level < max && fill >= CARE.CAULDRON_FILL_PER_LEVEL) {
      fill -= CARE.CAULDRON_FILL_PER_LEVEL;
      level++;
    }
    cauldron.setPermutation(cauldron.permutation.withState("fill_level", fill));
    if (level >= max) break;
  }
  setStates(block, { water: level });
  cue(block, "bucket.empty_water", { pitch: levelPitch(level, max) });
  splash(block);
  return true;
}

const NEIGHBOURS = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0], [0, 1, 0]];

export function touchesWaterSource(block) {
  const { x, y, z } = block.location;
  for (const [dx, dy, dz] of NEIGHBOURS) {
    try {
      const b = block.dimension.getBlock({ x: x + dx, y: y + dy, z: z + dz });
      if (!b) continue;
      if (b.typeId === "minecraft:water" || b.typeId === "minecraft:flowing_water") {
        const depth = b.permutation.getState("liquid_depth");
        if (depth === undefined || depth === 0) return true;
      }
      if (b.isWaterlogged) return true;
    } catch {}
  }
  return false;
}

function waterAnimals(block, auto) {
  const animals = animalsNear(block);
  if (animals.length === 0) return;
  const day = today();
  // ## Also when it is dry: a day at an empty trough is a day without water (systems/disease.js).
  for (const e of animals) if (SPECIES[e.typeId]) settleIfDue(e, day);
  const level = auto ? 1 : getState(block, "water");
  // ## A level serves the whole herd for its day, so the last one still counts for those whose turn
  // ## comes in a later pass (animalsNear).
  if (level <= 0 && blockGet(block, "used_day") !== day) return;
  if (auto && !touchesWaterSource(block)) return;
  // 1.1 動物動作: animals at the trough are seen drinking.
  playAtBlock(block, animals, "drink", (e) => Boolean(SPECIES[e.typeId]));
  let used = false;
  for (const e of animals) {
    if (!SPECIES[e.typeId]) continue;
    if (!isMarkedToday(e, "water")) {
      mark(e, "water");
      used = true;
    }
  }
  if (used && !auto && blockGet(block, "used_day") !== day) {
    blockSet(block, "used_day", day);
    setStates(block, { water: level - 1 });
  }
}

export const tickWaterTrough = (block) => waterAnimals(block, false);
export const tickAutoWaterer = (block) => waterAnimals(block, true);

export const waterTroughComponent = clockBlockEvents({
  onPlayerInteract({ block, player }) {
    if (!player) return;
    const held = mainhand(player);
    if (wash(block, player, held)) return;
    if (isWaterBottle(held)) return pourBottle(block, player);
    if (!held) return void drawFromCauldron(block, player);
    if (held?.typeId !== "minecraft:water_bucket") return;
    if ((getState(block, "water") ?? 0) >= CARE.WATER_LEVELS_PER_BUCKET) return refuse(player); // already full
    // ## The water level shows in the trough's model (water state); no read-out.
    setStates(block, { water: CARE.WATER_LEVELS_PER_BUCKET });
    if (!isCreative(player)) setMainhand(player, new ItemStack("minecraft:bucket", 1));
    cue(block, "bucket.empty_water");
    splash(block);
  },
});

export const autoWatererComponent = clockBlockEvents({
  // Touching water: it bubbles and gurgles. Dry: a "no" (and no bubbles).
  onPlayerInteract({ block, player }) {
    if (!player) return;
    if (!touchesWaterSource(block)) return refuse(player);
    cue(block, "bucket.fill_water", { volume: 0.6 });
    splash(block);
  },
});
