// Kaleidoscope Ranching entry point.
// Keep this file small: bootstrap integrations, components and events only.

import { connectToCookery } from "./api/cookery.js";
import { startCookeryContent } from "./api/cookeryRecipes.js";
import { startRanchingApi } from "./api/ranchingApi.js";
import { connectToFishing } from "./api/fishing.js";
import { connectToHarvest } from "./api/harvest.js";
import { connectToHerbal } from "./api/herbal.js";
import { connectToTavern } from "./api/tavern.js";
import { ANIMALS } from "./data/animals.js";
import { startBreeding } from "./systems/breeding.js";
import { startConversion } from "./systems/conversion.js";
import { startVanillaParity } from "./systems/vanillaParity.js";
import { startRoosters } from "./systems/rooster.js";
import { startRepair } from "./systems/repair.js";
import "./care_init.js";
import { connectCareCore } from "./systems/careBridge.js";
import { startM3 } from "./systems/m3.js";
import { startM4 } from "./systems/m4.js";
import { startFacilities } from "./systems/facilities.js";
import { startPower } from "./systems/power.js";
import { startMachines } from "./systems/machines.js";
import { startMeatPlant } from "./systems/meatPlant.js";
import { startBiogas } from "./systems/biogas.js";
import { startFeedPipe } from "./systems/feedPipe.js";
import { startTextileMill } from "./systems/textileMill.js";

connectToCookery();
startCookeryContent();

// M5: Ranching's own public API for other add-ons (docs/API.md)
startRanchingApi();

// Optional: Fishing Voyage fish offal and bones as poultry feed (api/fishing.js)
connectToFishing();
connectToTavern();
// Optional: Herbal 寒熱 for Ranching foods (api/herbal.js); Harvest corn as silage (api/harvest.js)
connectToHerbal();
connectToHarvest();

// M1: own animals, sex, breeding
startConversion();
startBreeding(ANIMALS);
startVanillaParity();
startRoosters();
startRepair();

// M2: care core (registers its own components and events on import)
connectCareCore();

// M3: carcasses, butcher rack, milking, nests, processing
startM3();
startM4();
// 1.5: scratching post, nursing trough, carcass hook rack, milking stall
startFacilities();
// 1.2 M16: power sources, transmission and power networks
startPower();
// 1.2 M17: the dairy plant's powered machines (after the power sources, so they tick after them)
startMachines();
// 1.2 M18: the meat and egg plant (carcass cutter, smokehouse, egg conveyor, egg sorter)
startMeatPlant();
startBiogas();
startFeedPipe();
startTextileMill();
