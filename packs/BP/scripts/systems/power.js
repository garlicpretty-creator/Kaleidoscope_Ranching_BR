// 1.2 工業更新 M16 動力系統 (docs/1.2_企劃書.md 一, data/power.js).
//
// 水車 water wheel   4 轉 while flowing water runs within WATER_REACH blocks below it.
// 風車 windmill      2..6 轉 by height, under open sky.
// 蒸汽鍋爐 boiler     8 轉 while fuel burns and water stands beside it (a water block, a cauldron
//                    or water trough with water). Fuel by hand (sneak: the stack) or from a
//                    container above; the `lit` state shows the fire, `gauge` the load.
// 踏車 treadmill      2 轉 while a fed, watered and cared-for adult cow, buffalo, yak or alpaca is
//                    tied to it (use it while leading one), until dusk.
// 傳動軸 shaft, 齒輪箱 gearbox, 皮帶輪 belt pulley (a drive belt links two up to BELT_REACH apart),
// 離合器 clutch (a redstone signal cuts it) carry the power to machines.
//
// ## Script cost: which blocks make a network is worked out only when one is placed or broken,
// ## a belt is fitted or a clutch changes (a breadth-first walk, stopped at NETWORK_LIMIT), and
// ## kept until the next change. Sources and transmission are clock blocks (core/blockClock.js):
// ## each pass a source works out its output and each turning part looks up its network's supply.
// ## Between passes the turning parts step their `turn` state on one interval, and only within
// ## TURN_RANGE of a player and no more than TURN_BELOW under one. The same interval first looks at
// ## the clutches' redstone signals. What each machine asks for is counted once a pass.
//
// Machines (M17 onwards) join with registerMachine(typeId, { demand, working }): they connect on
// every face, and machineSpeed(block) is the share of full speed their network gives them.
//
// No text on screen: whether there is power, and how much, shows in the turning parts, the
// boiler's fire and gauge, and sounds.

import { system, world } from "@minecraft/server";
import { blockFxEnabled } from "../core/blockFrames.js";
import { clockBlockEvents, clockPass, defineClockBlock, startBlockClock, alsoOnBreak } from "../core/blockClock.js";
import { CLOCK_INTERVAL } from "../core/clock.js";
import { getBlockData, setBlockData, takeBlockData } from "../core/blockStore.js";
import { containerOf, takeFrom } from "../core/containers.js";
import { cue, refuse } from "../core/feedback.js";
import { burnStock, stockFuel, unburntFuel } from "../core/fuel.js";
import { isBaby, speciesOf } from "../core/animal.js";
import { rid, shortId } from "../core/ids.js";
import { consumeMainHand, dropItems, isCreative, mainHand } from "../core/inventory.js";
import { needsMetToday } from "../care/state.js";
import { emitRanchEvent } from "../core/events.js";
import { nextTick } from "../core/interact.js";
import { addFx } from "./blockFx.js";
import { clearWear, maintenanceFactor, noteWork, startMaintenance } from "./maintenance.js";
import {
  BELT_REACH, BOILER_CAPACITY, BOILER_FUEL, GAUGE_STEPS, NETWORK_LIMIT, SOURCES, TRANSMISSION,
  TREADMILL_ANIMALS, TREADMILL_DUSK, TURN_BELOW, TURN_FRAMES, TURN_RANGE, TURN_TICKS, WATER_REACH, WINDMILL_BASE,
  WINDMILL_FROM, WINDMILL_MAX, WINDMILL_STEP,
} from "../data/power.js";
import { ensureKnot, findKnot, free, ledBy, tieTo } from "./hitchingPost.js";

export const DRIVE_BELT = rid("drive_belt");
const TURN = rid("turn");
const VERTICAL = rid("vertical");
const LIT = rid("lit");
const GAUGE = rid("gauge");
const CARDINAL = "minecraft:cardinal_direction";
const CLUTCH = rid("clutch");
const PASS_SECONDS = CLOCK_INTERVAL / 20;

