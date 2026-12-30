// 1.2 工業更新 M19 循環與能源 (docs/1.2_企劃書.md 五, data/machines.js, data/power.js).
//
// 刮糞板 manure scraper (1 轉): each clock pass scrapes the manure piles along a straight line in
//   front of it (away from the player who placed it), up to MANURE_SCRAPER.reach blocks, into the
//   container at the end of the line. A yak's pile left past its day comes in as dried yak dung,
//   as with the manure fork. Without a container at the end it scrapes nothing.
// 沼氣池 biogas digester (no power): manure, dried yak dung, food scraps and whey go in, by hand or
//   from the container above. They digest into gas stored in the tank (not an item), BIOGAS.
//   digestPerPass a pass; the sludge becomes fertilizer, into the container below or, without
//   one, kept for an empty hand. The dome rises with the gas (state `gas`).
// 沼氣機 biogas engine (source, 6 轉): burns BIOGAS_ENGINE_GAS gas a pass from a digester beside
//   it (or under it). Manure to power to fertilizer: the circle of 企劃書 五.
// 灑水器 sprinkler (1 轉): with water beside it, once a day waters the square round it: bare dirt
//   turns back to grass (grazed pasture grows back), every alfalfa plant grows a stage.
//
// No text on screen: the scraper and sprinkler turn while they work, the digester's dome and the
// engine's flame show how things stand.

import { system } from "@minecraft/server";
import { clockBlockEvents, defineClockBlock, alsoOnBreak } from "../core/blockClock.js";
import { getBlockData, setBlockData, takeBlockData } from "../core/blockStore.js";
import { containerOf, putInto } from "../core/containers.js";
import { blockFxEnabled } from "../core/blockFrames.js";
import { cue, refuse, seenBy } from "../core/feedback.js";
import { rid } from "../core/ids.js";
import { nextTick } from "../core/interact.js";
import { consumeMainHand, dropItems, give, isCreative, mainHand } from "../core/inventory.js";
import { today } from "../core/time.js";
import { BIOGAS, MANURE_SCRAPER, PASS_TICKS, SPRINKLER } from "../data/machines.js";
import { BIOGAS_ENGINE_GAS, SOURCES } from "../data/power.js";
import { DRIED_YAK_DUNG, MANURE_BLOCK, MANURE_ITEM } from "../custom_components/manure.js";
import { addFx } from "./blockFx.js";
import { hasWater, machineSpeed, machineTurning, powerBlockEvents, registerMachine, registerSourceOutput, workedLastPass } from "./power.js";

const LIT = rid("lit");
const GAS = rid("gas");
const CARDINAL = "minecraft:cardinal_direction";
export const DIGESTER = rid("biogas_digester");
const FERTILIZER = rid("fertilizer");
const ALFALFA = rid("alfalfa_crop");
const GROWTH = rid("growth");

function setStates(block, states) {
  try {
    let permutation = block.permutation;
    for (const [name, value] of Object.entries(states)) {
      if (permutation.getState(name) !== undefined && permutation.getState(name) !== value) permutation = permutation.withState(name, value);
    }
    if (permutation !== block.permutation) block.setPermutation(permutation);
  } catch {}
}
const center = ({ x, y, z }) => ({ x: x + 0.5, y: y + 0.5, z: z + 0.5 });
const near = (block, offset) => {
  try {
    return block.offset(offset);
  } catch {
    return undefined;
  }
};

// --- 刮糞板 manure scraper ----------------------------------------------------------

/** The direction the scraper pushes: away from the player who placed it (its front faces them). */
const PUSH = { north: { x: 0, z: 1 }, south: { x: 0, z: -1 }, east: { x: -1, z: 0 }, west: { x: 1, z: 0 } };

// ## The blade passes over floor clutter (grass, carpet, snow layers, torches), not only air.
const CLUTTER = new Set(["minecraft:short_grass", "minecraft:tall_grass", "minecraft:fern", "minecraft:large_fern", "minecraft:snow_layer",
  "minecraft:torch", "minecraft:deadbush", "minecraft:leaf_litter"]);
const passable = (block) => block.isAir || CLUTTER.has(block.typeId) || block.typeId.endsWith("_carpet");

/** One clock pass of a scraper: how many piles it scraped. */
export function tickScraper(block) {
  const speed = machineSpeed(block);
  let scraped = 0;
  if (speed > 0) {
    const facing = block.permutation.getState(CARDINAL) ?? "north";
    const step = PUSH[facing] ?? PUSH.north;
    const piles = [];
    let container;
    for (let n = 1; n <= MANURE_SCRAPER.reach; n++) {
      const here = near(block, { x: step.x * n, y: 0, z: step.z * n });
      if (!here) break;
      if (here.typeId === MANURE_BLOCK) piles.push(here);
      else if ((container = containerOf(here))) break;
      else if (!passable(here)) break;
    }
    if (container && piles.length) {
      const day = today();
      for (const pile of piles) {
        const yakDay = getBlockData(pile, {})?.yak_day;
        const item = yakDay !== undefined && day > yakDay ? DRIED_YAK_DUNG : MANURE_ITEM;
        if (putInto(container, item, 1) > 0) break;
        takeBlockData(pile.dimension, pile.location, null, MANURE_BLOCK);
        pile.setType("minecraft:air");
        scraped++;
      }
      if (scraped) cue(block, "dig.gravel", { pitch: 0.8 });
    }
  }
  machineTurning(block, speed > 0, scraped > 0);
  return scraped;
}

