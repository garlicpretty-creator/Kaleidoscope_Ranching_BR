import { readdirSync, readFileSync } from "node:fs";
// Behaviour tests for Ranching's scripts, run against the mock API.
// Run with: node --import ./tools/test/register.mjs tools/test/run.mjs

import * as mc from "@minecraft/server";

const { world, system, ItemStack, __advance, __click, __interact, __newPlayer, __skipTime, __place } = mc;
const overworld = world.getDimension("overworld");

const results = [];
function test(name, body) {
  try {
    body();
    results.push({ name, ok: true });
  } catch (error) {
    results.push({ name, ok: false, error });
  }
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function equal(actual, expected, message) {
  if (actual !== expected) throw new Error(`${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

/** Immersion: Ranching shows no text on screen (core/feedback.js); `why` is what used to be said. */
function noText(player, why) {
  equal(player.actionBar.length, 0, `no text on screen (${why})`);
  equal(world.__messages.length, 0, `no chat message (${why})`);
}
/** A refusal: no text, but the player hears the low "no" note (core/feedback.js). Resets the
 *  player's refusal rate limit (as leaving the world does) so the next refusal is heard too. */
function refused(player, why) {
  noText(player, why);
  assert(player.sounds.includes("note.bass"), `refusal sound (${why})`);
  player.sounds.length = 0;
  world.afterEvents.playerLeave.fire({ playerId: player.id });
}

const SEX = "kaleidoscope_ranching:sex";
const at = (x, z = 0) => ({ x, y: 64, z });
const isBaby = (entity) => entity.hasComponent("minecraft:is_baby");
function hold(player, typeId, amount = 1) {
  player.inventory.setItem(player.selectedSlotIndex, new ItemStack(typeId, amount));
}
function clearWorld() {
  for (const key of world.getDynamicPropertyIds()) world.setDynamicProperty(key, undefined);
  // 1.1 illness is random; tests switch it on where they test it (M11).
  world.setDynamicProperty("kr:cfg:disease", false);
  overworld.entities = [];
  overworld.items = [];
  overworld.particles = [];
  overworld.sounds = [];
  overworld.blocks = new Map();
  overworld.containers = new Map();
  overworld.redstone = new Map();
  overworld.blanked = new Map();
}
function ranch(type, x, sex, z = 0) {
  const entity = overworld.spawnEntity(`kaleidoscope_ranching:${type}`, at(x, z));
  if (sex) entity.triggerEvent(`kaleidoscope_ranching:set_${sex}`);
  return entity;
}

await import("../../packs/BP/scripts/main.js");
const COMPONENTS = mc.__components;
system.beforeEvents.startup.fire({
  blockComponentRegistry: { registerCustomComponent: (name, component) => (COMPONENTS[name] = component) },
  itemComponentRegistry: { registerCustomComponent: (name, component) => (COMPONENTS[name] = component) },
});
const care = await import("../../packs/BP/scripts/care/state.js");
const husbandry = await import("../../packs/BP/scripts/core/husbandry.js");
const manureModule = await import("../../packs/BP/scripts/custom_components/manure.js");

/** Meets all four of M2's daily needs for today, with the given feed tier. */
function careFor(entity, feedTier = 1) {
  care.mark(entity, "fed", { fed_tier: feedTier });
  care.mark(entity, "water");
  care.mark(entity, "groom");
  care.mark(entity, "clean");
}
world.afterEvents.worldLoad.fire({});
__advance(2);

// --- M1: conversion -------------------------------------------------------

test("a vanilla cow becomes a Ranching cow with a sex", () => {
  clearWorld();
  overworld.__spawnVanilla("minecraft:cow", at(3), {});
  __advance(1);
  const cows = overworld.getEntities({ type: "kaleidoscope_ranching:cow" });
  equal(cows.length, 1, "Ranching cows");
  equal(overworld.getEntities({ type: "minecraft:cow" }).length, 0, "vanilla cows left");
  assert(["female", "male"].includes(cows[0].getProperty(SEX)), "sex set");
  assert(cows[0].hasComponent("minecraft:type_family"), "family from sex group");
  assert(!isBaby(cows[0]), "adult");
});

test("conversion keeps baby state, name, wool colour and shearing", () => {
  clearWorld();
  overworld.__spawnVanilla("minecraft:sheep", at(0), {
    "minecraft:is_baby": {},
    "minecraft:is_sheared": {},
    "minecraft:color": { value: 14 },
  }).nameTag = "Dolly";
  __advance(1);
  const [sheep] = overworld.getEntities({ type: "kaleidoscope_ranching:sheep" });
  assert(sheep, "converted");
  assert(isBaby(sheep), "still a lamb");
  equal(sheep.nameTag, "Dolly", "name");
  equal(sheep.getComponent("minecraft:color").value, 14, "colour");
  assert(sheep.hasComponent("minecraft:is_sheared"), "sheared");
  assert(sheep.hasComponent("minecraft:persistent"), "named animals become persistent");
});

test("conversion keeps the rabbit coat and the pig saddle", () => {
  clearWorld();
  overworld.__spawnVanilla("minecraft:rabbit", at(0), { "minecraft:variant": { value: 3 } });
  overworld.__spawnVanilla("minecraft:pig", at(2), { "minecraft:is_saddled": {} });
  __advance(1);
  equal(overworld.getEntities({ type: "kaleidoscope_ranching:rabbit" })[0].getComponent("minecraft:variant").value, 3, "rabbit coat");
  assert(overworld.getEntities({ type: "kaleidoscope_ranching:pig" })[0].hasComponent("minecraft:rideable"), "pig still rideable");
});

test("a chick hatched from a thrown egg is removed, not converted", () => {
  clearWorld();
  world.afterEvents.projectileHitBlock.fire({ projectile: { typeId: "minecraft:egg" }, location: at(5), dimension: overworld });
  overworld.__spawnVanilla("minecraft:chicken", at(5), { "minecraft:is_baby": {} });
  __advance(1);
  equal(overworld.getEntities({ type: "kaleidoscope_ranching:chicken" }).length, 0, "no Ranching chick");
  equal(overworld.getEntities({ type: "minecraft:chicken" }).length, 0, "vanilla chick removed");
});

test("about half of converted animals are male", () => {
  clearWorld();
  for (let i = 0; i < 200; i++) overworld.__spawnVanilla("minecraft:pig", at(i * 20), {});
  __advance(1);
  const males = overworld.getEntities({ type: "kaleidoscope_ranching:pig" }).filter((pig) => pig.getProperty(SEX) === "male").length;
  assert(males > 70 && males < 130, `males out of 200: ${males}`);
});

// 1.2.1: what a dedicated server showed. The game counts only the animals it spawned itself towards
// its animal cap (tools/test/mock-server.mjs __spawnNaturally).
const PLAINS = { tags: ["animal", "plains"], biome: "plains" };
const ranching = () => overworld.entities.filter((e) => e.typeId.startsWith("kaleidoscope_ranching:"));
const staysHere = (e) => e.hasComponent("minecraft:persistent") && !e.hasComponent("minecraft:despawn");

test("1.2.1: wild animals keep to the game's animal cap", () => {
  clearWorld();
  for (let i = 0; i < 300; i++) {
    overworld.__spawnNaturally(PLAINS, at(i * 8), 20);
    __advance(1);
  }
  const wild = ranching();
  assert(wild.length >= 20 && wild.length <= 24, `the cap of 20 and the rest of one herd at most: ${wild.length}`);
  equal(overworld.entities.length, wild.length, "nothing vanilla left");
});

test("1.2.1: the game spawns every Ranching animal itself where the vanilla one lived, and no vanilla one", () => {
  const PEAKS = { tags: ["frozen_peaks", "mountains"], biome: "frozen_peaks", snow: true };
  const DESERT = { tags: ["desert"], biome: "desert" };
  const seen = new Set();
  clearWorld();
  for (const place of [PLAINS, PEAKS, DESERT]) {
    for (let i = 0; i < 300; i++) for (const animal of overworld.__spawnNaturally(place, at(i * 8))) seen.add(animal.typeId);
  }
  for (const id of ["cow", "sheep", "goat", "pig", "chicken", "rabbit"]) {
    assert(seen.has(`kaleidoscope_ranching:${id}`), `wild ${id}`);
    assert(!seen.has(`minecraft:${id}`), `no vanilla ${id}`);
  }
});

test("1.2.1: wild animals have vanilla's young ones, fleeces and coats, and may still despawn", () => {
  const herd = (place, id, tries = 1500) => {
    clearWorld();
    for (let i = 0; i < tries; i++) overworld.__spawnNaturally(place, at(i * 8));
    __advance(1);
    return overworld.getEntities({ type: `kaleidoscope_ranching:${id}` });
  };
  const share = (list, pass) => list.filter(pass).length / list.length;
  const between = (value, low, high, what) => assert(value > low && value < high, `${what}: ${value.toFixed(3)}`);
  const fleece = (sheep) => sheep.getComponent("minecraft:color").value;
  const coat = (rabbit) => rabbit.getComponent("minecraft:variant").value;
  const white = herd(PLAINS, "sheep");
  between(share(white, (s) => fleece(s) === 0), 0.76, 0.88, "white sheep on the plains");
  assert(white.every((s) => s.getProperty("kaleidoscope_ranching:wool_color") === fleece(s)), "drawn in the colour it has");
  between(share(white, isBaby), 0.02, 0.08, "lambs");
  assert(white.every((s) => isBaby(s) !== s.hasComponent("minecraft:experience_reward")), "young or grown, not both");
  between(share(white, (s) => s.getProperty(SEX) === "male"), 0.44, 0.56, "rams");
  assert(white.every((s) => s.hasComponent("minecraft:despawn") && !s.hasComponent("minecraft:persistent")), "wild, lambs too");
  between(share(herd({ tags: ["animal", "spawns_cold_variant_farm_animals"] }, "sheep"), (s) => fleece(s) === 15), 0.76, 0.88, "black sheep in the cold");
  between(share(herd({ tags: ["animal", "spawns_warm_variant_farm_animals"] }, "sheep"), (s) => fleece(s) === 12), 0.76, 0.88, "brown sheep in the heat");
  const taiga = herd({ tags: ["animal", "taiga"] }, "rabbit");
  between(share(taiga, isBaby), 0.18, 0.32, "young rabbits");
  assert(taiga.every((r) => [0, 2, 5].includes(coat(r))), "brown, black or salt in the woods");
  assert(herd({ tags: ["desert"], biome: "desert" }, "rabbit", 100).every((r) => coat(r) === 4), "sand-coloured in the desert");
  assert(herd({ tags: ["taiga"], snow: true }, "rabbit", 100).every((r) => [1, 3].includes(coat(r))), "white or splotched in the snow");
});

test("1.2.1: a Ranching animal spawned by script keeps the plain look; only wild herds are mixed", () => {
  clearWorld();
  for (let i = 0; i < 100; i++) {
    assert(!isBaby(ranch("rabbit", i)), "grown");
    equal(ranch("sheep", i).getComponent("minecraft:color").value, 0, "white until the script says otherwise");
  }
});

test("1.2.1: animals already in the world when Ranching is added stay", () => {
  clearWorld();
  overworld.__loadVanilla("minecraft:cow", at(0));
  __advance(1);
  const kept = ranching();
  equal(kept.length, 1, "converted once");
  assert(staysHere(kept[0]), "a pen's cow does not despawn");
});

test("1.2.1: a village's animals stay: they come with its pens, as \"Spawned\"", () => {
  clearWorld();
  overworld.setBlockType(at(2, 1), "minecraft:oak_fence");
  overworld.setBlockType(at(60), "minecraft:sandstone_wall");
  overworld.__spawnVanilla("minecraft:cow", at(0));
  overworld.__spawnVanilla("minecraft:cow", { ...at(0), y: 65 });
  overworld.__spawnVanilla("minecraft:pig", at(61));
  overworld.__spawnVanilla("minecraft:sheep", at(30));
  __advance(1);
  equal(ranching().filter(staysHere).length, 3, "those in the pens");
  assert(!staysHere(overworld.getEntities({ type: "kaleidoscope_ranching:sheep" })[0]), "not the one in the open");
});

test("1.2.1: an animal from a vanilla spawn egg stays, by hand or by dispenser; one another pack lets spawn in the wild does not", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  overworld.__useSpawnEgg(player, "minecraft:cow", at(4)); // the last egg of the stack
  overworld.__useSpawnEgg(player, "minecraft:pig", at(-4), 5);
  __advance(1);
  overworld.setBlockType(at(40), "minecraft:dispenser");
  overworld.__spawnVanilla("minecraft:sheep", { x: 41.5, y: 64.5, z: 0.5 });
  __advance(1);
  assert(ranching().length === 3 && ranching().every(staysHere), "eggs");
  clearWorld();
  overworld.__useSpawnEgg(player, "minecraft:cow", at(4));
  overworld.__spawnVanilla("minecraft:cow", at(24));
  overworld.__spawnVanilla("minecraft:rabbit", at(30), { "minecraft:is_baby": {} });
  __advance(20);
  overworld.__spawnVanilla("minecraft:cow", at(5));
  __advance(1);
  equal(ranching().filter(staysHere).length, 1, "only the egg's; not one far off, nor one long after");
  equal(ranching().length, 4, "all converted");
});

// --- M1: breeding ---------------------------------------------------------

test("a male and a female in love conceive; the female gives birth after three days", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 1, "female");
  const bull = ranch("cow", 2, "male");
  careFor(cow);
  careFor(bull);
  hold(player, "minecraft:wheat", 2);
  assert(__interact(player, cow), "feeding is handled");
  assert(__interact(player, bull), "feeding is handled");
  equal(player.inventory.count("minecraft:wheat"), 0, "wheat used");
  assert(cow.getDynamicProperty("kaleidoscope_ranching:pregnant_due") > 0, "cow pregnant");
  equal(bull.getDynamicProperty("kaleidoscope_ranching:pregnant_due"), undefined, "bull not pregnant");

  __skipTime(24000 * 3 - 1000);
  __advance(700);
  equal(overworld.getEntities({ type: "kaleidoscope_ranching:cow" }).length, 2, "no calf before three days");
  __skipTime(1000);
  __advance(700);
  const calves = overworld.getEntities({ type: "kaleidoscope_ranching:cow" }).filter(isBaby);
  equal(calves.length, 1, "one calf after three days");
  equal(cow.getDynamicProperty("kaleidoscope_ranching:pregnant_due"), undefined, "pregnancy cleared");
  assert(calves[0].hasComponent("minecraft:persistent"), "bred animals do not despawn");
});

test("two animals of the same sex never conceive", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const a = ranch("sheep", 1, "female");
  const b = ranch("sheep", 2, "female");
  careFor(a);
  careFor(b);
  hold(player, "minecraft:wheat", 2);
  __interact(player, a);
  __interact(player, b);
  equal(a.getDynamicProperty("kaleidoscope_ranching:pregnant_due"), undefined, "a");
  equal(b.getDynamicProperty("kaleidoscope_ranching:pregnant_due"), undefined, "b");
  noText(player, "player is told why");
  assert(overworld.particles.some((p) => p.id === "minecraft:villager_angry"), "the other ewe grumbles: an angry puff");
  assert(overworld.sounds.some((s) => s.id === "mob.sheep.say"), "and bleats");
});

test("a pregnant female cannot be put in love again", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const sow = ranch("pig", 1, "female");
  const boar = ranch("pig", 2, "male");
  careFor(sow);
  careFor(boar);
  hold(player, "minecraft:carrot", 3);
  __interact(player, sow);
  __interact(player, boar);
  __interact(player, sow);
  equal(player.inventory.count("minecraft:carrot"), 1, "third carrot not used");
  refused(player, "player is told she is pregnant");
});

test("one meal is one love: more clicks use no food, and a pair in love that then meets mates", () => {
  clearWorld();
  __advance(640); // the love of the tests before this one has passed
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 1, "female");
  const bull = ranch("cow", 10.5, "male");
  careFor(cow);
  careFor(bull);
  hold(player, "minecraft:wheat", 5);
  for (let i = 0; i < 4; i++) __interact(player, cow);
  equal(player.inventory.count("minecraft:wheat"), 4, "four clicks, one wheat");
  __interact(player, bull);
  equal(player.inventory.count("minecraft:wheat"), 3, "one for the bull");
  __advance(80);
  equal(cow.getDynamicProperty("kaleidoscope_ranching:pregnant_due"), undefined, "too far apart");
  overworld.particles = [];
  __advance(40);
  equal(overworld.particles.filter((p) => p.id === "minecraft:heart_particle").length, 2, "a heart from each: the love shows");
  bull.location = at(2);
  __advance(40);
  assert(cow.getDynamicProperty("kaleidoscope_ranching:pregnant_due") > 0, "they met and mated");
  overworld.particles = [];
  __advance(80);
  equal(overworld.particles.length, 0, "and the hearts stop");
  noText(player, "courting");
});

test("love that finds no mate ends after thirty seconds", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 1, "female");
  careFor(cow);
  hold(player, "minecraft:wheat", 2);
  __interact(player, cow);
  __advance(640);
  overworld.particles = [];
  __advance(80);
  equal(overworld.particles.filter((p) => p.id === "minecraft:heart_particle").length, 0, "no more hearts");
  __interact(player, cow);
  equal(player.inventory.count("minecraft:wheat"), 0, "and she can be fed again");
});

test("a birth that cannot spawn the baby waits for the next clock pass", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 1, "female");
  const bull = ranch("cow", 2, "male");
  careFor(cow);
  careFor(bull);
  hold(player, "minecraft:wheat", 2);
  __interact(player, cow);
  __interact(player, bull);
  __skipTime(24000 * 3);
  overworld.spawnEntity = () => {
    throw new Error("unloaded");
  };
  try {
    __advance(700);
  } finally {
    delete overworld.spawnEntity;
  }
  assert(cow.getDynamicProperty("kaleidoscope_ranching:pregnant_due") > 0, "still pregnant");
  __advance(1300);
  equal(overworld.getEntities({ type: "kaleidoscope_ranching:cow" }).filter(isBaby).length, 1, "one calf, on the next pass");
  equal(cow.getDynamicProperty("kaleidoscope_ranching:pregnant_due"), undefined, "born once");
});

test("a lamb inherits its mother's wool colour", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const ewe = ranch("sheep", 1, "female");
  ewe.triggerEvent("kaleidoscope_ranching:set_color_11");
  const ram = ranch("sheep", 2, "male");
  careFor(ewe);
  careFor(ram);
  hold(player, "minecraft:wheat", 2);
  __interact(player, ewe);
  __interact(player, ram);
  __skipTime(24000 * 3);
  __advance(700);
  const lamb = overworld.getEntities({ type: "kaleidoscope_ranching:sheep" }).find(isBaby);
  equal(lamb?.getComponent("minecraft:color").value, 11, "lamb colour");
});

test("chickens do not breed by feeding", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const hen = ranch("chicken", 1, "female");
  hold(player, "minecraft:wheat_seeds", 1);
  assert(!__interact(player, hen), "seeds are not intercepted");
});

test("baby birds: seeds are left to the engine, which grows them up a little; no script takes the click", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  for (const type of ["chicken", "duck", "goose", "quail", "turkey"]) {
    const chick = ranch(type, 1);
    chick.triggerEvent("kaleidoscope_ranching:become_baby");
    const ageable = chick.getComponent("minecraft:ageable");
    assert(ageable.feed_items.includes("minecraft:wheat_seeds"), `${type} chicks eat seeds`);
    assert(ageable.pause_growth_items.includes("minecraft:golden_dandelion"), `${type}: the golden dandelion as before`);
    for (const food of ageable.feed_items) {
      hold(player, food, 2);
      equal(__interact(player, chick), false, `${food} on a ${type} chick is not cancelled`);
      equal(player.inventory.count(food), 2, `nor used up by a script (${food}, ${type})`);
    }
    const dynamic = [...chick.dynamic.keys()].filter((key) => /love|nursing|growth/.test(key));
    equal(dynamic.length, 0, `nothing noted on the ${type} chick`);
    chick.remove();
  }
  const calf = ranch("cow", 1);
  calf.triggerEvent("kaleidoscope_ranching:become_baby");
  equal(calf.getComponent("minecraft:ageable").feed_items, undefined, "calves have the nursing bottle");
});

// --- M2 bridge ------------------------------------------------------------

test("animals that were not cared for today do not breed", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 1, "female");
  const bull = ranch("cow", 2, "male");
  careFor(bull);
  hold(player, "minecraft:wheat", 2);
  __interact(player, cow);
  equal(player.inventory.count("minecraft:wheat"), 2, "wheat kept");
  refused(player, "player told why");
});

test("production has no quality grades and does not depend on care", () => {
  clearWorld();
  const cow = ranch("cow", 1, "female");
  const day = Math.floor(world.getAbsoluteTime() / 24000);
  care.setAffection(cow, 100);
  careFor(cow, 3);
  equal(JSON.stringify(husbandry.production(cow, day)), JSON.stringify({ produces: true }), "5 hearts + concentrate");
  care.setAffection(cow, 20);
  equal(JSON.stringify(husbandry.production(cow, day)), JSON.stringify({ produces: true }), "1 heart, unfed");
  equal(husbandry.getAffection(cow), 1, "hearts, not points");
});

test("a newborn starts with half its parents' average hearts", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 1, "female");
  const bull = ranch("cow", 2, "male");
  care.setAffection(cow, 100);
  care.setAffection(bull, 60);
  careFor(cow);
  careFor(bull);
  hold(player, "minecraft:wheat", 2);
  __interact(player, cow);
  __interact(player, bull);
  equal(cow.getDynamicProperty("kr:pregnant_until_day") > 0, true, "M2's notebook sees the due day");
  __skipTime(24000 * 3);
  __advance(700);
  const calf = overworld.getEntities({ type: "kaleidoscope_ranching:cow" }).find(isBaby);
  equal(care.getHearts(calf), 2, "floor(((5 + 3) / 2) * 0.5) hearts");
  equal(cow.getDynamicProperty("kr:pregnant_until_day"), undefined, "due day cleared");
});

test("M2's ear tag makes an animal persistent", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const pig = ranch("pig", 1);
  assert(pig.hasComponent("minecraft:despawn"), "wild pigs can despawn");
  hold(player, "kaleidoscope_ranching:ear_tag", 1);
  assert(__interact(player, pig), "ear tag handled by M2");
  assert(pig.hasComponent("minecraft:persistent") && !pig.hasComponent("minecraft:despawn"), "tagged pig stays");
});

test("an animal cared for, milked or given gear stays; a wild one can still despawn", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const stays = (animal) => animal.hasComponent("minecraft:persistent") && !animal.hasComponent("minecraft:despawn");
  const petted = ranch("goat", 1);
  player.isSneaking = true;
  __interact(player, petted);
  player.isSneaking = false;
  assert(stays(petted), "petted");
  const milked = ranch("cow", 2, "female");
  player.inventory.setItem(1, new ItemStack("minecraft:glass_bottle", 1));
  hold(player, "kaleidoscope_ranching:milking_pail");
  __interact(player, milked);
  assert(stays(milked), "milked");
  const buffalo = ranch("buffalo", 3, "female");
  care.setAffection(buffalo, 100);
  hold(player, "kaleidoscope_ranching:harness");
  __interact(player, buffalo);
  assert(stays(buffalo), "harnessed");
  const yak = ranch("yak", 4, "female");
  hold(player, "kaleidoscope_ranching:pack_bag");
  __interact(player, yak);
  __advance(1);
  assert(stays(yak), "carrying a pack bag");
  const pig = ranch("pig", 5);
  pig.triggerEvent("kaleidoscope_ranching:on_saddled");
  assert(stays(pig), "saddled");
  // Saved by 1.2.0 with its blanket on, or its saddle, but still free to despawn.
  const oldSheep = ranch("sheep", 6);
  oldSheep.setDynamicProperty("kaleidoscope_ranching:blanket", true);
  const oldPig = ranch("pig", 7);
  oldPig.applyResponse({ add: { component_groups: ["kaleidoscope_ranching:saddled"] } });
  for (const entity of [oldSheep, oldPig]) {
    assert(!stays(entity), "as saved");
    world.afterEvents.entityLoad.fire({ entity });
    assert(stays(entity), "kept once it loads");
  }
  const wild = ranch("cow", 8);
  world.afterEvents.entityLoad.fire({ entity: wild });
  husbandry.notifyCared(wild, undefined, "scratching_post");
  assert(!stays(wild), "a wild one, even by a scratching post");
});

// --- M2: care core ---------------------------------------------------------

const { BlockPermutation, __setMaxStack } = mc;
const { runBlockClock, trackBlock } = await import("../../packs/BP/scripts/core/blockClock.js");
const { troughComponent } = await import("../../packs/BP/scripts/custom_components/trough.js");
const { waterTroughComponent } = await import("../../packs/BP/scripts/custom_components/water_trough.js");
const { compostBinComponent } = await import("../../packs/BP/scripts/custom_components/compost_bin.js");
const { fertilizerComponent, manureForkComponent } = await import("../../packs/BP/scripts/events/tools.js");
const NS = "kaleidoscope_ranching";
const DAY = 24000;
__setMaxStack(`${NS}:brush`, 1);
__setMaxStack(`${NS}:manure_fork`, 1);

/** Places a block and, for clock blocks, registers it as placing would. */
function place(typeId, location, states = {}) {
  const block = overworld.getBlock(location);
  block.setPermutation(new BlockPermutation(`${NS}:${typeId}`, Object.fromEntries(Object.entries(states).map(([k, v]) => [`${NS}:${k}`, v]))));
  trackBlock(block);
  return block;
}
function ground() {
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) overworld.setBlockType({ x, y: 63, z }, "minecraft:grass_block");
}
const state = (block, name) => block.permutation.getState(`${NS}:${name}`);
const manureCount = () => [...overworld.blocks.values()].filter((p) => p.type.id === `${NS}:manure`).length;
/** Moves to `tick` of the current day (time only goes forward). */
function toTimeOfDay(tick) {
  const now = world.getAbsoluteTime();
  const target = Math.floor(now / DAY) * DAY + tick;
  __skipTime(target > now ? target - now : target + DAY - now);
}
function herdOf(n, type = "cow") {
  return Array.from({ length: n }, (_, i) => ranch(type, (i % 4) * 1.5 - 2, i % 2 ? "male" : "female", Math.floor(i / 4) * 2 + 1));
}

test("M2 acceptance: five days of full care take every cow to five hearts", () => {
  clearWorld();
  ground();
  const player = __newPlayer(at(0, -3));
  const trough = place("trough", at(0), { fill: 0, kind: 0 });
  const water = place("water_trough", at(4), { water: 0 });
  const herd = herdOf(8);
  for (let day = 0; day < 6; day++) {
    __skipTime(DAY);
    toTimeOfDay(1000);
    runBlockClock(); // settles yesterday
    if (day === 5) break;
    hold(player, `${NS}:mixed_feed`, 16);
    player.isSneaking = true;
    troughComponent.onPlayerInteract({ block: trough, player });
    player.isSneaking = false;
    hold(player, "minecraft:water_bucket");
    waterTroughComponent.onPlayerInteract({ block: water, player });
    for (const [key, permutation] of [...overworld.blocks]) {
      if (permutation.type.id !== `${NS}:manure`) continue;
      hold(player, `${NS}:manure_fork`);
      manureForkComponent.onUseOn({ source: player, block: overworld.getBlock(Object.fromEntries(key.split(",").map((v, i) => ["xyz"[i], +v]))) });
    }
    hold(player, `${NS}:brush`);
    for (const cow of herd) assert(__interact(player, cow), "brushing goes through the router");
    for (let pass = 0; pass < 5; pass++) {
      __skipTime(2000);
      runBlockClock();
    }
  }
  equal(herd.map((cow) => care.getHearts(cow)).join(","), "5,5,5,5,5,5,5,5", "hearts");
});

test("M2 acceptance: an auto feeder under a hopper feeds eight cows for three days", () => {
  clearWorld();
  ground();
  const trough = place("trough", at(0), { fill: 0, kind: 0 });
  place("auto_feeder", { x: 0, y: 65, z: 0 });
  const hopperBlock = overworld.getBlock({ x: 0, y: 66, z: 0 });
  hopperBlock.setType("minecraft:hopper");
  hopperBlock.getComponent("minecraft:inventory").container.setItem(0, new ItemStack(`${NS}:mixed_feed`, 64));
  const herd = herdOf(8);
  toTimeOfDay(0);
  const start = Math.floor(world.getAbsoluteTime() / DAY);
  for (let day = 0; day < 3; day++) {
    // 40 clock passes a day; check before the last one crosses midnight.
    for (let pass = 0; pass < 39; pass++) {
      __skipTime(600);
      runBlockClock();
    }
    const fed = herd.filter((cow) => cow.getDynamicProperty("kr:fed_day") === start + day).length;
    equal(fed, 8, `cows fed on day ${day + 1}`);
    __skipTime(600);
    runBlockClock();
  }
  assert(state(trough, "fill") > 0, "trough still has feed");
});

test("a crowded pen: past 32 animals round a water trough, each gets its turn", () => {
  clearWorld();
  place("auto_waterer", at(0));
  __place(overworld, { x: 0, y: 64, z: -1 }, "minecraft:water");
  const herd = herdOf(40).map((cow, i) => Object.assign(cow, { location: at((i % 8) * 0.5, 1 + Math.floor(i / 8) * 0.5) }));
  toTimeOfDay(2000);
  const day = Math.floor(world.getAbsoluteTime() / DAY);
  const watered = () => herd.filter((cow) => cow.getDynamicProperty("kr:water_day") === day).length;
  __advance(600);
  equal(watered(), 32, "32 in one clock pass");
  __advance(600);
  equal(watered(), 40, "the rest in the next");
});

test("a crowded pen: the last level in a water trough serves the whole herd for its day", () => {
  clearWorld();
  const trough = place("water_trough", at(0), { water: 1 });
  const herd = herdOf(40).map((cow, i) => Object.assign(cow, { location: at((i % 8) * 0.5, 1 + Math.floor(i / 8) * 0.5) }));
  toTimeOfDay(2000);
  const day = Math.floor(world.getAbsoluteTime() / DAY);
  for (let pass = 0; pass < 2; pass++) __advance(600);
  equal(state(trough, "water"), 0, "one level for the day");
  equal(herd.filter((cow) => cow.getDynamicProperty("kr:water_day") === day).length, 40, "all of them");
});

test("M2: an unfed animal loses a heart every second day", () => {
  clearWorld();
  const cow = ranch("cow", 1, "female");
  care.setAffection(cow, 100);
  care.ensureSettled(cow);
  for (let day = 0; day < 5; day++) {
    __skipTime(DAY);
    care.ensureSettled(cow);
  }
  equal(care.getHearts(cow), 3, "hearts after five unfed days");
});

test("M2: a salt lick wears away after seven days of use", () => {
  clearWorld();
  const lick = place("salt_lick", at(0), { bites: 0 });
  ranch("cow", 1, "female");
  for (let day = 0; day < 7; day++) {
    __skipTime(DAY);
    runBlockClock();
  }
  equal(lick.typeId, "minecraft:air", "salt lick gone");
});

test("1.2.1: troughs, water troughs and salt licks show how much is left in them", () => {
  const read = (path) => JSON.parse(readFileSync(new URL(`../../packs/${path}`, import.meta.url), "utf8"));
  /** The bone of `kind` (feed_, water_, lick_) shown in these states, and the height of its top. */
  const look = (id, model, kind, states = {}) => {
    const rules = read(`BP/blocks/${id}.json`)["minecraft:block"].components["minecraft:geometry"].bone_visibility;
    const bones = read(`RP/models/blocks/${NS}.${model}.geo.json`)["minecraft:geometry"][0].bones.filter((b) => b.name.startsWith(kind));
    const named = Object.fromEntries(Object.entries(states).map(([k, v]) => [`${NS}:${k}`, v]));
    const shown = bones.filter((b) => (b.name in rules ? eggMolang(rules[b.name])(named) : true));
    return shown.map((b) => Math.max(...b.cubes.map((c) => c.origin[1] + c.size[1]))).join();
  };
  const row = (n, of) => Array.from({ length: n }, (_, i) => of(i)).join(" ");
  equal(row(16, (fill) => look("trough", "trough", "feed_", { fill })), ` ${"3 ".repeat(5)}${"4 ".repeat(5)}${"5.5 ".repeat(5)}`.trimEnd(), "feed for fill 0-15");
  equal(row(4, (water) => look("water_trough", "water_trough", "water_", { water })), " 3 4 5.5", "water 0-3");
  equal(look("auto_waterer", "water_trough", "water_"), "5.5", "the auto waterer is always full");
  equal(row(7, (bites) => look("salt_lick", "salt_lick", "lick_", { bites })), "6 6 6 5 5 3 3", "the lick shrinks before it is gone");
});

test("M2: a chicken does not eat hay feed", () => {
  clearWorld();
  const trough = place("trough", at(0), { fill: 5, kind: 1 });
  const hen = ranch("chicken", 1, "female");
  runBlockClock();
  equal(hen.getDynamicProperty("kr:fed_day"), undefined, "hen unfed");
  equal(state(trough, "fill"), 5, "hay untouched");
});

test("audit: clearing the manure makes a dirty pen clean the same day, at a trough and at a hay rack", () => {
  for (const [id, states] of [["trough", { fill: 0, kind: 0 }], ["hay_rack", { hay: 0 }]]) {
    clearWorld();
    place(id, at(0), states);
    const cow = ranch("cow", 1, "female");
    care.ensureSettled(cow);
    for (let x = -4; x <= 4; x++) overworld.setBlockType({ x, y: 64, z: 3 }, `${NS}:manure`);
    runBlockClock();
    assert(!care.isMarkedToday(cow, "clean"), `${id}: nine piles are dirty`);
    for (let x = -4; x <= 4; x++) overworld.setBlockType({ x, y: 64, z: 3 }, "minecraft:air");
    runBlockClock();
    assert(care.isMarkedToday(cow, "clean"), `${id}: clean once the piles are gone`);
  }
});

test("audit: a pass over a settled animal reads its day, not its whole record", () => {
  clearWorld();
  const cow = ranch("cow", 1, "female");
  care.ensureSettled(cow);
  let reads = 0;
  const read = cow.getDynamicProperty.bind(cow);
  cow.getDynamicProperty = (key) => (reads++, read(key));
  care.settleIfDue(cow);
  equal(reads, 1, "one read while the day is the same");
  __skipTime(DAY);
  care.settleIfDue(cow);
  equal(read("kr:care_day"), Math.floor(world.getAbsoluteTime() / DAY), "settled on the new day");
});

// --- 1.1 追加 草場與放牧 ------------------------------------------------------

const pasture = await import("../../packs/BP/scripts/systems/pasture.js");
const { getBlockData: postData } = await import("../../packs/BP/scripts/core/blockStore.js");
const pastureData = await import("../../packs/BP/scripts/data/pasture.js");
const grassCount = () => [...overworld.blocks.values()].filter((p) => p.type.id === "minecraft:grass_block").length;
const dirtCount = () => [...overworld.blocks.values()].filter((p) => p.type.id === "minecraft:dirt").length;
function grassPatch(n) {
  let placed = 0;
  for (let x = -8; x <= 8 && placed < n; x++) for (let z = -8; z <= 8 && placed < n; z++, placed++) overworld.setBlockType({ x, y: 63, z }, "minecraft:grass_block");
}

test("pasture: grazers eat the post's grass instead of a trough, and the grass wears to dirt", () => {
  clearWorld();
  grassPatch(10);
  const post = place("pasture_post", at(0));
  const cow = ranch("cow", 1, "female");
  const ewe = ranch("sheep", 2, "female");
  const pig = ranch("pig", 3, "female");
  runBlockClock();
  assert(care.isMarkedToday(cow, "fed"), "the cow grazed");
  assert(care.isMarkedToday(ewe, "fed"), "the sheep grazed");
  assert(!care.isMarkedToday(pig, "fed"), "a pig does not graze");
  assert(typeof cow.getDynamicProperty("kr:grazed_day") === "number", "grazed day recorded");
  const data = postData(post, {});
  equal(data.grass, 10, "today's grass counted");
  equal(data.eaten, 5, "3 for the cow, 2 for the sheep");
  equal(dirtCount(), 2, "every 2 eaten turns one grass block to dirt");
  equal(data.trampled, 1, "the odd one is kept for next time");
});

test("pasture: too little grass feeds only the animals it covers; a trough feeds first", () => {
  clearWorld();
  grassPatch(2);
  place("pasture_post", at(0));
  const cow = ranch("cow", 1, "female");
  const ewe = ranch("sheep", 2, "female");
  runBlockClock();
  assert(!care.isMarkedToday(cow, "fed"), "the cow needs 3 and gets none");
  assert(care.isMarkedToday(ewe, "fed"), "the sheep needs 2");

  clearWorld();
  grassPatch(10);
  const post = place("pasture_post", at(0));
  place("trough", at(-3), { fill: 5, kind: 1 });
  const fed = ranch("cow", 1, "female");
  runBlockClock();
  assert(care.isMarkedToday(fed, "fed"), "fed");
  equal(postData(post, {}).eaten ?? 0, 0, "by the trough, not the pasture");
});

test("audit: a pasture post that cannot see its whole range yet waits, and counts the grass on the next pass", () => {
  clearWorld();
  grassPatch(30);
  const post = place("pasture_post", at(0));
  const cow = ranch("cow", 1, "female");
  overworld.getBlocks = () => {
    throw new Error("UnloadedChunksError");
  };
  try {
    runBlockClock();
    equal(postData(post, null), null, "nothing is saved for the day");
    assert(!care.isMarkedToday(cow, "fed"), "nobody fed yet");
  } finally {
    delete overworld.getBlocks;
  }
  // An engine that cannot filter by tag still counts the vanilla grass.
  overworld.getBlocks = function (volume, filter, partial) {
    if (filter.includeTags) throw new Error("no tag filter");
    return Object.getPrototypeOf(this).getBlocks.call(this, volume, filter, partial);
  };
  try {
    runBlockClock();
  } finally {
    delete overworld.getBlocks;
  }
  equal(postData(post, {}).grass, 30, "counted once it is all loaded");
  assert(care.isMarkedToday(cow, "fed"), "and the cow grazes the same day");
});

test("pasture: a rested pasture gives extra affection; turned off, nothing grazes", () => {
  clearWorld();
  grassPatch(20);
  place("pasture_post", at(0));
  const cow = ranch("cow", 1, "female");
  runBlockClock();
  __skipTime(DAY * 3);
  care.ensureSettled(cow);
  const before = care.getAffection(cow);
  runBlockClock();
  equal(care.getAffection(cow) - before, 5, "rested: +5 points");
  __skipTime(DAY);
  care.ensureSettled(cow);
  const next = care.getAffection(cow);
  runBlockClock();
  equal(care.getAffection(cow) - next, 0, "grazed yesterday: no bonus");

  clearWorld();
  grassPatch(20);
  place("pasture_post", at(0));
  const off = ranch("cow", 1, "female");
  world.setDynamicProperty("kr:cfg:pasture", false);
  runBlockClock();
  assert(!care.isMarkedToday(off, "fed"), "grazing off");
});

test("audit: a herd kept only on pasture and water has all its needs met; manure still counts", () => {
  clearWorld();
  grassPatch(200);
  place("pasture_post", at(0));
  place("water_trough", at(4), { water: 3 });
  const cow = ranch("cow", 1, "female");
  const pig = ranch("pig", 2, "female");
  care.mark(cow, "groom");
  runBlockClock();
  assert(care.isMarkedToday(pig, "clean"), "the ground is checked for animals that do not graze too");
  assert(care.needsMetToday(cow), "grazed, watered, groomed and clean");
  __skipTime(DAY);
  care.ensureSettled(cow);
  for (let x = -4; x <= 4; x++) overworld.setBlockType({ x, y: 64, z: 3 }, `${NS}:manure`);
  runBlockClock();
  assert(!care.isMarkedToday(cow, "clean"), "nine piles are dirty");
  for (const [key, permutation] of overworld.blocks) if (permutation.type.id === `${NS}:manure`) overworld.blocks.delete(key);
  runBlockClock();
  assert(care.isMarkedToday(cow, "clean"), "clean once they are gone");
});

test("pasture seed turns the 3×3 dirt around into grass", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) overworld.setBlockType({ x, y: 63, z }, "minecraft:dirt");
  hold(player, `${NS}:pasture_seed`, 3);
  equal(pasture.sowPasture(player, overworld.getBlock({ x: 0, y: 63, z: 0 })), 9, "nine blocks");
  equal(grassCount(), 9, "now grass");
  equal(player.inventory.count(`${NS}:pasture_seed`), 2, "one seed used");
  equal(pasture.sowPasture(player, overworld.getBlock({ x: 0, y: 63, z: 0 })), 0, "not on grass");
});

test("M2: a broken trough leaves the clock", () => {
  clearWorld();
  const trough = place("trough", at(0), { fill: 0, kind: 0 });
  trough.setType("minecraft:air");
  runBlockClock();
  const registry = JSON.parse(world.getDynamicProperty(`${NS}:registry:m2_troughs`) ?? "[]");
  equal(registry.length, 0, "registry entries");
});

test("M2: compost bin turns four manure and wheat into fertilizer after a day", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const bin = place("compost_bin", at(0), { stage: 0, manure: 0 });
  for (let i = 0; i < 4; i++) {
    hold(player, `${NS}:manure_item`);
    compostBinComponent.onPlayerInteract({ block: bin, player });
  }
  hold(player, "minecraft:wheat");
  compostBinComponent.onPlayerInteract({ block: bin, player });
  equal(state(bin, "stage"), 1, "fermenting");
  __skipTime(DAY);
  player.inventory.setItem(0, undefined);
  compostBinComponent.onPlayerInteract({ block: bin, player });
  equal(player.inventory.count(`${NS}:fertilizer`), 4, "fertilizer");
  equal(state(bin, "stage"), 0, "bin reset");
});

test("audit: a finished compost bin shows and sounds ready on the clock, without a click", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const bin = place("compost_bin", at(0), { stage: 0, manure: 4 });
  hold(player, "minecraft:wheat");
  compostBinComponent.onPlayerInteract({ block: bin, player });
  __skipTime(DAY - 1200);
  runBlockClock();
  equal(state(bin, "stage"), 1, "still fermenting");
  __skipTime(1200);
  runBlockClock();
  equal(state(bin, "stage"), 2, "ready");
  equal(overworld.sounds.at(-1).id, "block.composter.ready", "heard");
  const heard = overworld.sounds.length;
  runBlockClock();
  equal(overworld.sounds.length, heard, "once");
  compostBinComponent.onPlayerInteract({ block: bin, player });
  equal(player.inventory.count(`${NS}:fertilizer`), 4, "fertilizer");

  // A bin that lost its start time (pushed by a piston in 1.2.0) starts over, not for ever.
  const moved = place("compost_bin", at(6), { stage: 1, manure: 4 });
  runBlockClock();
  equal(state(moved, "stage"), 1, "the count starts now");
  __skipTime(DAY);
  runBlockClock();
  equal(state(moved, "stage"), 2, "ready a day later");
});

test("audit: fertilizer grows alfalfa but does not finish a compost bin or a station", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  mc.__defineState(`${NS}:stage`, [0, 1, 2]);
  mc.__defineState(`${NS}:growth`, [0, 1, 2, 3]);
  hold(player, `${NS}:fertilizer`, 3);
  const bin = place("compost_bin", at(0), { stage: 0, manure: 0 });
  const churn = place("butter_churn", at(2), { stage: 1, busy: false });
  for (const block of [bin, churn]) __click(player, block);
  equal(state(bin, "stage"), 0, "the bin stays empty");
  equal(state(churn, "stage"), 1, "the churn too");
  equal(player.inventory.count(`${NS}:fertilizer`), 3, "none used up");
  const crop = place("alfalfa_crop", at(4), { growth: 0 });
  __click(player, crop);
  equal(state(crop, "growth"), 2, "the crop grows");
  equal(player.inventory.count(`${NS}:fertilizer`), 2, "one used");
});

test("audit: fertilizer ripens crops that share a longer state, and is not spent on plants that are no crop", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  // Bedrock's `age` runs to 15 for every block, but each block takes only its own values.
  const AGE = [...Array(16).keys()];
  mc.__defineState("age", AGE);
  mc.__defineState("growth", [0, 1, 2, 3, 4, 5, 6, 7]);
  const grows = (typeId, name, value, max) => {
    const permutation = new BlockPermutation(typeId, { [name]: value });
    permutation.withState = (key, next) => {
      if (next > max) throw new Error(`${typeId} has no ${key} ${next}`);
      return grows(typeId, key, next, max);
    };
    return permutation;
  };
  /** [stage after one use, fertilizer used] */
  const use1 = (...plant) => {
    const block = overworld.getBlock(at(3));
    block.setPermutation(grows(...plant));
    hold(player, `${NS}:fertilizer`, 5);
    fertilizerComponent.onUseOn({ source: player, block });
    return `${block.permutation.getState(plant[1])}/${5 - player.inventory.count(`${NS}:fertilizer`)}`;
  };
  equal(use1("minecraft:nether_wart", "age", 0, 3), "2/1", "nether wart: two stages");
  equal(use1("minecraft:nether_wart", "age", 2, 3), "3/1", "one before ripe: the last one");
  equal(use1("minecraft:nether_wart", "age", 3, 3), "3/0", "ripe: none used");
  equal(use1("minecraft:cocoa", "age", 1, 2), "2/1", "cocoa at its middle stage");
  equal(use1("minecraft:wheat", "growth", 6, 7), "7/1", "wheat");
  // These accept 0-7 but are ripe earlier.
  for (const [id, ripe] of [["sweet_berry_bush", 3], ["torchflower_crop", 1], ["pitcher_crop", 4]]) {
    equal(use1(`minecraft:${id}`, "growth", ripe - 1, 7), `${ripe}/1`, `${id}: its last stage`);
    equal(use1(`minecraft:${id}`, "growth", ripe, 7), `${ripe}/0`, `${id}: ripe, none used`);
  }
  for (const [id, name, max] of [["cactus", "age", 15], ["reeds", "age", 15], ["fire", "age", 15], ["pink_petals", "growth", 7], ["leaf_litter", "growth", 7]]) {
    equal(use1(`minecraft:${id}`, name, 1, max), "1/0", `${id} is no crop`);
  }
  equal(use1("kaleidoscope_cookery:rice_crop", "growth", 1, 7), "3/1", "another add-on's crop");
});

test("audit: breaking grass gives alfalfa seeds in survival, nothing in creative", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const real = Math.random;
  const breakGrass = () => {
    overworld.items = [];
    world.afterEvents.playerBreakBlock.fire({ player, block: overworld.getBlock(at(1)), brokenBlockPermutation: new BlockPermutation("minecraft:short_grass") });
    return overworld.items.map((drop) => drop.item.typeId).join();
  };
  Math.random = () => 0;
  try {
    equal(breakGrass(), `${NS}:alfalfa_seeds`, "survival");
    player.gameMode = "Creative";
    equal(breakGrass(), "", "creative");
  } finally {
    Math.random = real;
  }
});

test("M2: one click with a brush is handled once, by M2 only", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 1, "female");
  hold(player, `${NS}:brush`);
  assert(__interact(player, cow), "handled");
  world.afterEvents.itemUse.fire({ source: player, itemStack: new ItemStack(`${NS}:brush`) });
  __advance(1);
  assert(care.isMarkedToday(cow, "groom"), "groomed");
  equal(cow.getDynamicProperty("kaleidoscope_ranching:love_until"), undefined, "breeding untouched");
});

// --- 1.1 動物動作 ----------------------------------------------------------

const actions = await import("../../packs/BP/scripts/core/actions.js");
const ACTION = `${NS}:action`;
const always = () => 0;
const { ANIMALS: ACTION_ANIMALS } = await import("../../packs/BP/scripts/data/animals.js");

test("1.1 actions: petting and brushing play the petted animation, which ends by itself", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 1, "female");
  equal(cow.getProperty(ACTION), "none", "starts at rest");
  player.isSneaking = true; // petting is a sneaking, empty-handed use
  __interact(player, cow);
  __advance(1);
  equal(cow.getProperty(ACTION), "petted", "pet");
  __advance(60);
  equal(cow.getProperty(ACTION), "none", "back to rest after 2.5 s");
  player.isSneaking = false;
  const calf = ranch("cow", 2, "female");
  hold(player, `${NS}:brush`);
  __interact(player, calf);
  __advance(1);
  equal(calf.getProperty(ACTION), "petted", "brushing too");
});

test("1.1 actions: animals standing at a trough with their feed eat, others do not", () => {
  clearWorld();
  const trough = place("trough", at(0), { fill: 5, kind: 1 });
  const cow = ranch("cow", 1, "female");
  const far = ranch("cow", 6, "female");
  const hen = ranch("chicken", 1, "female", 1);
  equal(actions.playAtBlock(trough, [cow, far, hen], "eat", (e) => e.typeId.endsWith("cow"), always), 1, "one animal plays");
  equal(cow.getProperty(ACTION), "eat", "the cow at the trough eats");
  equal(far.getProperty(ACTION), "none", "a cow six blocks away does not");
  equal(hen.getProperty(ACTION), "none", "a hen does not eat hay");
});

test("1.1 actions: the clock makes animals at a water trough drink, and leaves sleeping ones alone", () => {
  clearWorld();
  place("water_trough", at(0), { water: 3 });
  const goat = ranch("goat", 1, "female");
  const sleeper = ranch("goat", 0, "female", 1);
  sleeper.triggerEvent(`${NS}:fall_asleep`);
  const random = Math.random;
  Math.random = always;
  try {
    runBlockClock();
  } finally {
    Math.random = random;
  }
  equal(goat.getProperty(ACTION), "drink", "drinks");
  equal(sleeper.getProperty(ACTION), "none", "asleep, it does not");
});

test("1.1 actions: every animal's client entity plays the actions only while awake", () => {
  for (const { id } of ACTION_ANIMALS) {
    const description = JSON.parse(readFileSync(new URL(`../../packs/RP/entity/${id}.entity.json`, import.meta.url), "utf8"))["minecraft:client_entity"].description;
    equal(description.animations.actions, `controller.animation.${NS}.${id}.actions`, `${id} has the controller`);
    const entry = description.scripts.animate.find((e) => typeof e === "object" && "actions" in e);
    assert(entry?.actions.includes("sleeping"), `${id}: not while asleep`);
    const look = description.scripts.animate.find((e) => typeof e === "object" && "look_at_target" in e);
    assert(look?.look_at_target.includes("action"), `${id}: stops looking at the player while it eats`);
  }
});

// --- 1.1 追加: the new animals' special actions --------------------------------

const special = await import("../../packs/BP/scripts/systems/specialActions.js");
const actionData = await import("../../packs/BP/scripts/data/actions.js");
const never = () => 0.99;
/** Moves the clock on to `hour` ticks into the next day (day: < 12000). */
const timeOfDay = (tod) => __skipTime((24000 + tod - world.getTimeOfDay()) % 24000);
const hurtBy = (entity, attacker) => world.afterEvents.entityHurt.fire({ hurtEntity: entity, damage: 1, damageSource: { cause: "entityAttack", damagingEntity: attacker } });

test("1.1 special: an adult tom near a player now and then fans out; hens, poults and far toms do not", () => {
  clearWorld();
  __newPlayer(at(0));
  const tom = ranch("turkey", 3, "male");
  const hen = ranch("turkey", 3, "female", 1);
  const poult = ranch("turkey", 2, "male", 2);
  poult.triggerEvent(`${NS}:become_baby`);
  const far = ranch("turkey", actionData.DISPLAY_RANGE + 3, "male");
  equal(special.displayNearPlayers(never), 0, "not every pass");
  equal(special.displayNearPlayers(always), 1, "one tom displays");
  equal(tom.getProperty(ACTION), "display", "the tom near the player");
  for (const [bird, why] of [[hen, "a hen"], [poult, "a poult"], [far, "a tom beyond 8 blocks"]]) equal(bird.getProperty(ACTION), "none", why);
  __advance(actionData.ACTION_SECONDS.display * 20);
  equal(tom.getProperty(ACTION), "none", "back to rest after the display");
  tom.triggerEvent(`${NS}:fall_asleep`);
  equal(special.displayNearPlayers(always), 0, "asleep, it does not");
});

test("audit: a bird that unloaded in mid-action can play it again once it is back", () => {
  clearWorld();
  __newPlayer(at(0));
  const tom = ranch("turkey", 3, "male");
  equal(special.displayNearPlayers(always), 1, "displays");
  tom.isValid = false; // unloaded: the timer cannot reset the property
  __advance(actionData.ACTION_SECONDS.display * 20);
  tom.isValid = true;
  equal(tom.getProperty(ACTION), "display", "left as it was");
  world.afterEvents.entityLoad.fire({ entity: tom });
  equal(tom.getProperty(ACTION), "none", "at rest after loading");
  equal(special.displayNearPlayers(always), 1, "and displays again");
  const zombie = overworld.__spawnVanilla("minecraft:zombie", at(5));
  world.afterEvents.entityLoad.fire({ entity: zombie });
  equal(zombie.getProperty(ACTION), undefined, "other mobs are left alone");
});

test("1.1 special: a quail on sand dust-bathes in the daytime and raises dust where a player can see", () => {
  clearWorld();
  timeOfDay(2000);
  __newPlayer(at(0));
  const bather = ranch("quail", 3, "female");
  const chick = ranch("quail", 4, "male", 2);
  chick.triggerEvent(`${NS}:become_baby`);
  const onGrass = ranch("quail", 5, "female", 4);
  __place(overworld, { x: 3, y: 63, z: 0 }, "minecraft:sand");
  __place(overworld, { x: 4, y: 63, z: 2 }, "minecraft:dirt");
  __place(overworld, { x: 5, y: 63, z: 4 }, "minecraft:grass_block");
  equal(special.dustBathNearPlayers(always), 2, "the quail on sand and the chick on dirt");
  equal(bather.getProperty(ACTION), "dust_bath", "bathes");
  equal(chick.getProperty(ACTION), "dust_bath", "chicks too");
  equal(onGrass.getProperty(ACTION), "none", "not on grass");
  __advance(Math.round(actionData.DUST_PUFFS[0] * 20));
  assert(overworld.particles.some((p) => p.id === "minecraft:falling_dust_sand_particle"), "sand dust rises");
  assert(overworld.particles.some((p) => p.id === "minecraft:falling_dust_red_sand_particle"), "dirt dust rises");
  __advance(actionData.ACTION_SECONDS.dust_bath * 20);
  equal(bather.getProperty(ACTION), "none", "back to rest after the bath");
  overworld.particles = [];
  // Nobody near enough to see: the bath still plays, but no particles are spawned.
  const lonely = ranch("quail", 40, "female");
  __place(overworld, { x: 40, y: 63, z: 0 }, "minecraft:sand");
  assert(special.dustBath(lonely), "bathes");
  __advance(Math.round(actionData.DUST_PUFFS[0] * 20));
  equal(overworld.particles.length, 0, "no dust nobody sees");
  timeOfDay(15000);
  __advance(actionData.ACTION_SECONDS.dust_bath * 20);
  equal(special.dustBathNearPlayers(always), 0, "not at night");
  noText(world.getAllPlayers()[0], "dust bath");
});

test("1.1 special: an alpaca hit by a player spits at them: sound and particles only, no damage", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const alpaca = ranch("alpaca", 2, "female");
  hurtBy(alpaca, player);
  __advance(1);
  equal(alpaca.getProperty(ACTION), "spit", "plays the spit");
  assert(overworld.sounds.some((s) => s.id === actionData.SPIT_SOUND), "spits audibly");
  assert(Math.abs(alpaca.getRotation().y - 90) < 0.01, "turns to face the player (to its -x)");
  __advance(20);
  const spit = overworld.particles.filter((p) => p.id === actionData.SPIT_PARTICLE);
  equal(spit.length, actionData.SPIT_STEPS, "the spit flies to the player");
  assert(Math.abs(spit.at(-1).location.x - player.location.x) < 0.01, "and lands on them");
  equal(alpaca.getProperty(ACTION), "none", "back to rest");
  hurtBy(alpaca, player);
  __advance(1);
  equal(alpaca.getProperty(ACTION), "none", "not again so soon");
  __advance(actionData.SPIT_COOLDOWN_TICKS);
  const zombie = overworld.spawnEntity("minecraft:zombie", at(1));
  hurtBy(alpaca, zombie);
  __advance(1);
  equal(alpaca.getProperty(ACTION), "none", "a zombie is not spat at");
  const sleeper = ranch("alpaca", 3, "male", 2);
  sleeper.triggerEvent(`${NS}:fall_asleep`);
  hurtBy(sleeper, player);
  __advance(1);
  equal(sleeper.getProperty(ACTION), "spit", "a sleeping alpaca wakes up spitting");
  noText(player, "spit");
});

test("1.1 special: the property and the client animations carry the new actions", () => {
  for (const { id } of ACTION_ANIMALS) {
    const bp = JSON.parse(readFileSync(new URL(`../../packs/BP/entities/${id}.json`, import.meta.url), "utf8"))["minecraft:entity"];
    const values = bp.description.properties[ACTION].values;
    equal(JSON.stringify(values), JSON.stringify(actionData.ACTIONS), `${id}: every action is a property value`);
    const controller = Object.values(JSON.parse(readFileSync(new URL(`../../packs/RP/animation_controllers/${id}.actions.animation_controllers.json`, import.meta.url), "utf8")).animation_controllers)[0];
    const own = actionData.SPECIAL_ACTIONS[id];
    for (const key of ["display", "dust_bath", "spit"]) {
      equal(Boolean(controller.states[key]), key === own, `${id}: ${key} state only on its animal`);
    }
    if (own) {
      const exit = controller.states[own].transitions[0].done;
      assert(exit.includes(`q.state_time > ${actionData.ACTION_SECONDS[own]}`), `${id}: ${own} stops after its time`);
      assert(controller.states.idle.transitions.some((t) => t[own]), `${id}: idle starts ${own}`);
    }
    equal(Boolean(controller.states.shake), id === "alpaca", `${id}: only the alpaca shakes its head`);
  }
  const bones = JSON.parse(readFileSync(new URL("../../packs/RP/models/entity/alpaca.geo.json", import.meta.url), "utf8"))["minecraft:geometry"][0].bones;
  for (const ear of ["a_ear_left", "a_ear_right", "b_ear_left", "b_ear_right"]) assert(bones.some((b) => b.name === ear), `alpaca ${ear} bone`);
});

{
  const { lowestPoint } = await import("../posed.mjs");
  const rpJson = (path) => JSON.parse(readFileSync(new URL(`../../packs/RP/${path}`, import.meta.url), "utf8"));
  const modelOf = (id) => rpJson(`models/entity/${id}.geo.json`)["minecraft:geometry"][0].bones;
  const boneOf = (id, name) => modelOf(id).find((b) => b.name === name);
  const pose = (id, key, file = `${id}.${key === "sleep" ? "sleep" : "actions"}`) => rpJson(`animations/${file}.animation.json`).animations[`animation.${NS}.${id}.${key}`].bones;

  test("animal art: lambs and crias do not wear the grown animal's fleece, nor sheep the lamb's", () => {
    const shown = (id, bone, look) => {
      const rules = Object.values(rpJson(`render_controllers/${id}.render_controllers.json`).render_controllers)[0].part_visibility;
      const rule = Object.assign({}, ...rules)[bone];
      return Function(`return (${rule.replace(/q\.(\w+)/g, (_, flag) => Boolean(look[flag]))});`)();
    };
    for (const [id, bones] of [["sheep", ["wool_body", "wool_head", "wool_tail", "wool_leg_fl"]], ["alpaca", ["wool_coat", "wool_neck", "wool_leg_fl"]]]) {
      for (const bone of bones) {
        assert(shown(id, bone, {}), `${id}: ${bone} on an unshorn adult`);
        assert(!shown(id, bone, { is_sheared: true }), `${id}: ${bone} gone once shorn`);
        assert(!shown(id, bone, { is_baby: true }), `${id}: ${bone} not on the young`);
      }
    }
    assert(shown("sheep", "wool_lamb", { is_baby: true }) && !shown("sheep", "wool_lamb", {}), "the lamb's wool is the lamb's only");
    assert(!shown("sheep", "wool_lamb", { is_baby: true, is_sheared: true }), "and goes when it is shorn");
    assert(!shown("pig", "saddle", { is_baby: true, is_saddled: true }), "no saddle over a piglet");
  });

  test("animal art: heads are joined to the body, the lamb's cap covers its skull, the alpaca's ears lean out", () => {
    const meet = (a, b) => [0, 1, 2].every((i) => a.origin[i] < b.origin[i] + b.size[i] && b.origin[i] < a.origin[i] + a.size[i]);
    for (const id of ["quail", "sheep"]) {
      const torso = boneOf(id, "a_torso").cubes;
      assert(boneOf(id, "a_head").cubes.some((head) => torso.some((cube) => meet(head, cube))), `${id}: the head touches the trunk`);
    }
    const top = (cube) => cube.origin[1] + cube.size[1];
    const [skull, , , , cap] = boneOf("sheep", "b_head").cubes;
    assert(top(cap) > top(skull) + 0.1, "the cap stands proud of the skull");
    for (const age of ["a", "b"]) {
      assert(boneOf("alpaca", `${age}_ear_left`).cubes[0].rotation[2] > 0, `${age}: left ear (+x) leans to +x`);
      assert(boneOf("alpaca", `${age}_ear_right`).cubes[0].rotation[2] < 0, `${age}: right ear leans the other way`);
    }
  });

  test("animal art: grazing brings the muzzle near the grass and never under it", () => {
    for (const id of ["cow", "buffalo", "yak", "sheep", "goat"]) {
      for (const [bone, baby] of [["a_head", false], ["b_head", true]]) {
        const { y } = lowestPoint(modelOf(id), pose(id, "graze"), { baby, visible: (b) => b.name === bone });
        assert(y > 0.5 && y < 6.5, `${id} ${bone}: ${y.toFixed(1)} px above the ground`);
      }
    }
    // The goose and the turkey bow deeper to the grass than to a trough.
    const dip = (id, key) => Number(/\* ([\d.]+)$/.exec(pose(id, key).head.position?.[1] ?? "")?.[1] ?? 0);
    for (const id of ["goose", "turkey"]) assert(dip(id, "graze") > dip(id, "eat"), `${id} bows deeper`);
  });

  test("animal art: asleep, geese and turkeys show their heads, rabbits lay their ears back, tails lie behind the rump", () => {
    for (const id of ["goose", "turkey", "quail"]) equal(JSON.stringify(pose(id, "sleep").head.rotation), "[0,155,0]", `${id}: the head turned round, not folded into the back`);
    equal(JSON.stringify(pose("goose", "sleep").b_head.rotation), "[0,155,0]", "the gosling's too");
    assert(!pose("goose", "sleep").m_knob, "the gander keeps his knob");
    for (const key of ["sleep", "petted", "eat"]) assert(pose("rabbit", key).a_ears.rotation[0] < 0, `rabbit ${key}: the ears lean back`);
    for (const id of ["cow", "yak", "buffalo", "alpaca"]) for (const tail of ["a_tail", "b_tail"]) assert(pose(id, "sleep")[tail].rotation[0] > 0, `${id} ${tail}: out behind the rump`);
    assert(pose("goat", "sleep").a_tail.rotation[0] < 0, "the goat's upright tail tips back");
  });

  test("animal art: a fluttering bird's wings only swing outward", () => {
    for (const id of ["chicken", "duck", "goose", "quail", "turkey"]) {
      const walk = pose(id, "walk", id);
      for (const [bone, sign] of [["a_wing_left", -1], ["a_wing_right", 1], ["b_wing_left", -1], ["b_wing_right", 1]]) {
        const angle = (time) => Function("sin", `return (${walk[bone].rotation[2].replace(/math\.sin/g, "sin").replace(/q\.life_time/g, time).replace(/q\.\w+/g, "false")});`)((deg) => Math.sin((deg * Math.PI) / 180));
        const beat = Array.from({ length: 24 }, (_, i) => sign * angle(i * 0.01));
        assert(Math.min(...beat) >= 0 && Math.max(...beat) > 45, `${id} ${bone}: ${Math.min(...beat).toFixed(0)} to ${Math.max(...beat).toFixed(0)} degrees`);
      }
    }
  });
}

// --- M3: carcasses and the butcher rack -----------------------------------

const butcherData = await import("../../packs/BP/scripts/data/butcher.js");
const animalsData = await import("../../packs/BP/scripts/data/animals.js");
const await_species = await import("../../packs/BP/scripts/data/species.js");
const RACK = COMPONENTS["kaleidoscope_ranching:butcher_rack"];
const NEST = COMPONENTS["kaleidoscope_ranching:nest_box"];
const INCUBATOR = COMPONENTS["kaleidoscope_ranching:incubator"];
const STATION = COMPONENTS["kaleidoscope_ranching:station"];
const AUTO_STATION_FX = COMPONENTS["kaleidoscope_ranching:auto_station"];
const rackAt = (x = 10) => __place(overworld, { x, y: 64, z: 0 }, "kaleidoscope_ranching:butcher_rack", {
  "kaleidoscope_ranching:carcass": "none", "kaleidoscope_ranching:skinned": false, "kaleidoscope_ranching:cut": false,
  "kaleidoscope_ranching:drying": 0, "kaleidoscope_ranching:drying_mix": 0,
});
/** Breaks a block the way the game does: both hooks fire, the block is air by then. */
function breakBlock(component, block) {
  const brokenBlockPermutation = block.permutation;
  block.setType("minecraft:air");
  component.onPlayerBreak?.({ block, dimension: block.dimension, brokenBlockPermutation });
  component.onBreak?.({ block, dimension: block.dimension, brokenBlockPermutation });
}
const use = (component, block, player) => component.onPlayerInteract({ block, player, dimension: block.dimension });
const dropsOf = (typeId) => overworld.items.filter((drop) => drop.item.typeId === typeId);

function carcassFrom(type, sex, setup = () => {}) {
  const animal = ranch(type, 1, sex);
  setup(animal);
  animal.kill();
  const drop = overworld.items.find((d) => d.item.typeId === `kaleidoscope_ranching:${type}_carcass`);
  overworld.items = [];
  return drop?.item;
}

function cutAll(player, rack, limit = 20) {
  hold(player, "minecraft:iron_sword");
  for (let i = 0; i < limit && rack.permutation.getState("kaleidoscope_ranching:carcass") !== "none"; i++) {
    hold(player, "minecraft:iron_sword");
    use(RACK, rack, player);
  }
}

test("an adult dies into one carcass that remembers its sex; a baby drops nothing", () => {
  clearWorld();
  const carcass = carcassFrom("cow", "male");
  assert(carcass, "carcass dropped");
  equal(carcass.amount, 1, "one carcass");
  equal(carcass.getDynamicProperty("kaleidoscope_ranching:carcass_male"), true, "male recorded");
  const calf = ranch("cow", 1, "female");
  calf.triggerEvent("kaleidoscope_ranching:become_baby");
  calf.kill();
  equal(overworld.items.length, 0, "no drop from a calf");
});

test("audit: a pig killed with a Cookery kitchen knife also drops Cookery's oil, as a vanilla pig does", () => {
  const OIL = "kaleidoscope_cookery:oil";
  const KNIFE = "kaleidoscope_cookery:iron_kitchen_knife";
  const killed = (type, item, { baby = false, looting = 0, by } = {}) => {
    clearWorld();
    const player = __newPlayer(at(0));
    const stack = new ItemStack(item, 1);
    player.inventory.setItem(0, stack);
    if (looting) {
      const own = stack.getComponent.bind(stack);
      stack.getComponent = (id) => (id === "minecraft:enchantable" ? { getEnchantment: () => ({ level: looting }) } : own(id));
      player.inventory.getItem = () => stack;
    }
    const animal = ranch(type, 1, "female");
    if (baby) animal.triggerEvent("kaleidoscope_ranching:become_baby");
    animal.remove();
    world.afterEvents.entityDie.fire({ deadEntity: animal, damageSource: { damagingEntity: by === undefined ? player : by } });
    return dropsOf(OIL).reduce((n, drop) => n + drop.item.amount, 0);
  };
  const real = Math.random;
  try {
    Math.random = () => 0;
    equal(killed("pig", KNIFE), 1, "at least one");
    equal(dropsOf("kaleidoscope_ranching:pig_carcass").length, 1, "the carcass still drops");
    equal(killed("pig", "minecraft:iron_sword"), 0, "not with a sword");
    equal(killed("pig", KNIFE, { by: null }), 0, "not when something else killed it");
    equal(killed("cow", KNIFE), 0, "pigs only");
    equal(killed("pig", KNIFE, { baby: true }), 1, "a piglet too, as in Cookery");
    equal(dropsOf("kaleidoscope_ranching:pig_carcass").length, 0, "but no carcass");
    Math.random = () => 0.99;
    equal(killed("pig", KNIFE), 2, "two at most");
    equal(killed("pig", KNIFE, { looting: 3 }), 5, "up to three more with Looting III");
  } finally {
    Math.random = real;
  }
});

test("a bull carcass is cut stroke by stroke into vanilla beef, cuts and horns", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = rackAt();
  player.inventory.setItem(0, carcassFrom("cow", "male"));
  use(RACK, rack, player);
  equal(rack.permutation.getState("kaleidoscope_ranching:carcass"), "cow", "carcass hanging");
  cutAll(player, rack);
  equal(rack.permutation.getState("kaleidoscope_ranching:carcass"), "none", "rack emptied");
  for (const id of ["minecraft:beef", "kaleidoscope_ranching:beef_brisket", "kaleidoscope_ranching:large_bone", "kaleidoscope_ranching:cattle_horn"]) {
    assert(player.inventory.count(id) > 0, `got ${id}`);
  }
  assert(player.inventory.count("minecraft:beef") >= 3, "males give the bonus beef");
});

test("a cow carcass has no horns, and needs a blade", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = rackAt();
  player.inventory.setItem(0, carcassFrom("cow", "female"));
  use(RACK, rack, player);
  use(RACK, rack, player); // empty hand
  refused(player, "asks for a blade");
  hold(player, "kaleidoscope_cookery:iron_kitchen_knife");
  use(RACK, rack, player);
  assert(player.inventory.count("kaleidoscope_ranching:raw_hide") > 0, "Cookery knife cuts");
  hold(player, "minecraft:iron_axe");
  use(RACK, rack, player);
  cutAll(player, rack);
  equal(player.inventory.count("kaleidoscope_ranching:cattle_horn"), 0, "no horns from a cow");
});

test("the rack shows the partly cut carcass after half the strokes", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = rackAt();
  player.inventory.setItem(0, carcassFrom("pig", "female"));
  use(RACK, rack, player);
  const stage = () => [rack.permutation.getState("kaleidoscope_ranching:skinned"), rack.permutation.getState("kaleidoscope_ranching:cut")];
  const stroke = () => { hold(player, "minecraft:iron_sword"); use(RACK, rack, player); };
  equal(stage().join(), "false,false", "whole, skin on, at first");
  stroke();
  equal(stage().join(), "true,false", "skinned after the pig skin comes off");
  // Half the strokes, rounded up (1.1 adds the offal strokes to the pig's cuts).
  const half = Math.ceil(butcherData.BUTCHER_TABLE.pig_carcass.cuts.length / 2);
  for (let i = 1; i < half - 1; i++) stroke();
  equal(stage().join(), "true,false", "still whole one stroke before half");
  stroke();
  equal(stage().join(), "true,true", `partly cut after ${half} strokes`);
});

test("feathered birds stay feathered until the down and feathers are both taken", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = rackAt();
  player.inventory.setItem(0, carcassFrom("goose", "female"));
  use(RACK, rack, player);
  const skinned = () => rack.permutation.getState("kaleidoscope_ranching:skinned");
  hold(player, "minecraft:iron_sword");
  use(RACK, rack, player);
  equal(skinned(), false, "down off, feathers still on");
  hold(player, "minecraft:iron_sword");
  use(RACK, rack, player);
  equal(skinned(), true, "plucked");
  equal(rack.permutation.getState("kaleidoscope_ranching:cut"), false, "not yet cut");
});

test("an unshorn sheep gives wool of its colour; a sheared one does not", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = rackAt();
  player.inventory.setItem(0, carcassFrom("sheep", "female", (s) => s.triggerEvent("kaleidoscope_ranching:set_color_14")));
  use(RACK, rack, player);
  cutAll(player, rack);
  assert(player.inventory.count("minecraft:red_wool") > 0, "red wool");
  const other = __newPlayer(at(0));
  player.inventory.setItem(0, undefined);
  other.inventory.setItem(0, carcassFrom("sheep", "female", (s) => s.triggerEvent("kaleidoscope_ranching:shear")));
  use(RACK, rack, other);
  cutAll(other, rack);
  const wool = other.inventory.slots.filter((slot) => slot?.typeId.endsWith("_wool"));
  equal(wool.length, 0, "no wool from a sheared sheep");
});

test("breaking a rack drops the carcass, or the remaining cuts, exactly once", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  let rack = rackAt();
  player.inventory.setItem(0, carcassFrom("goat", "male"));
  use(RACK, rack, player);
  breakBlock(RACK, rack);
  const carcasses = dropsOf("kaleidoscope_ranching:goat_carcass");
  equal(carcasses.length, 1, "one carcass back");
  equal(carcasses[0].item.getDynamicProperty("kaleidoscope_ranching:carcass_male"), true, "still male");

  overworld.items = [];
  rack = rackAt(12);
  player.inventory.setItem(0, carcasses[0].item);
  use(RACK, rack, player);
  hold(player, "minecraft:iron_sword");
  use(RACK, rack, player);
  breakBlock(RACK, rack);
  equal(dropsOf("kaleidoscope_ranching:goat_carcass").length, 0, "no carcass once cut");
  equal(dropsOf("kaleidoscope_ranching:billy_goat_horn").length, 1, "remaining cuts dropped once");
});

test("the rack cannot be placed without room above it", () => {
  clearWorld();
  const below = __place(overworld, { x: 0, y: 64, z: 0 }, "minecraft:air");
  __place(overworld, { x: 0, y: 65, z: 0 }, "minecraft:stone");
  const event = { block: below, cancel: false };
  RACK.beforeOnPlayerPlace(event);
  assert(event.cancel, "cancelled");
});

const WHEEL = COMPONENTS["kaleidoscope_ranching:cheese_wheel"];
const wheelAt = (x = 10) => __place(overworld, { x, y: 64, z: 0 }, "kaleidoscope_ranching:cheese_wheel", { "kaleidoscope_ranching:cut": 0 });
const slicesHeld = (player) => {
  let n = 0;
  for (let i = 0; i < player.inventory.size; i++) {
    const item = player.inventory.getItem(i);
    if (item?.typeId === "kaleidoscope_ranching:cheese_slice") n += item.amount;
  }
  return n;
};

test("a placed cheese wheel is cut with a blade into four slices, then is gone", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const wheel = wheelAt();
  use(WHEEL, wheel, player);
  equal(slicesHeld(player), 0, "no slice without a blade");
  for (let n = 1; n <= 4; n++) {
    hold(player, "minecraft:iron_sword");
    use(WHEEL, wheel, player);
    equal(slicesHeld(player), n, `slice ${n}`);
    if (n < 4) equal(state(wheel, "cut"), n, `cut state ${n}`);
  }
  equal(wheel.permutation.type.id, "minecraft:air", "the last cut takes the wheel");
  __advance(2); // the spot is forgotten (core/takeAway.js) before the next test puts a wheel there
});

test("breaking a cheese wheel gives back the whole wheel, or the slices left", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  let wheel = wheelAt();
  breakBlock(WHEEL, wheel);
  equal(dropsOf("kaleidoscope_ranching:aged_cheese_wheel").length, 1, "uncut wheel back");

  overworld.items = [];
  wheel = wheelAt(12);
  hold(player, "minecraft:iron_sword");
  use(WHEEL, wheel, player);
  breakBlock(WHEEL, wheel);
  equal(dropsOf("kaleidoscope_ranching:aged_cheese_wheel").length, 0, "no wheel once cut");
  const atWheel = dropsOf("kaleidoscope_ranching:cheese_slice").filter((d) => Math.floor(d.location.x) === 12);
  equal(atWheel.reduce((n, d) => n + d.item.amount, 0), 3, "three slices left");
});

test("vintage and smoked wheels are placed and cut into their own slices", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  for (const [kind, x] of [["vintage", 20], ["smoked", 22]]) {
    const block = `kaleidoscope_ranching:${kind}_cheese_wheel`;
    equal(new ItemStack(block).typeId, block, "the wheel item exists");
    let wheel = __place(overworld, { x, y: 64, z: 0 }, block, { "kaleidoscope_ranching:cut": 0 });
    hold(player, "minecraft:iron_sword");
    use(WHEEL, wheel, player);
    equal(player.inventory.count(`kaleidoscope_ranching:${kind}_cheese_slice`), 1, `${kind} slice`);
    equal(player.inventory.count("kaleidoscope_ranching:cheese_slice"), 0, "not the aged slice");
    overworld.items = [];
    breakBlock(WHEEL, wheel);
    equal(dropsOf(`kaleidoscope_ranching:${kind}_cheese_slice`).reduce((n, d) => n + d.item.amount, 0), 3, "three slices left");
    overworld.items = [];
    wheel = __place(overworld, { x, y: 64, z: 2 }, block, { "kaleidoscope_ranching:cut": 0 });
    breakBlock(WHEEL, wheel);
    equal(dropsOf(block).length, 1, `uncut ${kind} wheel back`);
  }
});

const PLACED = COMPONENTS["kaleidoscope_ranching:placed_food"];

test("a placed pizza is eaten in four slices of three hunger, even when full", () => {
  clearWorld();
  overworld.items = [];
  const player = __newPlayer(at(0));
  player.hunger = 4;
  const pizza = __place(overworld, { x: 30, y: 64, z: 0 }, "kaleidoscope_ranching:placed_pizza", { "kaleidoscope_ranching:cut": 0 });
  for (let n = 1; n <= 4; n++) {
    use(PLACED, pizza, player);
    equal(player.hunger, 4 + 3 * n, `slice ${n} feeds`);
    if (n < 4) equal(state(pizza, "cut"), n, `eaten state ${n}`);
  }
  equal(pizza.permutation.type.id, "minecraft:air", "the last slice takes the pizza");

  const second = __place(overworld, { x: 32, y: 64, z: 0 }, "kaleidoscope_ranching:placed_pizza", { "kaleidoscope_ranching:cut": 0 });
  player.hunger = 20;
  use(PLACED, second, player);
  equal(state(second, "cut"), 1, "eaten even when full (can always eat)");
  noText(player, "nothing is said when eating while full");

  overworld.items = [];
  const untouched = __place(overworld, { x: 36, y: 64, z: 0 }, "kaleidoscope_ranching:placed_pizza", { "kaleidoscope_ranching:cut": 0 });
  breakBlock(PLACED, untouched);
  equal(dropsOf("kaleidoscope_ranching:margherita_pizza").length, 1, "an untouched pizza is picked up whole");

  overworld.items = [];
  const third = __place(overworld, { x: 34, y: 64, z: 0 }, "kaleidoscope_ranching:placed_pizza", { "kaleidoscope_ranching:cut": 0 });
  player.hunger = 4;
  use(PLACED, third, player);
  breakBlock(PLACED, third);
  equal(overworld.items.length, 0, "a started pizza gives nothing back");
});

test("a placed fondue hands the bowl back with the last dip, or when broken once started", () => {
  clearWorld();
  overworld.items = [];
  const player = __newPlayer(at(0));
  player.hunger = 0;
  const pot = __place(overworld, { x: 40, y: 64, z: 0 }, "kaleidoscope_ranching:placed_fondue", { "kaleidoscope_ranching:cut": 0 });
  for (let n = 1; n <= 4; n++) use(PLACED, pot, player);
  equal(player.hunger, 12, "four dips of three");
  equal(player.inventory.count("minecraft:bowl"), 1, "the bowl comes back");
  equal(overworld.items.length, 0, "and only once: nothing is dropped as well");
  equal(pot.permutation.type.id, "minecraft:air", "the pot is gone");

  const second = __place(overworld, { x: 42, y: 64, z: 0 }, "kaleidoscope_ranching:placed_fondue", { "kaleidoscope_ranching:cut": 0 });
  player.hunger = 0;
  use(PLACED, second, player);
  breakBlock(PLACED, second);
  equal(dropsOf("minecraft:bowl").length, 1, "a started fondue drops its bowl");
  equal(dropsOf("kaleidoscope_ranching:cheese_fondue").length, 0, "but not the dish");
});

const { PLACED_FOODS } = await import("../../packs/BP/scripts/data/placedFoods.js");
const { DISHES: DISH_ROWS } = await import("../../packs/BP/scripts/data/dishes.js");

test("every shared dish is eaten in four portions worth at least the dish, and hands its bowl back", () => {
  const shared = PLACED_FOODS.filter((food) => food.eat && food.gives && food.portions > 1);
  assert(shared.length >= 9, "the fondue, six stews and two gratins");
  for (const [n, food] of shared.entries()) {
    clearWorld();
    overworld.items = [];
    const player = __newPlayer(at(0));
    player.hunger = 0;
    const block = `kaleidoscope_ranching:${food.block}`;
    const placed = __place(overworld, { x: 50 + n * 2, y: 64, z: 0 }, block, { "kaleidoscope_ranching:cut": 0 });
    for (let k = 0; k < food.portions; k++) use(PLACED, placed, player);
    equal(placed.permutation.type.id, "minecraft:air", `${food.block} is gone after the last portion`);
    equal(player.hunger, food.portions * food.eat, `${food.block} feeds portions x eat`);
    equal(player.inventory.count(food.gives), 1, `${food.block} hands back its bowl`);
    const dish = DISH_ROWS.find((d) => d.id === food.item);
    assert(dish && food.portions * food.eat >= dish.food[0], `${food.item}: sharing is worth at least eating it from the hand`);
    if (food.gives === "minecraft:bowl") equal(dish.carrier, food.gives, `${food.item}: the bowl handed back is the dish's own carrier`);
    const item = JSON.parse(readFileSync(new URL(`../../packs/BP/items/r_${food.item}.json`, import.meta.url), "utf8"))["minecraft:item"].components;
    equal(item["minecraft:block_placer"]?.block, block, `${food.item} places ${food.block}`);
  }
});

test("the placeable foods carry a block placer and keep their own food value", () => {
  const item = (id) => JSON.parse(readFileSync(new URL(`../../packs/BP/items/r_${id}.json`, import.meta.url), "utf8"))["minecraft:item"].components;
  for (const [id, block] of [["aged_cheese_wheel", "cheese_wheel"], ["vintage_cheese_wheel", "vintage_cheese_wheel"], ["smoked_cheese_wheel", "smoked_cheese_wheel"], ["margherita_pizza", "placed_pizza"], ["cheese_fondue", "placed_fondue"]]) {
    equal(item(id)["minecraft:block_placer"]?.block, `kaleidoscope_ranching:${block}`, `${id} places ${block}`);
  }
  equal(item("margherita_pizza")["minecraft:food"].nutrition, 12, "the pizza can still be eaten from the hand");
});

// Placed drinks: one serving each, drunk in place for what the item gives from the hand.
const DRINK_IDS = ["milk_wine", "yak_milk_wine", "cream_cocoa", "yogurt", "yogurt_berry_drink", "milk_tea", "milk_skin_tea"];
const DRINKS = PLACED_FOODS.filter((food) => DRINK_IDS.includes(food.item));
const itemFood = (id) => JSON.parse(readFileSync(new URL(`../../packs/BP/items/r_${id}.json`, import.meta.url), "utf8"))["minecraft:item"].components;

test("the two milk wines, cream cocoa, yogurt, yogurt berry drink and both milk teas can be put down", () => {
  equal(DRINKS.map((food) => food.item).sort().join(), [...DRINK_IDS].sort().join(), "one placed row per drink");
  for (const food of DRINKS) {
    equal(food.portions, 1, `${food.item} is one serving`);
    const item = itemFood(food.item);
    equal(item["minecraft:block_placer"]?.block, `kaleidoscope_ranching:${food.block}`, `${food.item} places ${food.block}`);
    equal(food.eat, item["minecraft:food"].nutrition, `${food.item}: the same hunger as from the hand`);
    equal(food.gives, item["minecraft:food"].using_converts_to, `${food.item}: the same container back`);
    equal(item["minecraft:food"].can_always_eat, true, `${food.item}: like all Ranching food, drinkable when full`);
    equal(Boolean(food.drink), item["minecraft:use_animation"] === "drink", `${food.item}: drunk, or eaten, as the item is`);
  }
});

test("a placed drink is drunk in one go: its food, its container back, and the block is gone", () => {
  for (const [n, food] of DRINKS.entries()) {
    clearWorld();
    const player = __newPlayer(at(0));
    player.hunger = 0;
    const block = `kaleidoscope_ranching:${food.block}`;
    const placed = __place(overworld, { x: 70 + n * 2, y: 64, z: 0 }, block);
    use(PLACED, placed, player);
    equal(player.hunger, food.eat, `${food.item} feeds as the item does`);
    equal(placed.permutation.type.id, "minecraft:air", `${food.item} is gone after one use`);
    if (food.gives) equal(player.inventory.count(food.gives), 1, `${food.item} hands back its container`);
    equal(overworld.items.length, 0, `${food.item}: nothing dropped as well`);
    const sound = overworld.sounds.at(-1)?.id;
    equal(sound, food.drink ? "random.drink" : "random.eat", `${food.item} sounds drunk or eaten`);
  }
});

test("breaking an untouched placed drink gives the drink back", () => {
  for (const [n, food] of DRINKS.entries()) {
    clearWorld();
    const placed = __place(overworld, { x: 70 + n * 2, y: 64, z: 2 }, `kaleidoscope_ranching:${food.block}`);
    breakBlock(PLACED, placed);
    equal(dropsOf(`kaleidoscope_ranching:${food.item}`).length, 1, `${food.item} back whole`);
    if (food.gives) equal(dropsOf(food.gives).length, 0, `${food.item}: not its empty container as well`);
  }
});

test("a placed drink is drunk even with a full hunger bar, with no text on screen", () => {
  for (const [n, food] of DRINKS.entries()) {
    clearWorld();
    const player = __newPlayer(at(0));
    player.hunger = 20;
    const placed = __place(overworld, { x: 70 + n * 2, y: 64, z: 4 }, `kaleidoscope_ranching:${food.block}`);
    use(PLACED, placed, player);
    equal(player.actionBar.length, 0, `${food.item}: no text on screen`);
    equal(placed.permutation.type.id, "minecraft:air", `${food.item} is drunk when full`);
    if (food.gives) equal(player.inventory.count(food.gives), 1, `${food.item}: container back`);
  }
});

test("using the spot of a drink already drunk gives nothing more", () => {
  for (const [n, food] of DRINKS.entries()) {
    clearWorld();
    const player = __newPlayer(at(0));
    player.hunger = 0;
    const placed = __place(overworld, { x: 70 + n * 2, y: 64, z: 8 }, `kaleidoscope_ranching:${food.block}`);
    use(PLACED, placed, player);
    use(PLACED, placed, player);
    equal(player.hunger, food.eat, `${food.item}: fed once`);
    if (food.gives) equal(player.inventory.count(food.gives), 1, `${food.item}: one container`);
    equal(overworld.items.length, 0, `${food.item}: nothing dropped`);
    equal(placed.permutation.type.id, "minecraft:air", `${food.item}: still gone`);
  }
});

test("audit: what a player just finished is not dropped again if the game fires onBreak for it", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const lastBite = (component, typeId, states, x) => {
    const block = __place(overworld, { x, y: 64, z: 10 }, typeId, states);
    const brokenBlockPermutation = block.permutation;
    use(component, block, player);
    component.onBreak({ block, dimension: overworld, brokenBlockPermutation });
    equal(overworld.items.length, 0, `${typeId}: nothing dropped`);
    __advance(2);
    // The same spot later: a dish broken there drops as ever.
    breakBlock(component, __place(overworld, { x, y: 64, z: 10 }, typeId, states));
    equal(overworld.items.length, 1, `${typeId}: broken later, it drops`);
    overworld.items = [];
  };
  for (const [n, food] of DRINKS.entries()) lastBite(PLACED, `${NS}:${food.block}`, {}, 70 + n * 2);
  hold(player, "minecraft:iron_sword");
  lastBite(WHEEL, `${NS}:cheese_wheel`, { [`${NS}:cut`]: 3 }, 90);
});

test("a placed drink is only drunk by a player", () => {
  clearWorld();
  const food = DRINKS[0];
  const placed = __place(overworld, { x: 70, y: 64, z: 6 }, `kaleidoscope_ranching:${food.block}`);
  use(PLACED, placed, undefined);
  equal(placed.permutation.type.id, `kaleidoscope_ranching:${food.block}`, "nothing happens without a player");
  equal(overworld.items.length, 0, "and nothing is dropped");
});

// --- M3: milking and nursing ----------------------------------------------

test("milking gives one bottle per cow per day and needs an empty bottle", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 1, "female");
  care.setAffection(cow, 100);
  careFor(cow, 3);
  hold(player, "kaleidoscope_ranching:milking_pail");
  __interact(player, cow);
  refused(player, "needs a bottle");
  player.inventory.setItem(1, new ItemStack("minecraft:glass_bottle", 2));
  __interact(player, cow);
  equal(player.inventory.count("kaleidoscope_ranching:cow_milk"), 1, "a bottle of cow milk");
  __interact(player, cow);
  equal(player.inventory.count("minecraft:glass_bottle"), 1, "only once a day");
  refused(player, "told it was milked");
  __skipTime(DAY);
  __interact(player, cow);
  equal(player.inventory.count("minecraft:glass_bottle"), 0, "milked again the next day");
});

test("bulls and calves cannot be milked", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  player.inventory.setItem(1, new ItemStack("minecraft:glass_bottle", 2));
  hold(player, "kaleidoscope_ranching:milking_pail");
  __interact(player, ranch("cow", 1, "male"));
  const calf = ranch("goat", 2, "female");
  calf.triggerEvent("kaleidoscope_ranching:become_baby");
  __interact(player, calf);
  equal(player.inventory.count("minecraft:glass_bottle"), 2, "no bottle used");
  refused(player, "told why");
});

test("three bottle feedings make a calf grow up and return the bottles", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const calf = ranch("cow", 1, "female");
  calf.triggerEvent("kaleidoscope_ranching:become_baby");
  player.inventory.setItem(1, new ItemStack("kaleidoscope_ranching:goat_milk", 1));
  player.inventory.setItem(2, new ItemStack("kaleidoscope_ranching:cow_milk", 3));
  hold(player, "kaleidoscope_ranching:nursing_bottle");
  __interact(player, calf);
  __interact(player, calf);
  assert(isBaby(calf), "still a calf after two");
  __interact(player, calf);
  assert(!isBaby(calf), "grown after three");
  equal(player.inventory.count("kaleidoscope_ranching:cow_milk") + player.inventory.count("kaleidoscope_ranching:goat_milk"), 1, "three bottles of milk used");
  equal(player.inventory.count("minecraft:glass_bottle"), 3, "bottles returned");
});

test("nursing makes a drinking sound, and in creative gives no empty bottle", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const calf = ranch("cow", 1, "female");
  calf.triggerEvent("kaleidoscope_ranching:become_baby");
  player.inventory.setItem(1, new ItemStack("kaleidoscope_ranching:cow_milk", 3));
  hold(player, "kaleidoscope_ranching:nursing_bottle");
  player.gameMode = mc.GameMode.Creative;
  __interact(player, calf);
  assert(overworld.sounds.some((s) => s.id === "random.drink"), "it drinks");
  equal(player.inventory.count("kaleidoscope_ranching:cow_milk"), 3, "the milk stays");
  equal(player.inventory.count("minecraft:glass_bottle"), 0, "so no bottle comes back");
});

// --- M3: nest box, hopper, hatching, incubator ----------------------------

const nestAt = (x = 0, z = 0) => __place(overworld, { x, y: 64, z }, "kaleidoscope_ranching:nest_box", { "kaleidoscope_ranching:eggs": 0 });

// --- 1.1 追加 新動物 --------------------------------------------------------

test("new animals: a quail lays two eggs a day, a turkey one every other day", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const nest = nestAt();
  ranch("quail", 2, "female");
  use(NEST, nest, player);
  equal(player.inventory.count(`${NS}:quail_egg`), 2, "two quail eggs");

  clearWorld();
  const keeper = __newPlayer(at(0));
  const turkeyNest = nestAt();
  ranch("turkey", 2, "female");
  let laid = 0;
  for (let day = 0; day < 4; day++) {
    use(NEST, turkeyNest, keeper);
    __skipTime(DAY);
  }
  laid = keeper.inventory.count(`${NS}:turkey_egg`);
  equal(laid, 2, "two eggs in four days");
});

test("new animals: shears take an alpaca's fleece, and an unshorn alpaca carcass gives alpaca wool", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const alpaca = ranch("alpaca", 1, "female");
  hold(player, "minecraft:shears");
  assert(__interact(player, alpaca), "handled");
  assert(alpaca.hasComponent("minecraft:is_sheared"), "sheared");
  assert(dropsOf(`${NS}:alpaca_wool`).length === 1, "alpaca wool dropped");
  assert(!__interact(player, alpaca), "cannot shear twice");

  const rack = rackAt();
  player.inventory.setItem(0, carcassFrom("alpaca", "male"));
  player.selectedSlotIndex = 0;
  use(RACK, rack, player);
  equal(rack.permutation.getState(`${NS}:carcass`), "alpaca", "hangs as an alpaca");
  cutAll(player, rack);
  equal(player.inventory.count(`${NS}:alpaca_wool`), 2, "two fleece from the unshorn carcass");
  equal(player.inventory.slots.filter((slot) => slot?.typeId.endsWith("_wool") && slot.typeId.startsWith("minecraft:")).length, 0, "no sheep wool");
  equal(player.inventory.count(`${NS}:alpaca_meat`), 4, "a male gives four");
  equal(player.inventory.count(`${NS}:alpaca_hide`), 1, "one hide");
});

test("new animals: a plucked turkey comes down whole when you sneak with an empty hand", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = rackAt();
  player.inventory.setItem(0, carcassFrom("turkey", "female"));
  player.selectedSlotIndex = 0;
  use(RACK, rack, player);
  player.isSneaking = true;
  player.inventory.setItem(0, undefined);
  use(RACK, rack, player);
  equal(player.inventory.count(`${NS}:whole_turkey`), 0, "not before it is plucked");
  player.isSneaking = false;
  hold(player, "minecraft:iron_sword");
  use(RACK, rack, player);
  equal(player.inventory.count("minecraft:feather"), 3, "plucked: three feathers");
  player.inventory.setItem(player.selectedSlotIndex, undefined);
  player.isSneaking = true;
  use(RACK, rack, player);
  equal(player.inventory.count(`${NS}:whole_turkey`), 1, "taken down whole");
  equal(rack.permutation.getState(`${NS}:carcass`), "none", "the rack is empty");
});

test("new animals: turkeys and alpacas graze; quail do not", () => {
  clearWorld();
  grassPatch(10);
  place("pasture_post", at(0));
  const turkey = ranch("turkey", 1, "female");
  const alpaca = ranch("alpaca", 2, "female");
  const quail = ranch("quail", 3, "female");
  runBlockClock();
  assert(care.isMarkedToday(turkey, "fed"), "the turkey grazed");
  assert(care.isMarkedToday(alpaca, "fed"), "the alpaca grazed");
  assert(!care.isMarkedToday(quail, "fed"), "the quail did not");
});


test("hens lay one egg a day into the nest box, at most three days at once", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const nest = nestAt();
  ranch("chicken", 2, "female");
  use(NEST, nest, player);
  equal(player.inventory.count("minecraft:egg"), 1, "one egg on the first day");
  __skipTime(DAY * 5);
  use(NEST, nest, player);
  equal(player.inventory.count("minecraft:egg"), 4, "three more, not five");
  use(NEST, nest, player);
  equal(player.inventory.count("minecraft:egg"), 4, "nothing more the same day");
});

test("without a rooster no egg is fertilized; with one some are", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const nest = nestAt();
  for (let i = 0; i < 10; i++) care.setAffection(ranch("chicken", 1 + (i % 4), "female", i % 3), 100);
  for (let day = 0; day < 3; day++) {
    use(NEST, nest, player);
    __skipTime(DAY);
  }
  equal(player.inventory.count("kaleidoscope_ranching:fertilized_chicken_egg"), 0, "no rooster, no chicks");
  ranch("chicken", 2, "male");
  for (let day = 0; day < 3; day++) {
    use(NEST, nest, player);
    __skipTime(DAY);
  }
  assert(player.inventory.count("kaleidoscope_ranching:fertilized_chicken_egg") > 5, "fertilized eggs with a rooster at 5 hearts");
});

test("a hopper under the nest box collects the eggs", () => {
  clearWorld();
  const nest = nestAt(0, 0);
  const hopper = __place(overworld, { x: 0, y: 63, z: 0 }, "minecraft:hopper");
  NEST.onPlace({ block: nest, dimension: overworld });
  ranch("chicken", 1, "female");
  ranch("chicken", 2, "female");
  __advance(700);
  equal(hopper.getComponent("minecraft:inventory").container.count("minecraft:egg"), 2, "two eggs in the hopper");
});

test("a fertilized egg in the nest hatches after two days only while a hen broods it", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const nest = nestAt();
  NEST.onPlace({ block: nest, dimension: overworld });
  hold(player, "kaleidoscope_ranching:fertilized_chicken_egg", 1);
  use(NEST, nest, player);
  __skipTime(DAY * 2);
  __advance(700);
  const chicks = () => overworld.getEntities({ type: "kaleidoscope_ranching:chicken" }).filter(isBaby);
  equal(chicks().length, 0, "no hen, no hatching");
  ranch("chicken", 1, "female");
  __advance(700);
  equal(chicks().length, 1, "hatched once a hen is near");
  assert(chicks()[0].hasComponent("minecraft:persistent"), "hatched chicks stay");
});

test("nest boxes and incubators join the shared block clock and leave it when broken", () => {
  clearWorld();
  const registry = (name) => JSON.parse(world.getDynamicProperty(`${NS}:registry:${name}`) ?? "[]");
  const nest = nestAt(0);
  NEST.onPlace({ block: nest, dimension: overworld });
  const incubator = __place(overworld, { x: 3, y: 64, z: 0 }, "kaleidoscope_ranching:incubator", {
    "kaleidoscope_ranching:eggs": 0, "kaleidoscope_ranching:busy": false,
  });
  INCUBATOR.onPlace({ block: incubator, dimension: overworld });
  equal(registry("nest_boxes").length, 1, "nest box tracked");
  equal(registry("incubators").length, 1, "incubator tracked");
  breakBlock(NEST, nest);
  breakBlock(INCUBATOR, incubator);
  equal(registry("nest_boxes").length + registry("incubators").length, 0, "both left the clock");
});

const CLOCK = await import("../../packs/BP/scripts/core/clock.js");
test("1.2.1: a registry spreads over several properties, keeps old saves, and refuses rather than drops when full", () => {
  const prop = (n) => `${NS}:registry:test_big${n ? `:${n}` : ""}`;
  world.setDynamicProperty(prop(0), JSON.stringify(Array.from({ length: CLOCK.REGISTRY_CHUNK }, (_, i) => `k${i}`))); // a 1.2.0 save, full
  const registry = CLOCK.createRegistry("test_big");
  equal(registry.add("k512"), true, "the 513th joins");
  equal(registry.all().length, 513, "and nothing was dropped");
  equal(registry.add("k3"), true, "already listed");
  equal(registry.all().length, 513, "not listed twice");
  for (let n = 1; n < CLOCK.REGISTRY_LIMIT / CLOCK.REGISTRY_CHUNK; n++) {
    world.setDynamicProperty(prop(n), JSON.stringify(Array.from({ length: CLOCK.REGISTRY_CHUNK }, (_, i) => `k${n * CLOCK.REGISTRY_CHUNK + i}`)));
  }
  equal(registry.add("late"), false, "full: refused");
  assert(registry.all().includes("k0"), "the oldest still runs");
  registry.remove("k700");
  equal(registry.add("late"), true, "room again");
  equal(registry.all().length, CLOCK.REGISTRY_LIMIT, "at the limit");
  const longest = JSON.stringify(Array.from({ length: CLOCK.REGISTRY_CHUNK }, () => "minecraft:overworld|-29999999,-64,-29999999"));
  assert(longest.length < 32767, "a chunk of the longest keys fits one property");
  for (let n = 0; n < CLOCK.REGISTRY_LIMIT / CLOCK.REGISTRY_CHUNK; n++) world.setDynamicProperty(prop(n), undefined);
});

test("the incubator hatches only while heated; the countdown pauses when cold", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const incubator = __place(overworld, { x: 0, y: 64, z: 0 }, "kaleidoscope_ranching:incubator", {
    "kaleidoscope_ranching:eggs": 0, "kaleidoscope_ranching:busy": false,
  });
  INCUBATOR.onPlace({ block: incubator, dimension: overworld });
  hold(player, "kaleidoscope_ranching:fertilized_chicken_egg", 1);
  use(INCUBATOR, incubator, player);
  noText(player, "warned it is cold");
  __advance(24000 * 2);
  equal(overworld.getEntities({ type: "kaleidoscope_ranching:chicken" }).length, 0, "cold: nothing hatched");
  __place(overworld, { x: 0, y: 63, z: 0 }, "minecraft:campfire");
  __advance(24000 * 2 + 1200);
  equal(overworld.getEntities({ type: "kaleidoscope_ranching:chicken" }).filter(isBaby).length, 1, "hatched after two heated days");
});

test("1.2.1: a chick is heard cracking its shell and peeping, with a heart over it", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const nest = nestAt();
  NEST.onPlace({ block: nest, dimension: overworld });
  ranch("chicken", 1, "female");
  hold(player, `${NS}:fertilized_chicken_egg`, 1);
  use(NEST, nest, player);
  overworld.sounds = [];
  overworld.particles = [];
  __advance(24000 * 2 + 1200);
  equal(overworld.getEntities({ type: `${NS}:chicken` }).filter(isBaby).length, 1, "hatched");
  equal(overworld.sounds.filter((s) => s.id === "block.turtle_egg.crack").length, 1, "the shell cracks");
  assert(overworld.sounds.some((s) => s.id === "mob.chicken.say" && s.pitch > 1.5), "a high peep");
  assert(overworld.particles.some((p) => p.id === "minecraft:heart_particle"), "a heart");
});

// --- M3: processing stations ----------------------------------------------

const stationAt = (id, x = 0) => __place(overworld, { x, y: 64, z: 0 }, `kaleidoscope_ranching:${id}`, { "kaleidoscope_ranching:busy": false });

const FRAME = (block) => overworld.getBlock(block.location).permutation.getState(`${NS}:frame`);

test("1.1 station frames: the grinder's crank turns twice for a mince, then rests", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const grinder = __place(overworld, { x: 0, y: 64, z: 0 }, `${NS}:meat_grinder`, { [`${NS}:busy`]: false, [`${NS}:frame`]: 0 });
  hold(player, "minecraft:porkchop");
  use(STATION, grinder, player);
  equal(player.inventory.count(`${NS}:pork_mince`), 1, "a mince");
  const seen = [];
  for (let tick = 0; tick < 18; tick++) {
    __advance(1);
    seen.push(FRAME(grinder));
  }
  for (const frame of [1, 2, 3]) assert(seen.includes(frame), `frame ${frame} shown`);
  equal(seen.at(-1), 0, "back at rest");
});

const { playFrames } = await import("../../packs/BP/scripts/core/blockFrames.js");
const fx = await import("../../packs/BP/scripts/systems/blockFx.js");

test("1.1 additions: the chaff cutter's blade and the separator's crank move; the setting stops them", () => {
  clearWorld();
  const cutter = __place(overworld, { x: 0, y: 64, z: 0 }, `${NS}:chaff_cutter`, { [`${NS}:frame`]: 0 });
  assert(playFrames(cutter), "the cutter has frames");
  __advance(4);
  equal(FRAME(cutter), 1, "blade down");
  __advance(8);
  equal(FRAME(cutter), 0, "and up again");
  const player = __newPlayer(at(0));
  const separator = __place(overworld, { x: 4, y: 64, z: 0 }, `${NS}:cream_separator`, { [`${NS}:busy`]: false, [`${NS}:frame`]: 0 });
  hold(player, `${NS}:cow_milk`);
  use(AUTO_STATION_FX, separator, player);
  __advance(2);
  equal(FRAME(separator), 1, "the crank turns when milk goes in");
  __advance(20);
  world.setDynamicProperty("kr:cfg:block_fx", false);
  assert(!playFrames(cutter), "turned off in the settings");
  world.setDynamicProperty("kr:cfg:block_fx", undefined);
});

test("1.1 additions: a dish set down steams while a player is near, and only for a while", () => {
  clearWorld();
  const pot = __place(overworld, { x: 0, y: 64, z: 0 }, `${NS}:placed_fondue`, { [`${NS}:cut`]: 0 });
  COMPONENTS[`${NS}:placed_food`].onPlace({ block: pot });
  assert(fx.fxEntries().some((e) => e.kind === "steam" && e.location.x === 0), "on the list");
  overworld.particles = [];
  equal(fx.runBlockFx(), 0, "nobody near: no particles");
  __newPlayer(at(3));
  equal(fx.runBlockFx(), 1, "a player near: steam");
  __advance(fx.STEAM_SECONDS * 20 + 1);
  fx.runBlockFx();
  assert(!fx.fxEntries().some((e) => e.location.x === 0 && e.location.y === 64 && e.location.z === 0), "gone after five minutes");
});

test("1.2.1: cold dishes and drinks do not steam", () => {
  const steams = (block, n) => {
    clearWorld();
    COMPONENTS[`${NS}:placed_food`].onPlace({ block: __place(overworld, { x: n, y: 90, z: 0 }, `${NS}:${block}`, { [`${NS}:cut`]: 0 }) });
    return fx.fxEntries().some((e) => e.location.x === n && e.location.y === 90);
  };
  const cold = ["placed_yogurt", "placed_yogurt_berry_drink", "placed_cheesecake", "placed_milk_wine", "placed_yak_milk_wine"];
  for (const [n, block] of cold.entries()) assert(!steams(block, n), `${block} is cold`);
  for (const [n, block] of ["placed_yak_stew", "placed_hot_cocoa"].entries()) assert(steams(block, 10 + n), `${block} is hot`);
});

test("1.2.1: loading a hand station sounds like what goes in; only milk pours", () => {
  const load = (station, item, count) => {
    clearWorld();
    const player = __newPlayer(at(0));
    hold(player, item, count);
    const block = __place(overworld, { x: 0, y: 64, z: 0 }, `${NS}:${station}`, { [`${NS}:busy`]: false, [`${NS}:stage`]: 1, [`${NS}:frame`]: 0 });
    use(STATION, block, player);
    assert(block.permutation.getState(`${NS}:busy`), `${station} started`);
    return overworld.sounds.at(-1).id;
  };
  equal(load("spinning_wheel", "minecraft:white_wool", 4), "dig.cloth", "wool");
  equal(load("tanning_rack", `${NS}:raw_hide`, 4), "armor.equip_leather", "a hide");
  equal(load("aging_rack", `${NS}:fresh_cheese`, 8), "block.itemframe.add_item", "a cheese");
  equal(load("butter_churn", `${NS}:cow_milk`, 4), "bucket.fill_water", "milk");
});

test("1.2.1: a rack smokes when the fire under it is lit after the cheese went in, without a click", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = place("aging_rack", at(0), { busy: false, stage: 1 });
  hold(player, `${NS}:fresh_cheese`, 8);
  use(STATION, rack, player);
  const smoke = () => {
    overworld.particles = [];
    fx.runBlockFx();
    return overworld.particles.filter((p) => p.id === "minecraft:campfire_smoke_particle").length;
  };
  equal(smoke(), 0, "no fire yet");
  __place(overworld, { x: 0, y: 63, z: 0 }, "minecraft:campfire", { extinguished: false });
  runBlockClock();
  equal(smoke(), 1, "smoke after the next pass");
  __place(overworld, { x: 0, y: 63, z: 0 }, "minecraft:campfire", { extinguished: true });
  equal(smoke(), 0, "put out: none");
});

test("1.1 station frames: the churn's dasher plunges when a batch goes in; a press has no frames", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const churn = __place(overworld, { x: 0, y: 64, z: 0 }, `${NS}:butter_churn`, { [`${NS}:busy`]: false, [`${NS}:frame`]: 0 });
  hold(player, `${NS}:cow_milk`, 2);
  use(STATION, churn, player);
  __advance(3);
  equal(FRAME(churn), 1, "plunging");
  __advance(40);
  equal(FRAME(churn), 0, "at rest again");
  const press = stationAt("cheese_press", 4);
  hold(player, `${NS}:cow_milk`, 3);
  use(STATION, press, player);
  __advance(3);
  equal(FRAME(press), undefined, "the press has no moving part");
});

test("the cheese press takes three milk and works half a day", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const press = stationAt("cheese_press");
  player.inventory.setItem(0, new ItemStack("kaleidoscope_ranching:cow_milk", 3));
  use(STATION, press, player);
  equal(press.permutation.getState("kaleidoscope_ranching:busy"), true, "working");
  equal(player.inventory.count("kaleidoscope_ranching:cow_milk"), 0, "milk taken");
  use(STATION, press, player);
  assert(!player.actionBar.some((m) => m?.translate?.endsWith("station.working")), "no progress read-out (core/feedback.js)");
  __skipTime(12000);
  use(STATION, press, player);
  equal(player.inventory.count("kaleidoscope_ranching:fresh_cheese"), 1, "one cheese");
  equal(player.inventory.count("kaleidoscope_ranching:whey"), 1, "and the whey");
  equal(press.permutation.getState("kaleidoscope_ranching:busy"), false, "idle again");
});

test("a station takes the milk in hand before other milk", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const churn = stationAt("butter_churn");
  player.inventory.setItem(0, new ItemStack("kaleidoscope_ranching:goat_milk", 1));
  player.inventory.setItem(1, new ItemStack("kaleidoscope_ranching:cow_milk", 2));
  player.selectedSlotIndex = 1;
  use(STATION, churn, player); // holding cow milk: butter needs 2
  __skipTime(600);
  use(STATION, churn, player);
  equal(player.inventory.count("kaleidoscope_ranching:butter"), 1, "one butter");
  equal(player.inventory.count("kaleidoscope_ranching:goat_milk"), 1, "goat milk kept");
});

test("the tanning rack turns hides into leather in a day; sheepskin also gives wool", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = stationAt("tanning_rack");
  player.inventory.setItem(0, new ItemStack("kaleidoscope_ranching:raw_hide", 1));
  use(STATION, rack, player);
  use(STATION, rack, player);
  equal(player.inventory.count("minecraft:leather"), 0, "not cured yet");
  __skipTime(24000);
  use(STATION, rack, player);
  equal(player.inventory.count("minecraft:leather"), 1, "leather from a cow's hide");
  player.inventory.setItem(8, new ItemStack("kaleidoscope_ranching:sheep_skin", 1));
  player.selectedSlotIndex = 8;
  use(STATION, rack, player);
  __skipTime(24000);
  use(STATION, rack, player);
  equal(player.inventory.count("minecraft:leather"), 2, "leather from sheepskin");
  equal(player.inventory.count("minecraft:white_wool"), 1, "and its fleece");
});

test("a block replaced without its break hook ignores the old block's data", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const nest = nestAt();
  ranch("chicken", 2, "female");
  use(NEST, nest, player); // nest data now stored at this position
  const press = stationAt("cheese_press"); // same position, no break hook (like /setblock)
  player.inventory.setItem(0, new ItemStack("kaleidoscope_ranching:cow_milk", 3));
  use(STATION, press, player);
  equal(press.permutation.getState("kaleidoscope_ranching:busy"), true, "press starts normally");
});

test("the pickling vat needs every ingredient and refunds them if broken early", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const vat = stationAt("pickling_vat");
  player.inventory.setItem(0, new ItemStack("kaleidoscope_ranching:duck_egg", 4));
  use(STATION, vat, player);
  refused(player, "missing clay");
  player.inventory.setItem(1, new ItemStack("minecraft:clay_ball", 1));
  use(STATION, vat, player);
  equal(player.inventory.count("kaleidoscope_ranching:duck_egg"), 0, "eggs in the vat");
  breakBlock(STATION, vat);
  equal(dropsOf("kaleidoscope_ranching:duck_egg").reduce((n, d) => n + d.item.amount, 0), 4, "eggs back once");
  equal(dropsOf("minecraft:clay_ball").length, 1, "clay back once");
});

// --- M5: Ranching's public API --------------------------------------------

const API = "kaleidoscope_ranching";
const { speciesOf } = await import("../../packs/BP/scripts/core/animal.js");
const { FEEDS: LIVE_FEEDS } = await import("../../packs/BP/scripts/data/feeds.js");
const sent = (name) => system.__scriptEvents.filter((e) => e.id === `${API}:${name}`).map((e) => JSON.parse(e.message));
const lastResult = () => sent("api_result").at(-1);
function call(name, payload) {
  system.sendScriptEvent(`${API}:${name}`, typeof payload === "string" ? payload : JSON.stringify(payload));
  return lastResult();
}
/** An animal from another add-on: no sex property, sex and livestock come from families. */
function outsider(type, x, sex, z = 0) {
  return overworld.__spawnVanilla(type, at(x, z), {
    "minecraft:type_family": { family: ["mob", "ranching_livestock", `ranching_${sex}`] },
  });
}

__setMaxStack("kr_example:alpaca_carcass", 1);

// The example add-on registers through the same events a real one would.
await import("../../examples/api-example/BP/scripts/main.js");
world.afterEvents.worldLoad.fire({});
__advance(60);

test("M5: a ping is answered with api_ready and the v1 capabilities", () => {
  system.__scriptEvents.length = 0;
  system.sendScriptEvent(`${API}:api_ping`, "");
  const ready = sent("api_ready").at(-1);
  equal(ready?.api, 1, "api version");
  for (const capability of ["register_animal", "register_feed", "register_recipe", "register_butcher", "animal_event"]) {
    assert(ready.capabilities.includes(capability), capability);
  }
});

test("M5 acceptance: the example add-on registers its alpaca, feed, cuts and recipe", () => {
  const alpaca = speciesOf({ typeId: "kr_example:alpaca" });
  assert(alpaca, "alpaca known to Ranching");
  equal(alpaca.dailyProduct.via, "milking_pail", "milked");
  equal(LIVE_FEEDS["kr_example:hay_cube"]?.units, 2, "hay cube is feed");
});

test("M5: a registered animal is fed at the trough, milked, and drops its carcass", () => {
  clearWorld();
  const player = __newPlayer(at(0, -3));
  const trough = place("trough", at(0), { fill: 0, kind: 0 });
  const female = outsider("kr_example:alpaca", 1, "female");
  hold(player, "kr_example:hay_cube", 4);
  troughComponent.onPlayerInteract({ block: trough, player });
  runBlockClock();
  equal(female.getDynamicProperty("kr:fed_day"), Math.floor(world.getAbsoluteTime() / DAY), "ate from the trough");

  care.setAffection(female, 100);
  careFor(female);
  hold(player, `${API}:milking_pail`);
  player.inventory.setItem(5, new ItemStack("minecraft:glass_bottle", 1));
  system.__scriptEvents.length = 0;
  assert(__interact(player, female), "pail handled");
  equal(player.inventory.count("kr_example:alpaca_milk"), 1, "alpaca milk");
  const harvest = sent("animal_event").find((e) => e.type === "harvested");
  equal(harvest?.items?.["kr_example:alpaca_milk"], 1, "harvest broadcast");

  female.kill();
  equal(overworld.items.filter((d) => d.item.typeId === "kr_example:alpaca_carcass").length, 1, "carcass dropped");
});

test("M5: a registered carcass is cut on the butcher rack", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const male = outsider("kr_example:alpaca", 1, "male");
  male.kill();
  const carcass = overworld.items.pop().item;
  equal(carcass.getDynamicProperty(`${API}:carcass_male`), true, "remembers the male");
  const rack = rackAt();
  player.inventory.setItem(0, carcass);
  use(RACK, rack, player);
  equal(rack.permutation.getState(`${API}:carcass`), "sheep", "borrowed look");
  system.__scriptEvents.length = 0;
  cutAll(player, rack);
  equal(rack.permutation.getState(`${API}:carcass`), "none", "rack emptied");
  assert(player.inventory.count("minecraft:mutton") >= 3, "male bonus mutton");
  assert(player.inventory.count(`${API}:large_bone`) >= 1, "Ranching items allowed as cuts");
  assert(sent("animal_event").some((e) => e.type === "butchered" && e.carcass === "kr_example:alpaca_carcass"), "butchered broadcast");
});

test("M5: a registered recipe runs in the fermenting jar", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const jar = stationAt("fermenting_jar");
  player.inventory.setItem(0, new ItemStack("kr_example:alpaca_milk", 1));
  use(STATION, jar, player);
  __skipTime(DAY);
  use(STATION, jar, player);
  equal(player.inventory.count("kr_example:alpaca_yogurt"), 1, "yogurt");
});

test("M5: registered animals breed, and the birth is broadcast", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const female = outsider("kr_example:alpaca", 1, "female");
  const male = outsider("kr_example:alpaca", 2, "male");
  careFor(female);
  careFor(male);
  hold(player, "kr_example:hay_cube", 2);
  __interact(player, female);
  __interact(player, male);
  assert(female.getDynamicProperty(`${API}:pregnant_due`) > 0, "pregnant");
  system.__scriptEvents.length = 0;
  __skipTime(DAY * 3);
  __advance(700);
  equal(overworld.getEntities({ type: "kr_example:alpaca" }).length, 3, "a young alpaca");
  assert(sent("animal_event").some((e) => e.type === "born" && e.animal === "kr_example:alpaca"), "born broadcast");
});

test("M5: a registered bird lays into the nest box and its fertilized egg hatches in the incubator", () => {
  const result = call("register_animal", {
    id: "kr_test:quail",
    reproduction: "egg",
    carcass: "kr_test:quail_carcass",
    dailyProduct: { via: "nest_box", items: ["kr_test:quail_egg"] },
    fertilizedEgg: "kr_test:fertilized_quail_egg",
    care: { eats: ["grain"] },
  });
  equal(result.ok, true, `registered (${result.error})`);
  clearWorld();
  const player = __newPlayer(at(0));
  const nest = nestAt();
  outsider("kr_test:quail", 2, "female");
  use(NEST, nest, player);
  equal(player.inventory.count("kr_test:quail_egg"), 1, "quail egg collected");

  const incubator = __place(overworld, { x: 5, y: 64, z: 0 }, `${API}:incubator`, { [`${API}:eggs`]: 0, [`${API}:busy`]: false });
  __place(overworld, { x: 5, y: 63, z: 0 }, "minecraft:campfire");
  hold(player, "kr_test:fertilized_quail_egg");
  use(INCUBATOR, incubator, player);
  system.__scriptEvents.length = 0;
  __skipTime(DAY * 2);
  runBlockClock();
  equal(overworld.getEntities({ type: "kr_test:quail" }).length, 2, "a quail hatched");
  assert(sent("animal_event").some((e) => e.type === "hatched" && e.animal === "kr_test:quail"), "hatched broadcast");
});

test("M5: built-in and foreign-namespace registrations are refused; bad input gets a reason", () => {
  let r = call("register_animal", { id: `${API}:cow`, reproduction: "gestation", breedItems: ["minecraft:wheat"] });
  equal(r.ok, false, "cannot replace a Ranching animal");
  assert(/own namespace/.test(r.error), r.error);
  r = call("register_feed", { item: "minecraft:wheat", kind: "veg" });
  equal(r.ok, false, "cannot re-register vanilla wheat");
  equal(LIVE_FEEDS["minecraft:wheat"].kind, 1, "wheat unchanged");
  r = call("register_recipe", { id: "kr_test:bad", station: "furnace", inputs: [{ item: "minecraft:egg" }], outputs: [{ item: "minecraft:cake" }] });
  equal(r.ok, false, "unknown station");
  r = call("register_butcher", "{not json");
  equal(r.ok, false, "invalid JSON");
  r = call("register_feed", { item: "kr_test:oats", kind: "grain" });
  equal(r.ok, true, "a valid feed");
  r = call("register_feed", { item: "kr_test:oats", kind: "grain", units: 3 });
  equal(r.ok, true, "registering again is safe");
  equal(LIVE_FEEDS["kr_test:oats"].units, 3, "and updates it");
});

test("1.1 additions API: register_animal takes graze, laying and animations; a grazer reports it", () => {
  let r = call("register_animal", { id: "kr_test:yakling", reproduction: "gestation", breedItems: ["minecraft:wheat"], graze: 2, animations: { eat: "animation.kr_test.yakling.eat" } });
  equal(r.ok, true, `registered (${r.error})`);
  equal(pastureData.grazeOf("kr_test:yakling"), 2, "grazes 2 a day");
  equal(pastureData.grazeOf("kr_test:yakling", true), 1, "young ones half");
  r = call("register_animal", { id: "kr_test:yakling2", reproduction: "gestation", breedItems: ["minecraft:wheat"], eggsPerDay: 2 });
  equal(r.ok, false, "eggsPerDay is for egg animals only");
  r = call("register_animal", { id: "kr_test:yakling3", reproduction: "gestation", breedItems: ["minecraft:wheat"], animations: { dance: "x" } });
  equal(r.ok, false, "only the four actions");
  r = call("register_animal", { id: "kr_test:yakling4", reproduction: "gestation", breedItems: ["minecraft:wheat"], graze: 9 });
  equal(r.ok, false, "graze 1 to 6");
  system.sendScriptEvent(`${API}:api_ping`, "{}");
  const caps = sent("api_ready").at(-1)?.capabilities ?? [];
  for (const cap of ["animal_pasture", "events_pasture", "query_pasture"]) assert(caps.includes(cap), `capability ${cap}`);

  clearWorld();
  grassPatch(10);
  place("pasture_post", at(0));
  const cow = ranch("cow", 1, "female");
  system.__scriptEvents.length = 0;
  runBlockClock();
  assert(sent("animal_event").some((e) => e.type === "grazed" && e.entity === cow.id && e.grass === 3), "grazed broadcast");
  call("query_animal", { entity: cow.id, ref: "q1" });
  equal(sent("animal_info").at(-1).grazing, true, "query says it grazed today");
});

test("M5: a registered animal without a carcass dies quietly, and its own gestation days count", () => {
  const result = call("register_animal", { id: "kr_test:llama", reproduction: "gestation", days: 5, breedItems: ["minecraft:wheat"] });
  equal(result.ok, true, `registered (${result.error})`);
  clearWorld();
  const player = __newPlayer(at(0));
  const female = outsider("kr_test:llama", 1, "female");
  const male = outsider("kr_test:llama", 2, "male");
  careFor(female);
  careFor(male);
  hold(player, "minecraft:wheat", 2);
  system.__scriptEvents.length = 0;
  __interact(player, female);
  __interact(player, male);
  const due = female.getDynamicProperty(`${API}:pregnant_due`);
  assert(due > 0, "pregnant");
  equal(Math.round((due - world.getAbsoluteTime()) / DAY), 5, "five days, not the default three");
  assert(sent("animal_event").some((e) => e.type === "mated" && e.mother === female.id && e.father === male.id), "mated broadcast");
  male.kill();
  equal(overworld.items.length, 0, "no carcass, no drop");
  // The rack still recognises carcasses listed after the carcass-less animal.
  const quail = outsider("kr_test:quail", 3, "female");
  quail.kill();
  const rack = rackAt();
  player.inventory.setItem(player.selectedSlotIndex, overworld.items.pop().item);
  use(RACK, rack, player);
  equal(rack.permutation.getState(`${API}:carcass`), "none", "a carcass without cuts is not hung");
  hold(player, "kr_example:alpaca_carcass");
  use(RACK, rack, player);
  equal(rack.permutation.getState(`${API}:carcass`), "sheep", "an alpaca carcass still hangs");
});

test("M5: a registered egg hatches after its own incubation days", () => {
  const result = call("register_animal", {
    id: "kr_test:emu", reproduction: "egg", days: 4, fertilizedEgg: "kr_test:fertilized_emu_egg",
  });
  equal(result.ok, true, `registered (${result.error})`);
  clearWorld();
  const player = __newPlayer(at(0));
  const incubator = __place(overworld, { x: 20, y: 64, z: 0 }, `${API}:incubator`, { [`${API}:eggs`]: 0, [`${API}:busy`]: false });
  __place(overworld, { x: 20, y: 63, z: 0 }, "minecraft:campfire");
  hold(player, "kr_test:fertilized_emu_egg");
  use(INCUBATOR, incubator, player);
  __skipTime(DAY * 3);
  runBlockClock();
  equal(overworld.getEntities({ type: "kr_test:emu" }).length, 0, "not yet after three days");
  __skipTime(DAY + 10);
  runBlockClock();
  equal(overworld.getEntities({ type: "kr_test:emu" }).length, 1, "hatched after four");
});

const blockStore = await import("../../packs/BP/scripts/core/blockStore.js");
test("M5: a running batch of a registered recipe keeps its duration when the recipe is unknown", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const jar = stationAt("fermenting_jar");
  player.inventory.setItem(0, new ItemStack("kr_example:alpaca_milk", 1));
  use(STATION, jar, player);
  // After a world reload the block data survives but the registration does not.
  blockStore.setBlockData(jar, { ...blockStore.getBlockData(jar), recipe: "kr_gone:recipe" });
  use(STATION, jar, player);
  equal(player.inventory.count("kr_example:alpaca_yogurt"), 0, "not handed out early");
  __skipTime(DAY);
  use(STATION, jar, player);
  equal(player.inventory.count("kr_example:alpaca_yogurt"), 1, "collected when the time is up");
});

test("M5: query_animal answers with sex, hearts, needs and pregnancy", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 1, "female");
  const bull = ranch("cow", 2, "male");
  careFor(cow);
  careFor(bull);
  care.setAffection(cow, 60);
  hold(player, "minecraft:wheat", 2);
  __interact(player, cow);
  __interact(player, bull);
  system.sendScriptEvent(`${API}:query_animal`, JSON.stringify({ entity: cow.id, ref: "q1" }));
  const info = sent("animal_info").at(-1);
  equal(info.found, true, "found");
  equal(info.ref, "q1", "ref echoed");
  equal(info.animal, `${API}:cow`, "type");
  equal(info.sex, "female", "sex");
  equal(info.baby, false, "adult");
  equal(info.hearts, 3, "hearts");
  equal(info.needs.all, true, "needs met");
  equal(info.pregnant, true, "pregnant");
  equal(info.dueInDays, 3, "due in three days");
  system.sendScriptEvent(`${API}:query_animal`, JSON.stringify({ entity: bull.id }));
  equal(sent("animal_info").at(-1).pregnant, false, "the bull is not");
  system.sendScriptEvent(`${API}:query_animal`, JSON.stringify({ entity: player.id }));
  equal(sent("animal_info").at(-1).found, false, "a player is not a Ranching animal");
  system.sendScriptEvent(`${API}:query_animal`, "not json");
  assert(sent("animal_info").at(-1).error, "bad input gets a reason");
});

test("M5: petting, brushing and treats are broadcast as cared events", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 1, "female");
  system.__scriptEvents.length = 0;
  hold(player, `${NS}:brush`);
  __interact(player, cow);
  hold(player, `${NS}:brush`);
  __interact(player, cow);
  hold(player, `${NS}:alfalfa_cake`);
  __interact(player, cow);
  const cared = sent("animal_event").filter((e) => e.type === "cared" && e.entity === cow.id);
  equal(cared.map((e) => e.kind).join(","), "brush,treat", "one brush (the second does nothing) and one treat");
  equal(cared[0].player, player.id, "who did it");
});

test("no text: a refusal is a low note for that player, at most one per half second, and the animal grumbles", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 1, "female");
  hold(player, `${NS}:brush`);
  __interact(player, cow);
  assert(overworld.particles.some((p) => p.id === "minecraft:heart_particle"), "brushed: hearts");
  equal(player.sounds.filter((id) => id === "note.bass").length, 0, "no refusal yet");
  for (let i = 0; i < 3; i++) {
    hold(player, `${NS}:grain_cake`);
    __interact(player, cow);
  }
  noText(player, "another animal's treat");
  equal(player.sounds.filter((id) => id === "note.bass").length, 1, "three refusals in a row: one note");
  assert(overworld.particles.some((p) => p.id === "minecraft:villager_angry"), "the cow grumbles: an angry puff");
  assert(overworld.sounds.some((s) => s.id === "mob.cow.say"), "and moos");
  __advance(20);
  hold(player, `${NS}:grain_cake`);
  __interact(player, cow);
  equal(player.sounds.filter((id) => id === "note.bass").length, 2, "heard again after half a second");
});

test("1.2.1: an animal groomed today is not cross about another pat, and a second brushing costs no brush", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 1, "female");
  care.mark(cow, "groom"); // a scratching post did it
  const angry = () => overworld.particles.some((p) => p.id === "minecraft:villager_angry");
  player.isSneaking = true;
  for (let i = 0; i < 20; i++) __interact(player, cow); // one click a tick
  player.isSneaking = false;
  const calls = overworld.sounds.filter((s) => s.id === "mob.cow.say").length;
  assert(calls >= 1 && calls <= 3, `it answers, but not on every click of a held button: ${calls}`);
  equal(player.sounds.length, 0, "no refusal");
  assert(!angry(), "no angry puff");
  __advance(20);
  overworld.sounds = [];
  hold(player, `${NS}:brush`);
  __interact(player, cow);
  equal(player.sounds.join(), "note.bass", "the brush: not today");
  equal(player.inventory.getItem(player.selectedSlotIndex).durability.damage, 0, "and it does not wear");
  assert(!angry() && !overworld.sounds.some((s) => s.id === "mob.cow.say"), "nor does the cow mind");
});

test("1.2.1: each animal speaks at its own pitch, and a sparkle shows over its back", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const expected = { turkey: 0.5, quail: 1.5, cow: 1 };
  for (const [type, pitch] of Object.entries(expected)) {
    const animal = ranch(type, 1, "female");
    overworld.sounds = [];
    player.isSneaking = true;
    __interact(player, animal);
    player.isSneaking = false;
    assert(Math.abs(overworld.sounds.at(-1).pitch - 1.2 * pitch) < 1e-9, `${type} petted: ${overworld.sounds.at(-1).pitch}`);
    overworld.particles = [];
    hold(player, `${NS}:ear_tag`);
    __interact(player, animal);
    player.inventory.setItem(player.selectedSlotIndex, undefined);
    const up = overworld.particles.find((p) => p.id === "minecraft:villager_happy").location.y - animal.location.y;
    assert(type === "quail" ? up < 0.8 : up > 1.25, `${type}: the sparkle at ${up}`);
    animal.remove();
  }
});

test("no text: filling a trough sounds higher the fuller it gets; a full trough or another feed says no", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const trough = place("trough", at(3), { fill: 0, kind: 0 });
  const pitches = [];
  for (let i = 0; i < 3; i++) {
    hold(player, `${NS}:mixed_feed`, 1);
    troughComponent.onPlayerInteract({ block: trough, player });
    pitches.push(overworld.sounds.at(-1).pitch);
  }
  assert(pitches[0] < pitches[1] && pitches[1] < pitches[2], `rising pitch: ${pitches}`);
  hold(player, "minecraft:wheat", 1);
  troughComponent.onPlayerInteract({ block: trough, player });
  equal(player.inventory.count("minecraft:wheat"), 1, "other feed kept");
  refused(player, "the trough holds another feed");
});

test("1.2.1: a water trough splashes on its water, and a full one refuses a water bucket", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const trough = place("water_trough", at(3), { water: 0 });
  hold(player, "minecraft:water_bucket", 1);
  waterTroughComponent.onPlayerInteract({ block: trough, player });
  equal(state(trough, "water"), 3, "filled");
  equal(player.inventory.count("minecraft:bucket"), 1, "bucket back");
  __advance(5);
  const drops = overworld.particles.filter((p) => p.id === "minecraft:rain_splash_particle");
  equal(drops.length, 6, "six drops");
  assert(drops.every((p) => p.location.y > 64.3 && p.location.y < 64.5), "at the water, not above it");
  hold(player, "minecraft:water_bucket", 1);
  waterTroughComponent.onPlayerInteract({ block: trough, player });
  equal(player.inventory.count("minecraft:water_bucket"), 1, "the water is not wasted");
  refused(player, "already full");
});

const { bagToTrough, feedBagComponent, gatherIntoBag, readBag } = await import("../../packs/BP/scripts/events/feed_bag.js");
const bagInHand = (player) => player.inventory.getItem(player.selectedSlotIndex);

test("audit: an empty feed bag takes the feed you carry most of, not the first it meets", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  hold(player, `${NS}:feed_bag`);
  player.inventory.setItem(3, new ItemStack("minecraft:apple", 5));
  player.inventory.setItem(9, new ItemStack("minecraft:wheat", 40));
  player.inventory.setItem(12, new ItemStack("minecraft:wheat", 8));
  player.isSneaking = true;
  feedBagComponent.onUse({ source: player, itemStack: bagInHand(player) });
  equal(player.inventory.count("minecraft:apple"), 5, "the apples stay");
  equal(readBag(bagInHand(player)).kind, 1, "grass feed");
  equal(readBag(bagInHand(player)).units, 48, "all the wheat");
  // Once it holds a kind it goes on with that kind.
  player.inventory.setItem(3, new ItemStack("minecraft:apple", 64));
  player.inventory.setItem(9, new ItemStack("minecraft:wheat", 4));
  gatherIntoBag(player, bagInHand(player));
  equal(readBag(bagInHand(player)).units, 52, "more wheat");
  equal(player.inventory.count("minecraft:apple"), 64, "still no apples");
});

test("M5: malformed registrations get a readable reason, never a script error", () => {
  const bad = [
    ["register_animal", { id: "kr_test:x", reproduction: "gestation", breedItems: ["minecraft:wheat"], dailyProduct: null }, "dailyProduct"],
    ["register_animal", { id: "kr_test:x", reproduction: "gestation", breedItems: ["minecraft:wheat"], care: { brushDrops: ["minecraft:string"] } }, "brushDrops"],
    ["register_butcher", { carcass: "kr_test:x_carcass", cuts: [null] }, "cuts[0]"],
    ["register_recipe", { id: "kr_test:r", station: "butter_churn", inputs: [null], outputs: [{ item: "kr_test:o" }] }, "inputs[0]"],
    ["register_recipe", { id: "kr_test:r", station: "butter_churn", inputs: [{ item: "kr_test:i" }], outputs: ["kr_test:o"] }, "outputs[0]"],
  ];
  for (const [event, payload, field] of bad) {
    const r = call(event, payload);
    equal(r.ok, false, `${field} refused`);
    assert(r.error.includes(field) && !r.error.includes("TypeError"), `${field}: ${r.error}`);
  }
  system.sendScriptEvent(`${API}:query_animal`, "[]");
  assert(sent("animal_info").at(-1).error, "query needs an object");
});

test("items beyond one stack are split, not lost", () => {
  clearWorld();
  __setMaxStack("kr_test:big_egg", 1);
  const nest = nestAt();
  blockStore.setBlockData(nest, { eggs: { "kr_test:big_egg": 5 }, hatching: [] });
  breakBlock(NEST, nest);
  equal(dropsOf("kr_test:big_egg").reduce((sum, drop) => sum + drop.item.amount, 0), 5, "all five eggs dropped");
  // A compost bin gives back the manure put into it.
  const bin = __place(overworld, { x: 30, y: 64, z: 0 }, `${NS}:compost_bin`, { [`${NS}:stage`]: 0, [`${NS}:manure`]: 3 });
  breakBlock(compostBinComponent, bin);
  equal(dropsOf(`${NS}:manure_item`).reduce((sum, drop) => sum + drop.item.amount, 0), 3, "manure returned");
});

const dropped = (typeId) => dropsOf(typeId).reduce((n, drop) => n + drop.item.amount, 0);

test("audit: a compost bin broken once ready gives its fertilizer, by hand or by a blast, once", () => {
  for (const [stage, item] of [[1, "manure_item"], [2, "fertilizer"]]) {
    clearWorld();
    const states = { stage, manure: 4 };
    breakBlock(compostBinComponent, place("compost_bin", at(0), states));
    equal(dropped(`${NS}:${item}`), 4, `stage ${stage}: four ${item}, once`);
    equal(overworld.items.length, 1, "and nothing else");
    // An explosion fires onBreak alone.
    const block = place("compost_bin", at(4), states);
    const brokenBlockPermutation = block.permutation;
    block.setType("minecraft:air");
    compostBinComponent.onBreak({ block, dimension: overworld, brokenBlockPermutation });
    equal(dropped(`${NS}:${item}`), 8, `stage ${stage}: blown up, four more`);
  }
});

const { FEEDS: ALL_FEEDS } = await import("../../packs/BP/scripts/data/feeds.js");
const { MACHINES: FEED_MACHINES } = await import("../../packs/BP/scripts/data/machines.js");
/** Ranching's own feed rows; tests above register other add-ons' feeds too. */
const OWN_FEEDS = Object.entries(ALL_FEEDS).filter(([id]) => id.startsWith("minecraft:") || id.startsWith(`${NS}:`));

/** Fills a trough by hand with `n` of an item and breaks it. Returns the drops as [item, amount]. */
function throughTrough(player, item, n) {
  clearWorld();
  const trough = place("trough", at(0), { fill: 0, kind: 0 });
  hold(player, item, n);
  player.isSneaking = true;
  troughComponent.onPlayerInteract({ block: trough, player });
  equal(state(trough, "fill"), n * ALL_FEEDS[item].units, `${n} ${item} went in`);
  breakBlock(troughComponent, trough);
  return overworld.items.map((drop) => [drop.item.typeId, drop.item.amount]);
}

test("audit: a broken trough gives its feed back, every unit and no more, whatever filled it", () => {
  const player = __newPlayer(at(0));
  for (const [item, feed] of OWN_FEEDS) {
    for (let n = 1; n * feed.units <= 15; n++) {
      const back = throughTrough(player, item, n);
      equal(back.reduce((sum, [id, count]) => sum + count * ALL_FEEDS[id].units, 0), n * feed.units, `${n} ${item}: units back`);
      assert(back.every(([id]) => ALL_FEEDS[id].kind === feed.kind), `${n} ${item}: the same kind of feed`);
    }
  }
  clearWorld();
  breakBlock(troughComponent, place("trough", at(0), { fill: 0, kind: 0 }));
  equal(overworld.items.length, 0, "an empty trough gives nothing");
});

test("audit: no round of trough, hay rack, chaff cutter, crafting table and pellet mill gains feed", () => {
  const player = __newPlayer(at(0));
  const hayRack = COMPONENTS[`${NS}:hay_rack`];
  const recipeOf = (file) => JSON.parse(readFileSync(new URL(`../../packs/BP/recipes/${file}.json`, import.meta.url), "utf8"))["minecraft:recipe_shapeless"];
  // What each feed is worth in the plain feed of its kind: the most a grid or a machine makes of one.
  const worth = {};
  for (const [item, feed] of OWN_FEEDS) worth[item] = feed.units;
  worth[`${NS}:forage`] = 1;
  const cuts = [
    ...["forage_hand", "forage_wheat", "forage_alfalfa", "forage_hay"].map((file) => {
      const { ingredients, result } = recipeOf(file);
      equal(ingredients.length, 1, `${file}: one ingredient`);
      return [ingredients[0].item, ingredients[0].count ?? 1, result.count];
    }),
    ...FEED_MACHINES.powered_chaff_cutter.recipes.filter((r) => r.inputs[0].item)
      .map((r) => [r.inputs[0].item.includes(":") ? r.inputs[0].item : `${NS}:${r.inputs[0].item}`, r.inputs[0].count, r.outputs[0].count]),
  ];
  for (const [item, count, made] of cuts) worth[item] = Math.max(worth[item], made / count);
  equal(worth["minecraft:hay_block"], 18, "a bale is worth its eighteen forage");
  equal(worth["minecraft:hay_block"], 9 * worth["minecraft:wheat"], "as much as the nine wheat it is made of");
  // A pellet is worth the feed pressed into it, not the two units it fills.
  const pressed = FEED_MACHINES.pellet_mill.recipes.map((r) => [`${NS}:${r.inputs[0].item}`, r.inputs[0].count, `${NS}:${r.outputs[0].item}`, r.outputs[0].count]);
  equal(pressed.length, 3, "three pressed feeds");
  for (const [, count, pellet, made] of pressed) worth[pellet] = count / made;

  const total = (items) => items.reduce((sum, [id, n]) => sum + worth[id] * n, 0);
  for (const [item, feed] of OWN_FEEDS) {
    for (let n = 1; n * feed.units <= 15; n++) {
      const back = total(throughTrough(player, item, n));
      assert(back <= worth[item] * n, `trough: ${n} ${item} worth ${worth[item] * n} gives back ${back}`);
    }
    if (feed.kind !== 1) continue;
    clearWorld();
    const rack = place("hay_rack", at(0), { hay: 0 });
    hold(player, item, 4);
    use(hayRack, rack, player);
    breakBlock(hayRack, rack);
    const back = total(overworld.items.map((drop) => [drop.item.typeId, drop.item.amount]));
    assert(back > 0 && back <= worth[item] * 4, `hay rack: ${item} gives back ${back}`);
  }
  player.isSneaking = false;
  // A feed bag puts pressed feed in by whole pellets: half of one would come back as a whole feed.
  for (const [, , pellet] of pressed) {
    clearWorld();
    const trough = place("trough", at(0), { fill: 0, kind: 0 });
    player.isSneaking = true;
    hold(player, pellet, 7);
    use(troughComponent, trough, player);
    player.isSneaking = false;
    equal(state(trough, "fill"), 14, `${pellet}: seven of them`);
    const bag = new ItemStack(`${NS}:feed_bag`, 1);
    bag.setDynamicProperty("kr:bag_kind", state(trough, "kind"));
    bag.setDynamicProperty("kr:bag_units", 2);
    bagToTrough(player, bag, trough);
    equal(state(trough, "fill"), 14, `${pellet}: no half pellet`);
  }
  // Three feeds pressed into two pellets, poured in and broken out, are those two pellets again.
  for (const [, , pellet, made] of pressed) equal(JSON.stringify(throughTrough(player, pellet, made)), JSON.stringify([[pellet, made]]), pellet);
});

test("audit: recipes ask for no particular wood or wool, and the hand cutter takes the powered one's grasses", () => {
  const recipe = (file) => JSON.parse(readFileSync(new URL(`../../packs/BP/recipes/${file}.json`, import.meta.url), "utf8"));
  for (const id of ["hitching_post", "milking_rack", "milking_stall", "windmill", "shearing_station", "treadmill", "pasture_post"]) {
    const data = recipe(`r_${id}`)["minecraft:recipe_shaped"];
    equal(data.result.item, `${NS}:${id}`, `${id}: made`);
    assert(Object.values(data.key).some((k) => k.tag === "minecraft:planks"), `${id}: planks of any wood`);
    assert(!JSON.stringify(data).includes("fence"), `${id}: no fence of one wood`);
  }
  const brush = recipe("brush_wool")["minecraft:recipe_shaped"];
  equal(brush.key.W.tag, "minecraft:wool", "a brush from wool of any colour");
  assert(brush.unlock.some((u) => u.item === "minecraft:black_wool") && brush.unlock.some((u) => u.item === "minecraft:white_wool"), "and any wool shows it in the recipe book");
  const grass = FEED_MACHINES.powered_chaff_cutter.recipes.find((r) => r.id === "chaff/grass");
  for (const id of grass.inputs[0].anyOf) {
    const file = id === "minecraft:short_grass" ? "forage_grass" : `forage_${id.split(":")[1]}`;
    const cut = recipe(file)["minecraft:recipe_shapeless"];
    equal(cut.tags.join(), `${NS}_chaff_cutter`, `${id}: in the chaff cutter only`);
    equal(JSON.stringify([cut.ingredients, cut.result.count]), JSON.stringify([[{ item: id, count: grass.inputs[0].count }], grass.outputs[0].count]), `${id}: the same rate`);
  }
  const bucket = recipe("r_fresh_milk_bucket_pasteurized_milk")["minecraft:recipe_shapeless"];
  equal(bucket.result.item, `${NS}:fresh_milk_bucket`, "Fresh Milk fills a Bucket of Fresh Milk");
});

// --- M1: vanilla parity ---------------------------------------------------

test("shearing drops wool of the sheep's colour and marks it sheared", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const sheep = ranch("sheep", 1, "female");
  sheep.triggerEvent("kaleidoscope_ranching:set_color_4");
  hold(player, "minecraft:shears");
  assert(__interact(player, sheep), "handled");
  assert(sheep.hasComponent("minecraft:is_sheared"), "sheared");
  const wool = overworld.items.filter((drop) => drop.item.typeId === "minecraft:yellow_wool");
  assert(wool.length === 1 && wool[0].item.amount >= 1, "yellow wool dropped");
  assert(!__interact(player, sheep), "cannot shear twice");
});

test("audit: two clicks on one animal in a tick pay once; other animals and later clicks are not held up", () => {
  const click = (player, entity) => world.beforeEvents.playerInteractWithEntity.fire({ player, target: entity, itemStack: player.inventory.getItem(player.selectedSlotIndex), cancel: false });
  const sheared = (sheep) => sheep.hasComponent("minecraft:is_sheared");
  clearWorld();
  const players = [__newPlayer(at(0)), __newPlayer(at(0, 1))];
  const flock = [1, 2, 3, 4, 5].map((x) => ranch("sheep", x, "female"));
  for (const player of players) hold(player, "minecraft:shears");
  for (const player of players) click(player, flock[0]);
  __advance(1);
  equal(overworld.items.length, 1, "one fleece from one sheep, whoever was first");

  overworld.items = [];
  players.forEach((player, i) => click(player, flock[1 + i]));
  __advance(1);
  equal(overworld.items.length, 2, "two players at two sheep in one tick both shear");

  // One player running along the pen with the button held: a click a tick, each on the next sheep.
  assert(__interact(players[0], flock[3]) && __interact(players[0], flock[4]), "handled");
  assert(flock.every(sheared), "every sheep is shorn");
  const wear = (player) => player.inventory.getItem(0).getComponent("minecraft:durability").damage;
  equal(wear(players[0]) + wear(players[1]), 5, "five fleeces, five uses of the shears");

  // The last wheat, given to two cows in one tick, feeds the first.
  clearWorld();
  const player = __newPlayer(at(0));
  const cows = [ranch("cow", 1, "female"), ranch("cow", 2, "female")];
  cows.forEach((cow) => careFor(cow));
  hold(player, "minecraft:wheat", 1);
  cows.forEach((cow) => click(player, cow));
  __advance(1);
  const inLove = (cow) => cow.getDynamicProperty("kaleidoscope_ranching:love_until") !== undefined;
  assert(inLove(cows[0]) && !inLove(cows[1]), "one wheat, one cow in love");
  equal(player.inventory.count("minecraft:wheat"), 0, "the wheat is gone");
  // With two in hand, both are fed.
  cows[0] = ranch("cow", 3, "male");
  careFor(cows[0]);
  hold(player, "minecraft:wheat", 2);
  cows.forEach((cow) => click(player, cow));
  __advance(1);
  assert(inLove(cows[1]) || cows[1].getDynamicProperty("kaleidoscope_ranching:pregnant_due") > 0, "the second is fed too");
  equal(player.inventory.count("minecraft:wheat"), 0, "two used");
});

test("dye recolours a sheep and is used up", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const sheep = ranch("sheep", 1);
  hold(player, "minecraft:lime_dye", 1);
  __interact(player, sheep);
  equal(sheep.getComponent("minecraft:color").value, 5, "lime");
  equal(player.inventory.count("minecraft:lime_dye"), 0, "dye used");
  assert(overworld.sounds.some((s) => s.id === "sign.dye.use"), "with a sound");
  equal(sheep.getProperty("kaleidoscope_ranching:wool_color"), 5, "the client sees lime through wool_color");
});

test("shears take the saddle off a pig, unless someone rides it", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const pig = ranch("pig", 1);
  pig.triggerEvent("kaleidoscope_ranching:on_saddled");
  hold(player, "minecraft:shears");
  pig.riders = [player];
  assert(!__interact(player, pig), "not while ridden");
  pig.riders = [];
  assert(__interact(player, pig), "handled");
  assert(!pig.hasComponent("minecraft:is_saddled") && !pig.hasComponent("minecraft:rideable"), "saddle off");
  assert(pig.hasComponent("minecraft:interact"), "and it can be saddled again");
  equal(player.inventory.count("minecraft:saddle"), 1, "the saddle comes back");
  equal(player.inventory.getItem(0).getComponent("minecraft:durability").damage, 1, "the shears wear");
  assert(!__interact(player, pig), "nothing more to take");
  equal(player.inventory.count("minecraft:saddle"), 1, "one saddle");
  assert(pig.getComponent("minecraft:behavior.tempt").items.includes("minecraft:carrot_on_a_stick"), "pigs follow a carrot on a stick");
  noText(player, "unsaddling");
});

test("goats land as softly as the vanilla goat", () => {
  const { triggers } = ranch("goat", 1).getComponent("minecraft:damage_sensor");
  equal(JSON.stringify(triggers), JSON.stringify({ cause: "fall", deals_damage: "yes", damage_modifier: -10 }), "10 points off every fall");
});

test("a sheep saved before wool_color existed gets its colour on load", () => {
  clearWorld();
  const sheep = ranch("sheep", 1);
  sheep.triggerEvent("kaleidoscope_ranching:set_color_14");
  sheep.setProperty("kaleidoscope_ranching:wool_color", 0); // as an old save loads it
  world.afterEvents.entityLoad.fire({ entity: sheep });
  equal(sheep.getProperty("kaleidoscope_ranching:wool_color"), 14, "red again");
});

// --- Hay rack ------------------------------------------------------------------

const HAY_RACK = COMPONENTS["kaleidoscope_ranching:hay_rack"];
const { getBlockData: blockData } = await import("../../packs/BP/scripts/core/blockStore.js");
const hayUnits = (rack) => blockData(rack, {}).units ?? 0;

test("a hay rack takes only grass feed and holds four hay bales", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = place("hay_rack", at(0), { hay: 0 });
  hold(player, "minecraft:wheat_seeds", 1);
  use(HAY_RACK, rack, player);
  refused(player, "seeds refused");
  hold(player, "minecraft:hay_block", 1);
  use(HAY_RACK, rack, player);
  equal(hayUnits(rack), 9, "one bale is nine units");
  equal(state(rack, "hay"), 1, "low hay shown");
  hold(player, "minecraft:hay_block", 5);
  player.isSneaking = true;
  use(HAY_RACK, rack, player);
  player.isSneaking = false;
  equal(hayUnits(rack), 36, "filled to four bales");
  equal(player.inventory.count("minecraft:hay_block"), 2, "the rest stays in hand");
  equal(state(rack, "hay"), 3, "full hay shown");
  use(HAY_RACK, rack, player);
  refused(player, "told it is full");
});

test("the hay rack feeds grass eaters once a day at tier 1, not chickens", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = place("hay_rack", at(0), { hay: 0 });
  hold(player, "minecraft:wheat", 3);
  player.isSneaking = true;
  use(HAY_RACK, rack, player);
  player.isSneaking = false;
  const cow = ranch("cow", 1, "female");
  const hen = ranch("chicken", 2, "female");
  runBlockClock();
  equal(care.feedTierToday(cow), 1, "cow fed at tier 1");
  assert(!care.isMarkedToday(hen, "fed"), "hen not fed hay");
  equal(hayUnits(rack), 2, "one unit eaten");
  runBlockClock();
  equal(hayUnits(rack), 2, "nothing more the same day");
  __skipTime(DAY);
  runBlockClock();
  equal(hayUnits(rack), 1, "eats again the next day");
});

test("a trough in reach feeds first; the hay rack keeps its hay", () => {
  clearWorld();
  const rack = place("hay_rack", at(0), { hay: 0 });
  const player = __newPlayer(at(0));
  hold(player, "minecraft:hay_block", 1);
  use(HAY_RACK, rack, player);
  place("trough", at(3), { fill: 5, kind: 5 });
  const cow = ranch("cow", 1, "female");
  runBlockClock();
  equal(care.feedTierToday(cow), 3, "concentrate from the trough");
  equal(hayUnits(rack), 9, "hay untouched");
});

test("breaking a hay rack gives the feed back once, as forage", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = place("hay_rack", at(0), { hay: 0 });
  hold(player, "minecraft:hay_block", 1);
  use(HAY_RACK, rack, player);
  hold(player, "minecraft:wheat", 4);
  player.isSneaking = true;
  use(HAY_RACK, rack, player);
  player.isSneaking = false;
  breakBlock(HAY_RACK, rack);
  equal(dropped(`${NS}:forage`), 13, "a forage for each unit: nine for the bale, four for the wheat");
  equal(overworld.items.length, 1, "and nothing else");
});

test("audit: chopped hay stored in a hay rack and broken out again is never more hay", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = place("hay_rack", at(0), { hay: 0 });
  hold(player, `${NS}:forage`, 36); // two bales through the chaff cutter
  player.isSneaking = true;
  use(HAY_RACK, rack, player);
  breakBlock(HAY_RACK, rack);
  equal(dropped(`${NS}:forage`), 36, "the forage back");
  equal(dropped("minecraft:hay_block") + dropped("minecraft:wheat"), 0, "no hay and no wheat made of it");
});

test("audit: a feed bag of grass feed pours into the hay rack; other feed or a full rack says no", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = place("hay_rack", at(0), { hay: 0 });
  const fillBag = (item, n) => {
    hold(player, `${NS}:feed_bag`);
    player.inventory.setItem(5, new ItemStack(item, n));
    gatherIntoBag(player, bagInHand(player));
  };
  hold(player, `${NS}:feed_bag`);
  use(HAY_RACK, rack, player);
  refused(player, "an empty bag");
  fillBag("minecraft:wheat_seeds", 10);
  use(HAY_RACK, rack, player);
  refused(player, "a bag of seeds");
  equal(readBag(bagInHand(player)).units, 10, "the seeds stay in the bag");
  fillBag("minecraft:wheat", 50);
  use(HAY_RACK, rack, player);
  equal(hayUnits(rack), 36, "filled to the top");
  equal(state(rack, "hay"), 3, "full hay shown");
  equal(readBag(bagInHand(player)).units, 14, "the rest stays in the bag");
  equal(overworld.sounds.at(-1).id, "block.composter.fill", "heard");
  use(HAY_RACK, rack, player);
  refused(player, "a full rack");
});

// --- M4: new animals -------------------------------------------------------------

test("ducks, geese, buffalo and yaks spawn with both sexes and Ranching families", () => {
  for (const type of ["duck", "goose", "buffalo", "yak"]) {
    clearWorld();
    const animals = Array.from({ length: 20 }, (_, i) => ranch(type, i));
    const sexes = new Set(animals.map((entity) => entity.getProperty(SEX)));
    assert(sexes.has("female") && sexes.has("male"), `${type}: both sexes`);
    const female = animals.find((entity) => entity.getProperty(SEX) === "female");
    assert(female.matches({ families: ["ranching_livestock", "ranching_female", type] }), `${type}: families`);
  }
});

test("only an adult gander picks fights with monsters", () => {
  clearWorld();
  const gander = ranch("goose", 1, "male");
  const goose = ranch("goose", 2, "female");
  assert(gander.hasComponent("minecraft:behavior.nearest_attackable_target"), "gander guards");
  assert(!goose.hasComponent("minecraft:behavior.nearest_attackable_target"), "goose does not");
});

test("ducks lay duck eggs in a nest box and a fertilized duck egg hatches a duckling", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const nest = nestAt();
  ranch("duck", 2, "female");
  use(NEST, nest, player);
  equal(player.inventory.count("kaleidoscope_ranching:duck_egg"), 1, "a duck egg");
  const incubator = __place(overworld, { x: 5, y: 64, z: 0 }, "kaleidoscope_ranching:incubator", {
    "kaleidoscope_ranching:eggs": 0, "kaleidoscope_ranching:busy": false,
  });
  INCUBATOR.onPlace({ block: incubator, dimension: overworld });
  __place(overworld, { x: 5, y: 63, z: 0 }, "minecraft:campfire");
  hold(player, "kaleidoscope_ranching:fertilized_duck_egg", 1);
  use(INCUBATOR, incubator, player);
  __advance(24000 * 2 + 1200);
  equal(overworld.getEntities({ type: "kaleidoscope_ranching:duck" }).filter(isBaby).length, 1, "duckling hatched");
});

test("a buffalo pair breeds, the cow gives buffalo milk, and its carcass cuts into buffalo meat", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("buffalo", 1, "female");
  const bull = ranch("buffalo", 2, "male");
  careFor(cow);
  careFor(bull);
  hold(player, "minecraft:wheat", 2);
  __interact(player, cow);
  hold(player, "minecraft:wheat", 1);
  __interact(player, bull);
  __skipTime(DAY * 3);
  __advance(700);
  equal(overworld.getEntities({ type: "kaleidoscope_ranching:buffalo" }).filter(isBaby).length, 1, "a calf");

  hold(player, "kaleidoscope_ranching:milking_pail");
  player.inventory.setItem(1, new ItemStack("minecraft:glass_bottle", 1));
  __interact(player, cow);
  equal(player.inventory.count("kaleidoscope_ranching:buffalo_milk"), 1, "buffalo milk");

  overworld.items = [];
  bull.kill();
  const rack = rackAt();
  player.inventory.setItem(0, dropsOf("kaleidoscope_ranching:buffalo_carcass")[0].item);
  use(RACK, rack, player);
  cutAll(player, rack);
  assert(player.inventory.count("kaleidoscope_ranching:buffalo_meat") >= 1, "buffalo meat");
});

test("yak manure left a day dries; the fork collects it as dried yak dung", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const { placeManureNear } = manureModule;
  __place(overworld, { x: 0, y: 63, z: 0 }, "minecraft:grass_block");
  __place(overworld, { x: 4, y: 63, z: 0 }, "minecraft:grass_block");
  const yak = ranch("yak", 0, "female");
  const cow = ranch("cow", 4, "female");
  placeManureNear(yak);
  placeManureNear(cow);
  hold(player, "kaleidoscope_ranching:manure_fork");
  COMPONENTS["kaleidoscope_ranching:manure_fork"].onUseOn({ source: player, block: overworld.getBlock(at(4)) });
  equal(dropsOf("kaleidoscope_ranching:manure_item").length, 1, "cow manure is manure");
  __skipTime(DAY);
  COMPONENTS["kaleidoscope_ranching:manure_fork"].onUseOn({ source: player, block: overworld.getBlock(at(0)) });
  equal(dropsOf("kaleidoscope_ranching:dried_yak_dung").length, 1, "yak manure dried");
});

test("audit: a cow's pile where a yak pile was broken by hand is plain manure", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  __place(overworld, { x: 0, y: 63, z: 0 }, "minecraft:grass_block");
  manureModule.placeManureNear(ranch("yak", 0, "female"));
  overworld.setBlockType(at(0), "minecraft:air"); // by hand, water or a blast: no script hears it
  __skipTime(DAY * 3);
  manureModule.placeManureNear(ranch("cow", 0, "female"));
  __skipTime(DAY);
  hold(player, `${NS}:manure_fork`);
  COMPONENTS[`${NS}:manure_fork`].onUseOn({ source: player, block: overworld.getBlock(at(0)) });
  equal(dropsOf(`${NS}:manure_item`).length, 1, "manure");
  equal(dropsOf(`${NS}:dried_yak_dung`).length, 0, "not dried yak dung");
});

// --- M4: crate, hitching post, cowbell ------------------------------------------

const CRATE_ITEM = COMPONENTS["kaleidoscope_ranching:animal_crate"];
const POST = COMPONENTS["kaleidoscope_ranching:hitching_post"];
const COWBELL = COMPONENTS["kaleidoscope_ranching:cowbell"];

test("a crated animal comes back with its sex, name, wool, affection and pregnancy", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const ewe = ranch("sheep", 1, "female");
  const ram = ranch("sheep", 2, "male");
  ewe.triggerEvent("kaleidoscope_ranching:set_color_14");
  ewe.nameTag = "Mimi";
  careFor(ewe);
  careFor(ram);
  care.setAffection(ewe, 70);
  hold(player, "minecraft:wheat", 2);
  __interact(player, ewe);
  hold(player, "minecraft:wheat", 1);
  __interact(player, ram);
  assert(ewe.getDynamicProperty("kaleidoscope_ranching:pregnant_due") > 0, "pregnant before crating");

  hold(player, "kaleidoscope_ranching:animal_crate");
  __interact(player, ewe);
  __advance(1);
  assert(!ewe.isValid, "the ewe went into the crate");
  const crate = player.inventory.getItem(player.selectedSlotIndex);
  assert(crate.getDynamicProperty("kaleidoscope_ranching:crate"), "crate holds a snapshot");
  assert(crate.getLore()[0].includes("Mimi"), "lore names the animal");

  const ground = __place(overworld, { x: 6, y: 63, z: 0 }, "minecraft:grass_block");
  CRATE_ITEM.onUseOn({ source: player, block: ground, blockFace: "Up" });
  __advance(1);
  const back = overworld.getEntities({ type: "kaleidoscope_ranching:sheep" }).find((e) => e.nameTag === "Mimi");
  assert(back, "released");
  equal(back.getProperty(SEX), "female", "sex kept");
  equal(back.getComponent("minecraft:color").value, 14, "wool colour kept");
  equal(care.getAffection(back), 70, "affection kept");
  assert(back.hasComponent("minecraft:persistent"), "stays in the world");
  equal(player.inventory.getItem(player.selectedSlotIndex).getDynamicProperty("kaleidoscope_ranching:crate"), undefined, "crate is empty again");

  __skipTime(DAY * 3);
  __advance(700);
  equal(overworld.getEntities({ type: "kaleidoscope_ranching:sheep" }).filter(isBaby).length, 1, "the pregnancy carried over");
});

const CRATE_SYS = await import("../../packs/BP/scripts/systems/crate.js");
test("audit: a baby whose growth was paused grows again out of the crate, and says so", () => {
  clearWorld();
  const calf = ranch("cow", 2, "female");
  calf.triggerEvent("kaleidoscope_ranching:become_baby");
  calf.setDynamicProperty("kaleidoscope_ranching:growth_paused", true);
  const data = CRATE_SYS.snapshot(calf);
  const back = CRATE_SYS.release(overworld, at(3), data);
  equal(back.getDynamicProperty("kaleidoscope_ranching:growth_paused"), undefined, "not flagged paused");
});

test("a leashed animal cannot be crated", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 1, "female");
  cow.getComponent("minecraft:leashable").leashTo(player);
  hold(player, "kaleidoscope_ranching:animal_crate");
  __interact(player, cow);
  __advance(1);
  assert(cow.isValid, "still here");
  refused(player, "told why");
});

test("audit: a click counts only while its item is still in hand, and one crate takes one animal", () => {
  const CRATE_ID = `${NS}:animal_crate`;
  const click = (player, entity) => world.beforeEvents.playerInteractWithEntity.fire({ player, target: entity, itemStack: player.inventory.getItem(player.selectedSlotIndex), cancel: false });
  const crated = (player, slot) => player.inventory.getItem(slot)?.getDynamicProperty("kaleidoscope_ranching:crate");

  // The player scrolls to a sword before the click is handled.
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 1, "female");
  hold(player, CRATE_ID);
  player.inventory.setItem(1, new ItemStack("minecraft:iron_sword", 1));
  click(player, cow);
  player.selectedSlotIndex = 1;
  __advance(1);
  assert(cow.isValid, "the cow stays where she is");
  equal(player.inventory.count("minecraft:iron_sword"), 1, "the sword is not replaced by a crate");
  equal(player.inventory.count(CRATE_ID), 1, "one crate");
  player.selectedSlotIndex = 0;
  assert(__interact(player, cow) && !cow.isValid && crated(player, 0), "the next click crates her");

  // One empty crate, two animals in the same tick.
  clearWorld();
  const pair = [ranch("cow", 1, "female"), ranch("sheep", 2, "female")];
  overworld.entities.push(player);
  hold(player, CRATE_ID);
  pair.forEach((animal) => click(player, animal));
  __advance(1);
  assert(!pair[0].isValid && pair[1].isValid, "the first goes in, the second stays");
  equal(JSON.parse(crated(player, 0)).type, `${NS}:cow`, "the crate holds the first");

  // Scrolling to a crate that is already full does not overwrite it either.
  const full = player.inventory.getItem(0);
  player.inventory.setItem(1, new ItemStack(CRATE_ID, 1));
  player.selectedSlotIndex = 1;
  click(player, pair[1]);
  player.selectedSlotIndex = 0;
  __advance(1);
  assert(pair[1].isValid, "not crated");
  equal(crated(player, 0), full.getDynamicProperty("kaleidoscope_ranching:crate"), "the cow is still in her crate");
  noText(player, "crates");
});

test("the hitching post ties led animals and hands them back", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const post = place("hitching_post", at(0), {});
  const cow = ranch("cow", 2, "female");
  const goat = ranch("goat", 3, "male");
  for (const animal of [cow, goat]) animal.getComponent("minecraft:leashable").leashTo(player);
  POST.onPlayerInteract({ block: post, player });
  __advance(1);
  const knot = overworld.getEntities({ type: "kaleidoscope_ranching:hitch_knot" })[0];
  assert(knot, "a knot on the post");
  equal(cow.getComponent("minecraft:leashable").leashHolder, knot, "cow tied");
  equal(goat.getComponent("minecraft:leashable").leashHolder, knot, "goat tied");
  POST.onPlayerInteract({ block: post, player });
  __advance(1);
  equal(cow.getComponent("minecraft:leashable").leashHolder, player, "handed back");
  for (const animal of [cow, goat]) animal.getComponent("minecraft:leashable").leashTo(player);
  POST.onPlayerInteract({ block: post, player });
  __advance(1);
  breakBlock(POST, post);
  assert(!cow.getComponent("minecraft:leashable").isLeashed, "freed when the post breaks");
  equal(dropsOf("minecraft:lead").length, 2, "one lead back per animal, not more");
  equal(overworld.getEntities({ type: "kaleidoscope_ranching:hitch_knot" }).length, 0, "knot removed");
});

test("the herding horn on a hitching post only sets the rally point: tied animals stay tied", () => {
  const HORN = COMPONENTS["kaleidoscope_ranching:herding_horn"];
  // The post takes the click (the horn's onUseOn is not called); the horn's onUse may come with it.
  for (const byUse of [true, false]) {
    clearWorld();
    const player = __newPlayer(at(0));
    const post = place("hitching_post", at(0), {});
    const cow = ranch("cow", 2, "female");
    cow.getComponent("minecraft:leashable").leashTo(player);
    POST.onPlayerInteract({ block: post, player });
    __advance(1);
    const knot = cow.getComponent("minecraft:leashable").leashHolder;
    hold(player, "kaleidoscope_ranching:herding_horn");
    overworld.sounds = [];
    __click(player, post, { before: () => byUse && HORN.onUse({ source: player }) });
    __advance(1);
    const why = byUse ? "with onUse" : "block only";
    equal(cow.getComponent("minecraft:leashable").leashHolder, knot, `still tied (${why})`);
    assert(player.getDynamicProperty("kaleidoscope_ranching:rally"), `rally point set (${why})`);
    equal(overworld.sounds.filter((s) => s.id === "random.orb").length, 1, `one sound (${why})`);
    assert(!overworld.sounds.some((s) => s.id === "horn.call.0"), `the horn is not blown (${why})`);
    equal(player.sounds.length, 0, `no refusal (${why})`);
  }
});

test("the cowbell calls only animals with three hearts or more", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const friend = ranch("cow", 5, "female");
  const stranger = ranch("cow", 6, "female");
  care.setAffection(friend, 3 * 20);
  care.setAffection(stranger, 20);
  COWBELL.onUse({ source: player });
  __advance(1);
  assert(friend.hasComponent("minecraft:timer"), "friend follows the bell");
  assert(!stranger.hasComponent("minecraft:timer"), "stranger ignores it");
  assert(friend.getComponent("minecraft:behavior.tempt").items.includes("kaleidoscope_ranching:cowbell"), "tempted by the bell");
});

test("1.2.1: a big herd answers the cowbell one after another: the nearest eight, if they are still there", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const herd = Array.from({ length: 20 }, (_, i) => ranch("turkey", 20 - i, "female"));
  for (const bird of herd) care.setAffection(bird, 100);
  overworld.sounds = [];
  COWBELL.onUse({ source: player });
  __advance(1);
  const calls = () => overworld.sounds.filter((s) => s.id === "mob.chicken.say");
  assert(overworld.sounds.some((s) => s.id === "block.bell.hit"), "the bell at once");
  equal(calls().length, 0, "no answer in the same tick");
  herd.at(-1).remove(); // the nearest one is gone before it could answer
  __advance(40);
  equal(calls().length, 7, "eight answers, less the one that is gone");
  assert(calls().every((s) => s.pitch === 0.5 && s.location.x <= 8), "the nearest, in a turkey's voice");
});

// --- M5: Cookery dishes and guidebook ---------------------------------------------

const { DISHES } = await import("../../packs/BP/scripts/data/dishes.js");
const COOKERY_CAPS = ["wok", "stockpot_exact", "steamer", "chopping_board", "wok_meat_conversions", "guidebook_extensions", "oil_containers"];

test("when Cookery is ready every Cookery dish, the cheese board and the wok meats are registered", () => {
  system.__scriptEvents.length = 0;
  system.sendScriptEvent("kaleidoscope_cookery:api_ready", JSON.stringify({ api: 1, capabilities: COOKERY_CAPS }));
  const recipes = system.__scriptEvents.filter((e) => e.id === "kaleidoscope_cookery:register_recipe").map((e) => JSON.parse(e.message));
  const cookeryDishes = DISHES.filter((dish) => ["stockpot", "wok", "steamer"].includes(dish.station));
  for (const dish of cookeryDishes) {
    const sent = recipes.find((r) => r.recipe.result === `kaleidoscope_ranching:${dish.id}`);
    assert(sent, `${dish.id} registered`);
    assert(sent.api === 1 && sent.source === "kaleidoscope_ranching", `${dish.id} envelope`);
    if (sent.kind !== "steamer") {
      assert(sent.recipe.ingredients.length >= 1 && sent.recipe.ingredients.length <= 9, `${dish.id}: 1-9 slots`);
      for (const slot of sent.recipe.ingredients) for (const id of slot) assert(/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(id), `${dish.id}: namespaced ${id}`);
    }
  }
  assert(recipes.some((r) => r.kind === "chopping_board" && r.recipe.input === "kaleidoscope_ranching:aged_cheese_wheel"), "cheese wheel on the board");
  const meats = system.__scriptEvents.filter((e) => e.id === "kaleidoscope_cookery:register_wok_meat").map((e) => JSON.parse(e.message));
  assert(meats.some((m) => m.raw === "kaleidoscope_ranching:duck_meat"), "duck meat converts in the wok");
  // Cookery's wok-meat check: source and raw are namespaced ids sharing a namespace.
  const ID = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;
  assert(meats.every((m) => ID.test(m.source) && ID.test(m.raw) && m.source.split(":")[0] === m.raw.split(":")[0]), "wok meats pass Cookery's checks");
  const oil = system.__scriptEvents.find((e) => e.id === "kaleidoscope_cookery:register_oil_container");
  assert(oil && JSON.parse(oil.message).container.id === "kaleidoscope_ranching:lard", "lard registered as wok oil");
  equal(new ItemStack("kaleidoscope_ranching:lard").maxAmount, 1, "lard does not stack, so it can hold its oil count");
  assert(cookeryDishes.length + DISHES.filter((d) => !["stockpot", "wok", "steamer"].includes(d.station)).length >= 20, "about twenty dishes");
});

test("1.1 additions: the new animals' dishes reach Cookery's stations, the rest have their own recipes", () => {
  const recipes = system.__scriptEvents.filter((e) => e.id === "kaleidoscope_cookery:register_recipe").map((e) => JSON.parse(e.message));
  for (const id of ["tea_quail_eggs", "tomato_quail_eggs", "quail_egg_shumai", "pan_fried_quail", "turkey_leg_stew", "alpaca_risotto"]) {
    assert(recipes.some((r) => r.recipe.result === `${NS}:${id}`), `${id} registered with Cookery`);
  }
  const files = readdirSync(new URL("../../packs/BP/recipes/", import.meta.url));
  assert(files.some((f) => f.includes("roast_turkey")), "roast turkey in the furnace");
  assert(files.some((f) => f.includes("turkey_breast_sandwich")), "the sandwich on a crafting table");
  assert(files.some((f) => f.includes("raw_shumai")), "shumai wrapped on a crafting table");
  const meats = system.__scriptEvents.filter((e) => e.id === "kaleidoscope_cookery:register_wok_meat").map((e) => JSON.parse(e.message));
  for (const raw of ["quail_meat", "turkey_meat", "turkey_breast", "alpaca_meat"]) assert(meats.some((m) => m.raw === `${NS}:${raw}`), `${raw} cooks in the wok`);
});

test("every milk and the duck egg are accepted in the dishes that use them", () => {
  const recipes = system.__scriptEvents.filter((e) => e.id === "kaleidoscope_cookery:register_recipe").map((e) => JSON.parse(e.message));
  const tea = recipes.find((r) => r.recipe.result === "kaleidoscope_ranching:milk_tea");
  assert(tea.recipe.ingredients.some((slot) => slot.includes("kaleidoscope_ranching:yak_milk") && slot.includes("kaleidoscope_ranching:cow_milk")), "milk tea takes any milk");
  const eggs = recipes.find((r) => r.recipe.result === "kaleidoscope_ranching:tomato_duck_egg");
  assert(eggs.recipe.ingredients.some((slot) => slot.includes("kaleidoscope_ranching:duck_egg")), "the duck egg");
});

const { DISH_PREPS } = await import("../../packs/BP/scripts/data/dishes.js");
const { ITEMS: ITEM_ROWS } = await import("../../packs/BP/scripts/data/items.js");

test("pork ribs, chicken wings, lamb legs and rabbit legs each cook into a dish", () => {
  const KR = (id) => `kaleidoscope_ranching:${id}`;
  const known = new Set([
    ...ITEM_ROWS.map((item) => KR(item.id)),
    // Vanilla and Cookery 1.6.6 items these dishes use (checked against the installed packs).
    "minecraft:sugar", "minecraft:carrot", "minecraft:bowl",
    "kaleidoscope_cookery:red_chili", "kaleidoscope_cookery:tomato",
  ]);
  const recipes = system.__scriptEvents.filter((e) => e.id === "kaleidoscope_cookery:register_recipe").map((e) => JSON.parse(e.message));
  const json = (path) => JSON.parse(readFileSync(new URL(`../../packs/BP/${path}`, import.meta.url), "utf8"));
  const same = (actual, expected, message) => equal(JSON.stringify(actual), JSON.stringify(expected), message);

  // Cookery dishes: exact slots (one item per slot, so a doubled slot is a count of two), kind, carrier, time.
  const cookery = [
    { dish: "sweet_sour_ribs", kind: "wok", carrier: "minecraft:bowl", time: 200,
      slots: [[KR("pork_ribs")], [KR("pork_ribs")], ["minecraft:sugar"], ["kaleidoscope_cookery:tomato"]] },
    // Sugar only: Cookery's wok never hands back a honey bottle's glass bottle.
    { dish: "honey_chicken_wings", kind: "wok", carrier: "", time: 200,
      slots: [[KR("chicken_wing")], [KR("chicken_wing")], ["minecraft:sugar"]] },
    { dish: "braised_rabbit_legs", kind: "stockpot_exact", carrier: "minecraft:bowl", time: 400,
      slots: [[KR("rabbit_leg")], [KR("rabbit_leg")], ["minecraft:carrot"], ["minecraft:sugar"]] },
  ];
  for (const want of cookery) {
    const sent = recipes.find((r) => r.recipe.result === KR(want.dish));
    assert(sent, `${want.dish} registered with Cookery`);
    equal(sent.kind, want.kind, `${want.dish} station`);
    same(sent.recipe.ingredients, want.slots, `${want.dish} slots`);
    equal(sent.recipe.carrier, want.carrier, `${want.dish} carrier`);
    equal(sent.recipe.time, want.time, `${want.dish} time`);
    equal(sent.recipe.count, 1, `${want.dish} makes one`);
    for (const slot of sent.recipe.ingredients) for (const id of slot) assert(known.has(id), `${want.dish}: ${id} exists`);
  }

  // The lamb leg: seasoned on the crafting table, then roasted in the furnace or smoker.
  const craft = json("recipes/r_m5_seasoned_lamb_leg_0.json");
  equal(craft.format_version, "1.20.10", "seasoning recipe format");
  const shapeless = craft["minecraft:recipe_shapeless"];
  same(shapeless.tags, ["crafting_table"], "seasoned on the crafting table");
  same(shapeless.ingredients, [{ item: KR("lamb_leg") }, { item: "kaleidoscope_cookery:red_chili" }], "a lamb leg and one red chili");
  same(shapeless.result, { item: KR("seasoned_lamb_leg"), count: 1 }, "one seasoned lamb leg");
  for (const ingredient of shapeless.ingredients) assert(known.has(ingredient.item), `${ingredient.item} exists`);
  assert(shapeless.unlock.every((u) => Object.keys(u).join() === "item"), "every unlock entry is {item}");
  same(shapeless.unlock, [{ item: KR("lamb_leg") }], "unlocked by holding a lamb leg");
  const roast = json("recipes/r_m5_furnace_roast_lamb_leg.json");
  equal(roast.format_version, "1.20.10", "roast recipe format");
  const furnace = roast["minecraft:recipe_furnace"];
  same(furnace.tags, ["furnace", "smoker"], "furnace or smoker");
  equal(furnace.input, KR("seasoned_lamb_leg"), "roasted from the seasoned leg");
  equal(furnace.output, KR("roast_lamb_leg"), "into the roast lamb leg");
  assert(!furnace.unlock || furnace.unlock.every((u) => Object.keys(u).join() === "item"), "furnace unlock entries are {item}");
  assert(DISH_PREPS.some((p) => p.id === "seasoned_lamb_leg"), "the seasoned leg is a dish prep");
  equal(DISHES.find((d) => d.id === "roast_lamb_leg").carrier, "", "the roast comes on its own");

  for (const id of ["sweet_sour_ribs", "honey_chicken_wings", "roast_lamb_leg", "braised_rabbit_legs"]) {
    const dish = DISHES.find((d) => d.id === id);
    const food = json(`items/r_${id}.json`)["minecraft:item"].components["minecraft:food"];
    equal(food.nutrition, dish.food[0], `${id} nutrition`);
    equal(food.saturation_modifier, dish.food[1], `${id} saturation`);
    equal(food.can_always_eat, true, `${id} can always be eaten`);
  }
});

test("the guidebook chapter arrives in chunks under 2048 characters and parses back", () => {
  system.__scriptEvents.length = 0;
  system.sendScriptEvent("kaleidoscope_cookery:guidebook_ready", JSON.stringify({ api: 1 }));
  const events = system.__scriptEvents.filter((e) => e.id.startsWith("kaleidoscope_cookery:guidebook_") && e.id !== "kaleidoscope_cookery:guidebook_ready");
  equal(events[0].id, "kaleidoscope_cookery:guidebook_begin", "begins");
  equal(events.at(-1).id, "kaleidoscope_cookery:guidebook_end", "ends");
  const begin = JSON.parse(events[0].message);
  const chunks = events.filter((e) => e.id === "kaleidoscope_cookery:guidebook_chunk");
  equal(chunks.length, begin.chunks, "chunk count");
  assert(events.every((e) => e.message.length <= 2048), "every message fits a script event");
  const payload = JSON.parse(chunks.map((e) => e.message.split("\n").slice(4).join("\n")).join(""));
  for (const locale of ["en_US", "zh_TW", "zh_CN"]) {
    for (const entry of payload.entries) assert(payload.names[locale][entry.id], `${locale} name for ${entry.id}`);
    assert(payload.text[locale].intro.length < 4096, `${locale} intro fits`);
  }
  assert(payload.text.zh_TW.intro.startsWith("先從屠宰開始"), "butchering explained first");
  system.__scriptEvents.length = 0;
  system.sendScriptEvent("kaleidoscope_cookery:guidebook_ready", JSON.stringify({ api: 1 }));
  equal(system.__scriptEvents.filter((e) => e.id === "kaleidoscope_cookery:guidebook_begin").length, 0, "sent once per session");
});

// --- Guidebook chapter: coverage, text and Cookery's limits --------------------------
// Limits mirror Cookery 1.6.6's scripts/api/guidebookExtensionRegistry.js (normalizeExtension).

const COOKERY_CONTENT = await import("../../packs/BP/scripts/api/cookeryRecipes.js");
const { guidebookPayload, guidebookMessages } = COOKERY_CONTENT;
const { ITEMS: GB_ITEMS } = await import("../../packs/BP/scripts/data/items.js");
const { BLOCKS: GB_BLOCKS } = await import("../../packs/BP/scripts/data/blocks.js");
const { ANIMALS: GB_ANIMALS } = await import("../../packs/BP/scripts/data/animals.js");
const { CATALOG_GROUPS } = await import("../../packs/BP/scripts/data/catalog.js");
const { GUIDE_SKIP } = await import("../../packs/BP/scripts/data/guidebook.js");
const GB = guidebookPayload();
const GB_LOCALES = ["en_US", "zh_TW", "zh_CN"];
const GB_ID = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;
const GB_TOKEN = /^[a-z0-9_.-]+$/;
const gbEntry = new Map(GB.entries.map((e) => [e.id, e]));
// English lines are Cookery's fallback `mechanics`; the Chinese ones are per language.
const gbLines = (entry, locale) => (locale === "en_US" ? entry?.mechanics : entry?.mechanicsByLocale[locale]) ?? [];
const gbNs = (id) => `kaleidoscope_ranching:${id}`;
const gbTop = (id) => GB.categories.find((c) => c.id === id)?.parent || id;

test("guidebook: the chapter's categories are the animals, the creative groups and the dishes", () => {
  const top = GB.categories.filter((c) => !c.parent).map((c) => c.id);
  equal(top.join(","), ["animals", ...CATALOG_GROUPS.map((g) => g.id), "dishes"].join(","), "top-level categories in creative order");
  assert(GB.categories.length <= 32, "Cookery keeps at most 32 categories");
  const ids = new Set(GB.categories.map((c) => c.id));
  equal(ids.size, GB.categories.length, "category ids are unique");
  const has = (id) => GB.entries.some((e) => e.categories.includes(id)) || GB.categories.some((k) => k.parent === id && has(k.id));
  for (const c of GB.categories) {
    assert(GB_TOKEN.test(c.id), `${c.id}: a plain token`);
    if (c.parent) assert(ids.has(c.parent) && !GB.categories.find((p) => p.id === c.parent).parent, `${c.id}: parent ${c.parent} is a top-level category`);
    assert(has(c.id), `${c.id} is not empty`);
    for (const locale of GB_LOCALES) assert(GB.text[locale][c.labelKey], `${locale} label for ${c.id}`);
  }
  // The page body Cookery shows for a category with sub-categories (showExtensionCategory).
  for (const locale of GB_LOCALES) assert(GB.text[locale].food_groups_body, `${locale} body for a category with sub-categories`);
});

test("guidebook: every animal, item and creative block has an entry, or a reason it has none", () => {
  for (const animal of GB_ANIMALS) assert(gbEntry.has(gbNs(animal.id)), `${animal.id} has an entry`);
  for (const item of GB_ITEMS) assert(gbEntry.has(gbNs(item.id)), `${item.id} has an entry`);
  for (const block of GB_BLOCKS) {
    if (gbEntry.has(gbNs(block.id))) continue;
    assert(typeof GUIDE_SKIP[block.id] === "string" && GUIDE_SKIP[block.id].length > 10, `${block.id}: an entry or a reason in GUIDE_SKIP`);
  }
  for (const id of Object.keys(GUIDE_SKIP)) {
    assert(GB_BLOCKS.some((b) => b.id === id), `${id}: GUIDE_SKIP lists a block`);
    assert(!gbEntry.has(gbNs(id)), `${id} is skipped and listed at once`);
  }
});

test("guidebook: entries sit under the chapter of their creative group", () => {
  const groupOf = new Map();
  for (const group of CATALOG_GROUPS) for (const category of group.from) groupOf.set(category, group.id);
  for (const item of GB_ITEMS) {
    const want = ["dish", "prep"].includes(item.category) ? "dishes" : groupOf.get(item.category);
    equal(gbTop(gbEntry.get(gbNs(item.id)).category), want, `${item.id}: chapter`);
  }
  for (const block of GB_BLOCKS) {
    const entry = gbEntry.get(gbNs(block.id));
    if (!entry || GB_ITEMS.some((i) => i.id === block.id)) continue;
    equal(gbTop(entry.category), "facilities", `${block.id}: chapter`);
    assert(entry.kinds.includes("block"), `${block.id}: shown as placeable`);
  }
  for (const animal of GB_ANIMALS) equal(gbEntry.get(gbNs(animal.id)).category, "animals", `${animal.id}: chapter`);
});

test("guidebook: every entry has one to five lines (animals up to seven) in English, Traditional and Simplified Chinese", () => {
  for (const entry of GB.entries) {
    const most = entry.category === "animals" ? 7 : 5; // Cookery shows at most 8
    for (const locale of GB_LOCALES) {
      const lines = gbLines(entry, locale);
      assert(Array.isArray(lines) && lines.length >= 1 && lines.length <= most, `${entry.id}: 1-${most} ${locale} lines`);
      for (const line of lines) {
        assert(typeof line === "string" && line.trim() && line.length <= 512, `${entry.id}: ${locale} line within 512 characters`);
        assert(!/kaleidoscope_|minecraft:|undefined|NaN/.test(line), `${entry.id}: ${locale} line names things, not ids: ${line}`);
      }
    }
    assert(!("en_US" in entry.mechanicsByLocale), `${entry.id}: English only once, as the fallback`);
    equal(entry.mechanicsByLocale.zh_TW.length, entry.mechanics.length, `${entry.id}: as many lines in both languages`);
  }
});

test("guidebook: the payload stays inside what Cookery's registry accepts", () => {
  assert(GB.entries.length <= 1024, "at most 1024 entries");
  equal(new Set(GB.entries.map((e) => e.id)).size, GB.entries.length, "entry ids are unique");
  for (const entry of GB.entries) {
    assert(GB_ID.test(entry.id), `${entry.id}: namespaced`);
    assert(entry.categories.length >= 1 && entry.categories.length <= 8 && entry.categories[0] === entry.category, `${entry.id}: 1-8 categories, its own first`);
    for (const c of entry.categories) assert(GB.categories.some((k) => k.id === c), `${entry.id}: category ${c} exists`);
    assert(/^[a-zA-Z0-9_./-]+$/.test(entry.icon), `${entry.id}: icon path`);
    assert((entry.recipes ?? []).length <= 24, `${entry.id}: at most 24 recipes`);
    for (const recipe of entry.recipes ?? []) {
      assert(recipe.method.length <= 64 && recipe.ingredients.length >= 1 && recipe.ingredients.length <= 12, `${entry.id}: recipe shape`);
      for (const id of recipe.ingredients) assert(GB_ID.test(id), `${entry.id}: ingredient ${id} namespaced`);
    }
    if (entry.stack !== undefined) assert(entry.stack >= 1 && entry.stack <= 99, `${entry.id}: stack`);
    for (const kind of entry.kinds) assert(kind === "item" || kind === "block", `${entry.id}: kind ${kind}`);
  }
  for (const locale of GB_LOCALES) {
    for (const entry of GB.entries) assert(GB.names[locale][entry.id], `${locale} name for ${entry.id}`);
    // Cookery names its own and vanilla ingredients; Ranching's must come with the chapter.
    for (const entry of GB.entries) for (const recipe of entry.recipes ?? []) for (const id of recipe.ingredients) {
      if (id.startsWith("kaleidoscope_ranching:")) assert(GB.names[locale][id], `${locale} name for ingredient ${id}`);
    }
    for (const [key, value] of Object.entries(GB.text[locale])) {
      assert(GB_TOKEN.test(key), `${locale} text key ${key}`);
      assert(value.length <= 4096, `${locale}.${key} within 4096 characters`);
    }
    for (const value of Object.values(GB.names[locale])) assert(value.length <= 4096, "name length");
  }
  for (const key of [GB.titleKey, GB.introKey, GB.allKey, GB.selectKey, GB.backKey]) assert(GB.text.en_US[key], `text for ${key}`);
});

test("guidebook: icons point at textures that exist", () => {
  const exists = (path) => {
    try {
      readFileSync(new URL(`../../packs/RP/${path}.png`, import.meta.url));
      return true;
    } catch {
      return false;
    }
  };
  for (const entry of GB.entries) assert(exists(entry.icon), `${entry.id}: ${entry.icon}.png`);
  for (const category of GB.categories) assert(exists(category.icon), `${category.id}: ${category.icon}.png`);
  assert(exists(GB.icon), "chapter icon");
});

test("guidebook: the chapter goes out in chunks Cookery reassembles", () => {
  const messages = guidebookMessages(GB);
  const begin = JSON.parse(messages[0][1]);
  assert(begin.chunks >= 1 && begin.chunks <= 512, `1-512 chunks, got ${begin.chunks}`);
  equal(begin.chunks, messages.length - 2, "chunk count");
  assert(GB_TOKEN.test(begin.revision), "revision is a plain token");
  assert(messages.every(([, message]) => message.length <= 2048), "every message within 2048 characters");
  const json = messages.slice(1, -1).map(([, m]) => m.split("\n").slice(4).join("\n")).join("");
  equal(json, JSON.stringify(GB), "chunks join back to the payload");
});

test("guidebook: the revision changes whenever the chapter does", () => {
  const revision = (payload) => JSON.parse(guidebookMessages(payload)[0][1]).revision;
  const changed = structuredClone(GB);
  changed.entries[0].mechanicsByLocale.zh_TW = ["改過的一行"];
  assert(revision(GB) !== revision(changed), "a changed line gives a new revision");
  equal(revision(GB), revision(guidebookPayload()), "the same chapter keeps its revision");
  assert(revision(GB) !== "m5r1", "not the 1.0 revision");
});

test("guidebook: rules the action bar used to explain are written in the entries", () => {
  const says = (id, locale, ...words) => {
    const text = gbLines(gbEntry.get(gbNs(id)), locale).join(" ");
    for (const word of words) assert(text.includes(word), `${id} (${locale}) mentions "${word}": ${text}`);
  };
  says("milking_pail", "zh_TW", "成年母", "每天", "空玻璃瓶"); // milking.not_female / milked_today / need_bottle
  says("milking_pail", "en_US", "adult female", "once a day", "empty glass bottle");
  says("nursing_bottle", "zh_TW", "幼體", "3 次"); // nursing.need_milk / grew
  says("hay_rack", "zh_TW", "只放乾草類", "36"); // hay_rack.only_grass / full
  says("hay_rack", "en_US", "only");
  says("harness", "zh_TW", "3 心", "成年水牛"); // harness.shy / harness.baby
  says("plough", "zh_TW", "挽具"); // plough.need_harness
  says("butcher_rack", "zh_TW", "菜刀", "劍", "斧", "4 件", "3 天"); // rack.need_blade / drying_full / drying_hung
  says("butcher_rack", "en_US", "kitchen knife", "sword", "axe");
  says("nest_box", "zh_TW", "4 顆"); // nest.full
  says("incubator", "zh_TW", "熱源", "4 顆"); // incubator.cold / full
  says("milking_rack", "zh_TW", "成年", "上方", "下方"); // milking_rack.tied / not_milkable / occupied
  says("water_trough", "zh_TW", "水桶"); // wash.no_water
  says("food_waste_bin", "zh_TW", "32"); // food_waste_bin.full
  says("animal_crate", "zh_TW", "牽", "騎", "馱袋"); // crate.leashed / ridden / bag_not_empty
  says("pack_bag", "zh_TW", "成年氂牛", "清空"); // pack_bag.baby / not_empty / full
  says("hitching_post", "zh_TW", "牽"); // hitching_post.empty
  says("cowbell", "zh_TW", "3 心"); // cowbell.nobody
  says("herding_horn", "zh_TW", "拴畜樁", "馴服"); // horn.no_rally / sheepdog.not_yours / no_dog
  says("vet_medicine", "zh_TW", "生病"); // medicine.not_sick
  says("lasso", "zh_TW", "8 格"); // lasso.missed
  says("butter_churn", "zh_TW", "手持", "材料"); // station.empty / missing / wrong_item
  says("cow", "zh_TW", "一公一母", "照顧"); // breed.same_sex / not_cared
  says("cow", "zh_TW", "休息"); // breed.resting
  says("trough", "zh_TW", "一類"); // trough.other_kind
  says("compost_bin", "zh_TW", "4", "小麥"); // compost.filling
  // The candling lamp shows the embryos in the eggs, no text (its other branch).
  says("egg_candler", "zh_TW", "胚胎");
  says("egg_candler", "en_US", "embryo");
  // Animals: what they like and what a keeper must know.
  for (const animal of GB_ANIMALS) {
    says(animal.id, "zh_TW", "最愛", "好感度", "睡覺");
    says(animal.id, "en_US", "favorite treat", "Affection", "sleeps");
    const treat = GB_ITEMS.find((item) => item.id === animal.treat);
    says(animal.id, "zh_TW", `最愛${treat.zh}`);
    says(animal.id, "en_US", treat.en);
    if (animal.breedItems.length) says(animal.id, "zh_TW", "一公一母");
    if (animal.coldHardy) says(animal.id, "zh_TW", "不怕冷");
  }
  // Which class a feed belongs to, and that wheat is not grain.
  says("trough", "zh_TW", "乾草類：小麥", "穀粒類：小麥、甜菜、南瓜、西瓜、火炬花的種子", "蔬菜類：胡蘿蔔", "雞、鴨、鵝、鵪鶉不吃");
  says("milking_pail", "zh_TW", "牛奶桶");
  says("alpaca_carcass", "zh_TW", "沒剪過毛的羊駝，第一刀先切下 2 份羊駝毛");
  says("sheep_carcass", "zh_TW", "1 塊同色的羊毛");
  assert(!gbLines(gbEntry.get(gbNs("goat_carcass")), "zh_TW").join("").includes("沒剪過毛"), "a goat is not shorn");
  // Breeding goes by the day's four needs, not by hearts (systems/careBridge.js).
  assert(GB.text.zh_TW.intro.includes("當天四項都做到才能繁殖"), "front page: what breeding needs");
  assert(GB.text.en_US.intro.includes("breed only when both parents have had all four that day"), "front page, en_US");
});

test("guidebook: vanilla things and Ranching blocks go by their in-game names", () => {
  // Words that are no block's or item's name in zh_TW, or belong to another one.
  const zh = [...GB.entries.flatMap((e) => gbLines(e, "zh_TW")), GB.text.zh_TW.intro].join(" ");
  for (const word of ["煉藥鍋", "浮冰", "吊架", "產蛋箱", "飼料槽", "乾草塊", "岩漿", "煤炭塊", "鐵桶", "木棒", "兔皮"]) assert(!zh.includes(word), `zh_TW lines never say "${word}"`);
  assert(!/[^青]草方塊/.test(zh), "a grass block is 青草方塊");
  const en = [...GB.entries.flatMap((e) => gbLines(e, "en_US")), GB.text.en_US.intro].join(" ");
  assert(!/notebook/i.test(en), "the item is the Observation Journal");
  equal(GB.names.zh_TW[gbNs("beef_sirloin")], "生牛排", "not vanilla's cooked 牛排");
});

test("guidebook: zh_CN uses the mainland names, and tells butter from cream", () => {
  const cn = [...GB.entries.flatMap((e) => gbLines(e, "zh_CN")), ...Object.values(GB.names.zh_CN), GB.text.zh_CN.intro].join(" ");
  for (const word of ["锅釜", "冰砖", "灰壤", "粉雪", "牵绳", "玻璃片", "甜莓", "罂粟", "生猪肉", "起司", "淡黄油", "鲜奶油", "蛋塔", "牠"]) assert(!cn.includes(word), `zh_CN never says "${word}"`);
  for (const word of ["炼药锅", "干草块", "岩浆块", "拴绳", "细雪", "虞美人"]) assert(cn.includes(word), `zh_CN says "${word}"`);
  const name = (id) => GB.names.zh_CN[gbNs(id)];
  equal(name("butter"), "黄油", "butter");
  equal(name("cream"), "淡奶油", "cream");
  equal(name("cream_separator"), "奶油分离器", "the separator makes cream");
  equal(name("cream_stew"), "奶油炖菜", "a cream dish");
  equal(name("butter_steak"), "黄油煎牛排", "a butter dish");
});

test("guidebook: dishes use Cookery's station names, so their recipes show translated and timed", () => {
  for (const entry of GB.entries.filter((e) => gbTop(e.category) === "dishes")) {
    for (const recipe of entry.recipes ?? []) assert(["Stockpot", "Wok", "Steamer", "Crafting Table"].includes(recipe.method), `${entry.id}: method ${recipe.method}`);
  }
  const stew = gbEntry.get(gbNs("cream_stew"));
  assert(stew.mechanicsByLocale.zh_TW.join(" ").includes("生雞肉"), "the stew's other meats are named");
  assert(gbEntry.get(gbNs("braised_brisket")).kinds.includes("block"), "a stew that can be set down shows as placeable");
});

const { PLACED_FOODS: GB_PLACED } = await import("../../packs/BP/scripts/data/placedFoods.js");

test("guidebook: food set down shows as placeable, and a one-serving drink never reads like a shared pot", () => {
  for (const food of GB_PLACED) {
    const entry = gbEntry.get(gbNs(food.item));
    assert(entry.kinds.includes("item") && entry.kinds.includes("block"), `${food.item}: item + block`);
    if (!food.eat) continue;
    const zh = gbLines(entry, "zh_TW").join(" ");
    const en = gbLines(entry, "en_US").join(" ");
    assert(zh.includes("對著方塊使用會放在地上"), `${food.item}: says it can be set down`);
    if (food.portions === 1) {
      assert(!zh.includes("誰都能吃") && !zh.includes("還碗") && !en.includes("portions"), `${food.item}: not the shared-pot wording: ${zh}`);
      assert(zh.includes(food.drink ? "一口喝完" : "一次吃完"), `${food.item}: taken in one go`);
      const back = { "minecraft:glass_bottle": "玻璃瓶", "kaleidoscope_ranching:horn_cup": "角杯" }[food.gives];
      if (back) assert(zh.includes(`留下${back}`), `${food.item}: the ${back} is left`);
    } else {
      assert(zh.includes(`分 ${food.portions} 份`) && zh.includes(`每份 ${food.eat} 點`), `${food.item}: portions`);
    }
  }
});

test("guidebook: food can always be eaten, said once on the front page rather than per item", () => {
  for (const entry of GB.entries) {
    assert(!gbLines(entry, "zh_TW").join("").includes("吃飽也能吃"), `${entry.id}: no per-item full-bar note`);
    assert(!/even when (you are )?full/.test(gbLines(entry, "en_US").join(" ")), `${entry.id}: no per-item full-bar note (en)`);
  }
  assert(GB.text.zh_TW.intro.includes("樂牧的食物吃飽了也能吃。"), "front page, zh_TW");
  assert(GB.text.en_US.intro.includes("All Ranching food can be eaten with a full hunger bar."), "front page, en_US");
  equal(GB.showAll, false, "no flat All Entries list of 250 buttons");
});

test("guidebook: English names match the game's en_US names and use US spelling", () => {
  const lang = {};
  for (const line of readFileSync(new URL("../../packs/RP/texts/en_US.lang", import.meta.url), "utf8").split(/\r?\n/)) {
    const m = line.match(/^(?:item|tile)\.(kaleidoscope_ranching:[a-z0-9_]+)\.name=([^\\]*)/);
    if (m && !lang[m[1]]) lang[m[1]] = m[2].replace(/§./g, "").trim();
  }
  for (const [id, name] of Object.entries(GB.names.en_US)) if (lang[id]) equal(name, lang[id], `${id}: in-game name`);
  const british = /\b(favourite|colour|armour|moult|plough|grey|centre|flavour)/i;
  for (const entry of GB.entries) assert(!british.test(gbLines(entry, "en_US").join(" ")), `${entry.id}: US spelling: ${gbLines(entry, "en_US").join(" ")}`);
  for (const name of Object.values(GB.names.en_US)) assert(!british.test(name), `US spelling: ${name}`);
  assert(!british.test(GB.text.en_US.intro), "US spelling on the front page");
});

test("guidebook: 著 only ever as the particle, since data/zh_cn.js turns every 著 into 着", () => {
  const all = [...GB.entries.flatMap((e) => gbLines(e, "zh_TW")), ...Object.values(GB.text.zh_TW), ...Object.values(GB.names.zh_TW)].join(" ");
  for (const word of ["顯著", "著名", "著作", "土著", "著重", "著實"]) assert(!all.includes(word), `"${word}" would become ${word.replace("著", "着")} in zh_CN`);
});

const gbMod = (path) => import(`../../packs/BP/scripts/${path}.js`);
const GBC = {
  ...(await gbMod("data/care_config")).CARE,
  ...(await gbMod("data/animals")),
  ...(await gbMod("data/processing")),
  ...(await gbMod("systems/workAnimals")),
  ...(await gbMod("systems/hayRack")),
  ...(await gbMod("systems/nest")),
  ...(await gbMod("systems/moult")),
  ...(await gbMod("systems/truffle")),
  ...(await gbMod("systems/cowbell")),
  ...(await gbMod("systems/textiles")),
  ...(await gbMod("systems/disease")),
  ...(await gbMod("systems/sleep")),
  WASTE_CAPACITY: (await gbMod("systems/foodWasteBin")).CAPACITY,
};

test("guidebook: numbers in the lines are the ones the code uses", () => {
  const pct = (x) => `${Math.round(x * 1000) / 10}%`;
  const F = GBC.FERTILIZED_CHANCE_BY_AFFECTION;
  const WANT = {
    trough: [`最多 ${GBC.TROUGH_CAPACITY} 份`, `${GBC.RADIUS} 格內`, `超過 ${GBC.MANURE_DIRTY_THRESHOLD} 坨`],
    water_trough: [`裝滿 ${GBC.WATER_LEVELS_PER_BUCKET} 格水`],
    salt_lick: [`${GBC.SALT_LICK_DAYS} 天`],
    compost_bin: [`${GBC.COMPOST_MANURE} 份糞便`, `${GBC.COMPOST_OUTPUT} 份肥料`],
    feed_bag: [`最多 ${GBC.FEED_BAG_CAPACITY} 份`],
    alfalfa_seeds: [pct(GBC.GRASS_SEED_CHANCE)],
    nursing_bottle: [`餵滿 ${GBC.NURSING_FEEDS_TO_GROW} 次`],
    nest_box: [`最多存 ${GBC.NEST_CAPACITY} 顆`, `${pct(F[0])} 到 ${pct(F.at(-1))}`, `最多 ${GBC.HATCH_SLOTS} 顆`, `${GBC.BROOD_RADIUS} 格內有同種母禽`, `${GBC.NEST_RADIUS} 格內`],
    incubator: [`最多 ${GBC.EGG_SLOTS} 顆`, `${GBC.INCUBATION_DAYS} 天孵化`],
    butcher_rack: [`最多 ${GBC.DRYING_SLOTS} 件`, `${GBC.DRYING_TICKS / 24000} 天後取下`],
    hay_rack: [`最多 ${GBC.HAY_RACK_CAPACITY} 份`, `+${GBC.SLEPT_WELL_POINTS} 點`],
    harness: [`${GBC.HARNESS_HEARTS} 心`],
    duck: [`${GBC.MOULT_MIN_HEARTS} 心以上`, pct(GBC.MOULT_CHANCE)],
    goose: [`${GBC.GOOSE_WATCH_RANGE} 格內`],
    pig: [pct(GBC.TRUFFLE_CHANCE), `${GBC.TRUFFLE_MIN_HEARTS} 心`],
    cow: [`${GBC.GESTATION_DAYS} 天後生產`, `休息 ${GBC.BREED_COOLDOWN_TICKS / 1200} 分鐘`, `${GBC.MATE_RADIUS} 格內`, `+${GBC.SLEPT_WELL_POINTS} 點`, `−${GBC.COLD_NIGHT_POINTS} 點`, `${GBC.HOSTILE_RANGE} 格內有敵對`],
    cowbell: [`${GBC.CALL_RADIUS} 格`, `${GBC.BOND_HEARTS} 心`],
    lasso: [`${GBC.LASSO_RANGE} 格`],
    leather_apron: [pct(GBC.APRON_SAVE_CHANCE)],
    vet_medicine: [pct(GBC.SICK_CHANCE)],
    herding_horn: [`${GBC.HERD_RADIUS} 格`, `超過 ${GBC.RALLY_RADIUS} 格`, `最多 ${GBC.HERD_LIMIT} 隻`, `${GBC.HERD_TICKS / 20} 秒`],
    pen_gate: [`${GBC.GATE_REACH} 格內`],
    food_waste_bin: [`最多 ${GBC.WASTE_CAPACITY} 份`],
    calcium_feed: [pct(GBC.CALCIUM_EXTRA_EGG_CHANCE)],
    egg_candler: [`亮 ${GBC.CANDLE_GLOW_TICKS / 20} 秒`],
  };
  for (const [id, words] of Object.entries(WANT)) {
    const text = gbLines(gbEntry.get(gbNs(id)), "zh_TW").join(" ");
    for (const word of words) assert(text.includes(word), `${id} says "${word}": ${text}`);
  }
  // Every durability quoted is the item's own.
  for (const entry of GB.entries) {
    const quoted = gbLines(entry, "zh_TW").join(" ").match(/耐久度 (\d+)/);
    if (!quoted) continue;
    const id = entry.id.split(":")[1];
    const file = [`r_${id}.json`, `${id}.json`].map((name) => new URL(`../../packs/BP/items/${name}`, import.meta.url)).find((url) => {
      try {
        readFileSync(url);
        return true;
      } catch {
        return false;
      }
    });
    const max = JSON.parse(readFileSync(file, "utf8"))["minecraft:item"].components["minecraft:durability"]?.max_durability;
    equal(Number(quoted[1]), max, `${id}: durability`);
  }
});

test("guidebook: a chapter that cannot be sent is not marked as sent", () => {
  const { sendGuidebook } = COOKERY_CONTENT;
  const real = system.sendScriptEvent;
  system.sendScriptEvent = () => {
    throw new Error("refused");
  };
  try {
    equal(sendGuidebook(), false, "a refused message means not sent");
  } finally {
    system.sendScriptEvent = real;
  }
  equal(sendGuidebook(), true, "sent when the game takes every message");
});

test("whey from the cheese press fills a trough as mixed feed that pigs eat", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const trough = place("trough", at(0), { fill: 0, kind: 0 });
  hold(player, "kaleidoscope_ranching:whey", 1);
  troughComponent.onPlayerInteract({ block: trough, player, dimension: overworld });
  equal(state(trough, "kind"), 4, "mixed feed");
  equal(player.inventory.count("minecraft:glass_bottle"), 1, "the whey's bottle comes back");
  const pig = ranch("pig", 1, "female");
  runBlockClock();
  equal(care.feedTierToday(pig), 2, "pig fed at tier 2");
});

// --- Walking to troughs ---------------------------------------------------

const { readFileSync: readJson } = await import("node:fs");
const SEEK = "minecraft:behavior.move_to_block";

test("animals look for troughs until they have eaten and drunk, and again the next day", () => {
  const cow = JSON.parse(readJson("packs/BP/entities/cow.json", "utf8"))["minecraft:entity"];
  const seek = cow.component_groups["kaleidoscope_ranching:seeking"]?.[SEEK];
  for (const block of ["trough", "hay_rack", "water_trough", "auto_waterer"]) {
    assert(seek?.target_blocks.includes(`kaleidoscope_ranching:${block}`), `walks to ${block}`);
  }
  clearWorld();
  const player = __newPlayer(at(0, -3));
  const trough = place("trough", at(0), { fill: 0, kind: 0 });
  const water = place("water_trough", at(4), { water: 0 });
  const heifer = ranch("cow", 2, "female");
  assert(heifer.hasComponent(SEEK), "a new animal looks for feed");
  hold(player, `${NS}:mixed_feed`, 4);
  troughComponent.onPlayerInteract({ block: trough, player, dimension: overworld });
  runBlockClock();
  assert(heifer.hasComponent(SEEK), "fed but not yet watered: still looking");
  hold(player, "minecraft:water_bucket");
  waterTroughComponent.onPlayerInteract({ block: water, player, dimension: overworld });
  runBlockClock();
  // 1.5: the move_to_block it may still have now is the scratching-post one (`itchy`), never both.
  assert(!heifer.groups.has(`${NS}:seeking`), "fed and watered: stops looking");
  __skipTime(DAY);
  care.ensureSettled(heifer);
  assert(heifer.groups.has(`${NS}:seeking`) && heifer.hasComponent(SEEK), "the next day it looks again");
  assert(!heifer.groups.has(`${NS}:itchy`), "and no longer for the post");
});

// --- Optional integration: Fishing Voyage ------------------------------------

const { pingFishing } = await import("../../packs/BP/scripts/api/fishing.js");

test("Fishing Voyage: Ranching pings it, and its fish offal and bones become poultry feed only once it answers", () => {
  equal(LIVE_FEEDS["kaleidoscope_fishing:fish_offal"], undefined, "without Fishing, no Fishing items are feed");
  system.__scriptEvents.length = 0;
  pingFishing();
  assert(system.__scriptEvents.some((e) => e.id === "kaleidoscope_fishing:api_ping" && e.message === "kaleidoscope_ranching"), "Ranching pings Fishing with its namespace");
  system.sendScriptEvent("kaleidoscope_fishing:api_ready", "not json");
  equal(LIVE_FEEDS["kaleidoscope_fishing:fish_offal"], undefined, "a broken answer is ignored");
  system.sendScriptEvent("kaleidoscope_fishing:api_ready", JSON.stringify({ api: 1, source: "kaleidoscope_fishing", version: "1.4.0", capabilities: ["bait", "catch"] }));
  equal(LIVE_FEEDS["kaleidoscope_fishing:fish_offal"]?.units, 2, "fish offal is feed");
  equal(LIVE_FEEDS["kaleidoscope_fishing:fish_bones"]?.units, 1, "fish bones are feed");

  clearWorld();
  const player = __newPlayer(at(0, -3));
  const trough = place("trough", at(0), { fill: 0, kind: 0 });
  hold(player, "kaleidoscope_fishing:fish_offal", 2);
  troughComponent.onPlayerInteract({ block: trough, player, dimension: overworld });
  equal(state(trough, "fill"), 2, "one offal fills two units");
  const cow = ranch("cow", 1, "female");
  const hen = ranch("chicken", 2, "female");
  runBlockClock();
  assert(care.isMarkedToday(hen, "fed"), "the hen ate it");
  assert(!care.isMarkedToday(cow, "fed"), "the cow did not");
});

// --- Roosters crow at dawn ----------------------------------------------------

const { crowAtDawn } = await import("../../packs/BP/scripts/systems/rooster.js");

test("roosters near a player crow once at dawn; hens and chicks do not", () => {
  clearWorld();
  __newPlayer(at(0));
  const rooster = ranch("chicken", 3, "male");
  ranch("chicken", 4, "female");
  const chick = ranch("chicken", 5, "male");
  chick.triggerEvent(`${NS}:become_baby`);
  ranch("chicken", 200, "male"); // too far from any player
  toTimeOfDay(12000);
  equal(crowAtDawn(), 0, "no crowing at noon");
  toTimeOfDay(23100);
  overworld.sounds.length = 0;
  equal(crowAtDawn(), 1, "one adult rooster in earshot");
  __advance(260);
  const calls = overworld.sounds.filter((s) => s.id === "mob.chicken.say");
  equal(calls.length, 3, "a three-note crow");
  assert(calls.every((s) => Math.abs(s.location.x - rooster.location.x) < 1), "from the rooster");
  equal(crowAtDawn(), 0, "only once per morning");
  toTimeOfDay(23100);
  equal(crowAtDawn(), 1, "and again the next dawn");
});

test("audit: roosters also crow for a player who sleeps until morning, once", () => {
  clearWorld();
  __newPlayer(at(0));
  ranch("chicken", 3, "male");
  toTimeOfDay(13000);
  equal(crowAtDawn(), 0, "not in the evening");
  toTimeOfDay(0); // a bed skips the dawn
  equal(crowAtDawn(), 1, "crows on waking");
  equal(crowAtDawn(), 0, "once");
  toTimeOfDay(1200);
  equal(crowAtDawn(), 0, "nor later that morning");
  toTimeOfDay(23500);
  equal(crowAtDawn(), 1, "a player who stays up hears it before sunrise");
  toTimeOfDay(300);
  equal(crowAtDawn(), 0, "and not again after it");
});

// --- Food waste bin ---------------------------------------------------------------

const { foodWasteBinComponent: BIN, CAPACITY: BIN_CAPACITY } = await import("../../packs/BP/scripts/systems/foodWasteBin.js");
const binAt = (x = 10) => __place(overworld, { x, y: 64, z: 0 }, "kaleidoscope_ranching:food_waste_bin", { "kaleidoscope_ranching:fill": 0 });
const held = (player, typeId) => {
  let n = 0;
  for (let i = 0; i < player.inventory.size; i++) {
    const item = player.inventory.getItem(i);
    if (item?.typeId === typeId) n += item.amount;
  }
  return n;
};

test("food goes into the waste bin one at a time, or a stack when sneaking, and comes out as scraps", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const bin = binAt();
  hold(player, "minecraft:bread", 3);
  use(BIN, bin, player);
  equal(held(player, "minecraft:bread"), 2, "one bread taken");
  equal(state(bin, "fill"), 1, "the bin shows scraps");
  player.isSneaking = true;
  use(BIN, bin, player);
  player.isSneaking = false;
  equal(held(player, "minecraft:bread"), 0, "sneaking tips in the rest");
  hold(player, "kaleidoscope_ranching:cream");
  use(BIN, bin, player);
  equal(held(player, "kaleidoscope_ranching:cream"), 0, "Ranching's own food goes in too");

  hold(player, "minecraft:stick");
  use(BIN, bin, player);
  equal(held(player, "kaleidoscope_ranching:food_waste"), 4, "four foods, four scraps");
  equal(held(player, "minecraft:stick"), 1, "a non-food is not taken");
  equal(state(bin, "fill"), 0, "empty again");
});

test("audit: the waste bin hands back the bottle, bowl or cup the food came in", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const bin = binAt();
  hold(player, "kaleidoscope_ranching:cow_milk", 4);
  use(BIN, bin, player);
  equal(held(player, "minecraft:glass_bottle"), 1, "one bottle for one milk");
  player.isSneaking = true;
  use(BIN, bin, player);
  equal(held(player, "minecraft:glass_bottle"), 4, "the rest with the rest");
  hold(player, "kaleidoscope_ranching:cream_stew", 2);
  use(BIN, bin, player);
  equal(held(player, "minecraft:bowl"), 2, "the bowls of a stew");
  equal(state(bin, "fill"), 1, "six portions in");
  player.gameMode = "Creative";
  hold(player, "kaleidoscope_ranching:cow_milk", 4);
  use(BIN, bin, player);
  equal(held(player, "minecraft:glass_bottle"), 4, "creative keeps the milk, so no bottles");
});

test("the waste bin refuses scraps and non-food, stops when full, and spills its contents when broken", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  let bin = binAt();
  hold(player, "kaleidoscope_ranching:food_waste", 5);
  use(BIN, bin, player);
  equal(held(player, "kaleidoscope_ranching:food_waste"), 5, "scraps do not go back in");

  player.isSneaking = true;
  hold(player, "minecraft:apple", 40);
  use(BIN, bin, player);
  equal(held(player, "minecraft:apple"), 40 - BIN_CAPACITY, "only up to capacity");
  equal(state(bin, "fill"), 4, "full");
  use(BIN, bin, player);
  equal(held(player, "minecraft:apple"), 40 - BIN_CAPACITY, "a full bin takes nothing");
  player.isSneaking = false;

  breakBlock(BIN, bin);
  equal(dropsOf("kaleidoscope_ranching:food_waste").reduce((n, d) => n + d.item.amount, 0), BIN_CAPACITY, "everything spills once");
});

test("scraps are vegetable feed: pigs eat them from a trough, cows do not", () => {
  clearWorld();
  const player = __newPlayer(at(0, -3));
  const trough = place("trough", at(0), { fill: 0, kind: 0 });
  hold(player, "kaleidoscope_ranching:food_waste", 2);
  troughComponent.onPlayerInteract({ block: trough, player, dimension: overworld });
  equal(state(trough, "fill"), 1, "one portion of scraps is one unit");
  const pig = ranch("pig", 1, "female");
  const cow = ranch("cow", 2, "female");
  runBlockClock();
  assert(care.isMarkedToday(pig, "fed"), "the pig ate");
  assert(!care.isMarkedToday(cow, "fed"), "the cow did not");
});

// --- 1.1 M7: meat line and offal line -------------------------------------------

test("M7: a pig is cut for liver and intestine right after its skin", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = rackAt();
  player.inventory.setItem(0, carcassFrom("pig", "female"));
  use(RACK, rack, player);
  hold(player, "minecraft:iron_sword");
  use(RACK, rack, player); // skin
  equal(rack.permutation.getState("kaleidoscope_ranching:skinned"), true, "skinned after the skin stroke");
  hold(player, "minecraft:iron_sword");
  use(RACK, rack, player);
  equal(player.inventory.count("kaleidoscope_ranching:pork_liver"), 1, "liver is the next stroke");
  cutAll(player, rack);
  assert(player.inventory.count("kaleidoscope_ranching:pig_intestine") >= 1, "and the intestine");
});

test("M7: each animal gives its offal; sheep, goats and rabbits give none", () => {
  const { BUTCHER_TABLE } = butcherData;
  const offalOf = (carcass) => BUTCHER_TABLE[carcass].cuts.filter((cut) => cut.offal).map((cut) => cut.item);
  equal(offalOf("chicken_carcass").join(), "chicken_gizzard", "chicken");
  equal(offalOf("duck_carcass").join(), "duck_blood", "duck");
  equal(offalOf("goose_carcass").join(), "goose_liver", "goose");
  for (const c of ["cow_carcass", "buffalo_carcass", "yak_carcass"]) equal(offalOf(c).join(), "beef_tripe", c);
  for (const c of ["sheep_carcass", "goat_carcass", "rabbit_carcass"]) equal(offalOf(c).length, 0, c);
});

test("M7: intestine and tripe are washed at the water trough for one level of water", () => {
  clearWorld();
  const player = __newPlayer(at(0, -3));
  const water = place("water_trough", at(0), { water: 1 });
  hold(player, "kaleidoscope_ranching:pig_intestine", 2);
  waterTroughComponent.onPlayerInteract({ block: water, player, dimension: overworld });
  equal(player.inventory.count("kaleidoscope_ranching:cleaned_intestine"), 1, "one washed");
  equal(player.inventory.count("kaleidoscope_ranching:pig_intestine"), 1, "one left");
  equal(state(water, "water"), 0, "used one level");
  waterTroughComponent.onPlayerInteract({ block: water, player, dimension: overworld });
  equal(player.inventory.count("kaleidoscope_ranching:cleaned_intestine"), 1, "no water, no wash");
  refused(player, "says it is dry");
});

test("M7: the meat grinder gives one mince per use and makes sausages from mince and casing", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const grinder = stationAt("meat_grinder");
  hold(player, "minecraft:porkchop", 2);
  use(STATION, grinder, player);
  equal(player.inventory.count("kaleidoscope_ranching:pork_mince"), 1, "one mince at once");
  equal(player.inventory.count("minecraft:porkchop"), 1, "one chop used");
  equal(grinder.permutation.getState("kaleidoscope_ranching:busy"), false, "never busy");
  player.inventory.setItem(8, new ItemStack("kaleidoscope_ranching:beef_mince", 1));
  player.inventory.setItem(7, new ItemStack("kaleidoscope_ranching:sausage_casing", 1));
  player.selectedSlotIndex = 7;
  use(STATION, grinder, player);
  equal(player.inventory.count("kaleidoscope_ranching:raw_sausage"), 2, "two sausages");
  equal(player.inventory.count("kaleidoscope_ranching:sausage_casing"), 0, "casing used");
  equal(player.inventory.count("kaleidoscope_ranching:pork_mince") + player.inventory.count("kaleidoscope_ranching:beef_mince"), 0, "any two minces");
});

test("M7: an empty butcher rack air-dries up to four pieces for three days", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = rackAt();
  hold(player, "kaleidoscope_ranching:raw_sausage", 5);
  for (let i = 0; i < 5; i++) use(RACK, rack, player);
  equal(player.inventory.count("kaleidoscope_ranching:raw_sausage"), 1, "only four hang");
  refused(player, "says it is full");
  player.inventory.setItem(8, carcassFrom("chicken", "female"));
  player.selectedSlotIndex = 8;
  use(RACK, rack, player);
  refused(player, "no carcass while drying");
  equal(rack.permutation.getState("kaleidoscope_ranching:carcass"), "none", "carcass not hung");
  __skipTime(24000 * 2);
  player.selectedSlotIndex = 6;
  use(RACK, rack, player);
  equal(player.inventory.count("kaleidoscope_ranching:cured_sausage"), 0, "not done after two days");
  __skipTime(24000);
  use(RACK, rack, player);
  equal(player.inventory.count("kaleidoscope_ranching:cured_sausage"), 4, "four cured sausages");
  player.selectedSlotIndex = 8;
  use(RACK, rack, player);
  equal(rack.permutation.getState("kaleidoscope_ranching:carcass"), "chicken", "empty again: a carcass hangs");
});

test("M7: breaking a drying rack drops dried pieces dried and the rest raw", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = rackAt();
  hold(player, "kaleidoscope_ranching:pork_belly", 1);
  use(RACK, rack, player);
  __skipTime(24000 * 2);
  hold(player, "kaleidoscope_ranching:beef_shank", 1);
  use(RACK, rack, player);
  __skipTime(24000);
  breakBlock(RACK, rack);
  equal(dropsOf("kaleidoscope_ranching:cured_pork_belly").length, 1, "dried belly");
  equal(dropsOf("kaleidoscope_ranching:beef_shank").length, 1, "raw shank back");
  equal(dropsOf("kaleidoscope_ranching:beef_jerky").length, 0, "not jerky yet");
});

test("M7: goose liver and butter churn into pâté; raw offal is pig feed", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const churn = stationAt("butter_churn");
  player.inventory.setItem(0, new ItemStack("kaleidoscope_ranching:goose_liver", 1));
  player.inventory.setItem(1, new ItemStack("kaleidoscope_ranching:butter", 1));
  use(STATION, churn, player);
  __skipTime(600);
  use(STATION, churn, player);
  equal(player.inventory.count("kaleidoscope_ranching:foie_gras_pate"), 1, "pâté");
  const trough = place("trough", at(0, 3), { fill: 0, kind: 0 });
  hold(player, "kaleidoscope_ranching:pork_liver", 1);
  troughComponent.onPlayerInteract({ block: trough, player, dimension: overworld });
  equal(state(trough, "fill"), 1, "offal fills the trough");
});

// --- 1.1 M8: egg & dairy line and cheese line ------------------------------------

const MILKING_RACK = COMPONENTS["kaleidoscope_ranching:milking_rack"];
const AUTO_STATION = COMPONENTS["kaleidoscope_ranching:auto_station"];
const { tickAutoStation } = await import("../../packs/BP/scripts/systems/stations.js");
const { tickMilkingRack } = await import("../../packs/BP/scripts/systems/milkingRack.js");
const { rootForTruffle } = await import("../../packs/BP/scripts/systems/truffle.js");
const hopperAt = (location) => __place(overworld, location, "minecraft:hopper");
const hopperItems = (hopper) => hopper.getComponent("minecraft:inventory").container;

test("M8: the cheese press makes a cheese per milk", () => {
  for (const [milk, cheese] of [["goat_milk", "goat_cheese"], ["buffalo_milk", "mozzarella"], ["yak_milk", "chhurpi"], ["cow_milk", "fresh_cheese"]]) {
    clearWorld();
    const player = __newPlayer(at(0));
    const press = stationAt("cheese_press");
    hold(player, `kaleidoscope_ranching:${milk}`, 3);
    use(STATION, press, player);
    __skipTime(12000);
    use(STATION, press, player);
    equal(player.inventory.count(`kaleidoscope_ranching:${cheese}`), 1, `${milk} → ${cheese}`);
  }
});

test("M8: whey presses into ricotta, skim milk into milk tofu", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const press = stationAt("cheese_press");
  hold(player, "kaleidoscope_ranching:whey", 3);
  use(STATION, press, player);
  __skipTime(6000);
  use(STATION, press, player);
  equal(player.inventory.count("kaleidoscope_ranching:ricotta"), 1, "ricotta");
  hold(player, "kaleidoscope_ranching:skim_milk", 3);
  use(STATION, press, player);
  __skipTime(12000);
  use(STATION, press, player);
  equal(player.inventory.count("kaleidoscope_ranching:milk_tofu"), 2, "milk tofu");
});

test("M8: a wheel left seven days is vintage; over a lit campfire it comes out smoked", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = stationAt("aging_rack");
  hold(player, "kaleidoscope_ranching:fresh_cheese", 4);
  use(STATION, rack, player);
  __skipTime(24000 * 7);
  use(STATION, rack, player);
  equal(player.inventory.count("kaleidoscope_ranching:vintage_cheese_wheel"), 1, "vintage after 7 days");
  equal(player.inventory.count("kaleidoscope_ranching:aged_cheese_wheel"), 0, "not the 3-day wheel");
  hold(player, "kaleidoscope_ranching:fresh_cheese", 4);
  use(STATION, rack, player);
  __skipTime(24000 * 3);
  use(STATION, rack, player);
  equal(player.inventory.count("kaleidoscope_ranching:aged_cheese_wheel"), 1, "3 days: the 1.0 wheel");
  __place(overworld, { x: 0, y: 63, z: 0 }, "minecraft:campfire");
  hold(player, "kaleidoscope_ranching:fresh_cheese", 4);
  use(STATION, rack, player);
  __skipTime(24000 * 3);
  use(STATION, rack, player);
  equal(player.inventory.count("kaleidoscope_ranching:smoked_cheese_wheel"), 1, "smoked over the fire");
});

test("M8: the cream separator takes milk from above and puts cream and skim milk below", () => {
  clearWorld();
  const separator = __place(overworld, { x: 0, y: 64, z: 0 }, "kaleidoscope_ranching:cream_separator", { "kaleidoscope_ranching:busy": false });
  const above = hopperAt({ x: 0, y: 65, z: 0 });
  const below = hopperAt({ x: 0, y: 63, z: 0 });
  hopperItems(above).addItem(new ItemStack("kaleidoscope_ranching:goat_milk", 2));
  tickAutoStation(separator);
  equal(separator.permutation.getState("kaleidoscope_ranching:busy"), true, "started on its own");
  equal(hopperItems(above).count("kaleidoscope_ranching:goat_milk"), 1, "one bottle taken");
  __skipTime(12000);
  tickAutoStation(separator);
  equal(hopperItems(below).count("kaleidoscope_ranching:cream"), 1, "cream");
  equal(hopperItems(below).count("kaleidoscope_ranching:skim_milk"), 1, "and the skim milk");
  equal(separator.permutation.getState("kaleidoscope_ranching:busy"), true, "and took the next bottle");
  const player = __newPlayer(at(3));
  hold(player, "kaleidoscope_ranching:cow_milk", 1);
  breakBlock(AUTO_STATION, separator);
  equal(dropsOf("kaleidoscope_ranching:goat_milk").length, 1, "breaking it mid-batch gives the milk back");
});

test("M8: the ice cream churn is instant and uses the flavour you carry", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const churn = stationAt("ice_cream_churn");
  player.inventory.setItem(0, new ItemStack("kaleidoscope_ranching:cream", 2));
  player.inventory.setItem(1, new ItemStack("minecraft:sugar", 2));
  player.inventory.setItem(2, new ItemStack("minecraft:ice", 2));
  player.inventory.setItem(3, new ItemStack("minecraft:sweet_berries", 1));
  use(STATION, churn, player);
  equal(player.inventory.count("kaleidoscope_ranching:berry_ice_cream"), 2, "berries carried: berry");
  use(STATION, churn, player);
  equal(player.inventory.count("kaleidoscope_ranching:vanilla_ice_cream"), 2, "no berries left: vanilla");
});

test("M8: custard needs eggs in hand; milk in hand still makes butter", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const churn = stationAt("butter_churn");
  player.inventory.setItem(0, new ItemStack("kaleidoscope_ranching:cow_milk", 3));
  player.inventory.setItem(1, new ItemStack("minecraft:egg", 2));
  player.inventory.setItem(2, new ItemStack("minecraft:sugar", 1));
  use(STATION, churn, player);
  __skipTime(600);
  use(STATION, churn, player);
  equal(player.inventory.count("kaleidoscope_ranching:butter"), 1, "butter");
  equal(player.inventory.count("minecraft:egg"), 2, "eggs untouched");
  player.selectedSlotIndex = 1;
  use(STATION, churn, player);
  __skipTime(300);
  use(STATION, churn, player);
  equal(player.inventory.count("kaleidoscope_ranching:custard"), 2, "custard");
});

test("M8: the milking rack milks its cow once a day into the container below", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = place("milking_rack", at(0), {});
  const above = hopperAt({ x: 0, y: 65, z: 0 });
  const below = hopperAt({ x: 0, y: 63, z: 0 });
  hopperItems(above).addItem(new ItemStack("minecraft:glass_bottle", 3));
  const bull = ranch("cow", 2, "male");
  bull.getComponent("minecraft:leashable").leashTo(player);
  MILKING_RACK.onPlayerInteract({ block: rack, player });
  __advance(1);
  refused(player, "no bulls");
  bull.getComponent("minecraft:leashable").unleash();
  const cow = ranch("cow", 2, "female");
  cow.getComponent("minecraft:leashable").leashTo(player);
  MILKING_RACK.onPlayerInteract({ block: rack, player });
  __advance(1);
  assert(!player.actionBar.some((m) => m?.translate?.endsWith("milking_rack.tied")), "tying shows no hint (core/feedback.js)");
  tickMilkingRack(rack);
  equal(hopperItems(below).count("kaleidoscope_ranching:cow_milk"), 1, "one bottle of milk below");
  assert(cow.hasComponent("minecraft:persistent"), "a cow milked by the rack stays");
  equal(hopperItems(above).count("minecraft:glass_bottle"), 2, "one empty bottle used");
  tickMilkingRack(rack);
  equal(hopperItems(below).count("kaleidoscope_ranching:cow_milk"), 1, "once a day");
  __skipTime(24000);
  tickMilkingRack(rack);
  equal(hopperItems(below).count("kaleidoscope_ranching:cow_milk"), 2, "again the next day");
  MILKING_RACK.onPlayerInteract({ block: rack, player });
  __advance(1);
  equal(cow.getComponent("minecraft:leashable").leashHolder, player, "handed back");
});

test("M8: a full-hearted pig in a forest roots up truffles; others do not", () => {
  clearWorld();
  __place(overworld, { x: 1, y: 63, z: 0 }, "minecraft:podzol");
  __place(overworld, { x: 3, y: 64, z: 0 }, "minecraft:oak_log");
  const pig = ranch("pig", 1, "female");
  care.setAffection(pig, 100);
  assert(rootForTruffle(pig, 0), "found one");
  equal(dropsOf("kaleidoscope_ranching:truffle").length, 1, "truffle on the ground");
  assert(!rootForTruffle(pig, 0), "once a day");
  const shy = ranch("pig", 1, "male", 0);
  care.setAffection(shy, 60);
  assert(!rootForTruffle(shy, 0), "not without full hearts");
});

test("audit: truffles need a tree, and a pumpkin or melon stem is none", () => {
  const digs = (plant) => {
    clearWorld();
    __place(overworld, { x: 1, y: 63, z: 0 }, "minecraft:grass_block");
    __place(overworld, { x: 3, y: 64, z: 0 }, `minecraft:${plant}`);
    const pig = ranch("pig", 1, "female");
    care.setAffection(pig, 100);
    return rootForTruffle(pig, 0);
  };
  for (const id of ["pumpkin_stem", "melon_stem", "stone"]) assert(!digs(id), `${id}: no tree`);
  for (const id of ["cherry_log", "stripped_oak_log", "birch_wood", "crimson_stem", "stripped_warped_stem"]) assert(digs(id), `${id}: a tree`);
});

test("a pig whose roll fails does not have the woods searched for it", () => {
  clearWorld();
  __place(overworld, { x: 1, y: 63, z: 0 }, "minecraft:podzol");
  const pig = ranch("pig", 1, "female");
  care.setAffection(pig, 100);
  let reads = 0;
  overworld.getBlock = function (location) {
    reads++;
    return Object.getPrototypeOf(this).getBlock.call(this, location);
  };
  try {
    assert(!rootForTruffle(pig, 0.99), "no truffle");
  } finally {
    delete overworld.getBlock;
  }
  assert(reads <= 2, `only the ground under it is read (${reads})`);
});

test("M8: the nursing bottle uses skim milk before whole milk", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const calf = ranch("cow", 1, "female");
  calf.triggerEvent("kaleidoscope_ranching:become_baby");
  player.inventory.setItem(1, new ItemStack("kaleidoscope_ranching:cow_milk", 1));
  player.inventory.setItem(2, new ItemStack("kaleidoscope_ranching:skim_milk", 1));
  hold(player, "kaleidoscope_ranching:nursing_bottle");
  __interact(player, calf);
  __advance(1);
  equal(player.inventory.count("kaleidoscope_ranching:skim_milk"), 0, "skim milk used");
  equal(player.inventory.count("kaleidoscope_ranching:cow_milk"), 1, "whole milk kept");
});

// --- 1.1 M9: leather, fluff, cloth, hatching and feed -------------------------------

const textiles = await import("../../packs/BP/scripts/systems/textiles.js");
const moultModule = await import("../../packs/BP/scripts/systems/moult.js");
const { tryMoult } = await import("../../packs/BP/scripts/systems/moult.js");
test("audit: a shorn alpaca rung for by the cowbell still grows its fleece back a day later", () => {
  clearWorld();
  const MOULT = moultModule;
  const alpaca = ranch("alpaca", 2, "female");
  alpaca.triggerEvent("kaleidoscope_ranching:shear");
  alpaca.triggerEvent("kaleidoscope_ranching:called");
  assert(alpaca.hasComponent("minecraft:is_sheared"), "shorn");
  MOULT.regrowFleece(alpaca);
  __skipTime(MOULT.FLEECE_REGROW_TICKS);
  equal(MOULT.regrowFleece(alpaca), true, "a day later the clock regrows it");
  assert(!alpaca.hasComponent("minecraft:is_sheared"), "fleece back");
});
const RUG = COMPONENTS["kaleidoscope_ranching:rug"];

test("M9: the tanning rack takes four rabbit hides, and oils leather with tallow", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = stationAt("tanning_rack");
  hold(player, "minecraft:rabbit_hide", 4);
  use(STATION, rack, player);
  __skipTime(24000);
  use(STATION, rack, player);
  equal(player.inventory.count("minecraft:leather"), 1, "leather from rabbit hide");
  player.inventory.setItem(5, new ItemStack("kaleidoscope_ranching:beef_tallow", 1));
  use(STATION, rack, player); // holding the leather in slot 0
  __skipTime(24000);
  use(STATION, rack, player);
  equal(player.inventory.count("kaleidoscope_ranching:oiled_leather"), 1, "oiled leather");
  equal(player.inventory.count("kaleidoscope_ranching:beef_tallow"), 0, "tallow used");
});

test("M9: the spinning wheel and the loom run from the container above into the one below", () => {
  clearWorld();
  const wheel = __place(overworld, { x: 0, y: 64, z: 0 }, "kaleidoscope_ranching:spinning_wheel", { "kaleidoscope_ranching:busy": false });
  const above = hopperAt({ x: 0, y: 65, z: 0 });
  const below = hopperAt({ x: 0, y: 63, z: 0 });
  hopperItems(above).addItem(new ItemStack("minecraft:red_wool", 1));
  hopperItems(above).addItem(new ItemStack("kaleidoscope_ranching:goat_cashmere", 2));
  tickAutoStation(wheel);
  __skipTime(12000);
  tickAutoStation(wheel);
  __skipTime(12000);
  tickAutoStation(wheel);
  equal(hopperItems(below).count("kaleidoscope_ranching:yarn"), 2, "wool → 2 yarn");
  equal(hopperItems(below).count("kaleidoscope_ranching:fine_yarn"), 2, "cashmere → 2 fine yarn");
  const loom = stationAt("weaving_loom", 5);
  const player = __newPlayer(at(5));
  hold(player, "kaleidoscope_ranching:fine_yarn", 2);
  use(AUTO_STATION, loom, player);
  __skipTime(12000);
  use(AUTO_STATION, loom, player);
  equal(player.inventory.count("kaleidoscope_ranching:plush_cloth"), 1, "the loom also works by hand");
});

test("M9: silage is concentrate for ruminants only; calcium feed for poultry only", () => {
  clearWorld();
  const barrel = __place(overworld, { x: 0, y: 64, z: 5 }, "kaleidoscope_ranching:silage_barrel", { "kaleidoscope_ranching:busy": false });
  hopperItems(hopperAt({ x: 0, y: 65, z: 5 })).addItem(new ItemStack("kaleidoscope_ranching:forage", 4));
  const out = hopperAt({ x: 0, y: 63, z: 5 });
  tickAutoStation(barrel);
  __skipTime(24000 * 3);
  tickAutoStation(barrel);
  equal(hopperItems(out).count("kaleidoscope_ranching:silage"), 4, "four silage after three days");
  const player = __newPlayer(at(0, -3));
  const trough = place("trough", at(0), { fill: 0, kind: 0 });
  hold(player, "kaleidoscope_ranching:silage", 1);
  troughComponent.onPlayerInteract({ block: trough, player, dimension: overworld });
  const cow = ranch("cow", 1, "female");
  const hen = ranch("chicken", 2, "female");
  runBlockClock();
  assert(care.isMarkedToday(cow, "fed"), "the cow ate silage");
  assert(!care.isMarkedToday(hen, "fed"), "the hen did not");
  clearWorld();
  const trough2 = place("trough", at(0), { fill: 0, kind: 0 });
  const p2 = __newPlayer(at(0, -3));
  hold(p2, "kaleidoscope_ranching:calcium_feed", 1);
  troughComponent.onPlayerInteract({ block: trough2, player: p2, dimension: overworld });
  const hen2 = ranch("chicken", 1, "female");
  const cow2 = ranch("cow", 2, "female");
  runBlockClock();
  assert(care.isMarkedToday(hen2, "fed"), "the hen ate calcium feed");
  assert(!care.isMarkedToday(cow2, "fed"), "the cow did not");
});

test("M9: well-kept ducks shed down once a day; goats and rabbits brush out fine fleece", () => {
  clearWorld();
  const duck = ranch("duck", 1, "female");
  care.setAffection(duck, 80);
  assert(tryMoult(duck, 0), "shed");
  equal(dropsOf("kaleidoscope_ranching:down").length, 1, "down on the ground");
  assert(!tryMoult(duck, 0), "once a day");
  const shy = ranch("goose", 2, "female");
  care.setAffection(shy, 40);
  assert(!tryMoult(shy, 0), "not below four hearts");
  const { SPECIES } = await_species;
  assert(SPECIES["kaleidoscope_ranching:goat"].brushDrops.some(([id]) => id === "kaleidoscope_ranching:goat_cashmere"), "goat cashmere");
  assert(SPECIES["kaleidoscope_ranching:rabbit"].brushDrops.some(([id]) => id === "kaleidoscope_ranching:rabbit_fur"), "rabbit fur");
});

test("M9: a hatched egg leaves an eggshell", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const nest = nestAt();
  NEST.onPlace({ block: nest, dimension: overworld });
  hold(player, "kaleidoscope_ranching:fertilized_chicken_egg", 2);
  use(NEST, nest, player);
  __skipTime(DAY);
  hold(player, "kaleidoscope_ranching:fertilized_chicken_egg", 1);
  use(NEST, nest, player);
  ranch("chicken", 1, "female");
  __skipTime(DAY);
  __advance(700);
  hold(player, "minecraft:stick", 1);
  use(NEST, nest, player);
  equal(player.inventory.count("kaleidoscope_ranching:eggshell"), 1, "one shell from the hatched egg");
});

// --- 1.1 Eggs show how far along they are (no text: see core/feedback.js) --------------------

/** [eggs, cracks, ready, candled] as the block shows them (systems/nest.js: how the eggs look). */
const eggLook = (block) => ["eggs", "cracks", "ready", "candled"].map((s) => block.permutation.getState(`kaleidoscope_ranching:${s}`));
const lamp = (block) => block.permutation.getState("kaleidoscope_ranching:busy");
const incubatorAt = (x = 0, z = 0) =>
  __place(overworld, { x, y: 64, z }, "kaleidoscope_ranching:incubator", { "kaleidoscope_ranching:eggs": 0, "kaleidoscope_ranching:busy": false });
const sameLook = (actual, expected, message) => equal(JSON.stringify(actual), JSON.stringify(expected), message);
const nestModule = await import("../../packs/BP/scripts/systems/nest.js");
const { CANDLE_GLOW_TICKS } = nestModule;

test("1.1: each egg in the nest box shows its own progress: plain, small cracks, big cracks", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const nest = nestAt();
  NEST.onPlace({ block: nest, dimension: overworld });
  hold(player, "kaleidoscope_ranching:fertilized_chicken_egg", 1);
  use(NEST, nest, player);
  sameLook(eggLook(nest), [1, 0, 0, 0], "a new egg is plain");
  __skipTime(DAY + 1200); // the first egg is just past half way (a chick takes two days)
  hold(player, "kaleidoscope_ranching:fertilized_chicken_egg", 1);
  use(NEST, nest, player);
  sameLook(eggLook(nest), [2, 1, 0, 0], "the older egg has small cracks, the new one is plain");
  __skipTime(DAY * 0.75);
  __advance(600); // a clock pass
  sameLook(eggLook(nest), [2, 1, 1, 0], "the older egg is about to hatch: big cracks; the newer still plain");
  __skipTime(DAY * 0.5);
  __advance(600);
  sameLook(eggLook(nest), [2, 2, 1, 0], "the older waits for a hen with big cracks; the newer has small cracks");
  noText(player, "no read-out");
});

test("audit: taking eggshells out of an incubator leaves the other eggs warming", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const incubator = incubatorAt();
  const due = world.getAbsoluteTime() + DAY;
  blockStore.setBlockData(incubator, { eggs: [{ egg: `${NS}:fertilized_chicken_egg`, species: "chicken", due }], shells: 2, at: world.getAbsoluteTime() });
  hold(player, "minecraft:stick");
  use(INCUBATOR, incubator, player);
  equal(player.inventory.count(`${NS}:eggshell`), 2, "both shells");
  const left = blockStore.getBlockData(incubator);
  equal(left.eggs.length, 1, "the egg stays in");
  equal(left.eggs[0].due, due, "with its progress");
  equal(left.shells, undefined, "no shells left");
  use(INCUBATOR, incubator, player);
  refused(player, "eggs come out to an empty hand only");
  equal(blockStore.getBlockData(incubator).eggs.length, 1, "still in");
  player.inventory.setItem(player.selectedSlotIndex, undefined);
  use(INCUBATOR, incubator, player);
  equal(player.inventory.count(`${NS}:fertilized_chicken_egg`), 1, "an empty hand takes it");
});

test("1.1: a cold incubator pauses with its lamp off; warm again, the eggs go on where they were", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const incubator = incubatorAt();
  INCUBATOR.onPlace({ block: incubator, dimension: overworld });
  hold(player, "kaleidoscope_ranching:fertilized_chicken_egg", 1);
  use(INCUBATOR, incubator, player);
  equal(lamp(incubator), false, "cold: lamp off");
  __advance(DAY);
  sameLook(eggLook(incubator), [1, 0, 0, false], "a day in the cold: still plain");
  const fire = { x: 0, y: 63, z: 0 };
  __place(overworld, fire, "minecraft:campfire");
  __advance(600);
  equal(lamp(incubator), true, "heat under it: lamp on");
  __advance(DAY * 1.1);
  sameLook(eggLook(incubator), [1, 1, 0, false], "warm for a day: small cracks");
  __place(overworld, fire, "minecraft:air");
  __advance(600);
  equal(lamp(incubator), false, "heat gone: lamp off");
  __advance(DAY * 2);
  sameLook(eggLook(incubator), [1, 1, 0, false], "paused: no further along");
  equal(overworld.getEntities({ type: "kaleidoscope_ranching:chicken" }).length, 0, "nothing hatched in the cold");
  __place(overworld, fire, "minecraft:campfire");
  __advance(DAY * 0.8);
  sameLook(eggLook(incubator), [1, 1, 1, false], "warm again: big cracks before it hatches");
  noText(player, "no read-out");
});

test("audit: a cold incubator in an unloaded chunk does not count down while away", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const incubator = incubatorAt();
  INCUBATOR.onPlace({ block: incubator, dimension: overworld });
  hold(player, "kaleidoscope_ranching:fertilized_chicken_egg", 1);
  use(INCUBATOR, incubator, player);
  nestModule.settleIncubator(incubator);
  __skipTime(DAY * 10); // the chunk unloaded: no clock passes
  nestModule.settleIncubator(incubator, 600); // back: the clock's first visit, still cold
  __place(overworld, { x: 0, y: 63, z: 0 }, "minecraft:campfire");
  nestModule.settleIncubator(incubator, 600);
  equal(overworld.getEntities({ type: "kaleidoscope_ranching:chicken" }).length, 0, "the cold days away did not count");
  sameLook(eggLook(incubator), [1, 0, 0, false], "still a fresh egg");
});

test("1.1: the candler lights the eggs for a few seconds and puts no text on screen", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const nest = nestAt();
  NEST.onPlace({ block: nest, dimension: overworld });
  hold(player, "kaleidoscope_ranching:egg_candler", 1);
  __click(player, nest);
  sameLook(eggLook(nest), [0, 0, 0, 0], "an empty nest: nothing to light");
  blockStore.setBlockData(nest, { eggs: { "minecraft:egg": 2 }, hatching: [] });
  hold(player, "kaleidoscope_ranching:fertilized_chicken_egg", 1);
  use(NEST, nest, player);
  hold(player, "kaleidoscope_ranching:egg_candler", 1);
  __click(player, nest);
  sameLook(eggLook(nest), [3, 0, 0, 1], "the brooded egg glows; the two stored eggs do not");
  __advance(CANDLE_GLOW_TICKS / 2);
  equal(eggLook(nest)[3], 1, "still glowing");
  __advance(CANDLE_GLOW_TICKS);
  equal(eggLook(nest)[3], 0, "the glow has gone");

  const incubator = incubatorAt(4);
  INCUBATOR.onPlace({ block: incubator, dimension: overworld });
  hold(player, "kaleidoscope_ranching:fertilized_duck_egg", 2);
  use(INCUBATOR, incubator, player);
  use(INCUBATOR, incubator, player);
  hold(player, "kaleidoscope_ranching:egg_candler", 1);
  __click(player, incubator);
  sameLook(eggLook(incubator), [2, 0, 0, true], "the incubator's eggs glow");
  __advance(CANDLE_GLOW_TICKS + 1);
  equal(eggLook(incubator)[3], false, "and stop");
  noText(player, "the candler used to print how many eggs and how long");
});

test("1.1: a glow left on when its chunk unloaded clears on the clock's next visit", () => {
  clearWorld();
  const incubator = __place(overworld, { x: 0, y: 64, z: 0 }, "kaleidoscope_ranching:incubator", {
    "kaleidoscope_ranching:eggs": 1, "kaleidoscope_ranching:busy": false, "kaleidoscope_ranching:candled": true,
  });
  INCUBATOR.onPlace({ block: incubator, dimension: overworld });
  const now = world.getAbsoluteTime();
  const egg = { egg: "kaleidoscope_ranching:fertilized_chicken_egg", species: "kaleidoscope_ranching:chicken", due: now + DAY };
  blockStore.setBlockData(incubator, { eggs: [egg], candled: now - DAY }); // its timeout never ran
  const nest = __place(overworld, { x: 3, y: 64, z: 0 }, "kaleidoscope_ranching:nest_box", { "kaleidoscope_ranching:eggs": 1, "kaleidoscope_ranching:candled": 1 });
  NEST.onPlace({ block: nest, dimension: overworld });
  blockStore.setBlockData(nest, { eggs: {}, hatching: [{ ...egg }], candled: now + DAY * 3 }); // stamped before the time was set back
  runBlockClock();
  equal(eggLook(incubator)[3], false, "incubator no longer glows");
  equal(eggLook(nest)[3], 0, "nest box no longer glows");
});

test("1.1: eggs already incubating in a saved world show their stage once the world loads", () => {
  clearWorld();
  const incubator = incubatorAt(); // a block saved before the stages existed: only eggs and busy
  INCUBATOR.onPlace({ block: incubator, dimension: overworld });
  __place(overworld, { x: 0, y: 63, z: 0 }, "minecraft:campfire");
  const now = world.getAbsoluteTime();
  blockStore.setBlockData(incubator, { eggs: [
    { egg: "kaleidoscope_ranching:fertilized_chicken_egg", species: "kaleidoscope_ranching:chicken", due: now + DAY * 2 - 2000 },
    { egg: "kaleidoscope_ranching:fertilized_chicken_egg", species: "kaleidoscope_ranching:chicken", due: now + 2000 },
    { egg: "kaleidoscope_ranching:fertilized_chicken_egg", species: "kaleidoscope_ranching:chicken", due: now + DAY * 0.8 },
  ] });
  runBlockClock();
  sameLook(eggLook(incubator), [3, 2, 1, false], "one about to hatch, one past half way, one just laid");
  equal(lamp(incubator), true, "warm: lamp on");
});

test("1.1: using the candler on a nest box or incubator lights the eggs and never takes them out", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const candle = (block) => {
    hold(player, "kaleidoscope_ranching:egg_candler", 1);
    __click(player, block);
  };
  const incubator = incubatorAt();
  INCUBATOR.onPlace({ block: incubator, dimension: overworld });
  hold(player, "kaleidoscope_ranching:fertilized_chicken_egg", 2);
  use(INCUBATOR, incubator, player);
  use(INCUBATOR, incubator, player);
  candle(incubator);
  sameLook(eggLook(incubator), [2, 0, 0, true], "both eggs stay, and glow");
  equal(blockStore.getBlockData(incubator).eggs.length, 2, "still brooding two");
  equal(player.inventory.count("kaleidoscope_ranching:fertilized_chicken_egg"), 0, "none handed back");

  const nest = nestAt(4);
  NEST.onPlace({ block: nest, dimension: overworld });
  blockStore.setBlockData(nest, { eggs: { "minecraft:egg": 2 }, hatching: [] });
  hold(player, "kaleidoscope_ranching:fertilized_chicken_egg", 1);
  use(NEST, nest, player);
  candle(nest);
  sameLook(eggLook(nest), [3, 0, 0, 1], "stored and brooded eggs stay; the brooded one glows");
  equal(player.inventory.count("minecraft:egg"), 0, "stored eggs not collected");
  noText(player, "nothing said");
});

test("1.1: a glow ends with the last brooded egg and does not light the next one", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const incubator = incubatorAt();
  INCUBATOR.onPlace({ block: incubator, dimension: overworld });
  hold(player, "kaleidoscope_ranching:fertilized_chicken_egg", 1);
  use(INCUBATOR, incubator, player);
  hold(player, "kaleidoscope_ranching:egg_candler", 1);
  __click(player, incubator);
  player.inventory.setItem(player.selectedSlotIndex, undefined);
  use(INCUBATOR, incubator, player); // takes the egg out
  equal(blockStore.getBlockData(incubator).candled, undefined, "no glow kept without eggs");
  hold(player, "kaleidoscope_ranching:fertilized_chicken_egg", 1);
  use(INCUBATOR, incubator, player);
  equal(eggLook(incubator)[3], false, "a new egg does not glow");
});

test("1.1: a settled nest box or incubator is not redrawn when it already looks right", () => {
  clearWorld();
  const { settleNest, settleIncubator } = nestModule;
  const nest = nestAt();
  const incubator = incubatorAt(3);
  settleNest(nest);
  settleIncubator(incubator);
  const proto = Object.getPrototypeOf(nest);
  const original = proto.setPermutation;
  let calls = 0;
  proto.setPermutation = function (permutation) {
    calls++;
    return original.call(this, permutation);
  };
  try {
    settleNest(nest);
    settleIncubator(incubator);
  } finally {
    proto.setPermutation = original;
  }
  equal(calls, 0, "no setPermutation when nothing changed");
});

// ## The generated block files' Molang, evaluated for every state combination: each egg slot shows
// ## exactly the look its states mean, and the light matches the lamp and the glow.
/** A small Molang evaluator: q.block_state('x'), numbers, true/false, == != < <= > >=, !, &&, ||, (). */
function eggMolang(text) {
  const tokens = String(text).match(/q(?:uery)?\.block_state\('[^']*'\)|\d+(?:\.\d+)?|true|false|&&|\|\||[=!<>]=|[()!<>]|\S/g);
  let at = 0;
  const peek = () => tokens[at];
  const take = (want) => {
    const token = tokens[at++];
    if (want && token !== want) throw new Error(`Molang "${text}": expected ${want}, got ${token}`);
    return token;
  };
  const OPS = { "==": (a, b) => a == b, "!=": (a, b) => a != b, "<": (a, b) => a < b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, ">=": (a, b) => a >= b };
  const value = () => {
    const token = take();
    if (token === "(") {
      const inner = or();
      take(")");
      return inner;
    }
    if (token === "!") {
      const inner = value();
      return (s) => !inner(s);
    }
    if (token === "true" || token === "false") return () => token === "true";
    if (/^\d/.test(token)) return () => Number(token);
    const state = token?.match(/block_state\('([^']*)'\)/)?.[1];
    if (!state) throw new Error(`Molang "${text}": unexpected ${token}`);
    return (s) => s[state];
  };
  const compare = () => {
    const left = value();
    if (!(peek() in OPS)) return left;
    const op = OPS[take()];
    const right = value();
    return (s) => op(left(s), right(s));
  };
  const and = () => {
    let left = compare();
    while (peek() === "&&") {
      take();
      const a = left, b = compare();
      left = (s) => !!a(s) && !!b(s);
    }
    return left;
  };
  function or() {
    let left = and();
    while (peek() === "||") {
      take();
      const a = left, b = and();
      left = (s) => !!a(s) || !!b(s);
    }
    return left;
  }
  const expression = or();
  if (at !== tokens.length) throw new Error(`Molang "${text}": left over ${tokens.slice(at).join(" ")}`);
  return (s) => !!expression(s);
}
function stateCombos(states) {
  return Object.entries(states).reduce(
    (all, [name, values]) => all.flatMap((combo) => values.map((value) => ({ ...combo, [name]: value }))),
    [{}]
  );
}
const eggBlockFile = (id) => JSON.parse(readFileSync(new URL(`../../packs/BP/blocks/r_${id}.json`, import.meta.url), "utf8"))["minecraft:block"];

test("1.1: the generated egg bones show one look per egg, the one its states mean, and the right light", () => {
  for (const id of ["nest_box", "incubator"]) {
    const block = eggBlockFile(id);
    const rules = Object.fromEntries(Object.entries(block.components["minecraft:geometry"].bone_visibility).map(([bone, rule]) => [bone, eggMolang(rule)]));
    const lights = block.permutations
      .filter((p) => p.components["minecraft:light_emission"] !== undefined)
      .map((p) => [eggMolang(p.condition), p.components["minecraft:light_emission"]]);
    const LOOKS = ["", "_crack", "_hatch", "_lit_0", "_lit_1", "_lit_2"];
    const eggBones = Object.keys(rules).filter((bone) => bone.startsWith("egg_")).sort();
    const expected = [1, 2, 3, 4].flatMap((n) => LOOKS.map((suffix) => `egg_${n}${suffix}`)).sort();
    equal(JSON.stringify(eggBones), JSON.stringify(expected), `${id}: the egg bones are the six looks per slot`);
    const all = stateCombos(block.description.states);
    equal(all.length, id === "nest_box" ? 625 : 500, `${id} state combinations`);
    for (const s of all) {
      const eggs = s[`${NS}:eggs`], cracks = s[`${NS}:cracks`], ready = s[`${NS}:ready`], candled = s[`${NS}:candled`];
      const valid = ready <= cracks && cracks <= eggs && (typeof candled === "boolean" || candled <= eggs);
      const where = `${id} ${JSON.stringify(s)}`;
      for (let n = 1; n <= 4; n++) {
        const lit = typeof candled === "boolean" ? candled && eggs >= n : candled >= n;
        // one look per egg: plain, cracked, hatching, or candled at its stage (the chick's shadow
        // is painted on the lit shell, small / medium / large)
        const looks = LOOKS.filter((suffix) => rules[`egg_${n}${suffix}`](s));
        const stage = ready >= n ? 2 : cracks >= n ? 1 : 0;
        if (n <= eggs) {
          const want = lit ? `_lit_${stage}` : ["", "_crack", "_hatch"][stage];
          equal(JSON.stringify(looks), JSON.stringify([want]), `${where} slot ${n} look`);
        } else if (valid) {
          equal(looks.length, 0, `${where} slot ${n} is empty`);
        }
      }
      let light = 0;
      for (const [when, level] of lights) if (when(s)) light = level;
      const glowing = typeof candled === "boolean" ? candled : candled > 0;
      equal(light, glowing ? 10 : s[`${NS}:busy`] ? 7 : 0, `${where} light`);
    }
  }
});

test("M9: the lasso leads a ranch animal; the duster clears a patch of cobweb; dye colours a rug", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cow = ranch("cow", 5, "female");
  hold(player, "kaleidoscope_ranching:lasso", 1);
  assert(textiles.lassoAnimal(player, cow), "lassoed");
  equal(cow.getComponent("minecraft:leashable").leashHolder, player, "on the player's lead");
  for (const [x, z] of [[0, 3], [1, 3], [-1, 4], [5, 5]]) __place(overworld, { x, y: 64, z }, "minecraft:web");
  hold(player, "kaleidoscope_ranching:feather_duster", 1);
  equal(textiles.dust(player, overworld.getBlock({ x: 0, y: 64, z: 3 })), 3, "the 3 × 3 patch, not the far one");
  equal(overworld.getBlock({ x: 5, y: 64, z: 5 }).typeId, "minecraft:web", "far web stays");
  const rug = __place(overworld, { x: 0, y: 64, z: 8 }, "kaleidoscope_ranching:rug", { "kaleidoscope_ranching:color": "white" });
  hold(player, "minecraft:red_dye", 2);
  RUG.onPlayerInteract({ block: rug, player });
  equal(rug.permutation.getState("kaleidoscope_ranching:color"), "red", "dyed red");
  equal(player.inventory.count("minecraft:red_dye"), 1, "one dye used");
  equal(overworld.sounds.at(-1).id, "sign.dye.use", "a sound the game has");
});

test("M9: a leather apron sometimes spares the blade", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = rackAt();
  player.inventory.setItem(0, carcassFrom("cow", "female"));
  use(RACK, rack, player);
  player.getComponent("minecraft:equippable").setEquipment("Chest", new ItemStack("kaleidoscope_ranching:leather_apron", 1));
  const random = Math.random;
  Math.random = () => 0; // every roll saves
  try {
    hold(player, "minecraft:iron_sword");
    use(RACK, rack, player);
  } finally {
    Math.random = random;
  }
  const wear = () => player.inventory.getItem(player.selectedSlotIndex).getComponent("minecraft:durability").damage;
  equal(wear(), 0, "no wear with the apron");
  player.getComponent("minecraft:equippable").setEquipment("Chest", undefined);
  use(RACK, rack, player);
  equal(wear(), 1, "without it the stroke costs durability");
});

// --- 1.1 M10: work animals, management and the night routine -----------------------

const sleep = await import("../../packs/BP/scripts/systems/sleep.js");
const work = await import("../../packs/BP/scripts/systems/workAnimals.js");
const PEN_GATE = COMPONENTS["kaleidoscope_ranching:pen_gate"];
const PEN_GATE_TOP = COMPONENTS["kaleidoscope_ranching:pen_gate_top"];
const asleep = (animal) => animal.getProperty("kaleidoscope_ranching:sleeping") === true;

test("M10: animals lie down at night, stay up on a lead, and get up at dawn", () => {
  clearWorld();
  const player = __newPlayer(at(0, -10));
  const cow = ranch("cow", 2, "female");
  const led = ranch("sheep", 4, "female", -5); // a lead reaches 10 blocks
  led.getComponent("minecraft:leashable").leashTo(player);
  toTimeOfDay(14000);
  sleep.settleSleep();
  assert(asleep(cow), "the cow sleeps");
  assert(cow.hasComponent("minecraft:movement") && cow.getComponent("minecraft:movement").value === 0, "and stops moving");
  assert(!asleep(led), "not while led");
  toTimeOfDay(23100);
  sleep.settleSleep();
  __advance(sleep.WAKE_SPREAD + 1);
  assert(!asleep(cow), "up at dawn");
});

test("M10: a hurt or pushed animal wakes and lies down again after a quiet while", () => {
  clearWorld();
  const player = __newPlayer(at(0, -10));
  const cow = ranch("cow", 2, "female");
  toTimeOfDay(15000);
  sleep.settleSleep();
  world.afterEvents.entityHurt.fire({ hurtEntity: cow, damage: 1 });
  assert(!asleep(cow), "hurt wakes it");
  sleep.settleSleep();
  assert(!asleep(cow), "not straight back to sleep");
  __advance(sleep.RESLEEP_TICKS + 1);
  sleep.settleSleep();
  assert(asleep(cow), "asleep again after the quiet");
  player.location = { ...cow.location };
  sleep.checkSleepers();
  assert(!asleep(cow), "pushed by the player");
});

test("M10: animals called by the bell or driven by the horn stay up for it, and so does a ridden pig", () => {
  for (const [call, quiet] of [["cowbell", 1200], ["horn", 600]]) {
    clearWorld();
    const player = __newPlayer(at(0, -10));
    const sleeping = ranch("cow", 2, "female");
    toTimeOfDay(15000);
    sleep.settleSleep();
    const awake = ranch("cow", 4, "female");
    if (call === "horn") work.blowHorn(player);
    else COWBELL.onUse({ source: player });
    __advance(1);
    equal(sleep.CALL_QUIET[call], quiet, `${call}: as long as it lasts`);
    __advance(quiet - 10);
    sleep.settleSleep();
    assert(!asleep(sleeping) && !asleep(awake), `${call}: both still up, the woken one and the one that was awake`);
    __advance(10);
    sleep.settleSleep();
    assert(asleep(sleeping) && asleep(awake), `${call}: then they lie down`);
    // Woken by something else after that, the usual short quiet counts again.
    world.afterEvents.entityHurt.fire({ hurtEntity: sleeping, damage: 1 });
    __advance(sleep.RESLEEP_TICKS + 1);
    sleep.settleSleep();
    assert(asleep(sleeping), "asleep again after a hurt");
  }
  clearWorld();
  const rider = __newPlayer(at(0, -10));
  const pig = ranch("pig", 2, "female");
  pig.triggerEvent("kaleidoscope_ranching:on_saddled");
  pig.riders = [rider];
  toTimeOfDay(15000);
  sleep.settleSleep();
  assert(!asleep(pig), "not under a rider");
  pig.riders = [];
  sleep.settleSleep();
  assert(asleep(pig), "once the rider is off");
  pig.riders = [rider];
  sleep.checkSleepers();
  assert(!asleep(pig), "getting on wakes it");
});

test("M10: a sleeping herd is looked at in shares, every animal once a second, whatever tick it starts on", () => {
  for (const offset of [0, 1, 2, 3]) {
    clearWorld();
    __newPlayer(at(0, -10));
    const herd = Array.from({ length: 23 }, (_, i) => ranch("cow", i, "female"));
    toTimeOfDay(15000);
    sleep.settleSleep();
    __advance(40 + offset); // the sleepers of other tests are forgotten by then
    let inTick = 0;
    let most = 0;
    const looked = new Map();
    overworld.getEntities = function (query) {
      if (query?.families?.includes("monster")) {
        inTick++;
        looked.set(query.location.x, (looked.get(query.location.x) ?? 0) + 1);
      }
      return Object.getPrototypeOf(this).getEntities.call(this, query);
    };
    try {
      for (let i = 0; i < 20; i++) {
        inTick = 0;
        __advance(1);
        most = Math.max(most, inTick);
      }
    } finally {
      delete overworld.getEntities;
    }
    equal(looked.size, herd.length, "every sleeper looked at within a second");
    assert([...looked.values()].every((n) => n === 1), "and only once");
    equal(most, 5, "a fifth of them at a time");
    const zombie = overworld.__spawnVanilla("minecraft:zombie", at(11), { "minecraft:type_family": { family: ["zombie", "monster", "mob"] } });
    __advance(20);
    assert(!asleep(herd[11]), "a zombie among them wakes them within a second");
    zombie.remove();
  }
});

test("audit: a dead buffalo drops its harness, plough and blanket, and leaves the plough list", () => {
  clearWorld();
  const buffalo = ranch("buffalo", 2, "female");
  buffalo.setDynamicProperty("kaleidoscope_ranching:harnessed", true);
  buffalo.setDynamicProperty("kaleidoscope_ranching:ploughing", true);
  buffalo.setDynamicProperty("kaleidoscope_ranching:blanket", true);
  world.setDynamicProperty("kaleidoscope_ranching:ploughing_buffalo", JSON.stringify([buffalo.id]));
  buffalo.kill();
  for (const item of ["harness", "plough", "animal_blanket"]) equal(dropsOf(`${NS}:${item}`).length, 1, `${item} dropped`);
  equal(world.getDynamicProperty("kaleidoscope_ranching:ploughing_buffalo"), "[]", "no longer ploughing");
});

test("audit: sleep survives a reload: an old wake stamp is stale, a cow asleep before it is watched again", () => {
  clearWorld();
  const player = __newPlayer(at(0, -10));
  const cow = ranch("cow", 2, "female");
  toTimeOfDay(15000);
  cow.setDynamicProperty("kaleidoscope_ranching:woke_at", world.getAbsoluteTime() + 1_000_000);
  sleep.settleSleep();
  assert(asleep(cow), "a stamp from the future does not keep it awake for ever");
  // As after a reload: asleep, but not yet in the watched set.
  const sheep = ranch("sheep", 4, "female");
  sheep.triggerEvent("kaleidoscope_ranching:fall_asleep");
  sleep.settleSleep();
  player.location = { ...sheep.location };
  sleep.checkSleepers();
  assert(!asleep(sheep), "pushed by the player, it wakes");
});

test("M10: sheltered by a hay rack the cow sleeps well; out in the snow it is cold, unless blanketed or a yak", () => {
  clearWorld();
  __newPlayer(at(0, -10));
  const cosy = ranch("cow", 2, "female");
  __place(overworld, { x: 2, y: 67, z: 0 }, "minecraft:oak_planks");
  place("hay_rack", at(3), { hay: 0 });
  care.setAffection(cosy, 40);
  const cold = ranch("cow", 10, "female");
  __place(overworld, { x: 11, y: 64, z: 0 }, "minecraft:snow_layer");
  care.setAffection(cold, 40);
  const warm = ranch("sheep", 12, "female", 2);
  __place(overworld, { x: 12, y: 64, z: 3 }, "minecraft:snow_layer");
  warm.setDynamicProperty(sleep.BLANKET, true);
  care.setAffection(warm, 40);
  const yak = ranch("yak", 14, "female");
  __place(overworld, { x: 14, y: 64, z: 1 }, "minecraft:snow_layer");
  care.setAffection(yak, 40);
  toTimeOfDay(14000);
  sleep.settleSleep();
  equal(care.getAffection(cosy), 40 + sleep.SLEPT_WELL_POINTS, "slept well");
  equal(care.getAffection(cold), 40 - sleep.COLD_NIGHT_POINTS, "a cold night");
  equal(care.getAffection(warm), 40, "the blanket keeps it warm");
  equal(care.getAffection(yak), 40, "yaks do not feel the cold");
  sleep.settleSleep();
  equal(care.getAffection(cosy), 40 + sleep.SLEPT_WELL_POINTS, "once a night");
});

test("M10: milking a sleeping cow wakes her, unless you wear gloves", () => {
  clearWorld();
  const player = __newPlayer(at(0, -10));
  toTimeOfDay(14000);
  const day = Math.floor(world.getAbsoluteTime() / 24000);
  const cows = [ranch("cow", 2, "female"), ranch("cow", 4, "female")];
  for (const cow of cows) {
    care.setAffection(cow, 60);
    careFor(cow, 3);
  }
  sleep.settleSleep();
  player.inventory.setItem(1, new ItemStack("minecraft:glass_bottle", 2));
  hold(player, "kaleidoscope_ranching:milking_pail");
  __interact(player, cows[0]);
  __advance(1);
  equal(player.inventory.count("kaleidoscope_ranching:cow_milk"), 1, "a bottle of milk");
  assert(!asleep(cows[0]), "she woke");
  player.getComponent("minecraft:equippable").setEquipment("Offhand", new ItemStack("kaleidoscope_ranching:leather_gloves", 1));
  hold(player, "kaleidoscope_ranching:milking_pail");
  __interact(player, cows[1]);
  __advance(1);
  equal(player.inventory.count("kaleidoscope_ranching:cow_milk"), 2, "gloves: milked too");
  assert(asleep(cows[1]), "and she sleeps on");
  void day;
});

test("M10: the routine can be switched off", () => {
  clearWorld();
  __newPlayer(at(0, -10));
  const cow = ranch("cow", 2, "female");
  toTimeOfDay(14000);
  system.afterEvents.scriptEventReceive.fire({ id: "kaleidoscope_ranching:config", message: "sleep off", sourceType: "Server" });
  sleep.settleSleep();
  assert(!asleep(cow), "nobody sleeps");
  system.afterEvents.scriptEventReceive.fire({ id: "kaleidoscope_ranching:config", message: "sleep on", sourceType: "Server" });
  sleep.settleSleep();
  assert(asleep(cow), "back on");
});

test("M10: a harnessed buffalo with a plough tills three blocks wide while led", () => {
  clearWorld();
  toTimeOfDay(6000);
  const player = __newPlayer(at(0, -6));
  const buffalo = ranch("buffalo", 0, "female");
  care.setAffection(buffalo, 40);
  hold(player, "kaleidoscope_ranching:harness", 1);
  __interact(player, buffalo);
  __advance(1);
  refused(player, "needs three hearts");
  care.setAffection(buffalo, 60);
  hold(player, "kaleidoscope_ranching:plough", 1);
  __interact(player, buffalo);
  __advance(1);
  refused(player, "harness first");
  hold(player, "kaleidoscope_ranching:harness", 1);
  __interact(player, buffalo);
  __advance(1);
  hold(player, "kaleidoscope_ranching:plough", 1);
  __interact(player, buffalo);
  __advance(1);
  assert(buffalo.getDynamicProperty(work.PLOUGHING), "plough on");
  for (const x of [-1, 0, 1]) __place(overworld, { x, y: 63, z: 0 }, "minecraft:grass_block");
  equal(work.plough(buffalo), 0, "not without a lead");
  buffalo.getComponent("minecraft:leashable").leashTo(player);
  buffalo.viewDirection = { x: 0, y: 0, z: 1 };
  equal(work.plough(buffalo), 3, "three blocks wide");
  equal(overworld.getBlock({ x: 1, y: 63, z: 0 }).typeId, "minecraft:farmland", "farmland");
});

test("M10: the plough also works from a dirt path and from ploughed ground, which are a little lower", () => {
  clearWorld();
  const player = __newPlayer(at(0, -6));
  const buffalo = ranch("buffalo", 0, "female");
  buffalo.getComponent("minecraft:leashable").leashTo(player);
  buffalo.viewDirection = { x: 0, y: 0, z: 1 };
  const row = (middle, y) => {
    for (const x of [-1, 0, 1]) __place(overworld, { x, y: 63, z: 0 }, x ? "minecraft:grass_block" : middle);
    buffalo.location = { x: 0, y, z: 0 };
    return work.plough(buffalo);
  };
  equal(row("minecraft:grass_path", 63.9375), 3, "on a path");
  equal(row("minecraft:farmland", 63.9375), 2, "back on farmland: the grass beside it");
  equal(row("minecraft:grass_block", 64), 3, "on grass, as before");
  equal(row("minecraft:grass_block", 64.4), 3, "and in the middle of a hop, as before");
});

test("M10: a sheepdog drives the animals to the rally point when the horn is blown", () => {
  clearWorld();
  toTimeOfDay(6000);
  const player = __newPlayer(at(0, -6));
  const wolf = overworld.spawnEntity("minecraft:wolf", at(8));
  hold(player, "kaleidoscope_ranching:herding_horn", 1);
  __interact(player, wolf);
  __advance(1);
  refused(player, "an untamed wolf will not do");
  wolf.tamedTo = player.id;
  __interact(player, wolf);
  __advance(1);
  equal(wolf.getDynamicProperty(work.SHEEPDOG_OF), player.id, "a sheepdog now");
  const post = place("hitching_post", at(0), {});
  work.setRally(player, post);
  const stray = [ranch("sheep", 12, "female"), ranch("goat", 14, "male", 3)];
  work.blowHorn(player);
  let left = 0;
  for (let i = 0; i < 200 && (left = work.herdStep(player)) > 0; i++);
  for (const animal of stray) {
    const d = Math.hypot(animal.location.x - 0.5, animal.location.z - 0.5);
    assert(d <= work.RALLY_RADIUS + 0.5, `${animal.typeId} brought within the rally radius`);
  }
  assert(!player.actionBar.some((m) => m?.translate?.endsWith("horn.done")), "no herd read-out (core/feedback.js)");
});

test("1.2.1: the sheepdog barks when the herd is in; out of time with a stray outside, the horn's owner hears a no", () => {
  clearWorld();
  toTimeOfDay(6000);
  const player = __newPlayer(at(0, -6));
  const wolf = overworld.spawnEntity("minecraft:wolf", at(8));
  wolf.setDynamicProperty(work.SHEEPDOG_OF, player.id);
  work.setRally(player, place("hitching_post", at(0), {}));
  const barks = () => overworld.sounds.filter((s) => s.id === "mob.wolf.bark").length;
  const sheep = ranch("sheep", 12, "female");
  work.blowHorn(player);
  sheep.applyImpulse = () => {}; // stuck behind a fence
  __advance(work.HERD_TICKS + 20);
  equal(barks(), 0, "no happy bark");
  equal(player.sounds.filter((id) => id === "note.bass").length, 1, "a no instead");
  equal(work.herdStep(player), -1, "and the drive is over");
  sheep.location = at(1);
  work.blowHorn(player);
  __advance(20);
  equal(barks(), 1, "herd in: the bark");
});

test("M10: the pen gate opens for a player close by and shuts behind them", () => {
  clearWorld();
  const gate = __place(overworld, { x: 0, y: 64, z: 0 }, "kaleidoscope_ranching:pen_gate", { "kaleidoscope_ranching:open": false });
  PEN_GATE.onPlace({ block: gate });
  const top = overworld.getBlock({ x: 0, y: 65, z: 0 });
  equal(top.typeId, "kaleidoscope_ranching:pen_gate_top", "the top half is placed");
  const player = __newPlayer(at(10));
  work.tendGates();
  equal(gate.permutation.getState("kaleidoscope_ranching:open"), false, "shut while nobody is near");
  player.location = { x: 1.5, y: 64, z: 0.5 };
  work.tendGates();
  equal(gate.permutation.getState("kaleidoscope_ranching:open"), true, "opens for the player");
  equal(overworld.getBlock({ x: 0, y: 65, z: 0 }).permutation.getState("kaleidoscope_ranching:open"), true, "top opens too");
  player.location = { x: 9, y: 64, z: 0 };
  work.tendGates();
  equal(gate.permutation.getState("kaleidoscope_ranching:open"), false, "shuts behind them");
  PEN_GATE_TOP.onPlayerBreak({ block: overworld.getBlock({ x: 0, y: 65, z: 0 }) });
  equal(overworld.getBlock({ x: 0, y: 64, z: 0 }).typeId, "minecraft:air", "breaking the top takes the gate");
  equal(dropsOf("kaleidoscope_ranching:pen_gate").length, 1, "and drops it once");
});

test("1.2.1: the pen gate is heard opening and shutting, once each", () => {
  clearWorld();
  work.tendGates(); // shuts what the test before left open
  const gate = __place(overworld, { x: 0, y: 64, z: 0 }, "kaleidoscope_ranching:pen_gate", { "kaleidoscope_ranching:open": false });
  PEN_GATE.onPlace({ block: gate });
  const player = __newPlayer({ x: 1.5, y: 64, z: 0.5 });
  const heard = () => overworld.sounds.map((s) => s.id).join();
  overworld.sounds = [];
  for (let i = 0; i < 3; i++) work.tendGates();
  equal(heard(), "open.fence_gate", "opens");
  overworld.sounds = [];
  player.location = { x: 9, y: 64, z: 0 };
  for (let i = 0; i < 3; i++) work.tendGates();
  equal(heard(), "close.fence_gate", "shuts");
});

test("1.2.1: no half of a pen gate is left over, blown up or broken; the gate drops once, in creative never", () => {
  const AIR = "minecraft:air";
  const lower = () => overworld.getBlock({ x: 0, y: 64, z: 0 });
  const upper = () => overworld.getBlock({ x: 0, y: 65, z: 0 });
  const build = () => {
    clearWorld();
    const gate = __place(overworld, { x: 0, y: 64, z: 0 }, "kaleidoscope_ranching:pen_gate", { "kaleidoscope_ranching:open": false });
    PEN_GATE.onPlace({ block: gate });
  };
  const gone = (drops, why) => {
    __advance(2);
    equal(`${lower().typeId},${upper().typeId}`, `${AIR},${AIR}`, `${why}: nothing left`);
    equal(dropsOf("kaleidoscope_ranching:pen_gate").length, drops, `${why}: gates dropped here`);
  };
  build();
  PEN_GATE.onBreak({ block: lower() });
  PEN_GATE_TOP.onBreak({ block: upper() });
  __advance(2);
  equal(upper().typeId, "kaleidoscope_ranching:pen_gate_top", "a state step is no break");
  lower().setType(AIR);
  PEN_GATE.onBreak({ block: lower() });
  PEN_GATE_TOP.onBreak({ block: upper() }); // the game reports the upper half removed as well
  gone(0, "lower half blown up (it drops itself)");
  build();
  upper().setType(AIR);
  PEN_GATE_TOP.onBreak({ block: upper() });
  gone(1, "upper half blown up");
  for (const [mode, drops] of [["Survival", 1], ["Creative", 0]]) {
    for (const order of [["onPlayerBreak", "onBreak"], ["onBreak", "onPlayerBreak"]]) {
      build();
      const player = __newPlayer(at(9));
      player.gameMode = mc.GameMode[mode];
      upper().setType(AIR);
      for (const event of order) PEN_GATE_TOP[event]({ block: upper(), player });
      gone(drops, `${mode}, ${order[0]} first`);
    }
  }
});

test("M10: the pen gate's upper half faces as the gate does, and opening does not put it back", () => {
  clearWorld();
  const facing = "minecraft:cardinal_direction";
  const gate = __place(overworld, { x: 0, y: 64, z: 0 }, "kaleidoscope_ranching:pen_gate", { "kaleidoscope_ranching:open": false, [facing]: "east" });
  PEN_GATE.onPlace({ block: gate, previousBlock: new BlockPermutation("minecraft:air") });
  const top = overworld.getBlock({ x: 0, y: 65, z: 0 });
  equal(top.permutation.getState(facing), "east", "placed the same way");
  // A gate from 1.2.0: its top was placed facing the default way.
  top.setPermutation(top.permutation.withState(facing, "south"));
  const before = gate.permutation;
  __newPlayer({ x: 1.5, y: 64, z: 0.5 });
  work.tendGates();
  equal(top.permutation.getState(facing), "east", "an older gate rights itself as it opens");
  PEN_GATE.onPlace({ block: gate, previousBlock: before }); // the game reports a state step as a placing too
  equal(top.permutation.getState("kaleidoscope_ranching:open"), true, "the top stays open with the gate");
});

test("M10: gates and night comforts are found with one search each, not block by block", () => {
  clearWorld();
  __newPlayer(at(0, -10));
  for (let i = 0; i < 4; i++) {
    ranch("cow", i * 2, "female");
    __place(overworld, { x: i * 2, y: 67, z: 0 }, "minecraft:oak_planks");
  }
  toTimeOfDay(14000);
  work.tendGates(); // shuts what the test before left open
  let reads = 0;
  overworld.getBlock = function (location) {
    reads++;
    return Object.getPrototypeOf(this).getBlock.call(this, location);
  };
  try {
    work.tendGates();
    equal(reads, 0, "no gate: no block read");
    sleep.settleSleep();
  } finally {
    delete overworld.getBlock;
  }
  assert(reads <= 4 * 8, `only the shelter overhead (${reads})`);
});

test("M10: every animal's client entity plays its sleep pose while asleep", () => {
  for (const { id } of animalsData.ANIMALS) {
    const entity = JSON.parse(readFileSync(new URL(`../../packs/RP/entity/${id}.entity.json`, import.meta.url), "utf8"))["minecraft:client_entity"].description;
    assert(entity.animations.sleep === `animation.kaleidoscope_ranching.${id}.sleep`, `${id} has a sleep animation`);
    assert(entity.scripts.animate.some((e) => e.sleep === "q.property('kaleidoscope_ranching:sleeping')"), `${id} plays it asleep`);
    const behaviour = JSON.parse(readFileSync(new URL(`../../packs/BP/entities/${id}.json`, import.meta.url), "utf8"))["minecraft:entity"];
    assert(behaviour.events["kaleidoscope_ranching:fall_asleep"], `${id} can fall asleep`);
  }
});

// --- 1.1 M11: health, the 1.1 API, Fishing and Tavern handshakes --------------------

const disease = await import("../../packs/BP/scripts/systems/disease.js");
const tagsCore = await import("../../packs/BP/scripts/core/tags.js");
const fishingApi = await import("../../packs/BP/scripts/api/fishing.js");
const tavernApi = await import("../../packs/BP/scripts/api/tavern.js");
const dayNow = () => Math.floor(world.getAbsoluteTime() / 24000);

test("M11: two days without water can make an animal sick: no milk, no breeding, no affection gain", () => {
  clearWorld();
  world.setDynamicProperty(disease.CFG_DISEASE, true);
  const cow = ranch("cow", 2, "female");
  cow.setDynamicProperty("kr:care_day", dayNow() - 1); // looked after yesterday
  cow.setDynamicProperty("kr:water_day", dayNow() - 2);
  assert(!disease.checkHealth(cow, 0.99), "a lucky roll stays healthy");
  care.ensureSettled(cow);
  __skipTime(24000);
  cow.setDynamicProperty("kr:water_day", dayNow() - 2);
  assert(disease.checkHealth(cow, 0), "falls ill");
  assert(!husbandry.production(cow, dayNow()).produces, "no milk");
  assert(!husbandry.canBreed(cow), "no breeding");
  care.setAffection(cow, 40);
  const before = care.getAffection(cow);
  care.setAffection(cow, before + 20);
  equal(care.getAffection(cow), before, "affection does not rise");
  const player = __newPlayer(at(0, -3));
  hold(player, "kaleidoscope_ranching:vet_medicine", 1);
  __interact(player, cow);
  __advance(1);
  assert(!disease.isSick(cow), "medicine cures it");
  assert(overworld.sounds.some((s) => s.id === "mob.cow.say") && overworld.particles.some((p) => p.id === "minecraft:villager_happy"), "and she lets it be known");
  equal(player.inventory.count("kaleidoscope_ranching:vet_medicine"), 0, "one used");
});

test("1.2.1: a sick animal near a player shows it: a low call and dark puffs, a few animals at a time", () => {
  clearWorld();
  world.setDynamicProperty(disease.CFG_DISEASE, true);
  __newPlayer(at(0));
  const calls = () => overworld.sounds.filter((s) => s.id === "mob.cow.say");
  const puffs = () => overworld.particles.filter((p) => p.id === "minecraft:basic_smoke_particle");
  const fresh = () => {
    __advance(750 - (system.currentTick % 600)); // past the ranch clock's own pass and what it started
    overworld.sounds = [];
    overworld.particles = [];
  };
  const pass = () => {
    fresh();
    disease.checkHealthNearPlayers();
    __advance(160);
  };
  const cow = ranch("cow", 3, "female");
  pass();
  equal(calls().length + puffs().length, 0, "a healthy cow shows nothing");
  cow.setDynamicProperty(disease.SICK, true);
  pass();
  equal(calls().length, 1, "one call");
  assert(calls()[0].pitch < 0.7, "low");
  equal(puffs().length, 3, "three puffs");
  world.setDynamicProperty("kr:cfg:block_fx", false);
  pass();
  equal(`${calls().length},${puffs().length}`, "1,0", "particles off in the settings: only the call");
  world.setDynamicProperty("kr:cfg:block_fx", undefined);
  cow.location = at(20);
  pass();
  equal(calls().length + puffs().length, 0, "too far off to notice");
  for (let i = 0; i < 30; i++) ranch("cow", 1 + i / 3, "female").setDynamicProperty(disease.SICK, true);
  fresh();
  disease.checkHealthNearPlayers();
  let loudest = 0;
  for (let tick = 0, heard = 0; tick < 160; tick++) {
    __advance(1);
    loudest = Math.max(loudest, calls().length - heard);
    heard = calls().length;
  }
  equal(calls().length, disease.SIGNS, "a sick herd: only the nearest few call");
  assert(loudest < disease.SIGNS, "and not all at once");
});

test("M11: soap keeps the dirt away for the day and counts as grooming; switching illness off cures", () => {
  clearWorld();
  world.setDynamicProperty(disease.CFG_DISEASE, true);
  const pig = ranch("pig", 2, "female");
  pig.setDynamicProperty("kr:care_day", dayNow() - 1);
  pig.setDynamicProperty("kr:clean_day", dayNow() - 3);
  equal(disease.riskOf(pig), "dirt", "a dirty pen is a risk");
  const player = __newPlayer(at(0, -3));
  hold(player, "kaleidoscope_ranching:soap", 1);
  __interact(player, pig);
  __advance(1);
  equal(disease.riskOf(pig), null, "soaped: no risk today");
  assert(care.isMarkedToday(pig, "groom"), "groomed");
  pig.setDynamicProperty(disease.SICK, true);
  system.afterEvents.scriptEventReceive.fire({ id: "kaleidoscope_ranching:config", message: "disease off", sourceType: "Server" });
  __skipTime(24000);
  disease.checkHealth(pig, 0);
  assert(!disease.isSick(pig), "illness off cures it");
});

test("M11: calcium feed gives a hen a chance of a second egg", () => {
  clearWorld();
  const nest = nestAt();
  NEST.onPlace({ block: nest, dimension: overworld });
  const hen = ranch("chicken", 1, "female");
  care.mark(hen, "fed", { fed_tier: 3, fed_kind: 7 });
  const random = Math.random;
  Math.random = () => 0.99; // above the extra-egg chance
  try {
    __advance(700);
  } finally {
    Math.random = random;
  }
  const player = __newPlayer(at(0));
  hold(player, "minecraft:stick", 1);
  use(NEST, nest, player);
  equal(player.inventory.count("minecraft:egg"), 1, "a high roll: one egg");
  __skipTime(24000);
  care.mark(hen, "fed", { fed_tier: 3, fed_kind: 7 });
  Math.random = () => 0.1;
  try {
    __advance(700);
  } finally {
    Math.random = random;
  }
  hold(player, "minecraft:stick", 1);
  use(NEST, nest, player);
  equal(player.inventory.count("minecraft:egg"), 3, "a low roll: two eggs that day");
});

test("M11: the 1.1 API takes new feed kinds, animal fields, offal cuts and remedies, and answers more", () => {
  clearWorld();
  system.__scriptEvents.length = 0;
  system.sendScriptEvent(`${API}:api_ping`, "");
  const caps = sent("api_ready").at(-1).capabilities;
  for (const cap of ["recipes_1_1", "butcher_offal", "animal_1_1", "feed_1_1", "remedy", "events_1_1", "query_1_1", "tag_contract"]) assert(caps.includes(cap), cap);
  equal(call("register_feed", { item: "kr_test:silage_cube", kind: "ruminant" }).ok, true, "ruminant feed");
  equal(call("register_remedy", { item: "kr_test:herb" }).ok, true, "remedy");
  equal(call("register_animal", { id: "kr_test:llama", reproduction: "gestation", breedItems: ["minecraft:wheat"], sleep: "lie", moult: ["kr_test:fibre", 0.5], coldHardy: true, harness: true, forage: { item: "kr_test:root", minHearts: 2 } }).ok, true, "animal with 1.1 fields");
  equal(call("register_animal", { id: "kr_test:bad", reproduction: "gestation", breedItems: ["minecraft:wheat"], sleep: "float" }).ok, false, "unknown pose refused");
  equal(call("register_butcher", { carcass: "kr_test:llama_carcass", cuts: [{ item: "kr_test:hide", count: [1, 1], skin: true }, { item: "kr_test:liver", count: [1, 1], offal: true }] }).ok, true, "offal cut");
  const cow = ranch("cow", 2, "female");
  cow.setDynamicProperty(disease.SICK, true);
  system.sendScriptEvent(`${API}:query_animal`, JSON.stringify({ entity: cow.id }));
  const info = sent("animal_info").at(-1);
  equal(info.sick, true, "sick reported");
  equal(info.sleeping, false, "sleeping reported");
  const player = __newPlayer(at(0, -3));
  hold(player, "kr_test:herb", 1);
  __interact(player, cow);
  __advance(1);
  assert(!disease.isSick(cow), "a registered remedy cures");
});

test("M11: other add-ons' tagged hides tan and tagged offal feeds pigs", () => {
  clearWorld();
  assert(tagsCore.addTagged("hide", "kr_test:alpaca_hide"), "tagged hide added");
  const player = __newPlayer(at(0));
  const rack = stationAt("tanning_rack");
  hold(player, "kr_test:alpaca_hide", 1);
  use(STATION, rack, player);
  __skipTime(24000);
  use(STATION, rack, player);
  equal(player.inventory.count("minecraft:leather"), 1, "leather from a tagged hide");
  tagsCore.addTagged("offal", "kr_test:lungs");
  assert(LIVE_FEEDS["kr_test:lungs"], "tagged offal is feed");
});

test("M11: with Fishing, Ranching baits are registered, fish bones grind to calcium and sea salt dries faster", () => {
  clearWorld();
  system.__scriptEvents.length = 0;
  fishingApi.onFishingReady(JSON.stringify({ api: 1, version: "1.6.2" }));
  const bait = system.__scriptEvents.filter((e) => e.id === "kaleidoscope_fishing:register_bait").map((e) => JSON.parse(e.message)).at(-1);
  assert(bait?.baits.some((b) => b.id === "kaleidoscope_ranching:chicken_gizzard" && b.biteFactor >= 0.5 && b.biteFactor <= 1), "gizzard bait");
  const player = __newPlayer(at(0));
  const grinder = stationAt("meat_grinder");
  hold(player, "kaleidoscope_fishing:fish_bones", 2);
  use(STATION, grinder, player);
  equal(player.inventory.count("kaleidoscope_ranching:calcium_powder"), 1, "calcium from fish bones");
  const rack = rackAt();
  player.inventory.setItem(5, new ItemStack("kaleidoscope_fishing:sea_salt", 1));
  hold(player, "kaleidoscope_ranching:pork_belly", 1);
  use(RACK, rack, player);
  equal(player.inventory.count("kaleidoscope_fishing:sea_salt"), 0, "salt used");
  __skipTime(24000 * 2);
  use(RACK, rack, player);
  equal(player.inventory.count("kaleidoscope_ranching:cured_pork_belly"), 1, "salted: done in two days");
});

const herbalApi = await import("../../packs/BP/scripts/api/herbal.js");
const harvestApi = await import("../../packs/BP/scripts/api/harvest.js");
const { HERBAL_HEAT } = await import("../../packs/BP/scripts/data/partners.js");

test("Herbal: Ranching pings it and sends 寒熱 for its foods only once it answers with external_heat", () => {
  clearWorld();
  herbalApi.__resetHerbal();
  system.__scriptEvents.length = 0;
  herbalApi.pingHerbal();
  assert(system.__scriptEvents.some((e) => e.id === "kaleidoscope_herbal:api_ping" && e.message === "kaleidoscope_ranching"), "pinged with our namespace");
  const heatSent = () => system.__scriptEvents.filter((e) => e.id === "kaleidoscope_herbal:heat_register");
  equal(herbalApi.onHerbalReady("not json"), false, "a broken answer is ignored");
  equal(herbalApi.onHerbalReady(JSON.stringify({ api: 2, capabilities: ["external_heat"] })), false, "api 2 is left alone");
  herbalApi.onHerbalReady(JSON.stringify({ api: 1, version: "1.0.0", capabilities: ["events"] }));
  equal(heatSent().length, 0, "nothing without external_heat");
  herbalApi.onHerbalReady(JSON.stringify({ api: 1, version: "1.1.0", capabilities: ["external_heat"], limits: { itemsPerMessage: 32 } }));
  const items = heatSent().flatMap((e) => JSON.parse(e.message).items);
  equal(items.length, Object.keys(HERBAL_HEAT).length, "every value sent");
  for (const e of heatSent()) {
    const m = JSON.parse(e.message);
    equal(m.api, 1, "api");
    equal(m.source, "kaleidoscope_ranching", "source");
    assert(e.message.length < 2048, "under 2048 characters");
  }
  for (const row of items) {
    assert(row.id.startsWith("kaleidoscope_ranching:"), `${row.id} is ours`);
    assert(Number.isInteger(row.heat) && row.heat !== 0 && Math.abs(row.heat) <= 30, `${row.id} heat within ±30`);
    const file = readdirSync("packs/BP/items").find((f) => readFileSync(`packs/BP/items/${f}`, "utf8").includes(`"${row.id}"`));
    assert(file && readFileSync(`packs/BP/items/${file}`, "utf8").includes("minecraft:food"), `${row.id} is a food`);
  }
  equal(herbalApi.herbalMessages({ api: 1, capabilities: ["external_heat"], limits: { itemsPerMessage: 5 } }).length, Math.ceil(items.length / 5), "split by itemsPerMessage");
  herbalApi.onHerbalReady(JSON.stringify({ api: 1, capabilities: ["external_heat"] }));
  equal(heatSent().flatMap((e) => JSON.parse(e.message).items).length, 2 * items.length, "sent again on the next api_ready");
});

test("Herbal: only our own refusals are logged, once each", () => {
  herbalApi.__resetHerbal();
  const lines = [];
  const original = console.warn;
  console.warn = (...args) => lines.push(args.join(" "));
  try {
    herbalApi.onHeatAck(JSON.stringify({ api: 1, to: "other_pack", ok: true, rejected: [{ id: "other_pack:tea", code: "TAKEN" }] }));
    herbalApi.onHeatAck(JSON.stringify({ api: 1, to: "kaleidoscope_ranching", ok: true, rejected: [{ id: "kaleidoscope_ranching:yogurt", code: "TAKEN" }] }));
    herbalApi.onHeatAck(JSON.stringify({ api: 1, to: "kaleidoscope_ranching", ok: true, rejected: [{ id: "kaleidoscope_ranching:yogurt", code: "TAKEN" }] }));
    herbalApi.onHeatAck("{broken");
  } finally {
    console.warn = original;
  }
  equal(lines.length, 1, "one line");
  assert(lines[0].includes("kaleidoscope_ranching:yogurt") && lines[0].includes("TAKEN"), "the yogurt refusal");
});

test("Harvest: once it answers (or its corn exists), four Harvest corn make four silage in three days", () => {
  clearWorld();
  system.__scriptEvents.length = 0;
  harvestApi.pingHarvest();
  assert(system.__scriptEvents.some((e) => e.id === "kaleidoscope_harvest:api_ping" && e.message === "kaleidoscope_ranching"), "pinged with our namespace");
  equal(harvestApi.onHarvestReady("not json"), false, "a broken answer is ignored");
  equal(harvestApi.onHarvestReady(JSON.stringify({ api: 2 })), false, "api 2 is left alone");
  equal(harvestApi.lookForHarvestItems({ get: () => undefined }), false, "no corn item: not there");
  equal(harvestApi.lookForHarvestItems({ get: () => { throw new Error("unknown item"); } }), false, "a throwing lookup: not there");
  assert(harvestApi.onHarvestReady(JSON.stringify({ api: 1, source: "kaleidoscope_harvest", version: "1.0.0", capabilities: ["catalog"] })), "api 1 answer taken");
  equal(harvestApi.harvest()?.version, "1.0.0", "remembered");
  const barrel = __place(overworld, { x: 0, y: 64, z: 5 }, "kaleidoscope_ranching:silage_barrel", { "kaleidoscope_ranching:busy": false });
  hopperItems(hopperAt({ x: 0, y: 65, z: 5 })).addItem(new ItemStack("kaleidoscope_harvest:corn", 4));
  const out = hopperAt({ x: 0, y: 63, z: 5 });
  tickAutoStation(barrel);
  __skipTime(24000 * 3);
  tickAutoStation(barrel);
  equal(hopperItems(out).count("kaleidoscope_ranching:silage"), 4, "four silage after three days");
  assert(harvestApi.lookForHarvestItems({ get: (id) => (id === "kaleidoscope_harvest:corn" ? { id } : undefined) }), "Harvest 1.0.0 is found by its corn");
});

test("M11: with the Tavern, the extension goes out and its grapes become feed", () => {
  clearWorld();
  system.__scriptEvents.length = 0;
  const ready = JSON.stringify({ api: 1, version: "0.3.0", capabilities: ["shaker_recipes", "external_shaker_inputs", "guide_pages"] });
  system.afterEvents.scriptEventReceive.fire({ id: "kaleidoscope_tavern:api_ready", message: ready, sourceType: "Server" });
  __advance(2);
  assert(system.__scriptEvents.some((e) => e.id === "kaleidoscope_tavern:api_ping"), "the SDK pings once it knows the Tavern's capabilities");
  system.afterEvents.scriptEventReceive.fire({ id: "kaleidoscope_tavern:api_ready", message: ready, sourceType: "Server" }); // the Tavern answers
  __advance(40);
  const begin = system.__scriptEvents.filter((e) => e.id === "kaleidoscope_tavern:extension_begin").map((e) => JSON.parse(e.message)).at(-1);
  equal(begin?.source, "kaleidoscope_ranching", "extension sent");
  assert(system.__scriptEvents.some((e) => e.id === "kaleidoscope_tavern:extension_commit"), "and committed");
  assert(LIVE_FEEDS["kaleidoscope_tavern:grape"], "grapes are feed");
  equal(tavernApi.TAVERN_EXTENSION.recipes.filter((r) => r.kind === "shaker").length, 2, "two shaker drinks");
  const old = tavernApi.extensionFor(["guide_pages"]);
  equal(old.recipes.filter((r) => r.kind === "shaker").length, 0, "an older Tavern without the shaker gets no shaker drinks");
  equal(old.shakerInputs.length, 0, "nor shaker inputs");
  equal(old.recipes.filter((r) => r.kind === "barrel").length, 2, "but still the milk wine");
  equal(old.pages.map((p) => p.id).join(), "kaleidoscope_ranching:milk_wine", "and only the milk wine page");
  equal(tavernApi.extensionFor(["shaker_recipes", "external_shaker_inputs"]), tavernApi.TAVERN_EXTENSION, "a full Tavern gets everything");
});

test("1.1: milk wine goes to the Tavern as two milk fluids and two barrel recipes carried in a horn cup", () => {
  const ext = tavernApi.TAVERN_EXTENSION;
  const ids = new Set(
    readdirSync("packs/BP/items").map((f) => JSON.parse(readFileSync(`packs/BP/items/${f}`, "utf8"))["minecraft:item"].description.identifier)
  );
  const exists = (id) => id.startsWith("minecraft:") || ids.has(id);
  equal(ext.fluids.length, 2, "two fluids");
  for (const fluid of ext.fluids) {
    assert(fluid.id.startsWith("kaleidoscope_ranching:") && fluid.filled.startsWith("kaleidoscope_ranching:"), `${fluid.id}: own namespace`);
    equal(fluid.empty, "minecraft:bucket", `${fluid.id}: empties into a bucket`);
    assert(exists(fluid.filled), `${fluid.filled} exists`);
    assert(fluid.visuals.barrel.startsWith("kaleidoscope_ranching:"), "own visual");
  }
  const barrels = ext.recipes.filter((r) => r.kind === "barrel");
  equal(barrels.length, 2, "two barrel recipes");
  const fluids = new Set(ext.fluids.map((f) => f.id));
  for (const recipe of barrels) {
    assert(fluids.has(recipe.fluid), `${recipe.id}: its fluid is sent`);
    assert(recipe.ingredients.length <= 4, "four slots at most");
    for (const id of [recipe.carrier, recipe.output.item, ...recipe.ingredients.flat()]) assert(exists(id), `${id} exists`);
    equal(recipe.carrier, "kaleidoscope_ranching:horn_cup", "horn cup carries it");
  }
  const wine = JSON.parse(readFileSync("packs/BP/items/r_milk_wine.json", "utf8"))["minecraft:item"].components["minecraft:food"];
  equal(wine.using_converts_to, "kaleidoscope_ranching:horn_cup", "the cup comes back");
  const visual = JSON.parse(readFileSync("packs/BP/entities/milk_barrel_visual.json", "utf8"))["minecraft:entity"].description;
  assert(visual.properties["kt_art:amount"], "the Tavern's level property");
  equal(ext.pages.flatMap((p) => p.recipeIds ?? []).filter((id) => id.includes("barrel/")).length, 2, "a guide page for the wines");
});

const packBag = await import("../../packs/BP/scripts/systems/packBag.js");
test("1.1: a yak carries a pack bag of 15 slots; it drops when the yak dies", () => {
  clearWorld();
  const player = __newPlayer(at(0, -3));
  const calf = ranch("yak", 4, "female");
  calf.triggerEvent("kaleidoscope_ranching:become_baby");
  hold(player, "kaleidoscope_ranching:pack_bag", 1);
  __interact(player, calf);
  __advance(1);
  refused(player, "not on a calf");
  const yak = ranch("yak", 0, "female");
  __interact(player, yak);
  __advance(1);
  assert(packBag.wearsPackBag(yak), "bag on");
  equal(packBag.bagOf(yak).size, 15, "15 slots");
  equal(player.inventory.count("kaleidoscope_ranching:pack_bag"), 0, "bag used");
  hold(player, "minecraft:wheat", 20);
  player.isSneaking = true;
  __interact(player, yak);
  __advance(1);
  player.isSneaking = false;
  equal(player.inventory.count("minecraft:wheat"), 0, "stored, not fed");
  equal(packBag.bagContents(yak).length, 1, "one stack in the bag");
  assert(!packBag.takeOffPackBag(player, yak), "not while full");
  refused(player, "says so");
  assert(packBag.takeOut(player, yak, packBag.bagContents(yak)[0].slot), "taken out");
  equal(player.inventory.count("minecraft:wheat"), 20, "all 20 back");
  assert(packBag.takeOffPackBag(player, yak), "off when empty");
  equal(player.inventory.count("kaleidoscope_ranching:pack_bag"), 1, "bag back");
  hold(player, "kaleidoscope_ranching:pack_bag", 1);
  __interact(player, yak);
  __advance(1);
  yak.kill();
  assert(overworld.items.some((d) => d.item.typeId === "kaleidoscope_ranching:pack_bag"), "bag dropped");
  const cow = ranch("cow", 6, "female");
  hold(player, "kaleidoscope_ranching:pack_bag", 1);
  __interact(player, cow);
  __advance(1);
  assert(!packBag.wearsPackBag(cow), "only yaks");
});

const notebookUi = await import("../../packs/BP/scripts/ui/notebook.js");
test("1.1: the observation journal reads an animal's health, rest, produce, family and gear", () => {
  clearWorld();
  const keysOf = (parts) => {
    const out = [];
    const walk = (p) => {
      if (!p || typeof p !== "object") return;
      if (p.translate) out.push(p.translate.replace("kaleidoscope_ranching.ui.", ""));
      for (const v of Object.values(p)) if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === "object") walk(v);
    };
    parts.forEach(walk);
    return out;
  };
  const cow = ranch("cow", 0, "female");
  let keys = keysOf(notebookUi.observe(cow));
  for (const key of ["observe.who", "observe.hearts", "observe.section.health", "observe.health.well", "observe.section.produce", "observe.section.family"])
    assert(keys.includes(key), `shows ${key}`);
  assert(keys.some((k) => /^observe\.produce\.(milk_ready|no_milk)$/.test(k)), "says whether she gives milk");
  cow.setDynamicProperty("kaleidoscope_ranching:sick", true);
  keys = keysOf(notebookUi.observe(cow));
  assert(keys.includes("observe.health.sick"), "sick");
  assert(keys.includes("observe.produce.no_milk"), "no milk when sick");
  const bull = ranch("cow", 3, "male");
  keys = keysOf(notebookUi.observe(bull));
  assert(!keys.includes("observe.section.produce"), "a bull gives nothing");
  const yak = ranch("yak", 6, "female");
  const player = __newPlayer(at(6, -3));
  hold(player, "kaleidoscope_ranching:pack_bag", 1);
  __interact(player, yak);
  __advance(1);
  keys = keysOf(notebookUi.observe(yak));
  assert(keys.includes("observe.gear.pack_bag"), "pack bag shown");
  const duck = ranch("duck", 9, "female");
  keys = keysOf(notebookUi.observe(duck));
  assert(keys.includes("observe.produce.moult_shy"), "moulting needs hearts");
});

test("1.2.1: the journal tells a bird's keeper about nest boxes, not about the day's care", () => {
  clearWorld();
  const text = (animal) => JSON.stringify(notebookUi.observe(animal));
  for (const sex of ["female", "male"]) {
    const bird = ranch("chicken", 0, sex);
    assert(text(bird).includes("observe.family.by_egg"), `${sex}: breeds through eggs`);
    assert(!/observe\.family\.(not_)?ready/.test(text(bird)), `${sex}: no "care for it first"`);
  }
  assert(text(ranch("chicken", 3, "female")).includes('observe.produce.lays"'), "a hen lays today");
  const turkey = text(ranch("turkey", 6, "female"));
  assert(turkey.includes("observe.produce.lays_every") && !turkey.includes('observe.produce.lays"'), "a turkey lays every few days");
  assert(text(ranch("cow", 9, "female")).includes("observe.family.not_ready"), "a cow still needs the day's care");
  // Every observe.* key the journal can show has its text.
  const source = readFileSync(new URL("../../packs/BP/scripts/ui/notebook.js", import.meta.url), "utf8");
  const keys = [...source.matchAll(/"((?:age|hearts|needs|health|rest|produce|family|gear)\.[a-z_]+)"/g)].map((m) => m[1]);
  assert(keys.includes("family.by_egg") && keys.includes("produce.lays_every"), "the new lines are read");
  for (const lang of ["zh_TW", "zh_CN", "en_US"]) {
    const have = readFileSync(new URL(`../../packs/RP/texts/${lang}.lang`, import.meta.url), "utf8");
    for (const key of keys) assert(have.includes(`kaleidoscope_ranching.ui.observe.${key}=`), `${lang} has ${key}`);
  }
});

// --- 1.1 美術: what is worn or hung can be seen ---------------------------------

test("1.1: gear put on an animal sets its synced property, and taking it off clears it", () => {
  clearWorld();
  toTimeOfDay(6000);
  const player = __newPlayer(at(0, -6));
  const on = (animal, id) => animal.getProperty(`kaleidoscope_ranching:gear_${id}`) === true;
  const buffalo = ranch("buffalo", 0, "female");
  care.setAffection(buffalo, 60);
  for (const item of ["harness", "plough"]) {
    hold(player, `kaleidoscope_ranching:${item}`, 1);
    __interact(player, buffalo);
    __advance(1);
  }
  assert(on(buffalo, "harness") && on(buffalo, "plough"), "harness and plough show");
  hold(player, "kaleidoscope_ranching:plough", 1);
  __interact(player, buffalo);
  __advance(1);
  assert(on(buffalo, "harness") && !on(buffalo, "plough"), "plough unhitched");
  hold(player, "kaleidoscope_ranching:plough", 1);
  __interact(player, buffalo);
  __advance(1);
  hold(player, "minecraft:shears", 1);
  __interact(player, buffalo);
  __advance(1);
  assert(!on(buffalo, "harness") && !on(buffalo, "plough"), "shears take both off");

  const sheep = ranch("sheep", 4, "female");
  hold(player, "kaleidoscope_ranching:animal_blanket", 1);
  __interact(player, sheep);
  __advance(1);
  assert(on(sheep, "blanket"), "blanket shows");

  hold(player, "minecraft:shears", 1);
  player.isSneaking = true;
  __interact(player, sheep);
  __advance(1);
  player.isSneaking = false;
  assert(!on(sheep, "blanket"), "1.2.1: sneaking with shears takes the blanket off");
  assert(!sheep.hasComponent("minecraft:is_sheared"), "without shearing it");
  equal(player.inventory.count("kaleidoscope_ranching:animal_blanket"), 1, "the blanket comes back");

  const yak = ranch("yak", 8, "female");
  hold(player, "kaleidoscope_ranching:pack_bag", 1);
  __interact(player, yak);
  __advance(1);
  assert(on(yak, "pack_bag"), "pack bag shows");
  assert(packBag.takeOffPackBag(player, yak), "bag off");
  assert(!on(yak, "pack_bag"), "pack bag gone");
});

test("1.1: an animal saved before gear was drawn shows its gear once it loads", () => {
  clearWorld();
  const cow = ranch("cow", 0, "female");
  cow.setDynamicProperty(sleep.BLANKET, true);
  world.afterEvents.entityLoad.fire({ entity: cow });
  equal(cow.getProperty("kaleidoscope_ranching:gear_blanket"), true, "blanket shown after loading");
});

/** Crates `animal` with the player's crate and lets it out at x = 6; returns the new animal. */
function crateAndRelease(player, animal) {
  hold(player, "kaleidoscope_ranching:animal_crate");
  __interact(player, animal);
  __advance(1);
  assert(!animal.isValid, "crated");
  const ground = __place(overworld, { x: 6, y: 63, z: 0 }, "minecraft:grass_block");
  CRATE_ITEM.onUseOn({ source: player, block: ground, blockFace: "Up" });
  __advance(1);
  return overworld.getEntities({ type: animal.typeId }).find((e) => e.isValid && e !== animal && e.id !== animal.id);
}

test("1.1: a crated ploughing buffalo still ploughs when let out", () => {
  clearWorld();
  toTimeOfDay(6000);
  const player = __newPlayer(at(0, -6));
  const buffalo = ranch("buffalo", 0, "female");
  care.setAffection(buffalo, 60);
  for (const item of ["harness", "plough"]) {
    hold(player, `kaleidoscope_ranching:${item}`, 1);
    __interact(player, buffalo);
    __advance(1);
  }
  const back = crateAndRelease(player, buffalo);
  assert(back, "released");
  equal(back.getProperty("kaleidoscope_ranching:gear_plough"), true, "the plough shows");
  const list = JSON.parse(world.getDynamicProperty("kaleidoscope_ranching:ploughing_buffalo") ?? "[]");
  assert(list.includes(back.id), "back on the ploughing list");
  assert(!list.includes(buffalo.id), "the crated one is off it");
  back.location = { ...back.location, z: back.location.z + 1 }; // a step on: the spot it came out on may have had its pass already
  const { x, y, z } = back.location;
  for (const dx of [-1, 0, 1]) __place(overworld, { x: Math.floor(x) + dx, y: Math.floor(y) - 1, z: Math.floor(z) }, "minecraft:grass_block");
  back.getComponent("minecraft:leashable").leashTo(player);
  back.viewDirection = { x: 0, y: 0, z: 1 };
  __advance(20);
  equal(overworld.getBlock({ x: Math.floor(x), y: Math.floor(y) - 1, z: Math.floor(z) }).typeId, "minecraft:farmland", "it tills");
});

test("1.1: a crated yak keeps its pack bag; a bag with things in it must be emptied first", () => {
  clearWorld();
  const player = __newPlayer(at(0, -3));
  const yak = ranch("yak", 0, "female");
  hold(player, "kaleidoscope_ranching:pack_bag", 1);
  __interact(player, yak);
  __advance(1);
  hold(player, "minecraft:wheat", 5);
  player.isSneaking = true;
  __interact(player, yak);
  __advance(1);
  player.isSneaking = false;
  hold(player, "kaleidoscope_ranching:animal_crate");
  __interact(player, yak);
  __advance(1);
  assert(yak.isValid, "not crated while the bag holds things");
  refused(player, "told why");
  assert(packBag.takeOut(player, yak, packBag.bagContents(yak)[0].slot), "emptied");
  const back = crateAndRelease(player, yak);
  assert(back, "released");
  assert(packBag.wearsPackBag(back), "still wears the bag");
  equal(back.getProperty("kaleidoscope_ranching:gear_pack_bag"), true, "the bag shows");
  assert(packBag.bagOf(back), "the bag has room again");
  equal(packBag.bagOf(back).size, 15, "15 slots");
});

// --- 1.2.1: found on a real server (Bedrock Dedicated Server 1.26.71) ------------------
// The mock server follows the engine rules these need: tools/test/mock-server.mjs.

const { groupProblems, damageProblems } = await import("../entity_rules.mjs");
const TEMPT = "minecraft:behavior.tempt";
const speedOf = (animal) => animal.getComponent("minecraft:movement")?.value;
const baseOf = (animal, name) => animal.def.components[name];
const loseGroup = (animal, group) => {
  animal.applyResponse({ add: { component_groups: [`${NS}:${group}`] } });
  animal.applyResponse({ remove: { component_groups: [`${NS}:${group}`] } });
};
/** An animal as 1.2.0 left it after a night and a cowbell call: no speed, no following of food. */
function damaged(type, x, z = 0) {
  const animal = ranch(type, x, "female", z);
  animal.triggerEvent(`${NS}:make_persistent`);
  for (const group of ["sleeping", "called"]) loseGroup(animal, group);
  equal(speedOf(animal), 0, `${type}: frozen, as saved`);
  assert(!animal.hasComponent(TEMPT), `${type}: does not follow food, as saved`);
  return animal;
}
const sound = (animal, why) => {
  equal(speedOf(animal), baseOf(animal, "minecraft:movement").value, `${animal.typeId}: walks at its own speed (${why})`);
  equal(JSON.stringify(animal.getComponent(TEMPT)), JSON.stringify(baseOf(animal, TEMPT)), `${animal.typeId}: follows its food (${why})`);
};

test("1.2.1: every animal walks and follows food again after a night and after a cowbell call", () => {
  clearWorld();
  const player = __newPlayer(at(0, -10));
  const herd = ACTION_ANIMALS.map((animal, i) => ranch(animal.id, 2 + i, "female"));
  for (const animal of herd) care.setAffection(animal, 100);
  for (const round of ["first", "second"]) {
    toTimeOfDay(14000);
    sleep.settleSleep();
    for (const animal of herd) equal(speedOf(animal), 0, `${animal.typeId}: lies still`);
    toTimeOfDay(23100);
    sleep.settleSleep();
    __advance(sleep.WAKE_SPREAD + 2);
    for (const animal of herd) sound(animal, `the ${round} morning`);
    COWBELL.onUse({ source: player });
    __advance(2);
    for (const animal of herd) assert(animal.getComponent(TEMPT).items.includes(`${NS}:cowbell`), `${animal.typeId}: called`);
    for (const animal of herd) animal.triggerEvent(`${NS}:uncalled`); // the group's own timer
    for (const animal of herd) sound(animal, `the ${round} call over`);
  }
});

test("1.2.1: animals saved frozen, or deaf to food, are put right as they load", () => {
  clearWorld();
  const player = __newPlayer(at(0, -10));
  const load = (entity) => {
    world.afterEvents.entityLoad.fire({ entity });
    __advance(2);
  };
  for (const { id } of ACTION_ANIMALS) {
    const animal = damaged(id, 3);
    load(animal);
    sound(animal, "loaded");
  }
  // Those the world opens with.
  const early = damaged("cow", 4);
  world.afterEvents.worldLoad.fire({});
  __advance(2);
  sound(early, "there when the world opened");
  // Once is enough: the food event is not sent again, and a sound animal keeps its speed.
  early.events.length = 0;
  load(early);
  assert(!early.events.includes(`${NS}:uncalled`) && !early.events.includes(`${NS}:wake_up`), "mended once");
  // Asleep, 0 is its speed for the night; it gets up as usual.
  const sleeper = damaged("sheep", 5);
  sleeper.triggerEvent(`${NS}:fall_asleep`);
  load(sleeper);
  equal(speedOf(sleeper), 0, "still lying down");
  assert(asleep(sleeper), "asleep");
  sleep.wakeUp(sleeper);
  sound(sleeper, "up again");
  // Called just now: the call goes on, and it is seen to the next time it loads.
  const called = ranch("goat", 6, "female");
  care.setAffection(called, 100);
  COWBELL.onUse({ source: player });
  __advance(2);
  load(called);
  assert(called.getComponent(TEMPT).items.includes(`${NS}:cowbell`), "still called");
  loseGroup(called, "called");
  __skipTime(sleep.CALL_QUIET.cowbell);
  load(called);
  sound(called, "after the call");
  // The hitching post's knot and other add-ons' mobs are left alone.
  for (const other of [overworld.spawnEntity(`${NS}:hitch_knot`, at(7)), overworld.__spawnVanilla("minecraft:zombie", at(8))]) {
    load(other);
    equal(other.getDynamicPropertyIds().length, 0, `${other.typeId} untouched`);
  }
});

test("1.2.1: the validator refuses a group that takes a base component away for good, and ignored deals_damage text", () => {
  const speed = (value) => ({ "minecraft:movement": { value } });
  const off = (...groups) => ({ remove: { component_groups: groups } });
  const on = (...groups) => ({ add: { component_groups: groups } });
  const entity = (groups, events) => ({ components: speed(0.25), component_groups: groups, events });
  const bad = (groups, events, why) => assert(groupProblems(entity(groups, events)).length > 0, why);
  const good = (groups, events, why) => equal(groupProblems(entity(groups, events)).join("; "), "", why);
  bad({ still: speed(0) }, { a: on("still"), b: off("still") }, "the group is only removed");
  bad({ still: speed(0), slow: speed(0.1) }, { a: on("still"), b: { sequence: [off("still"), on("slow")] } }, "another value is not the base value");
  bad({ still: speed(0), up: speed(0.25) }, { a: on("still"), b: { sequence: [on("up"), off("still")] } }, "put back before it is taken away");
  bad({ still: speed(0), up: speed(0.25) }, { b: { randomize: [{ sequence: [off("still"), on("up")] }, off("still")] } }, "one branch forgets");
  bad({ still: speed(0) }, { b: { trigger: "c" }, c: off("still") }, "by way of another event");
  good({ still: speed(0), up: speed(0.25) }, { a: { sequence: [off("up"), on("still")] }, b: { sequence: [off("still"), on("up")] } }, "a counterpart puts it back");
  good({ fast: speed(0.5) }, { a: on("fast") }, "a change for good");
  good({ shorn: { "minecraft:is_sheared": {} } }, { a: on("shorn"), b: off("shorn") }, "not a base component");
  const entityDir = new URL("../../packs/BP/entities/", import.meta.url);
  for (const name of readdirSync(entityDir)) {
    const file = JSON.parse(readFileSync(new URL(name, entityDir), "utf8"));
    equal([...groupProblems(file["minecraft:entity"]), ...damageProblems(file["minecraft:entity"], file.format_version)].join("; "), "", name);
  }
  const sensor = (deals_damage) => ({ components: { "minecraft:damage_sensor": { triggers: [{ cause: "all", deals_damage }] } } });
  equal(damageProblems(sensor("no"), "1.21.0").length, 1, "the text no is ignored by the engine");
  for (const value of [false, true, "yes"]) equal(damageProblems(sensor(value), "1.21.0").length, 0, `${value} means what it says`);
});

test("1.2.1: birds take no harm from a fall, and nothing breaks the hitching post's knot", () => {
  clearWorld();
  for (const id of ["chicken", "duck", "goose", "quail", "turkey"]) {
    const bird = ranch(id, 1);
    bird.applyDamage(17, { cause: "fall" });
    assert(bird.isValid && bird.health === undefined, `${id}: unhurt`);
    bird.applyDamage(1, { cause: "entityAttack" });
    assert(bird.health !== undefined, `${id}: a blow still hurts`);
  }
  for (const id of ["hitch_knot", "milk_barrel_visual"]) {
    const thing = overworld.spawnEntity(`${NS}:${id}`, at(2));
    for (const cause of ["entityAttack", "blockExplosion", "suffocation"]) thing.applyDamage(8, { cause });
    assert(thing.isValid, `${id} stays (a barrel on the post used to smother the knot)`);
  }
});

test("1.2.1: a wolf tamed with a bone becomes its tamer's sheepdog, and nobody else's", () => {
  clearWorld();
  const [ann, bob] = [__newPlayer(at(0)), __newPlayer(at(1))];
  const wolf = overworld.__spawnVanilla("minecraft:wolf", at(2));
  const bone = (player) => {
    hold(player, "minecraft:bone", 5);
    __interact(player, wolf);
  };
  const horn = (player, dog = wolf) => {
    hold(player, "kaleidoscope_ranching:herding_horn");
    __interact(player, dog);
    __advance(1);
    return dog.getDynamicProperty(work.SHEEPDOG_OF);
  };
  bone(bob); // this one does not take
  wolf.tamesWithBone = true;
  bone(ann); // a tick after his
  __advance(5);
  assert(wolf.hasComponent("minecraft:is_tamed") && !wolf.hasComponent("minecraft:tameable"), "tamed, as the game leaves it");
  bone(bob); // feeding a tamed wolf changes nothing
  equal(horn(bob), undefined, "not Bob's");
  refused(bob, "somebody else's dog");
  equal(horn(ann), ann.id, "Ann's sheepdog");
  // Tamed before 1.2.1: nobody knows whose, so the first horn has it, for good.
  const old = overworld.__spawnVanilla("minecraft:wolf", at(3));
  old.tamedTo = "someone";
  equal(horn(bob, old), bob.id, "the first to ask");
  equal(horn(ann, old), bob.id, "and it stays so");
  refused(ann, "Bob's dog");
});

test("1.2.1: petting an animal that has not eaten yet does not stop it looking for the trough", () => {
  const SEEK = "minecraft:behavior.move_to_block";
  clearWorld();
  const cow = ranch("cow", 1, "female");
  care.mark(cow, "groom");
  assert(cow.getComponent(SEEK)?.target_blocks.includes(`${NS}:trough`), "petted while hungry: still looks for feed");
  care.mark(cow, "fed", { fed_tier: 1 });
  care.mark(cow, "water");
  assert(!cow.hasComponent(SEEK), "fed, watered and groomed: nothing left to look for");
  const other = ranch("cow", 3, "female");
  care.mark(other, "fed", { fed_tier: 1 });
  care.mark(other, "water");
  assert(other.getComponent(SEEK)?.target_blocks.includes(`${NS}:scratching_post`), "not groomed: looks for a post");
  care.mark(other, "groom");
  assert(!other.hasComponent(SEEK), "groomed: done");
});

test("1.2.1: a pack bag goes on at the first use, once, and only on an animal with room for it", () => {
  clearWorld();
  const player = __newPlayer(at(0, -3));
  const yak = ranch("yak", 0, "female");
  hold(player, "kaleidoscope_ranching:pack_bag");
  player.inventory.setItem(3, new ItemStack("kaleidoscope_ranching:pack_bag", 1));
  for (let i = 0; i < 3; i++) __interact(player, yak); // a tick apart
  __advance(2);
  assert(packBag.wearsPackBag(yak), "on");
  equal(yak.getProperty("kaleidoscope_ranching:gear_pack_bag"), true, "it shows");
  equal(player.inventory.count("kaleidoscope_ranching:pack_bag"), 1, "one bag used");
  equal(player.sounds.length, 0, "no refusal");
  // The player scrolled away in between: nothing is used up.
  const other = ranch("yak", 2, "female");
  hold(player, "kaleidoscope_ranching:pack_bag");
  __interact(player, other);
  player.selectedSlotIndex = 5;
  __advance(2);
  assert(!packBag.wearsPackBag(other), "not without the bag in hand");
  equal(player.inventory.count("kaleidoscope_ranching:pack_bag"), 2, "both bags kept");
  // An animal that never gets an inventory does not swallow the bag.
  player.selectedSlotIndex = 0;
  packBag.putOnPackBag(player, ranch("cow", 4, "female"));
  __advance(2);
  refused(player, "no room for a bag");
  equal(player.inventory.count("kaleidoscope_ranching:pack_bag"), 2, "the bag is kept");
});

test("1.2.1: a goat's harmless jump costs no affection and does not wake it; a real hurt does", () => {
  clearWorld();
  const player = __newPlayer(at(0, -10));
  const goat = ranch("goat", 2, "female");
  care.setAffection(goat, 60);
  toTimeOfDay(15000);
  sleep.settleSleep();
  care.setAffection(goat, 60);
  goat.applyDamage(5, { cause: "fall" }); // its damage_sensor takes 10 off
  __advance(1);
  equal(care.getAffection(goat), 60, "affection kept");
  assert(asleep(goat), "sleeps on");
  goat.applyDamage(1, { cause: "entityAttack", damagingEntity: player });
  __advance(1);
  equal(care.getAffection(goat), 50, "a blow costs ten points");
  assert(!asleep(goat), "and wakes it");
});

test("1.2.1: an animal looked after before the update is kept as it loads; one nobody touched stays wild", () => {
  const load = (animal) => (world.afterEvents.entityLoad.fire({ entity: animal }), __advance(2));
  const kept = (animal) => animal.hasComponent("minecraft:persistent") && !animal.hasComponent("minecraft:despawn");
  for (const key of ["kr:fed_day", "kr:water_day", "kr:groom_day", "kr:treat_day", "kr:salt_day", "kaleidoscope_ranching:last_milked_day"]) {
    clearWorld();
    const [mine, wild] = [ranch("cow", 1, "female"), ranch("cow", 3, "female")];
    mine.setDynamicProperty(key, 0);
    wild.setDynamicProperty("kr:care_day", 0); // every animal near a facility is settled daily
    for (const cow of [mine, wild]) load(cow);
    assert(kept(mine), `${key}: kept`);
    assert(!kept(wild), "a wild cow may still despawn");
  }
});

test("1.2.1: an animal caught with the lasso is kept", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  hold(player, `${NS}:lasso`, 1);
  const cow = ranch("cow", 2, "female");
  assert(cow.hasComponent("minecraft:despawn"), "wild before");
  assert(textiles.lassoAnimal(player, cow), "lassoed");
  __advance(1);
  assert(cow.hasComponent("minecraft:persistent") && !cow.hasComponent("minecraft:despawn"), "kept");
  // Tied to a post, whatever put it on the lead.
  const other = ranch("cow", 1, "female", 1);
  other.leashedTo = player;
  player.inventory.setItem(player.selectedSlotIndex, undefined);
  __click(player, place("hitching_post", at(0, 1), {}), {});
  __advance(2);
  assert(other.hasComponent("minecraft:persistent") && !other.hasComponent("minecraft:despawn"), "tied: kept");
});

test("1.2.1: a hitching post or milking rack that goes as it is clicked ties nothing", () => {
  for (const id of ["hitching_post", "milking_rack", "milking_stall"]) for (const when of ["before", "after"]) {
    clearWorld();
    const player = __newPlayer(at(2));
    const block = place(id, at(0), {});
    const cow = ranch("cow", 1, "female");
    cow.leashedTo = player;
    __click(player, block, { [when]: () => block.setType("minecraft:air") });
    __advance(2);
    equal(overworld.entities.filter((e) => e.typeId === `${NS}:hitch_knot`).length, 0, `${id}, gone ${when} it hears of the click: no knot`);
    equal(cow.getComponent("minecraft:leashable").leashHolder, player, "still on the player's lead");
  }
});

test("1.2.1: shearing an alpaca ends its cowbell call, whose timer the fleece takes over", () => {
  clearWorld();
  const alpaca = ranch("alpaca", 1, "female");
  alpaca.triggerEvent(`${NS}:called`);
  assert(alpaca.getComponent(TEMPT).items.includes(`${NS}:cowbell`), "called");
  alpaca.triggerEvent(`${NS}:shear`);
  assert(alpaca.hasComponent("minecraft:is_sheared"), "sheared");
  sound(alpaca, "the call is over");
});

test("1.2.1: the cowbell's far animals can find their way: a called one looks as far as the bell reaches", () => {
  for (const { id } of ACTION_ANIMALS) {
    const animal = ranch(id, 2, "female");
    animal.triggerEvent(`${NS}:called`);
    assert(animal.getComponent("minecraft:follow_range")?.max >= animal.getComponent(TEMPT).within_radius, `${id}: follow_range covers the call`);
  }
});

test("1.2.1: no animal is as wide as a block: a wider one never finds its way out of a fence corner", () => {
  for (const { id } of ACTION_ANIMALS) {
    const { width } = JSON.parse(readJson(`packs/BP/entities/${id}.json`, "utf8"))["minecraft:entity"].components["minecraft:collision_box"];
    assert(width <= 0.9, `${id}: ${width}`);
  }
});

test("1.2.1: days away from the players make no animal ill; two days at home without water do", () => {
  clearWorld();
  world.setDynamicProperty(disease.CFG_DISEASE, true);
  const cow = ranch("cow", 2, "female");
  for (const need of ["water", "clean"]) care.mark(cow, need);
  __skipTime(3 * 24000);
  equal(disease.riskOf(cow), null, "back after three days: before the day is settled");
  care.ensureSettled(cow);
  equal(disease.riskOf(cow), null, "and after it");
  __skipTime(24000);
  equal(disease.riskOf(cow), "thirst", "a day at home with nothing to drink: before the day is settled");
  care.ensureSettled(cow);
  equal(disease.riskOf(cow), "thirst", "and after it");
});

test("1.2.1: a water trough that has run dry still counts the days: its animals can fall ill of thirst", () => {
  clearWorld();
  world.setDynamicProperty(disease.CFG_DISEASE, true);
  place("water_trough", at(4), { water: 1 });
  const cow = ranch("cow", 2, "female");
  runBlockClock();
  assert(care.isMarkedToday(cow, "water"), "drank the last of it");
  for (let day = 1; day <= 2; day++) {
    __skipTime(24000);
    runBlockClock();
    equal(disease.riskOf(cow), day === 1 ? null : "thirst", `day ${day} at the dry trough`);
  }
});

test("1.2.1: a plain bucket gets no milk from a sick cow, and is not stopped at a healthy one", () => {
  clearWorld();
  world.setDynamicProperty(disease.CFG_DISEASE, true);
  const player = __newPlayer(at(0));
  hold(player, "minecraft:bucket");
  const cow = ranch("cow", 2, "female");
  assert(!__interact(player, cow), "healthy: the game's own milking");
  cow.setDynamicProperty(disease.SICK, true);
  assert(__interact(player, cow), "sick: refused");
});

test("1.2.1: animals left asleep on land that stays loaded get up in the morning, however far the player is", () => {
  clearWorld();
  const player = __newPlayer(at(0, -10));
  const cow = ranch("cow", 2, "female");
  toTimeOfDay(14000);
  sleep.settleSleep();
  assert(asleep(cow), "asleep");
  player.location = { x: 500, y: 64, z: 500 };
  sleep.settleSleep();
  assert(asleep(cow), "still, at night");
  toTimeOfDay(23100);
  sleep.settleSleep();
  __advance(sleep.WAKE_SPREAD + 1);
  assert(!asleep(cow), "up in the morning");
});

test("1.2.1: a bell rung in the tick an animal lies down wakes it", () => {
  clearWorld();
  const cow = ranch("cow", 1, "female");
  system.run(() => {
    sleep.fallAsleep(cow);
    sleep.wakeUp(cow, "cowbell");
  });
  __advance(3);
  assert(!asleep(cow), "up");
  assert(speedOf(cow) > 0, "and walking");
});

test("1.2.1: a tool used by a player who leaves, or a click at the rim of the loaded area, raises no error", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  hold(player, `${NS}:ranch_notebook`);
  const itemStack = player.inventory.getItem(player.selectedSlotIndex);
  player.isValid = false;
  player.getEntitiesFromViewDirection = () => {
    throw new Error("InvalidEntityError");
  };
  world.afterEvents.itemUse.fire({ source: player, itemStack });

  clearWorld();
  const other = __newPlayer(at(0));
  const block = __place(overworld, { x: 1, y: 64, z: 0 }, `${NS}:shaft`, {});
  overworld.notTicking.add(block.key);
  const warned = [];
  const { warn } = console;
  console.warn = (text) => warned.push(text);
  try {
    for (const item of [`${NS}:machine_oil`, `${NS}:fertilizer`]) {
      hold(other, item);
      world.beforeEvents.playerInteractWithBlock.fire({ player: other, block, isFirstEvent: true, itemStack: other.inventory.getItem(other.selectedSlotIndex), cancel: false });
      world.afterEvents.playerInteractWithBlock.fire({ player: other, block });
    }
    COMPONENTS[`${NS}:fertilizer`].onUseOn({ source: other, block });
  } finally {
    console.warn = warn;
    overworld.notTicking.delete(block.key);
  }
  equal(warned.length, 0, "nothing in the log");
});

test("1.2.1: leads reach 10 blocks: the near animals are tied or handed back, a far one keeps its lead", () => {
  const holderOf = (animal) => animal.getComponent("minecraft:leashable").leashHolder;
  const led = (type, x, player) => {
    const animal = ranch(type, x, "female");
    animal.leashedTo = player;
    return animal;
  };
  clearWorld();
  const player = __newPlayer(at(4));
  const post = place("hitching_post", at(0), {});
  const far = led("cow", 11.5, player);
  const near = led("goat", 9, player);
  POST.onPlayerInteract({ block: post, player });
  __advance(1);
  const knot = overworld.getEntities({ type: "kaleidoscope_ranching:hitch_knot" })[0];
  equal(holderOf(near), knot, "9 blocks: tied");
  equal(holderOf(far), player, "11 blocks: still on the player's lead");
  assert(overworld.sounds.some((s) => s.id === "leashknot.place"), "the knot is heard");
  far.remove();
  // Handing back: one stands on the other side of the post, over 10 blocks from the player.
  const beyond = led("cow", -7, knot);
  POST.onPlayerInteract({ block: post, player });
  __advance(1);
  equal(holderOf(beyond), knot, "11 blocks from the player: stays tied");
  equal(holderOf(near), player, "the next one is handed back all the same");
  assert(overworld.sounds.some((s) => s.id === "leashknot.break"), "heard as well");
  near.remove();
  POST.onPlayerInteract({ block: post, player });
  __advance(1);
  refused(player, "nobody within reach of a lead");
  // The milking rack and the treadmill say no instead of failing.
  const TREADMILL = COMPONENTS[`${NS}:treadmill`];
  for (const [id, component] of [["milking_rack", MILKING_RACK], ["treadmill", TREADMILL]]) {
    clearWorld();
    const farmer = __newPlayer(at(4));
    const block = place(id, at(0), {});
    const cow = led("cow", 2, farmer);
    const press = () => {
      component.onPlayerInteract({ block, player: farmer });
      __advance(1);
    };
    press();
    const tiedTo = holderOf(cow);
    assert(tiedTo !== farmer, `${id}: tied`);
    cow.location = at(-7);
    press();
    equal(holderOf(cow), tiedTo, `${id}: too far to hand back`);
    refused(farmer, `${id}: out of reach`);
  }
});

test("1.2.1: an alpaca whose fleece grows back during a cowbell call stops following the bell", () => {
  const alpaca = ranch("alpaca", 2, "female");
  for (const event of ["shear", "called", "regrow_wool"]) alpaca.triggerEvent(`${NS}:${event}`);
  const items = JSON.stringify(alpaca.getComponent(TEMPT)?.items ?? []);
  assert(items.includes("minecraft:wheat"), "follows food");
  assert(!items.includes(`${NS}:cowbell`), "the call is over");
});

test("1.2.1: sneaking shears that just took a blanket off do not shear on a quick second click", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const sheep = ranch("sheep", 1);
  hold(player, "kaleidoscope_ranching:animal_blanket");
  __interact(player, sheep);
  __advance(1);
  hold(player, "minecraft:shears");
  player.isSneaking = true;
  const shorn = () => sheep.hasComponent("minecraft:is_sheared");
  for (let i = 0; i < 4; i++) {
    __interact(player, sheep);
    __advance(3);
  }
  equal(player.inventory.count("kaleidoscope_ranching:animal_blanket"), 1, "the blanket is off");
  assert(!shorn(), "four clicks in 16 ticks: not shorn");
  player.isSneaking = false;
  const other = ranch("sheep", 2);
  __interact(player, other);
  assert(other.hasComponent("minecraft:is_sheared"), "another sheep is shorn at once");
  player.isSneaking = true;
  __advance(10);
  __interact(player, sheep);
  assert(shorn(), "a second later sneaking shears shear as before");
});

const rackSystem = await import("../../packs/BP/scripts/systems/butcherRack.js");
const processing = await import("../../packs/BP/scripts/data/processing.js");
/** How each strip on a rack looks, slot 1 first: "dried", "half" or "fresh". */
function stripsOn(rack) {
  const row = rack.permutation.getState("kaleidoscope_ranching:drying") ?? 0;
  const col = rack.permutation.getState("kaleidoscope_ranching:drying_mix") ?? 0;
  const look = processing.DRYING_LOOKS[row]?.[col];
  assert(look, `rack states ${row}/${col} name a look`);
  return processing.DRYING_STAGES.flatMap((stage, n) => Array(look[n]).fill(stage));
}

test("1.1: each drying strip darkens on its own clock: fresh, half dry, dried", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = rackAt();
  const DAY = 24000;
  hold(player, "kaleidoscope_ranching:pork_belly", 1);
  use(RACK, rack, player);
  equal(stripsOn(rack).join(), "fresh", "just hung");
  __skipTime(DAY);
  hold(player, "kaleidoscope_ranching:beef_shank", 1);
  use(RACK, rack, player);
  equal(stripsOn(rack).join(), "fresh,fresh", "a day in, the belly is not half dry yet");
  __skipTime(DAY * 0.6);
  runBlockClock();
  equal(stripsOn(rack).join(), "half,fresh", "the belly turns half dry by itself at 1.5 days");
  __skipTime(DAY);
  runBlockClock();
  equal(stripsOn(rack).join(), "half,half", "the shank follows");
  hold(player, "kaleidoscope_ranching:duck_leg", 1);
  use(RACK, rack, player);
  equal(stripsOn(rack).join(), "half,half,fresh", "a new piece hangs fresh");
  __skipTime(DAY * 0.5);
  runBlockClock();
  equal(stripsOn(rack).join(), "dried,half,fresh", "the belly is done after three days");
  hold(player, "minecraft:stick", 1);
  use(RACK, rack, player);
  equal(player.inventory.count("kaleidoscope_ranching:cured_pork_belly"), 1, "the dried one comes down");
  equal(stripsOn(rack).join(), "half,fresh", "the others keep their looks");
  __skipTime(DAY * 3);
  runBlockClock();
  equal(stripsOn(rack).join(), "dried,dried", "both done");
  use(RACK, rack, player);
  equal(stripsOn(rack).join(), "", "all down");
  __skipTime(DAY);
  runBlockClock();
  equal(stripsOn(rack).join(), "", "an empty rack stays empty");
});

test("1.1: a salted strip darkens a day sooner than a plain one and comes down first", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = rackAt();
  const DAY = 24000;
  player.selectedSlotIndex = 0;
  hold(player, "kaleidoscope_ranching:beef_shank", 1);
  use(RACK, rack, player);
  player.inventory.setItem(5, new ItemStack("kaleidoscope_fishing:sea_salt", 1));
  hold(player, "kaleidoscope_ranching:pork_belly", 1);
  use(RACK, rack, player);
  equal(player.inventory.count("kaleidoscope_fishing:sea_salt"), 0, "the salt went on the belly");
  equal(stripsOn(rack).join(), "fresh,fresh", "both hung fresh");
  __skipTime(DAY);
  runBlockClock();
  equal(stripsOn(rack).join(), "half,fresh", "the salted belly is half dry after one day, the shank not");
  __skipTime(DAY);
  runBlockClock();
  equal(stripsOn(rack).join(), "dried,half", "the salted belly is done after two days, the shank half dry");
  hold(player, "minecraft:stick", 1);
  use(RACK, rack, player);
  equal(player.inventory.count("kaleidoscope_ranching:cured_pork_belly"), 1, "the salted belly comes down first");
  equal(player.inventory.count("kaleidoscope_ranching:beef_jerky"), 0, "the shank stays");
  equal(stripsOn(rack).join(), "half", "the shank keeps its look");
  __skipTime(DAY);
  runBlockClock();
  equal(stripsOn(rack).join(), "dried", "the shank is done after three days");
  use(RACK, rack, player);
  equal(player.inventory.count("kaleidoscope_ranching:beef_jerky"), 1, "then the shank comes down");
  equal(stripsOn(rack).join(), "", "all down");
});

/** Evaluates the bone_visibility Molang the rack uses: q.block_state('…') == n, &&, ||, (), false. */
function molang(source, states) {
  const tokens = source.match(/q\.block_state\('[^']+'\)|==|&&|\|\||\(|\)|-?\d+|false|true|\S/g);
  let at = 0;
  const peek = () => tokens[at];
  const take = (want) => {
    const token = tokens[at++];
    if (want !== undefined && token !== want) throw new Error(`molang: expected ${want}, got ${token} in ${source}`);
    return token;
  };
  const value = () => {
    const token = take();
    if (token === "(") {
      const inner = or();
      take(")");
      return inner;
    }
    if (token === "false") return false;
    if (token === "true") return true;
    if (/^-?\d+$/.test(token)) return Number(token);
    const name = token.match(/^q\.block_state\('([^']+)'\)$/)?.[1];
    if (!name) throw new Error(`molang: unexpected ${token} in ${source}`);
    if (!(name in states)) throw new Error(`molang: unknown state ${name}`);
    return states[name];
  };
  const compare = () => {
    const left = value();
    if (peek() !== "==") return left;
    take("==");
    return left === value();
  };
  const and = () => {
    let result = compare();
    while (peek() === "&&") {
      take("&&");
      result = compare() && result;
    }
    return result;
  };
  const or = () => {
    let result = and();
    while (peek() === "||") {
      take("||");
      result = and() || result;
    }
    return result;
  };
  const result = or();
  if (at !== tokens.length) throw new Error(`molang: trailing ${tokens.slice(at).join(" ")} in ${source}`);
  return Boolean(result);
}

test("1.1: the generated rack bone rules show exactly the strips each drying look stands for", () => {
  const rack = JSON.parse(readFileSync("packs/BP/blocks/r_butcher_rack.json", "utf8"))["minecraft:block"];
  const states = rack.description.states;
  const rules = Object.entries(rack.components["minecraft:geometry"].bone_visibility).filter(([bone]) => bone.startsWith("dry_"));
  assert(rules.length === processing.DRYING_SLOTS * (1 + processing.DRYING_STAGES.length), "a twine and three strips per slot");
  let checked = 0;
  for (const row of states["kaleidoscope_ranching:drying"]) {
    for (const col of states["kaleidoscope_ranching:drying_mix"]) {
      const at = { "kaleidoscope_ranching:drying": row, "kaleidoscope_ranching:drying_mix": col };
      const strips = processing.DRYING_STAGES.flatMap((stage, n) => Array(processing.DRYING_LOOKS[row][col][n]).fill(stage));
      const wanted = strips.flatMap((stage, n) => [`dry_${n + 1}`, `dry_${n + 1}_${stage}`]).sort();
      const shown = rules.filter(([, rule]) => molang(rule, at)).map(([bone]) => bone).sort();
      equal(shown.join(), wanted.join(), `look ${row}/${col} (${strips.join() || "empty"})`);
      checked++;
    }
  }
  equal(checked, 35, "every look checked");
});

test("1.1: a rack saved with pieces drying shows each one's stage after loading and keeps updating", () => {
  clearWorld();
  const DAY = 24000;
  const rack = rackAt(14);
  rack.setPermutation(rack.permutation.withState("kaleidoscope_ranching:drying", 3)); // as an older build left it
  const now = world.getAbsoluteTime();
  world.setDynamicProperty(
    "kaleidoscope_ranching:block:minecraft:overworld:14,64,0",
    JSON.stringify({ type: "kaleidoscope_ranching:butcher_rack", data: { drying: [
      { item: "kaleidoscope_ranching:pork_belly", start: now - DAY * 3 - 10 },
      { item: "kaleidoscope_ranching:raw_sausage", start: now - DAY * 2 },
      { item: "kaleidoscope_ranching:beef_shank", start: now - DAY / 2 },
    ] } })
  );
  equal(rackSystem.showSavedDrying(), 0, "nothing left to show");
  equal(stripsOn(rack).join(), "dried,half,fresh", "each piece by its own age");
  __skipTime(DAY);
  runBlockClock();
  equal(stripsOn(rack).join(), "dried,dried,half", "the clock keeps a loaded rack up to date");
});


test("1.1: a rack saved with pieces drying before they were drawn shows them once the world loads", () => {
  clearWorld();
  const rack = rackAt(12);
  const now = world.getAbsoluteTime();
  world.setDynamicProperty(
    "kaleidoscope_ranching:block:minecraft:overworld:12,64,0",
    JSON.stringify({ type: "kaleidoscope_ranching:butcher_rack", data: { drying: [{ item: "kaleidoscope_ranching:raw_sausage", start: now }, { item: "kaleidoscope_ranching:pork_belly", start: now }] } })
  );
  equal(rackSystem.showSavedDrying(), 0, "nothing left to show");
  equal(stripsOn(rack).length, 2, "two pieces shown");
});

test("1.1: the butcher rack shows how many pieces are air-drying", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = rackAt();
  const shown = () => stripsOn(rack).length;
  equal(shown(), 0, "nothing hangs on a new rack");
  hold(player, "kaleidoscope_ranching:pork_belly", 1);
  use(RACK, rack, player);
  equal(shown(), 1, "one piece");
  __skipTime(24000 * 2);
  hold(player, "kaleidoscope_ranching:beef_shank", 2);
  use(RACK, rack, player);
  use(RACK, rack, player);
  equal(shown(), 3, "three pieces");
  __skipTime(24000);
  use(RACK, rack, player);
  equal(shown(), 2, "the finished belly came down");
  __skipTime(24000 * 3);
  use(RACK, rack, player);
  equal(shown(), 0, "all down");
  player.inventory.setItem(8, carcassFrom("chicken", "female"));
  player.selectedSlotIndex = 8;
  use(RACK, rack, player);
  equal(shown(), 0, "a carcass is not a drying piece");
});

// --- Station stages: the contents change colour as a job advances ------------------

const STAGE = "kaleidoscope_ranching:stage";
const BUSY = "kaleidoscope_ranching:busy";
const shownStage = (block) => (block.permutation.getState(BUSY) ? block.permutation.getState(STAGE) : 0);

test("stages: a station's job shows stage 1, 2, 3 as time passes, then idle once collected", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const press = stationAt("cheese_press");
  hold(player, "kaleidoscope_ranching:cow_milk", 3); // half a day: 12000 ticks
  use(STATION, press, player);
  equal(shownStage(press), 1, "just started");
  __advance(4100);
  equal(shownStage(press), 2, "a third of the way");
  __advance(4000);
  equal(shownStage(press), 3, "two thirds of the way");
  __advance(4000);
  equal(shownStage(press), 3, "finished, waiting to be taken");
  hold(player, "minecraft:stick", 1);
  use(STATION, press, player);
  equal(player.inventory.count("kaleidoscope_ranching:fresh_cheese"), 1, "collected");
  equal(shownStage(press), 0, "idle again");
});

test("stages: a short churn (shorter than a clock pass) still goes through its stages", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const churn = stationAt("butter_churn");
  hold(player, "kaleidoscope_ranching:cow_milk", 2); // butter: 600 ticks
  use(STATION, churn, player);
  equal(shownStage(churn), 1, "cream");
  __advance(210);
  equal(shownStage(churn), 2, "lumpy cream");
  __advance(200);
  equal(shownStage(churn), 3, "butter");
});

test("stages: an automated station shows its stages on the clock and goes idle when emptied", () => {
  clearWorld();
  const wheel = __place(overworld, { x: 0, y: 64, z: 0 }, "kaleidoscope_ranching:spinning_wheel", { [BUSY]: false });
  const above = hopperAt({ x: 0, y: 65, z: 0 });
  hopperAt({ x: 0, y: 63, z: 0 });
  hopperItems(above).addItem(new ItemStack("minecraft:white_wool", 1)); // 12000 ticks
  tickAutoStation(wheel);
  equal(shownStage(wheel), 1, "wool");
  __skipTime(4500);
  tickAutoStation(wheel);
  equal(shownStage(wheel), 2, "half spun");
  __skipTime(4500);
  tickAutoStation(wheel);
  equal(shownStage(wheel), 3, "yarn");
  __skipTime(3000);
  tickAutoStation(wheel);
  equal(shownStage(wheel), 0, "unloaded, nothing more to spin");
});

test("stages: a station saved mid-job shows its stage after a reload", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = stationAt("tanning_rack");
  hold(player, "kaleidoscope_ranching:raw_hide", 1); // a day: 24000 ticks
  __click(player, rack);
  // A save from before stages: the block only knows it is busy; timers of the old session are gone.
  __place(overworld, rack.location, "kaleidoscope_ranching:tanning_rack", { [BUSY]: true });
  __skipTime(10000);
  runBlockClock();
  equal(shownStage(rack), 2, "the ranch clock catches up");
  // A rack the clock has never seen (worked in an old save, never used since): using it shows the stage.
  for (const key of world.getDynamicPropertyIds()) if (key.includes("registry")) world.setDynamicProperty(key, undefined);
  __place(overworld, rack.location, "kaleidoscope_ranching:tanning_rack", { [BUSY]: true });
  __skipTime(8000);
  hold(player, "minecraft:stick", 1);
  __click(player, rack);
  equal(shownStage(rack), 3, "late in the job");
  equal(player.inventory.count("minecraft:leather"), 0, "not finished yet");
});

test("stages: collecting leaves the raw states idle (busy false, stage 1)", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const churn = stationAt("butter_churn");
  hold(player, "kaleidoscope_ranching:cow_milk", 2);
  use(STATION, churn, player);
  __advance(700);
  equal(churn.permutation.getState(STAGE), 3, "butter");
  hold(player, "minecraft:stick", 1);
  use(STATION, churn, player);
  equal(churn.permutation.getState(BUSY), false, "not busy");
  equal(churn.permutation.getState(STAGE), 1, "stage back to 1");
});

for (const [label, fillBelow] of [["no container below", false], ["a full container below", true]]) {
  test(`stages: a finished automated batch with ${label} shows stage 3 after a reload`, () => {
    clearWorld();
    const wheel = __place(overworld, { x: 0, y: 64, z: 0 }, "kaleidoscope_ranching:spinning_wheel", { [BUSY]: false });
    hopperItems(hopperAt({ x: 0, y: 65, z: 0 })).addItem(new ItemStack("minecraft:white_wool", 1));
    if (fillBelow) {
      const below = hopperItems(hopperAt({ x: 0, y: 63, z: 0 }));
      for (let n = 0; n < below.size; n++) below.setItem(n, new ItemStack("minecraft:cobblestone", 64));
    }
    tickAutoStation(wheel);
    equal(shownStage(wheel), 1, "started");
    // Reload: the permutation is as saved, the timers are gone (skipTime runs none).
    __place(overworld, wheel.location, "kaleidoscope_ranching:spinning_wheel", { [BUSY]: true, [STAGE]: 1 });
    __skipTime(12500);
    tickAutoStation(wheel);
    equal(shownStage(wheel), 3, "ready to collect");
  });
}

test("stages: a stage timer does nothing once the station was broken or replaced", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const press = stationAt("cheese_press");
  hold(player, "kaleidoscope_ranching:cow_milk", 3);
  use(STATION, press, player);
  breakBlock(STATION, press);
  const fresh = stationAt("cheese_press");
  __advance(4100);
  equal(fresh.permutation.getState(BUSY), false, "a new press stays idle");
  equal(fresh.permutation.getState(STAGE), undefined, "and untouched");
  // A job started later: the first job's timers must not move it on.
  hold(player, "kaleidoscope_ranching:cow_milk", 3);
  use(STATION, fresh, player);
  __advance(4000); // the first job's second timer fires now; the new job is a third in
  equal(shownStage(fresh), 2, "follows its own start");
  __place(overworld, fresh.location, "kaleidoscope_ranching:aging_rack", { [BUSY]: false });
  __advance(4100);
  equal(overworld.getBlock(fresh.location).permutation.getState(BUSY), false, "another block is left alone");
});

test("stages: an old-save batch without its stored ticks uses the recipe's time", () => {
  clearWorld();
  const press = __place(overworld, { x: 0, y: 64, z: 0 }, "kaleidoscope_ranching:cheese_press", { [BUSY]: true });
  blockStore.setBlockData(press, {
    recipe: "press/fresh_cheese", start: world.getAbsoluteTime() - 7000,
    outputs: [{ item: "kaleidoscope_ranching:fresh_cheese", count: 1 }], refund: [],
  });
  trackBlock(press);
  runBlockClock();
  equal(shownStage(press), 2, "7000 of 12000 ticks");
});

// --- Convenience update, phase 1 --------------------------------------------------------

const { STROKE_GAP } = await import("../../packs/BP/scripts/systems/butcherRack.js");
const { MILK_GAP } = await import("../../packs/BP/scripts/systems/milking.js");

/** A station between two hoppers, on the block clock as placing it would put it. */
function stationBetweenHoppers(id) {
  const station = __place(overworld, { x: 0, y: 64, z: 0 }, `${NS}:${id}`, { [BUSY]: false, [STAGE]: 1 });
  trackBlock(station);
  return { station, above: hopperItems(hopperAt({ x: 0, y: 65, z: 0 })), below: hopperItems(hopperAt({ x: 0, y: 63, z: 0 })) };
}

test("convenience: the churn, press, jar, vat and tanning rack load from above and unload below on the clock", () => {
  const cases = [
    ["butter_churn", [["cow_milk", 2]], 600, [["butter", 1]]],
    ["cheese_press", [["cow_milk", 3]], 12000, [["fresh_cheese", 1], ["whey", 1]]],
    ["fermenting_jar", [["goat_milk", 1]], DAY, [["yogurt", 1]]],
    ["pickling_vat", [["duck_egg", 4], ["minecraft:clay_ball", 1]], 2 * DAY, [["salted_duck_egg", 4]]],
    ["tanning_rack", [["raw_hide", 1]], DAY, [["minecraft:leather", 1]]],
  ];
  const full = (id) => (id.includes(":") ? id : `${NS}:${id}`);
  for (const [id, inputs, ticks, outputs] of cases) {
    clearWorld();
    const { station, above, below } = stationBetweenHoppers(id);
    for (const [item, n] of inputs) above.addItem(new ItemStack(full(item), n));
    runBlockClock();
    equal(overworld.getBlock(station.location).permutation.getState(BUSY), true, `${id} started on its own`);
    for (const [item] of inputs) equal(above.count(full(item)), 0, `${id} took ${item}`);
    __skipTime(ticks);
    runBlockClock();
    for (const [item, n] of outputs) equal(below.count(full(item)), n, `${id} put ${item} below`);
    equal(overworld.getBlock(station.location).permutation.getState(BUSY), false, `${id} idle again`);
  }
});

test("convenience: a batch put in by hand comes out below too; the aging rack is not automated", () => {
  clearWorld();
  const player = __newPlayer(at(3));
  const { station, below } = stationBetweenHoppers("cheese_press");
  hold(player, `${NS}:whey`, 3);
  use(STATION, station, player);
  __skipTime(6000);
  runBlockClock();
  equal(below.count(`${NS}:ricotta`), 1, "ricotta below");
  noText(player, "automation");

  clearWorld();
  const rack = stationBetweenHoppers("aging_rack");
  rack.above.addItem(new ItemStack(`${NS}:fresh_cheese`, 4));
  runBlockClock();
  equal(overworld.getBlock(rack.station.location).permutation.getState(BUSY), false, "the aging rack waits for a hand");
  equal(rack.above.count(`${NS}:fresh_cheese`), 4, "cheese left above");
});

test("convenience: sneaking with a blade cuts the whole carcass, one stroke after another", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = rackAt();
  player.inventory.setItem(0, carcassFrom("cow", "male"));
  use(RACK, rack, player);
  hold(player, "minecraft:iron_sword");
  player.isSneaking = true;
  const strokes = () => overworld.sounds.filter((s) => s.id === "dig.cloth").length;
  overworld.sounds = [];
  use(RACK, rack, player);
  equal(strokes(), 1, "the first stroke at once");
  use(RACK, rack, player); // during the run: ignored, no extra stroke
  equal(strokes(), 1, "a second use does not cut again");
  __advance(STROKE_GAP);
  equal(strokes(), 2, "the next stroke a moment later");
  __advance(STROKE_GAP * 20);
  equal(rack.permutation.getState("kaleidoscope_ranching:carcass"), "none", "rack emptied");
  for (const id of ["minecraft:beef", `${NS}:beef_brisket`, `${NS}:large_bone`, `${NS}:cattle_horn`]) {
    assert(player.inventory.count(id) > 0, `got ${id}`);
  }
  assert(strokes() > 3, "every stroke heard");
  noText(player, "cutting through");
  // The rack is free again: a normal use hangs the next carcass.
  player.isSneaking = false;
  player.inventory.setItem(1, carcassFrom("pig", "female"));
  player.selectedSlotIndex = 1;
  use(RACK, rack, player);
  equal(rack.permutation.getState("kaleidoscope_ranching:carcass"), "pig", "a new carcass hangs");
});

test("convenience: breaking the rack mid-run stops the strokes; the rest drop once", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = rackAt();
  player.inventory.setItem(0, carcassFrom("cow", "female"));
  use(RACK, rack, player);
  hold(player, "minecraft:iron_sword");
  player.isSneaking = true;
  use(RACK, rack, player);
  breakBlock(RACK, rack);
  const dropped = overworld.items.length;
  assert(dropped > 0, "remaining cuts dropped");
  const before = overworld.sounds.filter((s) => s.id === "dig.cloth").length;
  __advance(STROKE_GAP * 20);
  equal(overworld.sounds.filter((s) => s.id === "dig.cloth").length, before, "no stroke after the break");
  equal(overworld.items.length, dropped, "nothing more dropped");
});

test("convenience: sneaking with the pail milks every ready female within 3 blocks while bottles last", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const cows = [1, 2, 3].map((x) => ranch("cow", x, "female"));
  const goat = ranch("goat", 3, "female", 1);
  const far = ranch("cow", 10, "female");
  const bull = ranch("cow", 2, "male", 1);
  for (const animal of [...cows, goat, far, bull]) {
    care.setAffection(animal, 100);
    careFor(animal, 3);
  }
  player.inventory.setItem(1, new ItemStack("minecraft:glass_bottle", 3));
  hold(player, `${NS}:milking_pail`);
  player.isSneaking = true;
  overworld.sounds = [];
  __interact(player, cows[0]);
  const milkings = () => overworld.sounds.filter((s) => s.id === "mob.cow.milk").length;
  equal(milkings(), 1, "the first at once");
  __advance(MILK_GAP * 10);
  equal(milkings(), 3, "one after another, until the bottles ran out");
  equal(player.inventory.count("minecraft:glass_bottle"), 0, "three bottles used");
  equal(player.inventory.count(`${NS}:cow_milk`) + player.inventory.count(`${NS}:goat_milk`), 3, "three bottles of milk");
  player.inventory.setItem(2, new ItemStack("minecraft:glass_bottle", 4));
  __interact(player, cows[0]); // she is milked already: the one left near her still has milk
  __advance(MILK_GAP * 10);
  equal(milkings(), 4, "the fourth female near by");
  equal(player.inventory.count("minecraft:glass_bottle"), 3, "one more bottle");
  equal(far.getDynamicProperty("kaleidoscope_ranching:last_milked_day"), undefined, "a cow 10 blocks away is left");
  equal(bull.getDynamicProperty("kaleidoscope_ranching:last_milked_day"), undefined, "the bull is left");
  noText(player, "milking all");
  __interact(player, cows[1]);
  __advance(MILK_GAP * 10);
  refused(player, "nobody near has milk left today");
});

test("convenience: a water bottle adds one level to the water trough and gives the bottle back", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const trough = place("water_trough", at(2), { water: 0 });
  const bottle = (effect = "minecraft:water") => {
    const stack = new ItemStack("minecraft:potion", 1);
    stack.potion = { potionEffectType: { id: effect } };
    return stack;
  };
  player.inventory.setItem(0, bottle());
  waterTroughComponent.onPlayerInteract({ block: trough, player, dimension: overworld });
  equal(trough.permutation.getState(`${NS}:water`), 1, "one level");
  equal(player.inventory.count("minecraft:glass_bottle"), 1, "bottle back");
  equal(player.inventory.count("minecraft:potion"), 0, "water poured");
  player.inventory.setItem(0, bottle("minecraft:healing"));
  waterTroughComponent.onPlayerInteract({ block: trough, player, dimension: overworld });
  equal(trough.permutation.getState(`${NS}:water`), 1, "another potion is not water");
  hold(player, "minecraft:water_bucket");
  waterTroughComponent.onPlayerInteract({ block: trough, player, dimension: overworld });
  equal(trough.permutation.getState(`${NS}:water`), 3, "a bucket still fills it");
  player.inventory.setItem(0, bottle());
  waterTroughComponent.onPlayerInteract({ block: trough, player, dimension: overworld });
  refused(player, "already full");
  equal(player.inventory.count("minecraft:potion"), 1, "bottle kept");
});

test("convenience: an empty hand fills the water trough from a cauldron of water beside it", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const trough = place("water_trough", at(2), { water: 1 });
  const cauldron = __place(overworld, { x: 3, y: 64, z: 0 }, "minecraft:cauldron", { fill_level: 6, cauldron_liquid: "water" });
  player.inventory.setItem(0, undefined);
  waterTroughComponent.onPlayerInteract({ block: trough, player, dimension: overworld });
  equal(trough.permutation.getState(`${NS}:water`), 3, "filled to the top");
  equal(overworld.getBlock(cauldron.location).permutation.getState("fill_level"), 2, "two bottles' worth taken");
  const lava = __place(overworld, { x: 1, y: 64, z: 0 }, "minecraft:cauldron", { fill_level: 6, cauldron_liquid: "lava" });
  trough.setPermutation(trough.permutation.withState(`${NS}:water`, 0));
  waterTroughComponent.onPlayerInteract({ block: trough, player, dimension: overworld });
  equal(trough.permutation.getState(`${NS}:water`), 1, "only the water cauldron's last level");
  equal(overworld.getBlock(lava.location).permutation.getState("fill_level"), 6, "lava left alone");
  noText(player, "cauldron");
});

// --- 1.5 便利企劃 第三階段: facilities (systems/facilities.js) -------------------------

const FAC = await import("../../packs/BP/scripts/systems/facilities.js");
const GROWTH = await import("../../packs/BP/scripts/systems/growth.js");
const SCRATCH_POST = COMPONENTS[`${NS}:scratching_post`];
const NURSING_TROUGH = COMPONENTS[`${NS}:nursing_trough`];
const HOOK_RACK = COMPONENTS[`${NS}:carcass_hook_rack`];
const STALL = COMPONENTS[`${NS}:milking_stall`];
const hooks = (rack) => [1, 2, 3, 4].map((n) => state(rack, `hook_${n}`));
const freshHookRack = () => place("carcass_hook_rack", at(0), { hook_1: 0, hook_2: 0, hook_3: 0, hook_4: 0 });

test("facilities: each block is placed by its own item, which carries the icon", () => {
  assert(SCRATCH_POST && NURSING_TROUGH && HOOK_RACK && STALL, "components registered");
  for (const id of ["scratching_post", "nursing_trough", "carcass_hook_rack", "milking_stall"]) {
    const item = JSON.parse(readFileSync(new URL(`../../packs/BP/items/r_${id}.json`, import.meta.url), "utf8"))["minecraft:item"];
    equal(item.components["minecraft:block_placer"]?.block, `${NS}:${id}`, `${id} places its block`);
    equal(item.components["minecraft:block_placer"]?.replace_block_item, true, `${id} is the block's item`);
    equal(item.components["minecraft:icon"], `kr_${id}`, `${id} icon`);
  }
});

test("scratching post: animals in reach are groomed once a day, with fur and a rub, no text", () => {
  clearWorld();
  const player = __newPlayer(at(0, -8));
  const post = place("scratching_post", at(0));
  const cow = ranch("cow", 2, "female");
  const sheep = ranch("sheep", 3, "female");
  const far = ranch("cow", 9, "female");
  care.mark(sheep, "groom"); // brushed by hand already
  overworld.particles = [];
  overworld.sounds = [];
  equal(FAC.tickScratchingPost(post), 1, "only the cow needed it");
  assert(care.isMarkedToday(cow, "groom"), "the cow rubbed against it");
  assert(!care.isMarkedToday(far, "groom"), "a cow 9 blocks away is not groomed");
  equal(FAC.tickScratchingPost(post), 0, "nobody left to groom today");
  assert(overworld.particles.some((p) => p.id === "minecraft:falling_dust_sand_particle"), "loose fur at the post");
  assert(overworld.sounds.some((s) => s.id === "dig.cloth"), "the rub is heard");
  equal(cow.getProperty(`${NS}:action`), "petted", "the cow leans into the post");
  noText(player, "scratching post");
  __skipTime(DAY);
  equal(FAC.tickScratchingPost(post), 2, "the next day both in reach rub again");
});

test("1.2.1: the scratching post's loose fur falls around the post, not inside it, and only when it can be seen", () => {
  const rub = (away, setting) => {
    clearWorld();
    world.setDynamicProperty("kr:cfg:block_fx", setting);
    __newPlayer(at(0, away));
    const post = place("scratching_post", at(0));
    ranch("cow", 2, "female");
    overworld.particles = [];
    equal(FAC.tickScratchingPost(post), 1, "one rub");
    return overworld.particles;
  };
  const fur = rub(-8);
  equal(fur.length, 6, "six tufts");
  for (const { location: { x, z } } of fur) assert(Math.hypot(x - 0.5, z - 0.5) > 3 / 16, "clear of the brushes (3 px)");
  equal(rub(-30).length, 0, "nobody near");
  equal(rub(-8, false).length, 0, "particles off in the settings");
  world.setDynamicProperty("kr:cfg:block_fx", undefined);
});

test("scratching post: a fed and watered animal not yet groomed walks to the post until groomed", () => {
  const cow = JSON.parse(readJson("packs/BP/entities/cow.json", "utf8"))["minecraft:entity"];
  const itchy = cow.component_groups[`${NS}:itchy`]?.["minecraft:behavior.move_to_block"];
  assert(itchy?.target_blocks.includes(`${NS}:scratching_post`), "the itchy group walks to the post");
  clearWorld();
  const heifer = ranch("cow", 2, "female");
  care.mark(heifer, "fed", { fed_tier: 1 });
  care.mark(heifer, "water");
  assert(heifer.groups.has(`${NS}:itchy`) && !heifer.groups.has(`${NS}:seeking`), "sated and itchy, never both");
  const post = place("scratching_post", at(0));
  FAC.tickScratchingPost(post);
  assert(!heifer.groups.has(`${NS}:itchy`), "groomed: stops looking for the post");
  const brushed = ranch("cow", 3, "female");
  care.mark(brushed, "groom");
  care.mark(brushed, "fed", { fed_tier: 1 });
  care.mark(brushed, "water");
  assert(!brushed.groups.has(`${NS}:itchy`), "already groomed: no need for the post");
});

test("nursing trough: milk bottles and buckets fill it, the level shows, milk only", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const trough = place("nursing_trough", at(0), { fill: 0 });
  hold(player, "minecraft:wheat", 1);
  use(NURSING_TROUGH, trough, player);
  refused(player, "not milk");
  hold(player, `${NS}:cow_milk`, 5);
  use(NURSING_TROUGH, trough, player);
  equal(player.inventory.count("minecraft:glass_bottle"), 1, "bottle back");
  equal(state(trough, "fill"), 1, "a little milk shows");
  player.isSneaking = true;
  use(NURSING_TROUGH, trough, player);
  player.isSneaking = false;
  equal(player.inventory.count(`${NS}:cow_milk`), 0, "the stack poured");
  equal(player.inventory.count("minecraft:glass_bottle"), 5, "every bottle back");
  hold(player, "minecraft:milk_bucket");
  use(NURSING_TROUGH, trough, player);
  equal(player.inventory.count("minecraft:bucket"), 1, "bucket back");
  equal(state(trough, "fill"), 2, "8 of 12 portions");
  hold(player, "minecraft:milk_bucket");
  use(NURSING_TROUGH, trough, player);
  equal(state(trough, "fill"), 3, "11 of 12: the top level");
  hold(player, "minecraft:milk_bucket");
  use(NURSING_TROUGH, trough, player);
  refused(player, "no room for another bucket");
  noText(player, "nursing trough");
});

test("audit: a creative player filling the nursing trough keeps the milk and gets no bottles or buckets", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  player.gameMode = "Creative";
  const trough = place("nursing_trough", at(0), { fill: 0 });
  for (const item of [`${NS}:cow_milk`, "minecraft:milk_bucket"]) {
    hold(player, item);
    use(NURSING_TROUGH, trough, player);
    equal(player.inventory.count(item), 1, `${item} kept`);
  }
  equal(blockData(trough, {}).portions, 4, "both went in");
  equal(player.inventory.count("minecraft:glass_bottle") + player.inventory.count("minecraft:bucket"), 0, "nothing handed back");
});

test("nursing trough: babies in reach drink a portion each pass; three drinks grow them up", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const trough = place("nursing_trough", at(0), { fill: 0 });
  hold(player, `${NS}:goat_milk`, 5);
  player.isSneaking = true;
  use(NURSING_TROUGH, trough, player);
  player.isSneaking = false;
  const calf = ranch("cow", 2, "female");
  calf.triggerEvent(`${NS}:become_baby`);
  const kid = ranch("goat", 3, "female");
  kid.triggerEvent(`${NS}:become_baby`);
  const chick = ranch("chicken", 1, "female");
  chick.triggerEvent(`${NS}:become_baby`);
  const adult = ranch("cow", 1, "female");
  FAC.tickNursingTrough(trough);
  equal(blockData(trough, {}).portions, 3, "two babies drank one each");
  assert(isBaby(calf) && isBaby(kid), "one drink is one feeding");
  FAC.tickNursingTrough(trough);
  equal(blockData(trough, {}).portions, 1, "two more");
  FAC.tickNursingTrough(trough);
  equal(blockData(trough, {}).portions, 0, "the last portion");
  equal([calf, kid].filter(isBaby).length, 1, "the one that had its third drink grew up");
  assert(isBaby(chick), "a chick does not nurse");
  equal(adult.getDynamicProperty(`${NS}:nursing_feeds`), undefined, "adults do not drink");
  equal(state(trough, "fill"), 0, "an empty trough shows empty");
  noText(player, "babies drinking");
});

test("1.2.1: a baby at the rim of the loaded area that has had its three drinks takes no more milk", () => {
  clearWorld();
  const trough = place("nursing_trough", at(0), { fill: 3 });
  blockStore.setBlockData(trough, { portions: 12 });
  const calf = ranch("cow", 2, "female");
  calf.triggerEvent(`${NS}:become_baby`);
  const { triggerEvent } = calf;
  calf.triggerEvent = () => {}; // it does not tick: the event waits
  for (let pass = 0; pass < 6; pass++) FAC.tickNursingTrough(trough);
  equal(blockData(trough, {}).portions, 9, "three portions, no more");
  calf.triggerEvent = triggerEvent;
  FAC.tickNursingTrough(trough);
  assert(!isBaby(calf), "grown once it ticks again");
  equal(blockData(trough, {}).portions, 9, "without another drink");
});

test("golden dandelion: pauses a Ranching baby like vanilla; paused babies skip the bottle and trough", () => {
  const cow = JSON.parse(readJson("packs/BP/entities/cow.json", "utf8"))["minecraft:entity"];
  const ageable = cow.component_groups[`${NS}:baby`]["minecraft:ageable"];
  assert(ageable.pause_growth_items.includes("minecraft:golden_dandelion"), "pause item");
  assert(ageable.reset_growth_items.includes("minecraft:golden_dandelion"), "resume item");
  clearWorld();
  const player = __newPlayer(at(0));
  const calf = ranch("cow", 1, "female");
  calf.triggerEvent(`${NS}:become_baby`);
  hold(player, "minecraft:golden_dandelion");
  equal(__interact(player, calf), false, "the engine still handles the flower (and uses it up)");
  assert(GROWTH.isGrowthPaused(calf), "paused");
  player.inventory.setItem(1, new ItemStack(`${NS}:cow_milk`, 3));
  hold(player, `${NS}:nursing_bottle`);
  __interact(player, calf);
  equal(player.inventory.count(`${NS}:cow_milk`), 3, "a paused calf takes no bottle");
  refused(player, "paused calf");
  const trough = place("nursing_trough", at(3), { fill: 0 });
  hold(player, "minecraft:milk_bucket");
  use(NURSING_TROUGH, trough, player);
  FAC.tickNursingTrough(trough);
  equal(blockData(trough, {}).portions, 3, "nor drinks at the trough");
  hold(player, "minecraft:golden_dandelion");
  __interact(player, calf);
  assert(!GROWTH.isGrowthPaused(calf), "a second flower lets it grow again");
  FAC.tickNursingTrough(trough);
  equal(blockData(trough, {}).portions, 2, "and it drinks again");
  const adult = ranch("cow", 2, "female");
  hold(player, "minecraft:golden_dandelion");
  __interact(player, adult);
  assert(!GROWTH.isGrowthPaused(adult), "adults are not marked");
});

test("carcass hook rack: hangs four, shows each, gives the last back whole", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = freshHookRack();
  for (const [type, sex] of [["cow", "male"], ["chicken", "female"], ["pig", "female"], ["sheep", "female"]]) {
    player.inventory.setItem(0, carcassFrom(type, sex));
    use(HOOK_RACK, rack, player);
  }
  equal(JSON.stringify(hooks(rack)), "[1,2,1,1]", "large, small, large, large on the hooks");
  player.inventory.setItem(0, carcassFrom("goat", "female"));
  use(HOOK_RACK, rack, player);
  refused(player, "every hook taken");
  player.inventory.setItem(0, undefined);
  use(HOOK_RACK, rack, player);
  equal(player.inventory.count(`${NS}:sheep_carcass`), 1, "the last one back whole");
  equal(hooks(rack)[3], 0, "its hook empty");
  breakBlock(HOOK_RACK, rack);
  equal(dropsOf(`${NS}:cow_carcass`).length, 1, "broken: the cow drops whole");
  equal(dropsOf(`${NS}:cow_carcass`)[0].item.getDynamicProperty(`${NS}:carcass_male`), true, "still a bull's");
  equal(dropsOf(`${NS}:chicken_carcass`).length + dropsOf(`${NS}:pig_carcass`).length, 2, "and the others");
});

test("carcass hook rack: sneaking with a blade cuts every carcass through, stroke by stroke", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const rack = freshHookRack();
  for (const [type, sex] of [["cow", "female"], ["chicken", "female"]]) {
    player.inventory.setItem(0, carcassFrom(type, sex));
    use(HOOK_RACK, rack, player);
  }
  hold(player, "minecraft:iron_sword");
  player.isSneaking = true;
  overworld.sounds = [];
  use(HOOK_RACK, rack, player);
  const strokes = () => overworld.sounds.filter((s) => s.id === "dig.cloth").length;
  equal(strokes(), 1, "the first stroke at once");
  use(HOOK_RACK, rack, player);
  equal(strokes(), 1, "a use mid-run does not cut again");
  __advance(STROKE_GAP * 60);
  equal(JSON.stringify(hooks(rack)), "[0,0,0,0]", "both cut through");
  assert(player.inventory.count("minecraft:beef") > 0, "the cow yielded beef");
  assert(strokes() > 4, "every stroke heard");
  noText(player, "hook rack");
});

test("milking stall: a row of stalls shares one bottle and one milk container", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const stalls = [0, 1, 2].map((x) => place("milking_stall", at(x)));
  const above = hopperAt({ x: 2, y: 65, z: 0 });
  const below = hopperAt({ x: 0, y: 63, z: 0 });
  hopperItems(above).addItem(new ItemStack("minecraft:glass_bottle", 5));
  equal(FAC.stallRow(stalls[1]).length, 3, "three stalls in the row");
  const cow = ranch("cow", 1, "female");
  cow.location = { x: 1.5, y: 64, z: 0.5 }; // standing in the middle stall
  const goat = ranch("goat", 0, "female");
  goat.location = { x: 0.5, y: 64, z: 0.5 };
  const bull = ranch("cow", 2, "male");
  bull.location = { x: 2.5, y: 64, z: 0.5 };
  for (const animal of [cow, goat, bull]) {
    care.setAffection(animal, 100);
    careFor(animal, 3);
  }
  for (const stall of stalls) FAC.tickMilkingStall(stall);
  equal(hopperItems(below).count(`${NS}:cow_milk`), 1, "the cow's milk below the first stall");
  equal(hopperItems(below).count(`${NS}:goat_milk`), 1, "the goat's too");
  equal(hopperItems(above).count("minecraft:glass_bottle"), 3, "bottles from the shared container");
  for (const stall of stalls) FAC.tickMilkingStall(stall);
  equal(hopperItems(below).count(`${NS}:cow_milk`) + hopperItems(below).count(`${NS}:goat_milk`), 2, "once a day");
  // Tying works as on the milking rack.
  const tied = ranch("cow", 6, "female");
  tied.getComponent("minecraft:leashable").leashTo(player);
  STALL.onPlayerInteract({ block: stalls[2], player });
  __advance(1);
  equal(FAC.stallAnimal(stalls[2]), tied, "tied to the third stall");
  noText(player, "milking stall");
});

// --- 1.2 料理擴充 ---------------------------------------------------------------

test("1.2 dishes: a crafting slot with alternatives makes one recipe each; the platter takes cooked meats by tag", () => {
  const recipe = (name) => JSON.parse(readFileSync(new URL(`../../packs/BP/recipes/${name}.json`, import.meta.url), "utf8"))["minecraft:recipe_shapeless"];
  const sundaes = ["r_m5_ice_cream_sundae", "r_m5_ice_cream_sundae_1", "r_m5_ice_cream_sundae_2"].map(recipe);
  equal(sundaes.map((r) => r.ingredients[0].item).join(), ["vanilla", "berry", "chocolate"].map((k) => `${NS}:${k}_ice_cream`).join(), "one sundae per ice cream");
  equal(sundaes.every((r) => r.result.item === `${NS}:ice_cream_sundae`), true, "all make the sundae");
  const platter = recipe("r_m5_roast_meat_platter");
  equal(platter.ingredients.map((i) => i.tag).join(), [1, 2, 3].map(() => `${NS}:cooked_meat`).join(), "three cooked meats by tag");
  const item = JSON.parse(readFileSync(new URL("../../packs/BP/items/r_cooked_alpaca_meat.json", import.meta.url), "utf8"))["minecraft:item"];
  equal(Object.keys(item.components).filter((k) => k === `tag:${NS}:cooked_meat`).length + (item.components["minecraft:tags"]?.tags ?? []).filter((t) => t === `${NS}:cooked_meat`).length, 1, "cooked alpaca meat carries the tag");
});

// --- 1.2 M16 動力系統 (systems/power.js) -------------------------------------------------

const POWER = await import("../../packs/BP/scripts/systems/power.js");
const POWER_DATA = await import("../../packs/BP/scripts/data/power.js");
const TEST_MILL = `${NS}:test_mill`;
let millWorking = true;
POWER.registerMachine(TEST_MILL, { demand: 2, working: () => millWorking });
const TEST_PRESS = `${NS}:test_press`;
POWER.registerMachine(TEST_PRESS, { demand: 6 });
/** Places a power block facing `facing` (the shaft lies along that axis). */
function power(id, location, states = {}, facing = "north") {
  const block = __place(overworld, location, id.includes(":") ? id : `${NS}:${id}`, {
    "minecraft:cardinal_direction": facing,
    ...Object.fromEntries(Object.entries(states).map(([k, v]) => [`${NS}:${k}`, v])),
  });
  trackBlock(block);
  return block;
}
const P = (x, y, z) => ({ x, y, z });
function freshPower() {
  clearWorld();
  POWER.resetPower();
  millWorking = true;
}
/** Places a power block as a player does: with its onPlace, and a tick for what follows it. */
function build(id, location, states, facing) {
  const block = power(id, location, states, facing);
  COMPONENTS[`${NS}:${id}`].onPlace({ block, previousBlock: { type: { id: "minecraft:air" } } });
  __advance(1);
  return block;
}
/** Breaks a block as a player does: both break events, then air. */
function breakIt(id, block) {
  const event = { block, dimension: overworld, brokenBlockPermutation: block.permutation };
  overworld.setBlockType(block.location, "minecraft:air");
  COMPONENTS[`${NS}:${id}`].onPlayerBreak(event);
  COMPONENTS[`${NS}:${id}`].onBreak(event);
  __advance(1);
}
/** Whether the block's moving part moves now (a player must be near). */
function turns(block) {
  const from = state(block, "turn");
  POWER.stepTurning();
  POWER.stepTurning();
  return state(block, "turn") !== from;
}
/** A water wheel at (0, 64, 0) over flowing water, shafts along z to `length`, then `end`. */
function wheelLine(length, end = TEST_MILL) {
  __place(overworld, P(0, 63, 0), "minecraft:flowing_water");
  const wheel = power("water_wheel", P(0, 64, 0), { turn: 0 });
  for (let z = 1; z <= length; z++) power("shaft", P(0, 64, z), { turn: 0, vertical: false });
  const machine = power(end, P(0, 64, length + 1));
  return { wheel, machine };
}

test("M16 power: every power block is placed by its own item with its icon; the drive belt is made of oiled leather", () => {
  for (const id of ["water_wheel", "windmill", "steam_boiler", "treadmill", "shaft", "gearbox", "belt_pulley", "clutch"]) {
    assert(COMPONENTS[`${NS}:${id}`], `${id} component registered`);
    const item = JSON.parse(readFileSync(new URL(`../../packs/BP/items/r_${id}.json`, import.meta.url), "utf8"))["minecraft:item"];
    equal(item.components["minecraft:block_placer"]?.block, `${NS}:${id}`, `${id} places its block`);
    const block = JSON.parse(readFileSync(new URL(`../../packs/BP/blocks/r_${id}.json`, import.meta.url), "utf8"))["minecraft:block"];
    assert(block.description.states[`${NS}:turn`]?.length === POWER_DATA.TURN_FRAMES, `${id} has the turn state`);
  }
  const belt = JSON.parse(readFileSync(new URL("../../packs/BP/recipes/r_drive_belt.json", import.meta.url), "utf8"))["minecraft:recipe_shaped"];
  equal(belt.key.L.item, `${NS}:oiled_leather`, "belt from oiled leather");
});

test("M16 power: a water wheel over flowing water drives a machine down a shaft; still water does not", () => {
  freshPower();
  const { wheel, machine } = wheelLine(3);
  equal(POWER.tickSource(wheel), 4, "4 power from the wheel");
  equal(POWER.machineSpeed(machine), 1, "the mill runs at full speed");
  const net = POWER.networkOf(machine);
  equal(net.keys.length, 5, "wheel, three shafts, mill");
  __place(overworld, P(0, 63, 0), "minecraft:water");
  __place(overworld, P(0, 62, 0), "minecraft:water");
  equal(POWER.tickSource(wheel), 0, "still water turns nothing");
  equal(POWER.machineSpeed(machine), 0, "no power, the mill stands");
  __place(overworld, P(0, 62, 0), "minecraft:flowing_water");
  equal(POWER.tickSource(wheel), 4, "flowing water two blocks down still counts");
});

test("1.2.1: a stream that has settled (water with a depth) still turns the wheel", () => {
  freshPower();
  const { wheel } = wheelLine(1);
  for (const depth of [3, 8]) {
    __place(overworld, P(0, 63, 0), "minecraft:water", { liquid_depth: depth });
    equal(POWER.tickSource(wheel), 4, `depth ${depth} runs`);
  }
  __place(overworld, P(0, 63, 0), "minecraft:water", { liquid_depth: 0 });
  equal(POWER.tickSource(wheel), 0, "a still source does not");
});

test("1.2.1: a wheel or windmill built beside a shaft turns it at once", () => {
  freshPower();
  __newPlayer(at(0));
  __place(overworld, P(0, 63, 0), "minecraft:flowing_water");
  const shaft = build("shaft", P(0, 64, 1), { turn: 0, vertical: false });
  assert(!turns(shaft), "no source yet");
  const wheel = build("water_wheel", P(0, 64, 0), { turn: 0 });
  assert(turns(shaft) && turns(wheel), "the wheel turns the shaft without waiting for the clock");
  const high = build("shaft", P(20, 64, 1), { turn: 0, vertical: false });
  build("windmill", P(20, 64, 0), { turn: 0 });
  assert(turns(high), "the windmill too");
});

test("M16 power: a shaft joins only along its axis; a gearbox turns the corner", () => {
  freshPower();
  const { wheel } = wheelLine(1);
  const side = power(TEST_PRESS, P(1, 64, 1));
  POWER.tickSource(wheel);
  equal(POWER.machineSpeed(side), 0, "beside a shaft lying along z: not joined");
  power("gearbox", P(0, 64, 1), { turn: 0 });
  POWER.invalidate();
  assert(POWER.machineSpeed(side) > 0, "a gearbox joins on every face");
  // A shaft facing east lies along x: it joins the press, not the line.
  freshPower();
  const line = wheelLine(1);
  power("shaft", P(0, 64, 1), { turn: 0, vertical: false }, "east");
  POWER.tickSource(line.wheel);
  equal(POWER.machineSpeed(line.machine), 0, "a crosswise shaft breaks the line");
});

test("M16 power: machines asking for more than the network gives all slow by the same share", () => {
  freshPower();
  const { wheel, machine } = wheelLine(1);
  const press = power(TEST_PRESS, P(0, 64, 3));
  POWER.tickSource(wheel);
  equal(POWER.powerOf(POWER.networkOf(machine)).demand, 8, "2 + 6 asked");
  equal(POWER.machineSpeed(machine), 0.5, "4 of 8: half speed");
  equal(POWER.machineSpeed(press), 0.5, "the press too");
  equal(POWER.turnSpeed(POWER.networkOf(machine)), 1, "the shaft turns slowly");
  millWorking = false;
  equal(POWER.machineSpeed(press), 4 / 6, "an idle mill asks for nothing: the press alone gets 4 of 6");
});

test("M16 power: a network of more than 64 blocks does not turn at all", () => {
  freshPower();
  const { wheel, machine } = wheelLine(POWER_DATA.NETWORK_LIMIT);
  POWER.tickSource(wheel);
  const net = POWER.networkOf(machine);
  assert(net.overloaded, "over the limit");
  equal(POWER.machineSpeed(machine), 0, "nothing turns");
  freshPower();
  const fits = wheelLine(POWER_DATA.NETWORK_LIMIT - 2);
  POWER.tickSource(fits.wheel);
  equal(POWER.networkOf(fits.machine).keys.length, POWER_DATA.NETWORK_LIMIT, "exactly 64 blocks");
  equal(POWER.machineSpeed(fits.machine), 1, "64 still turns");
});

test("1.2.1: the block that makes a network too long stops the line at once, with a low note and a puff", () => {
  freshPower();
  const player = __newPlayer(at(0));
  const { wheel } = wheelLine(POWER_DATA.NETWORK_LIMIT - 2, "shaft");
  POWER.tickSource(wheel);
  const shaft = overworld.getBlock(P(0, 64, 5));
  POWER.refreshAround(overworld, shaft.location);
  assert(turns(shaft), "64 turn");
  overworld.sounds = [];
  overworld.particles = [];
  const last = build("shaft", P(0, 64, POWER_DATA.NETWORK_LIMIT), { turn: 0, vertical: false });
  assert(!turns(shaft) && !turns(wheel), "the 65th stops the line at once");
  equal(overworld.sounds.filter((s) => s.id === "note.bass").length, 1, "the low note");
  equal(overworld.particles.length, 1, "and a puff at the block");
  breakIt("shaft", last);
  assert(turns(shaft), "taken away: it turns again");
  noText(player, "too long");
});

test("1.2.1: a network that is too long is walked once, not once for every block of it", () => {
  freshPower();
  for (let z = 0; z <= POWER_DATA.NETWORK_LIMIT; z++) power("gearbox", P(0, 64, z), { turn: 0 });
  const net = POWER.networkOf(overworld.getBlock(P(0, 64, 0)));
  assert(net.overloaded, "too long");
  assert(POWER.networkOf(overworld.getBlock(P(0, 64, 9))) === net, "the same answer for another block of it");
});

test("M16 power: a redstone signal on the clutch cuts the line; the lever shows it", () => {
  freshPower();
  __place(overworld, P(0, 63, 0), "minecraft:flowing_water");
  const wheel = power("water_wheel", P(0, 64, 0), { turn: 0 });
  const clutch = power("clutch", P(0, 64, 1), { turn: 0, engaged: true });
  const mill = power(TEST_MILL, P(0, 64, 2));
  POWER.tickSource(wheel);
  POWER.tickClutch(clutch);
  equal(POWER.machineSpeed(mill), 1, "engaged: power passes");
  overworld.redstone.set("0,64,1", 15);
  POWER.tickClutch(clutch);
  equal(state(clutch, "engaged"), false, "the lever shows it cut");
  equal(POWER.machineSpeed(mill), 0, "cut: the mill stops");
  overworld.redstone.delete("0,64,1");
  __advance(2); // its lever has just moved: it cannot be read in that tick and the next
  POWER.tickClutch(clutch);
  equal(POWER.machineSpeed(mill), 1, "signal gone: power again");
});

test("audit: a power block blown up (not broken by a player) stops powering the line", () => {
  freshPower();
  const { wheel, machine } = wheelLine(2);
  POWER.tickSource(wheel);
  equal(POWER.machineSpeed(machine), 1, "turning");
  const shaft = overworld.getBlock(P(0, 64, 1));
  const brokenBlockPermutation = shaft.permutation;
  shaft.setType("minecraft:air");
  COMPONENTS[`${NS}:shaft`].onBreak({ block: shaft, dimension: overworld, brokenBlockPermutation });
  equal(POWER.machineSpeed(machine), 0, "the gap cuts the line");
  freshPower();
  const line = wheelLine(1);
  POWER.tickSource(line.wheel);
  const w = line.wheel;
  const perm = w.permutation;
  w.setType("minecraft:air");
  COMPONENTS[`${NS}:water_wheel`].onBreak({ block: w, dimension: overworld, brokenBlockPermutation: perm });
  equal(POWER.machineSpeed(line.machine), 0, "a removed source no longer gives its last output");
});

test("audit: a clutch whose signal was on before its first tick cuts the line at once", () => {
  freshPower();
  __place(overworld, P(0, 63, 0), "minecraft:flowing_water");
  const wheel = power("water_wheel", P(0, 64, 0), { turn: 0 });
  const clutch = power("clutch", P(0, 64, 1), { turn: 0, engaged: true });
  const mill = power(TEST_MILL, P(0, 64, 2));
  POWER.tickSource(wheel);
  equal(POWER.machineSpeed(mill), 1, "walked engaged");
  overworld.redstone.set("0,64,1", 15);
  POWER.tickClutch(clutch);
  equal(POWER.machineSpeed(mill), 0, "the first tick sees the signal and cuts");
  overworld.redstone.delete("0,64,1");
});

test("1.2.1: a lever or button on the clutch is answered within half a second, both ways", () => {
  // The clutches are read every few ticks: the answer must not hang on when in between the lever is pulled.
  for (let phase = 0; phase < POWER_DATA.TURN_TICKS; phase++) {
    freshPower();
    __newPlayer(at(0));
    __place(overworld, P(0, 63, 0), "minecraft:flowing_water");
    build("water_wheel", P(0, 64, 0), { turn: 0 });
    const mill = power("powered_churn", P(0, 64, 3), { turn: 0, busy: false });
    const shaft = build("shaft", P(0, 64, 2), { turn: 0, vertical: false });
    const clutch = build("clutch", P(0, 64, 1), { turn: 0, engaged: true });
    POWER.machineTurning(mill, true);
    __advance(phase);
    assert(turns(shaft) && turns(mill), "running");
    overworld.redstone.set("0,64,1", 15);
    __advance(10);
    equal(state(clutch, "engaged"), false, "cut");
    assert(!turns(shaft) && !turns(mill), "the shaft and the machine behind it stand");
    overworld.redstone.delete("0,64,1");
    __advance(10);
    equal(state(clutch, "engaged"), true, "the button is out again");
    assert(turns(shaft) && turns(mill), "both go on");
  }
});

test("1.2.1: the clutch's knob sits at the end of its lever, in both positions", () => {
  const { bones } = JSON.parse(readFileSync(new URL(`../../packs/RP/models/blocks/${NS}.clutch.geo.json`, import.meta.url), "utf8"))["minecraft:geometry"][0];
  for (const name of ["lever_on", "lever_off"]) {
    const [stick, knob] = bones.find((b) => b.name === name).cubes;
    // Bedrock turns x the other way round: a positive angle leans the top toward -z.
    const lean = (stick.rotation[0] * Math.PI) / 180;
    const tip = { y: stick.pivot[1] + stick.size[1] * Math.cos(lean), z: -stick.size[1] * Math.sin(lean) };
    for (const [axis, i] of [["y", 1], ["z", 2]]) {
      assert(tip[axis] >= knob.origin[i] - 0.1 && tip[axis] <= knob.origin[i] + knob.size[i] + 0.1, `${name}: the tip at ${axis} ${tip[axis].toFixed(2)} is in the knob`);
    }
  }
});

test("M16 power: a drive belt links two pulleys up to 8 apart; breaking one drops the belt", () => {
  freshPower();
  const player = __newPlayer(at(0));
  const PULLEY = COMPONENTS[`${NS}:belt_pulley`];
  __place(overworld, P(0, 63, 0), "minecraft:flowing_water");
  const wheel = power("water_wheel", P(0, 64, 0), { turn: 0 });
  const a = power("belt_pulley", P(0, 64, 1), { turn: 0 });
  const far = power("belt_pulley", P(0, 64, 12), { turn: 0 });
  const b = power("belt_pulley", P(6, 64, 1), { turn: 0 });
  const mill = power(TEST_MILL, P(6, 64, 2));
  POWER.tickSource(wheel);
  equal(POWER.machineSpeed(mill), 0, "no belt yet");
  hold(player, `${NS}:drive_belt`, 2);
  use(PULLEY, a, player);
  __advance(1);
  use(PULLEY, far, player);
  __advance(1);
  refused(player, "11 blocks: too far");
  equal(player.inventory.count(`${NS}:drive_belt`), 2, "a refused belt is kept");
  use(PULLEY, a, player);
  __advance(1);
  use(PULLEY, b, player);
  __advance(1);
  equal(player.inventory.count(`${NS}:drive_belt`), 1, "one belt fitted");
  equal(POWER.machineSpeed(mill), 1, "power crosses the belt");
  PULLEY.onPlayerBreak({ block: b, brokenBlockPermutation: b.permutation, dimension: overworld });
  overworld.setBlockType(P(6, 64, 1), "minecraft:air");
  __advance(1);
  assert(overworld.items.some((i) => i.item.typeId === `${NS}:drive_belt`), "the belt drops");
  equal(POWER.machineSpeed(mill), 0, "unlinked");
  noText(player, "belt");
});

test("1.2.1: a fitted belt turns the far line at once, and a broken pulley stops it at once", () => {
  freshPower();
  const player = __newPlayer(at(0));
  __place(overworld, P(0, 63, 0), "minecraft:flowing_water");
  build("water_wheel", P(0, 64, 0), { turn: 0 });
  const a = build("belt_pulley", P(0, 64, 1), { turn: 0 });
  const b = build("belt_pulley", P(6, 64, 1), { turn: 0 });
  const shaft = build("shaft", P(6, 64, 2), { turn: 0, vertical: false });
  hold(player, `${NS}:drive_belt`, 1);
  POWER.fitBelt(a, player);
  POWER.fitBelt(b, player);
  assert(turns(shaft), "the far shaft turns");
  breakIt("belt_pulley", a);
  assert(!turns(shaft), "and stands with the belt gone");
  equal(dropped(`${NS}:drive_belt`), 1, "one belt back");
});

test("1.2.1: a belt begun at a far pulley and forgotten does not spoil the next one", () => {
  freshPower();
  const player = __newPlayer(at(0));
  const old = power("belt_pulley", P(100, 64, 0), { turn: 0 });
  const a = power("belt_pulley", P(0, 64, 0), { turn: 0 });
  const b = power("belt_pulley", P(4, 64, 0), { turn: 0 });
  hold(player, `${NS}:drive_belt`, 1);
  POWER.fitBelt(old, player);
  equal(POWER.fitBelt(a, player), false, "too far from the forgotten one");
  refused(player, "too far");
  equal(POWER.fitBelt(b, player), true, "but it is the new start: the next click links");
  POWER.fitBelt(old, player);
  equal(POWER.fitBelt(a, player), false, "a pulley that has its belt");
  equal(player.getDynamicProperty("kr:belt_from"), undefined, "is no new start");
});

test("M16 power: a windmill gives more the higher it stands, nothing under a roof", () => {
  freshPower();
  const low = power("windmill", P(0, 64, 0), { turn: 0 });
  equal(POWER.windmillOutput(low), 2, "Y 64: 2");
  const high = power("windmill", P(4, 100, 0), { turn: 0 });
  equal(POWER.windmillOutput(high), 4, "Y 100: two steps higher");
  const top = power("windmill", P(8, 200, 0), { turn: 0 });
  equal(POWER.windmillOutput(top), POWER_DATA.WINDMILL_MAX, "capped");
  __place(overworld, P(0, 70, 0), "minecraft:oak_planks");
  equal(POWER.windmillOutput(low), 0, "a roof above: no wind");
});

test("M16 power: the steam boiler burns fuel beside water, by hand or from a container above", () => {
  freshPower();
  const player = __newPlayer(at(0));
  const BOILER = COMPONENTS[`${NS}:steam_boiler`];
  const boiler = power("steam_boiler", P(0, 64, 0), { turn: 0, lit: false, gauge: 0 });
  hold(player, "minecraft:wheat", 1);
  use(BOILER, boiler, player);
  __advance(1);
  refused(player, "not fuel");
  hold(player, "minecraft:coal", 3);
  use(BOILER, boiler, player);
  __advance(1);
  equal(player.inventory.count("minecraft:coal"), 2, "one coal in");
  equal(POWER.tickSource(boiler), 0, "no water beside it");
  equal(state(boiler, "lit"), false, "no fire shown");
  __place(overworld, P(1, 64, 0), "minecraft:cauldron", { fill_level: 3, cauldron_liquid: "water" });
  equal(POWER.tickSource(boiler), 8, "fire and water: 8");
  equal(state(boiler, "lit"), true, "the door glows");
  assert(state(boiler, "gauge") >= 1, "the gauge rises");
  player.isSneaking = true;
  use(BOILER, boiler, player);
  __advance(1);
  player.isSneaking = false;
  equal(player.inventory.count("minecraft:coal"), 0, "sneak: the stack goes in");
  for (let n = 0; n < 3 * POWER_DATA.BOILER_FUEL["minecraft:coal"] - 1; n++) POWER.tickSource(boiler);
  equal(POWER.tickSource(boiler), 0, "three coal burnt through");
  const above = hopperAt({ x: 0, y: 65, z: 0 });
  hopperItems(above).addItem(new ItemStack(`${NS}:dried_yak_dung`, 2));
  equal(POWER.tickSource(boiler), 8, "dung from the container above");
  equal(hopperItems(above).count(`${NS}:dried_yak_dung`), 1, "one taken");
  noText(player, "boiler");
});

test("1.2.1: a fuelled boiler with water lights at once, smokes from its chimney, and burns no more for it", () => {
  freshPower();
  const player = __newPlayer(at(0));
  const boiler = power("steam_boiler", P(0, 64, 0), { turn: 0, lit: false, gauge: 0 });
  const shaft = power("shaft", P(0, 64, 1), { turn: 0, vertical: false });
  hold(player, "minecraft:coal", 1);
  __place(overworld, P(1, 64, 0), "minecraft:water");
  equal(POWER.fuelBoiler(boiler, player), 1, "one coal in");
  equal(state(boiler, "lit"), true, "lit at once");
  assert(turns(shaft), "the shaft turns");
  equal(blockData(boiler).burn, POWER_DATA.BOILER_FUEL["minecraft:coal"], "nothing burnt yet");
  const smoke = () => overworld.particles.filter((p) => p.id === "minecraft:campfire_smoke_particle").length;
  overworld.particles = [];
  for (let n = 0; n < 5; n++) fx.runBlockFx();
  equal(smoke(), 5, "smoke at every step of the block particles, not once a pass");
  for (let n = 0; n < 16; n++) equal(POWER.tickSource(boiler), 8, `pass ${n + 1} of 16`);
  equal(POWER.tickSource(boiler), 0, "burnt out");
  overworld.particles = [];
  fx.runBlockFx();
  equal(smoke(), 0, "a cold boiler does not smoke");
});

test("1.2.1: a boiler without water fizzles when fuelled; the fuel still goes in", () => {
  freshPower();
  const player = __newPlayer(at(0));
  const boiler = power("steam_boiler", P(0, 64, 0), { turn: 0, lit: false, gauge: 0 });
  hold(player, "minecraft:coal", 2);
  overworld.sounds = [];
  equal(POWER.fuelBoiler(boiler, player), 1, "in it goes");
  equal(overworld.sounds.map((s) => s.id).join(), "random.fizz", "a fizz, not a fire catching");
  equal(overworld.particles.at(-1).id, "minecraft:basic_smoke_particle", "a wisp of smoke, no flame");
  __place(overworld, P(1, 64, 0), "minecraft:water");
  equal(POWER.fuelBoiler(boiler, player), 1, "with water");
  equal(overworld.sounds.at(-1).id, "fire.ignite", "it catches");
});

test("1.2.1: the boiler's needle turns from the left of its dial over the top to the right", () => {
  const { bones } = JSON.parse(readFileSync(new URL(`../../packs/RP/models/blocks/${NS}.steam_boiler.geo.json`, import.meta.url), "utf8"))["minecraft:geometry"][0];
  const tips = [0, 1, 2, 3, 4].map((n) => {
    const { origin, size, pivot, rotation, uv } = bones.find((b) => b.name === `gauge_${n}`).cubes[0];
    assert(Object.values(uv).every((f) => f.uv_size.every((v) => v !== 0)), "every side of the needle has a texel");
    equal(origin[0] + size[0], pivot[0], "it starts at the middle of the dial");
    const turn = (rotation[2] * Math.PI) / 180;
    return [-Math.cos(turn), Math.sin(turn)].map((v) => Math.sign(Math.round(v * 10))).join();
  });
  // Seen from the front (north), the model's +x is on the right.
  equal(tips.join(" "), "-1,0 -1,1 0,1 1,1 1,0", "left, up left, up, up right, right");
});

test("1.2.1: a broken boiler gives back what has not burnt, never more fuel than went in", () => {
  // What a charcoal, a coal and a coal block (nine coal) are worth, in coal; the rest only come back as themselves.
  const coal = { "minecraft:coal": 1, "minecraft:charcoal": 1, "minecraft:coal_block": 9 };
  for (const [fuel, passes] of Object.entries(POWER_DATA.BOILER_FUEL)) {
    for (const burnt of [0, 1, passes - 1, passes, passes + 1]) {
      freshPower();
      const player = __newPlayer(at(0, 5));
      const boiler = power("steam_boiler", P(0, 64, 0), { turn: 0, lit: false, gauge: 0 });
      __place(overworld, P(1, 64, 0), "minecraft:water");
      hold(player, fuel, 3);
      player.isSneaking = true;
      equal(POWER.fuelBoiler(boiler, player), 3, `three ${fuel}`);
      for (let n = 0; n < burnt; n++) equal(POWER.tickSource(boiler), 8, "burning");
      breakIt("steam_boiler", boiler);
      equal(dropped(fuel), 3 - Math.ceil(burnt / passes), `${fuel}: the whole ones after ${burnt} passes`);
      const back = overworld.items.reduce((sum, { item }) => sum + item.amount * POWER_DATA.BOILER_FUEL[item.typeId], 0);
      assert(back <= 3 * passes - burnt, `${fuel}: ${back} passes back of ${3 * passes - burnt}`);
      if (coal[fuel]) assert(overworld.items.reduce((sum, { item }) => sum + item.amount * coal[item.typeId], 0) <= 3 * coal[fuel], `${fuel}: no more coal than went in`);
    }
  }
  // Saved by 1.2.0: only the passes are known.
  freshPower();
  const boiler = power("steam_boiler", P(0, 64, 0), { turn: 0, lit: false, gauge: 0 });
  blockStore.setBlockData(boiler, { burn: 160 });
  breakIt("steam_boiler", boiler);
  equal(dropped("minecraft:charcoal"), 8, "a coal block's worth: eight charcoal, not nine");
});

test("M16 power: a treadmill walks a cared-for adult tied to it, until dusk", () => {
  freshPower();
  const player = __newPlayer(at(0));
  const TREADMILL = COMPONENTS[`${NS}:treadmill`];
  const mill = power("treadmill", P(0, 64, 0), { turn: 0 });
  const pig = ranch("pig", 1, "female");
  pig.getComponent("minecraft:leashable").leashTo(player);
  use(TREADMILL, mill, player);
  __advance(1);
  refused(player, "a pig will not walk it");
  pig.getComponent("minecraft:leashable").unleash();
  const cow = ranch("cow", 1, "female");
  cow.getComponent("minecraft:leashable").leashTo(player);
  use(TREADMILL, mill, player);
  __advance(1);
  assert(cow.getComponent("minecraft:leashable").leashHolder !== player, "tied to the treadmill");
  timeOfDay(1000);
  equal(POWER.treadmillOutput(mill), 0, "not cared for today: it will not walk");
  careFor(cow);
  equal(POWER.treadmillOutput(mill), 2, "fed, watered and cared for: 2");
  timeOfDay(POWER_DATA.TREADMILL_DUSK + 100);
  equal(POWER.treadmillOutput(mill), 0, "tired after dusk");
  use(TREADMILL, mill, player);
  __advance(1);
  equal(cow.getComponent("minecraft:leashable").leashHolder, player, "handed back");
  noText(player, "treadmill");
});

test("1.2.1: a treadmill starts when its animal is tied and stops when it is led off", () => {
  freshPower();
  const player = __newPlayer(at(0));
  const mill = build("treadmill", P(0, 64, 0), { turn: 0 });
  const shaft = build("shaft", P(0, 64, 1), { turn: 0, vertical: false });
  const cow = ranch("cow", 1, "female");
  timeOfDay(1000);
  careFor(cow);
  cow.getComponent("minecraft:leashable").leashTo(player);
  POWER.tieToTreadmill(mill, player);
  assert(turns(shaft), "walking");
  POWER.tieToTreadmill(mill, player);
  assert(!turns(shaft), "led off");
});

test("M16 power: turning parts step near a player, slowly when short of power, not when still", () => {
  freshPower();
  __newPlayer(at(0));
  const { wheel } = wheelLine(1);
  const shaft = overworld.getBlock(P(0, 64, 1));
  POWER.tickSource(wheel);
  POWER.tickTransmission(shaft);
  const before = state(shaft, "turn");
  POWER.stepTurning();
  POWER.stepTurning();
  equal(state(shaft, "turn"), (before + 2) % 4, "full speed: a frame each step");
  power(TEST_PRESS, P(0, 64, 3));
  POWER.invalidate();
  POWER.tickTransmission(shaft);
  const slow = state(shaft, "turn");
  POWER.stepTurning();
  POWER.stepTurning();
  equal(state(shaft, "turn"), (slow + 1) % 4, "slowed: every other step");
  __place(overworld, P(0, 63, 0), "minecraft:air");
  POWER.tickSource(wheel);
  POWER.tickTransmission(shaft);
  const still = state(shaft, "turn");
  POWER.stepTurning();
  POWER.stepTurning();
  equal(state(shaft, "turn"), still, "no power: still");
});

test("1.2.1: turning parts more than 16 blocks below every player stand still; those above still turn", () => {
  freshPower();
  const player = __newPlayer(at(0));
  const { wheel } = wheelLine(1);
  const shaft = overworld.getBlock(P(0, 64, 1));
  POWER.tickSource(wheel);
  POWER.tickTransmission(shaft);
  player.location = P(0, 64 + POWER_DATA.TURN_BELOW, 0);
  assert(turns(shaft), "16 below: seen");
  player.location = P(0, 65 + POWER_DATA.TURN_BELOW, 0);
  assert(!turns(shaft), "17 below: not");
  equal(POWER.machineSpeed(overworld.getBlock(P(0, 64, 2))), 1, "the power is the same");
  player.location = P(0, 24, 0);
  assert(turns(shaft), "a windmill high above still turns");
});

/** The corners of a bone's cubes, turned as the cubes are. */
function corners(bone) {
  return bone.cubes.flatMap(({ origin, size, rotation = [0, 0, 0], pivot = bone.pivot }) =>
    Array.from({ length: 8 }, (_, k) => {
      const p = origin.map((v, i) => v + (k >> i & 1 ? size[i] : 0) - pivot[i]);
      for (const [axis, i, j] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) {
        const a = rotation[axis] * Math.PI / 180;
        [p[i], p[j]] = [p[i] * Math.cos(a) - p[j] * Math.sin(a), p[i] * Math.sin(a) + p[j] * Math.cos(a)];
      }
      return p.map((v, i) => v + pivot[i]);
    }));
}
/** How far a part's outline moves from one frame to the next: the farthest any corner of either
 *  is from the nearest corner of the other. */
function frameStep(from, to) {
  const far = (a, b) => Math.max(...a.map((p) => Math.min(...b.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])))));
  return Math.max(far(from, to), far(to, from));
}

test("M16 power: a moving part's four frames run on into the first without a jump", () => {
  const dir = new URL("../../art/blocks/", import.meta.url);
  // Belts of slats: one leaves at the end as another comes in, so their outline always jumps.
  const belts = ["treadmill", "egg_conveyor"];
  let parts = 0;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".geo.json"))) {
    const id = file.replace(".geo.json", "");
    if (belts.includes(id)) continue;
    const { bones } = JSON.parse(readFileSync(new URL(file, dir), "utf8"))["minecraft:geometry"][0];
    const cubesOf = (name) => bones.find((b) => b.name === name && b.cubes?.length);
    for (const { name } of bones.filter((b) => b.name.endsWith("_0"))) {
      const frames = [0, 1, 2, 3].map((n) => cubesOf(name.replace(/0$/, n)));
      if (!frames.every(Boolean) || cubesOf(name.replace(/0$/, 4))) continue; // five looks: a gauge, not a turn
      const shapes = frames.map(corners);
      const steps = shapes.map((shape, n) => frameStep(shape, shapes[(n + 1) % 4]));
      assert(steps[3] <= Math.max(...steps.slice(0, 3)) + 0.05, `${id}: ${name} jumps back to its start (${steps.map((v) => v.toFixed(2)).join(", ")})`);
      parts++;
    }
  }
  assert(parts >= 25, `every moving part looked at (${parts})`);
});

test("M16 power: a shaft placed against a top or bottom face stands upright", () => {
  const SHAFT = COMPONENTS[`${NS}:shaft`];
  const event = { face: "Up", permutationToPlace: BlockPermutation.resolve(`${NS}:shaft`, { [`${NS}:vertical`]: false }) };
  SHAFT.beforeOnPlayerPlace(event);
  equal(event.permutationToPlace.getState(`${NS}:vertical`), true, "upright");
  const side = { face: "North", permutationToPlace: BlockPermutation.resolve(`${NS}:shaft`, { [`${NS}:vertical`]: false }) };
  SHAFT.beforeOnPlayerPlace(side);
  equal(side.permutationToPlace.getState(`${NS}:vertical`), false, "lying");
});

// --- 1.2 M17 乳品廠 (systems/machines.js) -------------------------------------------------

const MACH = await import("../../packs/BP/scripts/systems/machines.js");
const MACH_DATA = await import("../../packs/BP/scripts/data/machines.js");
/** A water wheel (4 power) at (0, 64, 0) driving `id` at (0, 64, 1), with hoppers above and below it. */
function plant(id, states = {}) {
  freshPower();
  __place(overworld, P(0, 63, 0), "minecraft:flowing_water");
  const wheel = power("water_wheel", P(0, 64, 0), { turn: 0 });
  const machine = power(id, P(0, 64, 1), { turn: 0, busy: false, ...states });
  const above = hopperItems(hopperAt(P(0, 65, 1)));
  const below = hopperItems(hopperAt(P(0, 63, 1)));
  POWER.tickSource(wheel);
  return { wheel, machine, above, below };
}

test("M17 dairy: every machine is placed by its item, joins power and has its moving part", () => {
  for (const id of MACH_DATA.MACHINE_IDS) {
    const item = JSON.parse(readFileSync(new URL(`../../packs/BP/items/r_${id}.json`, import.meta.url), "utf8"))["minecraft:item"];
    equal(item.components["minecraft:block_placer"]?.block, `${NS}:${id}`, `${id} places its block`);
    const block = JSON.parse(readFileSync(new URL(`../../packs/BP/blocks/r_${id}.json`, import.meta.url), "utf8"))["minecraft:block"];
    assert(block.description.states[`${NS}:turn`], `${id} turns`);
    assert(POWER.isPowerBlock({ typeId: `${NS}:${id}` }), `${id} is on the power network`);
  }
  assert(COMPONENTS[`${NS}:machine`] && COMPONENTS[`${NS}:aging_cellar`], "components registered");
});

test("M17 dairy: the pasteurizer takes four milks from above and puts 鮮乳 below a minute later", () => {
  const { machine, above, below } = plant("pasteurizer");
  above.addItem(new ItemStack(`${NS}:cow_milk`, 4));
  above.addItem(new ItemStack(`${NS}:yak_milk`, 2));
  MACH.tickMachine(machine);
  equal(state(machine, "busy"), true, "a batch in it");
  equal(above.count(`${NS}:cow_milk`), 0, "four milks taken");
  MACH.tickMachine(machine);
  equal(below.count(`${NS}:pasteurized_milk`), 0, "half way");
  MACH.tickMachine(machine);
  equal(below.count(`${NS}:pasteurized_milk`), 4, "four bottles of 鮮乳 below");
  equal(above.count(`${NS}:yak_milk`), 0, "the next batch, the two yak milks, loaded");
});

test("M17 dairy: without power a machine starts nothing; short of power every machine slows by the same share", () => {
  const { wheel, machine, above } = plant("pasteurizer");
  __place(overworld, P(0, 63, 0), "minecraft:air");
  POWER.tickSource(wheel);
  above.addItem(new ItemStack(`${NS}:cow_milk`, 4));
  MACH.tickMachine(machine);
  equal(above.count(`${NS}:cow_milk`), 4, "nothing taken without power");
  __place(overworld, P(0, 63, 0), "minecraft:flowing_water");
  POWER.tickSource(wheel);
  const dryer = power("spray_dryer", P(0, 64, -1), { turn: 0, busy: false });
  const dryerAbove = hopperItems(hopperAt(P(0, 65, -1)));
  dryerAbove.addItem(new ItemStack(`${NS}:skim_milk`, 2));
  MACH.tickMachine(machine);
  MACH.tickMachine(dryer);
  POWER.invalidate();
  equal(POWER.powerOf(POWER.networkOf(machine)).demand, 7, "3 + 4 asked of 4");
  equal(POWER.machineSpeed(machine), 4 / 7, "both run at 4/7");
  MACH.tickMachine(machine);
  const batch = blockData(machine).batch;
  assert(Math.abs(batch.progress - 4 / 7) < 1e-9, "a pass moves it 4/7 of the way");
});

test("1.2.1: helper machines with nothing to do leave their power to the others", () => {
  freshPower();
  __place(overworld, P(0, 63, 0), "minecraft:flowing_water");
  const wheel = power("water_wheel", P(0, 64, 0), { turn: 0 });
  for (let z = 1; z <= 6; z++) power("gearbox", P(0, 64, z), { turn: 0 });
  const churn = power("powered_churn", P(1, 64, 1), { turn: 0, busy: false });
  const milk = hopperItems(hopperAt(P(1, 65, 1)));
  for (let i = 0; i < milk.size; i++) milk.setItem(i, new ItemStack(`${NS}:cow_milk`, 16));
  __place(overworld, P(1, 63, 1), "minecraft:chest");
  const helpers = ["manure_scraper", "sprinkler", "shearing_station", "egg_conveyor", "egg_sorter"].map((id, n) => power(id, P(1, 64, n + 2), { turn: 0, busy: false }));
  __place(overworld, P(2, 64, 3), "minecraft:water"); // the sprinkler's
  POWER.tickSource(wheel);
  runBlockClock();
  equal(POWER.powerOf(POWER.networkOf(churn)).demand, 3, "the churn, and the sprinkler that has just watered");
  runBlockClock();
  equal(POWER.powerOf(POWER.networkOf(churn)).demand, 2, "watered for today: only the churn asks");
  equal(POWER.machineSpeed(churn), 1, "at full speed");
  hopperItems(hopperAt(P(1, 65, 6))).addItem(new ItemStack("minecraft:egg", 32));
  const beside = hopperItems(hopperAt(P(2, 64, 6)));
  runBlockClock();
  equal(beside.count("minecraft:egg"), 16, "an idle sorter starts by itself when eggs come");
  assert(POWER.workedLastPass(helpers[4]), "and asks for power while there are some");
  equal(POWER.powerOf(POWER.networkOf(churn)).demand, 3, "the churn and the sorter");
});

test("1.2.1: on a clock pass each machine is asked for its demand once or twice, not once for every shaft", () => {
  freshPower();
  let asked = 0;
  POWER.registerMachine(`${NS}:counted_mill`, { demand: 1, working: () => !!++asked });
  __place(overworld, P(0, 63, 0), "minecraft:flowing_water");
  power("water_wheel", P(0, 64, 0), { turn: 0 });
  for (let z = 1; z <= 20; z++) power("gearbox", P(0, 64, z), { turn: 0 });
  const mill = power("counted_mill", P(1, 64, 1));
  runBlockClock();
  assert(asked > 0 && asked <= 2, `asked ${asked} times`);
  asked = 0;
  POWER.machineSpeed(mill);
  POWER.machineSpeed(mill);
  equal(asked, 2, "between passes nothing is kept");
});

test("M17 dairy: the powered churn makes four butters at once, twice as fast as by hand", () => {
  const { machine, above, below } = plant("powered_churn");
  above.addItem(new ItemStack(`${NS}:cow_milk`, 10));
  MACH.tickMachine(machine);
  equal(above.count(`${NS}:cow_milk`), 2, "eight milks for four butters");
  MACH.tickMachine(machine);
  equal(below.count(`${NS}:butter`), 4, "four butters in one pass");
});

test("M17 dairy: the spray dryer gives powder and the bottles back; the freezer takes snow for ice", () => {
  const dry = plant("spray_dryer");
  dry.above.addItem(new ItemStack(`${NS}:whey`, 4));
  for (let n = 0; n < 5; n++) MACH.tickMachine(dry.machine);
  equal(dry.below.count(`${NS}:whey_powder`), 2, "two whey powders");
  equal(dry.below.count("minecraft:glass_bottle"), 4, "the bottles back");
  const cold = plant("freezer");
  cold.above.addItem(new ItemStack(`${NS}:cream`, 2));
  cold.above.addItem(new ItemStack("minecraft:sugar", 2));
  cold.above.addItem(new ItemStack("minecraft:snowball", 2));
  for (let n = 0; n < 3; n++) MACH.tickMachine(cold.machine);
  equal(cold.below.count(`${NS}:vanilla_ice_cream`), 4, "two batches of vanilla, made with snow");
});

test("M17 dairy: the bottler crates eight bottles; a crate opens back into them", () => {
  const { machine, above, below } = plant("bottler");
  above.addItem(new ItemStack(`${NS}:pasteurized_milk`, 9));
  MACH.tickMachine(machine);
  MACH.tickMachine(machine);
  equal(below.count(`${NS}:milk_crate`), 1, "one crate");
  equal(above.count(`${NS}:pasteurized_milk`), 1, "one bottle short of the next");
  const open = JSON.parse(readFileSync(new URL("../../packs/BP/recipes/r_milk_crate_open.json", import.meta.url), "utf8"))["minecraft:recipe_shapeless"];
  equal(open.result.count, 8, "eight bottles back");
});

test("M17 dairy: breaking a working machine gives back the inputs of its batch", () => {
  const { machine, above } = plant("pasteurizer");
  above.addItem(new ItemStack(`${NS}:goat_milk`, 3));
  MACH.tickMachine(machine);
  COMPONENTS[`${NS}:machine`].onPlayerBreak({ block: machine, brokenBlockPermutation: machine.permutation, dimension: overworld });
  const back = overworld.items.filter((i) => i.item.typeId === `${NS}:goat_milk`).reduce((n, i) => n + i.item.amount, 0);
  equal(back, 3, "the milk back");
});

test("M17 dairy: the aging cellar ages eight batches with power, keeps vintage wheels until vintage, smokes beside a campfire", () => {
  const { machine, above, below } = plant("aging_cellar", { wheels: 0 });
  world.setDynamicProperty("kr:cfg:maintenance", false); // three days of work would gather dust (M21)
  const player = __newPlayer(at(0));
  above.addItem(new ItemStack(`${NS}:fresh_cheese`, 8));
  above.addItem(new ItemStack(`${NS}:goat_cheese`, 2));
  MACH.tickCellar(machine);
  equal(state(machine, "wheels"), 3, "two wheels and a goat cheese on the shelves");
  const passes = Math.ceil((3 * 24000) / MACH_DATA.PASS_TICKS);
  for (let n = 0; n < passes; n++) MACH.tickCellar(machine);
  equal(below.count(`${NS}:aged_goat_cheese`), 1, "the goat cheese, done, goes below");
  equal(below.count(`${NS}:aged_cheese_wheel`), 0, "the wheels wait to turn vintage");
  hold(player, "minecraft:wheat", 1);
  use(COMPONENTS[`${NS}:aging_cellar`], machine, player);
  __advance(1);
  refused(player, "a full hand takes nothing");
  player.inventory.setItem(player.selectedSlotIndex, undefined);
  __place(overworld, P(1, 64, 1), "minecraft:campfire", { extinguished: false });
  use(COMPONENTS[`${NS}:aging_cellar`], machine, player);
  __advance(1);
  equal(player.inventory.count(`${NS}:smoked_cheese_wheel`), 2, "taken by hand, smoked over the campfire beside it");
  equal(state(machine, "wheels"), 0, "the shelves are empty");
  noText(player, "aging cellar");
  world.setDynamicProperty("kr:cfg:maintenance", true);
});

test("1.2.1: an aging cellar with cheese in it smokes while a campfire beside it is lit", () => {
  const { machine, above } = plant("aging_cellar", { wheels: 0 });
  __newPlayer(at(0));
  const smoke = () => {
    overworld.particles = [];
    fx.runBlockFx();
    return overworld.particles.filter((p) => p.id === "minecraft:campfire_smoke_particle").length;
  };
  __place(overworld, P(1, 64, 1), "minecraft:campfire", { extinguished: false });
  MACH.tickCellar(machine);
  equal(smoke(), 0, "empty: nothing to smoke");
  above.addItem(new ItemStack(`${NS}:fresh_cheese`, 8));
  MACH.tickCellar(machine);
  equal(smoke(), 1, "smoking");
  __place(overworld, P(1, 64, 1), "minecraft:campfire", { extinguished: true });
  equal(smoke(), 0, "the fire out: none");
});

// --- 1.2 M18 肉品與蛋品廠 (systems/meatPlant.js) ---------------------------------------

const MEAT = await import("../../packs/BP/scripts/systems/meatPlant.js");
const { DRYING_TICKS } = await import("../../packs/BP/scripts/data/processing.js");

test("M18 meat plant: the carcass cutter takes carcasses off a hook rack beside it, then from above, and cuts them through", () => {
  const player = __newPlayer(at(0, 5));
  const { machine, above } = plant("carcass_cutter");
  const below = hopperItems(__place(overworld, P(0, 63, 1), "minecraft:chest")); // a whole carcass's cuts
  const rack = place("carcass_hook_rack", P(1, 64, 1), { hook_1: 0, hook_2: 0, hook_3: 0, hook_4: 0 });
  player.inventory.setItem(0, carcassFrom("pig", "female"));
  player.selectedSlotIndex = 0;
  use(HOOK_RACK, rack, player);
  equal(hooks(rack)[0], 1, "hung on the rack");
  above.addItem(carcassFrom("chicken", "female"));
  MEAT.tickCutter(machine);
  equal(hooks(rack)[0], 0, "taken off the rack first");
  equal(above.count(`${NS}:chicken_carcass`), 1, "the one above waits");
  equal(state(machine, "busy"), true, "busy");
  MEAT.tickCutter(machine);
  equal(below.count("minecraft:porkchop"), 0, "two passes to cut");
  MEAT.tickCutter(machine);
  assert(below.count("minecraft:porkchop") > 0, "the pig's cuts below");
  equal(above.count(`${NS}:chicken_carcass`), 0, "then the chicken from above");
  MEAT.tickCutter(machine);
  MEAT.tickCutter(machine);
  assert(below.count("minecraft:chicken") > 0, "the chicken's cuts below");
  equal(state(machine, "busy"), false, "idle");
  noText(player, "cutter");
});

test("audit: a carcass cutter broken mid-cut gives the carcass back, not every cut", () => {
  const { machine, above } = plant("carcass_cutter");
  above.addItem(carcassFrom("pig", "female"));
  MEAT.tickCutter(machine);
  equal(state(machine, "busy"), true, "cutting");
  breakBlock(MEAT.cutterComponent, machine);
  equal(dropsOf(`${NS}:pig_carcass`).length, 1, "the carcass back");
  equal(dropsOf("minecraft:porkchop").length, 0, "no cuts for free");
});

test("M18 meat plant: the powered grinder minces four at once; the sausage filler only fills sausages", () => {
  const grind = plant("powered_grinder");
  grind.above.addItem(new ItemStack("minecraft:porkchop", 5));
  MACH.tickMachine(grind.machine);
  equal(grind.above.count("minecraft:porkchop"), 1, "four porkchops taken");
  MACH.tickMachine(grind.machine);
  equal(grind.below.count(`${NS}:pork_mince`), 4, "four pork mince");
  const fill = plant("sausage_filler");
  fill.above.addItem(new ItemStack(`${NS}:pork_mince`, 4));
  fill.above.addItem(new ItemStack(`${NS}:sausage_casing`, 2));
  fill.above.addItem(new ItemStack("minecraft:porkchop", 2));
  MACH.tickMachine(fill.machine);
  MACH.tickMachine(fill.machine);
  equal(fill.below.count(`${NS}:raw_sausage`), 4, "mince and casing into raw sausages");
  equal(fill.above.count("minecraft:porkchop"), 2, "it does not grind");
});

test("M18 meat plant: the smokehouse smokes in half the drying time while wood burns, by hand or from containers", () => {
  clearWorld();
  const player = __newPlayer(at(0));
  const house = place("smokehouse", P(0, 64, 1), { lit: false, pieces: 0 });
  const SMOKE = COMPONENTS[`${NS}:smokehouse`];
  hold(player, `${NS}:raw_sausage`, 3);
  use(SMOKE, house, player);
  __advance(1);
  equal(state(house, "pieces"), 1, "one hung");
  player.isSneaking = true;
  use(SMOKE, house, player);
  __advance(1);
  equal(state(house, "pieces"), 3, "sneaking hangs the stack");
  player.isSneaking = false;
  equal(state(house, "lit"), false, "no fire without wood");
  MEAT.tickSmokehouse(house);
  equal(blockData(house).pieces[0].age, 0, "nothing smokes without fuel");
  hold(player, "minecraft:oak_log", 1);
  use(SMOKE, house, player);
  __advance(1);
  equal(state(house, "lit"), true, "lit");
  const above = hopperItems(hopperAt(P(0, 65, 1)));
  above.addItem(new ItemStack("minecraft:charcoal", 8));
  above.addItem(new ItemStack(`${NS}:aged_cheese_wheel`, 1));
  const passes = Math.ceil(DRYING_TICKS / 2 / MACH_DATA.PASS_TICKS);
  for (let n = 0; n < passes; n++) MEAT.tickSmokehouse(house);
  equal(state(house, "pieces"), 4, "three sausages and the wheel");
  player.inventory.setItem(player.selectedSlotIndex, undefined);
  use(SMOKE, house, player);
  __advance(1);
  equal(player.inventory.count(`${NS}:cured_sausage`), 3, "the sausages done in half of three days");
  equal(player.inventory.count(`${NS}:smoked_cheese_wheel`), 1, "the wheel, a day in the smoke, done too");
  const below = hopperItems(hopperAt(P(0, 63, 1)));
  above.addItem(new ItemStack(`${NS}:pork_belly`, 2));
  for (let n = 0; n < passes + 1; n++) MEAT.tickSmokehouse(house);
  equal(below.count(`${NS}:cured_pork_belly`), 2, "done pieces go below");
  hold(player, "minecraft:wheat", 1);
  use(SMOKE, house, player);
  __advance(1);
  refused(player, "wheat is neither fuel nor a piece");
  noText(player, "smokehouse");
});

test("1.2.1: the smokehouse smokes from its chimney while lit, and broken gives back its unburnt wood", () => {
  for (const [fuel, passes] of [["minecraft:charcoal", 16], ["minecraft:oak_log", 12]]) {
    for (const burnt of [0, 1, passes, passes + 1]) {
      clearWorld();
      const player = __newPlayer(at(0));
      const house = place("smokehouse", P(0, 64, 1), { lit: false, pieces: 0 });
      hold(player, `${NS}:raw_sausage`, 1);
      MEAT.useSmokehouse(house, player);
      player.isSneaking = true;
      hold(player, fuel, 3);
      MEAT.useSmokehouse(house, player);
      for (let n = 0; n < burnt; n++) MEAT.tickSmokehouse(house);
      equal(blockData(house).fuel, 3 * passes - burnt, "a pass of fuel a pass");
      overworld.particles = [];
      fx.runBlockFx();
      equal(overworld.particles.length, 1, "smoke from the chimney");
      breakIt("smokehouse", house);
      equal(dropped(fuel), 3 - Math.ceil(burnt / passes), `${fuel}: the whole ones after ${burnt} passes`);
      equal(overworld.items.length, 2, "that and the sausage, nothing else");
      equal(dropped(`${NS}:raw_sausage`), 1, "the sausage back");
    }
  }
});

test("M18 egg plant: a line of conveyors carries every nest box's eggs to one container", () => {
  const player = __newPlayer(at(0, 5));
  const { machine: first } = plant("egg_conveyor");
  const second = power("egg_conveyor", P(1, 64, 1), { turn: 0, busy: false });
  overworld.getBlock(P(0, 63, 1)).setPermutation(new BlockPermutation("minecraft:air", {}));
  const below = hopperItems(hopperAt(P(1, 63, 1)));
  const nestA = __place(overworld, P(0, 65, 1), `${NS}:nest_box`, { [`${NS}:eggs`]: 0 });
  const nestB = __place(overworld, P(1, 65, 1), `${NS}:nest_box`, { [`${NS}:eggs`]: 0 });
  blockStore.setBlockData(nestA, { eggs: { "minecraft:egg": 2 }, hatching: [] });
  blockStore.setBlockData(nestB, { eggs: { [`${NS}:fertilized_chicken_egg`]: 1 }, hatching: [] });
  POWER.invalidate();
  equal(MEAT.conveyorLine(first).length, 2, "two belts in the line");
  MEAT.tickConveyor(first);
  MEAT.tickConveyor(second);
  equal(below.count("minecraft:egg"), 2, "carried along to the container under the other belt");
  equal(below.count(`${NS}:fertilized_chicken_egg`), 1, "and the other box's egg");
  equal(Object.keys(blockStore.getBlockData(nestA, {}).eggs).length, 0, "the box emptied");
  noText(player, "conveyor");
});

test("1.2.1: a full container under a belt sends the eggs on to the next one; a belt that carried shows eggs", () => {
  const { machine: first, below: full } = plant("egg_conveyor");
  power("egg_conveyor", P(1, 64, 1), { turn: 0, busy: false });
  for (let i = 0; i < full.size; i++) full.setItem(i, new ItemStack("minecraft:stone", 64));
  const chest = hopperItems(__place(overworld, P(1, 63, 1), "minecraft:chest"));
  const nest = __place(overworld, P(0, 65, 1), `${NS}:nest_box`, { [`${NS}:eggs`]: 0 });
  blockStore.setBlockData(nest, { eggs: { "minecraft:egg": 6 }, hatching: [] });
  POWER.invalidate();
  MEAT.tickConveyor(first);
  equal(chest.count("minecraft:egg"), 6, "into the second container");
  equal(state(first, "busy"), true, "eggs on the belt for the pass that carried them");
  MEAT.tickConveyor(first);
  equal(state(first, "busy"), false, "then it is empty");
});

test("M18 egg plant: the egg sorter sends fertilized eggs below and the rest beside it", () => {
  const { machine, above, below } = plant("egg_sorter");
  const beside = hopperItems(hopperAt(P(1, 64, 1)));
  above.addItem(new ItemStack("minecraft:egg", 5));
  above.addItem(new ItemStack(`${NS}:fertilized_duck_egg`, 3));
  above.addItem(new ItemStack(`${NS}:duck_egg`, 2));
  above.addItem(new ItemStack("minecraft:wheat", 1));
  MEAT.tickSorter(machine);
  equal(below.count(`${NS}:fertilized_duck_egg`), 3, "fertilized below");
  equal(beside.count("minecraft:egg") + beside.count(`${NS}:duck_egg`), 7, "plain eggs beside");
  equal(above.count("minecraft:wheat"), 1, "the rest stays");
});

test("1.2.1: the egg sorter goes on to the next container beside it when the first is full", () => {
  const { machine, above } = plant("egg_sorter");
  const full = hopperItems(hopperAt(P(1, 64, 1)));
  for (let i = 0; i < full.size; i++) full.setItem(i, new ItemStack("minecraft:stone", 64));
  const other = hopperItems(hopperAt(P(-1, 64, 1)));
  above.addItem(new ItemStack("minecraft:egg", 5));
  MEAT.tickSorter(machine);
  equal(other.count("minecraft:egg"), 5, "the second takes them");
});

// --- 1.2 M19 飼料廠、循環與能源 (systems/biogas.js, systems/feedPipe.js) ---------------------

const BIO = await import("../../packs/BP/scripts/systems/biogas.js");
const PIPES = await import("../../packs/BP/scripts/systems/feedPipe.js");
const { tickAutoFeeder } = await import("../../packs/BP/scripts/custom_components/auto_feeder.js");
const { KIND } = await import("../../packs/BP/scripts/data/feeds.js");
const NO_ARMS = { pipe_n: false, pipe_s: false, pipe_e: false, pipe_w: false, pipe_u: false, pipe_d: false };

test("M19 feed plant: the powered chaff cutter cuts four hay bales a pass; the pellet mill presses three feeds into two pellets", () => {
  const cut = plant("powered_chaff_cutter");
  const below = hopperItems(__place(overworld, P(0, 63, 1), "minecraft:chest"));
  cut.above.addItem(new ItemStack("minecraft:hay_block", 5));
  MACH.tickMachine(cut.machine);
  equal(cut.above.count("minecraft:hay_block"), 1, "four bales at once");
  MACH.tickMachine(cut.machine);
  equal(below.count(`${NS}:forage`), 72, "eighteen forage a bale, as from its nine wheat");
  const mill = plant("pellet_mill");
  mill.above.addItem(new ItemStack(`${NS}:concentrate_feed`, 7));
  for (let n = 0; n < 3; n++) MACH.tickMachine(mill.machine);
  equal(mill.below.count(`${NS}:concentrate_pellets`), 4, "six feeds make four pellets");
  equal(mill.above.count(`${NS}:concentrate_feed`), 1, "one left over");
});

test("M19 feed plant: auto feeders under a feed pipe take from a store beside the line, pellets first", () => {
  clearWorld();
  const trough = place("trough", at(0), { fill: 0, kind: 0 });
  const feeder = place("auto_feeder", P(0, 65, 0));
  const pipes = [0, 1, 2, 3].map((x) => place("feed_pipe", P(x, 66, 0), NO_ARMS));
  const store = hopperItems(__place(overworld, P(4, 66, 0), "minecraft:chest"));
  store.addItem(new ItemStack(`${NS}:mixed_feed`, 10));
  store.addItem(new ItemStack(`${NS}:mixed_feed_pellets`, 2));
  equal(PIPES.pipeLine(pipes[0]).length, 4, "four pipes in the line");
  tickAutoFeeder(feeder);
  equal(state(trough, "kind"), KIND.MIXED, "mixed feed in the trough");
  equal(state(trough, "fill"), 6, "two pellets (two each) and two feeds: four items a pass");
  equal(store.count(`${NS}:mixed_feed_pellets`), 0, "the pellets went first");
  PIPES.showPipe(pipes[0]);
  PIPES.showPipe(pipes[3]);
  equal(state(pipes[0], "pipe_d"), true, "an arm down to the feeder");
  equal(state(pipes[0], "pipe_e"), true, "an arm along the line");
  equal(state(pipes[0], "pipe_w"), false, "none toward nothing");
  equal(state(pipes[3], "pipe_e"), true, "an arm to the store");
});

test("1.2.1: a feed pipe's arms reach toward the blocks their states stand for", () => {
  const { bones } = JSON.parse(readFileSync(new URL(`../../packs/RP/models/blocks/${NS}.feed_pipe.geo.json`, import.meta.url), "utf8"))["minecraft:geometry"][0];
  for (const [face, offset] of PIPES.PIPE_FACES) {
    const { origin, size } = bones.find((b) => b.name === `arm_${face}`).cubes[0];
    const [x, y, z] = origin.map((v, i) => Math.sign(v + size[i] / 2 - (i === 1 ? 8 : 0)));
    // A model file's x axis runs west, the world's east.
    equal([-x, y, z].map((v) => v + 0).join(), [offset.x, offset.y, offset.z].join(), `arm_${face}`);
  }
});

test("M19 circle: the manure scraper pushes a line of piles into the container at its end", () => {
  const { machine } = plant("manure_scraper");
  const end = hopperItems(__place(overworld, P(0, 64, 6), "minecraft:chest"));
  __place(overworld, P(0, 64, 2), `${NS}:manure`);
  const yak = __place(overworld, P(0, 64, 4), `${NS}:manure`);
  blockStore.setBlockData(yak, { yak_day: Math.floor(world.getAbsoluteTime() / DAY) - 1 });
  __place(overworld, P(0, 64, 8), `${NS}:manure`); // past the container: not on this line
  equal(BIO.tickScraper(machine), 2, "two piles scraped");
  equal(end.count(`${NS}:manure_item`), 1, "the fresh pile is manure");
  equal(end.count(`${NS}:dried_yak_dung`), 1, "the old yak pile has dried");
  equal(manureCount(), 1, "the pile beyond stays");
  __place(overworld, P(0, 64, 3), "minecraft:short_grass");
  __place(overworld, P(0, 64, 5), "minecraft:white_carpet");
  __place(overworld, P(0, 64, 2), `${NS}:manure`);
  equal(BIO.tickScraper(machine), 1, "grass and carpet do not stop the blade");
  __place(overworld, P(0, 64, 3), "minecraft:oak_fence");
  __place(overworld, P(0, 64, 2), `${NS}:manure`);
  equal(BIO.tickScraper(machine), 0, "a fence does");
  __place(overworld, P(0, 64, 3), "minecraft:air");
  __place(overworld, P(0, 64, 2), "minecraft:air");
  __place(overworld, P(0, 64, 6), "minecraft:air");
  __place(overworld, P(0, 64, 3), `${NS}:manure`);
  equal(BIO.tickScraper(machine), 0, "no container at the end: nothing scraped");
});

test("M19 circle: manure in the digester turns to gas for the engine's power, and to fertilizer", () => {
  freshPower();
  const player = __newPlayer(at(0));
  const digester = place("biogas_digester", P(0, 64, 0), { gas: 0 });
  const engine = power("biogas_engine", P(1, 64, 0), { turn: 0, lit: false });
  const machine = power("pasteurizer", P(2, 64, 0), { turn: 0, busy: false });
  const DIG = COMPONENTS[`${NS}:biogas_digester`];
  POWER.tickSource(engine);
  equal(state(engine, "lit"), false, "no gas yet: cold");
  hold(player, `${NS}:manure_item`, 4);
  player.isSneaking = true;
  use(DIG, digester, player);
  __advance(1);
  player.isSneaking = false;
  hold(player, `${NS}:whey`, 1);
  use(DIG, digester, player);
  __advance(1);
  equal(player.inventory.count("minecraft:glass_bottle"), 1, "the whey's bottle back");
  for (let n = 0; n < 9; n++) BIO.tickDigester(digester);
  equal(BIO.gasIn(digester), 18, "eighteen gas: two a pass");
  assert(state(digester, "gas") > 0, "the dome has risen");
  POWER.tickSource(engine);
  POWER.invalidate();
  equal(state(engine, "lit"), true, "burning");
  equal(POWER.machineSpeed(machine), 1, "6 power drives the pasteurizer");
  equal(BIO.gasIn(digester), 17, "one gas a pass");
  player.inventory.setItem(player.selectedSlotIndex, undefined);
  use(DIG, digester, player);
  __advance(1);
  equal(player.inventory.count(`${NS}:fertilizer`), 1, "four manures and a whey: one fertilizer, by hand without a container below");
  hold(player, "minecraft:wheat", 1);
  use(DIG, digester, player);
  __advance(1);
  refused(player, "wheat does not go in");
  noText(player, "digester");
});

test("1.2.1: the digester's working puff is one the game shows outside water", () => {
  clearWorld();
  const digester = place("biogas_digester", P(0, 64, 0), { gas: 0 });
  blockStore.setBlockData(digester, { raw: 8, gas: 0, sludge: 0, fertilizer: 0 });
  BIO.tickDigester(digester);
  fx.runBlockFx();
  equal(overworld.particles.length, 0, "nobody near: none sent");
  __newPlayer(at(3));
  for (let n = 0; n < 5; n++) fx.runBlockFx();
  equal([...new Set(overworld.particles.map((p) => p.id))].join(), "minecraft:white_smoke_particle", "vapour over the tank");
  equal(overworld.particles.length, 5, "steadily, not one puff a pass");
  overworld.particles = [];
  hopperAt(P(0, 65, 0));
  fx.runBlockFx();
  assert(overworld.particles[0].location.y >= 66, "fed from a container on top: over it, not inside");
  world.setDynamicProperty("kr:cfg:block_fx", false);
  equal(fx.runBlockFx(), 0, "off in the settings");
  world.setDynamicProperty("kr:cfg:block_fx", undefined);
  blockStore.setBlockData(digester, { raw: 0, gas: 8, sludge: 0, fertilizer: 0 });
  __advance(601);
  overworld.particles = [];
  fx.runBlockFx();
  equal(overworld.particles.length, 0, "and it ends with the work");
});

test("1.2.1: the biogas engine smokes while it burns gas", () => {
  freshPower();
  __newPlayer(at(0));
  const digester = place("biogas_digester", P(0, 64, 0), { gas: 0 });
  const engine = power("biogas_engine", P(1, 64, 0), { turn: 0, lit: false });
  const smoke = () => {
    overworld.particles = [];
    for (let n = 0; n < 5; n++) fx.runBlockFx();
    return overworld.particles.filter((p) => p.id === "minecraft:basic_smoke_particle").length;
  };
  blockStore.setBlockData(digester, { raw: 0, gas: 1, sludge: 0, fertilizer: 0 });
  POWER.tickSource(engine);
  equal(smoke(), 5, "burning");
  POWER.tickSource(engine);
  equal(smoke(), 0, "no gas left: none");
});

test("M19 circle: the sprinkler waters once a day: bare dirt to grass, alfalfa a stage", () => {
  const { machine } = plant("sprinkler");
  __place(overworld, P(1, 64, 1), "minecraft:water");
  __place(overworld, P(2, 63, 3), "minecraft:dirt");
  const crop = __place(overworld, P(-2, 64, 2), `${NS}:alfalfa_crop`, { [`${NS}:growth`]: 1 });
  const done = BIO.tickSprinkler(machine);
  equal(done.regrown >= 1, true, "dirt regrown");
  equal(overworld.getBlock(P(2, 63, 3)).typeId, "minecraft:grass_block", "grass again");
  equal(state(crop, "growth"), 2, "the alfalfa grew");
  equal(BIO.tickSprinkler(machine), undefined, "once a day");
  equal(state(crop, "growth"), 2, "not again today");
  __place(overworld, P(1, 64, 1), "minecraft:air");
  __skipTime(DAY);
  __place(overworld, P(2, 63, 3), "minecraft:dirt");
  equal(BIO.tickSprinkler(machine), undefined, "no water: nothing");
});

test("1.2.1: the sprinkler is seen watering: three seconds of drops over the field, for a player near it", () => {
  const drops = () => overworld.particles.filter((p) => p.id === "minecraft:water_splash_particle_manual");
  __advance(61); // the test before's drops
  const run = (away, midway = () => {}) => {
    const { machine } = plant("sprinkler");
    __newPlayer(at(away));
    __place(overworld, P(1, 64, 1), "minecraft:water");
    overworld.particles = [];
    BIO.tickSprinkler(machine);
    __advance(30);
    midway(machine);
    const half = drops().length;
    __advance(60);
    return [half, drops().length];
  };
  const [half, all] = run(5);
  assert(half > 0 && half < all && all <= 60, `spread over time, and few: ${half}, ${all}`);
  assert(drops().every(({ location: { x, y, z } }) => y > 64.5 && y < 65 && Math.hypot(x - 0.5, z - 1.5) <= 3), "round the sprinkler, over the crop");
  equal(run(40)[1], 0, "nobody near: none");
  const [before, after] = run(5, (machine) => machine.setType("minecraft:air"));
  equal(after, before, "broken: it stops");
});

// --- 1.2 M20 紡織廠 (systems/textileMill.js) ------------------------------------------------

const TEXTILE = await import("../../packs/BP/scripts/systems/textileMill.js");

test("M20 textile mill: the powered spinning wheel and loom work four at once, twice as fast; the vat tans eight", () => {
  const spin = plant("powered_spinning_wheel");
  spin.above.addItem(new ItemStack("minecraft:white_wool", 5));
  for (let n = 0; n <= 10; n++) MACH.tickMachine(spin.machine);
  equal(spin.below.count(`${NS}:yarn`), 8, "four wools spun in half the wheel's time");
  equal(spin.above.count("minecraft:white_wool"), 0, "the fifth started next");
  const loom = plant("powered_loom");
  loom.above.addItem(new ItemStack(`${NS}:yarn`, 8));
  for (let n = 0; n <= 10; n++) MACH.tickMachine(loom.machine);
  equal(loom.below.count(`${NS}:wool_cloth`), 4, "four cloths");
  const vat = plant("tanning_vat");
  const below = hopperItems(__place(overworld, P(0, 63, 1), "minecraft:chest"));
  vat.above.addItem(new ItemStack(`${NS}:raw_hide`, 5));
  vat.above.addItem(new ItemStack(`${NS}:pig_skin`, 3));
  vat.above.addItem(new ItemStack(`${NS}:sheep_skin`, 2));
  MACH.tickMachine(vat.machine);
  equal(vat.above.count(`${NS}:raw_hide`) + vat.above.count(`${NS}:pig_skin`), 0, "eight hides in at once");
  for (let n = 0; n < 40; n++) MACH.tickMachine(vat.machine);
  equal(below.count("minecraft:leather"), 8, "eight leathers in the rack's day");
});

test("M20 textile mill: the shearing station shears sheep and alpacas, and combs goats once a day, into the container below", () => {
  const { machine } = plant("shearing_station");
  const below = hopperItems(__place(overworld, P(0, 63, 1), "minecraft:chest"));
  const sheep = ranch("sheep", 1, "female", 1);
  const alpaca = ranch("alpaca", 0, "female", 2);
  const goat = ranch("goat", -1, "female", 1);
  const lamb = ranch("sheep", 0, "female", 0);
  lamb.triggerEvent("kaleidoscope_ranching:become_baby");
  ranch("cow", 1, "female", 2);
  const far = ranch("sheep", 9, "female", 9);
  equal(TEXTILE.tickShearingStation(machine), 3, "the sheep, the alpaca and the goat");
  assert(sheep.hasComponent("minecraft:is_sheared") && alpaca.hasComponent("minecraft:is_sheared"), "sheared");
  assert(below.count("minecraft:white_wool") >= 1, "wool below");
  assert(below.count(`${NS}:alpaca_wool`) >= 1, "alpaca wool below");
  equal(below.count(`${NS}:goat_cashmere`), 1, "a goat's cashmere");
  assert(!far.hasComponent("minecraft:is_sheared"), "out of reach");
  equal(TEXTILE.tickShearingStation(machine), 0, "nothing more today");
  __skipTime(DAY);
  equal(TEXTILE.tickShearingStation(machine), 1, "the goat again the next day; the sheep wait to regrow");
});

// --- 1.2 M21 保養與 API (systems/maintenance.js, api/ranchingApi.js) ---------------------------

const MAINT = await import("../../packs/BP/scripts/systems/maintenance.js");
const { MAINTENANCE } = MACH_DATA;

test("M21 upkeep: a machine counts its work, wants oil and gathers dust; oil and the brush set it right", () => {
  const { machine, above } = plant("pasteurizer");
  const player = __newPlayer(at(0, 3));
  equal(POWER.machineSpeed(machine), 1, "new and clean");
  above.addItem(new ItemStack(`${NS}:cow_milk`, 4));
  MACH.tickMachine(machine);
  equal(MAINT.wearOf(machine).oil, 1, "a pass of work counted");
  for (let n = 1; n < MAINTENANCE.dustPasses; n++) MAINT.noteWork(machine);
  equal(POWER.machineSpeed(machine), MAINTENANCE.dustSpeed, "dusty: a little slower");
  for (let n = MAINTENANCE.dustPasses; n < MAINTENANCE.oilPasses; n++) MAINT.noteWork(machine);
  equal(POWER.machineSpeed(machine), MAINTENANCE.dustSpeed * MAINTENANCE.oilSpeed, "dry and dusty: much slower, never broken");
  hold(player, `${NS}:machine_oil`, 2);
  __click(player, machine);
  equal(MAINT.wearOf(machine).oil, 0, "oiled");
  equal(player.inventory.count(`${NS}:machine_oil`), 1, "one oil used");
  equal(player.inventory.count("minecraft:glass_bottle"), 1, "the bottle back");
  equal(POWER.machineSpeed(machine), MAINTENANCE.dustSpeed, "only the dust left");
  __click(player, machine);
  refused(player, "no oil wanted yet");
  hold(player, `${NS}:machine_brush`);
  __click(player, machine);
  equal(POWER.machineSpeed(machine), 1, "brushed clean");
  __click(player, machine);
  refused(player, "nothing to brush");
  __click(player, overworld.getBlock(P(0, 64, 0)));
  refused(player, "the water wheel is no machine");
  noText(player, "upkeep");
});

test("1.2.1: a dusty machine's smoke needs a player near and follows the particle setting", () => {
  const { machine } = plant("pasteurizer");
  for (let n = 0; n < MAINTENANCE.dustPasses; n++) MAINT.noteWork(machine);
  const puffs = () => {
    overworld.particles = [];
    MAINT.noteWork(machine);
    return overworld.particles.length;
  };
  equal(puffs(), 0, "nobody near");
  __newPlayer(at(3));
  equal(puffs(), 1, "seen");
  world.setDynamicProperty("kr:cfg:block_fx", false);
  equal(puffs(), 0, "off in the settings");
  world.setDynamicProperty("kr:cfg:block_fx", undefined);
});

test("audit: an idle scraper or sprinkler turns without wearing", () => {
  const { machine } = plant("manure_scraper");
  BIO.tickScraper(machine);
  BIO.tickScraper(machine);
  equal(MAINT.wearOf(machine).oil, 0, "nothing scraped: no wear");
  __place(overworld, P(0, 64, 3), "minecraft:chest");
  __place(overworld, P(0, 64, 2), `${NS}:manure`);
  BIO.tickScraper(machine);
  equal(MAINT.wearOf(machine).oil, 1, "a pile scraped: one pass of wear");
});

test("M21 upkeep: can be turned off, and a broken machine forgets its wear", () => {
  const { machine } = plant("pasteurizer");
  for (let n = 0; n < MAINTENANCE.oilPasses; n++) MAINT.noteWork(machine);
  equal(POWER.machineSpeed(machine), MAINTENANCE.dustSpeed * MAINTENANCE.oilSpeed, "worn");
  system.sendScriptEvent(`${NS}:config`, "maintenance off");
  equal(world.getDynamicProperty(MAINT.CFG_MAINTENANCE), false, "turned off");
  equal(POWER.machineSpeed(machine), 1, "full speed with upkeep off");
  MAINT.noteWork(machine);
  equal(MAINT.wearOf(machine).oil, MAINTENANCE.oilPasses, "no wear counted while off");
  system.sendScriptEvent(`${NS}:config`, "maintenance on");
  equal(POWER.machineSpeed(machine), MAINTENANCE.dustSpeed * MAINTENANCE.oilSpeed, "on again: still worn");
  MAINT.clearWear(overworld, machine.location);
  equal(MAINT.wearOf(machine).oil, 0, "cleared when broken");
  for (let n = 0; n < MAINTENANCE.oilPasses; n++) MAINT.noteWork(machine);
  __place(overworld, machine.location, `${NS}:bottler`, { "minecraft:cardinal_direction": "north", [`${NS}:turn`]: 0, [`${NS}:busy`]: false });
  equal(MAINT.wearOf(overworld.getBlock(machine.location)).oil, 0, "another machine in its place starts fresh");
});

// --- 1.2.1 blocks and machines on the real server --------------------------------------------

/** Every block of the pack that has a use of its own, so that it takes every click. */
const TAKES_CLICKS = ["trough", "water_trough", "auto_waterer", "nursing_trough", "compost_bin", "food_waste_bin", "hay_rack", "pasture_post", "hitching_post",
  "milking_rack", "milking_stall", "nest_box", "incubator", "butcher_rack", "carcass_hook_rack", "smokehouse", "aging_cellar", "rug", "belt_pulley", "steam_boiler", "treadmill", "biogas_digester"];
const BLOCK_FILES = readdirSync(new URL("../../packs/BP/blocks/", import.meta.url)).map((file) => JSON.parse(readFileSync(new URL(`../../packs/BP/blocks/${file}`, import.meta.url), "utf8")));
const setAir = (block) => () => block.setType("minecraft:air");

test("1.2.1: only a block with a use of its own takes clicks; a shaft or a machine goes against any other", () => {
  freshPower();
  const player = __newPlayer(at(0, 3));
  for (const { "minecraft:block": def } of BLOCK_FILES) {
    const id = def.description.identifier.slice(NS.length + 1);
    if (TAKES_CLICKS.includes(id) || id.startsWith("placed_") || id.endsWith("cheese_wheel")) continue;
    const component = Object.keys(def.components).find((key) => !key.startsWith("minecraft:"));
    if (component === `${NS}:station` || component === `${NS}:auto_station` || component === `${NS}:placed_food`) continue;
    assert(!COMPONENTS[component]?.onPlayerInteract, `${id} takes clicks it has no use for`);
  }
  const wheel = power("windmill", P(0, 64, 0), { turn: 0 });
  hold(player, `${NS}:shaft`, 2);
  equal(__click(player, wheel, { face: "South" }), "placed", "a shaft against a windmill");
  equal(overworld.getBlock(P(0, 64, 1)).typeId, `${NS}:shaft`, "and there it is");
  hold(player, `${NS}:powered_churn`);
  equal(__click(player, overworld.getBlock(P(0, 64, 1)), { face: "South" }), "placed", "a machine against the shaft");
  noText(player, "placing");
});

test("1.2.1: a click still puts a block the clock has lost back on it, one try a press", () => {
  freshPower();
  const player = __newPlayer(at(0, 3));
  const registered = () => world.getDynamicPropertyIds().some((key) => String(world.getDynamicProperty(key)).includes("overworld|0,64,0"));
  const mill = __place(overworld, P(0, 64, 0), `${NS}:windmill`, { [`${NS}:turn`]: 0 }); // never seen: a save with a full registry
  equal(registered(), false, "not on the clock");
  hold(player, "minecraft:stick");
  __click(player, mill, { held: true });
  equal(registered(), false, "one click a press");
  __click(player, mill);
  equal(registered(), true, "on it now");
  equal(player.sounds.length, 0, "no refusal");
  clearWorld();
  __click(player, mill, { after: setAir(mill) });
  equal(registered(), false, "not a block that went in the same tick");
});

test("1.2.1: oil and the brush work on every machine, those that answer clicks themselves too", () => {
  freshPower();
  const player = __newPlayer(at(0, 3));
  for (const id of MACH_DATA.MACHINE_IDS.map((name) => `${NS}:${name}`)) {
    const machine = __place(overworld, P(0, 64, 0), id);
    MAINT.noteWork(machine);
    hold(player, `${NS}:machine_oil`, 2);
    __click(player, machine);
    equal(MAINT.wearOf(machine).oil, 0, `${id} oiled`);
    equal(player.inventory.count(`${NS}:machine_oil`), 1, `${id}: one oil used`);
    __click(player, machine, { held: true });
    equal(player.sounds.length, 0, `${id}: a button kept down is one use`);
    MAINT.noteWork(machine);
    __click(player, machine, { after: () => hold(player, "minecraft:diamond") });
    equal(player.inventory.count("minecraft:diamond"), 1, `${id}: what came into the hand since is not used up`);
    hold(player, `${NS}:machine_brush`);
    __click(player, machine);
    equal(MAINT.wearOf(machine).dust, 0, `${id} brushed`);
    for (let i = 0; i < player.inventory.size; i++) player.inventory.setItem(i, undefined);
  }
  // Another add-on's machine never wears: a click on it stays its own.
  let opened = 0;
  mc.__foreignBlock("other:press", { onPlayerInteract: () => opened++ });
  POWER.registerMachine("other:press", { demand: 1, foreign: true });
  hold(player, `${NS}:machine_oil`);
  __click(player, __place(overworld, P(0, 64, 0), "other:press"));
  equal(opened, 1, "the press is opened");
  __click(player, __place(overworld, P(0, 64, 0), "minecraft:stone"));
  refused(player, "stone is no machine");
});

test("1.2.1: fertilizer grows Cookery's crops, which answer clicks themselves; a ripe one is harvested", () => {
  clearWorld();
  const GROWTH = "kaleidoscope_cookery:growth";
  const LOCATION = "kaleidoscope_cookery:location";
  mc.__defineState(GROWTH, [0, 1, 2, 3, 4, 5, 6, 7]);
  const player = __newPlayer(at(0));
  let clicked = 0;
  for (const id of ["tomato_seed", "rice"]) mc.__foreignBlock(`kaleidoscope_cookery:${id}`, { onPlayerInteract: () => clicked++ });
  const left = () => player.inventory.count(`${NS}:fertilizer`);
  hold(player, `${NS}:fertilizer`, 8);
  const tomato = __place(overworld, at(1), "kaleidoscope_cookery:tomato_seed", { [GROWTH]: 0 });
  __click(player, tomato);
  equal(tomato.permutation.getState(GROWTH), 2, "two stages on");
  equal(left(), 7, "one used");
  __click(player, tomato, { held: true });
  equal(tomato.permutation.getState(GROWTH), 2, "a button kept down is one use");
  __click(player, tomato, { after: setAir(tomato) });
  equal(left(), 7, "broken in the same tick: none used");
  __place(overworld, at(1), "kaleidoscope_cookery:tomato_seed", { [GROWTH]: 7 });
  equal(clicked, 0, "no harvest yet");
  __click(player, tomato);
  equal(clicked, 1, "ripe: Cookery's harvest");
  equal(left(), 7, "and no fertilizer");
  // The tea tree is ripe at 5, though the state runs to 7 on the other crops.
  mc.__foreignBlock("kaleidoscope_cookery:tea_tree", { onPlayerInteract: () => clicked++ }, { [GROWTH]: [0, 1, 2, 3, 4, 5] });
  const tea = __place(overworld, at(2), "kaleidoscope_cookery:tea_tree", { [GROWTH]: 4 });
  __click(player, tea);
  equal(tea.permutation.getState(GROWTH), 5, "one stage from ripe: ripe, not back to a seedling");
  __click(player, tea);
  equal(clicked, 2, "and then picked");
  equal(left(), 6, "one used on it");
  // Rice stands in three sections that grow as one; any of them may be clicked.
  const rice = [0, 1, 2].map((n) => __place(overworld, P(3, 64 + n, 0), "kaleidoscope_cookery:rice", { [GROWTH]: 1, [LOCATION]: n }));
  __click(player, rice[1]);
  equal(rice.map((b) => `${b.permutation.getState(LOCATION)}:${b.permutation.getState(GROWTH)}`).join(" "), "0:3 1:3 2:3", "all three sections");
  equal(left(), 5, "for one fertilizer");
  noText(player, "fertilizer");
});

test("1.2.1: a fertilized pitcher crop grows its upper half, and not where there is no room", () => {
  clearWorld();
  mc.__defineState("growth", [0, 1, 2, 3, 4, 5, 6, 7]);
  const player = __newPlayer(at(0));
  hold(player, `${NS}:fertilizer`, 8);
  const PITCHER = "minecraft:pitcher_crop";
  const low = __place(overworld, P(1, 64, 0), PITCHER, { growth: 0, upper_block_bit: false });
  const up = overworld.getBlock(P(1, 65, 0));
  const look = () => [low, up].map((b) => (b.typeId === PITCHER ? `${b.permutation.getState("growth")}${b.permutation.getState("upper_block_bit") ? "u" : ""}` : b.typeId)).join(" ");
  __click(player, low);
  equal(look(), "2 minecraft:air", "still one block");
  up.setType("minecraft:stone");
  __click(player, low);
  equal(look(), "2 minecraft:stone", "no room");
  equal(player.inventory.count(`${NS}:fertilizer`), 7, "none used on it");
  refused(player, "no room to grow");
  up.setType("minecraft:air");
  __click(player, low);
  equal(look(), "4 4u", "both halves");
  low.setPermutation(low.permutation.withState("growth", 3));
  up.setPermutation(up.permutation.withState("growth", 3));
  __click(player, up);
  equal(look(), "4 4u", "from the upper half too");
  equal(player.inventory.count(`${NS}:fertilizer`), 5, "one each");
});

test("1.2.1: the waste bin hands back the bowl or bottle of vanilla foods, which show scripts no food component", () => {
  for (const [food, left] of [["mushroom_stew", "bowl"], ["rabbit_stew", "bowl"], ["beetroot_soup", "bowl"], ["suspicious_stew", "bowl"], ["honey_bottle", "glass_bottle"], ["bread", undefined]]) {
    clearWorld();
    const player = __newPlayer(at(0));
    hold(player, `minecraft:${food}`, 1);
    __click(player, binAt());
    equal(player.inventory.slots.filter(Boolean).map((s) => s.typeId).join(), left ? `minecraft:${left}` : "", food);
  }
});

test("1.2.1: a piston breaks alfalfa and manure for their loot, as it does wheat", () => {
  for (const id of ["alfalfa_crop", "manure"]) {
    const { components } = BLOCK_FILES.map((file) => file["minecraft:block"]).find((def) => def.description.identifier === `${NS}:${id}`);
    equal(components["minecraft:movable"]?.movement_type, "popped", id);
  }
});

test("1.2.1: the clutch answers a torch, a daylight sensor and a signal through a block, and holds while it cannot be read", () => {
  freshPower();
  __newPlayer(at(0));
  __place(overworld, P(0, 63, 0), "minecraft:flowing_water");
  build("water_wheel", P(0, 64, 0), { turn: 0 });
  const mill = power("powered_churn", P(0, 64, 3), { turn: 0, busy: false });
  build("shaft", P(0, 64, 2), { turn: 0, vertical: false });
  const clutch = build("clutch", P(0, 64, 1), { turn: 0, engaged: true });
  POWER.machineTurning(mill, true);
  for (const from of ["torch", "daylight sensor", "a solid block"]) {
    overworld.redstone.set("0,64,1", { power: 15, from });
    for (let n = 0; n < POWER_DATA.TURN_TICKS && state(clutch, "engaged"); n++) __advance(1);
    equal(state(clutch, "engaged"), false, `cut by ${from}`);
    // Its lever has just moved: whatever looks at it in the next ticks must not take the blank for no signal.
    for (let n = 0; n < 8; n++) {
      if (n % 2) runBlockClock();
      POWER.invalidate(); // a block of the line placed or broken
      equal(POWER.machineSpeed(mill), 0, `stays cut by ${from}, ${n} ticks on`);
      equal(state(clutch, "engaged"), false, `and shows it, ${n} ticks on`);
      __advance(1);
    }
    overworld.redstone.delete("0,64,1");
    __advance(POWER_DATA.TURN_TICKS * 2);
    equal(state(clutch, "engaged"), true, `joined again after ${from}`);
  }
  // The signal is followed with the parts' motion switched off as well.
  world.setDynamicProperty("kr:cfg:block_fx", false);
  overworld.redstone.set("0,64,1", 15);
  __advance(POWER_DATA.TURN_TICKS);
  equal(state(clutch, "engaged"), false, "cut with the effects off");
});

test("1.2.1: a dusty or short machine loses only its share of speed, not the rest of the pass", () => {
  /** Finished batches after `passes` clock passes at `factor` speed. */
  const work = (id, passes, wear) => {
    const { machine, above } = plant(id);
    const below = hopperItems(__place(overworld, P(0, 63, 1), "minecraft:chest"));
    let done = 0;
    const count = () => below.slots.filter(Boolean).reduce((n, s) => n + s.amount, 0);
    for (let n = 0; n < passes + 1; n++) {
      if (id === "carcass_cutter") above.addItem(carcassFrom("chicken", "female"));
      else above.addItem(new ItemStack("minecraft:hay_block", 64));
      world.setDynamicProperty(`${NS}:wear:minecraft:overworld:0,64,1`, JSON.stringify({ type: machine.typeId, oil: 0, dust: 0, ...wear }));
      const before = count();
      (id === "carcass_cutter" ? MEAT.tickCutter : MACH.tickMachine)(machine);
      if (count() > before) done++;
      below.slots.fill(undefined);
    }
    return done;
  };
  const DUSTY = { dust: MAINTENANCE.dustPasses };
  equal(work("powered_chaff_cutter", 12, {}), 12, "clean: a batch a pass");
  equal(work("powered_chaff_cutter", 12, DUSTY), 12 * MAINTENANCE.dustSpeed, "dusty: three quarters of that, not half");
  equal(work("powered_chaff_cutter", 12, { oil: MAINTENANCE.oilPasses }), 12 * MAINTENANCE.oilSpeed, "dry: half");
  equal(work("carcass_cutter", 24, {}), 12, "the carcass cutter: two passes each");
  equal(work("carcass_cutter", 24, DUSTY), 9, "dusty: three quarters");
  // A sixth of a pass six times is a whole one, whatever the rounding.
  const batch = { passes: 1, progress: 0 };
  for (let n = 0; n < 5; n++) MACH.workBatch(batch, 1 / 6);
  assert(batch.progress < 1, "not yet");
  MACH.workBatch(batch, 1 / 6);
  equal(batch.progress, 1, "done");
  equal(MACH.workBatch({ passes: 2, progress: 2 }, 1), 0, "a finished batch waiting for room saves nothing up");
});

test("1.2.1: what is held when a block goes in the same tick as the click stays in the hand", () => {
  const CLICKS = [["smokehouse", "raw_sausage", 8], ["smokehouse", "minecraft:oak_log", 4], ["steam_boiler", "minecraft:coal", 8], ["biogas_digester", "manure_item", 8], ["belt_pulley", "drive_belt", 1],
    ["carcass_hook_rack", "cow_carcass", 1], ["butcher_rack", "cow_carcass", 1], ["food_waste_bin", "minecraft:bread", 8], ["incubator", "fertilized_duck_egg", 4], ["nest_box", "fertilized_duck_egg", 4],
    ["trough", "minecraft:wheat", 10], ["nursing_trough", "cow_milk", 6], ["compost_bin", "manure_item", 4], ["hay_rack", "forage", 8], ["water_trough", "minecraft:water_bucket", 1], ["rug", "minecraft:red_dye", 2]];
  for (const [id, item, amount] of CLICKS) for (const sneak of [false, true]) for (const when of ["before", "after"]) for (const to of ["minecraft:air", "minecraft:stone"]) {
    clearWorld();
    const player = __newPlayer(at(0, 3));
    player.isSneaking = sneak;
    const type = item.includes(":") ? item : `${NS}:${item}`;
    hold(player, type, amount);
    const max = player.inventory.count(type);
    const file = BLOCK_FILES.map((f) => f["minecraft:block"]).find((def) => def.description.identifier === `${NS}:${id}`);
    const first = Object.fromEntries(Object.entries(file.description.states ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v.values.min]));
    const block = __place(overworld, P(1, 64, 0), `${NS}:${id}`, first);
    const why = `${id}, ${item}${sneak ? ", sneaking" : ""}: gone ${when} the block hears of it, now ${to}`;
    // Handled at once and then broken, the block gives back what went in (its own break event): not tested here.
    if (when === "after" && !["smokehouse", "steam_boiler", "biogas_digester", "belt_pulley"].includes(id)) continue;
    __click(player, block, { [when]: () => block.setType(to) });
    equal(player.inventory.count(type), max, why);
  }
  // The last slice, eaten by two players in one tick: one slice.
  clearWorld();
  const [a, b] = [__newPlayer(at(0, 3)), __newPlayer(at(0, -3))];
  for (const player of [a, b]) hold(player, "minecraft:iron_sword");
  const wheel = __place(overworld, P(1, 64, 0), `${NS}:cheese_wheel`, { [`${NS}:cut`]: 3 });
  __click(a, wheel, { after: () => COMPONENTS[`${NS}:cheese_wheel`].onPlayerInteract({ block: wheel, player: b, dimension: overworld }) });
  equal([a, b].flatMap((player) => player.inventory.slots.filter(Boolean)).filter((s) => !s.typeId.endsWith("sword")).reduce((n, s) => n + s.amount, 0) + overworld.items.length, 1, "one slice between them");
});

test("1.2.1: the shearing station takes one fleece from a sheep whose shearing waits at the rim of the loaded area", () => {
  const { machine } = plant("shearing_station");
  const below = hopperItems(__place(overworld, P(0, 63, 1), "minecraft:chest"));
  const sheep = ranch("sheep", 1, "female", 1);
  const pass = () => (__advance(5), TEXTILE.tickShearingStation(machine));
  sheep.ticking = false; // blocks are clocked out there, animals stand still
  equal(pass(), 1, "sheared");
  const wool = below.count("minecraft:white_wool");
  for (let n = 0; n < 5; n++) equal(pass(), 0, "still waiting: not again");
  equal(below.count("minecraft:white_wool"), wool, "one fleece");
  sheep.__resume();
  assert(sheep.hasComponent("minecraft:is_sheared"), "the shearing arrives");
  equal(pass(), 0, "bare");
  const regrow = () => sheep.triggerEvent(`${NS}:regrow_wool`);
  regrow();
  equal(pass(), 1, "grown back the same day: shorn again");
  __advance(5);
  regrow();
  equal(pass(), 1, "and again, close by");
});

test("1.2.1: the API example loads clean: an entity format the game has, and a use time for its food", () => {
  const read = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));
  equal(read("examples/api-example/BP/entities/alpaca.json").format_version, read("packs/BP/entities/alpaca.json").format_version, "the entity format our own use");
  for (const file of readdirSync(new URL("../../examples/api-example/BP/items/", import.meta.url))) {
    const { components } = read(`examples/api-example/BP/items/${file}`)["minecraft:item"];
    if (components["minecraft:food"]) assert(components["minecraft:use_modifiers"]?.use_duration > 0, `${file}: food needs minecraft:use_modifiers`);
  }
});

test("M21 API: other add-ons' power sources and machines join the networks; query_power reads them", () => {
  freshPower();
  system.__scriptEvents.length = 0;
  system.sendScriptEvent(`${API}:api_ping`, "{}");
  const caps = sent("api_ready").at(-1)?.capabilities ?? [];
  for (const cap of ["industry_power", "industry_machine"]) assert(caps.includes(cap), `capability ${cap}`);

  let r = call("register_power_source", { block: "kr_test:dynamo", output: 4 });
  equal(r.ok, true, "a source registered");
  equal(call("register_power_source", { block: "kr_test:solar", output: 2, when: "sky" }).ok, true, "a sky source");
  equal(call("register_machine", { block: "kr_test:mill", demand: 3 }).ok, true, "a machine registered");
  r = call("register_power_source", { block: "minecraft:furnace", output: 4 });
  equal(r.ok, false, "only its own namespace");
  equal(r.id, "minecraft:furnace", "the failure names the block");
  equal(call("register_power_source", { block: "kr_test:x", output: 0 }).ok, false, "output 1 to 16");
  equal(call("register_power_source", { block: "kr_test:x", output: 2, when: "lava" }).ok, false, "when always, water or sky");
  equal(call("register_machine", { block: "kr_test:y", demand: 17 }).ok, false, "demand 1 to 16");

  __place(overworld, P(0, 64, 0), "kr_test:dynamo");
  const mill = __place(overworld, P(0, 64, 1), "kr_test:mill");
  __place(overworld, P(0, 64, 2), "kr_test:mill");
  const press = power("pasteurizer", P(0, 64, 3), { turn: 0, busy: false });
  system.__scriptEvents.length = 0;
  system.sendScriptEvent(`${API}:query_power`, JSON.stringify({ x: 0, y: 64, z: 2, ref: "p1" }));
  let info = sent("power_info").at(-1);
  equal(info.ref, "p1", "ref echoed");
  equal(info.found, true, "on a network");
  equal(info.supply, 4, "the dynamo's four");
  equal(info.demand, 6, "two mills ask three each; the idle pasteurizer asks nothing");
  equal(info.speed, 0.667, "two thirds of full speed");
  equal(info.blocks, 4, "four blocks");
  equal(POWER.machineSpeed(mill), 4 / 6, "the foreign machine shares the power too");

  __place(overworld, P(0, 64, -1), "kr_test:solar");
  POWER.resetPower();
  system.sendScriptEvent(`${API}:query_power`, JSON.stringify({ x: 0, y: 64, z: 2 }));
  equal(sent("power_info").at(-1).supply, 6, "the sky source adds its two");
  __place(overworld, P(0, 70, -1), "minecraft:stone");
  POWER.resetPower();
  system.sendScriptEvent(`${API}:query_power`, JSON.stringify({ x: 0, y: 64, z: 2 }));
  equal(sent("power_info").at(-1).supply, 4, "roofed over, it gives nothing");

  system.sendScriptEvent(`${API}:query_power`, JSON.stringify({ x: 9, y: 64, z: 9 }));
  equal(sent("power_info").at(-1).found, false, "nothing there");
  system.sendScriptEvent(`${API}:query_power`, "not json");
  assert(sent("power_info").at(-1).error, "bad JSON answered with an error");
  system.sendScriptEvent(`${API}:query_power`, JSON.stringify({ x: 0, y: 999, z: 0, ref: "bad" }));
  assert(sent("power_info").at(-1).error, "y out of range");
  equal(sent("power_info").at(-1).ref, "bad", "the ref comes back with the error");
  assert(press, "placed");
});

test("M21 API: machines announce their batches, and the network its changes, as industry events", () => {
  const { machine, above } = plant("pasteurizer");
  system.__scriptEvents.length = 0;
  above.addItem(new ItemStack(`${NS}:cow_milk`, 4));
  MACH.tickMachine(machine);
  const started = sent("industry_event").find((e) => e.type === "machine_started");
  equal(started?.machine, `${NS}:pasteurizer`, "machine_started names the machine");
  equal(started?.recipe, "pasteurize/milk", "and the recipe");
  equal(started?.location?.z, 1, "and where it is");
  for (let n = 0; n < 4; n++) MACH.tickMachine(machine);
  assert(sent("industry_event").some((e) => e.type === "machine_finished"), "machine_finished");
  assert(!sent("animal_event").some((e) => e.type?.startsWith("machine_")), "not on the animal channel");
  system.__scriptEvents.length = 0;
  POWER.powerBlockEvents().onPlace({ block: overworld.getBlock(P(0, 64, 1)), previousBlock: { type: { id: "minecraft:air" } } });
  assert(sent("industry_event").some((e) => e.type === "power_network_changed" && e.location?.z === 1), "power_network_changed");
});

// --- Audit fixes (2026-12) ----------------------------------------------------------------

test("audit: every notebook text key exists in all three languages", () => {
  const ui = ["notebook", "roster"].map((f) => readFileSync(new URL(`../../packs/BP/scripts/ui/${f}.js`, import.meta.url), "utf8")).join("\n");
  const keys = new Set([...ui.matchAll(/\bT\("([a-z0-9_.]+)"/g)].map((m) => `kaleidoscope_ranching.ui.${m[1]}`));
  assert(keys.has("kaleidoscope_ranching.ui.settings.maintenance"), "the upkeep toggle is read");
  for (const lang of ["zh_TW", "zh_CN", "en_US"]) {
    const text = readFileSync(new URL(`../../packs/RP/texts/${lang}.lang`, import.meta.url), "utf8");
    const have = new Set(text.split(/\r?\n/).map((line) => line.split("=")[0]));
    for (const key of keys) assert(have.has(key), `${lang} has ${key}`);
  }
});

test("audit: the API takes registrations only from scripts, and refuses inherited feed kinds", () => {
  system.__scriptEvents.length = 0;
  system.__commandScriptEvent(`${API}:register_feed`, JSON.stringify({ item: "kr_cmd:oats", kind: "grain" }));
  equal(sent("api_result").length, 0, "a /scriptevent from a player is ignored");
  equal(LIVE_FEEDS["kr_cmd:oats"], undefined, "nothing registered");
  for (const kind of ["constructor", "toString", "__proto__"]) {
    equal(call("register_feed", { item: "kr_test:oats_" + kind.length, kind }).ok, false, `kind ${kind} refused`);
  }
  equal(call("register_animal", { id: "kr_test:yak9", reproduction: "gestation", breedItems: ["minecraft:wheat"], care: { eats: ["toString"] } }).ok, false, "care.eats refuses inherited names");
  equal(call("register_feed", { item: "kr_test:oats_ok", kind: "grain" }).ok, true, "a real kind still works");
});

// --- Report ---------------------------------------------------------------

const failed = results.filter((result) => !result.ok);
for (const result of results) console.log(`${result.ok ? "ok  " : "FAIL"} ${result.name}${result.ok ? "" : `\n     ${result.error.message}`}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