const MACHINES = new Map(); // typeId → { demand, working(block) }
// 1.2 M21: blocks of other add-ons that give power (api/ranchingApi.js register_power_source).
const FOREIGN_SOURCES = new Map(); // typeId → { output, when: "always" | "water" | "sky" }

/** Another add-on's block gives `output` 轉: always, over flowing water, or under open sky. */
export function registerPowerSource(typeId, { output, when = "always" }) {
  FOREIGN_SOURCES.set(typeId, { output, when });
  invalidate();
}
export const isForeignPowerBlock = (typeId) => FOREIGN_SOURCES.has(typeId) || (MACHINES.has(typeId) && MACHINES.get(typeId).foreign === true);
/** Whether oil and the cleaning brush work on this block (every machine on a network). */
export const isMachine = (block) => !!block && MACHINES.has(block.typeId);

/** A machine joins power networks on every face; `working(block)` says whether it asks for power now. */
export function registerMachine(typeId, { demand, working = () => true, foreign = false }) {
  MACHINES.set(typeId, { demand, working, foreign });
  invalidate();
}

const kindOf = (typeId) => {
  const id = shortId(typeId);
  if (TRANSMISSION[id]) return "transmission";
  if (SOURCES[id] || FOREIGN_SOURCES.has(typeId)) return "source";
  if (MACHINES.has(typeId)) return "machine";
  return undefined;
};
export const isPowerBlock = (block) => !!block && !!kindOf(block.typeId);

// --- positions ---------------------------------------------------------------------

const FACES = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];
const keyOf = (dimensionId, { x, y, z }) => `${dimensionId}|${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`;
const blockKeyOf = (block) => keyOf(block.dimension.id, block.location);
function blockAt(key) {
  const [dimensionId, coords] = key.split("|");
  const [x, y, z] = coords.split(",").map(Number);
  try {
    return world.getDimension(dimensionId).getBlock({ x, y, z });
  } catch {
    return undefined; // unloaded
  }
}
const stateOf = (block, name) => {
  try {
    return block.permutation.getState(name);
  } catch {
    return undefined;
  }
};

/** Whether `block` joins its neighbour on face [dx, dy, dz]. */
function joins(block, [dx, dy, dz]) {
  const id = shortId(block.typeId);
  if (id === "clutch" && (clutchSeen.get(blockKeyOf(block)) ?? clutchCut(block))) return false;
  if (TRANSMISSION[id] !== "axis") return true;
  if (stateOf(block, VERTICAL)) return dy !== 0;
  const facing = stateOf(block, CARDINAL) ?? "north";
  return facing === "north" || facing === "south" ? dz !== 0 : dx !== 0;
}

const clutchCut = (block) => {
  try {
    // ## Right after the block changes a state (`turn`, `engaged`) the game answers undefined, and 0
    // ## on the tick after that, whatever the signal: only watchClutches() reads it again and again,
    // ## and always just before the next step, four ticks later. The last answer holds until then.
    const power = block.getRedstonePower();
    return power === undefined ? clutchSeen.get(blockKeyOf(block)) === true : power > 0;
  } catch {
    return false;
  }
};

// --- networks ----------------------------------------------------------------------

let networks = new Map(); // block key → network
/** Forgets every network; the next lookup walks again. */
export function invalidate() {
  networks = new Map();
}

function linkOf(block) {
  const link = getBlockData(block, {})?.belt;
  return typeof link === "string" ? link : undefined;
}