// --- 沼氣池 biogas digester -----------------------------------------------------------

const tankOf = (block) => ({ raw: 0, gas: 0, sludge: 0, fertilizer: 0, ...(getBlockData(block, {}) ?? {}) });

function showTank(block, tank) {
  const steps = BIOGAS.gaugeSteps;
  setStates(block, { [GAS]: tank.gas <= 0 ? 0 : Math.max(1, Math.min(steps, Math.ceil((tank.gas / BIOGAS.gasCapacity) * steps))) });
}

/** How many of a stack of `typeId` the tank takes now. */
function roomFor(tank, typeId, have) {
  const input = BIOGAS.inputs[typeId];
  if (!input) return 0;
  return Math.max(0, Math.min(have, Math.floor((BIOGAS.rawCapacity - tank.raw) / input.gas)));
}

function feed(tank, typeId, count) {
  const input = BIOGAS.inputs[typeId];
  tank.raw += input.gas * count;
  tank.sludge += input.sludge * count;
}

/** One clock pass: feedstock from above, digestion into gas, fertilizer out below. */
export function tickDigester(block) {
  const tank = tankOf(block);
  const above = containerOf(block.above());
  const below = containerOf(block.below());
  const bottles = [];
  if (above) {
    for (let i = 0; i < above.size; i++) {
      const stack = above.getItem(i);
      if (!stack) continue;
      const n = roomFor(tank, stack.typeId, stack.amount);
      if (!n) continue;
      feed(tank, stack.typeId, n);
      const returns = BIOGAS.inputs[stack.typeId].returns;
      if (returns) bottles.push({ item: returns, count: n });
      if (stack.amount > n) {
        stack.amount -= n;
        above.setItem(i, stack);
      } else above.setItem(i, undefined);
    }
  }
  const digest = Math.min(BIOGAS.digestPerPass, tank.raw, BIOGAS.gasCapacity - tank.gas);
  if (digest > 0) {
    tank.raw -= digest;
    tank.gas += digest;
    // ## Vapour, not bubbles: the game drops a bubble particle that is not in water.
    addFx(block, "vapour", { seconds: PASS_TICKS / 20 });
  }
  while (tank.sludge >= BIOGAS.sludgePerFertilizer) {
    tank.sludge -= BIOGAS.sludgePerFertilizer;
    tank.fertilizer++;
  }
  if (below && tank.fertilizer > 0) tank.fertilizer = putInto(below, FERTILIZER, tank.fertilizer);
  for (const { item, count } of bottles) {
    const left = below ? putInto(below, item, count) : count;
    if (left) dropItems(block.dimension, item, left, center(block.location));
  }
  setBlockData(block, tank);
  showTank(block, tank);
  return tank;
}

/** By hand: feedstock goes in (sneak: the stack), an empty hand takes the fertilizer. */
export function useDigester(block, player) {
  const tank = tankOf(block);
  const stack = mainHand(player)?.getItem();
  if (!stack) {
    if (tank.fertilizer <= 0) return refuse(player);
    give(player, FERTILIZER, tank.fertilizer);
    tank.fertilizer = 0;
    cue(block, "random.pop");
  } else {
    const n = roomFor(tank, stack.typeId, player.isSneaking ? stack.amount : 1);
    if (n <= 0) return refuse(player);
    feed(tank, stack.typeId, n);
    if (!isCreative(player)) {
      consumeMainHand(player, n);
      const returns = BIOGAS.inputs[stack.typeId].returns;
      if (returns) give(player, returns, n);
    }
    cue(block, "bucket.empty_water", { particle: "minecraft:white_smoke_particle", y: 1 });
  }
  setBlockData(block, tank);
  showTank(block, tank);
}

/** Gas a digester holds now (tests, the engine). */
export const gasIn = (block) => tankOf(block).gas;

// --- 沼氣機 biogas engine --------------------------------------------------------------

const ENGINE_SIDES = [{ x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 }, { x: 0, y: -1, z: 0 }];

/** Output of an engine for the coming pass: it burns gas from a digester beside it. */
export function engineOutput(block) {
  let given = 0;
  for (const offset of ENGINE_SIDES) {
    const digester = near(block, offset);
    if (digester?.typeId !== DIGESTER) continue;
    const tank = tankOf(digester);
    if (tank.gas < BIOGAS_ENGINE_GAS) continue;
    tank.gas -= BIOGAS_ENGINE_GAS;
    setBlockData(digester, tank);
    showTank(digester, tank);
    given = SOURCES.biogas_engine.output;
    break;
  }
  setStates(block, { [LIT]: given > 0 });
  if (given > 0) addFx(block, "exhaust", { seconds: PASS_TICKS / 20, keep: (engine) => engine.permutation.getState(LIT) === true });
  return given;
}

