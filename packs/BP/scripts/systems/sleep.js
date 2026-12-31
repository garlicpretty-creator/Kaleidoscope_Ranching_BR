// 1.1 動物作息 (企劃書 1.1 十一、動物作息): animals lie down at night.
//
// - From SLEEP_START (13000) to WAKE (23000) an animal near a player that is
//   not on a lead (which also covers the hitching post and the milking rack)
//   falls asleep: the `fall_asleep` event stops it moving (entity group
//   `sleeping`) and sets the synced `sleeping` property the client poses on.
// - At dawn the animals wake one by one within WAKE_SPREAD ticks of the first
//   clock pass after WAKE (the rooster crows on that same pass).
// - Waking early: being hurt, a lead or lasso, a hostile within HOSTILE_RANGE
//   (a male goose keeps watch: GOOSE_WATCH_RANGE), being pushed by a player,
//   the cowbell or the herding horn. A woken animal lies down again after
//   RESLEEP_TICKS of quiet; after the cowbell or the horn it stays up as long as
//   the call or the drive lasts (CALL_QUIET). Nor does an animal with a rider lie
//   down. Walking up, petting and bottle feeding do not wake.
// - Once a night, when it falls asleep: sheltered (a block overhead) and next
//   to a hay rack or a rug → 睡得好, +SLEPT_WELL_POINTS affection. Out in the
//   open where it snows (snow or ice by its feet) without a blanket → a cold
//   night, -COLD_NIGHT_POINTS. Yaks do not feel the cold.
// - `/scriptevent kaleidoscope_ranching:config sleep off` (or the notebook's
//   settings page) turns the routine off; sleeping animals wake up.
//
// ## The clock task decides who sleeps; a faster interval only looks at the
// ## animals that are asleep, so waking stays responsive without scanning.

import { BlockVolume, system, world } from "@minecraft/server";
import { isRanchAnimal } from "../core/animal.js";
import { registerClockTask } from "../core/clock.js";
import { emitRanchEvent } from "../core/events.js";
import { dp, rid } from "../core/ids.js";
import { today } from "../core/time.js";
import { addAffection } from "../care/state.js";
import { sexOf } from "../core/animal.js";
import { animalByType } from "../core/content.js";

export const SLEEP_START = 13000;
export const WAKE = 23000;
export const WAKE_SPREAD = 200;
export const RESLEEP_TICKS = 100;
/** Ticks every animal in earshot stays up: a bell call lasts a minute, a drive (HERD_TICKS) half of one. */
export const CALL_QUIET = { cowbell: 1200, horn: 600 };
export const HOSTILE_RANGE = 10;
export const GOOSE_WATCH_RANGE = 16;
export const SLEPT_WELL_POINTS = 4;
export const COLD_NIGHT_POINTS = 4;
const RANGE = 64;
const CHECK_INTERVAL = 20;
/** The sleepers are looked at in this many shares, spread over CHECK_INTERVAL. */
const CHECK_SHARES = 5;

/** Poses register_animal may name (1.1 API); built-in animals pose by their model. */
export const SLEEP_POSES = ["lie", "side", "roost", "curl"];
export const SLEEPING = "kaleidoscope_ranching:sleeping";
export const CFG_SLEEP = "kr:cfg:sleep";
const WOKE_AT = dp("woke_at");
const WOKE_QUIET = dp("woke_quiet"); // only after a call: how long it stays up instead of RESLEEP_TICKS
const NIGHT_DONE = dp("sleep_night");
export const BLANKET = dp("blanket");
/** How the last settled night went: "slept_well", "cold" or "plain" (observation journal). */
export const LAST_NIGHT = dp("last_night");

const COZY_BLOCKS = [rid("hay_rack"), rid("rug")];
const COLD_BLOCKS = ["minecraft:snow_layer", "minecraft:snow", "minecraft:powder_snow", "minecraft:ice", "minecraft:packed_ice", "minecraft:blue_ice"];
const HOSTILE_FAMILIES = ["monster"];

const sleepers = new Set();

export function sleepEnabled() {
  return world.getDynamicProperty(CFG_SLEEP) !== false;
}

export function isAsleep(animal) {
  try {
    return animal.getProperty(SLEEPING) === true;
  } catch {
    return false;
  }
}

const isNight = (time = world.getTimeOfDay()) => time >= SLEEP_START && time < WAKE;

/** The night an evening or early-morning tick belongs to (the day it began). */
const nightOf = () => (world.getTimeOfDay() < SLEEP_START ? today() - 1 : today());

