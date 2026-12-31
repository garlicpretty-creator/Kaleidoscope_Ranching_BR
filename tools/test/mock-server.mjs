// A small in-memory stand-in for @minecraft/server, enough to run Ranching's
// scripts in Node. Ranching entities execute the events from their real
// behaviour-pack JSON, so tests also exercise the generated entity files.
//
// This is not a Minecraft emulator: AI, physics, rendering and most vanilla
// behaviour are absent. It exists to catch logic and wiring mistakes.

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ENTITY_DEFS = new Map();
for (const file of readdirSync(join(root, "packs/BP/entities"))) {
  const json = JSON.parse(readFileSync(join(root, "packs/BP/entities", file), "utf8"));
  const def = { ...json["minecraft:entity"], format: json.format_version };
  ENTITY_DEFS.set(def.description.identifier, def);
}

/** The pack's blocks: id → { def, format, handlers (ids of its custom components) }. */
const BLOCK_DEFS = new Map();
for (const file of readdirSync(join(root, "packs/BP/blocks"))) {
  const { format_version: format, "minecraft:block": def } = JSON.parse(readFileSync(join(root, "packs/BP/blocks", file), "utf8"));
  const handlers = Object.keys(def.components ?? {}).filter((key) => !key.startsWith("minecraft:"));
  BLOCK_DEFS.set(def.description.identifier, { def, format, handlers });
}

// ## A before-event may read the world, not change it: the game throws there (write in system.run).
let readOnly = false;
function writable() {
  if (readOnly) throw new Error("Native function cannot be used in restricted execution: before-events only read");
}

// Spawn rules by entity: vanilla's own (any condition will do), then the pack's, which take the
// place of a vanilla one with the same identifier, as in the engine.
const SPAWN_RULES = new Map(
  ["cow", "sheep", "goat", "pig", "chicken", "rabbit"].map((id) => [
    `minecraft:${id}`,
    [{ "minecraft:weight": { default: 8 }, "minecraft:herd": { min_size: 2, max_size: 3 }, "minecraft:biome_filter": { test: "has_biome_tag", value: "animal" } }],
  ])
);
for (const file of readdirSync(join(root, "packs/BP/spawn_rules"))) {
  const rules = JSON.parse(readFileSync(join(root, "packs/BP/spawn_rules", file), "utf8"))["minecraft:spawn_rules"];
  SPAWN_RULES.set(rules.description.identifier, rules.conditions ?? []);
}

/** The engine's answer to a filter for something at `place` ({ tags, biome, snow }). A test unknown here throws. */
function passes(filter, place) {
  if (filter.any_of) return filter.any_of.some((f) => passes(f, place));
  if (filter.all_of) return filter.all_of.every((f) => passes(f, place));
  if (filter.none_of) return !filter.none_of.some((f) => passes(f, place));
  const found = {
    has_biome_tag: () => (place.tags ?? []).includes(filter.value),
    is_biome: () => place.biome === filter.value,
    is_snow_covered: () => Boolean(place.snow) === (filter.value ?? true),
  }[filter.test]();
  return ["!=", "not"].includes(filter.operator) ? !found : found;
}

// --- Events ---------------------------------------------------------------

class Signal {
  constructor() {
    this.listeners = [];
  }
  subscribe(listener) {
    this.listeners.push(listener);
    return listener;
  }
  unsubscribe(listener) {
    this.listeners = this.listeners.filter((l) => l !== listener);
  }
  fire(event) {
    for (const listener of [...this.listeners]) listener(event);
    return event;
  }
}

// --- Enums ----------------------------------------------------------------

/** Item types: tests add other add-ons' items here (core/tags.js asks for them). */
export const __itemTypes = [];
export const ItemTypes = { getAll: () => __itemTypes.map((id) => ({ id })), get: (id) => ({ id }) };
export const EquipmentSlot = { Mainhand: "Mainhand", Offhand: "Offhand", Head: "Head", Chest: "Chest", Legs: "Legs", Feet: "Feet" };
export const GameMode = { Survival: "Survival", Creative: "Creative", Adventure: "Adventure", Spectator: "Spectator" };
export const Direction = { Up: "Up", Down: "Down", North: "North", South: "South", East: "East", West: "West" };
export const PlayerPermissionLevel = { Visitor: 0, Member: 1, Operator: 2, Custom: 3 };
export class BlockVolume {
  constructor(from, to) {
    this.from = from;
    this.to = to;
  }
}
const STATE_VALUES = new Map();
export const BlockStates = { get: (name) => (STATE_VALUES.has(name) ? { validValues: STATE_VALUES.get(name) } : undefined) };
/** Test helper: declares the valid values of a block state. */
export function __defineState(name, values) {
  STATE_VALUES.set(name, values);
}

// --- Items ----------------------------------------------------------------

