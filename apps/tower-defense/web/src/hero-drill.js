/* A separate replay scene. No game state, cooldowns, currency or RNG are used. */
(function (win) {
  "use strict";
  const moves = {
    knight:"聖盾十字斬", archer:"翠羽追風箭", mage:"熾焰法印", iceMage:"六芒冰槍",
    valkyrie:"天翼雷斬", cleric:"祈光聖徽", daji:"九尾狐焰", guanyu:"赤龍偃月",
    wukong:"金箍旋雷", nezha:"風火槍輪", leizhenzi:"震翼霹靂", niumowang:"裂地炎斧",
    baisuzhen:"雙蛇凝霜", erlangshen:"天眼三尖刃", zhongkui:"判官鎮魂劍",
    expeditionHero:"潮刃破浪", endlessHero:"逐星散射"
  };
  const ids = Object.keys(moves);
  function open(selected, skins = {}) {
    if (document.getElementById("heroDrill")) return;
    const sheet = document.createElement("dialog");
    sheet.id = "heroDrill";
    sheet.setAttribute("aria-label","演武場");
    sheet.innerHTML = `<div class="drill-shell">
      <header><img src="assets/items/r93/heroDamage.png" alt=""><b>演武場</b><span>點頭像換英雄</span>
        <button type="button" data-close aria-label="離開演武場">關閉</button></header>
      <section class="drill-field">
        <canvas width="240" height="210" aria-label="英雄出招"></canvas>
        <span class="drill-status" role="status">英雄正在換衣服…</span>
      </section>
      <section class="drill-panel">
        <div class="drill-title" aria-live="polite"><b></b><span></span></div>
        <div class="drill-list" role="group" aria-label="切換英雄"></div>
        <div class="drill-keys" role="group" aria-label="選擇英雄動作">
          <button type="button" data-fire>出招</button>
          <button type="button" data-hit>受擊</button>
        </div>
      </section>
    </div>`;
    const $ = selector => sheet.querySelector(selector);
    const canvas = $("canvas"), tiles = $(".drill-list"), status = $(".drill-status");
    canvas.classList.add("fine");
    let stopShow, active, sequence = 0, showHit = false;
    const skinFor = id => win.TDLimited?.skins[id] && skins?.[id] === win.TDLimited.skins[id] ? skins[id] : id;
    async function choose(id, hit = showHit) {
      const ticket = ++sequence, key = skinFor(id);
      stopShow?.();
      stopShow = null;
      active = id;
      showHit = hit;
      $("[data-fire]").setAttribute("aria-pressed", String(!hit));
      $("[data-hit]").setAttribute("aria-pressed", String(hit));
      const def = win.HEROES[id], name = key === id ? def.name : def.name + " · " + win.TDLimited.styles[id];
      const action = hit ? "受擊動作" : moves[id];
      $(".drill-title b").textContent = name;
      $(".drill-title span").textContent = action;
      canvas.setAttribute("aria-label",name + " · " + action);
      for (const tile of tiles.children) tile.setAttribute("aria-pressed",String(tile.dataset.drill === id));
      status.textContent = "英雄正在準備…";
      status.hidden = false;
      try {
        const stop = hit ? await win.TDStageShow.reaction(canvas, key) : await win.TDStageShow.duel(canvas, key, "orc", id);
        if (!sheet.open || ticket !== sequence) { stop(); return; }
        stopShow = stop;
        status.hidden = true;
      } catch {
        if (ticket === sequence) status.textContent = "英雄還沒到場，請再試一次。";
      }
    }
    for (const id of ids) {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.dataset.drill = id;
      tile.setAttribute("aria-label",win.HEROES[id].name);
      const portrait = new Image();
      portrait.src = win.TDLimited?.portrait(id, skins?.[id]) || win.HEROES[id].portrait;
      portrait.alt = "";
      tile.append(portrait);
      tile.onclick = () => choose(id);
      tiles.append(tile);
    }
    $("[data-close]").onclick = () => sheet.close();
    $("[data-fire]").onclick = () => choose(active, false);
    $("[data-hit]").onclick = () => choose(active, true);
    sheet.onclose = () => { ++sequence; stopShow?.(); sheet.remove(); };
    document.body.append(sheet);
    sheet.showModal();
    choose(ids.includes(selected) ? selected : ids[0]);
  }
  win.TDHeroDrill = Object.freeze({open});
})(window);