function isLeashed(animal) {
  try {
    return animal.getComponent("minecraft:leashable")?.isLeashed === true;
  } catch {
    return false;
  }
}

function isRidden(animal) {
  try {
    return animal.getComponent("minecraft:rideable")?.getRiders().length > 0;
  } catch {
    return false;
  }
}

function blockAt(dimension, x, y, z) {
  try {
    return dimension.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
  } catch {
    return undefined;
  }
}

/** A solid block somewhere in the 8 blocks above the animal. */
export function isSheltered(animal) {
  const { x, y, z } = animal.location;
  for (let dy = 2; dy <= 8; dy++) {
    const block = blockAt(animal.dimension, x, y + dy, z);
    if (block && !block.isAir && !block.isLiquid) return true;
  }
  return false;
}

/** Whether one of the blocks lies within `radius` of the animal, a block up or down.
 *  ## One search by the game: a whole herd lies down in the same tick. */
function near(animal, typeIds, radius) {
  const [x, y, z] = [animal.location.x, animal.location.y, animal.location.z].map(Math.floor);
  const volume = new BlockVolume({ x: x - radius, y: y - 1, z: z - radius }, { x: x + radius, y: y + 1, z: z + radius });
  try {
    for (const _ of animal.dimension.getBlocks(volume, { includeTypes: typeIds }, true).getBlockLocationIterator()) return true;
  } catch {}
  return false;
}

export const isCold = (animal) => near(animal, COLD_BLOCKS, 2);

/** Once a night: the shelter bonus or the cold. Returns "slept_well", "cold" or null. */
export function settleNight(animal) {
  const night = nightOf();
  if (animal.getDynamicProperty(NIGHT_DONE) === night) return null;
  animal.setDynamicProperty(NIGHT_DONE, night);
  const result = nightResult(animal);
  animal.setDynamicProperty(LAST_NIGHT, result ?? "plain");
  return result;
}

function nightResult(animal) {
  const sheltered = isSheltered(animal);
  if (sheltered && near(animal, COZY_BLOCKS, 4)) {
    addAffection(animal, SLEPT_WELL_POINTS);
    emitRanchEvent("slept_well", { animal: animal.typeId, entity: animal.id });
    return "slept_well";
  }
  const hardy = animal.typeId === rid("yak") || animalByType(animal.typeId)?.coldHardy === true;
  if (!sheltered && !hardy && animal.getDynamicProperty(BLANKET) !== true && isCold(animal)) {
    addAffection(animal, -COLD_NIGHT_POINTS);
    return "cold";
  }
  return null;
}

export function fallAsleep(animal) {
  if (isAsleep(animal)) return false;
  try {
    animal.triggerEvent("kaleidoscope_ranching:fall_asleep");
  } catch {
    return false;
  }
  sleepers.add(animal.id);
  settleNight(animal);
  emitRanchEvent("fell_asleep", { animal: animal.typeId, entity: animal.id });
  return true;
}

export function wakeUp(animal, reason = "dawn") {
  // ## An animal that lay down in this very tick does not show it yet, but is in the list.
  const lying = sleepers.delete(animal.id);
  if (!lying && !isAsleep(animal)) return false;
  try {
    animal.triggerEvent("kaleidoscope_ranching:wake_up");
  } catch {
    return false;
  }
  // ## World time, not system.currentTick: the tick count starts again at 0 when the world reloads.
  if (reason !== "dawn") animal.setDynamicProperty(WOKE_AT, world.getAbsoluteTime());
  animal.setDynamicProperty(WOKE_QUIET, undefined);
  emitRanchEvent("woke", { animal: animal.typeId, entity: animal.id, reason });
  return true;
}

/**
 * Wakes every sleeping ranch animal within `radius` of a location (cowbell, horn).
 * ## The call keeps those already awake up as well: they follow it too.
 */
export function wakeNear(dimension, location, radius, reason) {
  let woken = 0;
  for (const entity of dimension.getEntities({ location, maxDistance: radius })) {
    if (!isRanchAnimal(entity)) continue;
    if (wakeUp(entity, reason)) woken++;
    if (!CALL_QUIET[reason]) continue;
    entity.setDynamicProperty(WOKE_AT, world.getAbsoluteTime());
    entity.setDynamicProperty(WOKE_QUIET, CALL_QUIET[reason]);
  }
  return woken;
}

