// 牧鈴 (cowbell): ring it and nearby animals that trust you follow you.
//
// Every Ranching animal within 32 blocks with at least BOND_HEARTS hearts is
// "called" for one minute: it follows a player holding the cowbell, like
// animals follow wheat, from much farther away (entity group `called`, made by
// tools/gen_entities.mjs, which also ends it on a timer).

import { system } from "@minecraft/server";
import { getAffection } from "../core/husbandry.js";
import { isRanchAnimal } from "../core/animal.js";
import { voice } from "../core/feedback.js";
import { wakeNear } from "./sleep.js";

export const CALL_RADIUS = 32;
/** Hearts (0-5) an animal needs before it answers the bell. */
export const BOND_HEARTS = 3;
/** Animals heard answering one ring, and the ticks their answers are spread over. */
export const ANSWERS = 8;
export const ANSWER_TICKS = 30;

/** The animals nearest the player answer, one after another: a herd calling in one tick is only noise. */
function answer(player, animals) {
  const far = ({ location: a }) => (a.x - player.location.x) ** 2 + (a.y - player.location.y) ** 2 + (a.z - player.location.z) ** 2;
  for (const animal of [...animals].sort((a, b) => far(a) - far(b)).slice(0, ANSWERS)) {
    system.runTimeout(() => {
      if (animal.isValid) voice(animal);
    }, 1 + Math.floor(Math.random() * ANSWER_TICKS));
  }
}

export function ring(player) {
  wakeNear(player.dimension, player.location, CALL_RADIUS, "cowbell");
  const animals = player.dimension
    .getEntities({ location: player.location, maxDistance: CALL_RADIUS })
    .filter((entity) => isRanchAnimal(entity) && getAffection(entity) >= BOND_HEARTS);
  const called = [];
  for (const animal of animals) {
    try {
      animal.triggerEvent("kaleidoscope_ranching:called");
      called.push(animal);
    } catch {}
  }
  answer(player, called);
  player.dimension.playSound("block.bell.hit", player.location);
  // Nobody bonded in earshot: only the bell, no answer.
  return called.length;
}

export const cowbellItemComponent = {
  onUse({ source }) {
    if (source?.typeId === "minecraft:player") system.run(() => ring(source));
  },
};
