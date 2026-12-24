# 森羅物語：樂牧 1.2.1 更新紀錄 / Kaleidoscope Ranching 1.2.1 Changelog

[中文](#中文) · [English](#english)

---

## 中文

修正錯誤、調整數值。沒有新方塊或新物品，ID 不變，1.2.0 的世界可以直接升級。升級前請先備份。

### 會感覺到的改變

- 熟家禽肉的飽食度依體型調整（原本都是 8）：鵪鶉 4、鴨 6、鵝 7、火雞肉與火雞胸 7。熟水牛肉、氂牛肉、羊駝肉仍是 8。
- 16 道料理的飽食度提高，不再低於食材分開吃的總和：

| 料理 | 原本 | 現在 | 料理 | 原本 | 現在 |
| --- | --- | --- | --- | --- | --- |
| 起司牛肉漢堡 | 13 | 19 | 牛肉乾燉菜 | 11 | 12 |
| 鵝肉飯 | 9 | 15 | 火雞胸沙拉 | 7 | 11 |
| 火雞胸三明治 | 8 | 14 | 牧人乾糧 | 9 | 11 |
| 火雞肉飯 | 9 | 13 | 鵝肝醬吐司 | 8 | 9 |
| 烤鴨捲餅 | 8 | 13 | 煉乳吐司 | 7 | 9 |
| 焦糖醬吐司 | 8 | 13 | 山羊乳酪沙拉 | 7 | 8 |
| 牛奶焦糖醬 | 5 | 8 | 莓果優格 | 5 | 6 |
| 奶皮奶茶 | 5 | 6 | 奶皮 | 3 | 4 |

- 生蛋液不再直接收鵪鶉蛋：先用 4 顆鵪鶉蛋換 1 顆蛋。
- 陳年乳酪輪在工作台拆成 4 片（原本 5），和用刀切一樣。
- 1 乾草塊鍘成 18 飼草（原本 12），和拆成 9 小麥再鍘一樣。
- 移除「原版牛奶桶 → 桶裝鮮奶」配方，它會多出一個空桶。桶裝鮮奶用空桶加 3 瓶奶做。

### 新增的操作

- 蹲著拿剪刀點披了披毯的動物，取下披毯。
- 鮮乳做菜時可以當任何一種奶用。

### 修正：機器與動力

- 每種方塊放超過 512 個時，最早的會無聲停工。現在上限是 4096；真的滿了，新放的方塊會發出低音且不運作，不影響舊的。
- 動力方塊被炸掉或被指令移除後，不再繼續供電。
- 活塞不能再推動機器和其他樂牧方塊，避免方塊和存的資料分開。
- 屠體分切機切到一半打掉，會還回整隻屠體，不再掉出全部肉塊；也能處理其他附加包的屠體。
- 離合器放下時就有紅石訊號，也會立刻斷開。
- 刮糞板能越過草、地毯、雪層和火把。
- 刮糞板、灑水器、集蛋輸送帶空轉時不算磨損。

### 修正：動物

- 牛、綿羊、山羊、豬、雞、兔現在會計入遊戲的動物數量上限，避免野生動物一直生成、越積越多。已經多出來的不會立刻消失，玩家走遠後才會慢慢減少。
- 重新載入世界後，被吵醒過的動物不再一直睡不著；睡著的動物照樣會被驚醒。
- 動物死亡時掉落挽具、犁和披毯。
- 冷的孵蛋器在區塊未載入時不再倒數。
- 剪過毛的羊駝被牛鈴叫過後，毛會照常長回。
- 停止生長的幼崽從運輸箱放出後會繼續長大。

### 修正：其他

- 乳清倒進飼料槽、飼料袋或自動餵食器時，還回玻璃瓶。
- 觀察手冊的「機器保養」開關補上文字。
- 簡體中文補正漏轉的繁體字。
- 「乳酪塊」改名「乳酪片」；鵝肝醬移到肉品分類。
- 更正圖鑑裡動力攪乳機、紡車、煙燻房、生蛋液的說明。
- 給模組作者：查詢出錯時也帶回 `ref`；註冊只接受腳本送出的事件。見 [API 文件](API.md)。

### 已知限制

- 《森羅物語：廚房》v1.6.10 的石磨仍不認樂牧的牛、羊、山羊。

---

## English

Bug fixes and balance. No new blocks or items and no changed IDs, so 1.2.0 worlds upgrade directly. Back up your world first.

### Changes you will notice

- Cooked poultry feeds by size (it was 8 for all): quail 4, duck 6, goose 7, turkey and turkey breast 7. Cooked buffalo, yak and alpaca stay at 8.
- Sixteen dishes feed more, never less than their ingredients eaten one by one:

| Dish | Was | Now | Dish | Was | Now |
| --- | --- | --- | --- | --- | --- |
| Cheeseburger | 13 | 19 | Jerky Stew | 11 | 12 |
| Goose Rice | 9 | 15 | Turkey Breast Salad | 7 | 11 |
| Turkey Breast Sandwich | 8 | 14 | Herder's Rations | 9 | 11 |
| Turkey Rice | 9 | 13 | Pâté Toast | 8 | 9 |
| Roast Duck Wrap | 8 | 13 | Condensed Milk Toast | 7 | 9 |
| Dulce de Leche Toast | 8 | 13 | Goat Cheese Salad | 7 | 8 |
| Dulce de Leche | 5 | 8 | Berry Yogurt | 5 | 6 |
| Milk Skin Tea | 5 | 6 | Milk Skin | 3 | 4 |

- Egg Custard Mix no longer takes a quail egg directly: craft four quail eggs into one egg first.
- A Vintage Cheese Wheel crafts into 4 slices (was 5), the same as cutting it.
- A hay bale chops into 18 forage (was 12), the same as its nine wheat.
- Removed the vanilla milk bucket → Bucket of Fresh Milk recipe, which gave a free bucket. Use a bucket and 3 bottles of milk.

### New actions

- Sneak and use shears on an animal wearing a blanket to take it off.
- Fresh Milk (from the pasteurizer) cooks as any milk does.

### Fixed: machines and power

- Past 512 blocks of one kind, the oldest silently stopped working. The limit is now 4096; if it is ever reached, the new block plays a low note and stays idle, and the old ones keep running.
- Power blocks destroyed by an explosion or a command no longer keep supplying power.
- Pistons can no longer move machines and other Ranching blocks away from their stored data.
- A carcass cutter broken mid-cut gives the carcass back instead of every cut. It also takes carcasses from other add-ons.
- A clutch that already has a redstone signal when placed cuts the line at once.
- The manure scraper passes over grass, carpets, snow layers and torches.
- Scrapers, sprinklers and egg conveyors no longer wear while they have nothing to do.

### Fixed: animals

- Cows, sheep, goats, pigs, chickens and rabbits now count toward the game's animal cap, so wild animals should not keep piling up. Extra ones already in a world go away gradually, while you are far from them.
- After a world reload, animals that had been woken no longer stay awake for good, and sleeping ones can be startled again.
- Animals drop their harness, plow and blanket when they die.
- A cold incubator no longer counts down while its chunk is unloaded.
- A shorn alpaca called with the cowbell regrows its fleece.
- A baby whose growth was paused grows again once let out of an Animal Crate.

### Fixed: other

- Whey poured into a trough, feed bag or auto feeder gives its glass bottle back.
- The machine upkeep switch in the Observation Journal has its text.
- Leftover Traditional characters in the Simplified Chinese text are converted.
- Guidebook corrections for the powered churn, spinning wheel, smokehouse and Egg Custard Mix; Goose Liver Pâté moved to the Meat group.
- For add-on authors: failed queries now return their `ref`, and registrations are accepted only from scripts. See the [API document](API.md).

### Known limitation

- The millstone of *Kaleidoscope Cookery* v1.6.10 still does not accept Ranching cows, sheep and goats.