/** Whether the cowbell rang for it so lately that it may still be following (systems/cowbell.js). */
export function underCall(animal) {
  if (animal.getDynamicProperty(WOKE_QUIET) !== CALL_QUIET.cowbell) return false;
  const since = world.getAbsoluteTime() - animal.getDynamicProperty(WOKE_AT);
  return since >= 0 && since < CALL_QUIET.cowbell;
}

function canSleepNow(animal) {
  if (isLeashed(animal) || isRidden(animal)) return false;
  const woke = animal.getDynamicProperty(WOKE_AT);
  const now = world.getAbsoluteTime();
  // ## A stamp from the future (saved by an older build as a tick count, or /time set back) is stale.
  return typeof woke !== "number" || woke > now || now - woke >= (animal.getDynamicProperty(WOKE_QUIET) ?? RESLEEP_TICKS);
}

/** One clock pass: animals near players lie down at night and get up at dawn. */
export function settleSleep() {
  const getUp = (animal) => system.runTimeout(() => animal.isValid && wakeUp(animal), Math.floor(Math.random() * WAKE_SPREAD));
  const night = isNight() && sleepEnabled();
  const seen = new Set();
  for (const player of world.getAllPlayers()) {
    let entities = [];
    try {
      entities = player.dimension.getEntities({ location: player.location, maxDistance: RANGE });
    } catch {}
    for (const animal of entities) {
      if (seen.has(animal.id) || !isRanchAnimal(animal)) continue;
      seen.add(animal.id);
      if (night) {
        if (isAsleep(animal)) sleepers.add(animal.id); // ## asleep since before a reload: watch it again
        else if (canSleepNow(animal)) fallAsleep(animal);
      } else if (isAsleep(animal)) {
        getUp(animal);
      }
    }
  }
  if (night) return;
  // ## Those that lay down near a player who has since gone, on land that stays loaded.
  for (const id of sleepers) {
    const animal = seen.has(id) ? undefined : world.getEntity(id);
    if (animal?.isValid) getUp(animal);
  }
}

function hostileNear(animal, range) {
  try {
    return animal.dimension.getEntities({ location: animal.location, maxDistance: range, families: HOSTILE_FAMILIES }).length > 0;
  } catch {
    return false;
  }
}

function pushedByPlayer(animal) {
  try {
    return animal.dimension.getEntities({ type: "minecraft:player", location: animal.location, maxDistance: 0.8 }).length > 0;
  } catch {
    return false;
  }
}

/** The fast check on sleeping animals only (all of them, or the given share). */
export function checkSleepers(ids = [...sleepers]) {
  for (const id of ids) {
    const animal = world.getEntity(id);
    if (!animal?.isValid) {
      sleepers.delete(id);
      continue;
    }
    // The guards (the gander, 1.1 追加 the alpaca male) sleep lightly.
    const watchful = (animal.typeId === rid("goose") || animal.typeId === rid("alpaca")) && sexOf(animal) === "male";
    if (isLeashed(animal)) wakeUp(animal, "lead");
    else if (hostileNear(animal, watchful ? GOOSE_WATCH_RANGE : HOSTILE_RANGE)) wakeUp(animal, "hostile");
    else if (isRidden(animal) || pushedByPlayer(animal)) wakeUp(animal, "pushed");
  }
}

/** Looks at every sleeper once per CHECK_INTERVAL, a share at a time, so a big herd is not all searched round in one tick. */
function watchSleepers() {
  let due = [];
  let share = 0;
  let beat = 0; // ## its own count: the interval need not start on a round tick
  system.runInterval(() => {
    if (beat++ % CHECK_SHARES === 0) {
      due = [...sleepers];
      share = Math.ceil(due.length / CHECK_SHARES);
    }
    if (due.length) checkSleepers(due.splice(0, share));
  }, CHECK_INTERVAL / CHECK_SHARES);
}

export function startSleep() {
  registerClockTask("sleep", settleSleep);
  watchSleepers();
  world.afterEvents.entityHurt.subscribe(({ hurtEntity, damage }) => {
    // ## Damage 0 is a fall that did no harm (a goat's), not a hurt.
    if (damage > 0 && isRanchAnimal(hurtEntity)) wakeUp(hurtEntity, "hurt");
  });
  system.afterEvents.scriptEventReceive.subscribe(({ id, message }) => {
    if (id !== "kaleidoscope_ranching:config") return;
    const [key, value] = message.trim().split(/\s+/);
    if (key !== "sleep") return;
    const on = !["off", "false", "0"].includes(value);
    world.setDynamicProperty(CFG_SLEEP, on);
    if (!on) for (const player of world.getAllPlayers()) wakeNear(player.dimension, player.location, RANGE, "config");
  });
}
