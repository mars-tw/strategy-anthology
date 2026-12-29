/* 首領：一隻一種長相、一種招式。還沒有自己的圖的，就用原本的名字和樣子出場，不換名字冒充。
 * 出招前一定先擺姿勢（windup 秒），凍住或定住可以打斷。 */
(function (root, factory) {
  const api = factory(); if (typeof module !== "undefined" && module.exports) module.exports = api; if (root) root.TDBossMoves = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";
  // 有沒有自己的圖，看 build-stage-index.js 掃出來的清單；測試和模擬沒有清單，全部當作有
  const root = typeof window !== "undefined" ? window : null, B = (name, move) => ({ name, move }), ready = id => !(root && root.TDStageReady) || root.TDStageReady.chars.includes(id);
  const BOSSES = {
    boss_plains: B("渡魂橋叉", "charge"), boss_canyon: B("裂谷羊魔", "throw"), boss_lava: B("赤爐鬼王", "shell"), boss_mist: B("幽棺判母", "mist"), boss_harbor: B("沉淵龍帥", "horn"),
    boss_ruins: B("鎮門石王", "gate"), boss_frost: B("雪脊狻猊", "ice"), boss_mirror: B("照魂神女", "mirror"), boss_storm: B("霹靂嶽君", "thunder"), boss_crown: B("隕星帝君", "star"),
    boss_frostguard: B("寒關槍將", "lance"), boss_vanguard: B("破陣雙刀", "dash"),
  };
  const MOVES = {
    charge: { every: 9, windup: .9, label: "踏浪直衝", tip: "牠蹲低就是要衝，用冰封或封魔陣打斷。" },
    throw: { every: 10, windup: 1.1, label: "搬石砸塔", tip: "牠會砸最痛的那座塔，主力別只靠一座。" },
    shell: { every: 13, windup: .8, label: "結熔殼", tip: "五秒內打破熔殼，不然牠會回血。" },
    mist: { every: 11, windup: .6, label: "化霧", tip: "化霧時打不到，等牠現身再放大招。" },
    horn: { every: 12, windup: 1, label: "錨擊召兵", tip: "牠一頓錨，三隻船員就上岸，範圍塔要在旁邊。" },
    gate: { every: 11, windup: .8, label: "立起城門", tip: "城門立著時直接打只剩三成，毒照樣咬得到。" },
    ice: { every: 10, windup: 1, label: "冰吼", tip: "離牠最近的兩座塔會結冰，火力別擠在一起。" },
    mirror: { every: 14, windup: .6, label: "舉鏡", tip: "舉鏡時技能會被彈掉，先讓塔打。" },
    thunder: { every: 9, windup: 1.6, label: "引雷", tip: "牠舉錘時頭上有光的那座塔要停火了，旁邊補一座。" },
    star: { every: 9, windup: 1.2, label: "召星", tip: "血剩一半後牠出手更快，留一招給最後。" },
    lance: { every: 9, windup: .8, label: "冰槍", tip: "槍尖指到哪座塔，哪座就結冰。" },
    dash: { every: 6, windup: .5, label: "雙刀突進", tip: "牠一直往前竄，緩速要一路接著。" },
  };
  const idFor = (mapId, stageId) => stageId === 69 ? "boss_frostguard" : stageId === 97 ? "boss_vanguard" : "boss_" + mapId;
  const nameFor = (mapId, stageId, plain) => { const id = idFor(mapId, stageId); return BOSSES[id] && ready(id) ? BOSSES[id].name : plain; };
  // 有自己的圖才換名字和招式
  function dress(e, mapId, stageId, id=idFor(mapId, stageId)) { const b = BOSSES[id]; if (!e.boss || !b || !ready(id)) return e; e.look = id; e.name = b.name; e.move = b.move; e.moveCd = MOVES[b.move].every * .55; return e; }
  const nearest = (list, e, n, far) => list.map(t => [Math.hypot(t.x - e.x, t.y - e.y), t]).filter(p => p[0] < far).sort((a, b) => a[0] - b[0]).slice(0, n).map(p => p[1]);
  // Rendering and gameplay use the same target rule. Only thunder and lance
  // lock a tower at the start. Re-evaluate the other moves right up to contact.
  function targets(e, env) {
    const towers = env.towers;
    if (e.move === "thunder" || e.move === "lance") return e.marked && towers.includes(e.marked) ? [e.marked] : [];
    if (e.move === "ice") return nearest(towers,e,2,260);
    if (e.move === "throw" || (e.move === "star" && !(e.stars % 2))) {
      const pool = e.move === "throw" ? towers.filter(t=>Math.hypot(t.x-e.x,t.y-e.y)<300) : towers.slice();
      return pool.sort((a,b)=>env.power(b)-env.power(a)).slice(0,e.move==="throw" ? 1 : 2);
    }
    return [];
  }
  function step(e, dt, env) { // env：clock、towers、power(塔)、minion(種類,幾隻,首領)、say(事件,資料)、log(字)
    if (!e.move || e._dead || e._leaked) return; const M = MOVES[e.move], t = env.clock, held = e.frozenUntil > t;
    if (e.shellUntil && t >= e.shellUntil) { e.shellUntil = 0; if (e.shield > 0) { e.shield = 0; e.hp = Math.min(e.maxHp, e.hp + e.maxHp * .05); env.log(e.name + "的熔殼沒打破，牠回了一口血。"); } }
    if (e.castShow > 0) { if (held) { e.castShow = 0; e.marked = null; e.interruptedAt = t; e.moveCd = M.every * .6; env.log(e.name + "的「" + M.label + "」被打斷了！"); return; } e.castShow -= dt; if (e.castShow <= 0) fire(e, env); return; }
    if (held || e.siege) return; e.moveCd -= dt; if (e.moveCd > 0) return; e.moveCd = M.every * (e.move === "star" && e.hp < e.maxHp / 2 ? .6 : 1); e.castShow = e.castFull = M.windup; e.marked = e.move === "thunder" || e.move === "lance" ? nearest(env.towers, e, 1, 320)[0] : null; env.say("windup", { e, tower: e.marked });
  }
  function fire(e, env) {
    e.castAt = env.clock;
    // The field lands on the contact frame. An interrupted windup never
    // enters fire(), so it neither creates a field nor starts its timer.
    if (env.state) root?.TDTerrain?.cast(env.state, e, env.say);
    const affected=targets(e,env);
    const t = env.clock, jam = (list, s) => list.forEach(w => { w.stunnedUntil = Math.max(w.stunnedUntil || 0, t + s); env.say("jam", { tw: w }); }), M = MOVES[e.move]; env.say("move", { e, kind: { lance: "ice", dash: "charge" }[e.move] || e.move });
    if (e.move === "charge") e.dashUntil = t + 1.6; else if (e.move === "dash") e.dashUntil = t + .9; else if (e.move === "throw") jam(affected, 4); else if (e.move === "shell") { e.maxShield = e.shield = Math.round(e.maxHp * .07); e.shellUntil = t + 5; } else if (e.move === "mist") e.hiddenUntil = t + 2.2; else if (e.move === "horn") env.minion("goblin", 3, e); else if (e.move === "gate") e.gateUntil = t + 4; else if (e.move === "ice") jam(affected, 3); else if (e.move === "mirror") e.mirrorUntil = t + 4.5; else if (e.move === "thunder" || e.move === "lance") jam(affected, e.move === "thunder" ? 5 : 4); else if (e.move === "star") { e.stars = (e.stars || 0) + 1; if (e.stars % 2) jam(affected, 3.5); else env.minion("thunderronin", 2, e); }
    env.log(e.name + "：" + M.label + "！"); e.marked = null;
  }
  // 打在首領身上還剩幾成
  function guard(e, t, opts) { if (e.hiddenUntil > t) return 0; if (e.mirrorUntil > t && opts.source === "skill") return 0; if (e.gateUntil > t && !opts.bypassShield) return .3; return 1; }
  const speed = (e, t) => e.dashUntil > t ? 2.6 : e.castShow > 0 ? .15 : 1;
  return Object.freeze({ BOSSES, MOVES, ready, idFor, nameFor, dress, step, guard, speed, targets });
});
