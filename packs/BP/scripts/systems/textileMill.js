// 1.2 工業更新 M20 紡織廠 (docs/1.2_企劃書.md 六, data/machines.js).
//
// 動力紡紗機, 動力織布機 and 鞣製槽 are ordinary machines (systems/machines.js).
// 剪毛站 shearing station (2 轉): each clock pass with power it shears the adults that walk up to
//   it or are tied up beside it (within SHEARING_STATION.radius blocks), into the container below:
//   sheep and alpacas as shears would (they regrow by grazing), goats, yaks and rabbits once a day
//   each for their cashmere, hair and fur. Without a container below it shears nothing.
//
// No text on screen: the blades turn while it works, and the shears are heard.

import { system } from "@minecraft/server";
import { isBaby } from "../core/animal.js";
import { defineClockBlock } from "../core/blockClock.js";
import { containerOf, putInto } from "../core/containers.js";
import { cue } from "../core/feedback.js";
import { rid, shortId } from "../core/ids.js";
import { dropItems } from "../core/inventory.js";
import { today } from "../core/time.js";
import { SHEARING_STATION } from "../data/machines.js";
import { animalsNear } from "../utils/world_util.js";
import { machineSpeed, machineTurning, powerBlockEvents, registerMachine, workedLastPass } from "./power.js";
import { fleeceOf, shearable } from "./vanillaParity.js";

const STATION = rid("shearing_station");
/** The day a goat, yak or rabbit was last combed by a station (on the animal). */
export const SHORN_DAY = "kr:shorn_day";
/**
 * The day a sheep or alpaca was last sent the shear event, until it is seen shorn.
 * ## Blocks tick further out than animals: on an animal that stands still out there the event does
 * ## nothing yet, and without this the station would take a fleece off it on every pass.
 */
export const SHEAR_SENT = "kr:shear_sent";

/** What the station takes off `animal` now: an ItemStack-like { typeId, amount }, or undefined. */
function shear(animal, day) {
  if (shearable(animal)) {
    const stack = fleeceOf[animal.typeId](animal);
    animal.triggerEvent("kaleidoscope_ranching:shear");
    animal.setDynamicProperty(SHEAR_SENT, day);
    system.runTimeout(() => animal.isValid && forgetIfShorn(animal), 2);
    return { typeId: stack.typeId, amount: stack.amount };
  }
  const daily = SHEARING_STATION.daily[shortId(animal.typeId)];
  if (!daily || isBaby(animal) || animal.getDynamicProperty(SHORN_DAY) === day) return undefined;
  animal.setDynamicProperty(SHORN_DAY, day);
  return { typeId: rid(daily), amount: 1 };
}

/** The event has arrived: the animal can be shorn again as soon as its fleece is back. */
function forgetIfShorn(animal) {
  if (animal.hasComponent("minecraft:is_sheared")) animal.setDynamicProperty(SHEAR_SENT, undefined);
}

/** Whether the station would take anything off `animal` now (without doing it). */
function wouldShear(animal, day) {
  if (shearable(animal)) return animal.getDynamicProperty(SHEAR_SENT) !== day;
  if (animal.getDynamicProperty(SHEAR_SENT) !== undefined) forgetIfShorn(animal);
  const daily = SHEARING_STATION.daily[shortId(animal.typeId)];
  return !!daily && !isBaby(animal) && animal.getDynamicProperty(SHORN_DAY) !== day;
}

/** One clock pass: how many animals it sheared. */
export function tickShearingStation(block) {
  const speed = machineSpeed(block);
  const below = containerOf(block.below());
  let sheared = 0;
  if (speed > 0 && below) {
    const day = today();
    for (const animal of animalsNear(block, SHEARING_STATION.radius)) {
      if (!wouldShear(animal, day)) continue;
      const got = shear(animal, day);
      if (!got) continue;
      const left = putInto(below, got.typeId, got.amount);
      if (left) dropItems(block.dimension, got.typeId, left, animal.location);
      sheared++;
    }
    if (sheared) cue(block, "mob.sheep.shear");
  }
  machineTurning(block, speed > 0 && sheared > 0);
  return sheared;
}

export const shearingComponent = powerBlockEvents();

let started = false;
/** Call after startPower(), so the station ticks after the sources. */
export function startTextileMill() {
  if (started) return;
  started = true;
  registerMachine(STATION, { demand: SHEARING_STATION.demand, working: workedLastPass });
  system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
    blockComponentRegistry.registerCustomComponent(STATION, shearingComponent);
  });
  defineClockBlock(STATION, "machine_shearing_station", tickShearingStation);
}
