// Material usage statistics: for every Ranching item, how many recipes use it
// and how many make it. Reads the data tables and the generated recipe files,
// writes docs/材料用量統計.md. Run with `npm run stats` after `npm run generate`.
//
// A use counts once per recipe. "可替代" means the item is one of several that
// fill the same slot (any milk, any mince...). "料理" counts the dishes and
// dish preps that use it.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "packs/BP/scripts/data");
const RECIPES = path.join(ROOT, "packs/BP/recipes");
const OUT = path.join(ROOT, "docs/材料用量統計.md");

const load = (file) => import(path.join(DATA, file));
const { ITEMS } = await load("items.js");
const { PROCESSING_RECIPES, SMOKING, DRYING, WASHING } = await load("processing.js");
const { DISHES } = await load("dishes.js");
const { FEEDS } = await load("feeds.js");
const { TAGGED } = await load("tags.js");
const { BUTCHER_TABLE } = await load("butcher.js");

const NS = "kaleidoscope_ranching:";
const full = (id) => (id.includes(":") ? id : NS + id);
const short = (id) => id.replace(NS, "");
const MILKS = ["cow_milk", "goat_milk", "buffalo_milk", "yak_milk", "pasteurized_milk"];
const EGGS = ["duck_egg", "goose_egg", "quail_egg", "turkey_egg"];

// Uses the data tables do not show: items handled by block or item scripts.
const SCRIPT_USES = {
  manure_item: ["堆肥槽"],
  fertilizer: ["施肥（右鍵作物）"],
  dried_yak_dung: ["熔爐燃料"],
  milk_wine: ["放置"],
  yak_milk_wine: ["放置"],
  cream_cocoa: ["放置"],
  yogurt_berry_drink: ["放置"],
};

const uses = new Map();
const makes = new Map();
function add(map, id, source, alternative = false) {
  id = full(id);
  if (!map.has(id)) map.set(id, new Map());
  const entry = map.get(id);
  // A recipe listed once; an exclusive slot wins over an alternative one.
  entry.set(source, (entry.get(source) ?? true) && alternative);
}
function expand(x) {
  if (typeof x === "string") return [x];
  if (Array.isArray(x)) return x.flatMap(expand);
  if (x.item) return [x.item];
  if (x.anyOf) return x.anyOf;
  if (x.tag) {
    const tag = short(x.tag);
    if (tag === "milk") return MILKS;
    if (tag === "egg") return EGGS;
    return TAGGED[tag] ?? [];
  }
  return [];
}
const isDish = (source) => /^(湯鍋|炒鍋|蒸籠):|^合成:m5_/.test(source);

for (const file of fs.readdirSync(RECIPES)) {
  const json = JSON.parse(fs.readFileSync(path.join(RECIPES, file), "utf8"));
  const recipe = Object.entries(json).find(([key]) => key.startsWith("minecraft:recipe"))?.[1];
  if (!recipe) continue;
  const name = `合成:${short(recipe.description.identifier)}`;
  const inputs = recipe.ingredients ?? (recipe.key ? Object.values(recipe.key) : recipe.input ? [recipe.input] : []);
  for (const input of inputs) {
    const options = expand(input);
    for (const id of options) add(uses, id, name, options.length > 1);
  }
  const result = recipe.result ?? recipe.output;
  if (result) add(makes, typeof result === "string" ? result : result.item, name);
}
for (const recipe of PROCESSING_RECIPES) {
  for (const input of recipe.inputs) {
    const options = expand(input);
    for (const id of options) add(uses, id, recipe.id, options.length > 1);
  }
  for (const out of [...recipe.outputs, ...(recipe.aged?.outputs ?? [])]) add(makes, out.item, recipe.id);
}
const STATION_ZH = { stockpot: "湯鍋", wok: "炒鍋", steamer: "蒸籠" };
for (const dish of DISHES) {
  const station = STATION_ZH[dish.station];
  if (station && dish.slots) for (const slot of dish.slots) for (const id of slot) add(uses, id, `${station}:${dish.id}`, slot.length > 1);
  if (station && dish.input) add(uses, dish.input, `${station}:${dish.id}`);
}
for (const [label, table] of [["燻製", SMOKING], ["風乾", DRYING], ["清洗", WASHING]]) {
  for (const [from, to] of Object.entries(table)) {
    add(uses, from, label);
    add(makes, to, label);
  }
}
for (const id of Object.keys(FEEDS)) add(uses, id, "飼料");
for (const [carcass, table] of Object.entries(BUTCHER_TABLE)) for (const cut of table.cuts) add(makes, cut.item, `屠宰:${carcass}`);
for (const [id, list] of Object.entries(SCRIPT_USES)) for (const source of list) add(uses, id, source);

const CATEGORY_ZH = {
  milk: "奶", egg: "蛋", dairy: "乳製品", preserved: "醃蛋", meat: "肉", cut: "分切肉", mince: "絞肉", cured: "臘味",
  offal: "內臟", byproduct: "副產物", material: "材料", feed: "飼料", drink: "飲品",
};
const rows = ITEMS.filter((item) => CATEGORY_ZH[item.category]).map((item) => {
  const used = [...(uses.get(full(item.id)) ?? new Map())];
  return {
    id: item.id,
    zh: item.zh,
    category: item.category,
    total: used.length,
    dishes: used.filter(([source]) => isDish(source)).length,
    sources: used.map(([source, alt]) => (alt ? `${source}（可替代）` : source)),
    made: (makes.get(full(item.id)) ?? new Map()).size,
  };
});

const FOOD = ["milk", "egg", "dairy", "preserved", "meat", "cut", "mince", "cured", "offal"];
const food = rows.filter((row) => FOOD.includes(row.category));
const bucket = (n) => food.filter((row) => (n === 3 ? row.dishes >= 3 : row.dishes === n)).length;
const table = (list) => [
  "| 物品 | 分類 | 用途數 | 料理數 | 用在哪裡 |",
  "| --- | --- | --- | --- | --- |",
  ...list.map((row) => `| ${row.zh} \`${row.id}\` | ${CATEGORY_ZH[row.category]} | ${row.total} | ${row.dishes} | ${row.sources.join("、") || "—"} |`),
];
const byUse = (a, b) => a.dishes - b.dishes || a.total - b.total || FOOD.indexOf(a.category) - FOOD.indexOf(b.category);

const lines = [
  "# 材料用量統計",
  "",
  "由 `npm run stats`（`tools/usage_stats.mjs`）產生，請勿手改。每個配方只算一次；「可替代」表示同一格還能放別的東西（例如「任何奶」）。「料理數」只算料理與料理生料（湯鍋、炒鍋、蒸籠，以及合成或熔爐做的料理）。",
  "",
  "## 總覽",
  "",
  `食材類物品共 ${food.length} 種（奶、蛋、乳製品、肉、內臟、臘味等）：`,
  "",
  "| 用在幾道料理 | 物品數 |",
  "| --- | --- |",
  `| 0 道 | ${bucket(0)} |`,
  `| 1 道 | ${bucket(1)} |`,
  `| 2 道 | ${bucket(2)} |`,
  `| 3 道以上 | ${bucket(3)} |`,
  "",
  "## 食材（依料理數由少到多）",
  "",
  ...table(food.sort(byUse)),
  "",
  "## 副產物、材料、飼料、飲品",
  "",
  ...table(rows.filter((row) => !FOOD.includes(row.category)).sort((a, b) => a.total - b.total)),
  "",
];
fs.writeFileSync(OUT, lines.join("\n"));
console.log(`usage stats: ${rows.length} items → ${path.relative(ROOT, OUT)}`);