const MAX_STACK = new Map();
const CONVERTS_TO = new Map(); // food → the container left when it is eaten
const DURABLE = new Map([
  ["minecraft:shears", 238], ["minecraft:iron_sword", 250], ["minecraft:iron_axe", 250],
  ["kaleidoscope_cookery:iron_kitchen_knife", 250],
]);
const ITEM_DEFS = new Map(); // the pack's items: id → components
const TAGS = new Map([
  ["minecraft:iron_sword", ["minecraft:is_sword"]],
  ["minecraft:iron_axe", ["minecraft:is_axe"]],
  ["kaleidoscope_cookery:iron_kitchen_knife", ["kaleidoscope_cookery:kitchen_knife"]],
  ...["bread", "apple", "carrot", "potato", "baked_potato", "cooked_beef", "rotten_flesh", "mushroom_stew", "rabbit_stew", "beetroot_soup", "suspicious_stew", "honey_bottle"].map((id) => [`minecraft:${id}`, ["minecraft:is_food"]]),
]);

// Stack sizes, durability and tags of the pack's own items come from the
// generated item files, so tests see what the game would.
for (const file of readdirSync(join(root, "packs/BP/items"))) {
  const item = JSON.parse(readFileSync(join(root, "packs/BP/items", file), "utf8"))["minecraft:item"];
  const id = item.description.identifier;
  const c = item.components ?? {};
  ITEM_DEFS.set(id, c);
  if (c["minecraft:max_stack_size"] !== undefined) MAX_STACK.set(id, c["minecraft:max_stack_size"]);
  if (c["minecraft:durability"]) DURABLE.set(id, c["minecraft:durability"].max_durability);
  if (c["minecraft:food"]?.using_converts_to) CONVERTS_TO.set(id, c["minecraft:food"].using_converts_to);
  if (c["minecraft:tags"]) TAGS.set(id, c["minecraft:tags"].tags);
}

/** Lets tests declare non-default stack sizes (e.g. generated Ranching items). */
export function __setMaxStack(typeId, max) {
  MAX_STACK.set(typeId, max);
}

export class ItemStack {
  constructor(typeId, amount = 1) {
    this.typeId = typeId.includes(":") ? typeId : `minecraft:${typeId}`;
    this.amount = amount;
    this.dynamic = new Map();
    const max = DURABLE.get(this.typeId);
    this.durability = max ? { damage: 0, maxDurability: max, getDamageChance: () => 100 } : undefined;
    // Like the game: an amount above the stack size is clamped, not an error.
    this.amount = Math.min(amount, this.maxAmount);
  }
  get maxAmount() {
    return MAX_STACK.get(this.typeId) ?? (this.durability ? 1 : 64);
  }
  getComponent(id) {
    if (id === "minecraft:durability") return this.durability;
    // Potions: tests set `potion` to { potionEffectType: { id } } (a water bottle is "minecraft:water").
    if (id === "minecraft:potion") return this.potion;
    // ## The game shows scripts no food component on a vanilla item, only its is_food tag (the apple
    // ## alone has one, checked on 1.26.33).
    if (id === "minecraft:food" && this.typeId.startsWith("minecraft:") && this.typeId !== "minecraft:apple") return undefined;
    if (id === "minecraft:food") return this.hasTag("minecraft:is_food") ? { canAlwaysEat: false, usingConvertsTo: CONVERTS_TO.get(this.typeId) ?? "" } : undefined;
    return undefined;
  }
  hasTag(tag) {
    return (TAGS.get(this.typeId) ?? []).includes(tag);
  }
  getTags() {
    return TAGS.get(this.typeId) ?? [];
  }
  getDynamicProperty(key) {
    return this.dynamic.get(key);
  }
  setDynamicProperty(key, value) {
    if (this.maxAmount > 1) throw new Error("dynamic properties need a non-stackable item");
    if (value === undefined) this.dynamic.delete(key);
    else this.dynamic.set(key, value);
  }
  getLore() {
    return [...(this.lore ?? [])];
  }
  setLore(lines) {
    this.lore = lines ? [...lines] : [];
  }
  clone() {
    const copy = new ItemStack(this.typeId, this.amount);
    copy.dynamic = new Map(this.dynamic);
    copy.lore = this.lore ? [...this.lore] : undefined;
    if (this.durability) copy.durability = { ...this.durability };
    if (this.potion) copy.potion = this.potion;
    return copy;
  }
  isStackableWith(other) {
    return other && other.typeId === this.typeId && this.maxAmount > 1 && this.dynamic.size === 0 && other.dynamic.size === 0;
  }
}

class Container {
  constructor(size) {
    this.size = size;
    this.slots = new Array(size).fill(undefined);
  }
  getItem(i) {
    return this.slots[i]?.clone();
  }
  setItem(i, item) {
    writable();
    this.slots[i] = item ? item.clone() : undefined;
  }
  addItem(item) {
    writable();
    let left = item.amount;
    for (let i = 0; i < this.size && left > 0; i++) {
      const slot = this.slots[i];
      if (slot && slot.isStackableWith(item)) {
        const room = slot.maxAmount - slot.amount;
        const move = Math.min(room, left);
        slot.amount += move;
        left -= move;
      }
    }
    for (let i = 0; i < this.size && left > 0; i++) {
      if (!this.slots[i]) {
        const copy = item.clone();
        copy.amount = Math.min(left, item.maxAmount);
        this.slots[i] = copy;
        left -= copy.amount;
      }
    }
    if (left <= 0) return undefined;
    const rest = item.clone();
    rest.amount = left;
    return rest;
  }
  count(typeId) {
    return this.slots.reduce((sum, slot) => sum + (slot?.typeId === typeId ? slot.amount : 0), 0);
  }
}