/** The network `block` belongs to: { keys, sources, machines, turning, overloaded }. */
export function networkOf(block) {
  if (!isPowerBlock(block)) return undefined;
  const start = blockKeyOf(block);
  const known = networks.get(start);
  if (known) return known;
  const net = { keys: [], sources: [], machines: [], turning: [], overloaded: false };
  const seen = new Set([start]);
  const queue = [block];
  while (queue.length) {
    const here = queue.shift();
    const key = blockKeyOf(here);
    net.keys.push(key);
    const kind = kindOf(here.typeId);
    if (kind === "source") net.sources.push(key);
    else if (kind === "machine") net.machines.push(key);
    else net.turning.push(key);
    if (kind === "source") net.turning.push(key);
    if (net.keys.length > NETWORK_LIMIT) {
      net.overloaded = true;
      break;
    }
    const next = [];
    for (const face of FACES) {
      if (!joins(here, face)) continue;
      let other;
      try {
        other = here.offset({ x: face[0], y: face[1], z: face[2] });
      } catch {
        continue;
      }
      if (!isPowerBlock(other) || !joins(other, face.map((n) => -n))) continue;
      next.push(other);
    }
    if (shortId(here.typeId) === "belt_pulley") {
      const link = linkOf(here);
      const other = link && blockAt(link);
      if (other?.typeId === here.typeId && linkOf(other) === key) next.push(other);
    }
    for (const other of next) {
      const otherKey = blockKeyOf(other);
      if (seen.has(otherKey)) continue;
      seen.add(otherKey);
      queue.push(other);
    }
  }
  // ## Too long from here is too long from any block of it: the ones walked need no walk of their own.
  for (const key of net.keys) networks.set(key, net);
  return net;
}

// --- supply and demand -------------------------------------------------------------

const output = new Map(); // source key → 轉 it gave on its last clock pass

/** The network's supply and demand in 轉 right now. */
export function powerOf(net) {
  if (!net || net.overloaded) return { supply: 0, demand: 0 };
  let supply = 0;
  for (const key of net.sources) {
    if (output.has(key)) supply += output.get(key);
    else {
      const block = blockAt(key);
      const foreign = block && FOREIGN_SOURCES.get(block.typeId);
      if (foreign) supply += foreignOutput(block, foreign);
    }
  }
  // ## Every part of a line asks this on every pass, and `working` reads saved data: one answer per
  // ## machine is kept for the pass (machineTurning drops it when the machine has had its turn).
  const pass = clockPass();
  if (net.pass !== pass) {
    net.pass = pass;
    net.asked = new Map();
  }
  let demand = 0;
  for (const key of net.machines) {
    let asks = net.asked.get(key);
    if (asks === undefined) {
      asks = demandAt(key);
      if (pass) net.asked.set(key, asks);
    }
    demand += asks;
  }
  return { supply, demand };
}

/** What the machine at `key` asks for now. */
function demandAt(key) {
  const block = blockAt(key);
  const machine = block && MACHINES.get(block.typeId);
  return machine?.working(block) ? machine.demand : 0;
}

/** The share of full speed (0..1) a machine's network gives it, less when it wants oil or is dusty. */
export function machineSpeed(block) {
  const { supply, demand } = powerOf(networkOf(block));
  if (supply <= 0) return 0;
  return (demand <= supply ? 1 : supply / demand) * maintenanceFactor(block);
}

/** What another add-on's source gives now (computed live: Ranching's clock does not visit it). */
function foreignOutput(block, { output: given, when }) {
  if (when === "water") return waterWheelOutput(block) > 0 ? given : 0;
  if (when === "sky") {
    try {
      const top = block.dimension.getTopmostBlock({ x: block.location.x, z: block.location.z });
      if (top && top.location.y > block.location.y) return 0;
    } catch {}
  }
  return given;
}

/** 0 still, 1 turning slowly (more asked than given), 2 full speed. */
export function turnSpeed(net) {
  const { supply, demand } = powerOf(net);
  if (supply <= 0) return 0;
  return demand > supply ? 1 : 2;
}

// --- sources -----------------------------------------------------------------------

// ## A stream that has settled is `water` too, with its depth in liquid_depth; a still source has 0.
const flows = (block) => block?.typeId === "minecraft:flowing_water" ||
  (block?.typeId === "minecraft:water" && (stateOf(block, "liquid_depth") ?? 0) > 0);
const ANY_WATER = ["minecraft:water", "minecraft:flowing_water"];

/** Output of a water wheel now. */
export function waterWheelOutput(block) {
  for (let n = 1; n <= WATER_REACH; n++) {
    if (flows(block.below(n))) return SOURCES.water_wheel.output;
  }
  return 0;
}

