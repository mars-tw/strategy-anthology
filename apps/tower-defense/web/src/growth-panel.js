/* Permanent loadout editor. The journey modal owns storage, roster and navigation. */
(function (root) {
  "use strict";
  const progress = root.TDProgression;
  const sessions = new WeakMap();
  const groups = { tower: "塔專精", goddess: "女神", talent: "天賦", equipment: "裝備", party: "出戰", journey: "里程碑" };
  const PARTY_KEY = "td_auto_party_v1";
  const guards = {
    ward: ["守護屏障", "起始生命", 5],
    heal: ["生命泉源", "每波守住後回復生命", 2],
    repel: ["聖光反擊", "聖光反擊傷害", 5],
  };
  const paths = {
    economy: ["金幣", "起始金幣", 3, "", "judgment"],
    control: ["拖慢", "緩速時間", 2.5, "%", "freeze"],
    damage: ["火力", "防禦塔傷害", 1, "%", "meteor"],
  };
  const collections = [
    ["選關", [
      ["expeditionHero", "限定英雄", "通過第 10 關"],
      ["expeditionEquipment", "遠征護符", "打倒第 30 關終戰首領並通關"],
      ["expeditionSkin", "限定外觀", "通過第 50 關"],
    ]],
    ["無盡", [
      ["endlessHero", "限定英雄", "單局守完第 20 波"],
      ["endlessEquipment", "無盡長弓", "第 30 波起擊敗首領並守完該波"],
      ["endlessSkin", "限定外觀", "單局守完第 40 波"],
    ]],
  ];
  const bonus = { common: 3, fine: 4, epic: 5, legendary: 6, limited: 6 };
  const own = (items, id) => typeof id === "string" && Object.prototype.hasOwnProperty.call(items, id);
  const element = (tag, cls, ...children) => {
    const node = document.createElement(tag);
    if (cls) node.className = "growth-" + cls;
    node.append(...children.filter(c => c != null));
    return node;
  };
  const box = (cls, ...kids) => element("div", cls, ...kids);
  const note = text => element("p", "note", text);
  function art(src) {
    const img = element("img", "art");
    img.alt = "";
    img.src = src;
    img.draggable = false;
    return img;
  }
  function rankBar(value, max) {
    const bar = element("meter", "meter");
    bar.min = 0;
    bar.max = max;
    bar.value = value;
    bar.setAttribute("aria-label", "目前進度 " + value + " / " + max);
    return bar;
  }
  function button(key, label, click, options = {}) {
    const btn = element("button", options.gold ? "buy" : "choice", label);
    btn.type = "button";
    btn.dataset.growth = key;
    if (options.selected != null) btn.setAttribute("aria-pressed", String(options.selected));
    if (options.name) btn.setAttribute("aria-label", options.name);
    btn.disabled = !!options.disabled;
    btn.addEventListener("click", click);
    return btn;
  }
  function ownedHeroes(api) {
    return [...new Set(api.owned())].filter(id => own(root.HEROES, id));
  }
  function readParty(roster) {
    try {
      const saved = JSON.parse(root.localStorage.getItem(PARTY_KEY));
      if (Array.isArray(saved)) {
        const valid = [...new Set(saved)].filter(id => roster.includes(id));
        if (valid.length) return valid;
      }
    } catch { /* An unavailable or invalid preference means the full roster. */ }
    return null;
  }
  function transactionId() {
    return root.crypto?.randomUUID?.() || "growth-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  }

  function render(container, api) {
    const state = sessions.get(container) || { group: "tower", tower: "arrow", hero: null };
    sessions.set(container, state);
    const meta = api.loadMeta();
    const p = progress.inspect(meta);
    const roster = ownedHeroes(api);
    if (!roster.includes(state.hero)) state.hero = roster[0] || null;
    const panel = element("section", "panel");
    panel.setAttribute("aria-label", "養成");
    // Focus follows the replacement button. Holding Enter must not buy each new rank.
    panel.addEventListener("keydown", event => {
      if (event.repeat && event.key === "Enter" && event.target.closest(".growth-buy")) event.preventDefault();
    });
    const message = element("div", "status");
    message.setAttribute("role", "status");
    message.setAttribute("aria-live", "polite");
    const flash = state.flash;
    function redraw() {
      const current = panel.contains(document.activeElement) ? document.activeElement.dataset.growth : null;
      render(container, api);
      if (current) {
        const replacement = [...container.querySelectorAll("[data-growth]")].find(n => n.dataset.growth === current);
        if (replacement && !replacement.disabled) replacement.focus({ preventScroll: true });
      }
    }
    function select(key, value) {
      state[key] = value;
      state.flash = "";
      redraw();
    }
    function transact(method, request, confirmation) {
      if (state.writing || !container.contains(panel)) return;
      const current = api.loadMeta();
      const currentHero = request.heroId || (request.kind === "equipment" ? request.target.split(":")[0] : null);
      if (currentHero && !ownedHeroes(api).includes(currentHero)) {
        state.flash = "英雄名單剛剛變了，再選一次。";
        redraw();
        return;
      }
      // Never apply a stale price after the wallet has changed elsewhere.
      if (method === "spend" && progress.costFor(current, request.kind, request.target) !==
        progress.costFor(meta, request.kind, request.target)) {
        state.flash = "價格變了，看一下再按。";
        redraw();
        return;
      }
      const id = transactionId();
      const result = progress[method](current, { ...request, transactionId: id });
      if (!result.ok) {
        state.flash = "剛剛有變動，再選一次。";
        redraw();
        return;
      }
      // Trust the persisted receipt. The host may report success for a dropped
      // write, or throw in a post-save callback after the wallet was committed.
      let saved = false, checked = false;
      state.writing = true;
      try {
        try { api.saveMeta(result.meta, { id, type: method, ...request }); } catch { /* Verify the receipt below. */ }
        const persisted = api.loadMeta()?.progression?.transactions;
        checked = Array.isArray(persisted);
        saved = checked && persisted.includes(id);
      } catch { /* Keep the original view when the save cannot be read. */ }
      finally { state.writing = false; }
      if (!saved) {
        message.dataset.error = "true";
        message.textContent = checked ? "無法儲存，東西都還在，等一下再試。" : "無法確認存檔，請先回主城查看進度。";
        return;
      }
      state.flash = confirmation;
      api.refresh?.();
      if (container.contains(panel)) redraw();
      return true;
    }

    function upgrade(kind, target, name, rank) {
      const price = progress.costFor(meta, kind, target);
      const talent = kind === "talent";
      const wallet = talent ? p.talentPoints : p.stones;
      const locked = !p.unlocks[kind];
      const label = locked ? progress.THRESHOLDS[kind] + " 波開放" : price === null ? "已滿階"
        : wallet < price ? "還差 " + (price - wallet) + (talent ? " 點" : " 石")
        : talent ? "投入 1 點" : (rank ? "升至 " + (rank + 1) + " 階" : "開放第 1 階") + " · " + price + " 石";
      const key = "buy-" + kind + "-" + target;
      return button(key, label, event => {
        // A wide upgrade button can receive the second tap outside the global
        // spatial guard. Protect the new price, without delaying other purchases.
        const last = state.stonePurchase;
        const at = Math.min(event.timeStamp || Infinity, root.performance.now());
        if (event.detail && last && last.key === key && price !== last.price && at < last.until) return;
        const done = transact("spend", { kind, target },
          name + (talent ? "已投入 1 點。" : "已升至第 " + (rank + 1) + " 階。"));
        if (!done || talent || !event.detail) return;
        const purchase = state.stonePurchase = { key, price, until: Infinity };
        root.requestAnimationFrame(() => root.requestAnimationFrame(() => {
          purchase.until = root.performance.now() + (root.TDTapGuard?.wait || 550);
        }));
      }, { gold: true, disabled: price === null || wallet < price, name: name + " · " + label });
    }

    function towerView() {
      const tower = root.TOWERS[state.tower];
      const id = tower.id, rank = p.towers[id] || 0;
      const palette = box("palette");
      for (const t of Object.values(root.TOWERS)) {
        const choice = button("tower-" + t.id, t.name, () => select("tower", t.id), { selected: t.id === id });
        choice.prepend(art("assets/stage/ui/t_" + t.id + "1.webp"));
        palette.append(choice);
      }
      const options = box("actions");
      const branches = tower.support ? [["A", "射程"]] : [["A", "傷害"], ["B", "射程"]];
      for (const [branch, stat] of branches) {
        const selected = rank > 0 && p.branches[id] === branch;
        options.append(button("branch-" + branch, stat + " +" + 4 * rank + "%",
          () => transact("equip", { kind: "tower", target: id, branch }, tower.name + "已切換至" + stat + "專精。"),
          { selected, disabled: !rank || selected }));
      }
      return [box("feature", art("assets/stage/ui/t_" + id + (rank >= 3 ? 3 : rank >= 1 ? 2 : 1) + ".webp"),
        box("detail", element("h4", "", tower.name + " · " + rank + " / 3 階"),
          note(tower.support ? "支援塔每階增加 4% 射程。" : "每階增加 4% 傷害或射程，可免費切換。"),
          rankBar(rank, 3), options, upgrade("tower", id, tower.name, rank))),
      palette];
    }
    function guardianView() {
      const active = guards[p.activeGuard]?.[0] || "還沒選";
      const list = box("cards");
      for (const [id, [name, label, value]] of Object.entries(guards)) {
        const rank = p.goddess[id] || 0;
        const selected = p.activeGuard === id;
        const card = box("card", element("h4", "", name + " · " + rank + " / 3 階"),
          note(label + " +" + value * rank + "（每階 +" + value + "）"), rankBar(rank, 3),
          upgrade("goddess", id, name, rank),
          button("guard-" + id, selected ? "守護中" : "選用" + name,
            () => transact("equip", { kind: "goddess", target: id }, "已選用" + name + "。"),
            { selected, disabled: !rank || selected }));
        list.append(card);
      }
      return [box("guardian", art("assets/core/goddess.png"), box("detail",
        element("h4", "", "守護女神 · " + active), note("每局選用一種能力，仍可用金幣升級女神。"))), list];
    }
    function talentView() {
      const list = box("cards");
      for (const [id, [name, label, amount, unit, image]] of Object.entries(paths)) {
        const rank = p.talents[id];
        list.append(box("card", box("line", art("assets/stage/ui/sk_" + image + ".webp"),
          element("h4", "", name + " · " + rank + " / 15")),
          note(label + " +" + amount * rank + unit + "（每點 +" + amount + unit + "）"), rankBar(rank, 15),
          upgrade("talent", id, name, rank)));
      }
      const spent = Object.values(p.talents).reduce((a, v) => a + v, 0);
      const nextAt = 12 + (spent + p.talentPoints) * 24;
      return [note(spent + p.talentPoints === 30 ? "已取得全部 30 點天賦。" :
        "再守住 " + (nextAt - p.totalWaves) + " 波可獲 1 點，最多共 30 點。"), list,
      button("resetTalents", "免費重配 · 取回 " + spent + " 點", () =>
        transact("spend", { kind: "resetTalents" }, "已取回 " + spent + " 點天賦。"), { disabled: !spent })];
    }
    function equipmentView() {
      if (!roster.length) return [note("現在沒有可穿戴裝備的英雄，先去召喚一位。")];
      const heroId = state.hero;
      const hero = root.HEROES[heroId];
      const picker = element("select", "select");
      picker.setAttribute("aria-label", "選擇英雄");
      picker.dataset.growth = "hero";
      for (const id of roster) {
        const option = element("option", "", root.HEROES[id].name);
        option.value = id;
        picker.append(option);
      }
      picker.value = heroId;
      picker.onchange = () => select("hero", picker.value);
      const list = box("cards");
      for (const [slot, name, stat] of [["weapon", "武器", "攻擊"], ["accessory", "護符", "出手速度"]]) {
        const key = heroId + ":" + slot, current = p.equipped[key];
        const rank = p.slots[key] || 0;
        const item = progress.ITEMS[current];
        const extra = item ? bonus[item.quality] + rank * 2 : 0;
        const card = box("card", element("h4", "", slot === "weapon" ? name + "欄 · " + rank + " / 4 階" : name),
          note((item?.name || "未穿戴") + " · " + stat + " +" + extra + "%"));
        if (slot === "weapon") card.append(rankBar(rank, 4), upgrade("equipment", key, hero.name + name + "欄", rank));
        const items = Object.entries(progress.ITEMS).filter(([id, entry]) => entry.slot === slot && p.inventory[id]);
        if (!items.length) card.append(note("目前沒有" + name + "。打倒首領、把那一波守完，就有機會拿到裝備。"));
        for (const [id, entry] of items) {
          const wearing = id === current;
          const used = Object.values(p.equipped).filter(i => i === id).length;
          const available = p.inventory[id] - used;
          const action = wearing ? "卸下" : available ? "穿戴" : "別人穿著";
          const pick = button("item-" + id, action + " · " + entry.name + " +" + (bonus[entry.quality] + rank * 2) + "%",
            () => transact("equip", { heroId, itemId: wearing ? null : id, slot },
              hero.name + "已" + action + entry.name + "。"), { selected: wearing, disabled: !wearing && !available });
          pick.prepend(art("assets/items/r93/"+id+".png"));
          card.append(pick);
        }
        list.append(card);
      }
      const actor=root.TDLimited?.variant(heroId,p.skins[heroId]) || heroId;
      return [box("equipment-hero", root.TDStageShow.showcase(actor,hero.name), box("detail", picker,
        note(hero.role==="melee"?"近戰":"遠攻"),
        note("武器增加傷害，護符加快出手。武器欄每階多 2% 傷害，換武器也保留。"))), list,
      note("打倒首領、守完那一波，有 30% 機會掉裝備。已經連續 " + p.dropMisses + " 次沒掉，第 4 次一定有。")];
    }
    function portrait(heroId) {
      return root.TDLimited?.portrait(heroId, p.skins[heroId]) || root.HEROES[heroId].portrait;
    }
    function partyView() {
      if (!roster.length) return [note("先召喚英雄，就能在這裡排全自動出戰的順序。")];
      const saved = readParty(roster);
      const active = saved || roster;
      function update(ids) {
        const latest = ownedHeroes(api);
        if (ids && (!ids.length || ids.some(id => !latest.includes(id)))) {
          state.flash = "英雄名單剛剛變了，再選一次。";
        } else {
          try {
            if (ids) root.localStorage.setItem(PARTY_KEY, JSON.stringify(ids));
            else root.localStorage.removeItem(PARTY_KEY);
            state.flash = ids ? "已儲存出戰順序，下一局生效。" : "已恢復全員出戰，新英雄也會加入。";
          } catch {
            message.dataset.error = "true";
            message.textContent = "無法儲存，出戰名單沒有變，等一下再試。";
            return;
          }
        }
        redraw();
      }
      const cards = box("cards");
      for (const id of [...active, ...roster.filter(id => !active.includes(id))]) {
        const hero = root.HEROES[id], index = active.indexOf(id);
        const skin = root.TDLimited?.skins[id];
        const selected = index >= 0;
        const details = box("detail", element("h4", "", hero.name),
          note((selected ? "第 " + (index + 1) + " 位" : "候補") + " · " + (hero.role === "melee" ? "近戰" : "遠攻")));
        const card = box("card", box("line", art(portrait(id)), details),
          box("actions",
            button("first-" + id, "排首位", () => update([id, ...active.filter(other => other !== id)]),
              { disabled: index === 0, name: hero.name + "排首位" }),
            button("party-" + id, selected ? "移至候補" : "加入出戰",
              () => update(selected ? active.filter(other => other !== id) : [...active, id]),
              { disabled: selected && active.length === 1, name: hero.name + (selected ? "移至候補" : "加入出戰") })));
        if (skin && p.limited[skin]) {
          const wearing = p.skins[id] === skin;
          card.append(button("skin-" + id, wearing ? "換回原造型" : "換上" + root.TDLimited.styles[id],
            () => transact("equip", { kind: "skin", target: id, heroId: id, skin: wearing ? null : skin },
              hero.name + "已更換造型，下一局生效。"), { selected: wearing }));
        }
        cards.append(card);
      }
      return [note("全自動出戰 " + active.length + " / " + roster.length +
        " 位。只改這支手機的自動出戰順序。"),
      button("all-party", saved ? "恢復全員出戰" : "全員出戰中", () => update(null), { disabled: !saved }), cards];
    }
    function milestoneView() {
      const list = box("cards");
      for (const [title, rows] of collections) {
        const card = box("card", element("h4", "", title));
        for (const [key, name, rule] of rows) {
          const heroKey=key.startsWith("expedition")?"expeditionHero":"endlessHero";
          const thumb=key.endsWith("Equipment") ? "assets/items/r93/"+key+".png" : root.TDLimited?.portrait(heroKey,key.endsWith("Skin"));
          card.append(box("milestone", box("loot-icon",thumb?art(thumb):null,element("strong", "", name)), element("span", p.limited[key] ? "done" : "condition",
            p.limited[key] ? "已取得" : rule)));
        }
        list.append(card);
      }
      const goals = box("timeline");
      for (const [key, at] of Object.entries(progress.THRESHOLDS)) {
        goals.append(box(p.unlocks[key] ? "done" : "condition", key === "hero" ? "英雄" : groups[key],
          element("small", "", p.unlocks[key] ? "已開放" : at + " 波")));
      }
      return [goals, note("遠征與無盡合計守波。中途失守仍保留已守完的波數。"),
        list, note("強化石進度 " + p.stoneRemainder + " / 4 波。遠征通關或無盡守完首領波才計入。「一直守」每過 10 波再拿 2 顆。")];
    }

    const nav = box("nav");
    nav.setAttribute("role", "group");
    nav.setAttribute("aria-label", "養成項目");
    for (const [id, text] of Object.entries(groups)) {
      nav.append(button("group-" + id, text, () => select("group", id), { selected: state.group === id }));
    }
    const disabled = own(progress.THRESHOLDS, state.group) && !p.unlocks[state.group];
    if (flash) message.dataset.feedback = "true";
    message.textContent = flash || (disabled ? "再守住 " + (progress.THRESHOLDS[state.group] - p.totalWaves) +
      " 波，就能開放" + groups[state.group] + "。" : "選好之後，下一局開始算。");
    const views = { tower: towerView, goddess: guardianView, talent: talentView, equipment: equipmentView, party: partyView, journey: milestoneView };
    panel.append(box("head", element("span", "", "累計守住 " + p.totalWaves + " 波")),
      box("wallet", ...[["魂晶", meta.soulCrystal || 0], ["強化石", p.stones], ["天賦點", p.talentPoints]].map(
        ([label, value], i) => box("count", art("assets/items/r93/" + ["soul","stone","talent"][i] + ".png"), element("span", "", label), element("strong", "", String(value))))),
      nav, message, ...views[state.group]());
    container.replaceChildren(panel);
  }

  root.TDGrowthPanel = Object.freeze({ render });
})(window);
