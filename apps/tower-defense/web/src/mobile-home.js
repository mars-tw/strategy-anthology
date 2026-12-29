/* 主城。能按的只有七個：開戰、選關、英雄、養成、無盡、圖鑑、設定。每件事只有一個入口。
 * 戰鬥、進度、獎勵各管各的；回到這裡不會自己開局。 */
(function (win) {
  "use strict";
  const $ = id => document.getElementById(id), IC = "assets/items/r93/", icon = n => `<img src="${IC}${n}.png" alt="" draggable="false">`;
  const root = document.createElement("main"); root.id = "mhRoot";
  let api, host, page = "city", map = 0, level = "normal", auto = false, long = "endless";
  const NAV = [["stages", "選關", "map"], ["heroes", "英雄", "heroes"], ["growth", "養成", "talent"], ["endless", "無盡", "endless"]];
  const LEVELS = [["normal", "普通", "怪的血和速度照平常"], ["brutal", "嚴酷", "怪更硬、金幣更少"], ["endless", "煉獄", "女神最脆，首領最常來"]];
  const BOOKS = [["beasts", "魔物圖鑑", "每種怪怕什麼、會什麼招", "spyglass"], ["lore", "神魔誌", "英雄和天樞的故事", "codex"], ["marks", "里程碑", "限定英雄和裝備怎麼拿", "chest"], ["board", "排行和成就", "自己打過最遠的紀錄", "cup"], ["guide", "怎麼玩", "塔、技能、元素相剋", "signpost"]];
  const segment = (key, items, name) => `<div class="mh-seg" role="group" aria-label="${name}">${items.map(([id, label]) => `<button type="button" data-${key}="${id}">${label}</button>`).join("")}</div>`;
  function build() {
    root.innerHTML = `
    <div id="mhVista" aria-hidden="true"><img id="mhView" alt=""><img id="mhGuard" alt=""></div>
    <header class="mh-top"><button type="button" id="mhBack" aria-label="回主城" hidden></button><div class="mh-purse"><span aria-label="魂晶">${icon("soul")}<b id="mhSouls"></b></span><span aria-label="強化石">${icon("stone")}<b id="mhStones"></b></span></div><button type="button" id="mhBooks" aria-label="圖鑑">${icon("codex")}</button><button type="button" id="mhSettings" aria-label="設定">${icon("settings")}</button></header>
    <section class="mh-screen" id="mhCity" aria-label="主城"><h1>無盡塔防</h1><p id="mhNote" role="status"></p><button type="button" id="mhPlay"><b></b><small></small></button></section>
    <section class="mh-screen" id="mhHeroes" aria-label="英雄" hidden></section>
    <section class="mh-screen mh-page" id="mhEndless" aria-label="無盡" hidden><h2>無盡</h2><p id="mhBest"></p>
      <div class="mh-end-map"><button type="button" data-turn="-1" aria-label="上一個戰場">‹</button><figure><img id="mhStageImage" alt=""><figcaption id="mhStageLabel"></figcaption></figure><button type="button" data-turn="1" aria-label="下一個戰場">›</button></div>
      ${segment("long", [["endless", "一直守"], ["twelve", "守 12 波"]], "打多久")}${segment("difficulty", LEVELS, "難度")}<p id="mhBoss"></p>${segment("endauto", [["no", "自己打"], ["yes", "全自動"]], "誰來打")}
      <button id="mhDefend" class="mh-confirm" type="button">開始守城</button></section>
    <section class="mh-screen mh-page" id="mhBookshelf" aria-label="圖鑑" hidden><h2>圖鑑</h2>${BOOKS.map(([id, name, text, img]) => `<button type="button" class="mh-book" data-book="${id}">${icon(img)}<span><b>${name}</b><small>${text}</small></span></button>`).join("")}</section>
    <nav class="mh-nav" aria-label="主選單">${NAV.map(([id, label, img]) => `<button type="button" data-mh="${id}">${icon(img)}<span>${label}</span></button>`).join("")}</nav>`;
    root.querySelectorAll("[data-mh]").forEach(b => b.onclick = () => go(b.dataset.mh === page ? "city" : b.dataset.mh));
    $("mhSettings").onclick = () => api.settings(); $("mhBack").onclick = () => go("city"); $("mhBooks").onclick = () => go(page === "books" ? "city" : "books"); $("mhPlay").onclick = () => api.play(next().id);
    root.querySelectorAll("[data-book]").forEach(b => b.onclick = () => ({ beasts: () => win.TDEnemyCodex.open(), lore: () => api.codex(), marks: () => campaign("milestones"), board: () => api.board(), guide: () => api.guide() })[b.dataset.book]());
    root.querySelectorAll("[data-turn]").forEach(b => b.onclick = () => { const n = list().length; map = (map + Number(b.dataset.turn) + n) % n; endless(); });
    root.querySelectorAll("[data-difficulty]").forEach(b => b.onclick = () => { level = b.dataset.difficulty; endless(); }); root.querySelectorAll("[data-endauto]").forEach(b => b.onclick = () => { auto = b.dataset.endauto === "yes"; endless(); }); root.querySelectorAll("[data-long]").forEach(b => b.onclick = () => { long = b.dataset.long; map = Math.min(map, list().length - 1); endless(); });
    $("mhDefend").onclick = () => api.endless(list()[map], level, auto, long === "twelve");
  }
  // 12 波的關卡只編了前三個戰場，無盡十個都能守
  const list = () => long === "twelve" ? win.TDCampaign.maps.slice(0, 3) : win.TDCampaign.maps;
  const cleared = () => win.TDProgression.inspect(api.loadMeta()).cleared, next = () => { const c = cleared(); return win.TDCampaign.stages.find(s => !c[s.id]) || win.TDCampaign.stages[99]; };
  const active = () => !!(host && host.classList.contains("show") && root.isConnected);
  function detach() { if (host) host.classList.remove("mh-host"); root.remove(); host = null; }
  function present(id) { if (!api) return; detach(); host = $(id); host.append(root); host.classList.add("mh-host"); if (!root.children.length) build(); go("city"); }
  const press = (key, v) => root.querySelectorAll(`[data-${key}]`).forEach(b => b.setAttribute("aria-pressed", String(b.dataset[key] === v)));
  function endless() {
    const m = list()[map], meta = api.loadMeta(); press("long", long); press("difficulty", level); press("endauto", auto ? "yes" : "no"); $("mhBest").textContent = long === "twelve" ? "守完 12 波就贏，中間會挑祝福" : `每 10 波選祝福、拿 2 石。紀錄 ${meta.bestByDiff?.[level] || 0} 波`;
    $("mhStageImage").src = api.preview(m.id); $("mhStageImage").alt = m.label; $("mhStageLabel").textContent = m.label; $("mhBoss").textContent = LEVELS.find(l => l[0] === level)[2] + (long === "twelve" ? "。" : `，每 ${win.TD.config.DIFFICULTIES[level].bossEvery} 波換一位首領。`);
  }
  function refresh() {
    if (!active()) return; const m = api.loadMeta(), p = win.TDProgression.inspect(m), s = next(), all = p.cleared[s.id]; $("mhSouls").textContent = m.soulCrystal; $("mhStones").textContent = p.stones; $("mhPlay").querySelector("b").textContent = all ? "再守一次王城" : `第 ${s.id} 關　開戰`; $("mhPlay").querySelector("small").textContent = `${s.mapName}　守 ${s.finalWave} 波${s.finale ? "　首領" + s.finale.name : ""}`;
    $("mhNote").textContent = p.accessoryRefund && !p.accessoryRefundSeen ? `英雄飾品強化收掉了，${p.accessoryRefund} 顆強化石全部還你` : ""; $("mhView").src = api.vista(s.mapId); $("mhGuard").src = api.guard();
    if (page === "heroes" && win.TDHeroHall) win.TDHeroHall.render($("mhHeroes"), { loadMeta: api.loadMeta, owned: api.owned, detail: api.detail, summon: api.summon }); if (page === "endless") endless();
  }
  function campaign(mode) { api.noted(); win.TDJourney.open("diff", mode); }
  function go(key) {
    if (key === "stages" || key === "growth") return campaign(key === "growth" ? "growth" : "stages");
    page = key; root.dataset.screen = key; $("mhBack").hidden = key === "city"; for (const [n, id] of [["city", "mhCity"], ["heroes", "mhHeroes"], ["endless", "mhEndless"], ["books", "mhBookshelf"]]) $(id).hidden = key !== n; for (const b of root.querySelectorAll("[data-mh]")) b.setAttribute("aria-current", String(b.dataset.mh === key)); $("mhBooks").setAttribute("aria-current", String(key === "books")); refresh();
  }
  function mount(callbacks) {
    api = callbacks; if ($("diffOverlay").classList.contains("show")) present("diffOverlay"); $("journey").addEventListener("close", refresh);
    document.addEventListener("keydown", e => { if (!active() || document.querySelector("dialog[open],#gachaOverlay.show,#heroDetailOverlay.show")) return; if (e.key === "Escape" && page !== "city") { e.stopPropagation(); e.preventDefault(); go("city"); } }, true);
  }
  win.TDHome = Object.freeze({ mount, active, detach, present, refresh, back() { if (!active() || page === "city") return false; go("city"); return true; } });
})(window);
