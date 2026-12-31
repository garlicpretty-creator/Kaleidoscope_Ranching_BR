// M1: vanilla behaviours the Ranching replacements must keep.
//
// - Shears on an unsheared adult sheep drop 1–3 wool of its colour.
// - Dye on a sheep recolours it.
// - Shears take the saddle off a pig nobody rides.
// - A saddled pig drops its saddle on death.

import { ItemStack, world } from "@minecraft/server";
import { isBaby, keep } from "../core/animal.js";
import { cue } from "../core/feedback.js";
import { rid } from "../core/ids.js";
import { registerEntityInteraction } from "../core/interact.js";
import { consumeMainHand, damageMainHand, give } from "../core/inventory.js";
import { justBared } from "./workAnimals.js";

const SHEEP = rid("sheep");
// 1.1 追加: the alpaca is sheared with shears too, for its own fleece.
const ALPACA = rid("alpaca");
const ALPACA_WOOL = rid("alpaca_wool");
// Mirrors minecraft:color for the client (the render controller picks the wool texture from it).
const WOOL_COLOR = rid("wool_color");
const PIG = rid("pig");

// Index = Bedrock colour value.
const COLORS = [
  "white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray",
  "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black",
];

const DYES = new Map(COLORS.map((color, index) => [`minecraft:${color}_dye`, index]));
// Legacy items that also dye in Bedrock.
DYES.set("minecraft:bone_meal", 0);
DYES.set("minecraft:lapis_lazuli", 11);
DYES.set("minecraft:cocoa_beans", 12);
DYES.set("minecraft:ink_sac", 15);

const saddled = (entity) => entity.typeId === PIG && entity.hasComponent("minecraft:is_saddled");

function ridden(entity) {
  try {
    return entity.getComponent("minecraft:rideable")?.getRiders().length > 0;
  } catch {
    return false;
  }
}

function colorOf(sheep) {
  try {
    return sheep.getComponent("minecraft:color")?.value ?? 0;
  } catch {
    return 0;
  }
}

// Shears on an unsheared adult: the sheep gives 1–3 wool of its colour, the alpaca (1.1 追加) 1–2 of its fleece.
// 1.2 M20: the shearing station (systems/textileMill.js) shears with these too.
export const fleeceOf = {
  [SHEEP]: (entity) => new ItemStack(`minecraft:${COLORS[colorOf(entity) & 15]}_wool`, 1 + Math.floor(Math.random() * 3)),
  [ALPACA]: () => new ItemStack(ALPACA_WOOL, 1 + Math.floor(Math.random() * 2)),
};

/** Whether shears would shear this animal now. */
export const shearable = (entity) => Boolean(fleeceOf[entity.typeId]) && !isBaby(entity) && !entity.hasComponent("minecraft:is_sheared");

export function startVanillaParity() {
  registerEntityInteraction({
    id: "m1:dye_sheep",
    priority: 60,
    match: ({ entity, item }) => entity.typeId === SHEEP && DYES.has(item?.typeId) && colorOf(entity) !== DYES.get(item.typeId),
    handle: ({ player, entity, item }) => {
      entity.triggerEvent(`kaleidoscope_ranching:set_color_${DYES.get(item.typeId)}`);
      consumeMainHand(player);
      cue(entity, "sign.dye.use");
    },
  });

  registerEntityInteraction({
    id: "m1:shear",
    priority: 60,
    match: ({ player, entity, item }) =>
      item?.typeId === "minecraft:shears" && shearable(entity) && !(player.isSneaking && justBared(entity)),
    handle: ({ player, entity }) => {
      entity.dimension.spawnItem(fleeceOf[entity.typeId](entity), entity.location);
      entity.triggerEvent("kaleidoscope_ranching:shear");
      entity.dimension.playSound("mob.sheep.shear", entity.location);
      damageMainHand(player);
    },
  });

  registerEntityInteraction({
    id: "m1:unsaddle",
    priority: 60,
    match: ({ entity, item }) => item?.typeId === "minecraft:shears" && saddled(entity) && !ridden(entity),
    handle: ({ player, entity }) => {
      if (!saddled(entity)) return; // two clicks in one tick: one saddle
      entity.triggerEvent("kaleidoscope_ranching:on_unsaddled");
      give(player, "minecraft:saddle");
      damageMainHand(player);
      cue(entity, "mob.horse.leather", { pitch: 0.8 });
    },
  });

  // Sheep saved before wool_color existed load with it at 0 (white); copy their real colour over.
  // A pig saddled before 1.2.1 could still despawn with its saddle on.
  world.afterEvents.entityLoad.subscribe(({ entity }) => {
    try {
      if (saddled(entity)) keep(entity);
      if (entity.typeId !== SHEEP) return;
      const color = colorOf(entity) & 15;
      if (entity.getProperty(WOOL_COLOR) !== color) entity.setProperty(WOOL_COLOR, color);
    } catch {}
  });

  world.afterEvents.entityDie.subscribe(({ deadEntity }) => {
    try {
      if (saddled(deadEntity)) {
        deadEntity.dimension.spawnItem(new ItemStack("minecraft:saddle", 1), deadEntity.location);
      }
    } catch {}
  });
}
