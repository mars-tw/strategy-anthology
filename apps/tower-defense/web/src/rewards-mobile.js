/* Read-only presentation layer. Keep all original action nodes, handlers and IDs. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const overlay = $("overlay"), meta = $("metaResult"), reveal = $("reveal");
  if (!overlay || !meta || !reveal || overlay.querySelector(".spoils-board")) return;
  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  const icon = (id, cls="") => {
    const img = make("img", cls);
    img.alt = "";
    img.draggable = false;
    img.src = "assets/items/r93/" + id + ".png";
    return img;
  };
  function watch(el, render) {
    const update = () => { if (el.classList.contains("show")) render(); };
    new MutationObserver(update).observe(el, {attributes:true, attributeFilter:["class"]});
    update();
  }
  // The same control may be moved by the existing automation or ad workflow.
  // Do not clone or proxy it. Its click handler and its disabled state must survive.
  const frame = make("section","spoils-board");
  const heading = make("header","spoils-top");
  const title = make("div","spoils-title");
  const mode = make("div","spoils-mode");
  const crest = icon("cup","spoils-crest");
  title.append(mode,$("resultTitle"));
  heading.append(crest,title);
  const stats = overlay.querySelector(".res");
  const metrics = [["waves","波次",$("finalWave")],["star","得分",$("finalScore")]];
  stats.replaceChildren(...metrics.map(([id,label,value]) => {
    const metric = make("div","spoils-metric");
    metric.append(icon(id),make("span","",label),value);
    return metric;
  }));
  const actions = make("footer","spoils-actions");
  const extra = make("div","spoils-extra");
  const path = make("div","spoils-path");
  const secondary = make("div","spoils-secondary");
  path.append($("restartBtn"),$("nextExpeditionBtn"));
  secondary.append($("journeyResults"),$("mainMenuBtn"));
  actions.append(extra,$("deathCtaBtn"),secondary,path);
  frame.append(heading,stats,meta,actions);
  overlay.append(frame);

  function rewardTile(id, value, label) {
    const tile = make("div","spoils-tile");
    tile.append(icon(id),make("strong","","+" + value),make("span","",label));
    return tile;
  }
  function renderResult() {
    if (meta.querySelector(".spoils-detail")) return;
    const state = window.TD?.state?.() || {};
    const rewards = state.permanentAwards || {};
    const victory = overlay.classList.contains("campaign-won") || !!state.victory ||
      (window.PlayLocale?.original(overlay,"aria-label")||overlay.getAttribute("aria-label"))?.includes("勝利");
    frame.classList.toggle("defeated",!victory);
    crest.src = icon(victory ? "cup" : "defeat").src;
    const diff = window.TD?.getDifficulty?.()?.label;
    mode.textContent = [state.stageId ? "第 " + state.stageId + " 關" : state.mode === "classic" ? "無盡" : "無盡　守 12 波",
      diff && (diff+"難度"),rewards.firstClear && "首次通關"].filter(Boolean).join("　·　");
    path.classList.toggle("has-next",!$("nextExpeditionBtn").hidden);
    const line = meta.querySelector(".journey-earned");
    extra.replaceChildren();
    const tiles = make("div","spoils-loot");
    const souls = (state.runSoulEarned || 0) + (state.runMissionSoulEarned || 0) + (state.runOperationSoulEarned || 0);
    tiles.append(rewardTile("soul",souls,"守波與任務"));
    if (rewards.stones) tiles.append(rewardTile("stone",rewards.stones,"強化石"));
    if (rewards.talents) tiles.append(rewardTile("talent",rewards.talents,"天賦點"));
    for (const id of new Set(rewards.drops || [])) {
      const item = window.TDProgression?.ITEMS?.[id];
      if (item && /^(?:weapon|accessory)-(?:common|fine|epic|legendary)$/.test(id)) {
        tiles.append(rewardTile(id,rewards.drops.filter(x=>x===id).length,item.name));
      }
    }
    const detail = make("details","spoils-detail");
    detail.append(make("summary","","完整戰報"));
    const review = meta.querySelector(".run-review");
    const highlight = make("section","spoils-highlight");
    if (line) {
      // Keep combo summaries and unlock announcements immediately visible.
      const summary = line.firstElementChild;
      if (summary && !summary.querySelector("img")) {
        summary.textContent = summary.textContent.split("　·　")
          .filter(t=>!/^首次通關$|^強化石 \+|^天賦 \+/.test(t)).join("　·　");
      }
      const summaryBox=make("div","spoils-summary");
      summaryBox.append(...line.querySelectorAll(":scope > div"));
      highlight.append(summaryBox);
      if(line.querySelector("button")) extra.append(line);
    }
    if (review) highlight.append(review);
    const share = meta.querySelector(".share-row");
    if (share) {
      const copy=share.querySelector("button");
      if (copy) copy.textContent="複製戰績";
    }
    detail.append(...meta.children);
    meta.replaceChildren(tiles,highlight,detail);
    meta.scrollTop=0;
  }
  watch(overlay,renderResult);
  // A repeated result can redraw its contents without changing the overlay state.
  new MutationObserver(()=>{
    if (overlay.classList.contains("show") && meta.querySelector(".settled-souls")) renderResult();
  }).observe(meta,{childList:true});

  const chest=$("chest");
  chest.querySelector(".chest-body").replaceChildren(icon("chest"));
  chest.querySelector(".chest-hint").textContent="點一下打開";
  chest.prepend(make("div","summon-title","英雄召喚"));
  const badge=make("div","summon-badge");
  $("revealName").before(badge);
  watch(reveal,()=>{
    const name=$("revealName"), tier=$("revealRarity");
    const hero=$("revealHero").querySelector("img");
    if (!hero || !hero.alt) return;
    const suffix=name.textContent.slice(hero.alt.length).trim();
    name.textContent=hero.alt;
    badge.textContent=suffix;
    badge.hidden=!suffix;
    const text=tier.textContent;
    const stars=tier.querySelector(".summon-stars") ? 0 : Number(tier.dataset.stars) || 0;
    if (stars) {
      const row=make("span","summon-stars");
      row.setAttribute("aria-label",stars+" 星");
      for(let i=0;i<stars;i++)row.append(icon("star"));
      tier.replaceChildren(row,make("span","",text));
    }
  });
})();
