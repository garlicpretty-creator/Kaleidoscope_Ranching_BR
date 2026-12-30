// M3: Ranching animals drop only a carcass when they die.
//
// ## The entity loot table is empty (tools/gen_entities.mjs); the carcass is
// ## spawned here instead because a large carcass carries data the butcher
// ## rack needs: the animal's sex (males yield more) and, for sheep, the wool
// ## colour when it still had its fleece. Item dynamic properties only work on
// ## items that do not stack, which is why large carcasses stack to 1.
//
// ## Cookery drops its oil from a vanilla pig killed with a kitchen knife. Every pig is a
// ## Ranching pig here, so the oil drops from this file, by Cookery's own rule
// ## (its events/knifeLoot.js, which does not leave young pigs out either).

import { ItemStack, world } from "@minecraft/server";
import { isBaby, sexOf, speciesOf } from "../core/animal.js";
import { dp, rid } from "../core/ids.js";
import { mainHand } from "../core/inventory.js";
import { KNIFE_TAG } from "../data/butcher.js";

export const CARCASS_MALE = dp("carcass_male");
export const CARCASS_WOOL = dp("carcass_wool");

const OIL = "kaleidoscope_cookery:oil";

/** How much oil a pig killed by `killer` drops: 1-2 with a kitchen knife, more with Looting. */
function oilFrom(killer) {
  if (killer?.typeId !== "minecraft:player") return 0;
  const held = mainHand(killer)?.getItem();
  if (!held?.hasTag(KNIFE_TAG)) return 0;
  let looting = 0;
  try {
    looting = held.getComponent("minecraft:enchantable")?.getEnchantment("looting")?.level ?? 0;
  } catch {}
  return 1 + Math.floor(Math.random() * 2) + (looting > 0 ? Math.floor(Math.random() * (looting + 1)) : 0);
}

export function startCarcassDrops() {
  world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => {
    let species, isPig, baby, male, wool, dimension, location;
    try {
      species = speciesOf(deadEntity);
      if (!species) return;
      isPig = deadEntity.typeId === rid("pig");
      baby = isBaby(deadEntity);
      male = sexOf(deadEntity) === "male";
      // 1.1 追加: the alpaca keeps its fleece the same way (the colour does not matter there).
      if ((species.id === "sheep" || species.id === "alpaca") && !deadEntity.hasComponent("minecraft:is_sheared")) {
        wool = deadEntity.getComponent("minecraft:color")?.value ?? 0;
      }
      dimension = deadEntity.dimension;
      location = deadEntity.location;
    } catch {
      return;
    }
    if (isPig) {
      try {
        const oil = oilFrom(damageSource?.damagingEntity);
        if (oil) dimension.spawnItem(new ItemStack(OIL, oil), location);
      } catch {
        // no Cookery in this world: no oil
      }
    }
    // ## Animals other add-ons register may have no carcass (docs/API.md).
    if (baby || !species.carcass) return;

    const carcass = new ItemStack(rid(species.carcass), 1);
    if (species.largeCarcass) {
      carcass.setDynamicProperty(CARCASS_MALE, male);
      if (wool !== undefined) carcass.setDynamicProperty(CARCASS_WOOL, wool);
    }
    dimension.spawnItem(carcass, location);
  });
}
