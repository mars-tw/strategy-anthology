/* Collection scene for the mobile hub. The host owns the summon, permanent
 * wallet, roster and detail overlay. This view only stores browsing state. */
(function (win) {
  "use strict";
  const screens = new WeakMap();
  const elements = { physical: "物理", fire: "火焰", thunder: "雷電", ice: "寒冰" };
  const filters = { all: "全部", owned: "已擁有", missing: "未取得", limited: "限定" };
  const limited = {
    expeditionHero: { title: "遠征限定", source: "通過遠征第 10 關" },
    endlessHero: { title: "無盡限定", source: "無盡單局守完 20 波" },
  };
  const currency = "assets/items/r93/soul.png";
  const star = "assets/items/r93/star.png";
  const natural = n => Number.isSafeInteger(n) && n > 0 ? n : 0;

  function el(tag, cls, ...parts) {
    const e = document.createElement(tag);
    if (cls) e.className = "hh-" + cls;
    e.append(...parts.filter(part => part != null));
    return e;
  }
  const div = (cls, ...parts) => el("div", cls, ...parts);
  function img(src, alt = "") {
    const image = el("img", "image");
    image.alt = alt;
    image.src = src;
    image.draggable = false;
    return image;
  }
  function button(cls, label, onClick, ...parts) {
    const result = el("button", cls, ...parts);
    result.type = "button";
    result.setAttribute("aria-label", label);
    result.addEventListener("click", onClick);
    return result;
  }
  function stars(count) {
    const line = div("stars");
    line.setAttribute("aria-hidden", "true");
    for (let i = 0; i < count; i++) line.append(img(star));
    return line;
  }
  function spawnStatus(meta) {
    const { firstFree, cost, pityLegendary } = win.GACHA;
    const price = firstFree && !natural(meta.gachaCount) ? 0 : cost;
    const pity = Math.min(pityLegendary - 1, natural(meta.gachaPity));
    return { price, pity, wallet: natural(meta.soulCrystal), remaining: pityLegendary - pity };
  }
  function summary(hero, owned, meta) {
    const rarity = win.HERO_RARITY[hero.rarity];
    const event = limited[hero.id];
    const bond = meta.heroProgress?.[hero.id];
    const costume = meta.progression?.skins?.[hero.id];
    return {
      hero, owned, rarity, event,
      level: Math.max(1, natural(bond?.level)),
      source: event?.source || "召喚時有機會獲得",
      actor: win.TDLimited?.variant(hero.id,costume) || hero.id,
      image: win.TDLimited?.portrait(hero.id, costume) || hero.portrait,
      stand: win.TDStageArt?.stand(costume || hero.id),
      style: event && costume === win.TDLimited.skins[hero.id] ? win.TDLimited.styles[hero.id] : "",
    };
  }

  function preview(data, api) {
    if (!data) return div("empty", img(star), el("b", "", "這裡還沒有英雄"));
    const { hero, rarity, style, event, owned, source, level } = data;
    const stage = div("feature");
    stage.dataset.rarity = hero.rarity;
    stage.classList.add("hh-theater");
    const art=win.TDStageShow.showcase(data.actor,hero.name);
    const role=elements[hero.element]+" · "+(hero.role==="melee"?"近戰":"遠攻");
    const info=div("details",el("span","rarity",style || event?.title || rarity.label),
      el("h3","who",hero.name),stars(rarity.stars),
      el("span","role",role),el("p","desc",hero.desc));
    if(owned && typeof api.detail==="function") {
      const open=button("bond","查看"+hero.name+"的羈絆詳情",()=>{
        if(Array.from(api.owned()).includes(hero.id))api.detail(hero.id);
      },"羈絆 "+level+" 級");
      info.append(open);
    } else info.append(el("span","how",source));
    stage.append(art,info);
    return stage;
  }

  function showRules(host, trigger) {
    if (host.querySelector(".hh-rules")) return;
    const { cost, firstFree, pityLegendary, dupRefund } = win.GACHA;
    const panel = div("rules");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", "召喚規則");
    const sheet = div("sheet", el("h3", "", "召喚規則"));
    const rates = div("rates");
    const pool = Object.entries(win.HERO_RARITY);
    const total = pool.reduce((n, [, row]) => n + row.weight, 0);
    for (const [key, data] of pool) {
      const row = div("rate", el("span", "", data.label), el("b", "", data.weight * 100 / total + "%"));
      row.dataset.rarity = key;
      rates.append(row);
    }
    function close() {
      panel.remove();
      host.firstElementChild.inert = false;
      trigger.focus({ preventScroll: true });
    }
    const done = button("close", "關閉召喚規則", close, "知道了");
    sheet.append(rates,
      el("p", "", (firstFree ? "首抽免費，之後" : "") + "每次消耗 " + cost + " 顆魂晶。最先抽到的兩位一定不一樣。"),
      el("p", "", "連續 " + (pityLegendary - 1) + " 抽沒有傳說英雄，下一抽必得傳說。抽到重複英雄會退還 " + dupRefund + " 顆魂晶。"),
      el("p", "", "上面是每一抽的機率。限定英雄要靠闖關和無盡拿，這裡抽不到。"), done);
    panel.addEventListener("keydown", e => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
      if (e.key === "Tab") { e.preventDefault(); done.focus(); }
    });
    panel.append(sheet);
    host.firstElementChild.inert = true;
    host.append(panel);
    done.focus({ preventScroll: true });
  }

  function render(container, api) {
    const state = screens.get(container) || { filter: "all", selected: null, scroll: 0, busy: false };
    screens.set(container, state);
    const meta = api.loadMeta() || {};
    const roster = new Set(api.owned());
    const ids = [...new Set([...Object.keys(win.HEROES), ...Object.keys(win.TDLimited?.heroes || {})])];
    const profiles = ids.map(id => summary(win.HEROES[id], roster.has(id), meta));
    const collected = profiles.filter(p => p.owned).length;
    const { price, pity, wallet, remaining } = spawnStatus(meta);
    const frame = div("shell");
    const scene = div("scene");
    const sharedWallet = !!container.closest("#mhRoot")?.querySelector(".mh-top");
    const header = el("header", "head", el("h2", "", "英雄"),
      el("span", "amount", (sharedWallet ? "已收集 " : "") + collected + " / " + ids.length));
    if (!sharedWallet) {
      const bank = div("bank", img(currency), el("b", "", String(wallet)));
      bank.setAttribute("aria-label", wallet + " 顆魂晶");
      header.append(bank);
    }

    if (win.TDHeroDrill) {
      const drill = button("drill", "演武場，看英雄出招", () => win.TDHeroDrill.open(state.selected,meta.progression?.skins),
        img("assets/items/r93/heroDamage.png"), "演武場");
      header.append(drill);
    }
    const gallery = div("gallery");
    const menu = div("filters");
    menu.setAttribute("role", "group");
    menu.setAttribute("aria-label", "篩選英雄");
    const list = div("roster");
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "英雄收藏");
    const showcase = div("showcase");
    showcase.setAttribute("aria-live", "polite");
    const footer = el("footer", "bottom");
    const banner = el("span", "announcement");
    banner.setAttribute("role", "status");

    function pick(data) {
      state.selected = data?.hero.id || null;
      showcase.replaceChildren(preview(data, api));
      for (const tile of list.querySelectorAll("[data-hero]")) {
        tile.setAttribute("aria-pressed", String(tile.dataset.hero === state.selected));
      }
    }
    function switchGroup(key, restore) {
      state.filter = key;
      for (const tab of menu.children) tab.setAttribute("aria-pressed", String(tab.dataset.filter === key));
      const shown = profiles.filter(p => key === "owned" ? p.owned : key === "missing" ? !p.owned :
        key === "limited" ? !!p.event : true);
      const chosen = shown.find(p => p.hero.id === state.selected) || shown.find(p => p.owned) ||
        shown.find(p => p.hero.id === "wukong") || shown[0];
      list.replaceChildren();
      list.dataset.collection = key;
      for (const data of shown) {
        const { hero, rarity, owned, event } = data;
        const label = [hero.name, rarity.label, event?.title, owned ? "已擁有" : "未取得"].filter(Boolean).join("，");
        const tile = button("tile", label, () => pick(data),
          div("tile-art", img(data.image)), el("span", "name", hero.name));
        tile.dataset.hero = hero.id;
        tile.dataset.rarity = hero.rarity;
        tile.dataset.owned = String(owned);
        if (event) tile.append(el("span", "event", "限"));
        if (owned) tile.append(el("span", "check", img("assets/stage/ui/ic_check.webp")));
        if (key === "limited") tile.append(el("span", "obtain", owned ? "已取得" : event.source));
        list.append(tile);
      }
      if (!shown.length) {
        list.append(div("zero", key === "owned" ? "召喚第一位英雄，和你一起守城。" : "全部英雄都已加入隊伍。"));
      }
      pick(chosen);
      list.scrollTop = restore ? state.scroll : 0;
      const current = list.querySelector('[aria-pressed="true"]');
      if (current && (!restore || current.offsetTop >= list.scrollTop + list.clientHeight || current.offsetTop < list.scrollTop)) {
        list.scrollTop = Math.max(0, current.offsetTop - 3);
      }
    }
    for (const [key, text] of Object.entries(filters)) {
      const tab = button("filter", text, () => switchGroup(key, false), text);
      tab.dataset.filter = key;
      menu.append(tab);
    }
    list.addEventListener("scroll", () => { if (list.isConnected) state.scroll = list.scrollTop; }, { passive: true });
    gallery.append(menu, list);

    const pace = el("progress", "progress");
    pace.max = win.GACHA.pityLegendary;
    pace.value = pity;
    pace.setAttribute("aria-label", "傳說保底進度");
    const pityLine = div("pity-text", el("span", "", "傳說保底"),
      el("b", "", pity + " / " + pace.max), el("span", "help", "?"));
    const rates = button("pity", "召喚規則與機率", () => showRules(frame, rates), pityLine, pace,
      el("span", "remain", remaining === 1 ? "下一抽必得傳說" : "最多再 " + remaining + " 抽必得傳說"));
    const canPay = wallet >= price;
    const cost = price === 0 ? "免費召喚" : canPay ? "召喚一次" : "還差 " + (price - wallet) + " 魂晶";
    const action = button("summon", price ? cost + "，每抽 " + price + " 魂晶" : cost, () => {
      if (state.busy || !container.contains(frame)) return;
      state.busy = true;
      try {
        const latest = spawnStatus(api.loadMeta() || {});
        if (latest.price !== price || latest.wallet < price) { render(container, api); return; }
        if (api.summon() !== true) {
          banner.textContent = "這次沒召喚成功，魂晶沒有扣，等一下再試。";
          return;
        }
        const joined = Array.from(api.owned()).find(id => !roster.has(id));
        if (joined) {
          state.selected = joined;
          state.filter = "all";
          state.scroll = 0;
        }
        if (container.contains(frame)) render(container, api);
      } finally {
        state.busy = false;
      }
    }, el("strong", "", cost));
    action.disabled = !canPay;
    if (price) action.append(div("price", img(currency), String(price)));
    else action.prepend(img(star));
    footer.append(rates, action);
    scene.append(header, showcase, gallery, footer, banner);
    frame.append(scene);
    container.replaceChildren(frame);
    switchGroup(state.filter, true);
  }
  win.TDHeroHall = Object.freeze({ render });
})(window);