// --- Entities -------------------------------------------------------------

let nextId = 1;

export class Entity {
  constructor(dimension, typeId, location) {
    this.id = String(nextId++);
    this.typeId = typeId;
    this.dimension = dimension;
    this.location = { ...location };
    this.rotation = { x: 0, y: 0 };
    this.nameTag = "";
    this.isValid = true;
    this.dynamic = new Map();
    this.properties = new Map();
    this.groups = new Set();
    this.extraComponents = new Map(); // for vanilla mocks
    this.events = [];
    // ## Blocks tick further out than entities. Tests set `ticking = false` for an animal out there:
    // ## its events wait, and __resume() runs them as the game does when it ticks again.
    this.ticking = true;
    this.waiting = [];
    const def = ENTITY_DEFS.get(typeId);
    this.def = def;
    this.components = new Map(Object.entries(def?.components ?? {})); // as the events so far left them
    if (def) {
      for (const [key, prop] of Object.entries(def.description.properties ?? {})) this.properties.set(key, prop.default);
    }
  }
  componentMap() {
    const map = new Map(this.components);
    for (const [key, value] of this.extraComponents) map.set(key, value);
    // A vanilla wolf: once tamed the engine takes minecraft:tameable off, and with it the tamer's id;
    // only minecraft:is_tamed is left. Tests tame it with `tamedTo`, or let a bone do it (`tamesWithBone`).
    if (this.typeId === "minecraft:wolf") map.set(this.tamedTo ? "minecraft:is_tamed" : "minecraft:tameable", {});
    return map;
  }
  hasComponent(id) {
    return this.componentMap().has(id);
  }
  getComponent(id) {
    const data = this.componentMap().get(id);
    if (data === undefined) return undefined;
    if (id === "minecraft:color" || id === "minecraft:variant") return { value: data.value };
    if (id === "minecraft:leashable") {
      const entity = this;
      return {
        get leashHolder() {
          return entity.leashedTo?.isValid ? entity.leashedTo : undefined;
        },
        get isLeashed() {
          return Boolean(entity.leashedTo?.isValid);
        },
        // Like the game: a lead longer than max_distance is refused with an error, and the holder stays.
        leashTo: (holder) => {
          const [a, b] = [entity.location, holder.location];
          if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > (data.max_distance ?? 10)) throw new Error("Failed to call function 'leashTo'.");
          entity.leashedTo = holder;
        },
        unleash: () => {
          if (entity.leashedTo) entity.dimension.spawnItem(new ItemStack("minecraft:lead", 1), entity.location);
          entity.leashedTo = undefined;
        },
      };
    }
    if (id === "minecraft:movement") return { ...data, defaultValue: data.value, currentValue: data.value };
    if (id === "minecraft:rideable") return { ...data, getRiders: () => this.riders ?? [] };
    // An entity's own inventory (the yak's pack bag); it lives as long as the entity.
    if (id === "minecraft:inventory") {
      this.inventoryContainer ??= new Container(data.inventory_size ?? 5);
      return { container: this.inventoryContainer };
    }
    return data;
  }
  getProperty(key) {
    return this.properties.get(key);
  }
  matches({ families = [], type } = {}) {
    if (type && this.typeId !== type) return false;
    const own = this.componentMap().get("minecraft:type_family")?.family ?? [];
    return families.every((family) => own.includes(family));
  }
  setProperty(key, value) {
    writable();
    this.properties.set(key, value);
  }
  getDynamicProperty(key) {
    return this.dynamic.get(key);
  }
  getDynamicPropertyIds() {
    return [...this.dynamic.keys()];
  }
  setDynamicProperty(key, value) {
    writable();
    if (value === undefined) this.dynamic.delete(key);
    else this.dynamic.set(key, value);
  }
  getRotation() {
    return { ...this.rotation };
  }
  /** Tests move the entity by the impulse at once (no physics). */
  applyImpulse(vector) {
    this.location = { x: this.location.x + vector.x, y: this.location.y + vector.y, z: this.location.z + vector.z };
  }
  getViewDirection() {
    return this.viewDirection ?? { x: 0, y: 0, z: 1 };
  }
  setRotation(rotation) {
    this.rotation = { ...rotation };
  }
  __resume() {
    this.ticking = true;
    for (const name of this.waiting.splice(0)) this.triggerEvent(name);
  }
  triggerEvent(name) {
    writable();
    if (!this.ticking) return void this.waiting.push(name);
    this.events.push(name);
    const response = this.def?.events?.[name];
    if (!response) throw new Error(`${this.typeId} has no event ${name}`);
    // Like the game: what an event changes (components and properties) is not there yet for the rest of
    // the tick, only from the next one. Outside the pack's own running code a test sees it at once.
    if (inTick) engineWork.push(() => this.isValid && this.applyResponse(response));
    else this.applyResponse(response);
  }
  applyResponse(response) {
    if (response.filters && !passes(response.filters, this.place ?? {})) return;
    if (response.sequence) for (const step of response.sequence) this.applyResponse(step);
    if (response.randomize) {
      const total = response.randomize.reduce((sum, option) => sum + (option.weight ?? 1), 0);
      let roll = world.__random() * total;
      for (const option of response.randomize) {
        roll -= option.weight ?? 1;
        if (roll < 0) {
          this.applyResponse(option);
          break;
        }
      }
    }
    // Like the game (Bedrock Dedicated Server 1.26.71): removing a group takes its components away, also
    // those the base `components` or another group had put there, and also when the group was not on the
    // entity; nothing comes back. Movement is a number and stays at the removed group's value.
    for (const group of response.remove?.component_groups ?? []) {
      this.groups.delete(group);
      for (const [key, value] of Object.entries(this.def.component_groups[group] ?? {})) {
        if (key === "minecraft:movement") this.components.set(key, value);
        else this.components.delete(key);
      }
    }
    for (const group of response.add?.component_groups ?? []) {
      if (!this.def.component_groups[group]) throw new Error(`${this.typeId} has no component group ${group}`);
      this.groups.add(group);
      for (const [key, value] of Object.entries(this.def.component_groups[group])) this.components.set(key, value);
    }
    for (const [key, value] of Object.entries(response.set_property ?? {})) this.properties.set(key, value);
    if (response.trigger) this.triggerEvent(typeof response.trigger === "string" ? response.trigger : response.trigger.event);
  }
  /**
   * Hurts the entity as the game does: its damage_sensor may stop or lessen it, and entityHurt fires
   * even when nothing is left (damage 0: a goat's own jumps). Only the boolean `deals_damage: false`
   * stops it: in files older than format 1.26 the engine ignores the text "no".
   */
  applyDamage(amount, { cause = "none", damagingEntity } = {}) {
    const sensor = this.componentMap().get("minecraft:damage_sensor")?.triggers;
    const trigger = [sensor ?? []].flat().find((entry) => !entry.cause || entry.cause === "all" || entry.cause === cause);
    const textCounts = Number(this.def?.format?.split(".")[1]) >= 26;
    if (trigger?.deals_damage === false || (textCounts && trigger?.deals_damage === "no")) return false;
    const damage = Math.max(0, amount * (trigger?.damage_multiplier ?? 1) + (trigger?.damage_modifier ?? 0));
    this.health = (this.health ?? this.componentMap().get("minecraft:health")?.value ?? 20) - damage;
    world.afterEvents.entityHurt.fire({ hurtEntity: this, damage, damageSource: { cause, damagingEntity } });
    if (this.health <= 0) this.kill();
    return true;
  }
  remove() {
    this.isValid = false;
    this.dimension.entities = this.dimension.entities.filter((e) => e !== this);
  }
  kill() {
    this.remove();
    world.afterEvents.entityDie.fire({ deadEntity: this, damageSource: {} });
  }
}

