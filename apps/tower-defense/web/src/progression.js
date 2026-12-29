/* R90 shared permanent progress. The caller commits the returned meta once.
 * No storage, clock, gameplay mutations or global random state in this module. */
(function (root, factory) {
  "use strict";
  if (typeof module !== "undefined" && module.exports) {
    require("./limited-heroes.js"); // Register non-enumerated IDs for offline reconciliation.
    module.exports = factory(require("./config.js"), require("./heroes.js"), require("./rules.js"), require("./campaign-data.js"));
  } else {
    root.TDProgression = factory(root, root, root.TDRules, root.TDCampaignData);
  }
})(typeof window !== "undefined" ? window : globalThis, function (cfg, heroes, rules, campaign) {
  "use strict";

  const VERSION = 2;
  const HISTORY = 64;
  const MAX = Number.MAX_SAFE_INTEGER;
  const THRESHOLDS = Object.freeze({ hero: 0, tower: 3, goddess: 6, talent: 12, equipment: 24 });
  const PRICES = Object.freeze({
    tower: Object.freeze([3, 6, 12]), goddess: Object.freeze([4, 8, 16]), equipment: Object.freeze([2, 4, 8, 12]),
  });
  const GUARDS = ["ward", "heal", "repel"];
  const PATHS = ["economy", "control", "damage"];
  const LIMITED = ["expeditionHero", "expeditionEquipment", "expeditionSkin", "endlessHero", "endlessEquipment", "endlessSkin"];
  const QUALITY = ["common", "fine", "epic", "legendary"];
  // Cumulative percent boundaries after a successful drop.
  const QUALITY_ROLLS = [[70, 95, 100], [40, 80, 97], [15, 60, 92]];
  const ITEMS = {};
  for (const [slot, name] of [["weapon", "戰刃"], ["accessory", "護符"]]) {
    QUALITY.forEach((quality, i) => {
      ITEMS[slot + "-" + quality] = { name: ["普通", "精良", "史詩", "傳說"][i] + name, slot, quality };
    });
  }
  ITEMS.expeditionEquipment = { name: "遠征護符", slot: "accessory", quality: "limited" };
  ITEMS.endlessEquipment = { name: "無盡長弓", slot: "weapon", quality: "limited" };
  Object.values(ITEMS).forEach(Object.freeze);
  Object.freeze(ITEMS);

  const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const record = o => o && typeof o === "object" && !Array.isArray(o);
  const uint = (n, max = MAX) => Number.isSafeInteger(n) && n >= 0 && n <= max;
  const count = (n, max) => uint(n, max) ? n : 0;
  const validId = id => typeof id === "string" && /^[A-Za-z0-9:._-]{1,64}$/.test(id) &&
    !["__proto__", "prototype", "constructor"].includes(id);
  const history = ids => Array.isArray(ids) ? ids.slice(-HISTORY).filter(validId) : [];
  const append = (ids, id) => [...ids.slice(1 - HISTORY), id];
  const issuedPoints = total => total < 12 ? 0 : Math.min(30, 1 + Math.floor((total - 12) / 24));
  const failed = (meta, reason) => ({ ok: false, reason, awards: {}, meta });
  const success = (meta, awards) => ({ ok: true, reason: "ok", awards, meta });

  function legacyProgress(meta, expeditionRecords) {
    const tasks = meta.beginnerMissions || {};
    const records = expeditionRecords?.records;
    let wins = 0;
    for (const map of ["plains", "canyon", "lava"]) {
      for (const difficulty of ["normal", "brutal", "endless"]) {
        wins += count(records?.[map + ":" + difficulty]?.completions, 100000);
      }
    }
    // Earlier save formats count the wave *reached*. Missions can overlap
    // expedition wins, so never add the three lower bounds together.
    return Math.max(wins * 12, tasks.wave3 === true ? 3 : tasks.firstWave === true ? 1 : 0,
      Math.max(0, count(meta.bestWave) - 1));
  }

  function descriptor(run) {
    if (!record(run) || !validId(run.runId)) return null;
    const mode = run.mode === "endless" ? "classic" : run.mode;
    const difficultyId = run.difficultyId == null ? "normal" : run.difficultyId;
    if (!["normal", "brutal", "endless"].includes(difficultyId)) return null;
    if (mode === "classic") return { runId: run.runId, mode, difficultyId, stageId: 0, finalWave: null };
    if (mode !== "expedition") return null;
    const stageId = run.stageId == null ? 0 : run.stageId;
    if (!uint(stageId, 100)) return null;
    const configuredWave = stageId === 0 ? 12 : campaign?.[stageId - 1]?.finalWave;
    const finalWave = run.finalWave == null ? configuredWave : run.finalWave;
    if (!uint(finalWave, 20) || !finalWave || (configuredWave && configuredWave !== finalWave)) return null;
    return { runId: run.runId, mode, difficultyId, stageId, finalWave };
  }

  function restoreRun(raw) {
    const run = descriptor(raw);
    if (!run || !uint(raw.wave, run.finalWave || MAX) || !uint(raw.lastBossWave, raw.wave)) return null;
    const bond = {};
    for (const id of Object.getOwnPropertyNames(heroes.HEROES)) {
      if (count(raw.bond?.[id])) bond[id] = raw.bond[id];
    }
    return { ...run, wave: raw.wave, lastBossWave: raw.lastBossWave, bond };
  }

  // Rebuild only the new namespace. R84/R89 wallets, roster, hero progress,
  // achievements, ad allowance and other caller-owned fields stay untouched.
  function migrate(meta, expeditionRecords) {
    const base = record(meta) ? meta : {};
    const source = record(base.progression) ? base.progression : {};
    const totalWaves = own(source, "totalWaves") ? count(source.totalWaves) : legacyProgress(base, expeditionRecords);
    const unlocks = Object.fromEntries(Object.entries(THRESHOLDS).map(([key, at]) => [key, totalWaves >= at]));
    const p = {
      version: VERSION, totalWaves, unlocks, stones: count(source.stones), stoneRemainder: count(source.stoneRemainder, 3),
      talentPoints: issuedPoints(totalWaves), talents: {}, towers: {}, branches: {}, goddess: {}, activeGuard: null,
      slots: {}, equipped: {}, skins: {}, inventory: {}, dropMisses: count(source.dropMisses, 3), limited: {}, cleared: {},
      recentRuns: history(source.recentRuns), transactions: history(source.transactions), activeRun: restoreRun(source.activeRun),
    };
    for (let id = 1; id <= 100; id++) if (source.cleared?.[id] === true) p.cleared[id] = true;
    for (const key of LIMITED) if (source.limited?.[key] === true) p.limited[key] = true;
    for (const key of ["expedition", "endless"]) {
      const hero = key + "Hero", skin = key + "Skin";
      if (p.limited[hero] && p.limited[skin] && source.skins?.[hero] === skin) p.skins[hero] = skin;
    }
    for (const id of Object.keys(cfg.TOWERS)) {
      const rank = count(source.towers?.[id], 3);
      if (rank && unlocks.tower) {
        p.towers[id] = rank;
        p.branches[id] = !cfg.TOWERS[id].support && source.branches?.[id] === "B" ? "B" : "A";
      }
    }
    for (const id of GUARDS) {
      const rank = count(source.goddess?.[id], 3);
      if (rank && unlocks.goddess) p.goddess[id] = rank;
    }
    if (typeof source.activeGuard === "string" && own(p.goddess, source.activeGuard)) p.activeGuard = source.activeGuard;
    // Points are derived from the milestones minus the allocations. Importing
    // or replaying a save cannot credit the same milestone twice.
    for (const id of PATHS) {
      p.talents[id] = Math.min(p.talentPoints, count(source.talents?.[id], 15));
      p.talentPoints -= p.talents[id];
    }
    for (const [id, item] of Object.entries(ITEMS)) {
      const quantity = item.quality === "limited" ? Number(p.limited[id] === true) : count(source.inventory?.[id]);
      if (quantity) p.inventory[id] = quantity;
    }
    if (unlocks.equipment) {
      // The tutorial item is never consumed. Also grant it when upgrading a legacy profile.
      if (!p.inventory["weapon-common"]) p.inventory["weapon-common"] = 1;
      const used = {};
      for (const id of Object.getOwnPropertyNames(heroes.HEROES)) {
        for (const slot of ["weapon", "accessory"]) {
          const key = id + ":" + slot;
          const rank = count(source.slots?.[key], 4);
          if (rank && slot === "weapon") p.slots[key] = rank;
          const item = source.equipped?.[key];
          if (typeof item === "string" && own(ITEMS, item) && ITEMS[item].slot === slot &&
            (used[item] || 0) < (p.inventory[item] || 0)) {
            p.equipped[key] = item;
            used[item] = (used[item] || 0) + 1;
          }
        }
      }
    }
    // 飾品欄以前加的是英雄生命，但英雄根本不會被打。花掉的強化石全數退回；
    // 退完欄位階數就不在了，所以同一份存檔再讀幾次都只退這一次。
    let refund = 0;
    for (const id of Object.getOwnPropertyNames(heroes.HEROES)) {
      refund += PRICES.equipment.slice(0, count(source.slots?.[id + ":accessory"], 4)).reduce((sum, n) => sum + n, 0);
    }
    if (refund) p.stones = Math.min(MAX, p.stones + refund);
    const refunded = count(source.accessoryRefund) + refund;
    if (refunded) p.accessoryRefund = refunded;
    if (refunded && !refund && source.accessoryRefundSeen === true) p.accessoryRefundSeen = true;
    return { ...base, progression: p };
  }

  function beginRun(meta, options) {
    const next = migrate(meta);
    const p = next.progression;
    const run = descriptor(options);
    if (!run || run.runId === p.activeRun?.runId || p.recentRuns.includes(run.runId)) return next;
    p.recentRuns = append(p.recentRuns, run.runId);
    p.activeRun = { ...run, wave: 0, lastBossWave: 0, bond: {} };
    return next;
  }

  function grantBond(next, growth, awards) {
    if (!Array.isArray(growth) || growth.length > Object.getOwnPropertyNames(heroes.HEROES).length) return false;
    const run = next.progression.activeRun;
    const seen = new Set();
    next.heroProgress = { ...next.heroProgress };
    for (const entry of growth) {
      const id = entry?.id;
      if (typeof id !== "string" || !own(heroes.HEROES, id) || seen.has(id) || !uint(entry.xp)) return false;
      seen.add(id);
      const saved = Math.round(entry.xp / 5);
      const savedXp = saved - (run.bond[id] || 0);
      if (savedXp <= 0) continue;
      const oldXp = count(next.heroProgress[id]?.xp);
      const newXp = oldXp + savedXp;
      if (!uint(newXp)) return false;
      const oldLevel = rules.heroLongLevelFromXp(oldXp);
      const newLevel = rules.heroLongLevelFromXp(newXp);
      run.bond[id] = saved;
      next.heroProgress[id] = { xp: newXp, level: newLevel };
      awards.heroGrowth.push({ id, runXp: entry.xp, savedXp, oldXp, newXp, oldLevel, newLevel,
        levelGained: newLevel - oldLevel, bonus: rules.heroPermanentBonus(newLevel) });
    }
    return true;
  }

  function grantStones(p, awards) {
    const run = p.activeRun;
    const bank = waves => {
      const total = p.stoneRemainder + waves;
      awards.stones += Math.floor(total / 4);
      p.stoneRemainder = total % 4;
    };
    if (run.mode === "classic" && awards.bossWave) {
      bank(run.wave - run.lastBossWave);
      run.lastBossWave = run.wave;
    } else if (run.stageId && run.wave === run.finalWave) {
      bank(run.finalWave);
      if (!p.cleared[run.stageId]) {
        p.cleared[run.stageId] = true;
        awards.firstClear = true;
        awards.stones += 2 + (run.stageId % 10 === 0 ? 3 : 0);
      }
    }
    p.stones += awards.stones;
  }

  function grantLimited(p, awards) {
    const run = p.activeRun;
    function grant(key) {
      if (p.limited[key]) return;
      p.limited[key] = true;
      if (own(ITEMS, key)) p.inventory[key] = 1;
      awards.limited.push(key);
    }
    if (run.mode === "classic") {
      if (run.wave === 20) grant("endlessHero");
      if (run.wave >= 30 && awards.bossKilled) grant("endlessEquipment");
      if (run.wave === 40) grant("endlessSkin");
    } else if (run.wave === run.finalWave) {
      if (run.stageId === 10) grant("expeditionHero");
      if (run.stageId === 30 && awards.bossKilled) grant("expeditionEquipment");
      if (run.stageId === 50) grant("expeditionSkin");
    }
  }

  // The same run and wave must reproduce the same result on a write retry.
  function dropRoll(run, tag) {
    const key = tag + ":" + run.runId + ":" + run.wave;
    let value = 2166136261;
    for (let i = 0; i < key.length; i++) value = Math.imul(value ^ key.charCodeAt(i), 16777619);
    value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
    value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
  }

  function grantDrop(p, awards, rolls) {
    if (!awards.bossKilled || !p.unlocks.equipment) return;
    const run = p.activeRun;
    const roll = index => rolls ? rolls[index] : dropRoll(run, index);
    if (p.dropMisses < 3 && roll(0) >= 0.30) {
      p.dropMisses++;
      return;
    }
    p.dropMisses = 0;
    const tier = run.mode === "classic" ? Number(run.wave > 10) + Number(run.wave > 30)
      : Number(run.stageId > 30) + Number(run.stageId > 70);
    const qualityRoll = roll(1) * 100;
    const quality = QUALITY[QUALITY_ROLLS[tier].filter(bound => qualityRoll >= bound).length];
    const id = (roll(2) < 0.5 ? "weapon-" : "accessory-") + quality;
    p.inventory[id] = (p.inventory[id] || 0) + 1;
    awards.equipment = id;
  }

  function settleWave(meta, event) {
    const next = migrate(meta);
    const p = next.progression;
    const run = p.activeRun;
    if (!run || !record(event) || event.runId !== run.runId) return failed(meta, "inactive-run");
    const supplied = descriptor({ ...run, ...event });
    if (!supplied || ["mode", "stageId", "difficultyId", "finalWave"].some(key => supplied[key] !== run[key])) {
      return failed(meta, "run-mismatch");
    }
    if (event.wave <= run.wave) return failed(meta, "duplicate-wave");
    if (event.wave !== run.wave + 1 || event.wave > (run.finalWave || MAX)) return failed(meta, "invalid-wave");
    const reward = event.reward == null ? 0 : event.reward;
    const wallet = next.soulCrystal == null ? 0 : next.soulCrystal;
    if (!uint(reward, 1000000) || !uint(wallet) || p.totalWaves >= MAX ||
      (event.rolls !== undefined && (!Array.isArray(event.rolls) || event.rolls.length !== 3 ||
        ![0, 1, 2].every(i => Number.isFinite(event.rolls[i]) && event.rolls[i] >= 0 && event.rolls[i] < 1)))) {
      return failed(meta, "invalid-event");
    }
    run.wave = event.wave;
    const awards = { soulCrystal: reward, stones: 0, talentPoints: 0, firstClear: false, unlocks: [],
      limited: [], equipment: null, heroGrowth: [], bossWave: event.bossWave === true,
      bossKilled: event.bossWave === true && event.bossKilled === true };
    if (!grantBond(next, event.heroGrowth == null ? [] : event.heroGrowth, awards)) return failed(meta, "invalid-hero-growth");
    next.soulCrystal = wallet + reward;
    p.totalWaves++;
    for (const [key, threshold] of Object.entries(THRESHOLDS)) {
      if (p.totalWaves !== threshold) continue;
      p.unlocks[key] = true;
      awards.unlocks.push(key);
      if (key === "equipment") {
        p.inventory["weapon-common"] = (p.inventory["weapon-common"] || 0) + 1;
        awards.tutorialItem = "weapon-common";
      }
    }
    awards.talentPoints = issuedPoints(p.totalWaves) - issuedPoints(p.totalWaves - 1);
    p.talentPoints += awards.talentPoints;
    if (run.mode === "classic" || run.stageId) {
      grantStones(p, awards);
      // The activeRun sequence check above also guards retries and old saves.
      if (run.mode==="classic" && run.wave%10===0) {
        awards.stones+=2;
        p.stones+=2;
      }
      grantLimited(p, awards);
      grantDrop(p, awards, event.rolls);
    }
    if (!uint(next.soulCrystal) || !uint(p.stones) || Object.values(p.inventory).some(n => !uint(n))) {
      return failed(meta, "overflow");
    }
    return success(next, awards);
  }

  function cost(p, kind, target) {
    if (typeof target !== "string" && kind !== "resetTalents") return null;
    if (kind === "tower" && p.unlocks.tower && own(cfg.TOWERS, target)) return PRICES.tower[p.towers[target] || 0] || null;
    if (kind === "goddess" && p.unlocks.goddess && GUARDS.includes(target)) return PRICES.goddess[p.goddess[target] || 0] || null;
    if (kind === "talent" && p.unlocks.talent && PATHS.includes(target) && p.talents[target] < 15) return 1;
    if (kind === "resetTalents" && p.unlocks.talent) return 0;
    if (kind === "equipment" && p.unlocks.equipment) {
      const [hero, slot, extra] = target.split(":");
      if (extra === undefined && own(heroes.HEROES, hero) && slot === "weapon") {
        return PRICES.equipment[p.slots[target] || 0] || null;
      }
    }
    return null;
  }

  function transact(meta, request, apply) {
    if (!record(request) || !validId(request.transactionId)) return failed(meta, "invalid-transaction");
    const next = migrate(meta);
    const p = next.progression;
    if (p.transactions.includes(request.transactionId)) return failed(meta, "duplicate-transaction");
    const result = apply(p);
    if (typeof result === "string") return failed(meta, result);
    p.transactions = append(p.transactions, request.transactionId);
    return success(next, result);
  }

  function spend(meta, request) {
    return transact(meta, request, p => {
      const { kind, target } = request;
      const price = cost(p, kind, target);
      if (price === null) return "locked-or-max";
      if (kind === "resetTalents") {
        const refund = issuedPoints(p.totalWaves) - p.talentPoints;
        p.talentPoints += refund;
        for (const id of PATHS) p.talents[id] = 0;
        return { talentPoints: refund };
      }
      if (kind === "talent") {
        if (p.talentPoints < price) return "insufficient-points";
        p.talentPoints -= price;
        return { talentPoints: -price, rank: ++p.talents[target] };
      }
      if (p.stones < price) return "insufficient-stones";
      p.stones -= price;
      const ranks = kind === "tower" ? p.towers : kind === "equipment" ? p.slots : p.goddess;
      ranks[target] = (ranks[target] || 0) + 1;
      if (kind === "tower" && !p.branches[target]) p.branches[target] = "A";
      if (kind === "goddess" && !p.activeGuard) p.activeGuard = target;
      return { stones: -price, rank: ranks[target] };
    });
  }

  function equip(meta, request) {
    return transact(meta, request, p => {
      const { heroId, itemId, kind, target, branch } = request;
      if (kind === "tower" && typeof target === "string" && own(p.towers, target) && ["A", "B"].includes(branch)) {
        if (cfg.TOWERS[target].support && branch !== "A") return "invalid-branch";
        p.branches[target] = branch;
        return { target, branch };
      }
      if (kind === "goddess" && typeof target === "string" && own(p.goddess, target)) {
        p.activeGuard = target;
        return { activeGuard: target };
      }
      if (kind === "skin") {
        const skin = target === "expeditionHero" ? "expeditionSkin" : target === "endlessHero" ? "endlessSkin" : null;
        if (!skin || !p.limited[target] || !p.limited[skin] || (request.skin !== skin && request.skin !== null)) {
          return "skin-unavailable";
        }
        if (request.skin === null) delete p.skins[target];
        else p.skins[target] = skin;
        return { heroId: target, skin: request.skin };
      }
      if (!p.unlocks.equipment || typeof heroId !== "string" || !own(heroes.HEROES, heroId)) return "invalid-hero";
      const slot = itemId === null ? request.slot : (typeof itemId === "string" && own(ITEMS, itemId) && ITEMS[itemId].slot);
      if (!["weapon", "accessory"].includes(slot)) return "invalid-slot";
      const key = heroId + ":" + slot;
      if (itemId === null) delete p.equipped[key];
      else {
        const used = Object.entries(p.equipped).filter(([k, item]) => k !== key && item === itemId).length;
        if (used >= (p.inventory[itemId] || 0)) return "item-unavailable";
        p.equipped[key] = itemId;
      }
      return { slot: key, itemId };
    });
  }

  const inspect = meta => migrate(meta).progression;
  const costFor = (meta, kind, target) => cost(inspect(meta), kind, target);
  return Object.freeze({ VERSION, HISTORY, THRESHOLDS, ITEMS, PRICES, migrate, beginRun, settleWave, spend, equip, inspect, costFor });
});
