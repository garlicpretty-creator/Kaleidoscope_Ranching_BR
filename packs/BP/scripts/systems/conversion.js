// M1: replaces vanilla cows, sheep, goats, pigs, chickens and rabbits with
// their Ranching counterparts, keeping what the player would notice.
//
// ## Wild Ranching animals are spawned by the game itself, in the vanilla animals'
// ## place (spawn_rules/, written by tools/gen_entities.mjs): it only counts animals
// ## it spawned itself towards its animal cap. What is left to swap here comes from
// ## spawn eggs, commands, spawners, structures (village animals), other packs and
// ## worlds saved before Ranching was added, which convert chunk by chunk as they
// ## load. Sex is decided by the Ranching entity's own spawn event (50/50).

import { BlockVolume, system, world } from "@minecraft/server";
import { ANIMALS } from "../data/animals.js";
import { rid } from "../core/ids.js";

const VANILLA_TO_RANCH = new Map(ANIMALS.filter((animal) => animal.replaces).map((animal) => [animal.replaces, rid(animal.id)]));

const EVENT = (name) => `kaleidoscope_ranching:${name}`;

// ## Eggs are remembered for a few ticks, to tell the animals they make from others.
const MEMORY_TICKS = 10;
const NEAR = 3;

function remember(list, dimension, location) {
  list.push({ dimension: dimension.id, location, tick: system.currentTick });
  while (list.length > 32) list.shift();
}

function justNear(list, entity) {
  const now = system.currentTick;
  const { x, y, z } = entity.location;
  return list.some(
    (hit) =>
      now - hit.tick <= MEMORY_TICKS &&
      hit.dimension === entity.dimension.id &&
      (hit.location.x - x) ** 2 + (hit.location.y - y) ** 2 + (hit.location.z - z) ** 2 <= NEAR ** 2
  );
}

// ## A thrown vanilla egg can hatch a chick. Ranching chicks only come from
// ## fertilized eggs, so chicks that appear where an egg just broke are removed
// ## instead of converted.
const recentEggHits = [];

function rememberEgg(event) {
  try {
    if (event.projectile?.typeId !== "minecraft:egg") return;
  } catch {
    return;
  }
  remember(recentEggHits, event.dimension, event.location);
}

// ## An animal from a spawn egg never despawns in the vanilla game. It arrives as
// ## "Spawned", as a wild one would (from another pack's spawn rules), so the egg tells them apart.
const recentSpawnEggs = [];

function rememberSpawnEgg({ block, itemStack, beforeItemStack }) {
  // The last egg of a stack is gone from `itemStack` by now.
  const egg = beforeItemStack ?? itemStack;
  if (egg?.typeId.endsWith("_spawn_egg")) remember(recentSpawnEggs, block.dimension, block.location);
}

// ## A village's animals arrive as "Spawned" too, in its pens as the land is made (a dedicated
// ## server, 36 villages: all but one pair of 160 animals within 3 blocks of one of these), and the
// ## vanilla ones never despawn. Nor do those from a spawn egg in a dispenser.
const PEN_BLOCKS = ["oak_fence", "spruce_fence", "acacia_fence", "sandstone_wall", "hay_block", "dispenser"].map((id) => `minecraft:${id}`);
const PEN_REACH = 3;

function inPen(entity) {
  const [x, y, z] = [entity.location.x, entity.location.y, entity.location.z].map(Math.floor);
  const volume = new BlockVolume({ x: x - PEN_REACH, y: y - 2, z: z - PEN_REACH }, { x: x + PEN_REACH, y: y + 2, z: z + PEN_REACH });
  try {
    return !entity.dimension.getBlocks(volume, { includeTypes: PEN_BLOCKS }, true).getBlockLocationIterator().next().done;
  } catch {
    return false;
  }
}