// --- 灑水器 sprinkler -------------------------------------------------------------------

/** Waters the square round the sprinkler. Returns { regrown, grown }. */
export function water(block) {
  const r = SPRINKLER.radius;
  let regrown = 0;
  let grown = 0;
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dy = -2; dy <= 1; dy++) {
        const here = near(block, { x: dx, y: dy, z: dz });
        if (!here) continue;
        if (here.typeId === "minecraft:dirt" && regrown < SPRINKLER.regrow && near(here, { x: 0, y: 1, z: 0 })?.isAir) {
          try {
            here.setType("minecraft:grass_block");
            regrown++;
          } catch {}
        } else if (here.typeId === ALFALFA) {
          const growth = here.permutation.getState(GROWTH) ?? 0;
          if (growth < 3) {
            setStates(here, { [GROWTH]: growth + 1 });
            grown++;
          }
        }
      }
    }
  }
  return { regrown, grown };
}

const SPRAY_TICKS = 60;
const SPRAY_EVERY = 5;
const SPRAY_DROPS = 5;

/** Three seconds of drops falling round the sprinkler, for a player near enough to see them. */
function spray(block) {
  if (!blockFxEnabled()) return;
  const { dimension, typeId } = block;
  const location = { ...block.location };
  for (let delay = 1; delay <= SPRAY_TICKS; delay += SPRAY_EVERY) {
    system.runTimeout(() => {
      try {
        if (!seenBy(dimension, location, 16) || dimension.getBlock(location)?.typeId !== typeId) return;
        for (let n = 0; n < SPRAY_DROPS; n++) {
          const angle = Math.random() * 2 * Math.PI;
          const far = 0.5 + Math.random() * 2.5;
          // ## The particle adds 0.5 and lives only in air: from here it falls onto the crop.
          dimension.spawnParticle("minecraft:water_splash_particle_manual", {
            x: location.x + 0.5 + far * Math.cos(angle), y: location.y + 0.7, z: location.z + 0.5 + far * Math.sin(angle),
          });
        }
      } catch {} // unloaded meanwhile
    }, delay);
  }
}

/** One clock pass: the first pass of a day it has power and water, it waters. */
export function tickSprinkler(block) {
  const working = machineSpeed(block) > 0 && hasWater(block);
  let result;
  if (working) {
    const data = getBlockData(block, {}) ?? {};
    const day = today();
    if (data.day !== day) {
      result = water(block);
      setBlockData(block, { ...data, day });
      cue(block, "random.splash");
      spray(block);
    }
  }
  machineTurning(block, working, result !== undefined);
  return result;
}

// --- components ----------------------------------------------------------------------

const brokenType = (event) => event.brokenBlockPermutation?.type?.id ?? event.block.typeId;
const dimensionOf = (event) => event.dimension ?? event.block.dimension;

function spillDigester(dimension, location, typeId) {
  const tank = takeBlockData(dimension, location, null, typeId);
  if (tank?.fertilizer) dropItems(dimension, FERTILIZER, tank.fertilizer, center(location));
}

export const scraperComponent = powerBlockEvents();
export const sprinklerComponent = powerBlockEvents();
export const engineComponent = powerBlockEvents();
export const digesterComponent = clockBlockEvents({
  onPlayerInteract({ block, player }) {
    if (player) nextTick(block, player, useDigester);
  },
  onPlayerBreak(event) {
    spillDigester(dimensionOf(event), event.block.location, brokenType(event));
  },
});
alsoOnBreak(digesterComponent, (event) => spillDigester(dimensionOf(event), event.block.location, brokenType(event)));

let started = false;
/** Call after startPower(), so the machines tick after the sources. */
export function startBiogas() {
  if (started) return;
  started = true;
  registerSourceOutput("biogas_engine", engineOutput);
  registerMachine(rid("manure_scraper"), { demand: MANURE_SCRAPER.demand, working: workedLastPass });
  registerMachine(rid("sprinkler"), { demand: SPRINKLER.demand, working: workedLastPass });
  system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
    blockComponentRegistry.registerCustomComponent(rid("manure_scraper"), scraperComponent);
    blockComponentRegistry.registerCustomComponent(rid("sprinkler"), sprinklerComponent);
    blockComponentRegistry.registerCustomComponent(rid("biogas_engine"), engineComponent);
    blockComponentRegistry.registerCustomComponent(DIGESTER, digesterComponent);
  });
  defineClockBlock(rid("manure_scraper"), "machine_manure_scraper", tickScraper);
  defineClockBlock(rid("sprinkler"), "machine_sprinkler", tickSprinkler);
  defineClockBlock(DIGESTER, "biogas_digesters", tickDigester);
}