export class Player extends Entity {
  constructor(dimension, location) {
    super(dimension, "minecraft:player", location);
    this.inventory = new Container(36);
    this.selectedSlotIndex = 0;
    this.gameMode = GameMode.Survival;
    this.actionBar = [];
    this.sounds = [];
    this.onScreenDisplay = { setActionBar: (message) => this.actionBar.push(message) };
    this.isSneaking = false;
    this.worn = {};
    this.hunger = 10; // of 20
  }
  // Only the saturation effect is modelled: level n restores n hunger points.
  addEffect(id, _ticks, options = {}) {
    if (id === "saturation") this.hunger = Math.min(20, this.hunger + (options.amplifier ?? 0) + 1);
  }
  getEntitiesFromViewDirection() {
    return [];
  }
  getComponent(id) {
    if (id === "minecraft:inventory") return { container: this.inventory };
    if (id === "minecraft:player.hunger") return { currentValue: this.hunger, effectiveMax: 20 };
    if (id === "minecraft:equippable") {
      return {
        // Armour and the off hand are their own slots; anything else is the selected hotbar slot.
        getEquipment: (slot) => (this.worn[slot] !== undefined || ["Head", "Chest", "Legs", "Feet", "Offhand"].includes(slot) ? this.worn[slot]?.clone() : this.inventory.getItem(this.selectedSlotIndex)),
        setEquipment: (slot, item) => (["Head", "Chest", "Legs", "Feet", "Offhand"].includes(slot) ? (this.worn[slot] = item?.clone()) : this.inventory.setItem(this.selectedSlotIndex, item)),
        getEquipmentSlot: () => ({
          getItem: () => this.inventory.getItem(this.selectedSlotIndex),
          setItem: (item) => this.inventory.setItem(this.selectedSlotIndex, item),
          hasItem: () => Boolean(this.inventory.slots[this.selectedSlotIndex]),
        }),
      };
    }
    return undefined;
  }
  getGameMode() {
    return this.gameMode;
  }
  playSound(id) {
    writable();
    this.sounds.push(id);
  }
  sendMessage(message) {
    this.actionBar.push(message); // any text on screen counts (tools/test/run.mjs noText)
  }
}

// --- Blocks ---------------------------------------------------------------

/** The values an add-on's block declares for a state, if it does. */
function stateValues(typeId, name) {
  const declared = BLOCK_DEFS.get(typeId)?.def.description?.states?.[name];
  if (!declared || Array.isArray(declared)) return declared;
  const { min, max } = declared.values;
  return Array.from({ length: max - min + 1 }, (_, i) => min + i);
}