/** Output of a windmill now: by height, if nothing is above it. */
export function windmillOutput(block) {
  try {
    const top = block.dimension.getTopmostBlock({ x: block.location.x, z: block.location.z });
    if (top && top.location.y > block.location.y) return 0;
  } catch {}
  const steps = Math.floor((block.location.y - WINDMILL_FROM) / WINDMILL_STEP);
  return Math.max(WINDMILL_BASE, Math.min(WINDMILL_MAX, WINDMILL_BASE + Math.max(0, steps)));
}

/** Water beside the block: still or flowing water, a filled cauldron or water trough. */
export function hasWater(block) {
  for (const [dx, dy, dz] of FACES) {
    const other = block.offset({ x: dx, y: dy, z: dz });
    if (!other) continue;
    if (ANY_WATER.includes(other.typeId)) return true;
    if (other.typeId === "minecraft:cauldron" && (stateOf(other, "fill_level") ?? 0) > 0 && stateOf(other, "cauldron_liquid") !== "lava") return true;
    if (other.typeId === rid("water_trough") && (stateOf(other, rid("water")) ?? 0) > 0) return true;
  }
  return false;
}

const burnOf = (block) => getBlockData(block, {})?.burn ?? 0;
const stockOf = (block) => getBlockData(block, {})?.stock ?? [];
/** `burn` passes of fire left, `stock` the fuel they come from (core/fuel.js). */
function setBurn(block, burn, stock) {
  setBlockData(block, { ...getBlockData(block, {}), burn, stock });
}

/** Adds fuel to the boiler: the held item (sneak: the stack). Returns how many items went in. */
export function fuelBoiler(block, player) {
  const stack = mainHand(player)?.getItem();
  const passes = stack && BOILER_FUEL[stack.typeId];
  if (!passes) {
    refuse(player);
    return 0;
  }
  const room = Math.floor((BOILER_CAPACITY - burnOf(block)) / passes);
  const count = Math.min(room, player.isSneaking ? stack.amount : 1);
  if (count <= 0) {
    refuse(player);
    return 0;
  }
  setBurn(block, burnOf(block) + count * passes, stockFuel(stockOf(block), stack.typeId, count, passes));
  if (!isCreative(player)) consumeMainHand(player, count);
  if (hasWater(block)) cue(block, "fire.ignite", { particle: "minecraft:basic_flame_particle", y: 1 });
  else cue(block, "random.fizz", { volume: 0.4, particle: "minecraft:basic_smoke_particle", y: 1 }); // no water: it does not catch
  // ## It lights at once; the fuel starts burning on the next clock pass, as always.
  if (hasWater(block) && !(output.get(blockKeyOf(block)) > 0)) {
    output.set(blockKeyOf(block), SOURCES.steam_boiler.output);
    showBoiler(block, SOURCES.steam_boiler.output);
    refreshAround(block.dimension, block.location);
  }
  return count;
}

/** One pass of the boiler: refuel from the container above if out, burn, set fire and gauge. */
export function boilerOutput(block) {
  let burn = burnOf(block);
  let stock = stockOf(block);
  if (burn <= 0) {
    const above = containerOf(block.above());
    if (above) {
      const [fuel] = takeFrom(above, Object.keys(BOILER_FUEL), 1);
      if (fuel) {
        burn = BOILER_FUEL[fuel];
        stock = stockFuel([], fuel, 1, burn);
      }
    }
  }
  const running = burn > 0 && hasWater(block);
  if (running) burn--;
  setBurn(block, burn, burnStock(stock, burn));
  return running ? SOURCES.steam_boiler.output : 0;
}

const walker = (animal) => animal && TREADMILL_ANIMALS.includes(speciesOf(animal)?.id ?? shortId(animal.typeId)) && !isBaby(animal);

/** Output of a treadmill now: its animal walks while its needs are met, until dusk. */
export function treadmillOutput(block) {
  const knot = findKnot(block);
  const animal = knot && ledBy(knot, block.dimension, block.location).find(walker);
  if (!animal) return 0;
  if (world.getTimeOfDay() >= TREADMILL_DUSK) return 0;
  if (!needsMetToday(animal)) return 0;
  return SOURCES.treadmill.output;
}

