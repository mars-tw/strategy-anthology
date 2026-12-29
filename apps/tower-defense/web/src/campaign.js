/* R90. Authored campaign catalogue; resolution has no clock, storage or random input. */
(function (root, factory) {
  const node = typeof module !== "undefined" && module.exports;
  const campaign = node
    ? factory(require("./config.js"), require("./campaign-data.js"), require("./boss-moves.js"))
    : factory(root, root.TDCampaignData, root.TDBossMoves);
  if (node) module.exports = campaign;
  if (typeof window !== "undefined") window.TDCampaign = campaign;
})(typeof globalThis !== "undefined" ? globalThis : this, function (cfg, data, bossMoves) {
  "use strict";

  const mapIds = ["plains", "canyon", "lava", "mist", "harbor", "ruins", "frost", "mirror", "storm", "crown"];
  const point = ([x, y]) => ({ x, y });
  const obstacle = (id, type, label, x, y, rx, ry) => ({ id, type, label, shape: "ellipse", x, y, rx, ry });
  const crossing = (id, label, from, to) => ({ id, label, path: [from, to].map(point), width: 48 });
  const river = (id, type, label, left, right) => ({
    id, type, label, shape: "polygon",
    points: [[left, 0], [right, 0], [right, 640], [left, 640]].map(point),
  });
  function freeze(value) {
    if (value && typeof value === "object" && !Object.isFrozen(value)) {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  }

  // Corners, crossing decks and forbidden terrain use the same 960 × 640 coordinates
  // as the board painter. The two flanks of each bridge are deliberately walkable.
  function battlefield(id, desc, route, regions, bridges, nodeLabels, tips, pads) {
    const path = route.map(point);
    const core = path.at(-1);
    const label = data[mapIds.indexOf(id) * 10].mapName;
    const zones = ["front", "crossfire", "rear"];
    const padNames = ["front-arrow", "front-control", "bridge-west", "bridge-east", "rear-main"];
    const buildPads = pads.map((xy, i) => ({
      id: padNames[i], ...point(xy), zone: zones[Math.floor(i / 2)],
    }));
    const defenseNodes = zones.map((zone, i) => ({
      id: zone, label: nodeLabels[i], x: buildPads[i * 2].x, y: buildPads[i * 2].y,
      radius: 128, from: [0, .34, .68][i], to: [.34, .68, 1][i], role: tips[i],
    }));
    return freeze({
      id, label, goldMul: 1, desc, roadWidth: 42, designVersion: 1, biome: id,
      entry: { ...path[0], label: nodeLabels[0], direction: path[0].x === 0 ? "east" : "west" },
      core: { ...core, label: "守護石壇" }, path, bridges, defenseNodes, buildPads,
      regions: [...regions, obstacle("altar-base", "ruin", "女神石壇", core.x, core.y, 39, 35)],
      landmarks: [{ id: "sanctuary", kind: "altar", ...core, radius: 35 }], routeTips: tips,
    });
  }
  const extraMaps = [
    battlefield("mist", "霧裡塔打不遠，靠林間轉角跟霧橋把火力補起來。",
      [[0,120],[192,120],[288,216],[144,360],[240,504],[408,504],[408,312],
        [648,312],[744,120],[864,216],[744,408],[900,556]],
      [river("mist-rill","water","山澗",490,548),obstacle("grove","ruin","古樹根",96,506,59,72),
        obstacle("pond","water","山泉",614,108,56,66)],
      [crossing("mist-span","苔石橋",[452,312],[586,312])],
      ["林口","霧橋","松徑"],["霧裡射程變短，先顧左邊那個迴彎。","霧橋兩邊都要有塔，夾著打。","漏網的，到東邊彎道再收。"],
      [[120,216],[264,360],[360,408],[648,408],[840,360]]),
    battlefield("harbor", "港口會有兩批敵人先後上岸。先打前鋒，再等運輸隊。",
      [[0,504],[192,504],[192,264],[96,168],[264,72],[408,216],[600,216],
        [600,408],[768,408],[840,192],[936,288],[900,556]],
      [river("channel","water","港灣水道",460,540),obstacle("pier","ruin","貨棧",334,416,86,58),
        obstacle("bay","water","船塢",705,112,112,58)],
      [crossing("pier-bridge","浮橋",[422,216],[578,216])],
      ["西碼頭","浮橋","東港"],["兩批跑的速度不一樣，別只顧一批。","橋口先拆盾，再打醫鬼。","最後一個彎，技能先留著。"],
      [[120,408],[264,216],[408,312],[696,264],[840,504]]),
    battlefield("ruins", "殘牆占掉好幾個塔位，去城門兩側找顧得到轉角的位置。",
      [[0,312],[144,312],[144,120],[336,120],[336,456],[528,456],[528,216],
        [768,216],[768,360],[624,360],[624,552],[900,556]],
      [obstacle("gate","ruin","西門殘牆",236,278,51,108),obstacle("spire","ruin","斷塔",428,344,68,70),
        obstacle("court","ruin","石庭",645,84,186,55),obstacle("colonnade","ruin","東廊",860,292,52,162)],[],
      ["城門","石庭","東廊"],["隔著殘牆也打得到，一座塔顧兩段路。","塔位不多，先把主力升上去。","臼砲打不到腳邊，末段別只靠它。"],
      [[72,216],[264,72],[408,216],[456,504],[696,456]]),
    battlefield("frost", "冰系怪只吃一半緩速，火力和長射程的塔要先備好。",
      [[960,120],[720,120],[600,240],[408,240],[312,96],[144,96],[144,336],
        [312,336],[312,504],[600,504],[720,360],[900,556]],
      [river("ice-rift","cliff","冰隙",460,525),obstacle("drift","cliff","積雪",68,508,128,82),
        obstacle("glacier","cliff","冰壁",826,251,82,62)],
      [crossing("north-span","北棧道",[562,240],[421,240]),crossing("south-span","南棧道",[410,504],[568,504])],
      ["雪口","雙橋","峰頂"],["凶狼怕火，前面先放火系塔。","南北兩座橋，旁邊都能放塔。","直線路段很長，狙擊塔放這裡最好用。"],
      [[840,24],[600,120],[216,168],[408,408],[696,504]]),
    battlefield("mirror", "鏡童混在護衛隊裡，先把反射騙掉，再放範圍技。",
      [[0,96],[168,96],[264,240],[120,384],[192,552],[288,456],
        [288,312],[672,312],[768,120],[876,216],[768,408],[900,556]],
      [obstacle("lake","water","鏡湖",476,313,146,127),obstacle("shrine","ruin","北殿",792,54,97,42)],
      [crossing("mirror-span","神殿長橋",[300,312],[634,312])],
      ["湖岸","神殿","長橋"],["先找鏡童走在隊伍哪裡。","第一批鏡盾，用小技能拆掉就好。","等牠們上橋過湖，再放範圍技。"],
      [[120,168],[216,408],[312,216],[696,408],[888,408]]),
    battlefield("storm", "每三波會有一座塔停火，兩邊的塔要能互相頂。",
      [[0,408],[168,408],[168,168],[336,168],[336,312],[576,312],[672,120],
        [864,120],[864,312],[696,312],[600,504],[792,504],[900,556]],
      [river("fault","cliff","斷崖",414,486),obstacle("pylon","ruin","避雷柱",258,522,98,60),
        obstacle("ravine","cliff","雷谷",550,124,54,81)],
      [crossing("bolt-span","鐵索橋",[376,312],[534,312])],
      ["西壘","斷崖","東壘"],["每三波停火一次，先算好是哪一波。","主力別擠在一起，分開蓋。","塔停火的空檔，靠英雄頂著。"],
      [[72,312],[264,264],[360,408],[696,216],[792,408]]),
    battlefield("crown", "王城三道防線輪流挨打，外城、內庭、王座都要顧。",
      [[0,120],[216,120],[360,264],[240,408],[312,504],[480,504],[480,312],
        [624,168],[840,168],[840,360],[648,360],[648,504],[900,556]],
      [obstacle("west","ruin","西哨樓",108,263,92,59),obstacle("spire","ruin","星塔",484,106,65,95),
        obstacle("court","water","內庭池",681,266,77,48),obstacle("gate","ruin","王城大門",904,419,44,54)],[],
      ["外城","內庭","王座"],["前鋒跟治療隊分開打。","門將出場時，手上留一招破盾。","王座前面，補一座打得遠的塔。"],
      [[120,24],[312,120],[408,456],[552,360],[744,456]]),
  ];
  const maps = Object.freeze([...mapIds.slice(0, 3).map(id => cfg.MAPS[id]), ...extraMaps]);
  function getMap(id) { return maps.find(m => m.id === id) || null; }
  function registerMaps() {
    // The legacy three-battle selector enumerates MAPS. Campaign uses its own ordered list.
    for (const map of extraMaps) if (!Object.hasOwn(cfg.MAPS, map.id)) {
      Object.defineProperty(cfg.MAPS, map.id, { value: map, enumerable: false });
    }
    return maps;
  }
  function getStage(id, difficultyId) {
    if (!Number.isInteger(id)) return null;
    if (id === 90 && (difficultyId == null ? cfg.getDifficulty().id : difficultyId) === "brutal") return brutalStorm;
    return stages[id - 1] || null;
  }
  function resolveAffix(id, fallback) {
    const stage = getStage(id);
    if (stage?.mapId === "mist") return cfg.MAP_AFFIXES.fog;
    if (stage?.mapId === "storm") return cfg.MAP_AFFIXES.aftershock;
    return fallback;
  }
  function slowFactor(id, enemy, factor) {
    if (getStage(id)?.mapId !== "frost" || cfg.ENEMIES[enemy]?.element !== "ice") return factor;
    return 1 - (1 - factor) * .5;
  }

  // Each row specifies an opening screen, the signature threat, and its escort.
  // Formations determine when they arrive, not just how much health they get.
  const formations = {
    column: { name:"縱隊", gap:1, break:1, tip:"看牠們在哪個彎停最久，火力就放那裡。" },
    swarm: { name:"密集突襲", gap:.58, break:1, tip:"等牠們擠在一起，再放範圍攻擊。" },
    screen: { name:"前鋒護送", gap:.82, break:1, tip:"先擋前排，技能留給後面那隊。" },
    pursuit: { name:"追擊", gap:.86, break:2.6, tip:"第二隊跑很快，技能別全砸在第一隊。" },
    relief: { name:"兩路接力", gap:.78, break:3.8, tip:"兩隊中間有空檔，技能分兩次放。" },
    trap: { name:"誘敵", gap:.68, break:2.5, tip:"前面幾隻是誘餌，主力留給後面那隊。" },
    siege: { name:"重裝攻城", gap:1.05, break:1.5, tip:"前段先磨掉護甲，後段再集中打。" },
  };
  const encounters = {
    plains: [
      ["column","slime","slime","goblin"], ["column","slime","goblin","slime"],
      ["pursuit","slime","bat","goblin"], ["swarm","goblin","slime","bat"],
      ["swarm","slime","goblin","orc"], ["pursuit","orc","goblin","bat"],
      ["siege","shieldman","goblin","slime"], ["screen","shieldman","medic","goblin"],
      ["trap","goblin","shieldman","medic"], ["relief","goblin","shieldman","frostwolf"],
    ],
    canyon: [
      ["column","slime","orc","goblin"], ["siege","shieldman","orc","goblin"],
      ["siege","slime","shieldman","orc"], ["relief","orc","goblin","bat"],
      ["screen","orc","medic","goblin"], ["pursuit","shieldman","bat","goblin"],
      ["relief","shieldman","orc","shieldman"], ["trap","bat","silencer","orc"],
      ["screen","warden","shieldman","goblin"], ["siege","warden","shieldman","medic"],
    ],
    lava: [
      ["column","slime","imp","goblin"], ["swarm","imp","emberbat","slime"],
      ["siege","imp","lavagolem","goblin"], ["relief","emberbat","imp","orc"],
      ["swarm","bat","emberbat","imp"], ["siege","lavagolem","imp","emberbat"],
      ["relief","frostwraith","imp","frostwolf"], ["trap","mirrorling","imp","emberbat"],
      ["screen","lavagolem","warden","imp"], ["siege","imp","lavagolem","thunderronin"],
    ],
    mist: [
      ["column","goblin","bat","frostwolf"], ["pursuit","orc","bat","slime"],
      ["relief","goblin","imp","bat"], ["trap","slime","bat","emberbat"],
      ["swarm","orc","shieldman","medic"], ["screen","silencer","bat","frostwolf"],
      ["screen","shieldman","frostwraith","goblin"], ["relief","bat","abysshound","goblin"],
      ["trap","bat","medic","thunderronin"], ["pursuit","frostwolf","warden","bat"],
    ],
    harbor: [
      ["relief","slime","imp","goblin"], ["relief","shieldman","thunderronin","bat"],
      ["pursuit","abysshound","goblin","bat"], ["siege","shieldman","frostwraith","orc"],
      ["screen","shieldman","medic","imp"], ["relief","thunderronin","bat","orc"],
      ["pursuit","orc","abysshound","goblin"], ["swarm","abysshound","bat","imp"],
      ["trap","bat","shieldman","lavagolem"], ["screen","warden","medic","shieldman"],
    ],
    ruins: [
      ["column","slime","orc","shieldman"], ["relief","goblin","orc","imp"],
      ["screen","orc","warden","medic"], ["siege","shieldman","lavagolem","imp"],
      ["relief","shieldman","medic","thunderronin"], ["pursuit","frostwolf","abysshound","bat"],
      ["swarm","goblin","imp","shieldman"], ["trap","goblin","silencer","bat"],
      ["screen","warden","medic","orc"], ["siege","warden","silencer","shieldman"],
    ],
    frost: [
      ["column","frostwolf","frostwraith","bat"], ["swarm","slime","frostwolf","frostwraith"],
      ["pursuit","frostwolf","abysshound","frostwolf"], ["column","frostwraith","orc","frostwolf"],
      ["trap","bat","frostwolf","frostwraith"], ["relief","frostwolf","imp","lavagolem"],
      ["screen","mirrorling","frostwolf","frostwraith"], ["pursuit","abysshound","thunderronin","frostwolf"],
      ["siege","warden","frostwraith","frostwolf"], ["swarm","frostwolf","abysshound","frostwraith"],
    ],
    mirror: [
      ["column","mirrorling","orc","slime"], ["screen","mirrorling","shieldman","goblin"],
      ["relief","mirrorling","frostwolf","medic"], ["trap","mirrorling","thunderronin","imp"],
      ["screen","warden","mirrorling","medic"], ["pursuit","mirrorling","abysshound","bat"],
      ["relief","mirrorling","imp","mirrorling"], ["swarm","bat","mirrorling","emberbat"],
      ["relief","mirrorling","shieldman","mirrorling"], ["siege","mirrorling","warden","mirrorling"],
    ],
    storm: [
      ["column","thunderronin","bat","goblin"], ["relief","shieldman","abysshound","imp"],
      ["pursuit","thunderronin","abysshound","bat"], ["siege","orc","thunderronin","medic"],
      ["pursuit","bat","abysshound","emberbat"], ["screen","shieldman","silencer","thunderronin"],
      ["trap","mirrorling","bat","silencer"], ["siege","warden","thunderronin","shieldman"],
      ["relief","silencer","abysshound","thunderronin"], ["screen","warden","thunderronin","silencer"],
    ],
    crown: [
      ["column","shieldman","frostwolf","imp"], ["relief","abysshound","medic","thunderronin"],
      ["swarm","orc","emberbat","frostwraith"], ["screen","mirrorling","warden","bat"],
      ["pursuit","thunderronin","abysshound","imp"], ["siege","shieldman","silencer","medic"],
      ["screen","warden","abysshound","medic"], ["relief","lavagolem","silencer","abysshound"],
      ["trap","mirrorling","silencer","warden"], ["siege","warden","mirrorling","thunderronin"],
    ],
  };
  // 每張地圖一隻首領；type 只決定元素和基礎數值，名字、長相和招式看 boss-moves.js
  const bosses = { plains:"yaksha", canyon:"boss", lava:"boss", mist:"yaksha", harbor:"boss", ruins:"boss", frost:"yaksha", mirror:"boss", storm:"yaksha", crown:"boss" };
  const drafts = {
    4:[2], 5:[2], 6:[3], 7:[2,5], 8:[3,6], 9:[3,6], 10:[3,7],
    12:[3,6,9], 14:[3,7,11], 16:[3,8,13], 18:[3,9,14], 20:[3,9,15],
  };
  function waveGroups(stage, encounter, wave) {
    const [form, lead, threat, escort] = encounter;
    const ratio = wave / stage.finalWave;
    const size = Math.min(18, 4 + Math.floor(wave * .65) + Math.floor(stage.id / 20));
    const front = Math.max(2, Math.floor(size * .45));
    const rest = size - front;
    const rear = Math.max(1, Math.floor(rest * .45));
    if (wave === 1) {
      // The opener introduces the chapter's mechanic without a full shield wall.
      return [[lead, 1], [threat, 1], ["slime", rest]];
    }
    if (ratio < .5 && wave % 2 === 0) return [[lead, front], [threat, rest]];
    if (form === "trap") return [[lead, 1], [threat, front], [escort, rest - 1]];
    if (form === "relief") return [[lead, front], [threat, rest - rear], [escort, rear]];
    if (form === "pursuit") return [[lead, rest - rear], [escort, rear], [threat, front]];
    if (form === "swarm") return [[lead, rear], [threat, front + 2], [escort, rest - rear]];
    if (form === "screen") return [[lead, rear], [threat, rest - rear], [escort, front]];
    if (form === "siege") return [[lead, front], [threat, rear], [escort, rest - rear]];
    return [[lead, front], [threat, rest - rear], [escort, rear]];
  }

  function authorStage(source, i) {
    const { id, mapId, mapName, finalWave, objective } = source;
    const mapIndex = Math.floor(i / 10), slot = i % 10;
    if (id !== i + 1 || mapId !== mapIds[mapIndex] || !drafts[finalWave]) {
      throw new RangeError("關卡編號、地圖或波數不符：" + id);
    }
    const encounter = encounters[mapId][slot];
    const formation = formations[encounter[0]];
    const type = bosses[mapId];
    const chapterBoss = slot === 9;
    const draftWaves = drafts[finalWave];
    const checkpoints = finalWave >= 12 ? [Math.floor(finalWave / 2)] : [];
    const finale = chapterBoss || id === 69 || id === 97 ? {
      type,
      name: bossMoves.nameFor(mapId, id, cfg.ENEMIES[type].name),
      hpMul: (type === "yaksha" ? .94 : .58) * (1 + .054 * mapIndex) * (chapterBoss ? 1 : .8),
    } : null;
    const title = "第 " + id + " 關 · " + mapName;
    const phases = [...draftWaves, finalWave].map((to, step) => ({
      from: step ? draftWaves[step - 1] + 1 : 1,
      to, title: to === finalWave ? (finale?.name || "最後防線") : ["前哨", formation.name, "攻防轉換"][step],
      tip: step === 0 ? objective : (to === finalWave && finale ? "先擋住護衛，再集中火力打" + finale.name + "。" : formation.tip),
    }));
    const waves = Array.from({ length: finalWave }, (_, index) => {
      const wave = index + 1;
      let groups = waveGroups(source, encounter, wave);
      // Layering several armor auras with a row of medics created a steep
      // early spike. Split their escort without changing the wave size.
      if ([20,50,53,59].includes(id)) {
        groups=groups.flatMap(([type,n])=>{
          const limit = type==="warden" || type==="medic" ? 1 : n;
          if (n<=limit) return [[type,n]];
          return [[type,limit],[wave%2 ? "goblin" : "orc",n-limit]];
        });
      }
      // In the mirror chapter, give the reflected spell a consequence:
      // faster strike teams follow the mirror bearer from the second half.
      if (mapId==="mirror" && wave>finalWave/2) {
        groups.push([slot<5 ? "thunderronin" : "abysshound",2]);
      }
      // Separate the landings in the harbor even in a dense final assault.
      const splitAfter = encounter[0] === "pursuit" ? groups.length - 2 : 0;
      const breakGap = mapId === "harbor" ? Math.max(formation.break, 3) : formation.break;
      const spacing = groups.map(([, count], j) => ({
        gap: formation.gap, tail: j === splitAfter ? breakGap : formation.gap,
        speed: j === groups.length - 1 && encounter[0] === "pursuit" ? 1.18 : 1,
      }));
      const label = wave === finalWave && finale ? finale.name : cfg.ENEMIES[groups[0][0]].name + " · " + formation.name;
      // Later maps telegraph a faster assault instead of scaling every wave.
      // Both human and automatic play use the same forecast, stats and rewards.
      const surge = mapIndex >= 4 && wave >= 4 && (wave === finalWave || wave % 5 === 0)
        ? Math.min(.42, .15 + .05 * (mapIndex-4) + (chapterBoss ? .04 : 0)) : 0;
      return { label:surge ? "急襲 · " + label : label, groups, spacing, surge };
    });
    return freeze({
      ...source, title, brief: objective + "。" + formation.tip,
      mapIndex: mapIndex + 1, stageInMap: slot + 1, chapterBoss, draftWaves, checkpoints, finale, phases, waves,
      hpMul: (.85 + .025 * mapIndex + .012 * slot) *
        (id===20 ? .87 : mapId==="mirror" ? 1.19 : mapId==="ruins" ? .94 : 1) * climb(id),
    });
  }
  // 前 20 關不升級也打得順；之後怪慢慢變硬，到第 80 關是 2.6 倍，靠打關拿到的養成就跟得上
  function climb(id) { return 1 + 1.6 * Math.min(1, Math.max(0, (id - 20) / 60)); }
  if (!Array.isArray(data) || data.length !== 100) throw new RangeError("主線需要 100 關");
  const stages = Object.freeze(data.map(authorStage));
  // The last two assaults in Thunder Fortress coincide with the every-third-wave
  // tower outage. Keep the full escort, boss and rewards; reduce only the surge
  // at those two intersections on Brutal, identically for both control modes.
  const stormFinal = stages[89];
  const brutalStorm = freeze({
    ...stormFinal,
    waves:stormFinal.waves.map((wave,index) =>
      index === 14 || index === 17 ? { ...wave, surge:.27 } : wave),
  });
  return Object.freeze({ maps, getMap, registerMaps, stages, getStage, resolveAffix, slowFactor });
});
