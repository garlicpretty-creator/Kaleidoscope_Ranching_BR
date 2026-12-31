// Animals saved by 1.2.0, or by a test build of 1.2.1, are put right as they load.
//
// ## Ending the night (`wake_up`) or a cowbell call (`uncalled`) used to take the animal's own
// ## movement speed, or its following of food, away for good (tools/gen_entities.mjs, buildEntity).
// ## The loss is saved with the animal, so a better entity file does not bring it back; the same
// ## two events, which now add it again, do.
//
// ## Before 1.2.1 an animal cared for by hand could still despawn. Its care record tells it apart
// ## from a wild one, so it is kept from now on.

import { world } from "@minecraft/server";
import { isRanchAnimal, keep } from "../core/animal.js";
import { dp, rid, shortId } from "../core/ids.js";
import { LAST_MILKED_DAY } from "./milking.js";
import { isAsleep, underCall } from "./sleep.js";

/** Set once an animal has had its following of food put back. ## Scripts cannot see that it is missing. */
const FOLLOWS_FOOD = dp("follows_food");
const DIMENSIONS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];

const CARE_DAYS = ["fed_day", "water_day", "groom_day", "treat_day", "salt_day"].map((field) => `kr:${field}`);

/** Whether a player has looked after `animal`, by hand or with a trough, a post or a salt lick. */
const caredFor = (animal) => [...CARE_DAYS, LAST_MILKED_DAY].some((key) => animal.getDynamicProperty(key) !== undefined);

export function repair(animal) {
  if (!shortId(animal?.typeId) || !isRanchAnimal(animal)) return; // other add-ons mend their own animals
  try {
    if (animal.getComponent("minecraft:movement")?.defaultValue === 0 && !isAsleep(animal)) animal.triggerEvent(rid("wake_up"));
    if (animal.getDynamicProperty(FOLLOWS_FOOD) === true) return;
    if (caredFor(animal)) keep(animal);
    // A call still going on ends by itself; the animal is looked at again the next time it loads.
    if (underCall(animal)) return;
    animal.triggerEvent(rid("uncalled"));
    animal.setDynamicProperty(FOLLOWS_FOOD, true);
  } catch {}
}

export function startRepair() {
  world.afterEvents.entityLoad.subscribe(({ entity }) => repair(entity));
  // Those the world opened with, in case they loaded before this script listened.
  world.afterEvents.worldLoad.subscribe(() => {
    for (const id of DIMENSIONS) for (const entity of world.getDimension(id).getEntities()) repair(entity);
  });
}