export class BlockPermutation {
  constructor(typeId, states = {}) {
    this.type = { id: typeId };
    this.states = { ...states };
  }
  static resolve(typeId, states = {}) {
    return new BlockPermutation(typeId, states);
  }
  getState(name) {
    return this.states[name];
  }
  getAllStates() {
    return { ...this.states };
  }
  withState(name, value) {
    // The game knows each block's states; here only air is known to have none.
    if (this.type.id === "minecraft:air") throw new Error(`minecraft:air has no state ${name}`);
    // ## A value an add-on's block does not have is no error: the state takes its first value.
    const values = stateValues(this.type.id, name);
    if (values && !values.includes(value)) value = values[0];
    return new BlockPermutation(this.type.id, { ...this.states, [name]: value });
  }
  matches(typeId) {
    return this.type.id === typeId;
  }
}

/** Whether the block is a redstone consumer (## from block format 1.26.0 on; an experiment below it). */
function isConsumer(typeId) {
  const block = BLOCK_DEFS.get(typeId);
  if (!block?.def.components?.["minecraft:redstone_consumer"]) return false;
  const [major, minor] = block.format.split(".").map(Number);
  return major > 1 || minor >= 26;
}

export class Block {
  constructor(dimension, location) {
    this.dimension = dimension;
    this.location = location;
  }
  get key() {
    const { x, y, z } = this.location;
    return `${x},${y},${z}`;
  }
  get permutation() {
    return this.dimension.blocks.get(this.key) ?? new BlockPermutation("minecraft:air");
  }
  get typeId() {
    if (!this.isValid) throw new Error("LocationInUnloadedChunkError: Trying to access location which is not in a chunk currently loaded and ticking.");
    return this.permutation.type.id;
  }
  get isAir() {
    return this.typeId === "minecraft:air";
  }
  get isLiquid() {
    return this.typeId === "minecraft:water" || this.typeId === "minecraft:lava";
  }
  get isValid() {
    return !this.dimension.notTicking.has(this.key);
  }
  setPermutation(permutation) {
    writable();
    // ## When a state of a redstone consumer changes, its power reads undefined in that tick and 0 in
    // ## the next, whatever the signal (checked on 1.26.33).
    if (isConsumer(this.typeId) && permutation.type.id === this.typeId && JSON.stringify(permutation.states) !== JSON.stringify(this.permutation.states)) {
      this.dimension.blanked.set(this.key, tick);
    }
    this.dimension.blocks.set(this.key, permutation);
  }
  setType(typeId) {
    writable();
    this.dimension.blocks.set(this.key, new BlockPermutation(typeId));
  }
  offset(delta) {
    const { x, y, z } = this.location;
    return this.dimension.getBlock({ x: x + delta.x, y: y + delta.y, z: z + delta.z });
  }
  above(n = 1) {
    return this.offset({ x: 0, y: n, z: 0 });
  }
  below(n = 1) {
    return this.offset({ x: 0, y: -n, z: 0 });
  }
  north(n = 1) {
    return this.offset({ x: 0, y: 0, z: -n });
  }
  south(n = 1) {
    return this.offset({ x: 0, y: 0, z: n });
  }
  east(n = 1) {
    return this.offset({ x: n, y: 0, z: 0 });
  }
  west(n = 1) {
    return this.offset({ x: -n, y: 0, z: 0 });
  }
  center() {
    const { x, y, z } = this.location;
    return { x: x + 0.5, y: y + 0.5, z: z + 0.5 };
  }
  bottomCenter() {
    const { x, y, z } = this.location;
    return { x: x + 0.5, y, z: z + 0.5 };
  }
  /**
   * Redstone power reaching the block: tests set it with dimension.redstone.set("x,y,z", n) for a
   * lever, button or wire beside it. ## { power, from } is a torch, a daylight sensor or a signal
   * through a solid block: only a block with minecraft:redstone_consumer reads those.
   */
  getRedstonePower() {
    const since = tick - (this.dimension.blanked.get(this.key) ?? -Infinity);
    if (since < 2) return since < 1 ? undefined : 0;
    const signal = this.dimension.redstone.get(this.key) ?? 0;
    if (typeof signal === "number") return signal;
    return isConsumer(this.typeId) ? signal.power : 0;
  }
  getComponent(id) {
    const size = { "minecraft:hopper": 5, "minecraft:chest": 27, "minecraft:barrel": 27 }[this.typeId];
    if (id === "minecraft:inventory" && size) {
      if (!this.dimension.containers.has(this.key)) this.dimension.containers.set(this.key, new Container(size));
      return { container: this.dimension.containers.get(this.key) };
    }
    return undefined;
  }
}

// --- Dimension and world --------------------------------------------------

