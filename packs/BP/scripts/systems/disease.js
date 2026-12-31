// 1.1 疾病與獸醫 (企劃書 1.1 十、健康與系列整合).
//
// - Once a game day, for each Ranching animal near a player: if it has gone
//   two days without water, or (with M2's clean need on) its pen was not clean
//   yesterday or today, it falls ill with SICK_CHANCE. Soap used on it today
//   protects it from the dirt, not from thirst. Days the players were away do not count.
// - A sick animal gives no milk or eggs and does not breed (core/husbandry.js),
//   and its affection does not rise (care/state.js). It never dies of it.
// - What shows it: every clock pass, the sick animals nearest a player call low and
//   weak, with a few dark puffs over their heads.
// - 獸藥 (veterinary medicine) — or a remedy another add-on registered — cures it.
// - 肥皂 (soap): used on an animal it counts as groomed today and keeps the
//   dirt away for the day.
// - `/scriptevent kaleidoscope_ranching:config disease off` (or the notebook)
//   turns illness off and cures every sick animal it meets.

import { system, world } from "@minecraft/server";
import { isBaby, isRanchAnimal, sexOf, speciesOf } from "../core/animal.js";
import { registerClockTask } from "../core/clock.js";
import { emitRanchEvent } from "../core/events.js";
import { dp, rid } from "../core/ids.js";
import { registerEntityInteraction } from "../core/interact.js";
import { consumeMainHand } from "../core/inventory.js";
import { today } from "../core/time.js";
import { blockFxEnabled } from "../core/blockFrames.js";
import { cue, refuse, topOf, voice } from "../core/feedback.js";
import { cleanNeedEnabled, mark, readRecord } from "../care/state.js";

export const SICK_CHANCE = 0.2;
export const SICK = dp("sick");
export const CFG_DISEASE = "kr:cfg:disease";
const CHECKED_DAY = dp("disease_day");
const SOAPED_DAY = dp("soaped_day");
const RANGE = 64;
/** Blocks from a player within which a sick animal shows it, and how many do in one pass. */
export const SIGN_RANGE = 16;
export const SIGNS = 8;
const SIGN_SPREAD = 100; // ticks: their calls come one after another, not all at once
const PUFFS = 3;

/** Remedies: item id → true. Built-in medicine, plus register_remedy from other add-ons. */
const REMEDIES = new Set([rid("vet_medicine")]);

export function registerRemedy(itemId) {
  if (REMEDIES.has(itemId)) return false;
  REMEDIES.add(itemId);
  return true;
}

export const diseaseEnabled = () => world.getDynamicProperty(CFG_DISEASE) !== false;

export function isSick(animal) {
  try {
    return animal.getDynamicProperty(SICK) === true;
  } catch {
    return false;
  }
}


/** What puts this animal at risk today: "thirst", "dirt" or null. */
export function riskOf(animal, day = today()) {
  const rec = readRecord(animal);
  // ## Only days it was looked after count: with nobody near yesterday, nothing gave it water or
  // ## looked at its pen (care/rules.js settles such days as neutral too).
  if ((rec.care_day === day ? rec.prev_day : rec.care_day) !== day - 1) return null;
  if (typeof rec.water_day === "number" && day - rec.water_day >= 2) return "thirst";
  if (cleanNeedEnabled() && animal.getDynamicProperty(SOAPED_DAY) !== day) {
    if (typeof rec.clean_day === "number" && day - rec.clean_day >= 2) return "dirt";
  }
  return null;
}

/** The animal's daily check. Returns true if it fell ill now. */
export function checkHealth(animal, roll = Math.random()) {
  const day = today();
  if (animal.getDynamicProperty(CHECKED_DAY) === day) return false;
  animal.setDynamicProperty(CHECKED_DAY, day);
  if (!diseaseEnabled()) {
    if (isSick(animal)) cure(animal, "config");
    return false;
  }
  if (isSick(animal) || !riskOf(animal, day) || roll >= SICK_CHANCE) return false;
  animal.setDynamicProperty(SICK, true);
  emitRanchEvent("fell_ill", { animal: animal.typeId, entity: animal.id, cause: riskOf(animal, day) });
  return true;
}

