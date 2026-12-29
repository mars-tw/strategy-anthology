/* =========================================================================
 * heroes.js — 英雄資料層與抽卡系統（塔防英雄擴充）
 *
 * 英雄是「會在地圖上自主跑動打怪、自我升級」的單位，與固定砲塔不同。
 * 透過抽卡取得，可上場。
 * 逐格動作、頭像和立繪分別在 assets/stage 的 c、face 和 hero 目錄。
 * ========================================================================= */

function heroPortrait(id) { return "assets/stage/face/" + id + ".webp"; }

// 英雄稀有度（抽卡權重；越稀有越強）
const HERO_RARITY = {
  common:    { label: "普通", stars: 1, weight: 55, color: "#9aa5b1", glow: "rgba(154,165,177,.5)" },
  rare:      { label: "稀有", stars: 2, weight: 30, color: "#3b82f6", glow: "rgba(59,130,246,.6)" },
  epic:      { label: "史詩", stars: 3, weight: 12, color: "#a855f7", glow: "rgba(168,85,247,.75)" },
  legendary: { label: "傳說", stars: 4, weight: 3,  color: "#f59e0b", glow: "rgba(245,158,11,.9)" },
};

/* 英雄定義
 *   element  火/冰/雷/物理（沿用塔的元素克制）
 *   atk      基礎攻擊（英雄不會被打，所以沒有生命）；speed 移動速度(px/s)；range 攻擊射程(px)；atkRate 每秒攻擊
 *   role     近戰 melee / 遠程 ranged（影響站位與射程）
 */
const HEROES = {
  knight:  { id: "knight",  name: "聖騎士", rarity: "rare", element: "physical", role: "melee",
             atk: 18, speed: 70, range: 40, atkRate: 1.2, color: "#3b82f6",
             desc: "站最前面，近身砍。" },
  archer:  { id: "archer",  name: "遊俠",   rarity: "common", element: "physical", role: "ranged",
             atk: 14, speed: 80, range: 120, atkRate: 1.6, color: "#84cc16",
             desc: "射得快，邊退邊打，不讓怪靠近。" },
  mage:    { id: "mage",    name: "大法師", rarity: "epic", element: "fire", role: "ranged",
             atk: 28, speed: 60, range: 110, atkRate: 0.9, color: "#f97316",
             desc: "丟火球，一炸就是一小圈。", splash: 35 },
  iceMage: { id: "iceMage", name: "冰霜法師", rarity: "rare", element: "ice", role: "ranged",
             atk: 16, speed: 60, range: 110, atkRate: 1.1, color: "#38bdf8",
             desc: "被她打中的怪會變慢。", slow: 0.4 },
  valkyrie:{ id: "valkyrie",name: "女武神", rarity: "legendary", element: "thunder", role: "melee",
             atk: 30, speed: 95, range: 50, atkRate: 1.5, color: "#facc15",
             desc: "衝得快、打得痛，近身搶攻。" },
  cleric:  { id: "cleric",  name: "牧師",   rarity: "common", element: "physical", role: "ranged",
             atk: 8, speed: 70, range: 90, atkRate: 1.0, color: "#a3e635",
             desc: "打人不太痛，但每打一下就幫女神補血。", healGoddess: 10 },
  daji:    { id: "daji",    name: "妲己",   rarity: "legendary", element: "fire", role: "ranged",
             atk: 42, speed: 55, range: 105, atkRate: 0.75, color: "#fb7185",
             desc: "丟狐火，一炸就是一大片。", splash: 55 },
  guanyu:  { id: "guanyu",  name: "魔關羽", rarity: "legendary", element: "physical", role: "melee",
             atk: 44, speed: 48, range: 45, atkRate: 0.85, color: "#ef4444",
             desc: "刀很重，一刀一刀守住前線。" },
  wukong:  { id: "wukong",  name: "孫悟空", rarity: "legendary", element: "thunder", role: "melee",
             atk: 22, speed: 125, range: 42, atkRate: 2.0, color: "#facc15",
             desc: "金箍棒一掃，一次打中好幾隻。", pierce: 3 },
  nezha:   { id: "nezha",   name: "哪吒",   rarity: "epic", element: "fire", role: "ranged",
             atk: 20, speed: 105, range: 100, atkRate: 1.3, color: "#f97316",
             desc: "風火輪跑得快，火尖槍遠遠就點著。", splash: 20 },
  leizhenzi:{ id: "leizhenzi", name: "雷震子", rarity: "rare", element: "thunder", role: "ranged",
             atk: 17, speed: 85, range: 115, atkRate: 1.25, color: "#c084fc",
             desc: "張翅膀射雷箭，一支能穿過去再打一隻。", pierce: 2 },
  niumowang:{ id: "niumowang", name: "牛魔王", rarity: "epic", element: "fire", role: "melee",
             atk: 24, speed: 55, range: 46, atkRate: 1.0, color: "#ef4444",
             desc: "一斧頭掃過去，旁邊的一起挨。", splash: 30 },
  baisuzhen:{ id: "baisuzhen", name: "白素貞", rarity: "epic", element: "ice", role: "ranged",
             atk: 22, speed: 60, range: 115, atkRate: 1.05, color: "#67e8f9",
             desc: "遠遠下一片霜，一整群都變慢。", slow: 0.5, splash: 25 },
  erlangshen:{ id: "erlangshen", name: "二郎神", rarity: "legendary", element: "thunder", role: "melee",
             atk: 34, speed: 80, range: 52, atkRate: 1.3, color: "#a855f7",
             desc: "三尖兩刃刀砍過去，後面那隻也躲不掉。", pierce: 2 },
  zhongkui:{ id: "zhongkui", name: "鍾馗", rarity: "epic", element: "physical", role: "ranged",
             atk: 24, speed: 62, range: 105, atkRate: 1.0, color: "#c084fc",
             desc: "判筆隔空一畫，一小群一起受罰。", splash: 34 },
};
Object.values(HEROES).forEach((hero) => { hero.portrait = heroPortrait(hero.id); });