/** Ties the animal you lead to the treadmill, or hands the tied one back. */
export function tieToTreadmill(block, player) {
  const led = ledBy(player, block.dimension, block.location);
  const knot = findKnot(block);
  const tied = knot && ledBy(knot, block.dimension, block.location)[0];
  if (led.length) {
    if (tied) return refuse(player);
    const animal = led.find(walker);
    if (!animal) return refuse(player, led[0]);
    if (!tieTo(animal, ensureKnot(block))) return refuse(player, animal); // too far away
    block.dimension.playSound("leashknot.place", block.location);
    startNow(block);
    return;
  }
  if (!tied) return refuse(player);
  if (!tieTo(tied, player)) return refuse(player, tied); // too far from you
  cue(block, "leashknot.break");
  startNow(block);
}

const OUTPUT = {
  water_wheel: waterWheelOutput,
  windmill: windmillOutput,
  steam_boiler: boilerOutput,
  treadmill: treadmillOutput,
};

/** 1.2 M19: a source whose rules live elsewhere (the biogas engine, systems/biogas.js). */
export function registerSourceOutput(id, fn) {
  OUTPUT[id] = fn;
}

/** One clock pass of a source: its output for the coming pass, and its looks. */
export function tickSource(block) {
  const id = shortId(block.typeId);
  const given = OUTPUT[id]?.(block) ?? 0;
  output.set(blockKeyOf(block), given);
  if (id === "steam_boiler") showBoiler(block, given);
  noteTurning(block);
  return given;
}

/** The boiler's fire, gauge and smoke for an output of `given`. */
function showBoiler(block, given) {
  const { supply, demand } = powerOf(networkOf(block));
  const gauge = given <= 0 ? 0 : Math.max(1, Math.min(GAUGE_STEPS, Math.ceil((demand / Math.max(supply, 1)) * GAUGE_STEPS)));
  setStates(block, { [LIT]: given > 0, [GAUGE]: gauge });
  if (given > 0) addFx(block, "chimney", { seconds: PASS_SECONDS, keep: (boiler) => stateOf(boiler, LIT) === true });
}

/** Works a source out between passes, so what the player just did shows at once. Not for the boiler or the
 *  biogas engine: a pass burns their fuel. */
function startNow(block) {
  tickSource(block);
  refreshAround(block.dimension, block.location);
}

/** One clock pass of a transmission block: whether (and how fast) it turns. */
export function tickTransmission(block) {
  noteTurning(block);
}

function setStates(block, states) {
  try {
    let permutation = block.permutation;
    for (const [name, value] of Object.entries(states)) {
      if (permutation.getState(name) !== value) permutation = permutation.withState(name, value);
    }
    if (permutation !== block.permutation) block.setPermutation(permutation);
  } catch {}
}

// --- turning parts -----------------------------------------------------------------

const turning = new Map(); // key → speed (1 or 2) of the blocks that turn; 0: a machine held until its power is back
const workedLast = new Set(); // keys of the machines that did real work on their last pass
let step = 0;

/** `working` for helpers that never know beforehand (a scraper, a conveyor): they ask for power while there is
 *  work, going by their last pass. ## An idle one still starts: its speed depends on the supply alone. */
export const workedLastPass = (block) => workedLast.has(blockKeyOf(block));

function noteTurning(block) {
  const key = blockKeyOf(block);
  const speed = turnSpeed(networkOf(block));
  if (speed > 0) turning.set(key, speed);
  else turning.delete(key);
}

/** A machine's own moving part turns while it works with power (systems/machines.js). */
// ## `worked`: whether this pass did real work, which is what wears the machine (default: `working`).
// ## A belt or sprinkler may turn while it has nothing to do; that costs no oil.
export function machineTurning(block, working, worked = working) {
  const key = blockKeyOf(block);
  if (working && worked) {
    noteWork(block);
    workedLast.add(key);
  } else workedLast.delete(key);
  networks.get(key)?.asked?.delete(key); // it may have started or finished something: ask it again
  const speed = working ? turnSpeed(networkOf(block)) : 0;
  if (speed > 0) turning.set(key, speed);
  else turning.delete(key);
}

