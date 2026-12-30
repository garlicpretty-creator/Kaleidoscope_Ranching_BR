# 森羅物語：樂牧 1.2.1 更新紀錄 / Kaleidoscope Ranching 1.2.1 Changelog

[中文](#中文) · [English](#english)

---

## 中文

修正錯誤、調整數值。沒有新方塊或新物品，ID 不變，1.2.0 的世界可以直接升級。升級前請先備份。

### 會感覺到的改變

- 熟家禽肉的飽食度依體型調整（原本都是 8）：鵪鶉 4、鴨 6、鵝 7、火雞肉與火雞胸 7。熟水牛肉、氂牛肉、羊駝肉仍是 8。
- 16 道料理的飽食度提高，不再低於食材分開吃的總和（奶以生奶計算）：

| 料理 | 原本 | 現在 | 料理 | 原本 | 現在 |
| --- | --- | --- | --- | --- | --- |
| 起司牛肉漢堡 | 13 | 19 | 牛肉乾燉菜 | 11 | 12 |
| 鵝肉飯 | 9 | 15 | 火雞胸沙拉 | 7 | 11 |
| 火雞胸三明治 | 8 | 14 | 牧人乾糧 | 9 | 11 |
| 火雞肉飯 | 9 | 13 | 鵝肝醬吐司 | 8 | 9 |
| 烤鴨捲餅 | 8 | 13 | 煉乳吐司 | 7 | 9 |
| 焦糖醬吐司 | 8 | 13 | 山羊乳酪沙拉 | 7 | 8 |
| 牛奶焦糖醬 | 5 | 8 | 莓果優格 | 5 | 6 |
| 奶皮子奶茶 | 5 | 6 | 奶皮 | 3 | 4 |

- 生蛋液不再直接收鵪鶉蛋：先用 4 顆鵪鶉蛋換 1 顆蛋。
- 陳年乳酪輪在工作台拆成 4 片（原本 5），和用刀切一樣。
- 1 乾草捆鍘成 18 飼草（原本 12），和拆成 9 小麥再鍘一樣。
- 飼槽的配方改成上面 2 根木棍、下面 3 塊木材，不再和船撞在一起。
- 工作台做飼草改成 2 小麥換 1 份（原本 3 換 2），不再和麵包撞在一起。用鍘草機比較划算。
- 打掉乾草架會掉出飼草，不再掉乾草捆和小麥（原本可以刷出乾草）。
- 肥料只對作物有用，不能再拿來催堆肥槽。
- 移除「原版牛奶桶 → 桶裝鮮奶」配方，它會多出一個空桶。桶裝鮮奶用空桶加 3 瓶奶做。

### 新增的操作

- 蹲著拿剪刀點披了披毯的動物，取下披毯。
- 鮮乳做菜時可以當任何一種奶用。
- 裝了鞍的豬，拿剪刀點牠就取下鞍。
- 飼料袋裝乾草類飼料時，可以倒進乾草架。
- 餵種子可以讓小雞等幼禽長得快一點。

### 修正：機器與動力

- 煙燻房和沼氣池的配方寫錯了磚塊的 ID，在生存模式合不出來；現在可以做了。
- 每種方塊放超過 512 個時，最早的會無聲停工。現在上限是 4096；真的滿了，新放的方塊會發出低音且不運作，不影響舊的。
- 動力方塊被炸掉或被指令移除後，不再繼續供電。
- 活塞不能再推動機器和其他樂牧方塊，避免方塊和存的資料分開。
- 屠體分切機切到一半打掉，會還回整隻屠體，不再掉出全部肉塊；也能處理其他附加包的屠體。
- 離合器半秒內就會回應紅石訊號，按鈕也有用；放下時已經有訊號，會立刻斷開。
- 放下第 65 個動力方塊、網路超過上限時，會發出低音並冒煙。
- 刮糞板能越過草、地毯、雪層和火把。
- 刮糞板、灑水器、剪毛站、集蛋輸送帶、照蛋機沒事做時不耗動力，也不算磨損。
- 水車在水面已經流穩的溪流上也會轉。
- 放下水車或風車、替鍋爐加燃料、裝上皮帶、把動物拴上踏車，都會馬上看到效果，不必等 30 秒。
- 集蛋輸送帶、照蛋機旁的第一個容器滿了，會放進下一個。
- 打掉蒸汽鍋爐或煙燻房時，沒燒完的燃料會還你。
- 點過一個皮帶輪後改變主意，不會再讓下一條皮帶裝不上。
- 大型工廠的運算量減少。

### 修正：動物

- 牛、綿羊、山羊、豬、雞、兔現在會計入遊戲的動物數量上限，避免野生動物一直生成、越積越多。已經多出來的不會立刻消失，玩家走遠後才會慢慢減少。
- 重新載入世界後，被吵醒過的動物不再一直睡不著；睡著的動物照樣會被驚醒。
- 動物死亡時掉落挽具、犁和披毯。
- 親手照顧過、擠過奶或裝了裝備的動物不會再自然消失。
- 兩隻都在發情的動物，晚一點才碰面也會交配。
- 已經冒愛心的動物不會再吃掉食物。
- 飼槽、水槽等設施旁超過 32 隻動物時，每一隻都會輪到，不再總是同樣幾隻挨餓。
- 牧鈴或牧笛召集時，動物不會中途躺下睡覺。
- 拿牧笛點拴畜樁只會設定集合點，不會解開拴著的動物。
- 水牛走在土徑和耕地上也能犁地；山羊從高處落下和原版一樣傷得較輕。
- 冷的孵化器在區塊未載入時不再倒數。
- 剪過毛的羊駝被牧鈴叫過後，毛會照常長回。
- 停止生長的幼崽從運畜籠放出後會繼續長大。

### 修正：畜欄設施

- 只靠草場界樁養的畜欄也會檢查清潔，動物可以滿足四項需求。
- 清掉糞便後，當天就算乾淨，不必等到隔天。
- 打掉飼槽時，會掉出等量的同類飼料（例如蔬菜類掉廚餘，混合飼料多半掉顆粒）。
- 堆肥槽發酵完看得出來；完成後打掉，掉的是肥料。
- 孵化器有蛋殼時先拿蛋殼；要空手才會取回還沒孵的蛋，不會再一次全部拿出來。
- 廚餘桶會還回瓶子、碗和角杯。
- 空的飼料袋會裝你身上最多的那類飼料。
- 畜欄門的上半部會朝向正確的方向。
- 乳清倒進飼槽、飼料袋或自動餵食器時，還回玻璃瓶。

### 修正：外觀與音效

- 風車每片帆、水車每片槳都接上了支架；灑水器、剪毛站、鞣製槽和各種齒輪轉動不再跳格。
- 皮帶輪、鍋爐飛輪和動力紡紗機的輪子改成圓的；修正多處零件閃爍。
- 鍋爐和煙燻房燒著火時會持續冒煙；沼氣池運作時看得到冒氣。
- 自動飲水器和水槽一眼分得出來。
- 重畫容易認錯的圖示：鮮乳、肉餡餡餅、奶油酥餅、穀物糕、鵪鶉蛋、耳標、鵝肝醬吐司、煉乳吐司。
- 治癒動物、餵奶瓶、替綿羊和地毯染色都有聲音。

### 修正：其他

- 開啟「解鎖配方」的世界，拿到材料就能在配方書看到樂牧的配方；原本多數配方要先擁有成品才會出現。
- 觀察手冊的「機器保養」開關補上文字。
- 簡體中文補正漏轉的繁體字。
- 「乳酪塊」改名「乳酪片」；生的部位肉「牛排」改名「生牛排」，不再和原版的牛排同名；鵝肝醬移到肉品分類。
- 觀察手冊看家禽時，改寫牠怎麼靠受精蛋繁殖，不再說「先把牠照顧好」。
- 圖鑑：寫明每一類飼料有哪些東西、原版桶子擠的奶不能加工，補齊鵪鶉、火雞、羊駝，方塊和物品改用遊戲裡的名字，更正幾處寫錯的說明，並照這版的新規則更新。
- 簡體中文裡的原版物品改用簡中版遊戲的名稱（炼药锅、甜浆果、拴绳等）；奶油改叫「黄油」，不再和「淡奶油」混在一起。
- 給模組作者：查詢出錯時也帶回 `ref`；註冊只接受腳本送出的事件。見 [API 文件](API.md)。

### 已知限制

- 《森羅物語：廚房》v1.6.10 的石磨仍不認樂牧的牛、羊、山羊。

---

## English

Bug fixes and balance. No new blocks or items and no changed IDs, so 1.2.0 worlds upgrade directly. Back up your world first.

### Changes you will notice

- Cooked poultry feeds by size (it was 8 for all): quail 4, duck 6, goose 7, turkey and turkey breast 7. Cooked buffalo, yak and alpaca stay at 8.
- Sixteen dishes feed more, never less than their ingredients eaten one by one (counting raw milk):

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
- The Feed Trough is now crafted from 2 sticks above 3 planks, so it no longer clashes with boats.
- Forage made by hand is now 2 wheat for 1 (was 3 for 2), so it no longer clashes with bread. The Chaff Cutter gives more.
- A broken Hay Rack drops forage instead of hay bales and wheat, which could be used to duplicate hay.
- Fertilizer works only on crops, so it no longer finishes a Compost Bin.
- Removed the vanilla milk bucket → Bucket of Fresh Milk recipe, which gave a free bucket. Use a bucket and 3 bottles of milk.

### New actions

- Sneak and use shears on an animal wearing a blanket to take it off.
- Fresh Milk (from the pasteurizer) cooks as any milk does.
- Use shears on a saddled pig to take the saddle off.
- A Feed Bag of grass feed can fill a Hay Rack.
- Feeding seeds to chicks and other baby birds helps them grow a little faster.

### Fixed: machines and power

- The Smokehouse and the Biogas Digester named a brick block that does not exist, so they could not be crafted in survival. Now they can.
- Past 512 blocks of one kind, the oldest silently stopped working. The limit is now 4096; if it is ever reached, the new block plays a low note and stays idle, and the old ones keep running.
- Power blocks destroyed by an explosion or a command no longer keep supplying power.
- Pistons can no longer move machines and other Ranching blocks away from their stored data.
- A carcass cutter broken mid-cut gives the carcass back instead of every cut. It also takes carcasses from other add-ons.
- A clutch answers redstone within half a second, so buttons work too; one placed with a signal already on it cuts the line at once.
- When the 65th power block overloads a network, it plays a low note and smokes.
- The manure scraper passes over grass, carpets, snow layers and torches.
- Manure scrapers, sprinklers, shearing stations, egg conveyors and egg sorters take no power and do not wear while they have nothing to do.
- A water wheel also turns over a stream that has settled.
- Placing a water wheel or windmill, fuelling a boiler, fitting a belt or tying a treadmill animal shows its effect at once instead of up to 30 seconds later.
- Egg conveyors and egg sorters go on to the next container when the first is full.
- A broken steam boiler or smokehouse gives its unburnt fuel back.
- A belt started at one pulley and forgotten no longer makes the next belt fail.
- Large factories take less work to run.

### Fixed: animals

- Cows, sheep, goats, pigs, chickens and rabbits now count toward the game's animal cap, so wild animals should not keep piling up. Extra ones already in a world go away gradually, while you are far from them.
- After a world reload, animals that had been woken no longer stay awake for good, and sleeping ones can be startled again.
- Animals drop their harness, plow and blanket when they die.
- Animals you have cared for by hand, milked or put gear on never despawn.
- Two animals in love that meet a little later still mate.
- An animal already in love takes no more food.
- With more than 32 animals around a trough or another facility, every one gets its turn instead of the same few going hungry.
- Animals no longer lie down in the middle of a cowbell call or a herding horn drive.
- Using the herding horn on a hitching post only sets the rally point and leaves tied animals tied.
- The plow works from dirt paths and farmland too, and goats take less fall damage, as in vanilla.
- A cold incubator no longer counts down while its chunk is unloaded.
- A shorn alpaca called with the cowbell regrows its fleece.
- A baby whose growth was paused grows again once let out of an Animal Crate.

### Fixed: pens and facilities

- A pen fed only by a Pasture Post is checked for manure too, so its animals can meet all four needs.
- A pen you clear of manure counts as clean the same day, not the next.
- A broken Feed Trough drops as much feed of the same class (food scraps for vegetables, mostly pellets for mixed feed).
- A finished Compost Bin looks finished, and gives fertilizer when broken.
- An Incubator gives its eggshells first, and unhatched eggs only to an empty hand, instead of everything at once.
- The Food Scrap Bin hands back bottles, bowls and horn cups.
- An empty Feed Bag takes the class of feed you carry most of.
- The upper half of a pen gate faces the right way.
- Whey poured into a trough, feed bag or auto feeder gives its glass bottle back.

### Fixed: look and sound

- Every windmill sail and water wheel paddle is attached, and the sprinkler, shearing station, tanning vat and machine gears turn without jumping back.
- The belt pulley, boiler flywheel and powered spinning wheel are round, and several flickering parts are fixed.
- Boilers and smokehouses keep smoking while their fire burns, and a working biogas digester visibly steams.
- The Auto Waterer no longer looks like a Water Trough.
- Look-alike icons redrawn: Fresh Milk, Empanada, Butter Shortbread, Grain Cake, quail egg, ear tag, Pâté Toast and Condensed Milk Toast.
- Curing an animal, bottle feeding, and dyeing a sheep or a rug make a sound.

### Fixed: other

- With recipe unlocking on, the recipe book shows Ranching recipes once you hold an ingredient. Most used to appear only after you already owned the result.
- The machine upkeep switch in the Observation Journal has its text.
- Leftover Traditional characters in the Simplified Chinese text are converted.
- Goose Liver Pâté moved to the Meat group. The raw cut called 牛排 in Chinese is now 生牛排, so it no longer shares vanilla Steak's name.
- For poultry, the Observation Journal tells how they breed through eggs instead of asking you to care for them first.
- Guidebook: lists what counts as each class of feed, says milk from a plain bucket cannot be processed, covers quail, turkeys and alpacas everywhere, uses in-game names, corrects a few wrong lines, and follows this version's new rules.
- Simplified Chinese calls vanilla items what the game itself does, and no longer mixes up butter and cream.
- For add-on authors: failed queries now return their `ref`, and registrations are accepted only from scripts. See the [API document](API.md).

### Known limitation

- The millstone of *Kaleidoscope Cookery* v1.6.10 still does not accept Ranching cows, sheep and goats.