// 英雄升級曲線：每級數值成長
const HERO_LEVEL = {
  maxLevel: 10,
  xpBase: 30,          // 升到 2 級所需經驗
  xpGrowth: 1.35,      // 每級所需經驗成長
  atkPerLevel: 0.10,   // 每級 +10% 基礎攻擊
  xpPerKill: 6,        // 每擊殺獲得經驗（乘敵人等級係數）
};

// 抽卡經濟：花「魂晶」（跨局永久貨幣，死亡結算獲得），不是每局重置的金錢——
// 之前用場內金錢買永久英雄，重開新局就能用起始金反覆白嫖，經濟完全穿底。
// 這同時給了魂晶第一個消耗口（原本只進不出）。
const GACHA = {
  cost: 20,            // 單抽花費（魂晶）
  firstFree: true,     // 首抽免費（新玩家 30 秒內就能體驗盲盒，跟卡包首包免費同一套家族慣例）
  pityLegendary: 18,   // 18 抽保底傳說
  dupRefund: 12,       // 抽到重複英雄退還魂晶（降低重複挫折）
};

// rng 可注入（不給就用 Math.random）——跟農場專案同一套慣例，Node 測試才能餵固定序列
function rollHero(rng) {
  const rand = rng || Math.random;
  const total = Object.values(HERO_RARITY).reduce((s, r) => s + r.weight, 0);
  let roll = rand() * total;
  let picked = "common";
  for (const [key, r] of Object.entries(HERO_RARITY)) {
    if (roll < r.weight) { picked = key; break; }
    roll -= r.weight;
  }
  const pool = Object.values(HEROES).filter((h) => h.rarity === picked);
  return pool[Math.floor(rand() * pool.length)];
}

// 含保底的抽卡：pityCount 是「距離上一次傳說已累積的抽數」。
// 這一抽若達到第 pityLegendary 抽仍沒出傳說 → 強制傳說；抽到傳說（自然或保底）歸零。
// 純函式（不碰 storage），呼叫端負責持久化回傳的 pity。
function rollHeroWithPity(pityCount, rng) {
  const rand = rng || Math.random;
  let hero = rollHero(rand);
  let pity = (pityCount || 0) + 1;
  if (hero.rarity !== "legendary" && pity >= GACHA.pityLegendary) {
    const pool = Object.values(HEROES).filter((h) => h.rarity === "legendary");
    hero = pool[Math.floor(rand() * pool.length)];
  }
  if (hero.rarity === "legendary") pity = 0;
  return { hero, pity };
}

function chooseHero(pool, rng) {
  return pool[Math.floor(rng() * pool.length)];
}

function normalizeOwnedIds(ownedIds) {
  if (ownedIds instanceof Set) return ownedIds;
  if (Array.isArray(ownedIds)) return new Set(ownedIds);
  return new Set();
}

function pickUnownedReplacement(preferredRarity, ownedIds, rng) {
  const rand = rng || Math.random;
  const owned = normalizeOwnedIds(ownedIds);
  const unowned = Object.values(HEROES).filter((h) => !owned.has(h.id));
  if (!unowned.length) return null;

  const sameRarity = unowned.filter((h) => h.rarity === preferredRarity);
  if (sameRarity.length) return chooseHero(sameRarity, rand);

  const total = unowned.reduce((sum, h) => sum + HERO_RARITY[h.rarity].weight, 0);
  let roll = rand() * total;
  for (const h of unowned) {
    roll -= HERO_RARITY[h.rarity].weight;
    if (roll < 0) return h;
  }
  return unowned[unowned.length - 1];
}

// 新手保底：擁有未滿 2 隻時，抽到重複會轉成未擁有英雄，避免第二隻卡住。
// 收集到 2 隻後恢復一般抽卡與重複補償，維持長期魂晶經濟。
function rollHeroWithPityPreferNew(pityCount, ownedIds, rng, guaranteedOwnedCount = 2) {
  const rand = rng || Math.random;
  const owned = normalizeOwnedIds(ownedIds);
  const result = rollHeroWithPity(pityCount, rand);
  const targetCount = Math.min(guaranteedOwnedCount, Object.keys(HEROES).length);
  if (owned.size >= targetCount || !owned.has(result.hero.id)) return Object.assign({ replacedDuplicate: null }, result);

  const replacement = pickUnownedReplacement(result.hero.rarity, owned, rand);
  if (!replacement) return Object.assign({ replacedDuplicate: null }, result);
  const pity = replacement.rarity === "legendary" ? 0 : (pityCount || 0) + 1;
  return { hero: replacement, pity, replacedDuplicate: result.hero };
}

// 升級所需經驗
function xpForLevel(level) {
  return Math.round(HERO_LEVEL.xpBase * Math.pow(HERO_LEVEL.xpGrowth, level - 1));
}
// 等級調整後的數值
function heroStat(hero, key) {
  const base = HEROES[hero.id][key];
  if (key === "atk") return Math.round(base * (1 + HERO_LEVEL.atkPerLevel * (hero.level - 1)));
  return base;
}

if (typeof window !== "undefined") {
  Object.assign(window, { HERO_RARITY, HEROES, HERO_LEVEL, GACHA, rollHero, rollHeroWithPity, rollHeroWithPityPreferNew, xpForLevel, heroStat });
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { HERO_RARITY, HEROES, HERO_LEVEL, GACHA, rollHero, rollHeroWithPity, rollHeroWithPityPreferNew, xpForLevel, heroStat };
}
