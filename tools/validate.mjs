// Checks the pack before it is built or committed:
//   1. every JSON file under packs/ parses;
//   2. the data tables agree with each other (no undeclared identifiers,
//      no empty fields, every animal has a carcass and a butchering entry).
//
// Run with: node tools/validate.mjs

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PNG } from "./png.mjs";
import { drawnFor, lowestPoint } from "./posed.mjs";
import { damageProblems, groupProblems } from "./entity_rules.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = join(root, "packs", "BP", "scripts", "data");
const load = (name) => import(pathToFileURL(join(dataDir, name)).href);

const errors = [];
const fail = (message) => errors.push(message);

// --- 1. JSON syntax -------------------------------------------------------

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const jsonFiles = walk(join(root, "packs")).filter((path) => path.endsWith(".json"));
for (const path of jsonFiles) {
  try {
    JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    fail(`${relative(root, path)}: ${error.message}`);
  }
}

// --- 2. Data tables -------------------------------------------------------

const { ITEMS } = await load("items.js");
const { BLOCKS } = await load("blocks.js");
const { ANIMALS, NEEDS, FERTILIZED_CHANCE_BY_AFFECTION, AFFECTION } = await load("animals.js");
const { FEEDS, KIND_TIER } = await load("feeds.js");
const { SPECIES } = await load("species.js");
const { PROCESSING_RECIPES, VANILLA_COOKING, WOK_MEATS } = await load("processing.js");
const { TAGGED } = await load("tags.js");
/** A recipe input's item ids; a { tag } input stands for Ranching's own items with that tag (data/tags.js). */
const inputIdsOf = (input) => (input.tag ? TAGGED[input.tag] ?? [] : input.anyOf ?? [input.item]);
const { BUTCHER_TABLE } = await load("butcher.js");

const itemIds = new Set(ITEMS.map((item) => item.id));
const blockIds = new Set(BLOCKS.map((block) => block.id));

function unique(list, label) {
  const seen = new Set();
  for (const id of list) {
    if (seen.has(id)) fail(`${label}: duplicate id "${id}"`);
    seen.add(id);
  }
}
unique(ITEMS.map((item) => item.id), "items.js");
unique(BLOCKS.map((block) => block.id), "blocks.js");
unique(ANIMALS.map((animal) => animal.id), "animals.js");
unique(PROCESSING_RECIPES.map((recipe) => recipe.id), "processing.js");

for (const entry of [...ITEMS, ...BLOCKS]) {
  for (const [key, value] of Object.entries(entry)) {
    if (typeof value !== "string" || value.trim() === "") fail(`registry entry "${entry.id}" has an empty "${key}"`);
  }
}

/** An item reference is valid when it is a vanilla id or a declared Ranching item. */
function checkItem(id, where) {
  if (typeof id !== "string" || id === "") return fail(`${where}: missing item id`);
  if (id.startsWith("minecraft:")) return;
  if (id.includes(":")) return fail(`${where}: unexpected namespace in "${id}"`);
  if (!itemIds.has(id)) fail(`${where}: item "${id}" is not declared in items.js`);
}

for (const animal of ANIMALS) {
  const where = `animals.js ${animal.id}`;
  checkItem(animal.carcass, `${where} carcass`);
  checkItem(animal.treat, `${where} treat`);
  if (!BUTCHER_TABLE[animal.carcass]) fail(`${where}: no butcher.js entry for "${animal.carcass}"`);
  const care = SPECIES[`kaleidoscope_ranching:${animal.id}`];
  if (!care) fail(`${where}: no row in M2's species.js`);
  else if (care.treat !== `kaleidoscope_ranching:${animal.treat}`) fail(`${where}: treat differs from species.js (${care.treat})`);
  if (!["gestation", "egg"].includes(animal.reproduction)) fail(`${where}: unknown reproduction "${animal.reproduction}"`);
  if (!(animal.days > 0)) fail(`${where}: days must be positive`);
  if (!animal.maleTrait) fail(`${where}: missing maleTrait`);
  if (animal.replaces === null && !animal.biomes?.length) fail(`${where}: a new animal needs spawn biomes`);
  if (animal.groomProduct) checkItem(animal.groomProduct, `${where} groomProduct`);
  if (!Array.isArray(animal.breedItems) || !Array.isArray(animal.temptItems)) fail(`${where}: breedItems and temptItems must be arrays`);
  [...(animal.breedItems ?? []), ...(animal.temptItems ?? [])].forEach((id) => checkItem(id, `${where} breed/tempt`));
  if (animal.reproduction === "gestation" && !animal.breedItems?.length) fail(`${where}: a gestation animal needs breedItems`);
  if (animal.reproduction === "egg") checkItem(animal.fertilizedEgg, `${where} fertilizedEgg`);

  const product = animal.dailyProduct;
  if (product) {
    const ids = [product.item];
    ids.forEach((id) => checkItem(id, `${where} dailyProduct`));
    if (!itemIds.has(product.via) && !blockIds.has(product.via)) fail(`${where}: dailyProduct.via "${product.via}" is not a declared tool or block`);
  }
}

for (const carcass of Object.keys(BUTCHER_TABLE)) {
  if (!ANIMALS.some((animal) => animal.carcass === carcass)) fail(`butcher.js: "${carcass}" belongs to no animal`);
  const cuts = BUTCHER_TABLE[carcass].cuts;
  if (!cuts?.length) fail(`butcher.js ${carcass}: no cuts`);
  for (const cut of cuts ?? []) {
    checkItem(cut.item, `butcher.js ${carcass}`);
    const [min, max] = cut.count ?? [];
    if (!(min >= 1 && max >= min)) fail(`butcher.js ${carcass}: bad count for "${cut.item}"`);
  }
}

// M2 tables use full identifiers; strip the namespace before checking.
const local = (id) => id.replace(/^kaleidoscope_ranching:/, "");
for (const [item, feed] of Object.entries(FEEDS)) {
  checkItem(local(item), "feeds.js");
  if (!(feed.kind in KIND_TIER)) fail(`feeds.js ${item}: unknown kind ${feed.kind}`);
}
for (const [type, row] of Object.entries(SPECIES)) {
  if (!ANIMALS.some((animal) => `kaleidoscope_ranching:${animal.id}` === type)) fail(`species.js: ${type} is not in animals.js`);
  checkItem(local(row.treat), `species.js ${type} treat`);
  for (const [item] of row.brushDrops ?? []) checkItem(local(item), `species.js ${type} brushDrops`);
}

for (const recipe of PROCESSING_RECIPES) {
  const where = `processing.js ${recipe.id}`;
  if (!blockIds.has(recipe.station)) fail(`${where}: station "${recipe.station}" is not declared in blocks.js`);
  if (!(recipe.ticks >= 0)) fail(`${where}: bad ticks`);
  for (const input of recipe.inputs) inputIdsOf(input).forEach((id) => checkItem(id, where));
  for (const output of recipe.outputs) checkItem(output.item, where);
}
for (const recipe of VANILLA_COOKING) {
  checkItem(recipe.input, `processing.js ${recipe.id}`);
  checkItem(recipe.output, `processing.js ${recipe.id}`);
}
for (const pair of WOK_MEATS) {
  checkItem(pair.raw, "processing.js WOK_MEATS");
  checkItem(pair.cooked, "processing.js WOK_MEATS");
}

if (NEEDS.length !== 4) fail("animals.js: expected four daily needs");
if (FERTILIZED_CHANCE_BY_AFFECTION.length !== AFFECTION.max + 1) fail("animals.js: fertilized chance needs one entry per affection level");

// Every declared item should be reachable from some table, so the registry
// does not accumulate dead entries.
const referenced = new Set();
const note = (id) => typeof id === "string" && !id.includes(":") && referenced.add(id);
for (const animal of ANIMALS) {
  [animal.carcass, animal.treat, animal.groomProduct, animal.fertilizedEgg, animal.dailyProduct?.via, ...animal.breedItems, ...animal.temptItems].forEach(note);
  const product = animal.dailyProduct;
  if (product) note(product.item);
}
Object.values(BUTCHER_TABLE).forEach((entry) => entry.cuts.forEach((cut) => note(cut.item)));
Object.keys(FEEDS).forEach((item) => note(local(item)));
Object.values(SPECIES).forEach((row) => [row.treat, ...(row.brushDrops ?? []).map(([item]) => item)].forEach((id) => note(local(id))));
PROCESSING_RECIPES.forEach((recipe) => {
  recipe.inputs.forEach((input) => inputIdsOf(input).forEach(note));
  recipe.outputs.forEach((output) => note(output.item));
  (recipe.aged?.outputs ?? []).forEach((output) => note(output.item)); // 1.1 熟成分級
});
VANILLA_COOKING.forEach((recipe) => [recipe.input, recipe.output].forEach(note));
WOK_MEATS.forEach((pair) => [pair.raw, pair.cooked].forEach(note));
{
  // 1.1: butcher-rack air-drying and water-trough washing (input → output).
  const { DRYING = {}, WASHING = {}, SMOKING = {} } = await load("processing.js");
  for (const table of [DRYING, WASHING, SMOKING]) for (const [from, to] of Object.entries(table)) [from, to].forEach(note);
}