class Dimension {
  constructor(id) {
    this.id = id;
    this.entities = [];
    this.items = [];
    this.particles = [];
    this.sounds = [];
    this.blocks = new Map();
    this.containers = new Map();
    this.redstone = new Map();
    this.notTicking = new Set(); // blocks a test puts at the rim of the loaded area: reading one throws
    this.blanked = new Map(); // block key → the tick in which a state of the block last changed
  }
  /** The highest placed block (not air) in the column, or undefined. */
  getTopmostBlock({ x, z }) {
    let top;
    for (const [key, permutation] of this.blocks) {
      const [bx, by, bz] = key.split(",").map(Number);
      if (bx !== Math.floor(x) || bz !== Math.floor(z) || permutation.type.id === "minecraft:air") continue;
      if (top === undefined || by > top) top = by;
    }
    return top === undefined ? undefined : this.getBlock({ x, y: top, z });
  }
  spawnEntity(typeId, location) {
    const entity = new Entity(this, typeId.includes(":") ? typeId : `minecraft:${typeId}`, location);
    this.entities.push(entity);
    if (entity.def?.events?.["minecraft:entity_spawned"]) entity.applyResponse(entity.def.events["minecraft:entity_spawned"]);
    world.afterEvents.entitySpawn.fire({ entity, cause: "Spawned" });
    return entity;
  }
  /**
   * Test helper: one try of the game's own mob spawning at `place` ({ tags, biome, snow }), as
   * measured on a dedicated server (1.26.71):
   * ## Only animals the game spawned itself count towards the cap; one a script spawned never does,
   * ## whatever its type or spawn rules.
   * ## A herd's `event` runs on top of minecraft:entity_spawned, after it. Scripts see all of it as
   * ## an ordinary entitySpawn with the cause "Spawned".
   * Returns the herd ([] at the cap or where nothing spawns).
   */
  __spawnNaturally(place, location, cap = Infinity) {
    if (this.entities.filter((entity) => entity.natural).length >= cap) return [];
    const options = [...SPAWN_RULES].flatMap(([typeId, conditions]) =>
      conditions.filter((c) => passes(c["minecraft:biome_filter"], place)).map((c) => ({ typeId, weight: c["minecraft:weight"].default, herd: c["minecraft:herd"] }))
    );
    let roll = world.__random() * options.reduce((sum, option) => sum + option.weight, 0);
    const pick = options.find((option) => (roll -= option.weight) < 0);
    if (!pick) return [];
    const size = pick.herd.min_size + Math.floor(world.__random() * (pick.herd.max_size - pick.herd.min_size + 1));
    return Array.from({ length: size }, () => {
      const entity = new Entity(this, pick.typeId, location);
      entity.natural = true;
      entity.place = place;
      this.entities.push(entity);
      const events = entity.def?.events;
      if (events?.["minecraft:entity_spawned"]) entity.applyResponse(events["minecraft:entity_spawned"]);
      if (events && pick.herd.event) entity.triggerEvent(pick.herd.event);
      world.afterEvents.entitySpawn.fire({ entity, cause: "Spawned" });
      return entity;
    });
  }
  /** Test helper: a player uses a vanilla spawn egg on a block. The animal comes first, also as "Spawned";
   *  the event then has no `itemStack` if it was the last egg, only `beforeItemStack`. */
  __useSpawnEgg(player, typeId, location, left = 0) {
    const egg = (amount) => (amount > 0 ? new ItemStack(`${typeId}_spawn_egg`, amount) : undefined);
    const entity = this.__spawnVanilla(typeId, { x: location.x, y: location.y + 1, z: location.z });
    world.afterEvents.playerInteractWithBlock.fire({ player, block: this.getBlock(location), beforeItemStack: egg(left + 1), itemStack: egg(left) });
    return entity;
  }
  /** Test helper: a vanilla animal with the given vanilla components. */
  __spawnVanilla(typeId, location, components = {}, cause = "Spawned") {
    const entity = new Entity(this, typeId, location);
    for (const [key, value] of Object.entries(components)) entity.extraComponents.set(key, value);
    this.entities.push(entity);
    world.afterEvents.entitySpawn.fire({ entity, cause });
    return entity;
  }
  /** Test helper: a vanilla animal read from the save or placed with a structure: entityLoad, and no entitySpawn. */
  __loadVanilla(typeId, location) {
    const entity = new Entity(this, typeId, location);
    this.entities.push(entity);
    world.afterEvents.entityLoad.fire({ entity });
    return entity;
  }
  getEntities({ type, location, maxDistance, families } = {}) {
    return this.entities.filter((entity) => {
      if (type && entity.typeId !== type) return false;
      if (families && !entity.matches({ families })) return false;
      if (location && maxDistance !== undefined) {
        const d = (entity.location.x - location.x) ** 2 + (entity.location.y - location.y) ** 2 + (entity.location.z - location.z) ** 2;
        if (d > maxDistance * maxDistance) return false;
      }
      return true;
    });
  }
  spawnItem(item, location) {
    writable();
    this.items.push({ item: item.clone(), location });
    return { item };
  }
  spawnParticle(id, location) {
    writable();
    this.particles.push({ id, location });
  }
  playSound(id, location, options = {}) {
    writable();
    this.sounds.push({ id, location, ...options });
  }
  getBlock(location) {
    return new Block(this, { x: Math.floor(location.x), y: Math.floor(location.y), z: Math.floor(location.z) });
  }
  setBlockType(location, typeId) {
    this.getBlock(location).setType(typeId);
  }
  setBlockPermutation(location, permutation) {
    this.getBlock(location).setPermutation(permutation);
  }
  /** Only `includeTypes` filters are supported. */
  /** Players, optionally within maxDistance of location. */
  getPlayers({ location, maxDistance } = {}) {
    return this.entities.filter((entity) => entity instanceof Player && entity.isValid !== false && (!location || Math.hypot(entity.location.x - location.x, entity.location.y - location.y, entity.location.z - location.z) <= maxDistance));
  }
    getBlocks(volume, filter = {}) {
    const { from, to } = volume;
    const hits = [];
    for (const [key, permutation] of this.blocks) {
      const [x, y, z] = key.split(",").map(Number);
      if (x < Math.min(from.x, to.x) || x > Math.max(from.x, to.x)) continue;
      if (y < Math.min(from.y, to.y) || y > Math.max(from.y, to.y)) continue;
      if (z < Math.min(from.z, to.z) || z > Math.max(from.z, to.z)) continue;
      if (filter.includeTypes && !filter.includeTypes.includes(permutation.type.id)) continue;
      hits.push({ x, y, z });
    }
    return { getBlockLocationIterator: () => hits[Symbol.iterator]() };
  }
}

