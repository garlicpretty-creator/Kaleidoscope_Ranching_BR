# 森羅物語：樂牧 1.2.1 更新紀錄 / Kaleidoscope Ranching 1.2.1 Changelog

[中文](#中文) · [English](#english)

---

## 中文

修正錯誤、調整數值。沒有新方塊或新物品，ID 不變，1.2.0 的世界可以直接升級。升級前請先備份。

### 最重要的修正

這些問題 1.2.0 都有。

- 動物睡過第一晚後就再也走不動。現在會正常走動；世界裡已經僵住的動物，載入後也會恢復。
- 在原有的世界加裝樂牧後，你養的牛、羊、豬、雞、兔走遠再回來就消失。現在加裝時世界裡已有的這些動物都會留下。先前已經消失的找不回來。
- 野生動物越積越多。現在由遊戲自己生成樂牧的動物，會計入動物數量上限，野外的數量和原版差不多。已經多出來的不會再增加，但不會立刻消失。
- 水牛和氂牛會永久卡在圍欄角落，走不到遠一點的飼槽和水槽，也不跟著食物走。現在不會了；已經卡住的，更新後會自己走出來。
- 搖過牧鈴的動物，之後不再跟著食物走。現在會跟；受影響的動物載入後也會恢復。
- 潤滑油和機器清潔刷點機器沒有反應，現在有用了。

### 會感覺到的改變

- 最低遊戲版本改成 1.26.20：更舊的版本跑不了樂牧的腳本。
- 仍然需要《森羅物語：廚房》，但遊戲不會再自動帶入它，請自己啟用。這樣廚房 v1.6.10 不會再被當成「缺少依賴」。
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
- 拴畜樁、擠奶架、多欄擠奶架、風車、剪毛站、踏車的配方把橡木柵欄換成木材，哪種樹的木材都可以。
- 打掉乾草架會掉出飼草，不再掉乾草捆和小麥（原本可以刷出乾草）。
- 肥料只對作物有用，不能再拿來催堆肥槽。
- 移除「原版牛奶桶 → 桶裝鮮奶」配方，它會多出一個空桶。桶裝鮮奶用空桶加 3 瓶奶做。

### 新增的操作

- 蹲著拿剪刀點披了披毯的動物，取下披毯。
- 鮮乳做菜時可以當任何一種奶用。
- 裝了鞍的豬，拿剪刀點牠就取下鞍。
- 飼料袋裝乾草類飼料時，可以倒進乾草架。
- 餵種子可以讓小雞等幼禽長得快一點。
- 草場界樁有配方了：1 份牧草種子加 2 塊木材。原本生存模式拿不到。
- 鮮乳可以做桶裝鮮奶；任何顏色的羊毛都能做毛刷；鍘草機也能切茂密青草和蕨。
- 拿廚房的菜刀殺豬會掉油脂，和廚房手冊寫的一樣。

### 修正：機器與動力

- 煙燻房和沼氣池的配方寫錯了磚塊的 ID，在生存模式合不出來；現在可以做了。
- 每種方塊放超過 512 個時，最早的會無聲停工。現在上限是 4096；真的滿了，新放的方塊會發出低音且不運作，不影響舊的。
- 動力方塊被炸掉或被指令移除後，不再繼續供電。
- 活塞不能再推動機器和其他樂牧方塊，避免方塊和存的資料分開；苜蓿和糞便會像小麥一樣被推掉並掉落。
- 傳動軸、齒輪箱、管子和機器可以直接點著另一台機器或傳動方塊放上去；本身點了有作用的方塊除外（例如鍋爐、皮帶輪）。
- 積灰或動力不足的機器只照比例變慢。原本一次就完成的加工，積灰時會掉到一半速度，而不是四分之三。
- 使用方塊的同一瞬間方塊被破壞或炸掉，手上的東西不會再消失。
- 剪毛站離玩家很遠時，不會再每一輪都從同一隻羊身上剪出毛。
- 屠體分切機切到一半打掉，會還回整隻屠體，不再掉出全部肉塊；也能處理其他附加包的屠體。
- 離合器半秒內就會回應紅石訊號，按鈕、紅石火把、日光偵測器和隔著方塊傳來的訊號也有用；放下時已經有訊號，會立刻斷開。
- 放下第 65 個動力方塊、網路超過上限時，會發出低音並冒煙。
- 刮糞板能越過草、地毯、雪層和火把。
- 蒸汽鍋爐沒有水時加燃料，會嘶一聲冒小煙，不再像點著了火。
- 刮糞板、灑水器、剪毛站、集蛋輸送帶、照蛋機沒事做時不耗動力，也不算磨損。
- 水車在水面已經流穩的溪流上也會轉。
- 放下水車或風車、替鍋爐加燃料、裝上皮帶、把動物拴上踏車，都會馬上看到效果，不必等 30 秒。
- 集蛋輸送帶、照蛋機旁的第一個容器滿了，會放進下一個。
- 打掉蒸汽鍋爐或煙燻房時，沒燒完的燃料會還你。
- 點過一個皮帶輪後改變主意，不會再讓下一條皮帶裝不上。
- 大型工廠的運算量減少。

### 修正：動物

- 用原版生成蛋放出的動物、村莊圍欄裡的動物，走遠後不會再消失。
- 馴服的狼用牧笛可以變成牧羊犬了，原本一直做不到。牠只聽馴服牠的人；更新前馴服的狼，歸第一個拿牧笛點牠的人。
- 雞、鴨、鵝、鵪鶉、火雞從高處落下不會受傷。
- 搖牧鈴時，17 到 32 格外的動物也會走過來；原本牠們會站在原地不動。
- 用套索牽過的動物，走遠後不會再消失。
- 更新前餵過、摸過、刷過或擠過奶的動物，載入後會留下來，不再自然消失。
- 牧鈴召集時剪了羊駝的毛，召集會照常結束。
- 你離開兩天以上再回來，照顧得好的動物不會再因此生病。
- 拿原版桶子點生病的牛和山羊，不再擠得出奶。
- 你在早上前走遠、但區塊仍載入時，睡著的動物也會醒來。
- 拴畜樁、擠奶架、多欄擠奶架、踏車上面放木桶或其他完整方塊時，拴著的動物不會再掙脫；被打到或旁邊爆炸也不會。
- 牽繩最遠 10 格（圖鑑原本寫 12 格）。用拴畜樁時，太遠的動物會繼續由你牽著，不影響其他動物。
- 氂牛第一次使用馱袋就能裝上，不必點兩次。
- 山羊自己跳下來、沒有受傷時，不再扣好感度，也不會吵醒牠。
- 動物還沒吃東西時先撫摸或刷毛，牠還是會走去飼槽。
- 重新載入世界後，被吵醒過的動物不再一直睡不著；睡著的動物照樣會被驚醒。
- 動物死亡時掉落挽具、犁和披毯。
- 親手照顧過、擠過奶或裝了裝備的動物不會再自然消失。
- 兩隻都在發情的動物，晚一點才碰面也會交配。
- 已經冒愛心的動物不會再吃掉食物。
- 飼槽、水槽等設施旁超過 32 隻動物時，每一隻都會輪到，不再總是同樣幾隻挨餓。
- 牧鈴或牧笛召集時，動物不會中途躺下睡覺。
- 拿牧笛點拴畜樁只會設定集合點，不會解開拴著的動物。
- 水牛走在土徑和耕地上也能犁地；山羊從高處落下和原版一樣傷得較輕。
- 點動物的瞬間切換手上物品，不會再弄丟別的物品；一個運畜籠不會再同時收走兩隻動物；兩個人同時剪一隻羊只掉一份毛。
- 生病的動物在玩家附近會低聲叫，頭上冒黑煙。
- 睡床到天亮也聽得到公雞啼叫。
- 當天照料過的動物，再摸一次不會生氣；再刷也不會消耗毛刷。
- 火雞開屏或鵪鶉沙浴到一半時你走遠了，牠之後還會再做這些動作。
- 豬旁邊 4 格內要有原木才拱得出松露，南瓜和西瓜的莖不再算數。
- 冷的孵化器在區塊未載入時不再倒數。
- 剪過毛的羊駝被牧鈴叫過後，毛會照常長回。
- 停止生長的幼崽從運畜籠放出後會繼續長大。

### 修正：畜欄設施

- 幼獸飲水槽在載入範圍邊緣時，不再白白耗掉奶。
- 只靠草場界樁養的畜欄也會檢查清潔，動物可以滿足四項需求。
- 清掉糞便後，當天就算乾淨，不必等到隔天。
- 打掉飼槽時，會掉出等量的同類飼料（例如蔬菜類掉廚餘，混合飼料多半掉顆粒）。
- 堆肥槽發酵完看得出來；完成後打掉，掉的是肥料。
- 孵化器有蛋殼時先拿蛋殼；要空手才會取回還沒孵的蛋，不會再一次全部拿出來。
- 廚餘桶會還回瓶子、碗和角杯，原版的湯、燉菜和蜂蜜瓶也一樣。
- 空的飼料袋會裝你身上最多的那類飼料。
- 畜欄門的上半部會朝向正確的方向。
- 畜欄門開關有聲音；被炸掉一半時，另一半不會再留在原地。
- 飼槽和水槽看得出剩多少；鹽磚會越舔越小。
- 水槽已滿時不會再倒掉整桶水。
- 草場界樁的範圍還沒全部載入時會晚一點再數草，不會讓動物餓一整天。
- 肥料對廚房的作物有用了（番茄、辣椒、生菜、茶樹、稻米）；用在豬籠草作物上會連上半部一起長，上方沒有空間時不會消耗。
- 肥料可以催熟只差一階段的地獄疙瘩和可可豆，也不會再浪費在仙人掌、甘蔗和已經成熟的甜莓灌木叢上。
- 打掉氂牛的糞便後，別的動物在同一格留下的糞便不會再變成乾氂牛糞。
- 乳清倒進飼槽、飼料袋或自動餵食器時，還回玻璃瓶。

### 修正：外觀與音效

- 風車每片帆、水車每片槳都接上了支架；灑水器、剪毛站、鞣製槽和各種齒輪轉動不再跳格。
- 皮帶輪、鍋爐飛輪和動力紡紗機的輪子改成圓的；修正多處零件閃爍。
- 小綿羊和小羊駝不再套著成年的羊毛，臉看得見了。
- 鵝和火雞睡覺時會把頭轉到背上，不再像沒有頭；牛、水牛、氂牛睡覺時尾巴不再陷進身體；兔子的耳朵改為向後。
- 鵪鶉和剪過毛的綿羊，頭和身體接起來了；動物吃草時，頭會低到草邊；家禽拍翅膀不再插進身體。
- 輸料管東西向的接頭不再接反；鍋爐的壓力錶看得到指針；離合器的拉桿和握把接在一起。
- 修正殺菌槽視窗、風車的帆、機器火焰、小鵝的嘴等薄零件的貼圖錯位。
- 開啟「絢麗視覺」（Vibrant Visuals）時，白色地毯、掛架上的屠體和牛奶不再像金屬，機器的火焰會發光。
- 鍋爐和煙燻房燒著火時會持續冒煙；沼氣池發酵、沼氣機運轉時持續冒氣；灑水器澆水時看得到水珠。
- 熟成架上了乳酪再點營火也會冒煙；自動熟成庫煙燻時看得到煙；冰的優格、起司蛋糕和奶酒不再冒熱氣。
- 自動飲水器和水槽一眼分得出來；水槽改成石塊外觀；田裡的苜蓿重新繪製，成熟時開紫花；放下的陳年乳酪輪改成黑色外皮。
- 重畫容易認錯的圖示：鮮乳、肉餡餡餅、奶油酥餅、穀物糕、鵪鶉蛋、耳標、鵝肝醬吐司、煉乳吐司、火雞蛋、熟火雞胸、絨線、齒輪箱、傳動軸、刮糞板、熱可可牛奶、紅燒獅子頭、氂牛肉燉菜、起司蛋糕、煙燻乳酪輪。
- 把羊毛、紗線、生皮、乳酪放進加工設備，不再發出舀水聲。
- 動物用自己的聲調回應牧鈴、撫摸和拒絕，一大群也不會同時大叫；腳步聲變小，和原版相近。
- 雛鳥孵化、治癒動物、餵奶瓶、替綿羊和地毯染色、騎豬加速都有聲音；牧羊犬沒趕完動物時不再發出成功的叫聲。

### 修正：其他

- 開啟「解鎖配方」的世界，拿到材料就能在配方書看到樂牧的配方；原本多數配方要先擁有成品才會出現。
- 觀察手冊的「機器保養」開關補上文字。
- 簡體中文補正漏轉的繁體字。
- 「乳酪塊」改名「乳酪片」；生的部位肉「牛排」改名「生牛排」，不再和原版的牛排同名；鵝肝醬移到肉品分類。
- 觀察手冊看家禽時，改寫牠怎麼靠受精蛋繁殖，不再說「先把牠照顧好」。
- 圖鑑：寫明每一類飼料有哪些東西、原版桶子擠的奶不能加工，補齊鵪鶉、火雞、羊駝，方塊和物品改用遊戲裡的名字，更正幾處寫錯的說明，並照這版的新規則更新。
- 圖鑑補上許多材料的用途，並寫明加工奶類時玻璃瓶會用掉。
- 創造模式打草不再掉苜蓿種子。
- 簡體中文裡的原版物品改用簡中版遊戲的名稱（炼药锅、甜浆果、拴绳等）；奶油改叫「黄油」，不再和「淡奶油」混在一起。
- 給模組作者：查詢出錯時也帶回 `ref`；註冊只接受腳本送出的事件；API 範例包載入時不再有錯誤訊息。見 [API 文件](API.md)。

### 已知限制

- 《森羅物語：廚房》v1.6.10 的石磨仍不認樂牧的牛、羊、山羊。
- 如果另一個附加包也改了原版牛、羊、豬、雞、兔的生成規則，野生動物仍可能變多。
- 更新前就換成樂牧版本、但從沒餵過或照顧過的動物，走遠後仍可能消失。更新後用牽繩牽一下或刷一次毛，牠們就會留下。
- 用 `/summon` 叫出的原版動物，沒有取名又不在圍欄旁時，走遠後可能消失。

---

## English

Bug fixes and balance. No new blocks or items and no changed IDs, so 1.2.0 worlds upgrade directly. Back up your world first.

### The most important fixes

All of these are in 1.2.0.

- After its first night an animal could never walk again. Now they walk, and animals already frozen in your world recover when they load.
- After adding Ranching to an existing world, the cows, sheep, goats, pigs, chickens and rabbits you kept vanished once you went away. Now all of these already in the world stay. Animals already lost do not come back.
- Wild animals kept piling up. The game now spawns Ranching's animals itself, so they count toward its animal cap and the wild numbers are about the same as in vanilla. Extra ones already in a world stop growing in number, but do not vanish at once.
- Buffalo and yaks got stuck in fence corners for good: they could not walk to a trough farther off or follow food. They no longer do, and those already stuck walk out by themselves.
- Animals called with the cowbell no longer followed food afterwards. Now they do, and affected animals recover when they load.
- Machine Oil and the Machine Brush did nothing on machines. Now they work.

### Changes you will notice

- The minimum game version is now 1.26.20; Ranching's scripts cannot run on older ones.
- Kaleidoscope Cookery is still required, but the game no longer adds it for you: enable it yourself. This way Cookery v1.6.10 is no longer reported as a missing dependency.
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
- The Hitching Post, Milking Rack, Milking Stall, Windmill, Shearing Station and Treadmill are made with planks of any wood instead of oak fences.
- A broken Hay Rack drops forage instead of hay bales and wheat, which could be used to duplicate hay.
- Fertilizer works only on crops, so it no longer finishes a Compost Bin.
- Removed the vanilla milk bucket → Bucket of Fresh Milk recipe, which gave a free bucket. Use a bucket and 3 bottles of milk.

### New actions

- Sneak and use shears on an animal wearing a blanket to take it off.
- Fresh Milk (from the pasteurizer) cooks as any milk does.
- Use shears on a saddled pig to take the saddle off.
- A Feed Bag of grass feed can fill a Hay Rack.
- Feeding seeds to chicks and other baby birds helps them grow a little faster.
- The Pasture Post has a recipe at last: 1 Pasture Seed and 2 planks. It could not be made in survival before.
- Fresh Milk fills a Bucket of Fresh Milk, wool of any color makes a Grooming Brush, and the Chaff Cutter also cuts tall grass and ferns.
- A pig killed with a Cookery kitchen knife drops Oil, as Cookery's guidebook says.

### Fixed: machines and power

- The Smokehouse and the Biogas Digester named a brick block that does not exist, so they could not be crafted in survival. Now they can.
- Past 512 blocks of one kind, the oldest silently stopped working. The limit is now 4096; if it is ever reached, the new block plays a low note and stays idle, and the old ones keep running.
- Power blocks destroyed by an explosion or a command no longer keep supplying power.
- Pistons can no longer move machines and other Ranching blocks away from their stored data. Alfalfa and manure piles break and drop, as wheat does.
- Shafts, gearboxes, pipes and machines can be placed right against another machine or power part, except one that does something itself when used, such as a boiler or a belt pulley.
- A dusty machine, or one short of power, slows only by its share. Work done in a single pass used to drop to half speed when dusty instead of three quarters.
- When a block is broken or blown up at the very moment you use it, what you hold is no longer lost.
- A shearing station far from every player no longer takes wool from the same sheep on every pass.
- A carcass cutter broken mid-cut gives the carcass back instead of every cut. It also takes carcasses from other add-ons.
- A clutch answers redstone within half a second, so buttons work too, and so do redstone torches, daylight detectors and signals through a block; one placed with a signal already on it cuts the line at once.
- When the 65th power block overloads a network, it plays a low note and smokes.
- The manure scraper passes over grass, carpets, snow layers and torches.
- Fuelling a steam boiler that has no water fizzles instead of looking lit.
- Manure scrapers, sprinklers, shearing stations, egg conveyors and egg sorters take no power and do not wear while they have nothing to do.
- A water wheel also turns over a stream that has settled.
- Placing a water wheel or windmill, fuelling a boiler, fitting a belt or tying a treadmill animal shows its effect at once instead of up to 30 seconds later.
- Egg conveyors and egg sorters go on to the next container when the first is full.
- A broken steam boiler or smokehouse gives its unburnt fuel back.
- A belt started at one pulley and forgotten no longer makes the next belt fail.
- Large factories take less work to run.

### Fixed: animals

- Animals from vanilla spawn eggs and those in village pens no longer vanish when you go away.
- A wolf you tamed can become a sheepdog with the Herding Horn; it never worked before. It obeys only its tamer. A wolf tamed before this version goes to the first player who uses the horn on it.
- Chickens, ducks, geese, quails and turkeys take no fall damage.
- Animals 17 to 32 blocks away come to the cowbell too; they used to stand still.
- Animals caught with the Lasso no longer vanish when you go away.
- Animals you fed, petted, brushed or milked before this update are kept once they load, and no longer vanish.
- Shearing an alpaca during a cowbell call no longer makes the call go on after its minute.
- Well-kept animals no longer fall ill because you were away for two days or more.
- A plain bucket no longer milks a sick cow or goat.
- Animals you left asleep wake up in the morning even if you are far away and their land stays loaded.
- Animals tied to a Hitching Post, Milking Rack, Milking Stall or Treadmill stay tied with a barrel or another full block on top, and when the post is hit or something explodes beside it.
- Leads reach 10 blocks (the guidebook said 12). A Hitching Post leaves animals farther away on your lead and still ties the others.
- A Pack Bag goes on a yak at the first use, not the second.
- Goats no longer lose affection or wake up from their own harmless jumps.
- Petting or brushing an animal before it has eaten no longer stops it from walking to the trough.
- After a world reload, animals that had been woken no longer stay awake for good, and sleeping ones can be startled again.
- Animals drop their harness, plow and blanket when they die.
- Animals you have cared for by hand, milked or put gear on never despawn.
- Two animals in love that meet a little later still mate.
- An animal already in love takes no more food.
- With more than 32 animals around a trough or another facility, every one gets its turn instead of the same few going hungry.
- Animals no longer lie down in the middle of a cowbell call or a herding horn drive.
- Using the herding horn on a hitching post only sets the rally point and leaves tied animals tied.
- The plow works from dirt paths and farmland too, and goats take less fall damage, as in vanilla.
- Switching items just as you click an animal no longer loses another item, one Animal Crate no longer takes two animals at once, and two players shearing one sheep get one fleece.
- A sick animal near you calls low and shows dark puffs over its head.
- You hear the roosters even if you sleep through the night.
- Petting an animal already groomed today no longer makes it angry, and brushing it again does not wear the brush.
- A turkey or quail you walked away from while it was displaying or dust-bathing does so again later.
- Pigs dig up truffles only with a log within 4 blocks; pumpkin and melon stems no longer count.
- A cold incubator no longer counts down while its chunk is unloaded.
- A shorn alpaca called with the cowbell regrows its fleece.
- A baby whose growth was paused grows again once let out of an Animal Crate.

### Fixed: pens and facilities

- A Nursing Trough at the edge of the loaded area no longer wastes milk.
- A pen fed only by a Pasture Post is checked for manure too, so its animals can meet all four needs.
- A pen you clear of manure counts as clean the same day, not the next.
- A broken Feed Trough drops as much feed of the same class (food scraps for vegetables, mostly pellets for mixed feed).
- A finished Compost Bin looks finished, and gives fertilizer when broken.
- An Incubator gives its eggshells first, and unhatched eggs only to an empty hand, instead of everything at once.
- The Food Scrap Bin hands back bottles, bowls and horn cups, also from vanilla soups, stews and honey bottles.
- An empty Feed Bag takes the class of feed you carry most of.
- The upper half of a pen gate faces the right way.
- The pen gate is heard opening and closing, and blowing up one half no longer leaves the other.
- Troughs and water troughs show how much is left, and a salt lick wears down as it is used.
- A full water trough no longer wastes a water bucket.
- A Pasture Post whose area is not fully loaded waits to count its grass, instead of leaving the herd unfed all day.
- Fertilizer works on Cookery's crops (tomato, chili, lettuce, tea, rice). A pitcher crop grows its upper half too, and none is used if there is no room above.
- Fertilizer finishes nether wart and cocoa one stage from ripe, and is no longer wasted on cactus, sugar cane or a ripe sweet berry bush.
- Manure dropped where a yak's pile was broken no longer turns into dried yak dung.
- Whey poured into a trough, feed bag or auto feeder gives its glass bottle back.

### Fixed: look and sound

- Every windmill sail and water wheel paddle is attached, and the sprinkler, shearing station, tanning vat and machine gears turn without jumping back.
- The belt pulley, boiler flywheel and powered spinning wheel are round, and several flickering parts are fixed.
- Lambs and baby alpacas no longer wear the adult's fleece, so their faces show.
- Sleeping geese and turkeys rest their heads on their backs instead of looking headless, sleeping cattle no longer sink their tails into their bodies, and rabbits lean their ears back.
- The heads of quail and shorn sheep are joined to their bodies, grazing animals bring their heads down near the grass, and poultry wings no longer swing through the body.
- Feed pipes running east-west point toward what they join, the boiler's pressure needle is visible, and the clutch lever is joined to its knob.
- Fixed shifted textures on thin parts: the Pasteurizer's window, windmill sails, machine flames, the gosling's bill and more.
- With Vibrant Visuals on, white rugs, hanging carcasses and milk no longer look like metal, and machine flames glow.
- Boilers and smokehouses keep smoking while their fire burns, a working biogas digester steams and the biogas engine smokes, and the sprinkler visibly sprays water.
- An aging rack smokes even if the campfire is lit later, an aging cellar shows its smoke, and cold yogurt, cheesecake and milk wine no longer steam.
- The Auto Waterer no longer looks like a Water Trough, which now looks like stone. Alfalfa in the field is redrawn with purple flowers when ripe, and a placed Vintage Cheese Wheel has a black rind.
- Look-alike icons redrawn: Fresh Milk, Empanada, Butter Shortbread, Grain Cake, quail egg, ear tag, Pâté Toast, Condensed Milk Toast, turkey egg, Cooked Turkey Breast, Fine Yarn, Gearbox, Shaft, Manure Scraper, Hot Cocoa, Braised Lion's Head Meatballs, Yak Meat Stew, Cheesecake and Smoked Cheese Wheel.
- Loading wool, yarn, hides or cheese into a station no longer sounds like scooping water.
- Animals answer the cowbell, petting and refusals in their own voice, a big herd answers one after another, and footsteps are as quiet as in vanilla.
- Hatching, curing an animal, bottle feeding, dyeing a sheep or a rug and boosting a ridden pig make a sound. A sheepdog that runs out of time no longer barks as if the herd were in.

### Fixed: other

- With recipe unlocking on, the recipe book shows Ranching recipes once you hold an ingredient. Most used to appear only after you already owned the result.
- The machine upkeep switch in the Observation Journal has its text.
- Leftover Traditional characters in the Simplified Chinese text are converted.
- Goose Liver Pâté moved to the Meat group. The raw cut called 牛排 in Chinese is now 生牛排, so it no longer shares vanilla Steak's name.
- For poultry, the Observation Journal tells how they breed through eggs instead of asking you to care for them first.
- Guidebook: lists what counts as each class of feed, says milk from a plain bucket cannot be processed, covers quail, turkeys and alpacas everywhere, uses in-game names, corrects a few wrong lines, and follows this version's new rules.
- The guidebook lists many missing uses of ingredients and says that milk bottles are used up in processing.
- Breaking grass in creative no longer drops alfalfa seeds.
- Simplified Chinese calls vanilla items what the game itself does, and no longer mixes up butter and cream.
- For add-on authors: failed queries now return their `ref`, registrations are accepted only from scripts, and the API example pack loads without errors. See the [API document](API.md).

### Known limitations

- The millstone of *Kaleidoscope Cookery* v1.6.10 still does not accept Ranching cows, sheep and goats.
- If another add-on also changes the spawn rules of vanilla cows, sheep, goats, pigs, chickens or rabbits, wild animals may still pile up.
- Animals that became Ranching ones before this update, and that you never fed or cared for, may still vanish when you go away. Lead or brush each one once after updating and it stays.
- Vanilla animals made with `/summon` may vanish when you go away, unless they are named or stand near a fence.