function readSnapshot(entity) {
  const snapshot = {
    dimension: entity.dimension,
    location: entity.location,
    rotation: entity.getRotation(),
    nameTag: entity.nameTag,
    baby: entity.hasComponent("minecraft:is_baby"),
    sheared: entity.hasComponent("minecraft:is_sheared"),
    saddled: entity.hasComponent("minecraft:is_saddled"),
    color: undefined,
    variant: undefined,
    leashHolder: undefined,
  };
  try {
    snapshot.color = entity.getComponent("minecraft:color")?.value;
  } catch {}
  try {
    snapshot.variant = entity.getComponent("minecraft:variant")?.value;
  } catch {}
  try {
    snapshot.leashHolder = entity.getComponent("minecraft:leashable")?.leashHolder;
  } catch {}
  return snapshot;
}

function convert(vanilla, cause) {
  if (!vanilla?.isValid) return;
  const target = VANILLA_TO_RANCH.get(vanilla.typeId);
  if (!target) return;

  const snapshot = readSnapshot(vanilla);
  if (vanilla.typeId === "minecraft:chicken" && snapshot.baby && cause !== "Loaded" && justNear(recentEggHits, vanilla)) {
    vanilla.remove();
    return;
  }

  // ## Animals a player put here or cared about must not despawn after conversion. The game keeps
  // ## those it knows of (led, bred, lured, from a spawn egg or a village), but no script can ask it which ones
  // ## they are, so every animal saved in the world is kept, and so is one born or transformed (a
  // ## mooshroom sheared into a cow). One "Spawned" just now may be wild, let out by another pack.
  const keep = cause !== "Spawned" || snapshot.nameTag || snapshot.leashHolder || snapshot.saddled || justNear(recentSpawnEggs, vanilla) || inPen(vanilla);

  let ranch;
  try {
    ranch = snapshot.dimension.spawnEntity(target, snapshot.location);
  } catch (error) {
    // Spawning can fail at the edge of a loading chunk; try again on next load.
    console.warn(`[kaleidoscope_ranching] could not convert ${vanilla.typeId}: ${error}`);
    return;
  }
  vanilla.remove();

  ranch.setRotation(snapshot.rotation);
  if (snapshot.nameTag) ranch.nameTag = snapshot.nameTag;
  if (snapshot.baby) ranch.triggerEvent(EVENT("become_baby"));
  if (Number.isInteger(snapshot.color) && target === rid("sheep")) ranch.triggerEvent(EVENT(`set_color_${snapshot.color & 15}`));
  if (snapshot.sheared && target === rid("sheep")) ranch.triggerEvent(EVENT("shear"));
  if (Number.isInteger(snapshot.variant) && target === rid("rabbit")) {
    ranch.triggerEvent(EVENT(`set_variant_${Math.max(0, Math.min(5, snapshot.variant))}`));
  }
  if (snapshot.saddled && target === rid("pig")) ranch.triggerEvent(EVENT("on_saddled"));
  if (snapshot.leashHolder?.isValid) {
    try {
      ranch.getComponent("minecraft:leashable")?.leashTo(snapshot.leashHolder);
    } catch {}
  }
  if (keep) ranch.triggerEvent(EVENT("make_persistent"));
}

function convertLater(entity, cause) {
  let typeId;
  try {
    typeId = entity.typeId;
  } catch {
    return;
  }
  if (!VANILLA_TO_RANCH.has(typeId)) return;
  system.run(() => convert(entity, cause));
}

export function startConversion() {
  world.afterEvents.projectileHitBlock.subscribe(rememberEgg);
  world.afterEvents.projectileHitEntity.subscribe(rememberEgg);
  world.afterEvents.playerInteractWithBlock.subscribe(rememberSpawnEgg);
  world.afterEvents.entitySpawn.subscribe((event) => convertLater(event.entity, String(event.cause)));
  world.afterEvents.entityLoad.subscribe((event) => convertLater(event.entity, "Loaded"));
  world.afterEvents.worldLoad.subscribe(() => {
    for (const dimensionId of ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"]) {
      const dimension = world.getDimension(dimensionId);
      for (const typeId of VANILLA_TO_RANCH.keys()) {
        for (const entity of dimension.getEntities({ type: typeId })) convertLater(entity, "Loaded");
      }
    }
  });
}
