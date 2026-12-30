// 1.2 工業更新 M21 保養 (docs/1.2_企劃書.md 七, data/machines.js MAINTENANCE).
//
// Every powered machine counts the clock passes it works (power.js machineTurning calls noteWork).
// After MAINTENANCE.oilPasses it wants oil: it runs at half speed and squeaks while it turns, until a
// machine oil is used on it. After MAINTENANCE.dustPasses dust has settled on it: it runs a little
// slower and puffs dust, until a cleaning brush (pig bristle) is used on it. Nothing ever breaks.
// Both can be turned off in the notebook's settings, or with
//   /scriptevent kaleidoscope_ranching:config maintenance off
//
// The counts live in their own world dynamic property per block, apart from the machine's own
// block data, so a machine writing its batch never loses them; breaking the machine clears them.
//
// power.js imports this module, never the other way round.

import { system, world } from "@minecraft/server";
import { blockFxEnabled } from "../core/blockFrames.js";
import { cue, refuse, seenBy } from "../core/feedback.js";
import { dp, rid } from "../core/ids.js";
import { registerBlockInteraction } from "../core/interact.js";
import { consumeMainHand, damageMainHand, give, isCreative } from "../core/inventory.js";
import { MAINTENANCE } from "../data/machines.js";

export const CFG_MAINTENANCE = "kr:cfg:maintenance";
export const maintenanceEnabled = () => world.getDynamicProperty(CFG_MAINTENANCE) !== false;
export const MACHINE_OIL = rid("machine_oil");
export const MACHINE_BRUSH = rid("machine_brush");

const keyAt = (dimensionId, { x, y, z }) => dp(`wear:${dimensionId}:${Math.floor(x)},${Math.floor(y)},${Math.floor(z)}`);

/** { oil, dust }: passes worked since the last oil and since the last brushing. */
export function wearOf(block) {
  try {
    const record = JSON.parse(world.getDynamicProperty(keyAt(block.dimension.id, block.location)) ?? "null");
    if (record && record.type === block.typeId) return { oil: record.oil ?? 0, dust: record.dust ?? 0 };
  } catch {}
  return { oil: 0, dust: 0 };
}

function setWear(block, wear) {
  world.setDynamicProperty(keyAt(block.dimension.id, block.location), JSON.stringify({ type: block.typeId, ...wear }));
}

export function clearWear(dimension, location) {
  try {
    world.setDynamicProperty(keyAt(dimension.id, location), undefined);
  } catch {}
}

export const needsOil = (wear) => wear.oil >= MAINTENANCE.oilPasses;
export const isDusty = (wear) => wear.dust >= MAINTENANCE.dustPasses;

/** The share of its network's speed the machine keeps: less when it wants oil or is dusty. */
export function maintenanceFactor(block) {
  if (!maintenanceEnabled()) return 1;
  const wear = wearOf(block);
  return (needsOil(wear) ? MAINTENANCE.oilSpeed : 1) * (isDusty(wear) ? MAINTENANCE.dustSpeed : 1);
}

/** One clock pass of work: counts it, and lets a dry or dusty machine be heard and seen. */
export function noteWork(block) {
  if (!maintenanceEnabled()) return;
  const wear = wearOf(block);
  wear.oil++;
  wear.dust++;
  setWear(block, wear);
  if (needsOil(wear)) cue(block, "random.door_open", { pitch: 1.8, volume: 0.4 });
  if (isDusty(wear) && blockFxEnabled() && seenBy(block.dimension, block.location, 16)) cue(block, undefined, { particle: "minecraft:basic_smoke_particle", y: 1 });
}

/** Machine oil used on a machine: it runs smoothly again. Returns whether it took. */
export function oilMachine(block, player) {
  const wear = wearOf(block);
  if (!wear.oil) {
    refuse(player);
    return false;
  }
  setWear(block, { ...wear, oil: 0 });
  if (!isCreative(player)) {
    consumeMainHand(player);
    give(player, "minecraft:glass_bottle", 1);
  }
  cue(block, "bucket.empty_water", { pitch: 1.4 });
  return true;
}

/** The cleaning brush used on a machine: the dust comes off. Returns whether it took. */
export function brushMachine(block, player) {
  const wear = wearOf(block);
  if (!wear.dust) {
    refuse(player);
    return false;
  }
  setWear(block, { ...wear, dust: 0 });
  if (!isCreative(player)) damageMainHand(player);
  cue(block, "step.cloth", { particle: "minecraft:basic_smoke_particle", y: 1 });
  return true;
}

let started = false;
/** `isMachine(block)` says which blocks take oil and the brush (power.js passes it in). */
export function startMaintenance(isMachine) {
  if (started) return;
  started = true;
  const tools = { [MACHINE_OIL]: oilMachine, [MACHINE_BRUSH]: brushMachine };
  // ## On a machine the click is taken before the block sees it: one that answers clicks itself (the
  // ## aging cellar, another add-on's machine) would keep it. onUseOn is left with the other blocks.
  registerBlockInteraction({
    id: "maintenance",
    match: ({ block, item }) => !!tools[item?.typeId] && isMachine(block),
    handle: ({ player, block, item }) => tools[item.typeId](block, player),
  });
  const elsewhere = { onUseOn: ({ source }) => refuse(source) };
  system.beforeEvents.startup.subscribe(({ itemComponentRegistry }) => {
    for (const id of Object.keys(tools)) itemComponentRegistry?.registerCustomComponent(id, elsewhere);
  });
  // /scriptevent kaleidoscope_ranching:config maintenance off
  system.afterEvents.scriptEventReceive.subscribe(({ id, message }) => {
    if (id !== "kaleidoscope_ranching:config") return;
    const [key, value] = String(message ?? "").trim().split(/\s+/);
    if (key === "maintenance") world.setDynamicProperty(CFG_MAINTENANCE, !["off", "false", "0"].includes(value));
  });
}