export function cure(animal, by = "remedy") {
  if (!isSick(animal)) return false;
  animal.setDynamicProperty(SICK, undefined);
  emitRanchEvent("cured", { animal: animal.typeId, entity: animal.id, by });
  return true;
}

/** Starts within SIGN_SPREAD ticks: one weak, low call and PUFFS dark puffs over its head in two seconds. */
function showSick(animal) {
  const start = 1 + Math.floor(Math.random() * SIGN_SPREAD);
  for (let n = 0; n < PUFFS; n++) {
    system.runTimeout(() => {
      if (!animal.isValid || !isSick(animal)) return; // gone, or cured meanwhile
      if (n === 0) voice(animal, { pitch: 0.6, volume: 0.5 });
      if (blockFxEnabled()) cue(animal, undefined, { particle: "minecraft:basic_smoke_particle", y: topOf(animal) });
    }, start + n * 20);
  }
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** One clock pass: today's check for each animal near a player; the nearest sick ones show it. */
export function checkHealthNearPlayers() {
  const seen = new Set();
  const sick = new Map(); // animal → blocks from the nearest player
  for (const player of world.getAllPlayers()) {
    let entities = [];
    try {
      entities = player.dimension.getEntities({ location: player.location, maxDistance: RANGE });
    } catch {}
    for (const animal of entities) {
      if (!isRanchAnimal(animal)) continue;
      if (!seen.has(animal.id)) {
        seen.add(animal.id);
        checkHealth(animal);
      }
      const away = distance(animal.location, player.location);
      if (away <= SIGN_RANGE && isSick(animal)) sick.set(animal, Math.min(away, sick.get(animal) ?? Infinity));
    }
  }
  for (const [animal] of [...sick].sort((a, b) => a[1] - b[1]).slice(0, SIGNS)) showSick(animal);
}

function treat(player, animal, item) {
  if (!isSick(animal)) return refuse(player, animal); // not sick
  cure(animal, item);
  consumeMainHand(player);
  try {
    animal.dimension.spawnParticle("minecraft:heart_particle", { ...animal.location, y: animal.location.y + 1 });
  } catch {}
  voice(animal, { pitch: 1.2, particle: "minecraft:villager_happy", y: topOf(animal) }); // well again, it says so
}

export function soap(player, animal) {
  animal.setDynamicProperty(SOAPED_DAY, today());
  mark(animal, "groom");
  consumeMainHand(player);
  try {
    animal.dimension.playSound("bucket.empty_water", animal.location);
  } catch {}
}

export function startDisease() {
  registerClockTask("disease", checkHealthNearPlayers);
  // /scriptevent kaleidoscope_ranching:config disease off
  system.afterEvents.scriptEventReceive.subscribe(({ id, message }) => {
    if (id !== "kaleidoscope_ranching:config") return;
    const [key, value] = message.trim().split(/\s+/);
    if (key === "disease") world.setDynamicProperty(CFG_DISEASE, !["off", "false", "0"].includes(value));
  });
  registerEntityInteraction({
    id: "m11:remedy",
    priority: 40,
    match: ({ entity, item }) => Boolean(item) && REMEDIES.has(item.typeId) && isRanchAnimal(entity),
    handle: ({ player, entity, item }) => treat(player, entity, item.typeId),
  });
  // ## A plain bucket is the engine's own milking (cow, goat), which knows nothing of illness.
  registerEntityInteraction({
    id: "m11:sick_milk",
    priority: 40,
    match: ({ entity, item }) =>
      item?.typeId === "minecraft:bucket" && isSick(entity) && speciesOf(entity)?.dailyProduct?.via === "milking_pail" && sexOf(entity) === "female" && !isBaby(entity),
    handle: ({ player, entity }) => refuse(player, entity),
  });
  registerEntityInteraction({
    id: "m11:soap",
    priority: 40,
    match: ({ entity, item }) => item?.typeId === rid("soap") && isRanchAnimal(entity),
    handle: ({ player, entity }) => soap(player, entity),
  });
}