/** Right after a change: the networks around `location` start or stop turning at once, not next pass. */
export function refreshAround(dimension, location) {
  const done = new Set();
  for (const [dx, dy, dz] of [[0, 0, 0], ...FACES]) {
    let block;
    try {
      block = dimension.getBlock({ x: location.x + dx, y: location.y + dy, z: location.z + dz });
    } catch {
      continue;
    }
    if (!isPowerBlock(block)) continue;
    const net = networkOf(block);
    if (done.has(net)) continue;
    done.add(net);
    const speed = turnSpeed(net);
    for (const key of net.turning) {
      if (speed > 0) turning.set(key, speed);
      else turning.delete(key);
    }
    // ## A machine turns or not by its own pass; here it only stops with the line and goes on with it.
    for (const key of net.machines) if (turning.has(key)) turning.set(key, speed);
  }
}

/** The low note of a full clock, and a puff, when `block` has made its network too long to turn. */
function warnTooLong(block) {
  if (networkOf(block)?.overloaded) cue(block, "note.bass", { pitch: 0.7, volume: 0.6, particle: "minecraft:basic_smoke_particle" });
}

/** Moves every turning part near a player one frame on (fast ones every step, slow every other). */
export function stepTurning() {
  watchClutches(); // ## before the step, never after: see clutchCut
  step++;
  if (!turning.size || !blockFxEnabled()) return;
  const players = world.getAllPlayers();
  for (const [key, speed] of turning) {
    if (!speed || (speed === 1 && step % 2)) continue;
    const block = blockAt(key);
    if (!block || !isPowerBlock(block)) {
      turning.delete(key);
      continue;
    }
    const near = players.some((p) => p.dimension.id === block.dimension.id &&
      Math.abs(p.location.x - block.location.x) <= TURN_RANGE && Math.abs(p.location.z - block.location.z) <= TURN_RANGE &&
      p.location.y - block.location.y <= TURN_BELOW);
    if (!near) continue;
    const frame = stateOf(block, TURN);
    if (frame === undefined) continue;
    setStates(block, { [TURN]: (frame + 1) % TURN_FRAMES });
  }
}

// --- belts -------------------------------------------------------------------------

const PENDING_BELT = "kr:belt_from";

/** Fits a drive belt: the first pulley used remembers itself, the second (within reach) links. */
export function fitBelt(block, player) {
  const from = player.getDynamicProperty(PENDING_BELT);
  const here = blockKeyOf(block);
  if (typeof from !== "string" || from === here) {
    player.setDynamicProperty(PENDING_BELT, here);
    cue(block, "random.click", { pitch: 1.2 });
    return false;
  }
  player.setDynamicProperty(PENDING_BELT, undefined);
  const other = blockAt(from);
  const [, a] = from.split("|");
  const [ax, ay, az] = a.split(",").map(Number);
  const { x, y, z } = block.location;
  const far = Math.max(Math.abs(ax - x), Math.abs(ay - y), Math.abs(az - z));
  if (other?.typeId !== block.typeId || from.split("|")[0] !== block.dimension.id || far > BELT_REACH || linkOf(other) || linkOf(block)) {
    refuse(player);
    // ## The first pulley may be long gone or far away: this one is the new start, not the end of nothing.
    if (!linkOf(block)) player.setDynamicProperty(PENDING_BELT, here);
    return false;
  }
  setBlockData(other, { ...getBlockData(other, {}), belt: here });
  setBlockData(block, { ...getBlockData(block, {}), belt: from });
  if (!isCreative(player)) consumeMainHand(player, 1);
  cue(block, "armor.equip_leather");
  invalidate();
  refreshAround(block.dimension, block.location);
  warnTooLong(block);
  return true;
}

function unlinkBelt(dimension, location, typeId) {
  const data = takeBlockData(dimension, location, null, typeId);
  const link = data?.belt;
  if (!link) return;
  const other = blockAt(link);
  if (other?.typeId === typeId) {
    const rest = { ...getBlockData(other, {}) };
    delete rest.belt;
    setBlockData(other, rest);
    system.run(() => refreshAround(other.dimension, other.location)); // the far line stops too
  }
  const { x, y, z } = location;
  dropItems(dimension, DRIVE_BELT, 1, { x: x + 0.5, y: y + 0.5, z: z + 0.5 });
}

