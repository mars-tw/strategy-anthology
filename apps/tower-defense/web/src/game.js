/* =========================================================================
 * game.js — 塔防核心引擎（Canvas 2D，純原生，無盡波次）
 *
 * 架構：
 *   - 固定時間步的遊戲迴圈（requestAnimationFrame + dt）
 *   - 路徑用一串 waypoint，敵人沿路徑行進，漏過終點扣生命
 *   - 塔放在格位上，自動瞄準射程內敵人發射子彈
 *   - 無盡波次：每波難度遞增、隨機組成，每 N 波出 Boss
 *   - 主動技能：點技能 → 進入瞄準 → 點地圖施放
 * ========================================================================= */

(() => {
  "use strict";

  const W = 960, H = 640; // 規則用的座標，跟螢幕大小無關
  const CELL = GAME.cellSize;

  // 依目前地圖即時計算「禁止建塔」的格位（路徑經過的格）
  const blocked = new Set();
  function cellKey(cx, cy) { return cx + "," + cy; }
  function cellCenter(cx, cy) {
    return { x: cx * CELL + CELL / 2, y: cy * CELL + CELL / 2 };
  }
  function buildableReachData(range) {
    const cols = state && state.map ? state.map.cols : Math.ceil(W / CELL);
    const rows = state && state.map ? state.map.rows : Math.ceil(H / CELL);
    const safeRange = Math.max(0, Number(range) || 0);
    const key = `${state ? state.mapId : "map"}:${state && state.affix ? state.affix.id : "none"}:${cols}x${rows}:${Math.round(safeRange * 100)}`;
    if (state && state.buildableReachCache && state.buildableReachCache.key === key) return state.buildableReachCache;
    const cells = {};
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const p = cellCenter(cx, cy);
        const distance = TDRules.distanceToPath(p.x, p.y, state.path);
        cells[cellKey(cx, cy)] = { distance, reachable: distance <= safeRange + 1e-9 };
      }
    }
    const cache = { key, cells };
    if (state) state.buildableReachCache = cache;
    return cache;
  }
  function cellReachInfo(cx, cy, range) {
    if (!state || !state.path) return { distance: Infinity, reachable: false };
    const cache = buildableReachData(range);
    return cache.cells[cellKey(cx, cy)] || { distance: Infinity, reachable: false };
  }
  function canCellReachPath(cx, cy, range) {
    return cellReachInfo(cx, cy, range).reachable;
  }
  function markPathCells(path, mapDef) {
    blocked.clear();
    const shared = TDRules.mapBlockedCells ? TDRules.mapBlockedCells(mapDef || getMap(), CELL) :
      TDRules.pathBlockedCells ? TDRules.pathBlockedCells(path, CELL) : new Set();
    for (const key of shared) blocked.add(key);
  }

  // ===== 遊戲狀態 =====
  let state;
  // 規則發生什麼事，通知畫面和聲音；測試裡沒有它們也能跑。
  function stageEvent(kind, data) {
    if (kind==="move" && state) staggerHeroes(data.e);
    if (window.TDStage) window.TDStage.on(kind, data); if (window.TDSound) window.TDSound.on(kind, data); }
  // Physics always advances at 60 Hz; rendering follows the display refresh rate.
  // Only this scheduler owns RAF. Debug/manual simulations can still hold running
  // without starting the live scheduler (used by the existing balance harness).
  const FIXED_STEP = 1 / 60;
  const MAX_FRAME_DELTA = 0.1;
  const MAX_FRAME_STEPS = 18;
  let lastT = null;
  let frameAccumulator = 0;
  let liveLoopActive = false;
  const engineMetrics = { frames: 0, steps: 0, lastSteps: 0, droppedSeconds: 0, navQueries: 0, navQueryMs: 0, navQueryMaxMs: 0, navQueryFailures: 0 };
  let uiRefreshScheduled = false;
  let reducedFlashCache;
  let reducedEffectsCache;
  const TOWER_PRIORITIES = Object.freeze({ auto: "預設", first: "最前", boss: "首領", strong: "厚血" });
  const HERO_NAV_CELL = 24, HERO_NAV_RADIUS = 8;
  function reducedFlashEnabled() {
    if (reducedFlashCache !== undefined) return reducedFlashCache;
    try {
      reducedFlashCache = localStorage.getItem("td_reduced_flash") === "1" ||
        localStorage.getItem("td_reduced_effects") === "1" ||
        localStorage.getItem("td_reducedFlash") === "1" ||
        localStorage.getItem("reducedFlash") === "1" ||
        (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch { reducedFlashCache = false; }
    return reducedFlashCache;
  }
  function reducedEffectsEnabled() {
    if (reducedEffectsCache !== undefined) return reducedEffectsCache;
    try {
      reducedEffectsCache = localStorage.getItem("td_reduced_effects") === "1" ||
        (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch { reducedEffectsCache = false; }
    return reducedEffectsCache;
  }
  function setReducedEffects(v) {
    reducedEffectsCache = !!v;
    reducedFlashCache = !!v;
    try {
      localStorage.setItem("td_reduced_effects", v ? "1" : "0");
      localStorage.setItem("td_reduced_flash", v ? "1" : "0");
    } catch {}
    document.documentElement.classList.toggle("reduced-effects", !!v);
    return getJuiceSettings();
  }
  // 聲音都在 sound.js；測試環境沒有它，設定要照樣讀得到。
  function setAudioMuted(v) { if (window.TDSound) window.TDSound.setMuted(v); return getJuiceSettings(); }
  function setAudioVolume(v) { if (window.TDSound) window.TDSound.setVolume(v); return getJuiceSettings(); }
  function setMusicVolume(v) { if (window.TDSound) window.TDSound.setMusicVolume(v); return getJuiceSettings(); }
  function getJuiceSettings() {
    const a = window.TDSound || { muted: false, volume: .8, musicVolume: .7, unlocked: false };
    return { reducedEffects: reducedEffectsEnabled(), audioMuted: a.muted, audioUnlocked: a.unlocked, audioVolume: a.volume, musicVolume: a.musicVolume };
  }
  function playSfx(kind) { if (window.TDSound) window.TDSound.play(kind); }
  function flushUIRefresh() {
    uiRefreshScheduled = false;
    if (typeof window.__tdUI === "function") window.__tdUI();
  }
  function notifyUI(force) {
    if (typeof window.__tdUI !== "function") return;
    if (force || !state || state.betweenWaves || state.over || !state.running) {
      flushUIRefresh();
      return;
    }
    if (uiRefreshScheduled) return;
    uiRefreshScheduled = true;
    requestAnimationFrame(flushUIRefresh);
  }

  const PERF_MODE_KEY = "td_perf_mode";
  const PERF_MODES = { auto: "自動", high: "精緻", low: "省電" };
  const perfState = {
    mode: readPerformanceMode(),
    quality: "high",
    fps: 60,
    sampleStart: 0,
    sampleFrames: 0,
    lowSamples: 0,
    highSamples: 0,
    reason: "init",
  };
  function readPerformanceMode() {
    try {
      const saved = localStorage.getItem(PERF_MODE_KEY);
      return PERF_MODES[saved] ? saved : "auto";
    } catch { return "auto"; }
  }
  function performanceLow() { return perfState.quality === "low"; }
  function notifyPerformanceChange() {
    if (typeof window.__tdPerformanceChanged === "function") window.__tdPerformanceChanged(getPerformanceStatus());
  }
  function setPerformanceQuality(quality, reason) {
    const q = quality === "low" ? "low" : "high";
    if (perfState.quality === q && perfState.reason === reason) return;
    perfState.quality = q;
    perfState.reason = reason || "manual";
    if (state) {
      if (reason === "auto-low-fps") log("手機有點喘，畫面先調簡單一點。");
      else if (reason === "auto-recovered") log("順了，畫面調回來。");
      else if (reason === "manual") log(`畫面改成「${PERF_MODES[q]}」了。`);
    }
    notifyPerformanceChange();
  }
  function setPerformanceMode(mode) {
    const next = PERF_MODES[mode] ? mode : "auto";
    perfState.mode = next;
    perfState.lowSamples = 0;
    perfState.highSamples = 0;
    try { localStorage.setItem(PERF_MODE_KEY, next); } catch {}
    if (next === "high") setPerformanceQuality("high", "manual");
    else if (next === "low") setPerformanceQuality("low", "manual");
    else notifyPerformanceChange();
    return getPerformanceStatus();
  }
  function handlePerformanceSample(fps) {
    const value = Math.max(1, Math.min(240, Number(fps) || 60));
    perfState.fps = value;
    if (perfState.mode !== "auto") return;
    if (value < 45) {
      perfState.lowSamples++;
      perfState.highSamples = 0;
      if (perfState.lowSamples >= 2) setPerformanceQuality("low", "auto-low-fps");
    } else if (value >= 54) {
      perfState.highSamples++;
      perfState.lowSamples = 0;
      if (perfState.highSamples >= 3) setPerformanceQuality("high", "auto-recovered");
    } else {
      perfState.lowSamples = 0;
      perfState.highSamples = 0;
    }
  }
  function updatePerformanceMonitor(t) {
    if (!t) return;
    if (!perfState.sampleStart) {
      perfState.sampleStart = t;
      perfState.sampleFrames = 0;
      return;
    }
    perfState.sampleFrames++;
    const elapsed = t - perfState.sampleStart;
    if (elapsed >= 1000) {
      handlePerformanceSample((perfState.sampleFrames * 1000) / elapsed);
      perfState.sampleStart = t;
      perfState.sampleFrames = 0;
    }
  }
  function getPerformanceStatus() {
    const low = performanceLow();
    return {
      mode: perfState.mode,
      modeLabel: PERF_MODES[perfState.mode] || PERF_MODES.auto,
      quality: perfState.quality,
      fps: Math.round(perfState.fps),
      reason: perfState.reason,
      particleScale: low ? 0.45 : 1,
      animationScale: low ? 0.42 : 1,
      poisonFogScale: low ? 0.55 : 1,
    };
  }
  setPerformanceMode(perfState.mode);
  function normalizedSeed(value, fallback) {
    if (TDRules.normalizeRunSeed) return TDRules.normalizeRunSeed(value, fallback);
    const fb = (Math.floor(Number(fallback) || 1) >>> 0) || 1;
    return (Math.floor(Number(value) || fb) >>> 0) || fb;
  }

  function randomRunSeed() {
    return Math.floor(Math.random() * 0x7fffffff) + 1;
  }
  function pathLength(path) {
    let total = 0;
    for (let i = 0; i < path.length - 1; i++) total += Math.hypot(path[i + 1].x - path[i].x, path[i + 1].y - path[i].y);
    return Math.max(1, total);
  }
  function retainInPlace(items, predicate) {
    let write = 0;
    for (let read = 0; read < items.length; read++) {
      const item = items[read];
      if (predicate(item)) items[write++] = item;
    }
    items.length = write;
  }
  function getLore() { return window.TD_LORE || {}; }
  function openingLoreLines(mapDef, affix) {
    const lore = getLore();
    const mapLore = lore.mapLoreFor ? lore.mapLoreFor(mapDef.id) : null;
    const lines = [];
    if (mapLore && Array.isArray(mapLore.lines)) {
      lines.push(`${mapLore.title}：${mapLore.lines[0]}`);
      if (mapLore.lines[1]) lines.push(mapLore.lines[1]);
    } else {
      lines.push(`${mapDef.label}：${mapDef.desc}`);
    }
    if (affix) {
      const whisper = lore.oracleWhisper ? lore.oracleWhisper((state && state.affixSeed) || 0) : "";
      lines.push(`這局的戰場狀況「${affix.label}」：${affix.desc}${whisper ? `　女神：「${whisper}」` : ""}`);
    }
    return lines;
  }
  function emitIntroLogs() {
    if (!state || !state.introLogs || !state.introLogs.length || typeof window.__tdLog !== "function") return;
    const items = state.introLogs.splice(0);
    items.forEach((msg) => log(msg));
  }

  const EXPEDITION_NEUTRAL = Object.freeze({
    physicalPierceBonus: 0, cannonSplashMul: 1, frostDurationMul: 1,
    thunderVsSlowMul: 1, poisonDpsMul: 1, skillCooldownMul: 1,
    upgradeCostMul: 1, killGoldBonus: 0, healBetween: 0,
    firstLeakWardPerWave: 0, heroDamageMul: 1, heroSpeedMul: 1, skillBan: false,
  });
  function isExpedition() { return !!(state && state.mode === "expedition" && state.expedition); }
  function refreshExpeditionModifiers() {
    state.expeditionModifiers = isExpedition()
      ? Object.assign({}, EXPEDITION_NEUTRAL, window.TDExpedition.modifiers(state.expedition))
      : EXPEDITION_NEUTRAL;
  }
  function expeditionModifier(key) {
    const value = isExpedition() && state.expeditionModifiers ? state.expeditionModifiers[key] : EXPEDITION_NEUTRAL[key];
    return Number.isFinite(value) ? value : EXPEDITION_NEUTRAL[key];
  }
  function canChooseExpedition() {
    return isExpedition() && state.betweenWaves && !state.over && !state.expedition.completed;
  }
  function chooseContract(id) {
    if (!canChooseExpedition() || state.expedition.draft) return false;
    const next = window.TDExpedition.selectContract(state.expedition, id);
    if (!next) return false;
    state.expedition = next; refreshExpeditionModifiers(); notifyUI(true); return true;
  }
  function chooseRelic(id) {
    if (!canChooseExpedition() || !state.expedition.draft) return false;
    const next = window.TDExpedition.chooseRelic(state.expedition, id);
    if (!next) return false;
    state.expedition = next; refreshExpeditionModifiers(); notifyUI(true); return true;
  }
  function skipRelic() {
    if (!canChooseExpedition() || !state.expedition.draft) return false;
    const next = window.TDExpedition.skipDraft(state.expedition);
    if (!next) return false;
    state.expedition = next; refreshExpeditionModifiers(); notifyUI(true); return true;
  }
  function isSkillLocked() {
    return isExpedition() && (state.over || state.expedition.completed || !!state.expedition.draft ||
      (!state.betweenWaves && !!state.expeditionModifiers.skillBan));
  }
  function skillStat(id, key) {
    const def = SKILLS[id];
    if (!def) return undefined;
    if (key === "cooldown") return def.cooldown * expeditionModifier("skillCooldownMul") * Math.pow(.9, Math.min(8,state.boons.echo||0));
    if (key === "freezeDur" && id === "freeze") return def.freezeDur * expeditionModifier("frostDurationMul");
    return def[key];
  }
  function projectilePierce(element, base, splash) {
    const bonus = expeditionModifier("physicalPierceBonus");
    return element === "physical" && !splash && bonus > 0 ? (base || 1) + bonus : base;
  }
  function thunderSlowModifier(enemy, element) {
    if (element !== "thunder" || !enemy) return 1;
    const slowed = enemy.slowUntil > state.clock || enemy.frozenUntil > state.clock ||
      (enemy.beaconSlowUntil > state.clock && enemy.beaconSlowFactor < 1);
    return slowed ? expeditionModifier("thunderVsSlowMul") : 1;
  }

  function newGame(options) {
    const opts = options || {};
    const mode = opts.mode === "expedition" ? "expedition" : "classic";
    const stage = mode === "expedition" && opts.stageId ? window.TDCampaign?.getStage(opts.stageId) : null;
    if (opts.stageId && !stage) throw new RangeError("這個關卡不存在");
    if (stage) {
      window.TDCampaign.registerMaps();
      setMap(stage.mapId);
    }
    if (mode === "expedition" && (!window.TDExpedition || typeof window.TDExpedition.createRun !== "function")) {
      throw new Error("遠征還沒準備好，重開一次遊戲就好。");
    }
    liveLoopActive = false;
    resetFrameTiming();
    engineMetrics.steps = engineMetrics.frames = engineMetrics.lastSteps = engineMetrics.droppedSeconds = 0;
    engineMetrics.navQueries = engineMetrics.navQueryMs = engineMetrics.navQueryMaxMs = engineMetrics.navQueryFailures = 0;
    const mapDef = getMap();
    const path = mapDef.path;
    const hasRunSeed = Object.prototype.hasOwnProperty.call(opts, "runSeed");
    const hasAffixSeed = Object.prototype.hasOwnProperty.call(opts, "affixSeed");
    const runSeed = normalizedSeed(opts.runSeed, hasRunSeed ? 1 : randomRunSeed());
    const affixSeed = normalizedSeed(opts.affixSeed, hasAffixSeed ? 1 : randomRunSeed());
    const randomAffix = TDRules.selectMapAffix ? TDRules.selectMapAffix(affixSeed) : null;
    const affix = stage ? window.TDCampaign.resolveAffix(stage.id, randomAffix) : randomAffix;
    // A run has its own identity; the same seed may be replayed in later runs.
    const runId = window.crypto?.randomUUID?.() || ("td-" + Date.now().toString(36) + "-" + randomRunSeed().toString(36));
    const growth = window.__tdLoadGrowth?.() || {};
    markPathCells(path, mapDef);
    const end = path[path.length - 1];
    state = {
      runId, stageId: stage?.id || 0, growth, revived: false, awaitingRevive: false,
      gold: Math.round(GAME.startGold * (mapDef.goldMul || 1)) + (growth.talents?.economy || 0) * 3, wave: 0, score: 0,
      // 守護女神：被保護的核心
      goddess: (() => { const gm = getDifficulty().goddessMul; const hp = Math.round(GODDESS.baseHp * gm); return { level: 1, hp, maxHp: hp, x: end.x, y: end.y, smiteCd: 0, hitFlash: 0 }; })(),
      towers: [], heroes: [], enemies: [], bullets: [],
      spawnQueue: [], spawnTimer: 0, clock: 0, mouse: null,
      mapId: mapDef.id, mapDef, path, runSeed, affixSeed, affix, mode,
      expedition: window.TDExpedition ? window.TDExpedition.createRun({ mode, mapId: mapDef.id, runSeed, stageId:stage?.id }) : null,
      expeditionLeakWardUsed: false, victory: false,
      pathTotalLength: pathLength(path),
      pathSegmentLengths: path.map((p, i) => i ? Math.max(1, Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y)) : 1),
      waveSeeds: {}, buildableReachCache: null,
      performance: perfState,
      combo: 0, comboTimer: 0, kills: 0,  // D5 連殺系統
      cleanStreak: 0, waveLeaks: 0,
      runSoulEarned: 0, runMissionSoulEarned: 0, soulRewardedWaves: new Set(),
      runLeaks: { total: 0, byWave: {} },
      towersBuilt: 0, towerUpgrades: 0, skillCasts: 0, bossKills: 0, clearedWave: 0,
      // R77: deterministic headless balance runs read these counters after driving
      // the real update loop. They are observational only and never feed combat.
      combatTelemetry: { waves: {} },
      running: false, over: false, betweenWaves: true, waveTotal: 0, waveResolved: 0,
      paused: false,
      selectedTowerType: null,   // 準備建造的塔
      selectedTower: null,        // 已選中的塔（看升級）
      selectedGoddess: false,     // R64：直接點女神後顯示就地升級
      skillCooldowns: {},         // 技能冷卻計時
      speed: 1,                    // 遊戲速度倍率
      towerSeq: 0, boons: {}, lastGift: 0, gift: null,
      enemySeq: 0,
      advisorMode: "control",
      debugIgnoreTerrain: false,
    };
    const wardHp = growth.activeGuard === "ward" ? (growth.goddess?.ward || 0) * 5 : 0;
    state.goddess.maxHp += wardHp;
    state.goddess.hp += wardHp;
    refreshExpeditionModifiers();
    state.introLogs = openingLoreLines(mapDef, affix);
    state.banner = { text: mapDef.label, color: "#fde047", life: 2.0 };
    Object.keys(SKILLS).forEach((k) => (state.skillCooldowns[k] = 0));
    state.map = buildMapLayout();
    emitIntroLogs();
    notifyUI(true);
    const battlefield = document.getElementById("battlefieldScroll");
    if (battlefield) {
      // 手機放大戰場留少量左右點擊緩衝，避免首個半屏邊界格落在裁切線外。
      battlefield.scrollLeft = battlefield.scrollWidth > battlefield.clientWidth + 2 ? 8 : 0;
      battlefield.scrollTop = 0;
    }
  }

  // R80 layout: authored geography and legal building cells, no random tile/decor.
  function buildMapLayout() {
    const cols = Math.ceil(W / CELL), rows = Math.ceil(H / CELL), buildCells = [];
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
      if (!blocked.has(cellKey(cx, cy))) buildCells.push({ cx, cy, ...cellCenter(cx, cy) });
    }
    return { cols, rows, buildCells };
  }

  // 下一波預告（D4）：回傳下一波的敵人數、是否 Boss、主元素傾向。
  // theme 用 config 的共用 waveTheme()——startWave 出怪讀同一個來源，預告才不會是假的
  function waveSeedFor(wave) {
    const w = Math.max(1, Math.floor(Number(wave) || 1));
    const runSeed = normalizedSeed(state.runSeed, 1);
    const affixSeed = normalizedSeed(state.affixSeed, 1);
    const key = `${runSeed}:${affixSeed}:${w}`;
    if (!state.waveSeeds) state.waveSeeds = {};
    if (!Object.prototype.hasOwnProperty.call(state.waveSeeds, key)) {
      state.waveSeeds[key] = TDRules.waveRngSeed ? TDRules.waveRngSeed(w, runSeed, affixSeed) : (((w * 1664525 + 1013904223) >>> 0) || 1);
    }
    return state.waveSeeds[key];
  }
  function wavePlanFor(wave) {
    const base = TDRules.generateWaveQueue(wave, getDifficulty(), waveSeedFor(wave), state.affix);
    return isExpedition() ? window.TDExpedition.planWave(base, { run: state.expedition, wave }) : base;
  }
  function previewNextWave(options) {
    const opts = options || {};
    const advisorMode = opts.advisorMode || opts.mode || state.advisorMode || "control";
    const w = state.wave + 1;
    const seed = waveSeedFor(w);
    const plan = wavePlanFor(w);
    const counts = {};
    for (const item of plan.queue) counts[item.type] = (counts[item.type] || 0) + 1;
    const enemyTypes = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([type, count]) => ({ type, count }));
    const recommendations = TDRules.recommendTowersForWave ? TDRules.recommendTowersForWave(plan) : [];
    const advisorInput = { queue: plan.queue, towers: state.towers, gold: state.gold, path: state.path, mapDef: state.mapDef, mapId: state.mapId, affix: state.affix, width: W, height: H, advisorMode };
    const advisor = TDRules.adviseTowerActions ? TDRules.adviseTowerActions(advisorInput) : [];
    const counterWarning = TDRules.counterWarningForWave ? TDRules.counterWarningForWave(advisorInput) : null;
    return { wave: w, seed, count: plan.count, totalCount: plan.totalCount, isBoss: plan.isBoss, theme: plan.theme, event: plan.event, affix: plan.affix, queue: plan.queue.map((item) => Object.assign({}, item)), enemyTypes, recommendations, advisor, counterWarning, advisorMode,
      mode: state.mode, expedition: plan.expedition || false, finale: !!plan.finale, phase: plan.phase || null,
      waveLabel: plan.waveLabel || null, missionId: plan.missionId || null, contract: plan.contract || null,
      completed: !!(isExpedition() && state.expedition.completed) };
  }

  // ===== 波次系統（無盡隨機遞增）=====
  function canStartFirstWave() {
    return state.towers.some((tower) => {
      const def = TOWERS[tower.type];
      return def && !def.support && def.damage > 0;
    }) || state.heroes.some((hero) => HEROES[hero.id] && HEROES[hero.id].atk > 0);
  }
  function startWave() {
    if (state.gift || state.over || !state.betweenWaves || state.awaitingRevive || state.saveBlocked) return false;
    if (isExpedition() && (!state.betweenWaves || state.expedition.draft || state.expedition.completed)) return false;
    if (state.wave === 0 && !state.waitFirstTower && !canStartFirstWave()) {
      log("先蓋一座攻擊塔，或派英雄上場，再開第 1 波。", "bad");
      return false;
    }
    if (isExpedition()) {
      const next = window.TDExpedition.beginWave(state.expedition, state.wave + 1);
      if (!next) return false;
      state.expedition = next; refreshExpeditionModifiers();
      state.expeditionLeakWardUsed = false;
      if (state.expeditionModifiers.skillBan) {
      }
    }
    state.wave++;
    state.betweenWaves = false;
    state.waveLeaks = 0;
    const w = state.wave;
    const plan = wavePlanFor(w);
    const isBoss = plan.isBoss;
    const ev = plan.event;
    state.currentEvent = ev;
    playSfx("wave");
    state.combatTelemetry = state.combatTelemetry || { waves: {} };
    state.combatTelemetry.waves[w] = {
      wave: w,
      startedAt: state.clock,
      endedAt: null,
      spawned: 0,
      spawnedDurability: 0,
      latestLeakDeadlineSeconds: 0,
      leakPotentialDamage: 0,
      bossSpawned: 0,
      bossDurability: 0,
      bossLeakPotentialDamage: 0,
      playerDamage: 0,
      damageBySource: {},
      bossDamage: 0,
      kills: 0,
      bossKills: 0,
      killGold: 0,
      bossGold: 0,
      waveGold: 0,
      leaks: 0,
      goddessDamage: 0,
    };
    applyAffixWaveStart(w);

    state.spawnQueue = plan.queue;
    state.waveTotal = plan.queue.length;
    state.waveResolved = 0;
    state.spawnTimer = 0;
    startLoop();
    const lore = getLore();
    const beat = lore.waveBeatFor ? lore.waveBeatFor(w) : null;
    if (beat) {
      log(`【${beat.title}】${beat.line}`);
      flashBanner(beat.title, "#facc15");
    }
    if (ev) {
      const flavor = lore.eventFlavorFor ? lore.eventFlavorFor(ev.id) : "";
      log(`第 ${w} 波【${ev.label}】${ev.desc}${flavor ? `｜${flavor}` : ""}`);
      flashBanner(ev.label, ev.color); // 畫面橫幅提示
    } else {
      if (plan.waveLabel?.startsWith("急襲")) {
        flashBanner("急襲來臨", "#ffce85", {subtitle:"牠們加速了，技能留給最後一段"});
        log("急襲：這波跑比較快，血也比較厚。");
      }
      log(`第 ${w} 波來了！${isBoss ? "首領也來了！" : ""}`);
      if (isBoss) {
        const bossSpec = plan.queue.find((spec) => ENEMIES[spec.type] && ENEMIES[spec.type].boss);
        const bossLine = bossSpec && lore.bossIntroFor ? lore.bossIntroFor(bossSpec.type, bossSpec.nameOverride) : "";
        if (bossLine) log(bossLine, "bad");
        flashBanner("首領來了", "#ef4444", { boss: true, subtitle: "守住神火，別讓牠靠近女神", duration: 2.6 });
      }
    }
    if (w === 1 && state.affix) log(`這局的戰場狀況：${state.affix.label}｜${state.affix.desc}`);
    notifyUI();
    return true;
  }
  // 第一次玩先讓敵人走進畫面，留時間讀價格和換位置。只有成功蓋塔才解除。
  const FIRST_BUILD_INTRO_SECONDS = 2.5;
  function waitingForFirstBuild() {
    return state.waitFirstTower && state.stageId === 1 && state.wave === 1 &&
      state.towers.length === 0 && state.clock >= FIRST_BUILD_INTRO_SECONDS;
  }
  function beginFirstWave() {
    if (state.wave || state.towers.length) return false;
    state.waitFirstTower = true;
    return startWave();
  }
  // 事件波橫幅提示（畫面中央短暫顯示）
  function flashBanner(text, color, opts) {
    opts = opts || {};
    const duration = opts.duration || 2.0;
    state.banner = { text, color, life: duration, duration, boss: !!opts.boss, subtitle: opts.subtitle || "" };
  }
  function celebrateWaveClear(wave, bonus, clean) {
    if (!state.victory) playSfx("clear");
    if (reducedEffectsEnabled()) return;
    flashBanner(`第 ${wave} 波守住了`, clean && state.cleanStreak >= 2 ? "#4ade80" : "#fde047");
  }

  function affixMul(key) {
    const affix = state && state.affix;
    const val = affix && typeof affix[key] === "number" ? affix[key] : 1;
    return Number.isFinite(val) ? val : 1;
  }
  function eventMul(key) {
    const ev = state && state.currentEvent;
    const val = ev && typeof ev[key] === "number" ? ev[key] : 1;
    return Number.isFinite(val) ? val : 1;
  }

  function heroLongLevelFromProgress(progress) {
    const xp = progress && typeof progress.xp === "number" ? progress.xp : 0;
    return TDRules.heroLongLevelFromXp ? TDRules.heroLongLevelFromXp(xp) : 1;
  }

  function heroLongBonusFromProgress(progress) {
    const level = progress && typeof progress.level === "number" ? progress.level : heroLongLevelFromProgress(progress);
    return TDRules.heroPermanentBonus ? TDRules.heroPermanentBonus(level) : 0;
  }

  function heroBattleStat(hero, key) {
    if (typeof hero === "string") hero = { id: hero, level: 1, longBonus: 0 };
    if (!hero || !HEROES[hero.id]) return 0;
    const value = heroStat(hero, key);
    const bonus = hero && typeof hero.longBonus === "number" ? hero.longBonus : 0;
    // 羈絆：打得更痛，也跑得更快。武器加攻擊，護符加出手速度。
    if (key === "speed") return value * (1 + bonus) * expeditionModifier("heroSpeedMul");
    if (key !== "atk" && key !== "atkRate") return value;
    const slot = hero.id + (key === "atk" ? ":weapon" : ":accessory");
    const quality = window.TDProgression?.ITEMS[state.growth?.equipped?.[slot]]?.quality;
    const itemBonus = quality ? ({common:3,fine:4,epic:5,legendary:6,limited:6}[quality] + (key === "atk" ? 2*(state.growth.slots?.[slot] || 0) : 0)) / 100 : 0;
    if (key === "atkRate") return value * (1 + itemBonus);
    return Math.round(value * (1 + bonus + itemBonus)) * expeditionModifier("heroDamageMul") * (1 + .2*(state.boons.vow||0));
  }

  function applyAffixWaveStart(wave) {
    const affix = state.affix;
    if (!affix || !affix.towerStunEvery || wave % affix.towerStunEvery !== 0 || !state.towers.length) return;
    const idx = Math.abs(((state.affixSeed || 1) + wave * 2654435761) | 0) % state.towers.length;
    const tw = state.towers[idx];
    tw.stunnedUntil = Math.max(tw.stunnedUntil || 0, state.clock + (affix.towerStunDuration || 2));
    tw.cd = Math.max(tw.cd || 0, affix.towerStunDuration || 2);
    log(`餘震把${TOWERS[tw.type].name}震到停火 ${affix.towerStunDuration || 2} 秒。`, "bad");
  }

  // Keep the map guardian first, then rotate the actual boss and moves
  // together in endless mode. Campaign and 12-wave finales stay authored.
  function bossLook(wave=state.wave) {
    const local=bossMoves.idFor(state.mapId,state.stageId);
    if(isExpedition())return local;
    const ids=Object.keys(bossMoves.BOSSES);
    const index=Math.max(0,Math.floor(wave/getDifficulty().bossEvery)-1);
    return ids[(Math.max(0,ids.indexOf(local))+index)%ids.length];
  }
  function spawnEnemy(spec) {
    const enemy = createEnemy(spec);
    if (bossMoves && enemy.boss) bossMoves.dress(enemy, state.mapId, state.stageId, bossLook());
    enemy._waveTracked = true;
    state.enemies.push(enemy);
    if (enemy.boss) stageEvent("boss", { e: enemy });
    const telemetry = state.combatTelemetry && state.combatTelemetry.waves[state.wave];
    if (telemetry) {
      const durability = Math.max(0, enemy.maxHp || 0) + Math.max(0, enemy.maxShield || 0);
      const leakDamage = Math.round(enemy.leak * (enemy.boss ? 4 : 3) * affixMul("leakDamageMul"));
      telemetry.spawned += 1;
      telemetry.spawnedDurability += durability;
      telemetry.leakPotentialDamage += leakDamage;
      telemetry.latestLeakDeadlineSeconds = Math.max(
        telemetry.latestLeakDeadlineSeconds,
        Math.max(0, state.clock - telemetry.startedAt) + (state.pathTotalLength || 0) / Math.max(1, enemy.speed || 1),
      );
      if (enemy.boss) {
        telemetry.bossSpawned += 1;
        telemetry.bossDurability += durability;
        telemetry.bossLeakPotentialDamage += leakDamage;
      }
    }
    return enemy;
  }

  // 首領招式的規則在 boss-moves.js，這裡只借它看得到的東西。
  const bossMoves = window.TDBossMoves;
  const bossWorld = () => ({ state, clock: state.clock, towers: state.towers, power: effectiveTowerDamage, say: stageEvent, log: (text) => log(text, "bad"),
    minion(type, count, boss) {
      const scale = boss.maxHp / Math.max(1, ENEMIES[boss.type].hp);
      for (let i = 0; i < count; i++) {
        const child = createEnemy({ type, hpScale: scale }, { x: boss.x - boss.vx * 14 * i, y: boss.y - boss.vy * 14 * i, wp: boss.wp, walkDist: Math.max(0, boss.walkDist - 14 * i), reward: 2, _splitChild: true });
        state.enemies.push(child);
      }
    } });
  function createEnemy(spec, overrides) {
    if (typeof spec === "string") spec = { type: spec, hpScale: 1 };
    spec = spec || { type: "slime", hpScale: 1 };
    const type = ENEMIES[spec.type] ? spec.type : "slime";
    const def = ENEMIES[type];
    const ev = spec.event;
    const scale = spec.hpScale || 1;
    const affix = state.affix || null;
    const maxHp = Math.round(def.hp * scale);
    const maxShield = def.shield ? Math.round(def.shield * scale) : 0;
    const seq = state.enemySeq = (state.enemySeq || 0) + 1;
    return Object.assign({
      ...def, type, x: state.path[0].x, y: state.path[0].y, wp: 1,
      name: spec.nameOverride || def.name,
      speed: def.speed * (ev ? ev.speedMul : 1) * (spec.speedMul || 1) * (affix ? affixMul("enemySpeedMul") : 1), // 事件波/詞綴速度
      reward: Math.round(def.reward * (ev ? ev.goldMul : 1) * (spec.rewardMul || 1) * (affix ? affixMul("killGoldMul") : 1)), // 事件波/詞綴金錢
      leak: spec.leakOverride == null ? def.leak : spec.leakOverride,
      hp: maxHp, maxHp, shield: maxShield, maxShield, slowUntil: 0, slowFactor: 1, frozenUntil: 0,
      poisonStacks: [], _poisonAcc: 0, _poisonFloatAt: 0, healCd: def.healInterval || 0,
      walkDist: 0, animSeed: Math.random(), vx: 1, vy: 0, flipX: false,
      event: ev, role: spec.role || null, color: spec.colorOverride || (ev && ev.id === "elite" ? "#a855f7" : def.color), // 精英波變色
      _dodgeRoll: Math.random(),
      uid: "e" + seq,
    }, overrides || {});
  }

  function markVulnerable(e, mult, duration) {
    if (!e || e._dead || !(mult > 1) || !(duration > 0)) return;
    e.vulnMult = Math.max(e.vulnMult || 1, mult);
    e.vulnUntil = Math.max(e.vulnUntil || 0, state.clock + duration);
  }

  function auraArmorMulFor(target, opts) {
    if (!target || opts && opts.ignoreAuraArmor) return 1;
    let mul = 1;
    for (const source of state.enemies) {
      if (!source || source === target || source._dead) continue;
      const ability = source.ability;
      if (!ability || ability.id !== "auraArmor") continue;
      const radius = ability.radius || 0;
      if (radius <= 0 || Math.hypot(source.x - target.x, source.y - target.y) > radius) continue;
      mul = Math.min(mul, ability.damageMul || 0.75);
    }
    return mul;
  }

  function applyDamage(e, amount, opts) {
    if (!e || e._dead || e._leaked) return 0;
    opts = opts || {};
    let dmg = Math.max(0, amount || 0) * thunderSlowModifier(e, opts.element) * (e.terrainDamage ?? 1) * (e.beaconExpose || 1);
    if (dmg <= 0) return 0;
    e._dodgedLastHit = false;
    e._reflectedLastHit = false;
    e._armoredLastHit = false;
    if (opts.source === "skill" && e.ability && e.ability.id === "reflectOnce" && !e.reflectedSkill) {
      e.reflectedSkill = true;
      e._reflectedLastHit = true;
      return 0;
    }
    if (e.move) {
      const through = bossMoves.guard(e, state.clock, opts);
      if (!through) { e._reflectedLastHit = opts.source === "skill"; return 0; }
      dmg *= through;
    }
    const armorMul = auraArmorMulFor(e, opts);
    if (armorMul < 1) {
      dmg *= armorMul;
      e._armoredLastHit = true;
    }
    if (!opts.bypassShield && !opts.noDodge && e.ability && e.ability.id === "dodgeFirst" && !e._dodgeTried) {
      e._dodgeTried = true;
      if ((e._dodgeRoll || 0) < (e.ability.chance || 0)) {
        e._dodgedLastHit = true;
        return 0;
      }
    }
    const hpBefore = e.hp;
    const shieldBefore = e.shield || 0;
    if (!opts.bypassShield && e.shield > 0) {
      const shieldHit = Math.min(e.shield, dmg);
      e.shield -= shieldHit;
      dmg -= shieldHit;
      if (e.shield <= 0) stageEvent("shield", { e });
      if (shieldHit > 0) e._lastHitAt = state.clock;
    }
    if (dmg > 0) {
      // 連心咒獨立到期。普通攻擊留下的記號不能把四成增傷一直延下去。
      if (!opts.noVuln) dmg *= Math.max(e.vulnUntil > state.clock ? e.vulnMult || 1 : 1,
        e.runeUntil > state.clock ? 1.4 : 1);
      e.hp -= dmg;
    }
    const hpDealt = Math.max(0, hpBefore - Math.max(0, e.hp));
    const shieldDealt = Math.max(0, shieldBefore - Math.max(0, e.shield || 0));
    const totalDealt = hpDealt + shieldDealt;
    if (totalDealt > 0) window.TDTerrain?.hit(state, e, opts, stageEvent);
    if (totalDealt > 0 && !opts.noHitFlash) stageEvent("damage", { e, amount: totalDealt, source: opts.source, mult: elementMultiplier(opts.element, e.element) });
    if (totalDealt > 0 && e.hp > 0 && !opts.noHitFlash && !(e.hurtUntil > state.clock)) {
      e.hurtUntil = state.clock + ENEMY_HURT_TIME;
    }
    const telemetry = state.combatTelemetry && state.combatTelemetry.waves[state.wave];
    if (telemetry && totalDealt > 0) {
      const source = typeof opts.source === "string" && opts.source ? opts.source : "other";
      telemetry.playerDamage += totalDealt;
      telemetry.damageBySource[source] = (telemetry.damageBySource[source] || 0) + totalDealt;
      if (e.boss) telemetry.bossDamage += totalDealt;
    }
    return totalDealt;
  }

  function applyPoison(e, poison) {
    if (!e || e._dead || !poison || !(poison.dps > 0) || !(poison.duration > 0)) return;
    const stacks = e.poisonStacks || (e.poisonStacks = []);
    const stack = { dps: poison.dps, until: state.clock + poison.duration };
    const maxStacks = Math.max(1, poison.maxStacks || 1);
    if (stacks.length < maxStacks) stacks.push(stack);
    else {
      let replaceAt = 0;
      for (let i = 1; i < stacks.length; i++) if (stacks[i].until < stacks[replaceAt].until) replaceAt = i;
      stacks[replaceAt] = stack;
    }
  }

  function updateEnemyStatuses(dt) {
    for (const e of state.enemies) {
      if (e._dead || !e.poisonStacks || !e.poisonStacks.length) continue;
      e.poisonStacks = e.poisonStacks.filter((s) => s.until > state.clock && s.dps > 0);
      if (!e.poisonStacks.length) continue;
      const dps = e.poisonStacks.reduce((sum, s) => sum + s.dps, 0) * (e.boss ? 0.5 : 1);
      const dealt = applyDamage(e, dps * dt, { source: "poison", bypassShield: true, noHitFlash: true });
      if (dealt > 0) {
        e._poisonAcc = (e._poisonAcc || 0) + dealt;
        const due = state.clock - (e._poisonFloatAt || 0) >= 1;
        const shown = Math.floor(e._poisonAcc);
        if (shown >= 1 || (due && e._poisonAcc >= 0.5)) {
          e._poisonAcc = 0;
          e._poisonFloatAt = state.clock;
        }
      }
      if (e.hp <= 0) killEnemy(e);
    }
  }

  function updateEnemyAbilities(dt) {
    for (const e of state.enemies) {
      if (e._dead) continue;
      if (e.ability && e.ability.id === "shieldRegen" && e.maxShield > 0 && e.shield < e.maxShield) {
        const delay = e.ability.delay || 0;
        const perSec = e.ability.perSec || 0;
        const lastHit = e._lastHitAt == null ? -Infinity : e._lastHitAt;
        if (perSec > 0 && state.clock - lastHit >= delay) {
          e.shield = Math.min(e.maxShield, e.shield + perSec * dt);
        }
      }
      if (e.ability && e.ability.id === "bloodrage" && !e._enraged && e.hp > 0 && e.maxHp > 0 && e.hp / e.maxHp <= (e.ability.threshold || 0.4)) {
        e._enraged = true;
        e.speed *= e.ability.speedMul || 1.35;
        e.color = "#f97316";
      }
      if (e.ability && e.ability.id === "towerMute") {
        e.muteCd = (e.muteCd || 0) - dt;
        if (e.muteCd <= 0) {
          const range = e.ability.range || 0;
          const target = TDRules.selectTowerMuteTarget ? TDRules.selectTowerMuteTarget(e, state.towers, range) : null;
          if (target && target.tower) {
            target.tower.mutedUntil = Math.max(target.tower.mutedUntil || 0, state.clock + (e.ability.duration || 2));
            target.tower.lastMutedBy = e.uid;
            e.muteCd = e.ability.interval || 3;
          } else {
            e.muteCd = 0.25;
          }
        }
      }
      if (!e.healRadius || !e.healAmount || !e.healInterval) continue;
      e.healCd -= dt;
      if (e.healCd > 0) continue;
      e.healCd += e.healInterval;
      let healed = 0;
      for (const ally of state.enemies) {
        if (ally === e || ally._dead || ally.hp >= ally.maxHp) continue;
        if (Math.hypot(ally.x - e.x, ally.y - e.y) > e.healRadius) continue;
        const before = ally.hp;
        ally.hp = Math.min(ally.maxHp, ally.hp + e.healAmount);
        healed += ally.hp - before;
      }
      if (healed > 0) {
      }
    }
  }

  function towerDisabled(tw) {
    return (tw.stunnedUntil || 0) > state.clock || (tw.mutedUntil || 0) > state.clock;
  }
  const signatureEnv = {
    stat: towerStat, disabled: towerDisabled, target: acquireTarget, say: stageEvent,
    deal: dealDamage, poison: applyPoison
  };

  function updateBeaconAuras() {
    for (const e of state.enemies) {
      if (!e || e._dead) continue;
      e.beaconSlowUntil = e.soulUntil > state.clock ? e.soulUntil : 0;
      e.beaconSlowFactor = e.beaconSlowUntil ? (e.boss ? .6 : .25) : 1;
      e.revealedUntil = 0;
      e.beaconExpose = 1;
    }
    for (const tw of state.towers) {
      const def = TOWERS[tw.type];
      if (!def || !def.slowAura || towerDisabled(tw)) continue;
      const range = towerStat(tw, "range");
      const factor = 1 - towerStat(tw, "slowAura");
      const expose = tw.route==="split" ? (tw.level>=6 ? 1.2 : 1.12) : 1;
      for (const e of state.enemies) {
        if (!e || e._dead || Math.hypot(e.x - tw.x, e.y - tw.y) > range) continue;
        e.revealedUntil = Math.max(e.revealedUntil || 0, state.clock + 0.2);
        e.beaconExpose = Math.max(e.beaconExpose, expose);
        e.beaconSlowUntil = Math.max(e.beaconSlowUntil || 0, state.clock + 0.2);
        e.beaconSlowFactor = Math.min(e.beaconSlowFactor || 1, factor);
      }
    }
  }

  // ===== 主迴圈 =====
  function resetFrameTiming() {
    lastT = null;
    frameAccumulator = 0;
    perfState.sampleStart = 0;
    perfState.sampleFrames = 0;
    perfState.lowSamples = perfState.highSamples = 0;
  }
  function startLoop() {
    if (state.running) return;
    state.running = true;
    liveLoopActive = true;
    resetFrameTiming();
  }
  function advanceFrame(t, shouldRender) {
    engineMetrics.lastSteps = 0;
    if (!state || document.hidden) { resetFrameTiming(); return 0; }
    const timestamp = Number.isFinite(t) ? t : 0;
    const elapsed = lastT == null ? 0 : Math.max(0, (timestamp - lastT) / 1000);
    lastT = timestamp;
    const wallDt = Math.min(MAX_FRAME_DELTA, elapsed);
    engineMetrics.frames++;
    if (window.TDStage) window.TDStage.tick(wallDt);
    updatePerformanceMonitor(timestamp);
    if (state.running && liveLoopActive && !state.over && !state.paused && !state.gift && !waitingForFirstBuild()) {
      const speed = Math.max(1, Math.min(3, Number(state.speed) || 1)) * (window.TDStage ? window.TDStage.timeScale() : 1) * (state.waitFirstTower ? .22 : 1);
      frameAccumulator += wallDt * speed;
      engineMetrics.droppedSeconds += Math.max(0, elapsed - wallDt) * speed;
      while (frameAccumulator + 1e-9 >= FIXED_STEP && engineMetrics.lastSteps < MAX_FRAME_STEPS) {
        update(FIXED_STEP);
        frameAccumulator = Math.max(0, frameAccumulator - FIXED_STEP);
        engineMetrics.lastSteps++;
        engineMetrics.steps++;
        if (state.over || state.paused || state.gift || !state.running) { frameAccumulator = 0; break; }
      }
      if (frameAccumulator >= FIXED_STEP) {
        const remainder = frameAccumulator % FIXED_STEP;
        engineMetrics.droppedSeconds += frameAccumulator - remainder;
        frameAccumulator = remainder;
      }
    } else {
      frameAccumulator = 0;
      if (!state.running && !state.paused && !state.over) {
        if (state.banner && state.banner.life > 0) state.banner.life -= wallDt;
      }
    }
    if (shouldRender !== false && (!state.running || liveLoopActive)) {
      render(state.running && !state.paused && !state.over ? frameAccumulator / FIXED_STEP : 1);
    }
    return engineMetrics.lastSteps;
  }
  // D10 暫停切換
  function setPaused(value) { state.paused = !!value; resetFrameTiming(); return state.paused; }
  function togglePause() { return setPaused(!state.paused); }
  document.addEventListener("visibilitychange", () => {
    // Hiding the tab freezes the clock without changing the player's pause choice.
    resetFrameTiming();
  });

  const ENEMY_HURT_TIME = .15, ENEMY_DEATH_TIME = .45;

  // Only the final path segment can enter reach. The attacker stays targetable
  // through preparation. A kill cancels the hit and freezing delays contact.
  function siege(e, target, reach, dt, frozen) {
    if (!e.siege) {
      const duration = e.boss ? .48 : .30;
      e.siege = {duration, elapsed:0, reach};
      if (Math.abs(target.x-e.x)>1) e.flipX=target.x<e.x;
      return;
    }
    if (frozen || e._dead || e._leaked) return;
    e.siege.elapsed+=dt;
    if (e.siege.elapsed+1e-9 < e.siege.duration) return;
    if (Math.hypot(target.x-e.x,target.y-e.y)>e.siege.reach+.001) {e.siege=null;return;}
    e.wp++;
    leak(e);
  }

  function update(dt) {
    if (!(dt > 0) || !Number.isFinite(dt) || state.over || state.awaitingRevive || state.saveBlocked || state.gift || state.paused) return;
    if (waitingForFirstBuild()) return;
    for (const group of [state.enemies, state.heroes, state.bullets]) {
      for (const entity of group) { entity._renderPrevX = entity.x; entity._renderPrevY = entity.y; }
    }
    // 生成本波敵人
    if (state.spawnQueue.length > 0) {
      state.spawnTimer -= dt;
      while (state.spawnTimer <= 0 && state.spawnQueue.length) {
        const spawn = state.spawnQueue.shift();
        spawnEnemy(spawn);
        state.spawnTimer += Math.max(FIXED_STEP, GAME.spawnInterval * (spawn.spacing || 1));
      }
    }

    // 技能冷卻
    Object.keys(state.skillCooldowns).forEach((k) => {
      if (state.skillCooldowns[k] > 0) state.skillCooldowns[k] = Math.max(0, state.skillCooldowns[k] - dt);
    });

    // D5 連殺計時：超時未擊殺則 combo 歸零
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 0;
    }
    // D8 事件波橫幅倒數
    if (state.banner && state.banner.life > 0) state.banner.life -= dt;

    // 女神聖光反擊（2 級起解鎖）：定期攻擊終點附近的敵人
    const gd = state.goddess;
    if (gd.level >= GODDESS.smiteUnlockLevel) {
      gd.smiteCd -= dt;
      // 最後 0.18 秒舉杖，杖尖推出時才結算。起手後目標死亡或漏怪就揮空。
      if (gd.smiteCd <= .18 && !gd.smiteTarget) {
        const targets = state.enemies.filter((e) => !e._dead && !e._leaked && Math.hypot(e.x - gd.x, e.y - gd.y) <= GODDESS.smiteRange);
        if (targets.length) {
          gd.smiteTarget = targets.sort((a, b) => b.wp - a.wp)[0];
          gd.smiteCd = .18;
        }
      }
      if (gd.smiteCd <= 0 && gd.smiteTarget) {
        const t = gd.smiteTarget;
        gd.smiteTarget = null;
        gd.smiteAt = state.clock;
        gd.smiteCd = GODDESS.smiteInterval;
        if (!t._dead && !t._leaked && state.enemies.includes(t) && Math.hypot(t.x - gd.x, t.y - gd.y) <= GODDESS.smiteRange) {
          applyDamage(t, GODDESS.smiteDamage + (state.growth?.activeGuard === "repel" ? 5 * state.growth.goddess.repel : 0), { source: "goddess" });
          playSfx("holy");
          state.bullets.push({ x: gd.x, y: gd.y, target: t, speed: 500, color: "#fde047", damage: 0, element: "physical", _holy: true });
          if (t.hp <= 0) killEnemy(t);
        }
      }
    }

    updateEnemyStatuses(dt);
    updateEnemyAbilities(dt);
    if (bossMoves) for (const e of state.enemies) if (e.move) bossMoves.step(e, dt, bossWorld());
    updateBeaconAuras();
    window.TDTerrain?.step(state, stageEvent);

    // 敵人移動
    for (const e of state.enemies) {
      if (state.over || state.awaitingRevive) break;
      if (e._leaked) continue;
      if (e._dead) continue;
      const frozen = e.frozenUntil > state.clock;
      let frostFactor = e.slowUntil > state.clock ? e.slowFactor : 1;
      if (state.stageId) frostFactor = window.TDCampaign.slowFactor(state.stageId,e.id,frostFactor);
      const beaconFactor = e.beaconSlowUntil > state.clock ? e.beaconSlowFactor : 1;
      const spd = frozen ? 0 : e.speed * Math.min(frostFactor, beaconFactor) * (e.move ? bossMoves.speed(e, state.clock) : 1);
      let remaining = spd * dt * (e.terrainSpeed ?? 1);
      const movedFrom=e.walkDist;
      // Keep unspent distance at corners. This also handles zero-length waypoints.
      while (!e._leaked) {
        const target = state.path[e.wp];
        if (!target) { leak(e); break; }
        const dx = target.x - e.x, dy = target.y - e.y;
        const dist = Math.hypot(dx, dy);
        const lastSegment=e.wp===state.path.length-1;
        const reach=lastSegment ? Math.min(e.boss ? 20 : 14, Math.max(3,e.speed*.18)) : 0;
        if (lastSegment && (e.siege || dist<=reach+.001)) {
          siege(e,target,reach,dt,frozen);
          break;
        }
        if (dist > 0.001) {
          if (remaining <= 0) break;
          e.vx = dx / dist; e.vy = dy / dist;
          if (Math.abs(e.vx) > 0.08) e.flipX = e.vx < 0;
        }
        const step = Math.min(remaining, lastSegment ? dist-reach : dist);
        e.walkDist += step;
        remaining -= step;
        if (lastSegment || (remaining < 1e-9 && step < dist)) {
          e.x += e.vx * step; e.y += e.vy * step;
          if (lastSegment && dist-step<=reach+.001) siege(e,target,reach,0,frozen);
          break;
        }
        if (step >= dist) { e.x = target.x; e.y = target.y; e.wp++; }
        else { e.x += e.vx * step; e.y += e.vy * step; break; }
        if (state.over) break;
      }
    }
    if (state.over || state.awaitingRevive) return;
    retainInPlace(state.enemies, (e) => {
      if (e._leaked) return false;
      if (!e._dead) return true;
      const startedAt = Number.isFinite(e.deathStartedAt) ? e.deathStartedAt : state.clock;
      const duration = e.deathDuration || ENEMY_DEATH_TIME;
      return state.clock - startedAt < duration;
    });

    // 塔射擊
    for (const tw of state.towers) {
      if (towerDisabled(tw)) continue;
      if (TOWERS[tw.type].support) {
        window.TDSignatures?.pulse(state, tw, signatureEnv);
        continue;
      }
      tw.cd = Math.max(-dt, tw.cd - dt);
      if (tw.cd > 0) continue;
      const target = acquireTarget(tw);
      if (target) { fire(tw, target); tw.cd += 1 / towerStat(tw, "fireRate"); }
    }

    // 英雄：自主尋敵、移動、攻擊
    for (const h of state.heroes) updateHero(h, dt);

    // 子彈移動
    for (const b of state.bullets) {
      if (b.target && !b.target._dead && !b.target._leaked) {
        const dx = b.target.x - b.x, dy = b.target.y - b.y;
        const d = Math.hypot(dx, dy);
        const step = b.speed * dt;
        if (step >= d) { hit(b); b._done = true; }
        else { b.x += (dx / d) * step; b.y += (dy / d) * step; }
      } else { b._done = true; }
    }
    retainInPlace(state.bullets, (b) => !b._done);

    // 粒子（擴張環不移動；爆裂粒子受重力；文字往上飄不受重力）

    state.clock += dt;

    // 波次結束判定
    if (!state.over && !state.awaitingRevive && state.goddess.hp > 0 && !state.betweenWaves && state.spawnQueue.length === 0 && state.enemies.length === 0) {
      state.betweenWaves = true;
      state.clearedWave = Math.max(state.clearedWave || 0, state.wave);
      let expeditionGold = 0;
      if (isExpedition()) {
        const result = window.TDExpedition.finishWave(state.expedition, state.wave);
        state.expedition = result.run; refreshExpeditionModifiers();
        expeditionGold = result.goldBonus;
        state.goddess.hp = Math.min(state.goddess.maxHp, state.goddess.hp + result.heal);
        if (state.expedition.completed) state.victory = true;
      }
      state.goddess.hp = Math.min(state.goddess.maxHp, state.goddess.hp + (state.growth?.activeGuard === "heal" ? state.growth.goddess.heal * 2 : 0));
      const bonus = Math.round(waveGoldBonus(state.wave) * ((state.mapDef && state.mapDef.goldMul) || 1) * affixMul("waveGoldMul")) + expeditionGold + (state.boons.income||0)*20; // 經典獎勵 + 當波一次性遠征獎勵
      state.gold += bonus;
      state.goddess.hp = Math.min(state.goddess.maxHp, state.goddess.hp+(state.boons.spring || 0)*8);
      window.TDTactics?.offer(state);
      const telemetry = state.combatTelemetry && state.combatTelemetry.waves[state.wave];
      if (telemetry) {
        telemetry.waveGold = bonus;
        telemetry.endedAt = state.clock;
      }
      state.score += state.wave * 10;
      const clean = (state.waveLeaks || 0) === 0;
      state.cleanStreak = clean ? (state.cleanStreak || 0) + 1 : 0;
      let soulReward = 0;
      if (!state.soulRewardedWaves.has(state.wave)) {
        soulReward = TDRules.waveSoulReward(state.wave, getDifficulty().id);
        state.soulRewardedWaves.add(state.wave);
        state.runSoulEarned += soulReward;
      }
      if (soulReward > 0) {
        log(`第 ${state.wave} 波守住了！+${bonus} 金，+${soulReward} 魂晶`);
        if (typeof window.__tdWaveCleared === "function") {
          window.__tdWaveCleared({
            runId: state.runId, mode: state.mode, stageId: state.stageId, finalWave: state.expedition?.finalWave || 0,
            bossKilled: !!telemetry?.bossKills, bossWave: !!telemetry?.bossSpawned,
            heroGrowth: state.heroes.filter(h=>!h.guest).map(h=>({id:h.id,xp:h.runXp || 0})),
            wave: state.wave,
            reward: soulReward,
            total: state.runSoulEarned,
            difficultyId: getDifficulty().id,
            ...(isExpedition() ? { mode: state.mode, missionId: state.expedition.missionId, victory: !!state.victory } : {}),
          });
        }
      } else {
        log(`第 ${state.wave} 波守住了！+${bonus} 金`);
      }
      celebrateWaveClear(state.wave, bonus, clean);
      notifyUI();
      if (isExpedition() && state.expedition.completed) {
        state.victory = true;
        if (!state.saveBlocked && !state.over) gameOver();
      }
    }
  }
  // 敵人漏過終點 = 攻擊守護女神
  function leak(e) {
    if (e._leaked || e._dead) return;
    e._leaked = true;
    // Preserve recovery poses as visual-only records. No second target, reward or leak.
    if (e._waveTracked) {
      state.waveResolved = Math.min(state.waveTotal || Infinity, (state.waveResolved || 0) + 1);
      e._waveTracked = false;
    }
    let dmg = Math.round(e.leak * (e.boss ? 4 : 3) * affixMul("leakDamageMul")); // 漏過對女神造成的傷害
    const ward = expeditionModifier("firstLeakWardPerWave");
    if (ward > 0 && !state.betweenWaves && !state.expeditionLeakWardUsed) {
      dmg *= ward; state.expeditionLeakWardUsed = true;
    }
    const telemetry = state.combatTelemetry && state.combatTelemetry.waves[state.wave];
    if (telemetry) {
      telemetry.leaks += 1;
      telemetry.goddessDamage += dmg;
    }
    state.runLeaks = state.runLeaks || { total: 0, byWave: {} };
    const waveKey = String(Math.max(1, state.wave || 1));
    const waveEntry = state.runLeaks.byWave[waveKey] || { count: 0, damage: 0, byType: {} };
    waveEntry.count += 1;
    waveEntry.damage += dmg;
    const type = ENEMIES[e.type] ? e.type : (ENEMIES[e.id] ? e.id : "slime");
    waveEntry.byType[type] = (waveEntry.byType[type] || 0) + 1;
    state.runLeaks.byWave[waveKey] = waveEntry;
    state.runLeaks.total += 1;
    state.waveLeaks = (state.waveLeaks || 0) + 1;
    state.cleanStreak = 0;
    state.goddess.hp -= dmg;
    stageEvent("leak", { e });
    log(`${e.name}溜過去了！${GODDESS.name} -${dmg} 生命`, "bad");
    if (state.goddess.hp <= 0) {
      state.goddess.hp = 0;
      if (isExpedition() && !state.revived && !state.awaitingRevive && window.__tdOfferRevive?.(state.runId)) {
        state.awaitingRevive = true;
        state.lethalLeak = e;
        setPaused(true);
      } else gameOver();
    }
    notifyUI();
  }

  function finishRevive(runId, earned) {
    if (runId !== state.runId || !state.awaitingRevive || state.over || state.revived) return false;
    state.awaitingRevive = false;
    const enemy = state.lethalLeak;
    state.lethalLeak = null;
    if (!earned) { gameOver(); return true; }
    state.revived = true;
    playSfx("reward");
    state.goddess.hp = Math.max(1, Math.ceil(state.goddess.maxHp * 0.30));
    // A last leak must be intercepted. Never award a wave for closing an ad.
    if (!state.spawnQueue.length && !state.enemies.some(other=>!other._leaked && !other._dead)) {
      const start = state.path[state.path.length - 2];
      Object.assign(enemy,{x:start.x,y:start.y,wp:state.path.length-1,_leaked:false,_waveTracked:true,siege:null,hurtUntil:0});
      state.waveResolved = Math.max(0,state.waveResolved - 1);
    }
    notifyUI(true);
    return true;
  }

  // ===== 英雄系統 =====
  // 上場：在女神（終點）附近放一個英雄
  function deployHero(heroId, progress) {
    const def = HEROES[heroId];
    if (!def) return false;
    const end = state.path[state.path.length - 1];
    const longLevel = progress && typeof progress.level === "number" ? progress.level : heroLongLevelFromProgress(progress);
    const longBonus = heroLongBonusFromProgress(progress);
    const h = {
      id: heroId, level: 1, xp: 0, startLevel: 1, startXp: 0, runXp: 0, levelsGained: 0, longLevel, longBonus,
      x: end.x - 60 + (Math.random() * 40 - 20), y: end.y - 60 + (Math.random() * 40 - 20),
      facing: "down", cd: 0, uid: "h" + (Math.random() * 1e9 | 0),
      walkDist: 0, animSeed: Math.random(), moving: false,
      attackPhase: "idle", attackTimer: 0, attackTarget: null, attackConnected: false,
    };
    // A sprite's full footprint must start on land, including the lava shoreline.
    if (TDRules.mapWalkable && !TDRules.mapWalkable(state.mapDef, h.x, h.y, HERO_NAV_RADIUS)) {
      const candidates = [{ x: end.x - 50, y: end.y - 50 }, end].concat(state.mapDef.buildPads || []);
      const safe = candidates.find((point) => TDRules.mapWalkable(state.mapDef, point.x, point.y, HERO_NAV_RADIUS));
      if (!safe) return false;
      h.x = safe.x; h.y = safe.y;
    }
    state.heroes.push(h);
    playSfx("summon");
    const loreData = getLore();
    const quote = typeof loreData.deployQuoteFor === "function" ? loreData.deployQuoteFor(heroId) : "";
    if (quote) {
      log(`${def.name}：「${quote}」`);
      const lead = typeof loreData.deployLeadFor === "function" ? loreData.deployLeadFor(heroId) : quote;
    } else {
      log(`${def.name} 上場！`);
    }
    notifyUI();
    return true;
  }

  function selectHeroGuard(uid) {
    const h = state.heroes.find((hero) => hero.uid === uid);
    if (!h) return false;
    state.pendingHero = h.uid;
    state.selectedTowerType = null;
    state.selectedTower = null;
    log(`選好${HEROES[h.id].name}了，點地圖決定要守哪裡。`);
    notifyUI();
    return true;
  }

  // 站不了人回 false；點自己是取消駐守，回 "off"。
  function setHeroGuard(uid, x, y) {
    const h = state.heroes.find((hero) => hero.uid === uid);
    if (!h) return false;
    const onSelf = Math.hypot(x - h.x, y - h.y) < CELL * 0.6;
    if (!onSelf && !state.debugIgnoreTerrain && TDRules.heroRoute && !queryHeroRoute(h, { x, y }).reachable) {
      log("這裡站不了人，換陸地或橋上。", "bad");
      notifyUI();
      return false;
    }
    h.guardPoint = onSelf ? null : { x, y };
    h.navigation = null;
    state.pendingHero = null;
    log(onSelf ? `${HEROES[h.id].name}不用守了，自己去找怪打。` : `${HEROES[h.id].name}守在這裡了！`);
    notifyUI();
    return onSelf ? "off" : true;
  }

  const HERO_GUARD_RADIUS = 130; // 駐守英雄的防守範圍
  const HERO_ATTACK_PHASE = Object.freeze({
    IDLE: "idle", ANTICIPATION: "anticipation", IMPACT: "impact", RECOVERY: "recovery",
  });

  function heroAttackPhaseDuration(def, phase) {
    const interval = 1 / def.atkRate;
    if (phase === HERO_ATTACK_PHASE.ANTICIPATION) return Math.max(0.1, Math.min(0.24, interval * 0.28));
    if (phase === HERO_ATTACK_PHASE.IMPACT) return Math.max(0.055, Math.min(0.09, interval * 0.12));
    if (phase === HERO_ATTACK_PHASE.RECOVERY) return Math.max(0.12, Math.min(0.28, interval * 0.3));
    return 0;
  }

  // Manual abilities run on the same fixed clock as the attack pose. A miss
  // still plays recovery, but never spends the cooldown.
  const aliveTarget=e=>!e._dead && !e._leaked && e.hp>0;
  function staggerHeroes(e){
    if(!e || !state.heroes)return;
    for(const h of state.heroes) {
      if(h.command || h.stagger || Math.hypot(h.x-e.x,h.y-e.y)>112)continue;
      const down=Math.hypot(h.x-e.x,h.y-e.y)<=58;
      h.stagger={elapsed:0,down,duration:down?1.05:.28};
      h.attackPhase="idle"; h.attackTarget=null; h.moving=false;
    }
  }
  function castHero(uid,x,y){
    const h=state.heroes.find(actor=>actor.uid===uid);
    if(!h || !window.TDTactics || h.command || h.stagger || h.skillReady>state.clock ||
       state.over || state.paused || state.awaitingRevive || state.saveBlocked ||
       state.betweenWaves || isSkillLocked() || !Number.isFinite(x) || !Number.isFinite(y))return false;
    const a=window.TDTactics.command(h);
    if(!state.enemies.some(e=>aliveTarget(e) && Math.hypot(e.x-x,e.y-y)<=a.radius))return false;
    h.attackPhase="idle"; h.attackTarget=null; h.moving=false;
    h.command={...a,x,y,t:0,hitAt:.34,hit:false};
    playSfx("summon");
    return true;
  }
  function chainLightning(source,damage,ignored,owner){
    const arcs=[];
    let from=source;
    for(let i=0;i<3;i++){
      const next=state.enemies.filter(e=>aliveTarget(e) && !ignored.has(e) &&
          Math.hypot(e.x-from.x,e.y-from.y)<=154)
        .sort((a,b)=>Math.hypot(a.x-from.x,a.y-from.y)-Math.hypot(b.x-from.x,b.y-from.y))[0];
      if(!next)break;
      ignored.add(next);
      if(!applyDamage(next,damage*Math.pow(.8,i),{source:"skill",element:"thunder"}))break;
      if(next.hp<=0){killEnemy(next);if(owner)grantXp(owner,next);}
      arcs.push(next);from=next;
    }
    if(arcs.length)stageEvent("skill",{id:"thunder",x:source.x,y:source.y,targets:arcs});
    return arcs.length;
  }
  function resolveCommand(h,a){
    const element=HEROES[h.id].element, power=heroBattleStat(h,"atk")*a.scale;
    const targets=state.enemies.filter(e=>aliveTarget(e) && Math.hypot(e.x-a.x,e.y-a.y)<=a.radius)
      .sort((l,r)=>r.walkDist-l.walkDist);
    const hits=[];
    let spark=null, steam=false;
    for(const e of targets){
      const cold=e.slowUntil>state.clock || e.frozenUntil>state.clock;
      const finisher=a.kind==="blade" && e.hp<e.maxHp*.4;
      const mult=finisher?2:cold && a.kind==="burn"?1.6:cold && element==="thunder"?1.4:1;
      const dealt=applyDamage(e,power*mult*elementMultiplier(element,e.element),
        {source:"skill",element,bypassShield:a.kind==="blade"});
      if(!dealt)continue;
      hits.push(e);
      if(cold && element==="thunder")spark=e;
      if(cold && a.kind==="burn")steam=true;
      if(["freeze","stun","staff"].includes(a.kind))
        e.frozenUntil=Math.max(e.frozenUntil||0,state.clock+(a.kind==="freeze"?2.8:1.25));
      if(a.kind==="mark")markVulnerable(e,1.30,5);
      if(a.kind==="burn")applyPoison(e,{dps:power*.10,duration:3,maxStacks:1});
      if(e.hp<=0){killEnemy(e);grantXp(h,e);}
    }
    if(!hits.length){window.TDHud?.tip("沒打中，還能再放一次");return;}
    if(a.kind==="heal"){
      const g=state.goddess;g.hp=Math.min(g.maxHp,g.hp+Math.min(24,hits.length*6));
    }
    if(a.kind==="volley" && aliveTarget(hits[0])){
      applyDamage(hits[0],power*.6,{source:"skill",element});
      if(hits[0].hp<=0){killEnemy(hits[0]);grantXp(h,hits[0]);}
    }
    const arcs=spark?chainLightning(spark,power*.75,new Set([spark]),h):0;
    h.skillReady=state.clock+18*Math.pow(.9,Math.min(8,state.boons.echo||0));
    state.skillCasts++;
    const fx=element==="ice"?"freeze":element==="thunder"?"thunder":a.kind==="mark"?"sealarray":"judgment";
    stageEvent("skill",{id:fx,x:a.x,y:a.y,targets:hits});
    window.TDHud?.tip(a.title+(spark?" · 冰雷連鎖 "+(arcs+1)+" 隻":steam?" · 冰火爆裂":" · 命中 "+hits.length+" 隻"));
  }
  function updateHero(h, dt) {
    const def = HEROES[h.id];
    h.moving = false;
    h.cd = Math.max(0, (h.cd || 0) - dt);
    if(h.stagger) {
      h.stagger.elapsed+=dt;
      if(h.stagger.elapsed>=h.stagger.duration)h.stagger=null;
      return;
    }
    if(h.command) {
      const a=h.command; a.t+=dt;
      if(!a.hit && a.t>=a.hitAt){a.hit=true;resolveCommand(h,a);}
      if(a.t>=a.hitAt+.48)h.command=null;
      return;
    }
    if (updateHeroAttack(h, dt)) return;
    // 待命/駐守點：有 guardPoint 用駐守點，否則女神身邊
    const homeX = h.guardPoint ? h.guardPoint.x : state.goddess.x - 50;
    const homeY = h.guardPoint ? h.guardPoint.y : state.goddess.y - 50;
    // 尋找敵人；駐守模式只鎖定駐守範圍內的敵人
    let target = null, best = Infinity;
    for (const e of state.enemies) {
      if (e._dead || e._leaked) continue;
      const d = (e.x - h.x) ** 2 + (e.y - h.y) ** 2;
      // 駐守模式：只打駐守點半徑內的敵人（不追遠的）
      if (h.guardPoint) {
        const dh = (e.x - homeX) ** 2 + (e.y - homeY) ** 2;
        if (dh > (HERO_GUARD_RADIUS + def.range) ** 2) continue;
      }
      if (d < best) { best = d; target = e; }
    }
    if (!target) {
      moveHeroAlongTerrain(h, homeX, homeY, heroBattleStat(h, "speed"), dt, "home");
      return;
    }
    const range = def.range;
    if (best > range * range) {
      moveHeroAlongTerrain(h, target.x, target.y, heroBattleStat(h, "speed"), dt, target.uid || target.seq || target.type);
    } else {
      faceToward(h, target.x, target.y);
      if (h.cd <= 0) heroAttack(h, target);
    }
  }

  // 設定朝向（四方向精靈圖切換用）
  function faceToward(h, tx, ty) {
    const dx = tx - h.x, dy = ty - h.y;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    if (Math.abs(dx) > Math.abs(dy)) h.facing = dx > 0 ? "right" : "left";
    else h.facing = dy > 0 ? "down" : "up";
  }

  function moveToward(h, tx, ty, speed, dt) {
    const dx = tx - h.x, dy = ty - h.y, d = Math.hypot(dx, dy);
    if (d < .001) return;
    faceToward(h, tx, ty); // 先定朝向，再移動
    const step = Math.min(d, speed * dt);
    h.x += (dx / d) * step; h.y += (dy / d) * step;
    h.walkDist = (h.walkDist || 0) + step;
    h.moving = step > 0;
  }

  function queryHeroRoute(start, goal) {
    const started = performance.now();
    const route = TDRules.heroRoute(state.mapDef, start, goal, { cellSize: HERO_NAV_CELL, radius: HERO_NAV_RADIUS });
    const elapsed = performance.now() - started;
    engineMetrics.navQueries++; engineMetrics.navQueryMs += elapsed;
    engineMetrics.navQueryMaxMs = Math.max(engineMetrics.navQueryMaxMs, elapsed);
    if (!route.reachable) engineMetrics.navQueryFailures++;
    return route;
  }

  function moveHeroAlongTerrain(h, tx, ty, speed, dt, intent) {
    if (state.debugIgnoreTerrain || !TDRules.heroRoute) { moveToward(h, tx, ty, speed, dt); return; }
    const goal = { x: Math.max(HERO_NAV_RADIUS, Math.min(W - HERO_NAV_RADIUS, tx)),
      y: Math.max(HERO_NAV_RADIUS, Math.min(H - HERO_NAV_RADIUS, ty)) };
    const key = `${intent}:${Math.floor(goal.x / HERO_NAV_CELL)},${Math.floor(goal.y / HERO_NAV_CELL)}`;
    let nav = h.navigation;
    const displaced = nav && nav.goal ? Math.hypot(goal.x - nav.goal.x, goal.y - nav.goal.y) : Infinity;
    // Follow an already safe corridor while a distant target moves a few
    // pixels. Replan on a material displacement, return/guard intent, failed
    // route, or end of the corridor; don't bunch eight A* calls at each cell.
    if (!nav || nav.key !== key && (!nav.reachable || intent === "home" || nav.intent === "home" ||
      displaced > HERO_NAV_CELL * 3 || nav.index >= nav.points.length)) {
      const route = queryHeroRoute(h, goal);
      nav = h.navigation = { key, intent, goal, points: route.points, index: 0, reachable: route.reachable };
    }
    if (!nav.reachable) return;
    // Changing target pixels inside one navigation cell only updates the final
    // leg after it is reached; never run A* once per hero per simulation tick.
    if (nav.index >= nav.points.length) {
      if (Math.hypot(goal.x - h.x, goal.y - h.y) < 2) return;
      if (!TDRules.lineWalkable(state.mapDef, h, goal, HERO_NAV_RADIUS)) {
        const route = queryHeroRoute(h, goal);
        nav = h.navigation = { key, intent, goal, points: route.points, index: 0, reachable: route.reachable };
        if (!nav.reachable) return;
      } else { nav.points = [goal]; nav.index = 0; }
    }
    let remaining = Math.max(0, speed * dt);
    while (remaining > 0 && nav.index < nav.points.length) {
      const point = nav.points[nav.index], distance = Math.hypot(point.x - h.x, point.y - h.y);
      if (distance < .001) { nav.index++; continue; }
      const step = Math.min(distance, remaining);
      moveToward(h, point.x, point.y, speed, step / speed);
      remaining -= step;
      if (step >= distance - .001) nav.index++;
    }
  }

  // 攻擊輸入只進入前搖；此函式不得造成傷害或建立子彈。
  function heroAttack(h, target) {
    const def = HEROES[h.id];
    if (!target || target._dead || target._leaked || (h.attackPhase && h.attackPhase !== HERO_ATTACK_PHASE.IDLE)) return false;
    faceToward(h, target.x, target.y);
    h.attackPhase = HERO_ATTACK_PHASE.ANTICIPATION;
    h.attackTimer = heroAttackPhaseDuration(def, HERO_ATTACK_PHASE.ANTICIPATION);
    h.attackTarget = target;
    h.attackConnected = false;
    h.cd = 1 / heroBattleStat(h, "atkRate");
    return true;
  }

  function updateHeroAttack(h, dt) {
    if (!h.attackPhase || h.attackPhase === HERO_ATTACK_PHASE.IDLE) return false;
    const def = HEROES[h.id];
    let remaining = Math.max(0, dt);
    while (h.attackPhase !== HERO_ATTACK_PHASE.IDLE && remaining >= h.attackTimer) {
      remaining -= h.attackTimer;
      if (h.attackPhase === HERO_ATTACK_PHASE.ANTICIPATION) {
        h.attackPhase = HERO_ATTACK_PHASE.IMPACT;
        h.attackTimer = heroAttackPhaseDuration(def, HERO_ATTACK_PHASE.IMPACT);
        resolveHeroAttackImpact(h);
      } else if (h.attackPhase === HERO_ATTACK_PHASE.IMPACT) {
        h.attackPhase = HERO_ATTACK_PHASE.RECOVERY;
        h.attackTimer = heroAttackPhaseDuration(def, HERO_ATTACK_PHASE.RECOVERY);
      } else {
        h.attackPhase = HERO_ATTACK_PHASE.IDLE;
        h.attackTimer = 0;
        h.attackTarget = null;
      }
    }
    if (h.attackPhase !== HERO_ATTACK_PHASE.IDLE) h.attackTimer -= remaining;
    return true;
  }

  function resolveHeroAttackImpact(h) {
    const def = HEROES[h.id];
    const target = h.attackTarget;
    if (!target || target._dead || target._leaked) return false;
    const activeRange = def.range + (def.role === "ranged" ? 12 : 18);
    if (Math.hypot(target.x - h.x, target.y - h.y) > activeRange) return false; // 揮空：impact 無命中
    faceToward(h, target.x, target.y);
    const atk = heroBattleStat(h, "atk");
    h.attackConnected = def.role === "ranged";
    if (def.role === "ranged") {
      // 遠程 active hitbox 只在 impact 幀建立；實際傷害仍由子彈碰撞結算。
      state.bullets.push({
        x: h.x, y: h.y, target, speed: 360, color: def.color,
        damage: atk, element: def.element, splash: def.splash || 0, slow: def.slow || 0,
        pierce: projectilePierce(def.element, def.pierce || 0, def.splash) || 0,
        _heroOwner: h, activeHitbox: true, attackPhase: HERO_ATTACK_PHASE.IMPACT,
      });
    } else {
      // 近戰：直接造成傷害；有 pierce 時一次掃中多名貼近敵人（孫悟空的連打感）
      const targets = [target];
      if (def.splash || def.pierce > 1) {
        const extra = state.enemies
          .filter(e => e !== target && !e._dead && !e._leaked && e.hp > 0 &&
            Math.hypot(e.x - h.x, e.y - h.y) <= activeRange &&
            (!def.splash || Math.hypot(e.x - target.x, e.y - target.y) <= def.splash))
          .sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y))
          .slice(0, def.splash ? Infinity : def.pierce - 1);
        targets.push(...extra);
      }
      for (const t of targets) {
        const mult = elementMultiplier(def.element, t.element);
        const dealt = applyDamage(t, atk * mult, { source: "hero", element: def.element, attackPhase: HERO_ATTACK_PHASE.IMPACT });
        if (dealt <= 0) continue;
        if (!h.attackConnected) stageEvent("heroHit", { h, t });
        h.attackConnected = true;
        if (t.hp <= 0) { killEnemy(t); grantXp(h, t); }
      }
    }
    // 牧師治療女神
    if (def.healGoddess) {
      state.goddess.hp = Math.min(state.goddess.maxHp, state.goddess.hp + def.healGoddess);
    }
    return true;
  }

  // 英雄獲得經驗並升級
  function grantXp(h, enemy) {
    const def = HEROES[h.id];
    const gained = HERO_LEVEL.xpPerKill * (enemy.boss ? 5 : 1);
    h.runXp = (h.runXp || 0) + gained;
    if (h.level >= HERO_LEVEL.maxLevel) return;
    h.xp += gained;
    while (h.level < HERO_LEVEL.maxLevel && h.xp >= xpForLevel(h.level)) {
      h.xp -= xpForLevel(h.level);
      h.level++;
      h.levelsGained = (h.levelsGained || 0) + 1;
      log(`${def.name} 升到 ${h.level} 級！`);
    }
    notifyUI();
  }

  function spawnSplitBat(parent) {
    if (!parent || parent._splitChild || !parent.ability || parent.ability.id !== "splitBat") return;
    const childHp = Math.max(1, Math.round((parent.maxHp || ENEMIES.bat.hp) * (parent.ability.childHpMul || 0.45)));
    const childReward = Math.max(1, Math.round((parent.reward || ENEMIES.bat.reward) * (parent.ability.childRewardMul || 0.35)));
    const child = createEnemy({ type: "bat", hpScale: 1 }, {
      x: parent.x,
      y: parent.y,
      wp: parent.wp,
      hp: childHp,
      maxHp: childHp,
      shield: 0,
      maxShield: 0,
      speed: (parent.speed || ENEMIES.bat.speed) * 1.08,
      reward: childReward,
      leak: 1,
      name: "小蝙蝠",
      ability: null,
      _splitChild: true,
      color: "#a78bfa",
    });
    state.enemies.push(child);
  }

  // 擊殺
  function killEnemy(e) {
    if (e._dead || e._leaked) return;
    e._dead = true;
    e.deathStartedAt = state.clock;
    stageEvent("kill", { e });
    e.deathDuration = ENEMY_DEATH_TIME;
    e.siege=null;
    if (e._waveTracked) {
      state.waveResolved = Math.min(state.waveTotal || Infinity, (state.waveResolved || 0) + 1);
      e._waveTracked = false;
    }
    spawnSplitBat(e);
    // D5 連殺：累積 combo，倍率提升金錢/分數
    state.combo++;
    state.comboTimer = 2.5; // 2.5 秒內再擊殺才接續
    state.kills++;
    const comboMul = 1 + Math.min(state.combo - 1, 20) * 0.05; // 每連殺 +5%，上限 +100%
    const reward = Math.round(e.reward * comboMul) + expeditionModifier("killGoldBonus");
    state.gold += reward;
    const telemetry = state.combatTelemetry && state.combatTelemetry.waves[state.wave];
    if (telemetry) {
      telemetry.kills += 1;
      telemetry.killGold += reward;
      if (e.boss) {
        telemetry.bossKills += 1;
        telemetry.bossGold += reward;
      }
    }
    state.score += reward;
    if (e.boss) {
      state.bossKills = (state.bossKills || 0) + 1;
    }
    // combo 達門檻時畫面跳大數字
    notifyUI();
  }

  // ===== 塔瞄準與射擊 =====
  function towerStat(tw, key) {
    let v = baseTowerStat(tw,key);
    if (tw.route && window.TDTactics) v = window.TDTactics.stat(tw,key,v);
    if (key==="damage" || key==="poisonDps") v *= 1+.12*(state.boons.forge||0);
    if (key==="fireRate" && v) {
      let boost=0;
      for(const ally of state.towers) {
        if(ally.type!=="support" || ally.route!=="split" || towerDisabled(ally))continue;
        if(Math.hypot(ally.x-tw.x,ally.y-tw.y)<=towerStat(ally,"range"))
          boost=Math.max(boost,ally.level>=6 ? .20 : .12);
      }
      v*=1+boost;
    }
    return v;
  }
  function baseTowerStat(tw, key) {
    const base = TOWERS[tw.type][key];
    const rank = state.growth?.towers?.[tw.type] || 0;
    const ranged = TOWERS[tw.type].support || state.growth?.branches?.[tw.type] === "B";
    const mastery = 1 + (ranged ? 0 : rank * 0.04) + (state.growth?.talents?.damage || 0) * 0.01;
    if (key === "damage") return (base || 0) * mastery * Math.pow(UPGRADE.damageMul, tw.level - 1) * affixMul("towerDamageMul") * eventMul("towerDamageMul");
    if (key === "poisonDps") return (base || 0) * mastery * Math.pow(UPGRADE.poisonDpsMul || UPGRADE.damageMul, tw.level - 1) * affixMul("towerDamageMul") * eventMul("towerDamageMul") * expeditionModifier("poisonDpsMul");
    if (key === "pierce") return projectilePierce(TOWERS[tw.type].element, base, TOWERS[tw.type].splash);
    if (key === "splash" && tw.type === "cannon") return base * expeditionModifier("cannonSplashMul");
    if (key === "slowDuration") return TOWERS[tw.type].slow ? 1.5 * (1 + (state.growth?.talents?.control || 0) * 0.025) * (tw.type === "frost" ? expeditionModifier("frostDurationMul") : 1) : 0;
    if (key === "range") return base * (1 + (ranged ? rank * 0.04 : 0)) * Math.pow(UPGRADE.rangeMul, tw.level - 1) * affixMul("towerRangeMul");
    if (key === "minRange") return base || 0;
    if (key === "buff") return (base || 0) + (tw.level - 1) * (TOWERS[tw.type].buffPerLevel || 0);
    return base;
  }
  function supportBuffFor(tw, excludeSupport) {
    let best = 0;
    for (const support of state.towers) {
      if (support === tw || support === excludeSupport || !TOWERS[support.type].support || towerDisabled(support)) continue;
      const range = towerStat(support, "range");
      if (Math.hypot(support.x - tw.x, support.y - tw.y) <= range) best = Math.max(best, towerStat(support, "buff"));
    }
    return best;
  }
  function effectiveTowerDamage(tw) {
    return towerStat(tw, "damage") * (1 + supportBuffFor(tw));
  }
  function towerDpsEstimate(tw) {
    const def = TOWERS[tw.type];
    if (!def || def.support) return 0;
    let dps = towerStat(tw, "damage") * (towerStat(tw,"fireRate") || 0);
    if (towerStat(tw, "splash")) dps *= 2.2;
    const pierce = towerStat(tw, "pierce");
    if (pierce) dps *= (1 + (pierce - 1) * 0.6);
    return dps;
  }
  function supportDpsGain(support) {
    if (!support || !TOWERS[support.type] || !TOWERS[support.type].support) return 0;
    const range = towerStat(support, "range");
    const buff = towerStat(support, "buff");
    return state.towers.reduce((sum, tw) => {
      if (tw === support || TOWERS[tw.type].support) return sum;
      if (Math.hypot(tw.x - support.x, tw.y - support.y) > range) return sum;
      const otherBuff = supportBuffFor(tw, support);
      const marginalBuff = Math.max(0, buff - otherBuff);
      return sum + towerDpsEstimate(tw) * marginalBuff;
    }, 0);
  }
  function acquireTarget(tw) {
    const def = TOWERS[tw.type];
    if (!def || def.support) return null;
    const priority = getTowerPriority(tw) || "auto";
    const range = towerStat(tw, "range");
    const minRange = towerStat(tw, "minRange") || 0;
    let best = null, bestScore = -Infinity, bestProgress = -Infinity;
    for (const e of state.enemies) {
      if (e._dead || e._leaked || e.hp <= 0 || e.hiddenUntil > state.clock) continue;
      const d = (e.x - tw.x) ** 2 + (e.y - tw.y) ** 2;
      if (d <= range * range && d >= minRange * minRange && (!e.terrainSight || d <= e.terrainSight ** 2)) {
        const target = state.path[e.wp];
        const prev = state.path[Math.max(0, e.wp - 1)];
        const segLen = state.pathSegmentLengths[e.wp] || (target && prev ? Math.max(1, Math.hypot(target.x - prev.x, target.y - prev.y)) : 1);
        const distToWaypoint = target ? Math.hypot(target.x - e.x, target.y - e.y) : 0;
        const prog = e.wp - Math.min(1, distToWaypoint / segLen); // 越前面越優先
        let score = prog;
        if (priority === "auto" && def.targetPriority === "midpath") {
          const ratio = Math.max(0, Math.min(1, (e.walkDist || 0) / (state.pathTotalLength || 1)));
          score = 100 - Math.abs(ratio - 0.55) * 100 + prog * 0.001;
        }
        if (priority === "boss") score = e.boss ? 1 : 0;
        else if (priority === "strong") score = Math.max(0, Number(e.hp) || 0) + Math.max(0, Number(e.shield) || 0);
        if (score > bestScore || (priority !== "auto" && score === bestScore && prog > bestProgress)) {
          bestScore = score; bestProgress = prog; best = e;
        }
      }
    }
    return best;
  }
  function getTowerPriority(tower) {
    const tw = tower || state && state.selectedTower;
    const def = tw && TOWERS[tw.type];
    if (!def || def.support) return null;
    return Object.prototype.hasOwnProperty.call(TOWER_PRIORITIES, tw.targetMode) ? tw.targetMode : "auto";
  }
  function setTowerPriority(tower, priority) {
    if (!state || state.over || !tower || !state.towers.includes(tower) || getTowerPriority(tower) === null ||
      !Object.prototype.hasOwnProperty.call(TOWER_PRIORITIES, priority)) return false;
    // This is a targeting preference, not another attack input. Keep cooldown,
    // already-launched projectiles and impact-time damage exactly as they are.
    tower.targetMode = priority;
    notifyUI();
    return true;
  }
  // 塔/元素對應的投射物圖

  function fire(tw, target) {
    if (!target || target._dead || target._leaked) return false;
    const def = TOWERS[tw.type];
    const poisonDps = towerStat(tw, "poisonDps");
    state.bullets.push({
      x: tw.x, y: tw.y, target, speed: def.id === "mortar" ? 250 : 320, color: def.color,
      damage: effectiveTowerDamage(tw), element: def.element,
      signatureTower: window.TDSignatures?.ready(tw, state.clock) ? tw : null,
      breaker: tw.route==="power" ? (tw.level>=6 ? 1.55 : 1.36) : 1,
      splash: towerStat(tw, "splash") || 0, slow: def.slow || 0, slowDuration: towerStat(tw, "slowDuration"),
      pierce: towerStat(tw, "pierce") || 0, type: tw.type,
      poison: poisonDps ? { dps: poisonDps, duration: def.poisonDuration, maxStacks: def.poisonMaxStacks } : null,
      vuln: def.vuln || null,
    });
    stageEvent("fire", { tw, target, bullet: state.bullets[state.bullets.length - 1] });
  }
  function hit(b) {
    // 命中當下先定好範圍，視覺和傷害共用同一組敵人，避免波及剛分裂的小怪。
    const targets = [b.target];
    if (b.splash || b.pierce) {
      const distance = e => Math.hypot(e.x - b.target.x, e.y - b.target.y);
      const near = state.enemies.filter(e => e !== b.target && !e._dead && !e._leaked && e.hp > 0 &&
        (b.splash ? distance(e) <= b.splash : distance(e) < 60));
      if (b.splash) targets.push(...near);
      else targets.push(...near.sort((a, c) => distance(a) - distance(c)).slice(0, b.pierce - 1));
    }
    stageEvent("hit", { bullet:b, targets:b.pierce ? targets : null });
    if (b.signatureTower && window.TDSignatures?.impact(state, b, targets, signatureEnv)) return;
    for (const e of targets) dealDamage(e, b);
  }
  function dealDamage(e, b) {
    if (!e || e._dead || e._leaked) return;
    const mult = elementMultiplier(b.element, e.element);
    // D6 塔協同：被減速或冰凍的敵人受傷 +25%（救活寒冰塔 → 成為增傷樞紐）
    const chilled = (e.slowUntil > state.clock) || (e.frozenUntil > state.clock);
    const synergy = chilled ? 1.25 : 1;
    const dmg = b.damage * mult * synergy * (e.boss || e.shield>0 ? (b.breaker||1) : 1);
    const dealt = applyDamage(e, dmg, { source: b._heroOwner ? "hero" : "tower", element: b.element });
    if (!(dealt > 0)) return 0;
    if (b.poison) applyPoison(e, b.poison);
    if (b.vuln) markVulnerable(e, b.vuln.mult, b.vuln.duration);
    if (b.slow) { e.slowUntil = state.clock + (Number.isFinite(b.slowDuration) ? b.slowDuration : 1.5); e.slowFactor = 1 - b.slow; }
    if (e.hp <= 0) { killEnemy(e); if (b._heroOwner && state.heroes.includes(b._heroOwner)) grantXp(b._heroOwner, e); }
    return dealt;
  }

  // ===== 主動技能 =====
  function castSkill(skillId, x, y) {
    const sk = SKILLS[skillId];
    if (!sk || state.paused || state.gift || state.over || state.awaitingRevive || state.saveBlocked || state.skillCooldowns[skillId] > 0 || isSkillLocked()) return false;
    const impactX = Number.isFinite(x) ? x : W / 2;
    const impactY = Number.isFinite(y) ? y : H / 2;
    const targets = state.enemies.filter((e) => !e._dead && !e._leaked && Math.hypot(e.x - impactX, e.y - impactY) <= sk.radius);
    if (!targets.length) {
      log(`${sk.name}沒打到東西，沒有進冷卻，可以再放。`, "bad");
      notifyUI();
      return false;
    }
    const appliedHits=[];
    let chain=null;
    for (const e of targets) {
      const mult = elementMultiplier(sk.element, e.element);
      const arc=skillId==="thunder" && (e.frozenUntil>state.clock || e.slowUntil>state.clock);
      const dealt = applyDamage(e, sk.damage * mult * (arc?1.35:1), { source: "skill", element: sk.element });
      if(arc && dealt>0 && !chain)chain=e;
      if (!dealt) continue;
      if (sk.freezeDur || sk.rootDur) {
        const duration = sk.rootDur || skillStat(skillId, "freezeDur");
        e.frozenUntil = Math.max(e.frozenUntil || 0, state.clock + duration);
      }
      if (sk.vuln) markVulnerable(e, sk.vuln.mult, sk.vuln.duration);
      appliedHits.push(e);
      if (e.hp <= 0) killEnemy(e);
    }
    if(!appliedHits.length){
      window.TDHud?.tip("這招被擋下了，不扣冷卻");
      return false;
    }
    state.skillCooldowns[skillId] = skillStat(skillId, "cooldown");
    state.skillCasts++;
    if(chain) {
      const n=chainLightning(chain,sk.damage*.55,new Set([chain]));
      window.TDHud?.tip("冰雷連鎖 · "+(n+1)+" 隻");
    }
    stageEvent("skill", { id: skillId, x: impactX, y: impactY, targets:appliedHits });
    log(`${sk.name}放出去了，打到 ${appliedHits.length} 隻！`);
    notifyUI();
    return true;
  }

  // ===== 建塔 / 升級 =====
  function buildPreviewFor(type, px, py) {
    const cx = Math.floor(px / CELL), cy = Math.floor(py / CELL);
    const def = TOWERS[type];
    const center = cellCenter(cx, cy);
    const buildRange = def ? def.range * affixMul("towerRangeMul") : 0;
    const reach = def ? cellReachInfo(cx, cy, buildRange) : { distance: Infinity, reachable: false };
    const pathDistance = reach.distance;
    const terrain = TDRules.mapBuildRestriction ? TDRules.mapBuildRestriction(state.mapDef, px, py, CELL) : null;
    let reason = "";
    if (!def) reason = "還沒選塔";
    else if (px < 0 || py < 0 || px >= W || py >= H) reason = "超出戰場";
    else if (terrain && terrain.blocked) reason = terrain.kind === "path" ? "路上不能蓋，換個位置" : terrain.reason;
    else if (blocked.has(cellKey(cx, cy))) reason = "路上不能蓋，換個位置";
    else if (state.towers.some((t) => t.cx === cx && t.cy === cy)) reason = "已有塔";
    else if (!reach.reachable) reason = "太遠打不到路徑";
    // Keep a valid but unaffordable site selectable. Never quote a price gap for blocked terrain.
    const shortfall = !reason && def ? Math.max(0, Math.ceil(def.cost - state.gold)) : 0;
    if (shortfall > 0) reason = "金幣不夠";
    return {
      ok: reason === "",
      reason,
      shortfall,
      cx,
      cy,
      x: center.x,
      y: center.y,
      range: buildRange,
      type: def ? def.id : null,
      typeId: def ? def.id : null,
      cost: def ? def.cost : 0,
      pathDistance: Number.isFinite(pathDistance) ? Math.round(pathDistance) : null,
      terrainKind: terrain && terrain.kind || null,
      regionId: terrain && terrain.regionId || null,
    };
  }

  function buildPreviewAt(px, py) {
    return buildPreviewFor(state.selectedTowerType, px, py);
  }

  function buildOptionsAt(px, py) {
    return Object.values(TOWERS)
      .filter((def) => state.gold >= def.cost && buildPreviewFor(def.id, px, py).ok)
      .map((def) => def.id);
  }

  function tryBuildTower(px, py) {
    if (!state.selectedTowerType) return;
    const cx = Math.floor(px / CELL), cy = Math.floor(py / CELL);
    const preview = buildPreviewAt(px, py);
    if (!preview.ok) {
      log(preview.reason + "！", "bad");
      return false;
    }
    const def = TOWERS[state.selectedTowerType];
    state.gold -= def.cost;
    state.towers.push({
      type: state.selectedTowerType, cx, cy,
      x: cx * CELL + CELL / 2, y: cy * CELL + CELL / 2,
      level: 1, cd: 0, order: state.towerSeq++, targetMode: "auto",
    });
    state.towersBuilt = (state.towersBuilt || 0) + 1;
    // A guest demonstrates commands in the opening fight only. Never writes
    // to the roster, draws, or permanent bond XP.
    if(state.waitFirstTower && state.stageId===1 && !state.heroes.length && window.TDTactics && deployHero("wukong")){
      state.heroes[0].guest=true;
    }
    state.waitFirstTower = false;
    stageEvent("build", { tw: state.towers[state.towers.length - 1] });
    log(`建造 ${def.name}！`);
    notifyUI();
    return true;
  }
  function upgradeTower(tw, route) {
    const tactics=window.TDTactics;
    if (!state.towers.includes(tw) || state.over || state.gift || state.saveBlocked || state.awaitingRevive) return false;
    if (route && (!tactics?.routes.includes(route) || (tw.route && route!==tw.route))) return false;
    if (tw.level >= UPGRADE.maxLevel) { log("這座已經滿級了。", "bad"); return; }
    const cost = upgradeCost(tw);
    if (state.gold < cost) { log("金幣不夠升級，再等一下。", "bad"); return; }
    state.gold -= cost;
    if(tactics && !tw.route) tw.route=route || tactics.defaultRoute(tw.type);
    tw.level++;
    state.towerUpgrades = (state.towerUpgrades || 0) + 1;
    stageEvent("upgrade", { tw });
    log(`${TOWERS[tw.type].name} 升到 ${tw.level} 級！`);
    notifyUI();
  }
  function upgradeCost(tw) { return Math.round(TOWERS[tw.type].cost * Math.pow(UPGRADE.costMul, tw.level) * expeditionModifier("upgradeCostMul")); }
  function sellTower(tw) {
    const refund = Math.round(TOWERS[tw.type].cost * 0.6 * tw.level);
    state.gold += refund;
    state.towers = state.towers.filter((t) => t !== tw);
    playSfx("sell");
    state.selectedTower = null;
    log(`賣出 ${TOWERS[tw.type].name}，回收 ${refund} 金。`);
    notifyUI();
  }

  function buildTowerAt(type, px, py) {
    if (!TOWERS[type] || !Number.isFinite(px) || !Number.isFinite(py)) return false;
    state.selectedTowerType = type;
    state.selectedTower = null;
    state.selectedGoddess = false;
    const built = !!tryBuildTower(px, py);
    state.selectedTowerType = null;
    notifyUI(true);
    return built;
  }


  // ===== 守護女神升級 =====
  function goddessUpgradeCost() {
    return Math.round(GODDESS.upgradeCostBase * Math.pow(GODDESS.upgradeCostMul, state.goddess.level - 1));
  }
  function upgradeGoddess() {
    const gd = state.goddess;
    if (gd.level >= GODDESS.maxLevel) { log("女神已經滿級，升不上去了。", "bad"); return; }
    const cost = goddessUpgradeCost();
    if (state.gold < cost) { log("金幣不夠升級女神，再等一下。", "bad"); return; }
    state.gold -= cost;
    gd.level++;
    playSfx(gd.level === GODDESS.maxLevel ? "upgrade_max" : "upgrade");
    gd.maxHp += GODDESS.hpPerLevel;
    gd.hp = gd.maxHp; // 升級回滿
    const unlocked = gd.level === GODDESS.smiteUnlockLevel ? "（聖光反擊解鎖，她會還手了！）" : "";
    log(`${GODDESS.name} 升到 ${gd.level} 級！生命上限 +${GODDESS.hpPerLevel} ${unlocked}`);
    notifyUI();
  }

  // ===== 粒子 =====
  function gameOver() {
    if (state.over) return; // 重入保護：同一幀多隻敵人 leak 會觸發多次，魂晶/場次會被重複結算
    state.over = true; state.running = false;
    playSfx(state.victory ? "win" : "lose");
    log(state.victory ? `守住了！${state.wave} 波都撐過去了，得分 ${state.score}` : `火還是熄了。撐到第 ${state.wave} 波，得分 ${state.score}`, state.victory ? undefined : "bad");
    if (typeof window.__tdGameOver === "function") {
      window.__tdGameOver(state.wave, state.score, {
        runId: state.runId, stageId: state.stageId, finalWave: state.expedition?.finalWave,
        ...(isExpedition() ? { victory: !!state.victory, mode: state.mode, missionId: state.expedition.missionId } : {}),
        kills: state.kills,
        bossKills: state.bossKills || 0,
        difficulty: getDifficulty(),
        soulEarned: state.runSoulEarned || 0,
        leaks: state.runLeaks,
        towers: state.towers.map((tw) => ({ type: tw.type, level: tw.level, cx: tw.cx, cy: tw.cy, x: tw.x, y: tw.y })),
        heroGrowth: state.heroes.filter(h=>!h.guest).map((h) => ({
          id: h.id,
          level: h.level,
          startLevel: h.startLevel || 1,
          xp: h.runXp || 0,
          levelsGained: h.levelsGained || Math.max(0, (h.level || 1) - (h.startLevel || 1)),
        })),
      });
    }
  }

  function render(interpolation) {
    const alpha = Number.isFinite(interpolation) ? Math.max(0, Math.min(1, interpolation)) : 1;
    if (window.TDStage) window.TDStage.render(state, alpha);
  }

  // ===== 選取 =====
  // 同一時間只會選著一樣東西：要蓋的塔、蓋好的塔、女神、或要換位置的英雄。
  function select(what) {
    state.selectedTowerType = state.selectedTower = state.pendingHero = null;
    state.selectedGoddess = false;
    Object.assign(state, what);
    notifyUI();
    return true;
  }
  function inspectTower(order) {
    if (!state || !["number", "string"].includes(typeof order) || typeof order === "string" && !order.trim()) return false;
    const id = Number(order), tower = Number.isInteger(id) ? state.towers.find(t => t.order === id) : null;
    return tower ? select({ selectedTower: tower }) : false;
  }
  function selectGoddess() { return state ? select({ selectedGoddess: true }) : false; }
  // 戰況頁的建議：帶玩家到那座塔，或把建議的位置先亮起來，蓋不蓋由玩家決定。
  function previewAdvisorAction(action) {
    if (!action || state.over) return false;
    if (action.kind === "upgrade") return inspectTower(state.towers[Math.max(0, Math.floor(Number(action.towerIndex)))]?.order);
    if (action.kind !== "build" || !TOWERS[action.towerId]) return false;
    select({ selectedTowerType: action.towerId });
    const spot = Number.isFinite(action.x) ? { x: action.x, y: action.y } : cellCenter(action.cx || 0, action.cy || 0);
    let best = null;
    for (const cell of [spot, ...state.map.buildCells]) {
      const at = buildPreviewAt(cell.x, cell.y), score = Math.hypot(at.x - spot.x, at.y - spot.y);
      if (at.ok && (!best || score < best.score)) best = { score, x: at.x, y: at.y, cx: at.cx, cy: at.cy };
    }
    if (!best) { select({}); log("現在找不到能蓋的地方。", "bad"); return false; }
    if (window.TDStage) window.TDStage.st.ghost = best;
    return true;
  }

  function log(msg, kind) { if (typeof window.__tdLog === "function") window.__tdLog(msg, kind); }

  // 初始化 clock
  function bootstrap() {
    newGame();
    state.clock = 0;
    document.documentElement.classList.toggle("reduced-effects", reducedEffectsEnabled());
    render();
  }
  bootstrap();

  // One RAF drives both the preparation view and the live battle. Starting or
  // restarting a run changes state only and cannot add another RAF chain.
  (function frameLoop(t) {
    advanceFrame(t);
    requestAnimationFrame(frameLoop);
  })();

  // ===== 對外接口（給 UI 與測試）=====
  window.TD = {
    state: () => state,
    newGame: (options) => { newGame(options); state.clock = 0; render(); },
    startWave, beginFirstWave, bossLook,
    castSkill, castHero, finishRevive,
    resumeSavedWave() {
      if (!state.saveBlocked) return;
      state.saveBlocked = false;
      if (state.victory && !state.over) gameOver();
      else notifyUI(true);
    },
    upgradeTowerByOrder(order) {
      const tower = state.towers.find(t=>t.order === order);
      if (!tower || state.over || state.paused || tower.level >= UPGRADE.maxLevel || state.gold < upgradeCost(tower)) return false;
      const level = tower.level;
      upgradeTower(tower);
      return tower.level !== level;
    },
    canStartFirstWave,
    chooseContract, chooseRelic, skipRelic, skipDraft: skipRelic,
    isSkillLocked, skillStat, heroBattleStat,
    heroMotion: Object.freeze({ duration: heroAttackPhaseDuration }),
    getExpeditionModifiers: () => Object.assign({}, state.expeditionModifiers),
    TOWER_PRIORITIES, getTowerPriority, setTowerPriority,
    inspectTower, selectGoddess,
    selectTower: (type) => select({ selectedTowerType: TOWERS[type] ? type : null }),
    upgradeSelected(route) {
      const t=state.selectedTower, level=t?.level;
      if(!t)return false;
      upgradeTower(t,route);
      return t.level!==level;
    },
    chooseGift(key,wave) {
      if(!window.TDTactics?.take(state,key,wave))return false;
      playSfx("holy"); notifyUI(true); return true;
    },
    sellSelected: () => { if (state.selectedTower) sellTower(state.selectedTower); },
    upgradeGoddess, goddessUpgradeCost,
    upgradeCost, towerStat, getTowerBuff: supportBuffFor, effectiveTowerDamage, supportDpsGain,
    buildOptionsAt, buildTowerAt,
    deployHero, selectHeroGuard, setHeroGuard, rollHero,  // 英雄上場、駐守與抽卡
    rollHeroWithPity,      // 含保底的抽卡（Stage 1：pity 由 ui.js 的 meta 持久化）
    rollHeroWithPityPreferNew, // 新手第二隻英雄避開重複
    previewNextWave,       // 下一波預告（D4）
    previewAdvisorAction,
    setDifficulty, getDifficulty,  // 難度模式（鉤子）
    setMap, getMap,
    setAdvisorMode: (mode) => { state.advisorMode = (TDRules.ADVISOR_MODES && TDRules.ADVISOR_MODES[mode]) ? mode : "control"; },
    setPerformanceMode,
    getPerformanceStatus,
    setReducedEffects,
    setAudioMuted,
    setAudioVolume, setMusicVolume,
    getJuiceSettings,
    playSfx,
    togglePause,                   // 暫停（D10）
    setPaused, // 強制暫停/恢復（抽卡動畫用，不能用 toggle）
    cancelSelect: () => { if (window.TDStage) window.TDStage.st.ghost = null; return select({}); },
    setSpeed: (s) => { state.speed = Math.max(1, Math.min(3, Number(s) || 1)); },
    buildPreviewAt: (x, y) => buildPreviewAt(x, y),
    drainIntroLogs: () => {
      const items = state && Array.isArray(state.introLogs) ? state.introLogs.splice(0) : [];
      return items;
    },
    debug: {
      advanceFrame: (timestamp, shouldRender) => advanceFrame(timestamp, shouldRender === true),
      engineStats: () => ({ ...engineMetrics, fixedStepSeconds: FIXED_STEP, maxFrameSteps: MAX_FRAME_STEPS,
        accumulatorSeconds: frameAccumulator, backgroundFrozen: !!document.hidden, liveLoopActive,
        terrainNavigationEnabled: !state.debugIgnoreTerrain }),
      spawnEnemy: (type, overrides) => {
        const e = createEnemy({ type, hpScale: 1 }, overrides);
        if (bossMoves && e.boss) bossMoves.dress(e, state.mapId, state.stageId, bossLook());
        state.enemies.push(e);
        return e;
      },
      step: (dt) => { update(dt || 0.016); render(); },
      stepSimulation: (dt) => update(dt || 0.016),
      fireTower: (tw, target) => fire(tw, target),
      acquireTarget: (tw) => acquireTarget(tw),
      applyDamage: (enemy, amount, opts) => applyDamage(enemy, amount, opts),
      killEnemy: (enemy) => killEnemy(enemy),
      beginHeroAttack: (hero, target) => heroAttack(hero, target),
      heroAttackPhaseDuration: (hero, phase) => heroAttackPhaseDuration(HEROES[hero.id], phase),
      castSkill: (id, x, y) => castSkill(id, x, y),
      playSfx,
      celebrateWaveClear: (wave, bonus, clean) => celebrateWaveClear(wave || state.wave || 1, bonus || 0, !!clean),
      forcePerformanceSample: (fps) => { handlePerformanceSample(fps); return getPerformanceStatus(); },
    },
    config: { TOWERS, ENEMIES, SKILLS, UPGRADE, GAME, GODDESS, HEROES, HERO_RARITY, GACHA, DIFFICULTIES, MAPS, MAP_AFFIXES, EVENT_WAVES, ACHIEVEMENTS, BEGINNER_MISSIONS },
  };
})();