// M5 dishes (data/dishes.js): every ingredient is a Ranching item, a vanilla
// item or a Cookery item; Ranching ones must be registered.
{
  const { DISHES, DISH_PREPS } = await load("dishes.js");
  const checkIngredient = (where, id) => {
    if (typeof id !== "string") return; // a { tag } slot
    const [ns, name] = id.includes(":") ? id.split(":") : ["kaleidoscope_ranching", id];
    if (ns === "kaleidoscope_ranching") {
      note(name);
      if (!itemIds.has(name)) fail(`dishes.js: ${where} uses unregistered "${id}"`);
    } else if (ns !== "minecraft" && ns !== "kaleidoscope_cookery") fail(`dishes.js: ${where} uses "${id}" from an unknown namespace`);
  };
  for (const dish of DISHES) {
    note(dish.id);
    (dish.slots ?? []).flat().forEach((id) => checkIngredient(dish.id, id));
    if (dish.input) checkIngredient(dish.id, dish.input);
    if (["stockpot", "wok"].includes(dish.station) && (dish.slots.length < 1 || dish.slots.length > 9)) fail(`dishes.js: ${dish.id} needs 1-9 slots for Cookery`);
  }
  for (const prep of DISH_PREPS) {
    note(prep.id);
    prep.makes.flat().forEach((id) => checkIngredient(prep.id, id));
  }
  // 1.2.1: a dish feeds at least as much as its ingredients eaten one by one (the cheapest choice
  // of each slot). Hunger of the vanilla and Cookery (v1.6.10) ingredients used; 0 = not food.
  const HUNGER = {
    "minecraft:egg": 0, "minecraft:bowl": 0, "minecraft:sugar": 0, "minecraft:stick": 0, "minecraft:bamboo": 0, "minecraft:cocoa_beans": 0,
    "minecraft:brown_mushroom": 0, "minecraft:red_mushroom": 0, "minecraft:bread": 5, "minecraft:potato": 1, "minecraft:carrot": 3,
    "minecraft:apple": 4, "minecraft:beetroot": 1, "minecraft:sweet_berries": 2, "minecraft:beef": 3, "minecraft:porkchop": 3,
    "minecraft:chicken": 2, "minecraft:mutton": 2, "minecraft:rabbit": 3, "minecraft:cooked_beef": 8, "minecraft:cooked_porkchop": 8,
    "minecraft:cooked_chicken": 6, "minecraft:cooked_mutton": 6, "minecraft:cooked_rabbit": 5,
    "kaleidoscope_cookery:raw_dough": 0, "kaleidoscope_cookery:rice": 0, "kaleidoscope_cookery:flour": 0, "kaleidoscope_cookery:raw_noodles": 0,
    "kaleidoscope_cookery:dried_tea_leaves": 0, "kaleidoscope_cookery:tomato": 2, "kaleidoscope_cookery:lettuce": 2,
    "kaleidoscope_cookery:red_chili": 1, "kaleidoscope_cookery:green_chili": 1, "kaleidoscope_cookery:cooked_rice": 6,
  };
  const hunger = (id) => {
    if (typeof id !== "string") return 0; // a tag of milks or eggs: never the bulk of a dish
    if (id in HUNGER) return HUNGER[id];
    const [ns, name] = id.includes(":") ? id.split(":") : ["kaleidoscope_ranching", id];
    const file = join(root, "packs/BP/items", `r_${name}.json`);
    if (ns === "kaleidoscope_ranching" && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"))["minecraft:item"].components["minecraft:food"]?.nutrition ?? 0;
    fail(`dishes.js: the hunger of "${id}" is unknown; add it to HUNGER in tools/validate.mjs`);
    return 0;
  };
  const total = (slots) => slots.reduce((sum, slot) => sum + Math.min(...[slot].flat().map(hunger)), 0);
  const prepped = new Map(DISH_PREPS.map((prep) => [prep.id, Math.min(...prep.makes.map(total))]));
  for (const dish of DISHES) {
    const input = dish.input?.split(":").at(-1);
    const parts = dish.slots ? total(dish.slots) : prepped.get(input) ?? hunger(dish.input);
    if (dish.food[0] < parts) fail(`dishes.js: ${dish.id} feeds ${dish.food[0]}, less than its ingredients (${parts})`);
  }
}

// 1.1: every crafting and furnace recipe the generators wrote counts too, as a
// source (its result) and a use (its ingredients).
for (const file of readdirSync(join(root, "packs", "BP", "recipes"), { recursive: true }).filter((f) => String(f).endsWith(".json"))) {
  const data = JSON.parse(readFileSync(join(root, "packs", "BP", "recipes", String(file)), "utf8"));
  const recipe = Object.values(data).find((v) => v && typeof v === "object" && v.description);
  if (!recipe) continue;
  const ids = [
    ...Object.values(recipe.key ?? {}), ...(recipe.ingredients ?? []), recipe.input, recipe.output, recipe.result,
  ].map((entry) => (typeof entry === "string" ? entry : entry?.item));
  ids.forEach((id) => typeof id === "string" && id.startsWith("kaleidoscope_ranching:") && note(local(id)));
}

// Items whose source or use is a crafting recipe or an interaction that is not
// modelled as a table yet. Listed explicitly so a new orphan is still caught.
// M2 items are produced and used by M2's own generator and scripts.
// The two dairy drinks are made in the Tavern's shaker (api/tavern.js registers the recipes).
const CRAFTED_OR_INTERACTIVE = new Set(["cheese_slice", "cowbell", "nursing_bottle", "dried_yak_dung", "animal_crate", "cream_cocoa", "yogurt_berry_drink",
  // Milk wine ferments in the Tavern's barrel (api/tavern.js barrel recipes).
  "milk_wine", "yak_milk_wine"]);
for (const item of ITEMS) {
  if (item.owner === "m2") continue;
  if (!referenced.has(item.id) && !CRAFTED_OR_INTERACTIVE.has(item.id)) fail(`items.js: "${item.id}" is declared but no table produces or uses it`);
}

// --- 3. Resource pack wiring ---------------------------------------------

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const rp = join(root, "packs", "RP");
const bp = join(root, "packs", "BP");
const exists = (path) => {
  try {
    statSync(path);
    return true;
  } catch {
    return false;
  }
};

const geometries = new Set();
for (const path of walk(join(rp, "models")).filter((p) => p.endsWith(".json"))) {
  for (const geo of readJson(path)["minecraft:geometry"] ?? []) geometries.add(geo.description.identifier);
}
const animations = new Set();
for (const path of walk(join(rp, "animations")).filter((p) => p.endsWith(".json"))) {
  Object.keys(readJson(path).animations ?? {}).forEach((id) => animations.add(id));
}
// Animation controllers (tools/gen_actions.mjs): the ids, and the animation names each state plays.
const animationControllers = new Map();
for (const path of walk(join(rp, "animation_controllers")).filter((p) => p.endsWith(".json"))) {
  Object.entries(readJson(path).animation_controllers ?? {}).forEach(([id, controller]) => animationControllers.set(id, controller));
}
const renderControllers = new Map();
for (const path of walk(join(rp, "render_controllers")).filter((p) => p.endsWith(".json"))) {
  Object.entries(readJson(path).render_controllers ?? {}).forEach(([id, rc]) => renderControllers.set(id, rc));
}
const clientEntities = new Map();
for (const path of walk(join(rp, "entity")).filter((p) => p.endsWith(".json"))) {
  const description = readJson(path)["minecraft:client_entity"].description;
  clientEntities.set(description.identifier, { description, path });
}

// What the engine does with component groups and damage sensors (tools/entity_rules.mjs).
for (const path of [bp, join(root, "examples")].flatMap(walk).filter((p) => /[\\/]entities[\\/][^\\/]+\.json$/.test(p))) {
  const file = readJson(path);
  const entity = file["minecraft:entity"];
  for (const problem of [...groupProblems(entity), ...damageProblems(entity, file.format_version)]) fail(`${relative(root, path)}: ${problem}`);
}

for (const path of walk(join(bp, "entities")).filter((p) => p.endsWith(".json"))) {
  const id = readJson(path)["minecraft:entity"].description.identifier;
  const client = clientEntities.get(id);
  if (!client) {
    fail(`${id}: behaviour entity has no client entity`);
    continue;
  }
  const { description } = client;
  for (const geo of Object.values(description.geometry ?? {})) if (!geometries.has(geo)) fail(`${id}: unknown geometry ${geo}`);
  for (const [name, anim] of Object.entries(description.animations ?? {})) {
    if (anim.startsWith("controller.animation.")) {
      const controller = animationControllers.get(anim);
      if (!controller) fail(`${id}: unknown animation controller ${anim} (${name})`);
      for (const [stateName, state] of Object.entries(controller?.states ?? {})) {
        for (const entry of state.animations ?? []) {
          const key = typeof entry === "string" ? entry : Object.keys(entry)[0];
          if (!description.animations[key]) fail(`${id}: controller ${anim} state ${stateName} plays "${key}", which the entity does not define`);
        }
        for (const transition of state.transitions ?? []) {
          for (const target of Object.keys(transition)) if (!controller.states[target]) fail(`${id}: controller ${anim} state ${stateName} goes to missing state ${target}`);
        }
      }
      continue;
    }
    if (!anim.startsWith("animation.common.") && !animations.has(anim)) fail(`${id}: unknown animation ${anim} (${name})`);
  }
  for (const texture of Object.values(description.textures ?? {})) {
    if (!exists(join(rp, texture + ".png"))) fail(`${id}: missing texture ${texture}.png`);
  }
  for (const rcId of description.render_controllers ?? []) {
    const rc = renderControllers.get(typeof rcId === "string" ? rcId : Object.keys(rcId)[0]);
    if (!rc) {
      fail(`${id}: unknown render controller ${JSON.stringify(rcId)}`);
      continue;
    }
    for (const list of Object.values(rc.arrays?.textures ?? {})) {
      for (const ref of list) {
        if (!(ref.replace("Texture.", "") in (description.textures ?? {}))) fail(`${id}: render controller uses undefined ${ref}`);
      }
    }
  }
}

// --- 3a. Things worn: player wearables, animal gear, the drying rack -----------

// Every item worn in an armour slot shows on the player: an attachable with the item's id,
// whose geometry binds only to the player's own bones and whose texture exists.
const PLAYER_BONES = new Set(["root", "waist", "body", "head", "leftArm", "rightArm", "leftLeg", "rightLeg"]);
const sameJson = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const geometryById = new Map();
for (const path of walk(join(rp, "models")).filter((p) => p.endsWith(".json"))) {
  for (const geo of readJson(path)["minecraft:geometry"] ?? []) geometryById.set(geo.description.identifier, geo);
}
const attachables = new Map();
if (exists(join(rp, "attachables"))) {
  for (const path of walk(join(rp, "attachables")).filter((p) => p.endsWith(".json"))) {
    const description = readJson(path)["minecraft:attachable"].description;
    attachables.set(description.identifier, description);
  }
}
for (const path of walk(join(bp, "items")).filter((p) => p.endsWith(".json"))) {
  const item = readJson(path)["minecraft:item"];
  if (!item.components?.["minecraft:wearable"]?.slot?.startsWith("slot.armor.")) continue;
  const id = item.description.identifier;
  const attachable = attachables.get(id);
  if (!attachable) {
    fail(`${id}: worn in an armour slot but has no attachable (art_src/m4_scripts/wearables.py)`);
    continue;
  }
  const geo = geometryById.get(attachable.geometry?.default);
  if (!geo) fail(`${id}: attachable geometry ${attachable.geometry?.default} does not exist`);
  else {
    if (!geo.bones.some((bone) => bone.cubes?.length)) fail(`${id}: attachable geometry has no cubes`);
    for (const bone of geo.bones) if (!PLAYER_BONES.has(bone.name)) fail(`${id}: attachable bone "${bone.name}" is not a player bone`);
  }
  for (const key of ["default", "held"]) {
    const texture = attachable.textures?.[key];
    if (!texture || !exists(join(rp, texture + ".png"))) fail(`${id}: attachable texture "${key}" (${texture}.png) is missing`);
  }
  // Worn: the clothes, whenever the item is not in a hand (the game's name for the chest slot
  // is not 'chest': gated on it, the scarf and apron never showed). In a hand: the item's icon
  // as a flat sprite on the hand bone, with the icon as its texture. The held geometry is bound
  // even while worn, and q.item_slot_to_bone_name of an armor slot names a bone a persona skin
  // does not have ("returned a bone name that doesn't exist"), so it binds to the hand bones.
  const IN_HAND = "c.item_slot=='main_hand'||c.item_slot=='off_hand'";
  const entries = (attachable.render_controllers ?? []).map((entry) => (typeof entry === "string" ? [entry, null] : Object.entries(entry)[0]));
  for (const [rcId] of entries) if (!renderControllers.has(rcId)) fail(`${id}: attachable uses unknown render controller ${rcId}`);
  const worn = entries.find(([rcId]) => renderControllers.get(rcId)?.geometry === "Geometry.default");
  const held = entries.find(([rcId]) => renderControllers.get(rcId)?.geometry === "Geometry.held");
  const squash = (text) => String(text ?? "").replace(/\s+/g, "").replace(/\bcontext\./g, "c.");
  if (!worn || squash(worn[1]) !== `!(${IN_HAND})`) fail(`${id}: the worn render controller must be gated on not being in a hand`);
  if (!held || squash(held[1]) !== IN_HAND) fail(`${id}: no render controller draws the held icon in a hand`);
  else if (!JSON.stringify(renderControllers.get(held[0]).textures ?? []).includes("Texture.held")) fail(`${id}: the held render controller does not use Texture.held`);
  const heldGeo = geometryById.get(attachable.geometry?.held);
  if (!heldGeo) fail(`${id}: attachable geometry "held" ${attachable.geometry?.held} does not exist`);
  else if (!heldGeo.bones.some((bone) => bone.cubes?.length && squash(bone.binding) === "c.item_slot=='off_hand'?'leftitem':'rightitem'")) {
    fail(`${id}: the held geometry must be bound with c.item_slot == 'off_hand' ? 'leftitem' : 'rightitem'`);
  }
  const icon = item.components["minecraft:icon"];
  const iconAtlas = exists(join(rp, "textures/item_texture.json")) ? readJson(join(rp, "textures/item_texture.json")).texture_data : {};
  const iconFile = iconAtlas[typeof icon === "string" ? icon : icon?.textures?.default]?.textures;
  if (iconFile && attachable.textures?.held !== iconFile) fail(`${id}: the held texture should be the item's icon ${iconFile}`);
}

// Every gear kind shows on every animal that can wear it: a synced property on the entity, and
// on the client a gear geometry layered over the animal by its own render controller. The gear
// geometry repeats the animal's skeleton (same names, parents and pivots, no cubes) so the
// walk and sleep animations carry the gear along.
{
  const { GEAR, gearProperty } = await load("gear.js");
  for (const gear of GEAR) {
    if (!itemIds.has(gear.item)) fail(`gear.js ${gear.id}: item "${gear.item}" is not declared in items.js`);
    for (const animalId of gear.animals) {
      const where = `gear ${gear.id} on ${animalId}`;
      const property = gearProperty(gear.id);
      if (!ANIMALS.some((animal) => animal.id === animalId)) {
        fail(`${where}: not in animals.js`);
        continue;
      }
      const declared = readJson(join(bp, "entities", `${animalId}.json`))["minecraft:entity"].description.properties?.[property];
      if (declared?.type !== "bool" || declared.client_sync !== true) fail(`${where}: the entity has no synced bool property ${property}`);
      const description = clientEntities.get(`kaleidoscope_ranching:${animalId}`)?.description;
      const geo = geometryById.get(description?.geometry?.gear);
      const base = geometryById.get(description?.geometry?.default);
      if (!geo || !base) {
        fail(`${where}: the client entity has no gear geometry`);
        continue;
      }
      if (!description.textures?.gear) fail(`${where}: the client entity has no gear texture`);
      const controller = (description.render_controllers ?? [])
        .map((rcId) => renderControllers.get(typeof rcId === "string" ? rcId : Object.keys(rcId)[0]))
        .find((rc) => rc?.geometry === "Geometry.gear");
      if (!controller) fail(`${where}: no render controller draws Geometry.gear`);
      else if (!JSON.stringify(controller.textures ?? []).includes("Texture.gear")) fail(`${where}: the gear render controller does not use Texture.gear`);
      const baseBones = new Map(base.bones.map((bone) => [bone.name, bone]));
      const gearBones = new Map(geo.bones.map((bone) => [bone.name, bone]));
      for (const bone of geo.bones) {
        if (bone.name.startsWith("gear_")) {
          // A gear bone with no parent stands on the ground by itself (the plough).
          if (bone.parent && !gearBones.has(bone.parent)) fail(`${where}: bone ${bone.name} hangs on missing bone "${bone.parent}"`);
          continue;
        }
        const own = baseBones.get(bone.name);
        if (!own) fail(`${where}: skeleton bone "${bone.name}" is not in the animal's model`);
        else if (!sameJson(own.parent, bone.parent) || !sameJson(own.pivot, bone.pivot) || !sameJson(own.rotation, bone.rotation)) fail(`${where}: skeleton bone "${bone.name}" differs from the animal's model (run npm run generate)`);
        if (bone.cubes?.length) fail(`${where}: skeleton bone "${bone.name}" must not carry cubes`);
      }
      for (const name of [`gear_${gear.id}`, ...(gear.babies ? [`gear_${gear.id}_baby`] : [])]) {
        if (!gearBones.get(name)?.cubes?.length) fail(`${where}: the gear geometry has no bone ${name} with cubes`);
        const rule = (controller?.part_visibility ?? []).find((entry) => name in entry)?.[name];
        if (typeof rule !== "string" || !rule.includes(`'${property}'`)) fail(`${where}: bone ${name} is not shown by ${property}`);
      }
    }
  }
}

// The butcher rack shows what is air-drying on it, each strip in the colour of its stage:
// `drying` and `drying_mix` pick a look of data/processing.js DRYING_LOOKS, and per slot the
// bones dry_<n> (twine) and dry_<n>_<stage> (the strip) show it. Every look must be there once,
// every such bone must be drawn by the model and switched by those states, and no drying bone of
// the model may be left without a rule (it would always show).
{
  const { DRYING_LOOKS, DRYING_SLOTS, DRYING_STAGES } = await load("processing.js");
  const rack = readJson(join(bp, "blocks", "r_butcher_rack.json"))["minecraft:block"];
  const states = rack.description.states ?? {};
  if (!sameJson(states["kaleidoscope_ranching:drying"], DRYING_LOOKS.map((_, n) => n))) fail("butcher rack: state kaleidoscope_ranching:drying must number the rows of DRYING_LOOKS");
  if (!sameJson(states["kaleidoscope_ranching:drying_mix"], DRYING_LOOKS[0].map((_, n) => n))) fail("butcher rack: state kaleidoscope_ranching:drying_mix must number the columns of DRYING_LOOKS");
  for (const [name, values] of Object.entries(states)) if (values.length > 16) fail(`butcher rack: state ${name} has more than 16 values`);
  const permutations = Object.values(states).reduce((n, values) => n * values.length, 4);
  if (permutations > 8192) fail(`butcher rack: ${permutations} permutations (keep it to a few thousand)`);
  const looks = DRYING_LOOKS.flat().map((look) => look.join());
  const wanted = [];
  for (let count = 0; count <= DRYING_SLOTS; count++) {
    for (let dried = 0; dried <= count; dried++) for (let half = 0; dried + half <= count; half++) wanted.push([dried, half, count - dried - half].join());
  }
  if (DRYING_LOOKS.some((row) => row.length !== DRYING_LOOKS[0].length) || !sameJson([...looks].sort(), wanted.sort())) {
    fail("butcher rack: DRYING_LOOKS must hold every mix of strip stages exactly once");
  }
  const shown = rack.components["minecraft:geometry"].bone_visibility ?? {};
  const modelBones = readJson(join(rp, "models", "blocks", "kaleidoscope_ranching.butcher_rack.geo.json"))["minecraft:geometry"][0].bones;
  const drawn = new Map(modelBones.map((bone) => [bone.name, bone]));
  for (let n = 1; n <= DRYING_SLOTS; n++) {
    for (const name of [`dry_${n}`, ...DRYING_STAGES.map((stage) => `dry_${n}_${stage}`)]) {
      if (!drawn.get(name)?.cubes?.length) fail(`butcher rack: the model has no bone ${name} with cubes`);
      const rule = String(shown[name] ?? "");
      if (!rule.includes("kaleidoscope_ranching:drying'") || !(rule.includes("kaleidoscope_ranching:drying_mix'") || name === `dry_${n}`)) {
        fail(`butcher rack: bone ${name} is not switched by the drying states`);
      }
    }
  }
  for (const name of drawn.keys()) if (name.startsWith("dry_") && !(name in shown)) fail(`butcher rack: model bone ${name} has no bone_visibility rule`);
}

// 1.1 蛋的進度: the nest box and incubator show each egg's stage and the candler's glow
// (systems/nest.js "How the eggs look"): eggs/cracks/ready count 0..4, `candled` is 0..4 in the
// nest box and a bool in the incubator, and every egg slot has a bone for each look, shown by the
// states it depends on. The candled shells (one per stage) are drawn from their own texture.
{
  const SLOTS = 4;
  const counts = Array.from({ length: SLOTS + 1 }, (_, n) => n);
  const st = (name) => `kaleidoscope_ranching:${name}`;
  for (const [id, candled] of [["nest_box", counts], ["incubator", [false, true]]]) {
    const block = readJson(join(bp, "blocks", `r_${id}.json`))["minecraft:block"];
    const states = block.description.states ?? {};
    for (const name of ["eggs", "cracks", "ready"]) {
      if (!sameJson(states[st(name)], counts)) fail(`${id}: state ${st(name)} must count 0..${SLOTS}`);
    }
    if (!sameJson(states[st("candled")], candled)) fail(`${id}: state ${st("candled")} must be ${JSON.stringify(candled)}`);
    const shown = block.components["minecraft:geometry"].bone_visibility ?? {};
    const needs = { "": ["eggs", "cracks", "candled"], _crack: ["cracks", "ready", "candled"], _hatch: ["ready", "candled"] };
    for (let s = 0; s < 3; s++) needs[`_lit_${s}`] = ["candled", s === 2 ? "ready" : "cracks"];
    for (let n = 1; n <= SLOTS; n++) {
      for (const [suffix, used] of Object.entries(needs)) {
        const rule = shown[`egg_${n}${suffix}`];
        if (typeof rule !== "string") fail(`${id}: no bone egg_${n}${suffix} in bone_visibility`);
        else for (const name of used) if (!rule.includes(`'${st(name)}'`)) fail(`${id}: bone egg_${n}${suffix} is not shown by ${st(name)}`);
      }
    }
    if (!block.components["minecraft:material_instances"]?.candled) fail(`${id}: no material instance "candled"`);
    const geo = readJson(join(rp, "models", "blocks", `kaleidoscope_ranching.${id}.geo.json`))["minecraft:geometry"][0];
    for (let n = 1; n <= SLOTS; n++) {
      for (let s = 0; s < 3; s++) {
        const cubes = geo.bones.find((bone) => bone.name === `egg_${n}_lit_${s}`)?.cubes ?? [];
        const tagged = cubes.length > 0 && cubes.every((cube) => typeof cube.uv === "object" && !Array.isArray(cube.uv)
          && Object.values(cube.uv).every((face) => face.material_instance === "candled"));
        if (!tagged) fail(`${id}: bone egg_${n}_lit_${s} must be drawn with the "candled" material on every face`);
      }
    }
  }
}

// Every material instance of a block, its permutations' included, uses one render method: Bedrock
// warns "All MaterialInstances must use the same render_method for a given block" otherwise.
for (const path of walk(join(bp, "blocks")).filter((p) => p.endsWith(".json"))) {
  const block = readJson(path)["minecraft:block"];
  const methods = new Set();
  for (const components of [block.components, ...(block.permutations ?? []).map((p) => p.components)]) {
    for (const material of Object.values(components?.["minecraft:material_instances"] ?? {})) {
      if (typeof material === "object" && material) methods.add(material.render_method ?? "opaque");
    }
  }
  if (methods.size > 1) fail(`${relative(root, path)}: material instances mix render methods (${[...methods].join(", ")}); use one per block`);
}

// A block may have at most 65536 permutations (its states times its facings).
for (const path of walk(join(bp, "blocks")).filter((p) => p.endsWith(".json"))) {
  const block = readJson(path)["minecraft:block"];
  const facings = block.description.traits?.["minecraft:placement_direction"]?.enabled_states?.includes("minecraft:cardinal_direction") ? 4 : 1;
  const count = Object.values(block.description.states ?? {}).reduce(
    (product, values) => product * (Array.isArray(values) ? values.length : (values.values?.max ?? values.max) - (values.values?.min ?? values.min) + 1),
    facings
  );
  if (count > 65536) fail(`${relative(root, path)}: ${count} permutations, more than a block may have (65536)`);
}

// --- 3c. Animal rigs: the bones everything else is written against ---------------
// The walk animation (tools/gen_art.py drops a bone it cannot find without a word), the sleep
// poses and eyelids (tools/gen_sleep.mjs), the render controllers and the butcher rack all go by
// bone name. A reshaped model has to keep them.
{
  const QUAD = ["leg_fl", "leg_fr", "leg_bl", "leg_br"];
  const BIRD = ["leg_left", "leg_right", "wing_left", "wing_right"];
  const LIMBS = { cow: QUAD, buffalo: QUAD, yak: QUAD, sheep: QUAD, goat: QUAD, pig: QUAD, rabbit: QUAD, chicken: BIRD, duck: BIRD, goose: BIRD, quail: BIRD, turkey: BIRD, alpaca: QUAD };
  // Every look a render controller can tell apart: young, sex, sheared, saddled, asleep.
  const LOOKS = Array.from({ length: 32 }, (_, n) => ({ is_baby: n & 1, male: n & 2, is_sheared: n & 4, is_saddled: n & 8, asleep: n & 16 }));
  /** Whether a bone's own rules (the last one that names it) show it in one look; the parent is not asked. */
  const shownIn = (rules, name, look) => {
    let shown = true;
    for (const [key, rule] of (rules ?? []).flatMap((entry) => Object.entries(entry))) {
      if (key !== "*" && key !== name) continue;
      const js = String(rule)
        .replace(/q\.property\('kaleidoscope_ranching:sex'\) == 'male'/g, look.male ? "true" : "false")
        .replace(/q\.property\('kaleidoscope_ranching:sleeping'\)/g, look.asleep ? "true" : "false")
        .replace(/q\.(is_baby|is_sheared|is_saddled)/g, (_, flag) => (look[flag] ? "true" : "false"));
      if (!/^(?:true|false|[\s!&|()])+$/.test(js)) {
        fail(`part_visibility of "${name}" not understood: ${rule}`);
        return false;
      }
      shown = Function(`return (${js});`)();
    }
    return shown;
  };
  const geoBones = new Map();
  for (const path of walk(join(rp, "models", "entity")).filter((p) => p.endsWith(".json"))) {
    for (const geo of readJson(path)["minecraft:geometry"] ?? []) geoBones.set(geo.description.identifier, geo.bones ?? []);
  }
  for (const animal of ANIMALS) {
    const client = clientEntities.get(`kaleidoscope_ranching:${animal.id}`);
    if (!client) continue; // reported above
    const { description } = client;
    const bones = geoBones.get(description.geometry?.default) ?? [];
    const names = new Set(bones.map((bone) => bone.name));
    const where = `${animal.id} model`;
    const need = (bone, why) => names.has(bone) || fail(`${where}: missing bone "${bone}" (${why})`);

    for (const bone of ["body", "head", "a_head", "b_head", "a_torso", "b_torso"]) need(bone, "rig");
    for (const limb of LIMBS[animal.id] ?? []) for (const age of ["a", "b"]) need(`${age}_${limb}`, "walk animation and sleep pose");
    for (const bone of ["lids_a", "lids_b"]) need(bone, "closed eyes while asleep: tools/gen_sleep.mjs found no eye on the head's front face");
    // A pair of eyes: one row of lids, mirrored left and right (one pixel per eye, or a pupil
    // and its white). More means some other dark pixel on the head's front was taken for a pupil.
    for (const lids of bones.filter((bone) => bone.name.startsWith("lids_"))) {
      const cubes = lids.cubes ?? [];
      const rows = new Set(cubes.map((c) => c.origin[1]));
      const xs = cubes.map((c) => c.origin[0] + c.size[0] / 2);
      // fix_zfight.py may nudge a lid by a few hundredths of a pixel, so allow 0.1.
      const mirrored = xs.every((x) => xs.some((o) => Math.abs(o + x - 2 * (lids.pivot?.[0] ?? 0)) < 0.1));
      if (cubes.length > 4 || cubes.length % 2 || rows.size > 1 || !mirrored) {
        fail(`${where}: ${lids.name} has ${cubes.length} eyelid(s) on ${rows.size} row(s); only the eyes may use the pupil colour (26, 22, 26) on the head's front faces`);
      }
    }
    for (const bone of bones) {
      if (bone.parent && !names.has(bone.parent)) fail(`${where}: bone "${bone.name}" hangs from missing bone "${bone.parent}"`);
    }

    // Every bone an animation moves or a render controller shows and hides must exist.
    const animationFiles = walk(join(rp, "animations")).filter((p) => p.endsWith(".json")).map(readJson);
    for (const [key, animId] of Object.entries(description.animations ?? {})) {
      if (animId.startsWith("animation.common.")) continue;
      const anim = animationFiles.map((file) => file.animations?.[animId]).find(Boolean);
      for (const bone of Object.keys(anim?.bones ?? {})) need(bone, `animation "${key}"`);
      if (key === "walk") {
        for (const limb of LIMBS[animal.id] ?? []) {
          for (const age of ["a", "b"]) if (!anim?.bones?.[`${age}_${limb}`]) fail(`${where}: walk animation does not move "${age}_${limb}"`);
        }
        // A swing that follows the distance walked keeps the last angle when the animal stops,
        // so it has to fade with the speed: otherwise a standing animal stands with its legs
        // spread, and asleep the swing adds to the folded legs and pushes them through the back.
        for (const [bone, channels] of Object.entries(anim?.bones ?? {})) {
          for (const molang of channels.rotation ?? []) {
            if (typeof molang === "string" && molang.includes("modified_distance_moved") && !molang.includes("modified_move_speed")) {
              fail(`${where}: walk swing on "${bone}" does not scale with q.modified_move_speed`);
            }
          }
        }
      }
    }
    // The sleep pose stays off the ground plane: a face lying in y = 0 flickers against the
    // block below (seen in game with the folded legs). tools/gen_sleep.mjs lifts it 0.15 px.
    const sleepAnim = animationFiles.map((file) => file.animations?.[description.animations?.sleep]).find(Boolean);
    if (sleepAnim) {
      for (const baby of [false, true]) {
        const low = lowestPoint(bones, sleepAnim.bones ?? {}, { baby, visible: drawnFor(bones, baby) });
        if (low.y < 0.1) fail(`${where}: asleep${baby ? " (young)" : ""}, "${low.bone}" reaches y ${low.y.toFixed(2)}: it sinks into or lies on the ground and flickers`);
      }
    }
    // The walk animation must not play under the sleep pose (tools/gen_sleep.mjs).
    const walkEntry = (description.scripts?.animate ?? []).find((entry) => (typeof entry === "string" ? entry : Object.keys(entry)[0]) === "walk");
    if (description.animations?.sleep && (typeof walkEntry === "string" || !String(Object.values(walkEntry ?? {})[0] ?? "").includes("sleeping"))) {
      fail(`${where}: walk animation still plays while asleep`);
    }
    for (const rcId of description.render_controllers ?? []) {
      const rc = renderControllers.get(typeof rcId === "string" ? rcId : Object.keys(rcId)[0]);
      if (rc?.geometry === "Geometry.gear") continue; // the gear layer: its bones are in its own geometry, checked with the gear
      for (const entry of rc?.part_visibility ?? []) {
        const bone = Object.keys(entry)[0];
        if (bone !== "*") need(bone, "render controller part_visibility");
      }
      // Hiding a bone does not hide the bones under it, so each needs its whole condition: with
      // only "!q.is_sheared" the lambs were drawn inside the grown sheep's fleece.
      const looks = LOOKS.map((look) => new Set(bones.filter((bone) => shownIn(rc?.part_visibility, bone.name, look)).map((bone) => bone.name)));
      const byName = new Map(bones.map((bone) => [bone.name, bone]));
      for (const bone of bones.filter((b) => b.cubes?.length)) {
        for (let up = byName.get(bone.parent); up; up = byName.get(up.parent)) {
          if (up.cubes?.length && looks.some((shown) => shown.has(bone.name) && !shown.has(up.name))) fail(`${where}: "${bone.name}" is still drawn when "${up.name}", which it hangs from, is hidden; give it the whole condition`);
        }
      }
    }
    // Sexed, aged and shearable parts are switched by bone-name prefix (tools/art/animals.py).
    if (animal.id === "sheep" && !bones.some((bone) => bone.name.startsWith("wool_"))) fail(`${where}: no wool_ bone to hide when sheared`);
    if (animal.id === "pig") need("saddle", "shown when saddled");
  }
}

// --- 4. Registries against generated item and block files ----------------

const fileIds = (dir, key) =>
  exists(dir)
    ? walk(dir).filter((p) => p.endsWith(".json")).map((p) => ({ path: p, data: readJson(p)[key] }))
    : [];
const itemFiles = fileIds(join(bp, "items"), "minecraft:item");
const blockFiles = fileIds(join(bp, "blocks"), "minecraft:block");
const itemAtlas = exists(join(rp, "textures/item_texture.json")) ? readJson(join(rp, "textures/item_texture.json")).texture_data : {};
const terrainAtlas = exists(join(rp, "textures/terrain_texture.json")) ? readJson(join(rp, "textures/terrain_texture.json")).texture_data : {};

// Every Ranching food can be eaten with a full hunger bar (the player's choice).
for (const { path, data } of itemFiles) {
  const food = data.components?.["minecraft:food"];
  if (food && food.can_always_eat !== true) fail(`${relative(root, path)}: food must have can_always_eat: true`);
}

const fileItemIds = new Set();
for (const { path, data } of itemFiles) {
  const id = local(data.description.identifier);
  fileItemIds.add(id);
  if (!itemIds.has(id)) fail(`${relative(root, path)}: item "${id}" is not in items.js`);
  const icon = data.components?.["minecraft:icon"];
  const iconName = typeof icon === "string" ? icon : icon?.textures?.default ?? icon?.texture;
  if (!itemAtlas[iconName]) fail(`${relative(root, path)}: icon "${iconName}" missing from item_texture.json`);
}
for (const item of ITEMS) {
  if (item.owner === "m2" && !fileItemIds.has(item.id)) fail(`items.js: M2 item "${item.id}" has no file in packs/BP/items`);
}
for (const { path, data } of blockFiles) {
  const id = local(data.description.identifier);
  if (!blockIds.has(id)) fail(`${relative(root, path)}: block "${id}" is not in blocks.js`);
  const instances = [data.components?.["minecraft:material_instances"], ...(data.permutations ?? []).map((p) => p.components?.["minecraft:material_instances"])];
  for (const set of instances.filter(Boolean)) {
    for (const instance of Object.values(set)) {
      if (typeof instance === "object" && instance.texture && !terrainAtlas[instance.texture]) {
        fail(`${relative(root, path)}: texture "${instance.texture}" missing from terrain_texture.json`);
      }
    }
  }
}
const blockBones = new Map();
for (const path of walk(join(rp, "models")).filter((p) => p.endsWith(".json"))) {
  for (const geo of readJson(path)["minecraft:geometry"] ?? []) {
    blockBones.set(geo.description.identifier, new Set((geo.bones ?? []).map((bone) => bone.name)));
  }
}
for (const { path, data } of blockFiles) {
  const geometry = data.components?.["minecraft:geometry"];
  const id = typeof geometry === "string" ? geometry : geometry?.identifier;
  if (!id || id.startsWith("minecraft:")) continue;
  const bones = blockBones.get(id);
  if (!bones) {
    fail(`${relative(root, path)}: unknown geometry ${id}`);
    continue;
  }
  for (const bone of Object.keys(geometry?.bone_visibility ?? {})) {
    if (!bones.has(bone)) fail(`${relative(root, path)}: bone_visibility names missing bone "${bone}"`);
  }
}

// Station stages (systems/stations.js): every station shows its contents in three colours, one
// bone per stage with the same cubes, shown by the `stage` state.
{
  const { STATIONS, AUTO_STATIONS } = await load("processing.js");
  const cubesOf = new Map();
  for (const path of walk(join(rp, "models")).filter((p) => p.endsWith(".json"))) {
    for (const geo of readJson(path)["minecraft:geometry"] ?? []) cubesOf.set(geo.description.identifier, geo.bones ?? []);
  }
  for (const id of [...STATIONS, ...AUTO_STATIONS]) {
    const block = blockFiles.find(({ data }) => local(data.description.identifier) === id);
    if (!block) {
      fail(`station ${id}: no block file`);
      continue;
    }
    const where = relative(root, block.path);
    const stage = block.data.description.states?.["kaleidoscope_ranching:stage"];
    if (JSON.stringify(stage) !== "[1,2,3]") fail(`${where}: state kaleidoscope_ranching:stage must be [1, 2, 3]`);
    const geometry = block.data.components["minecraft:geometry"];
    const bones = cubesOf.get(geometry.identifier) ?? [];
    const shape = (bone) => JSON.stringify((bone?.cubes ?? []).map((c) => [c.origin.map((v) => Math.round(v)), c.size.map((v) => Math.round(v))]));
    const stages = [1, 2, 3].map((n) => bones.find((bone) => bone.name === `busy_${n}`));
    for (const [n, bone] of stages.entries()) {
      if (!bone?.cubes?.length) fail(`${where}: geometry has no cubes in bone busy_${n + 1}`);
      const shown = geometry.bone_visibility?.[`busy_${n + 1}`];
      if (typeof shown !== "string" || !shown.includes(`q.block_state('kaleidoscope_ranching:stage') == ${n + 1}`)) {
        fail(`${where}: bone_visibility must show busy_${n + 1} at stage ${n + 1}`);
      }
    }
    if (stages.every(Boolean) && new Set(stages.map(shape)).size !== 1) fail(`${where}: busy_1..busy_3 must hold the same cubes`);
  }
}

for (const [name, entry] of [...Object.entries(itemAtlas), ...Object.entries(terrainAtlas)]) {
  const file = typeof entry.textures === "string" ? entry.textures : entry.textures?.[0];
  if (file && !exists(join(rp, file + ".png"))) fail(`atlas entry "${name}": missing ${file}.png`);
}

// --- 4a. Things the game rejects at load time ---------------------------------

// ## Content-log errors seen in game: 1.20+ crafting recipes without unlock data,
// ## and render controllers using query.color, which they cannot resolve.
for (const path of walk(join(bp, "recipes")).filter((p) => p.endsWith(".json"))) {
  const data = readJson(path);
  for (const type of ["minecraft:recipe_shaped", "minecraft:recipe_shapeless"]) {
    if (data[type] && !(Array.isArray(data[type].unlock) && data[type].unlock.length)) {
      fail(`${relative(root, path)}: crafting recipe needs "unlock" (1.20+ recipes require unlock data)`);
    }
    // Game 1.26 rejects { "context": "AlwaysUnlocked" } as an invalid unlock ingredient and drops
    // the whole recipe; unlock by an item instead.
    for (const entry of data[type]?.unlock ?? []) {
      if (!entry.item) fail(`${relative(root, path)}: unlock entry ${JSON.stringify(entry)} is not an item; the game drops the recipe`);
    }
    // Unlocked by its own result alone, a recipe stays out of the recipe book until it is no longer needed.
    if (data[type]?.unlock?.length && data[type].unlock.every((entry) => entry.item === data[type].result.item)) {
      fail(`${relative(root, path)}: unlocked only by its own result; unlock it by an ingredient`);
    }
  }
}
// ## Vanilla items in recipes exist (tools/vanilla_items.json, from @minecraft/vanilla-data). A wrong id
// ## makes the whole recipe uncraftable: 1.2.0 asked for "minecraft:bricks", which is Java's name.
{
  const vanilla = new Set(JSON.parse(readFileSync(join(root, "tools", "vanilla_items.json"), "utf8")));
  for (const path of walk(join(bp, "recipes")).filter((p) => p.endsWith(".json"))) {
    for (const [, id] of readFileSync(path, "utf8").matchAll(/"(?:item|input|output|reagent)":\s*"minecraft:([a-z0-9_.]+)/g)) {
      if (!vanilla.has(id)) fail(`${relative(root, path)}: minecraft:${id} is not a vanilla item`);
    }
  }
}

// Two shapeless crafting-table recipes with the same ingredients clash: the game logs "has the same
// ingredients as … Adding duplicate crafting_table recipe" (seen with the horn cup and horn bone meal).
{
  const shapelessBy = new Map();
  for (const path of walk(join(bp, "recipes")).filter((p) => p.endsWith(".json"))) {
    const recipe = readJson(path)["minecraft:recipe_shapeless"];
    if (!recipe || !(recipe.tags ?? []).includes("crafting_table")) continue;
    const key = recipe.ingredients.flatMap((i) => Array(i.count ?? 1).fill(i.item ?? `tag:${i.tag}`)).sort().join("+");
    const other = shapelessBy.get(key);
    if (other) fail(`${relative(root, path)}: same ingredients (${key}) as ${other}; the game keeps a duplicate recipe`);
    else shapelessBy.set(key, relative(root, path));
  }
  // Ranching's own items standing in for vanilla ingredients would clash the same way with
  // vanilla recipes; the vanilla recipes of one kind of ingredient that matter here (bone meal, bread):
  const VANILLA = new Set(["minecraft:bone", "minecraft:wheat+minecraft:wheat+minecraft:wheat"]);
  for (const key of shapelessBy.keys()) if (VANILLA.has(key)) fail(`${shapelessBy.get(key)}: same ingredients as a vanilla recipe (${key})`);
  // Shaped: five planks in a U are every vanilla boat and raft.
  for (const path of walk(join(bp, "recipes")).filter((p) => p.endsWith(".json"))) {
    const recipe = readJson(path)["minecraft:recipe_shaped"];
    if (recipe?.pattern.join("/").replace(/[^ /]/g, "#") !== "# #/###") continue;
    const used = new Set([...recipe.pattern.join("")].filter((c) => c !== " ").map((c) => recipe.key[c]));
    if ([...used].every((entry) => entry.tag === "minecraft:planks" || entry.item?.endsWith("_planks"))) fail(`${relative(root, path)}: the same grid as a vanilla boat`);
  }
}
// ## A component name without a namespace is unknown to the game, which logs it on every load.
for (const path of walk(join(bp, "items")).filter((p) => p.endsWith(".json"))) {
  for (const key of Object.keys(readJson(path)["minecraft:item"].components ?? {})) if (!key.includes(":")) fail(`${relative(root, path)}: "${key}" is not a component (no namespace)`);
}
// ## Pistons must not carry a block away from its stored data: every block is immovable but the crop
// ## and the manure pile, which break as wheat does. Below block format 1.21.100 that component is still an experiment.
{
  const before = (version, wanted) => {
    const [a, b] = [version, wanted].map((v) => v.split(".").map(Number));
    const n = b.findIndex((part, i) => (a[i] ?? 0) !== part);
    return n >= 0 && (a[n] ?? 0) < b[n];
  };
  for (const path of walk(join(bp, "blocks")).filter((p) => p.endsWith(".json"))) {
    const data = readJson(path);
    const { description, components } = data["minecraft:block"];
    const movable = components["minecraft:movable"];
    if (movable && before(data.format_version, "1.21.100")) fail(`${relative(root, path)}: minecraft:movable needs format_version 1.21.100, not ${data.format_version}`);
    const wanted = ["alfalfa_crop", "manure"].includes(local(description.identifier)) ? "popped" : "immovable";
    if (movable?.movement_type !== wanted) fail(`${relative(root, path)}: pistons can move it (minecraft:movable ${wanted} is missing)`);
    // ## Below block format 1.26.0 a redstone consumer is still an experiment, and the block reads nothing through it.
    if (components["minecraft:redstone_consumer"] && before(data.format_version, "1.26.0")) fail(`${relative(root, path)}: minecraft:redstone_consumer needs format_version 1.26.0, not ${data.format_version}`);
  }
}
for (const path of walk(join(rp, "render_controllers")).filter((p) => p.endsWith(".json"))) {
  if (/\bq(uery)?\.color\b/.test(readFileSync(path, "utf8"))) {
    fail(`${relative(root, path)}: render controllers cannot use query.color; mirror it into an entity property`);
  }
}

// ## The feed pipe's arms point the way their states say. In a model file +x is west and +z south;
// ## the pipe is never turned, so arm_e must lie at -x (systems/feedPipe.js PIPE_FACES).
{
  const bones = readJson(join(rp, "models", "blocks", "kaleidoscope_ranching.feed_pipe.geo.json"))["minecraft:geometry"][0].bones;
  const middle = { x: 0, y: 8, z: 0 };
  for (const [arm, axis, sign] of [["n", "z", -1], ["s", "z", 1], ["e", "x", -1], ["w", "x", 1], ["u", "y", 1], ["d", "y", -1]]) {
    const cube = bones.find((b) => b.name === `arm_${arm}`)?.cubes?.[0];
    const i = "xyz".indexOf(axis);
    if (!cube || (cube.origin[i] + cube.size[i] / 2 - middle[axis]) * sign <= 0) fail(`feed pipe: arm_${arm} does not reach toward its own side`);
  }
}

// ## Every block has its sounds: one missing here is placed, walked on and broken with the game's fallback.
{
  const sounds = readJson(join(rp, "blocks.json"));
  for (const { path, data } of blockFiles) {
    if (!sounds[data.description.identifier]?.sound) fail(`${relative(root, path)}: no sound in blocks.json (SOUNDS in tools/gen_m3_art.py)`);
  }
}

// ## Rugs are wool in every colour: no metal in their materials (tools/gen_pbr.py METAL_ACCENTS).
{
  const dir = join(rp, "textures", "blocks", "ranching");
  for (const name of readdirSync(dir).filter((f) => /^rug(_\w+)?_mers\.png$/.test(f))) {
    const { rgba } = PNG.read(join(dir, name));
    if (rgba.some((v, i) => i % 4 === 0 && v > 0)) fail(`${name}: a rug must not be metal`);
  }
}

// ## Box UV only on cubes with whole sides: the game rounds a side down before it finds the faces, so
// ## a thin plate is drawn a pixel off (tools/fix_zfight.py writes per-face UVs for the others).
for (const path of walk(join(rp, "models")).filter((p) => p.endsWith(".geo.json"))) {
  for (const { name, cubes = [] } of readJson(path)["minecraft:geometry"][0].bones) {
    if (cubes.some((c) => Array.isArray(c.uv) && c.size.some((v) => Math.abs(v - Math.round(v)) > 1e-4))) {
      fail(`${relative(root, path)}: ${name} has a box-UV cube with an uneven side (run tools/fix_zfight.py)`);
    }
  }
}

// ## Block models: a square texture whose size matches the model (non-square ones drew
// ## parts in the wrong colours or not at all), and single-sided rendering (plain
// ## alpha_test also draws back faces, which flickered). Crossed-plane plants may use alpha_test.
{
  const pngSize = (path) => {
    const b = readFileSync(path);
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  };
  for (const path of walk(join(rp, "models", "blocks")).filter((p) => p.endsWith(".geo.json"))) {
    const geo = readJson(path)["minecraft:geometry"][0];
    const { texture_width: w, texture_height: h } = geo.description;
    if (w !== h) fail(`${relative(root, path)}: texture ${w}x${h} is not square (run tools/square_block_textures.py)`);
    const id = geo.description.identifier.split(".").pop();
    const png = join(rp, "textures", "blocks", "ranching", `${id}.png`);
    if (existsSync(png)) {
      const [pw, ph] = pngSize(png);
      if (pw !== ph || pw % w) fail(`${relative(root, png)}: ${pw}x${ph} does not match its model's ${w}x${h}`);
    }
  }
  // Placed food (data/placedFoods.js): one bone per portion, inside the block's cell, and every
  // shared pot and baking dish is its own model, not one shape in another colour.
  {
    const { PLACED_FOODS } = await load("placedFoods.js");
    const shapes = new Map();
    for (const food of PLACED_FOODS) {
      const path = join(rp, "models", "blocks", `kaleidoscope_ranching.${food.block}.geo.json`);
      if (!existsSync(path)) { fail(`placed food ${food.block}: no model`); continue; }
      const bones = readJson(path)["minecraft:geometry"][0].bones;
      for (let n = 1; n <= food.portions; n++) {
        if (!bones.find((b) => b.name === `piece_${n}`)?.cubes?.length) fail(`placed food ${food.block}: bone piece_${n} is missing or empty`);
      }
      const cubes = bones.flatMap((b) => b.cubes ?? []);
      // The selection box is as tall as the model (tools/gen_blocks.mjs PLACED_SHAPES), half a pixel either way.
      const blockPath = join(bp, "blocks", `r_${food.block}.json`);
      if (!existsSync(blockPath)) fail(`placed food ${food.block}: no block file`);
      else {
        const selection = readJson(blockPath)["minecraft:block"].components["minecraft:selection_box"];
        const top = Math.max(...cubes.map((c) => c.origin[1] + c.size[1]));
        const boxTop = selection.origin[1] + selection.size[1];
        if (Math.abs(boxTop - top) > 0.5) fail(`placed food ${food.block}: selection box top ${boxTop}, model top ${top}`);
      }
      for (const { origin: [x, y, z], size: [w, h, d] } of cubes) {
        if (x < -8 || z < -8 || y < 0 || x + w > 8 || z + d > 8 || y + h > 16) fail(`placed food ${food.block}: cube at ${[x, y, z]} size ${[w, h, d]} leaves the block's cell`);
      }
      if (food.shape !== "wheel") {
        const key = JSON.stringify(cubes.map((c) => [c.origin, c.size]).sort());
        if (shapes.has(key)) fail(`placed food ${food.block}: same model as ${shapes.get(key)}; each dish needs its own`);
        else shapes.set(key, food.block);
      }
    }
  }
  for (const path of walk(join(bp, "blocks")).filter((p) => p.endsWith(".json"))) {
    const block = readJson(path)["minecraft:block"];
    const all = [block.components, ...(block.permutations ?? []).map((p) => p.components)];
    const geometry = block.components["minecraft:geometry"];
    const crossed = (typeof geometry === "string" ? geometry : geometry?.identifier ?? "").endsWith(".cross");
    for (const components of all) {
      for (const [name, material] of Object.entries(components["minecraft:material_instances"] ?? {})) {
        if (material.render_method === "alpha_test" && !crossed) {
          fail(`${relative(root, path)}: material "${name}" uses alpha_test; use alpha_test_single_sided`);
        }
      }
    }
  }
}

// ## No text on screen (series rule, immersion): no action bar, title, chat message or
// ## title/tellraw command. Outcomes are sounds, particles and models (core/feedback.js).
// ## Forms the player opens (ui/notebook.js, systems/packBag.js) and console.warn are fine.
{
  const ON_SCREEN = [
    /\.setActionBar\(/, /\.setTitle\(/, /\.updateSubtitle\(/, /\.sendMessage\(/,
    /runCommand(Async)?\(\s*[`"'](\/)?(title|titleraw|tellraw|say|me|msg|tell|w)\b/,
  ];
  for (const path of walk(join(bp, "scripts")).filter((p) => p.endsWith(".js"))) {
    const code = readFileSync(path, "utf8");
    for (const pattern of ON_SCREEN) {
      if (pattern.test(code)) fail(`${relative(root, path)}: puts text on screen (${pattern}); use a sound or particle (core/feedback.js)`);
    }
  }
}

// ## core/feedback.js's AMBIENT and VOICE tables match the animals' ambient sounds and pitches in packs/RP/sounds.json.
{
  const feedback = readFileSync(join(bp, "scripts", "core", "feedback.js"), "utf8");
  const entities = JSON.parse(readFileSync(join(rp, "sounds.json"), "utf8")).entity_sounds?.entities ?? {};
  const table = feedback.split("export const VOICE = {")[1]?.split("};")[0] ?? "";
  const voices = Object.fromEntries([...table.matchAll(/"([^"]+)": ([\d.]+)/g)].map(([, id, pitch]) => [id, Number(pitch)]));
  for (const [id, { events, pitch = 1 }] of Object.entries(entities)) {
    const [low, high = low] = [pitch].flat();
    const middle = Math.round((low + high) * 500) / 1000;
    if ((voices[id] ?? 1) !== middle) fail(`core/feedback.js VOICE: ${id} should be ${middle} (packs/RP/sounds.json)`);
    const sound = events?.ambient;
    if (sound && !feedback.includes(`"${id}": "${sound}"`)) fail(`core/feedback.js AMBIENT: ${id} should be "${sound}" (packs/RP/sounds.json)`);
  }
}

// ## Every item and block names its language key (minecraft:display_name), and the
// ## key exists in each language: without it, catalog-grouped items showed raw keys.
{
  const langs = Object.fromEntries(["en_US", "zh_TW", "zh_CN"].map((l) => [l, new Set(
    readFileSync(join(rp, "texts", `${l}.lang`), "utf8").split("\n").map((line) => line.split("=")[0])
  )]));
  for (const [folder, key] of [["items", "minecraft:item"], ["blocks", "minecraft:block"]]) {
    for (const path of walk(join(bp, folder)).filter((p) => p.endsWith(".json"))) {
      const data = readJson(path)[key];
      if (!data || data.description?.identifier?.split(":")[0] !== "kaleidoscope_ranching") continue;
      if (data.description.menu_category?.category === "none") continue;
      const name = data.components?.["minecraft:display_name"];
      const langKey = typeof name === "string" ? name : name?.value;
      if (!langKey) fail(`${relative(root, path)}: no minecraft:display_name`);
      else for (const [l, keys] of Object.entries(langs)) if (!keys.has(langKey)) fail(`${relative(root, path)}: "${langKey}" missing from ${l}.lang`);
    }
  }
}

// --- 4b. Every item has somewhere to go --------------------------------------

// ## A player who gets an item must be able to do something with it: eat or
// ## drink it, use it, place it, burn it, or put it into a crafting, furnace,
// ## processing, Cookery or feed recipe. Catches by-products that pile up with
// ## no use (企劃書: 產物都有去處).
{
  const { DISHES, DISH_PREPS } = await load("dishes.js");
  const consumed = new Set();
  const take = (id) => typeof id === "string" && consumed.add(local(id));
  for (const path of walk(join(bp, "recipes")).filter((p) => p.endsWith(".json"))) {
    const recipe = Object.values(readJson(path)).find((v) => v && typeof v === "object" && v.description);
    if (!recipe) continue;
    for (const entry of [...Object.values(recipe.key ?? {}), ...(recipe.ingredients ?? [])]) take(typeof entry === "string" ? entry : entry.item);
    if (recipe.input) take(typeof recipe.input === "string" ? recipe.input : recipe.input.item);
  }
  for (const recipe of PROCESSING_RECIPES) for (const input of recipe.inputs) inputIdsOf(input).forEach(take);
  for (const recipe of VANILLA_COOKING) take(recipe.input);
  // 1.1: air-dried on the butcher rack, washed at the water trough.
  {
    const { DRYING, WASHING } = await load("processing.js");
    Object.keys(DRYING ?? {}).forEach(take);
    Object.keys(WASHING ?? {}).forEach(take);
  }
  const walkSlots = (value) => {
    if (typeof value === "string") take(value);
    else if (Array.isArray(value)) value.forEach(walkSlots);
    else if (value && typeof value === "object" && !value.tag) Object.values(value).forEach(walkSlots);
  };
  for (const dish of [...DISHES, ...(DISH_PREPS ?? [])]) {
    walkSlots(dish.slots ?? []);
    if (dish.input) walkSlots(dish.input);
  }
  Object.keys(FEEDS).forEach(take);
  Object.values(SPECIES).forEach((row) => take(row.treat));
  for (const animal of ANIMALS) {
    [...(animal.breedItems ?? []), ...(animal.temptItems ?? [])].forEach(take);
    take(animal.fertilizedEgg); // nest box and incubator
    take(animal.carcass); // butcher rack
  }
  Object.keys(BUTCHER_TABLE).forEach(take);
  for (const { data } of itemFiles) {
    const c = data.components ?? {};
    const usable = c["minecraft:food"] || c["minecraft:block_placer"] || c["minecraft:fuel"] || c["minecraft:durability"] ||
      Object.keys(c).some((k) => k.startsWith("kaleidoscope_ranching:"));
    if (usable) take(data.description.identifier);
  }
  // Used by clicking an animal or a block (scripts), not by a recipe.
  const CLICKED = ["ranch_notebook", "ear_tag", "manure_item", "milking_pail", "nursing_bottle", "brush", "feed_bag",
    // 1.1 (systems/workAnimals.js): used on a buffalo or another animal.
    "harness", "plough", "animal_blanket",
    // 1.1 (systems/disease.js): used on a sick or dirty animal.
    "vet_medicine", "soap",
    // 1.1 (systems/packBag.js): put on a yak.
    "pack_bag",
    // 1.1 (api/tavern.js): the milk buckets are Tavern fluids, the horn cup the wine's carrier.
    "fresh_milk_bucket", "yak_milk_bucket", "horn_cup"];
  // Registered with Cookery as wok oil (api/cookeryRecipes.js register_oil_container).
  take("lard");
  CLICKED.forEach(take);
  for (const item of ITEMS) if (!consumed.has(item.id)) fail(`items.js: "${item.id}" (${item.zh}) has no use: no recipe, feed, dish, block or script consumes it`);
}

// ## The other way round: every block a player is meant to have can be had. A crafting recipe or a
// ## machine makes it, or it is what an item turns into when set down. The pasture post went out in
// ## 1.2.0 without a recipe, and the whole grazing system with it.
{
  const { PLACED_FOODS } = await load("placedFoods.js");
  const { GUIDE_SKIP } = await load("guidebook.js"); // manure, the alfalfa crop, the gate's top half: never picked up
  const { MACHINES } = await load("machines.js");
  const made = new Set([...PLACED_FOODS.map((food) => food.block), ...Object.keys(GUIDE_SKIP)]);
  for (const machine of Object.values(MACHINES)) for (const recipe of machine.recipes ?? []) for (const output of recipe.outputs) made.add(output.item);
  for (const path of walk(join(bp, "recipes")).filter((p) => p.endsWith(".json"))) {
    const recipe = Object.values(readJson(path)).find((v) => v && typeof v === "object" && v.description);
    if (recipe?.result?.item) made.add(recipe.result.item.replace("kaleidoscope_ranching:", ""));
  }
  for (const block of BLOCKS) if (!made.has(block.id)) fail(`blocks.js: "${block.id}" (${block.zh}) cannot be had in survival: no recipe or machine makes it`);
}

// --- 4c. Manifests -------------------------------------------------------------

// ## The scripts only load where their @minecraft/server version exists (2.7.0 came with 1.26.20), so
// ## an older game must refuse the pack instead of showing blocks that do nothing. Packs are linked by
// ## UUID only to each other: Cookery is required, but its UUID changed between releases, and a link to
// ## an old one says "missing dependency" with Cookery installed (api/cookery.js checks for it instead).
{
  const FIRST_ENGINE = { "2.7.0": [1, 26, 20] };
  for (const base of ["packs", join("examples", "api-example")]) {
    const packs = ["BP", "RP"].map((side) => [join(base, side, "manifest.json"), readJson(join(root, base, side, "manifest.json"))]);
    const own = new Set(packs.map(([, manifest]) => manifest.header.uuid));
    const server = packs[0][1].dependencies.find((d) => d.module_name === "@minecraft/server")?.version;
    const wanted = FIRST_ENGINE[server];
    if (!wanted) fail(`${packs[0][0]}: @minecraft/server ${server}: add the game version it first came with to FIRST_ENGINE`);
    for (const [path, manifest] of packs) {
      if (wanted && manifest.header.min_engine_version.join() !== wanted.join()) fail(`${path}: min_engine_version must be ${wanted.join(".")}, the first game with @minecraft/server ${server}`);
      for (const { uuid } of manifest.dependencies ?? []) if (uuid && !own.has(uuid)) fail(`${path}: depends on the pack ${uuid}, which is not one of this add-on's`);
    }
  }
}

// --- 5. API example add-on -------------------------------------------------

// ## The example is what add-on authors copy, so it must stay valid: its JSON
// ## parses, and every kr_example: id it registers has an item or entity file.
const example = join(root, "examples", "api-example");
if (exists(example)) {
  const exampleJson = walk(example).filter((path) => path.endsWith(".json"));
  for (const path of exampleJson) {
    try {
      JSON.parse(readFileSync(path, "utf8"));
    } catch (error) {
      fail(`${relative(root, path)}: ${error.message}`);
    }
  }
  const defined = new Set();
  for (const path of exampleJson) {
    const data = JSON.parse(readFileSync(path, "utf8"));
    const id = data["minecraft:item"]?.description?.identifier ?? data["minecraft:entity"]?.description?.identifier;
    if (id) defined.add(id);
  }
  const script = readFileSync(join(example, "BP", "scripts", "main.js"), "utf8");
  // (The example's recipe id equals its output item, so every id is an item or entity.)
  const used = [...script.matchAll(/`\$\{ME\}:([a-z0-9_]+)`/g)].map(([, name]) => `kr_example:${name}`);
  if (!used.length) fail("examples/api-example: no kr_example ids found in scripts/main.js");
  for (const id of new Set(used)) if (!defined.has(id)) fail(`examples/api-example uses ${id} but no item or entity file defines it`);
}

// --- Vibrant Visuals materials ---------------------------------------------

{
  // ## Texture sets only take effect when the manifest declares `pbr`, and a
  // ## set whose colour layer is missing makes the game drop the texture.
  // ## tools/gen_pbr.py writes, beside every colour texture, a per-pixel MERS
  // ## image (RGBA: metalness, emissive, roughness, subsurface), a normal map and
  // ## the texture set that names them. The game rejects a set whose layers are
  // ## missing or have the wrong channel count.
  const textureRoot = join(rp, "textures");
  const textureFiles = walk(textureRoot);
  const pngs = new Set(textureFiles.filter((path) => path.endsWith(".png")));
  const isLayer = (path) => /_(mers|normal)\.png$/.test(path);
  const sets = textureFiles.filter((path) => path.endsWith(".texture_set.json"));
  const manifest = JSON.parse(readFileSync(join(rp, "manifest.json"), "utf8"));
  if (!manifest.capabilities?.includes("pbr")) fail("RP manifest does not declare the pbr capability");
  // One version everywhere: both pack headers and modules, the packs' links to each other, and
  // the version the script API reports to other add-ons (api/ranchingApi.js PACK_VERSION).
  {
    const bpManifest = JSON.parse(readFileSync(join(bp, "manifest.json"), "utf8"));
    const version = bpManifest.header.version.join(".");
    const own = new Set([bpManifest.header.uuid, manifest.header.uuid]);
    for (const [name, m] of [["BP", bpManifest], ["RP", manifest]]) {
      const versions = [m.header.version, ...m.modules.map((mod) => mod.version), ...(m.dependencies ?? []).filter((d) => own.has(d.uuid)).map((d) => d.version)];
      for (const v of versions) if (v.join(".") !== version) fail(`${name} manifest: version ${v.join(".")} differs from ${version}`);
    }
    const api = readFileSync(join(bp, "scripts/api/ranchingApi.js"), "utf8").match(/PACK_VERSION = "([^"]+)"/)?.[1];
    if (api !== version) fail(`api/ranchingApi.js PACK_VERSION ${api} differs from the manifest version ${version}`);
  }
  /** PNG width, height and colour type (2 = RGB, 6 = RGBA) from the IHDR chunk. */
  const pngHeader = (path) => {
    const b = readFileSync(path);
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), colorType: b[25] };
  };
  for (const path of sets) {
    const where = relative(root, path);
    const set = JSON.parse(readFileSync(path, "utf8"))["minecraft:texture_set"];
    const png = path.replace(/\.texture_set\.json$/, ".png");
    const name = png.split(/[\\/]/).at(-1).replace(/\.png$/, "");
    if (!pngs.has(png)) fail(`${where}: no colour texture next to it`);
    if (set?.color !== name) fail(`${where}: color must name the texture beside it`);
    if (set?.metalness_emissive_roughness && set?.metalness_emissive_roughness_subsurface) fail(`${where}: MER and MERS together`);
    if (set?.normal && set?.heightmap) fail(`${where}: normal and heightmap together`);
    if (!pngs.has(png)) continue;
    const size = pngHeader(png);
    for (const [layer, channels] of [["metalness_emissive_roughness_subsurface", [6]], ["normal", [2, 6]]]) {
      const file = join(dirname(png), `${set?.[layer]}.png`);
      if (typeof set?.[layer] !== "string" || !pngs.has(file)) {
        fail(`${where}: ${layer} image missing, run npm run generate`);
        continue;
      }
      const head = pngHeader(file);
      if (head.width !== size.width || head.height !== size.height) fail(`${relative(root, file)}: not the colour texture's size, run npm run generate`);
      if (!channels.includes(head.colorType)) fail(`${relative(root, file)}: wrong channel count for ${layer}`);
    }
  }
  // Every colour texture has its set (tools/gen_pbr.py), and no layer is left without one.
  for (const png of pngs) {
    // textures/ui holds flat UI art (the guidebook's star icon): it is never lit, so it has no material set.
    if (/[\\/]textures[\\/]ui[\\/]/.test(png)) continue;
    if (isLayer(png)) {
      const owner = png.replace(/_(mers|normal)\.png$/, ".texture_set.json");
      if (!sets.includes(owner)) fail(`${relative(root, png)}: stale material layer, run npm run generate`);
      continue;
    }
    if (!sets.includes(png.replace(/\.png$/, ".texture_set.json"))) fail(`${relative(root, png)}: no texture set, run npm run generate`);
  }
}

// --- Report ---------------------------------------------------------------

// --- RetroDiffusion icon prompts (tools/art/rd_icons.py) -----------------------
// Every registry item needs a prompt, or a `from` + `badge` entry, so new items
// are not forgotten when the icons are regenerated.

const iconPrompts = readJson(join(root, "tools/art/icon_prompts.json")).items;
for (const item of ITEMS) {
  const entry = iconPrompts[item.id];
  if (!entry) fail(`tools/art/icon_prompts.json: no entry for item "${item.id}"`);
  // `rendered`: drawn by that script instead (the carcasses, from the animal models).
  else if (!entry.prompt && !entry.rendered && !(entry.from && iconPrompts[entry.from]?.prompt)) fail(`tools/art/icon_prompts.json: "${item.id}" needs a prompt or a "from" with one`);
}

// --- Simplified Chinese names (data/zh_cn.js) ---------------------------------

{
  const { toSimplified, TRADITIONAL_HINTS } = await import(pathToFileURL(join(root, "packs/BP/scripts/data/zh_cn.js")).href);
  const { ANIMAL_NAMES } = await import(pathToFileURL(join(root, "packs/BP/scripts/data/items.js")).href);
  const names = [...ITEMS.filter((i) => i.owner !== "m2"), ...BLOCKS.filter((b) => b.owner !== "m2")].map((row) => [row.id, row.zh]);
  for (const [id, zh] of [...names, ...ANIMAL_NAMES.map(([id, zh]) => [id, zh])]) {
    const left = [...toSimplified(zh)].filter((ch) => TRADITIONAL_HINTS.includes(ch));
    if (left.length) fail(`zh_CN name of "${id}" (${toSimplified(zh)}) still has Traditional characters: ${left.join("")}; add them to data/zh_cn.js`);
  }
}

// --- Guidebook chapter (data/guidebook.js) ----------------------------------------
// Every animal, item and creative block is explained in Cookery's guidebook, since the
// add-on shows no hint text on screen. A block may be skipped only with a reason, and
// only if players cannot pick it from the creative inventory (it is a placed form).

{
  const { TRADITIONAL_HINTS } = await load("zh_cn.js");
  const { guideEntries, guideCategories, GUIDE_SKIP, GUIDE_TEXT_KEYS } = await load("guidebook.js");
  const { toSimplified } = await load("zh_cn.js");
  const traditional = (text) => [...new Set([...text].filter((ch) => TRADITIONAL_HINTS.includes(ch)))].join("");
  for (const category of guideCategories()) {
    const left = traditional(category.labels.zh_CN);
    if (left) fail(`data/guidebook.js: zh_CN label of category "${category.id}" still has Traditional characters: ${left}`);
  }
  for (const [key, value] of Object.entries(GUIDE_TEXT_KEYS.zh)) {
    const left = traditional(toSimplified(value));
    if (left) fail(`data/guidebook.js: zh_CN text "${key}" still has Traditional characters: ${left}; add them to data/zh_cn.js`);
  }
  let entries = [];
  try {
    entries = guideEntries();
  } catch (error) {
    fail(`data/guidebook.js: ${error.message}`);
  }
  const listed = new Set(entries.map((entry) => entry.id));
  for (const animal of ANIMALS) if (!listed.has(animal.id)) fail(`data/guidebook.js: no entry for the ${animal.id}`);
  for (const item of ITEMS) if (!listed.has(item.id)) fail(`data/guidebook.js: no entry for item "${item.id}"`);
  const creative = (id) => {
    for (const name of [`r_${id}.json`, `${id}.json`]) {
      const path = join(bp, "blocks", name);
      if (existsSync(path)) return (readJson(path)["minecraft:block"].description.menu_category?.category ?? "none") !== "none";
    }
    return false;
  };
  for (const block of BLOCKS) {
    if (listed.has(block.id)) continue;
    if (!GUIDE_SKIP[block.id]) fail(`data/guidebook.js: block "${block.id}" needs an entry, or a reason in GUIDE_SKIP`);
    else if (creative(block.id)) fail(`data/guidebook.js: "${block.id}" is in the creative inventory, so it needs an entry rather than GUIDE_SKIP`);
  }
  for (const entry of entries) {
    const left = [...new Set(entry.lines.zh_CN.join("").split("").filter((ch) => TRADITIONAL_HINTS.includes(ch)))];
    if (left.length) fail(`data/guidebook.js: zh_CN lines of "${entry.id}" still have Traditional characters: ${left.join("")}; add them to data/zh_cn.js`);
  }
}

// ## The game spawns every Ranching animal itself, from its "animal" population pool: an animal
// ## swapped in by script does not count towards the animal cap, whatever its rules. So the vanilla
// ## animal it replaces must have a rule here that never spawns it (no conditions).
function spawnRules(file, identifier) {
  const path = join(bp, "spawn_rules", `${file}.json`);
  if (!existsSync(path)) return fail(`spawn_rules/${file}.json is missing: ${identifier} would not keep to the animal cap`);
  const rules = readJson(path)["minecraft:spawn_rules"];
  if (rules.description.identifier !== identifier) fail(`spawn_rules/${file}.json: wrong identifier`);
  if (rules.description.population_control !== "animal") fail(`spawn_rules/${file}.json: population_control must be "animal"`);
  return rules.conditions ?? [];
}
for (const animal of ANIMALS) {
  const conditions = spawnRules(animal.id, `kaleidoscope_ranching:${animal.id}`);
  if (conditions?.length === 0) fail(`spawn_rules/${animal.id}.json: no conditions, so it would never spawn`);
  if (!animal.replaces) continue;
  const { events } = readJson(join(bp, "entities", `${animal.id}.json`))["minecraft:entity"];
  for (const condition of conditions ?? []) {
    if (!events[condition["minecraft:herd"].event]) fail(`spawn_rules/${animal.id}.json: the herd needs an event the animal has, for its young ones, colours and coats`);
  }
  const vanilla = animal.replaces.replace("minecraft:", "vanilla_");
  if (spawnRules(vanilla, animal.replaces)?.length) fail(`spawn_rules/${vanilla}.json: conditions would spawn ${animal.replaces}, which conversion.js then swaps outside the animal cap`);
}

if (errors.length) {
  console.error(`validate: ${errors.length} problem(s)`);
  for (const message of errors) console.error("  - " + message);
  process.exit(1);
}
console.log(
  `validate: ok — ${jsonFiles.length} JSON files, ${ITEMS.length} items, ${BLOCKS.length} blocks, ` +
    `${ANIMALS.length} animals, ${PROCESSING_RECIPES.length} processing recipes, ${Object.keys(BUTCHER_TABLE).length} carcasses`
);