const dimensions = new Map(["minecraft:overworld", "minecraft:nether", "minecraft:the_end"].map((id) => [id, new Dimension(id)]));

const worldDynamic = new Map();
let absoluteTime = 0;
let seed = 12345;

export const world = {
  beforeEvents: {
    playerInteractWithEntity: new Signal(),
    playerInteractWithBlock: new Signal(),
    playerBreakBlock: new Signal(),
  },
  afterEvents: {
    entitySpawn: new Signal(),
    entityLoad: new Signal(),
    entityDie: new Signal(),
    entityRemove: new Signal(),
    playerInteractWithBlock: new Signal(),
    projectileHitBlock: new Signal(),
    projectileHitEntity: new Signal(),
    worldLoad: new Signal(),
    itemCompleteUse: new Signal(),
    itemUse: new Signal(),
    entityHurt: new Signal(),
    playerBreakBlock: new Signal(),
    playerLeave: new Signal(),
  },
  getDimension: (id) => dimensions.get(id.includes(":") ? id : `minecraft:${id}`),
  getAbsoluteTime: () => absoluteTime,
  getTimeOfDay: () => absoluteTime % 24000,
  getAllPlayers: () => [...dimensions.values()].flatMap((dimension) => dimension.entities.filter((entity) => entity instanceof Player && entity.isValid !== false)),
  getDay: () => Math.floor(absoluteTime / 24000),
  getDynamicProperty: (key) => worldDynamic.get(key),
  setDynamicProperty: (key, value) => (value === undefined ? worldDynamic.delete(key) : worldDynamic.set(key, value)),
  getDynamicPropertyIds: () => [...worldDynamic.keys()],
  getEntity: (id) => {
    for (const dimension of dimensions.values()) {
      const found = dimension.entities.find((entity) => entity.id === id);
      if (found) return found;
    }
    return undefined;
  },
  sendMessage: (message) => world.__messages.push(message),
  __messages: [],
  __random() {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x80000000;
  },
};

// --- System ---------------------------------------------------------------

const queue = [];
const intervals = [];
let tick = 0;
let inTick = false; // whether the pack's own code is running (a callback, an interval or an event)
const engineWork = []; // what the engine does before the next tick's scripts run

export const system = {
  get currentTick() {
    return tick;
  },
  run(callback) {
    queue.push({ at: tick + 1, callback });
    return queue.length;
  },
  runTimeout(callback, delay = 1) {
    queue.push({ at: tick + delay, callback });
    return queue.length;
  },
  runInterval(callback, every = 1) {
    intervals.push({ callback, every, next: tick + every });
    return intervals.length;
  },
  clearRun() {},
  sendScriptEvent(id, message) {
    system.__scriptEvents.push({ id, message });
    system.afterEvents.scriptEventReceive.fire({ id, message, sourceType: "Server" });
  },
  /** Test helper: a /scriptevent typed by a player or run by a command block. */
  __commandScriptEvent(id, message, sourceType = "Entity") {
    system.afterEvents.scriptEventReceive.fire({ id, message, sourceType });
  },
  __scriptEvents: [],
  afterEvents: { scriptEventReceive: new Signal() },
  beforeEvents: { startup: new Signal() },
};

/** Test helper: places a block with the given states. */
export function __place(dimension, location, typeId, states = {}) {
  const key = `${location.x},${location.y},${location.z}`;
  if (dimension.blocks.get(key)?.type?.id !== typeId) dimension.containers?.delete(key); // a new block: a new inventory
  dimension.blocks.set(`${location.x},${location.y},${location.z}`, new BlockPermutation(typeId, states));
  return dimension.getBlock(location);
}

/** Advances game time, running queued callbacks and intervals. */
export function __advance(ticks) {
  for (let i = 0; i < ticks; i++) {
    tick++;
    absoluteTime++;
    for (const work of engineWork.splice(0)) work();
    inTick = true;
    try {
      for (const job of queue.filter((job) => job.at <= tick)) {
        queue.splice(queue.indexOf(job), 1);
        job.callback();
      }
      for (const interval of intervals) {
        if (interval.next <= tick) {
          interval.next = tick + interval.every;
          interval.callback();
        }
      }
    } finally {
      inTick = false;
    }
  }
  for (const work of engineWork.splice(0)) work(); // the test looks at the world between two ticks
}