// --- components --------------------------------------------------------------------

const brokenType = (event) => event.brokenBlockPermutation?.type?.id ?? event.block.typeId;
const dimensionOf = (event) => event.dimension ?? event.block.dimension;

/** Sources whose output is only looked up, so it can be worked out as soon as they stand. */
const READY_SOURCES = [rid("water_wheel"), rid("windmill")];

/** Events every power block shares: track it, and forget the networks when one comes or goes. */
export function powerBlockEvents(extra = {}) {
  return clockBlockEvents({
    ...extra,
    onPlace(event) {
      // ## Stepping `turn` or another state of the same block is no new block: nothing to redo.
      if (event.previousBlock?.type?.id === event.block.typeId) return;
      invalidate();
      networkChanged(event.block.dimension, event.block.location);
      extra.onPlace?.(event);
      const { block } = event;
      system.run(() => {
        if (READY_SOURCES.includes(block.typeId)) tickSource(block);
        if (block.typeId === CLUTCH) tickClutch(block); // the watch only knows clutches seen once
        refreshAround(block.dimension, block.location);
        warnTooLong(block);
      });
    },
    onPlayerBreak(event) {
      powerBlockGone(dimensionOf(event), { ...event.block.location });
      extra.onPlayerBreak?.(event);
    },
    // ## However the block goes (explosion, /setblock, player): forget the networks, its last
    // ## output, its turning and its wear, or a removed source would keep powering the line.
    onBreak(event) {
      powerBlockGone(dimensionOf(event), { ...event.block.location });
      extra.onBreak?.(event);
    },
  });
}

function powerBlockGone(dimension, location) {
  invalidate();
  const key = keyOf(dimension.id, location);
  output.delete(key);
  turning.delete(key);
  clutchSeen.delete(key);
  workedLast.delete(key);
  clearWear(dimension, location);
  networkChanged(dimension, location);
  system.run(() => refreshAround(dimension, location));
}

/** 1.2 M21: a power block came or went (api: industry_event power_network_changed). */
let lastChanged = "";
function networkChanged(dimension, location) {
  // ## A player's break fires onPlayerBreak and onBreak: one event for both.
  const key = `${system.currentTick}|${keyOf(dimension.id, location)}`;
  if (key === lastChanged) return;
  lastChanged = key;
  emitRanchEvent("power_network_changed", { dimension: dimension.id, location: { x: location.x, y: location.y, z: location.z } });
}

const breakAlso = alsoOnBreak;

export const shaftComponent = powerBlockEvents({
  // Placed against the top or bottom of a block, the shaft stands upright.
  beforeOnPlayerPlace(event) {
    const vertical = event.face === "Up" || event.face === "Down";
    try {
      event.permutationToPlace = event.permutationToPlace.withState(VERTICAL, vertical);
    } catch {}
  },
});

export const gearboxComponent = powerBlockEvents();

export const clutchComponent = powerBlockEvents();

export const beltPulleyComponent = breakAlso(powerBlockEvents({
  onPlayerInteract({ block, player }) {
    if (player && mainHand(player)?.getItem()?.typeId === DRIVE_BELT) nextTick(block, player, fitBelt);
  },
  onPlayerBreak(event) {
    unlinkBelt(dimensionOf(event), event.block.location, brokenType(event));
  },
}), (event) => unlinkBelt(dimensionOf(event), event.block.location, brokenType(event)));

export const waterWheelComponent = powerBlockEvents();
export const windmillComponent = powerBlockEvents();

function spillFuel(dimension, location, typeId) {
  const data = takeBlockData(dimension, location, null, typeId);
  const { x, y, z } = location;
  for (const { item, count } of unburntFuel(data?.stock, data?.burn)) dropItems(dimension, item, count, { x: x + 0.5, y: y + 0.5, z: z + 0.5 });
}

export const boilerComponent = breakAlso(powerBlockEvents({
  onPlayerInteract({ block, player }) {
    if (player) nextTick(block, player, fuelBoiler);
  },
  onPlayerBreak(event) {
    spillFuel(dimensionOf(event), event.block.location, brokenType(event));
  },
}), (event) => spillFuel(dimensionOf(event), event.block.location, brokenType(event)));

export const treadmillComponent = breakAlso(powerBlockEvents({
  onPlayerInteract({ block, player }) {
    if (player) nextTick(block, player, tieToTreadmill);
  },
  onPlayerBreak(event) {
    free(dimensionOf(event), event.block.location, brokenType(event));
  },
}), (event) => free(dimensionOf(event), event.block.location, brokenType(event)));

export const POWER_COMPONENTS = {
  shaft: shaftComponent,
  gearbox: gearboxComponent,
  clutch: clutchComponent,
  belt_pulley: beltPulleyComponent,
  water_wheel: waterWheelComponent,
  windmill: windmillComponent,
  steam_boiler: boilerComponent,
  treadmill: treadmillComponent,
};

/** Clutch key → whether a signal cut it when it was last read. */
const clutchSeen = new Map();
/** Reads a clutch's signal; a change since the last reading has the networks walked again. */
export function tickClutch(block) {
  const key = blockKeyOf(block);
  const cut = clutchCut(block);
  // ## First pass after a load or a placement: the networks may have been walked engaged.
  if (clutchSeen.has(key) ? clutchSeen.get(key) !== cut : cut) invalidate();
  clutchSeen.set(key, cut);
  setStates(block, { [rid("engaged")]: !cut });
  noteTurning(block);
}

/** The clock's visit: a clutch it has seen before is left to watchClutches (see clutchCut). */
function visitClutch(block) {
  if (clutchSeen.has(blockKeyOf(block))) noteTurning(block);
  else tickClutch(block);
}

/** Between passes: a clutch whose signal changed cuts or joins its line at once, as a lever or button should. */
export function watchClutches() {
  for (const [key, was] of clutchSeen) {
    const block = blockAt(key);
    if (!block) continue; // unloaded
    if (block.typeId !== CLUTCH) {
      clutchSeen.delete(key);
      continue;
    }
    if (clutchCut(block) === was) continue;
    tickClutch(block);
    refreshAround(block.dimension, block.location);
  }
}

/** Forgets everything the power system keeps in memory (tests; a world loads with it empty). */
export function resetPower() {
  invalidate();
  output.clear();
  turning.clear();
  workedLast.clear();
  clutchSeen.clear();
}

let started = false;
export function startPower() {
  if (started) return;
  started = true;
  system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
    for (const [id, component] of Object.entries(POWER_COMPONENTS)) blockComponentRegistry.registerCustomComponent(rid(id), component);
  });
  // Sources first, so the transmission sees this pass's supply.
  for (const id of Object.keys(SOURCES)) defineClockBlock(rid(id), `power_${id}`, tickSource);
  defineClockBlock(rid("clutch"), "power_clutch", visitClutch);
  for (const id of ["shaft", "gearbox", "belt_pulley"]) defineClockBlock(rid(id), `power_${id}`, tickTransmission);
  startBlockClock();
  system.runInterval(stepTurning, TURN_TICKS);
  startMaintenance((block) => isMachine(block) && !isForeignPowerBlock(block.typeId)); // ## other add-ons' machines do not wear
  // 1.2 M21: other add-ons' power blocks have no Ranching component; watch them come and go.
  const foreignChanged = (typeId, dimension, location) => {
    if (!isForeignPowerBlock(typeId)) return;
    invalidate();
    networkChanged(dimension, location);
    system.run(() => refreshAround(dimension, location));
  };
  world.afterEvents.playerPlaceBlock?.subscribe(({ block }) => {
    if (!isForeignPowerBlock(block.typeId)) return;
    foreignChanged(block.typeId, block.dimension, { ...block.location });
    system.run(() => warnTooLong(block));
  });
  world.afterEvents.playerBreakBlock?.subscribe(({ block, brokenBlockPermutation }) =>
    foreignChanged(brokenBlockPermutation?.type?.id, block.dimension, { ...block.location }));
}