/** Jumps absolute time without running per-tick work (e.g. sleeping, being away). */
export function __skipTime(ticks) {
  absoluteTime += ticks;
}

function fireBefore(signal, event) {
  readOnly = true;
  try {
    signal.fire(event);
  } finally {
    readOnly = false;
  }
}

/** Custom components by id, blocks' and items' alike; run.mjs fills it from the startup event. */
export const __components = {};

/** Test helper: another add-on's block with a custom component of its own (a Cookery crop, say) and its states. */
export function __foreignBlock(typeId, component, states = {}) {
  __components[typeId] = component;
  BLOCK_DEFS.set(typeId, { def: { description: { states } }, format: "1.21.100", handlers: [typeId] });
}

/** Vanilla blocks that answer a click themselves (those the tests use, and the common ones). */
const VANILLA_INTERACTIVE = new Set(["crafting_table", "chest", "trapped_chest", "barrel", "hopper", "dispenser", "dropper", "furnace", "smoker", "blast_furnace", "brewing_stand", "enchanting_table", "anvil", "grindstone", "stonecutter_block", "loom", "cartography_table", "smithing_table", "lever", "stone_button", "wooden_button", "wooden_door", "trapdoor", "fence_gate", "bed", "noteblock"].map((id) => `minecraft:${id}`));
const SIDES = { Up: [0, 1, 0], Down: [0, -1, 0], North: [0, 0, -1], South: [0, 0, 1], East: [1, 0, 0], West: [-1, 0, 0] };

/**
 * A player clicks a block with what they hold, as the game does it (checked on 1.26.33):
 *   1. world.beforeEvents.playerInteractWithBlock; cancelled, nothing else happens;
 *   2. ## a block whose custom component has onPlayerInteract takes the click, whatever it does with
 *      ## it: the held item's onUseOn is not called and no block is placed. Vanilla's own
 *      ## interactive blocks do the same;
 *   3. the held item's onUseOn;
 *   4. an item that places a block places it on `face`, if there is room.
 * Returns who got it: "cancelled", "block", "item", "placed" or undefined.
 * `before` and `after` run in the same tick as the click, before and after the block hears of it:
 * another player's break or a blast. `held` is the button kept down: not the first event of a press.
 */
export function __click(player, block, { face = "Up", held = false, before, after } = {}) {
  const itemStack = player.getComponent("minecraft:equippable").getEquipmentSlot().getItem();
  const event = { player, block, itemStack, blockFace: face, isFirstEvent: !held, cancel: false };
  const { typeId } = block;
  const permutation = block.permutation;
  fireBefore(world.beforeEvents.playerInteractWithBlock, event);
  before?.();
  const got = event.cancel ? "cancelled" : click();
  after?.();
  __advance(1);
  return got;

  function click() {
    const dimension = block.dimension;
    const own = (BLOCK_DEFS.get(typeId)?.handlers ?? []).map((id) => __components[id]).filter((component) => component?.onPlayerInteract);
    if (own.length) {
      for (const component of own) component.onPlayerInteract({ block, player, dimension, face });
      return "block";
    }
    if (VANILLA_INTERACTIVE.has(typeId) || (typeId === "minecraft:sweet_berry_bush" && permutation.getState("growth") >= 2)) return "block";
    const item = ITEM_DEFS.get(itemStack?.typeId) ?? {};
    const uses = Object.keys(item).map((id) => __components[id]).filter((component) => component?.onUseOn);
    if (uses.length) {
      for (const component of uses) component.onUseOn({ source: player, block, itemStack, blockFace: face });
      return "item";
    }
    const placed = item["minecraft:block_placer"]?.block;
    const [x, y, z] = SIDES[face];
    const beside = block.offset({ x, y, z });
    if (!placed || !beside.isAir) return undefined;
    __place(dimension, beside.location, placed);
    itemStack.amount -= 1;
    player.inventory.setItem(player.selectedSlotIndex, itemStack.amount ? itemStack : undefined);
    for (const id of BLOCK_DEFS.get(placed)?.handlers ?? []) __components[id]?.onPlace?.({ block: beside, dimension, previousBlock: new BlockPermutation("minecraft:air") });
    return "placed";
  }
}

/** Simulates a player using their held item on an entity. Returns true if cancelled. */
export function __interact(player, entity) {
  const event = { player, target: entity, itemStack: player.getComponent("minecraft:equippable").getEquipmentSlot().getItem(), cancel: false };
  fireBefore(world.beforeEvents.playerInteractWithEntity, event);
  // The game's own part of the click, unless a pack cancelled it: a bone may tame a wolf.
  const wolf = !event.cancel && entity.typeId === "minecraft:wolf" && event.itemStack?.typeId === "minecraft:bone" && !entity.tamedTo && entity.tamesWithBone;
  if (wolf) engineWork.push(() => (entity.tamedTo = player.id));
  __advance(1);
  return event.cancel;
}

export function __newPlayer(location = { x: 0, y: 64, z: 0 }) {
  const player = new Player(world.getDimension("overworld"), location);
  world.getDimension("overworld").entities.push(player);
  return player;
}
