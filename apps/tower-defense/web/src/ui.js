/* =========================================================================
 * ui.js — 塔防 UI/HUD（建塔選單、技能列、升級面板、遊戲結束）
 * 透過 window.TD 接口與 game.js 溝通；game.js 透過 window.__tdUI 等回呼通知 UI 更新。
 * ========================================================================= */

(() => {
  "use strict";
  const { TOWERS, SKILLS, ENEMIES, BEGINNER_MISSIONS, MAP_AFFIXES } = TD.config;
  const LORE = window.TD_LORE || {};
  const $ = (id) => document.getElementById(id);
  const hasOwn = (obj, key) => !!obj && Object.prototype.hasOwnProperty.call(obj, key);
  const RULES = window.TDRules;
  const EXP = window.TDExpedition;
  const progress = window.TDProgression;
  const journey = window.TDJourney;
  window.TDCampaign?.registerMaps();
  // 舊版的試玩統計已經拿掉，順手清掉手機裡留下的紀錄。
  try { for (const key of ["td_play_stats_v1", "td_play_stats_opt_in"]) localStorage.removeItem(key); } catch {}
  let selectedRunMode = "expedition";
  try { selectedRunMode = localStorage.getItem("td_run_mode") === "classic" ? "classic" : "expedition"; } catch {}
  let draftPauseState = null;
  const EXPEDITION_RECORD_KEY = "td_expedition_records_v1";
  const icon = (name, klass = "") => `<img class="ico${klass ? " " + klass : ""}" src="assets/items/r93/${name}.png" alt="" draggable="false">`;
  function enemyLook(id) {
    if (!ENEMIES[id]?.boss) return id;
    const s=TD.state();
    return TD.bossLook(s.wave+1);
  }
  const enemyName = id => window.TDBossMoves.BOSSES[enemyLook(id)]?.name || ENEMIES[id].name;
  const enemyIcon = id => `<img class="ico ico-beast" src="${window.TDStageShow.portrait(enemyLook(id))}" alt="" draggable="false">`;
  // 裂界波和魔潮都是裂縫打開，共用同一張漩渦門。
  const eventIcon = id => icon(id === "rift" ? "demontide" : id);
  const DIFF_ICON = { normal: "leakWard", brutal: "heroDamage", endless: "boss" };
  const relicIcon = id => hasOwn(EXP.RELICS,id) ? '<img src="assets/items/r93/'+id+'.png" alt="" width="44" height="44">' : "";

  function cleanExpeditionRecords(raw) {
    const clean = { version: 1, records: {}, claims: [] };
    if (!raw || raw.version !== 1 || !EXP) return clean;
    for (const mapId of Object.keys(EXP.MISSIONS)) for (const diff of Object.keys(TD.config.DIFFICULTIES)) {
      const key = `${mapId}:${diff}`, row = raw.records && raw.records[key];
      if (!row || typeof row !== "object") continue;
      const value = (field,max) => typeof row[field] === "number" && Number.isFinite(row[field]) ? Math.max(0,Math.min(max,Math.floor(row[field]))) : 0;
      clean.records[key] = { completions:value("completions",100000), bestScore:value("bestScore",1e9), lastAt:value("lastAt",1e14) };
    }
    clean.claims = Array.isArray(raw.claims) ? raw.claims.filter(id => typeof id === "string" && /^xp-[0-9]+-(plains|canyon|lava)-[a-z]+$/.test(id)).slice(-64) : [];
    return clean;
  }
  function loadExpeditionRecords() { try { return cleanExpeditionRecords(JSON.parse(localStorage.getItem(EXPEDITION_RECORD_KEY))); } catch { return cleanExpeditionRecords(null); } }
  function validExpeditionRecords(raw) {
    if (!raw || raw.version !== 1 || !raw.records || typeof raw.records !== "object" || Array.isArray(raw.records) || !Array.isArray(raw.claims)) return false;
    const known = cleanExpeditionRecords(raw);
    if (Object.keys(raw.records).some(key => !hasOwn(known.records,key))) return false;
    for (const row of Object.values(raw.records)) for (const [field,max] of [["completions",100000],["bestScore",1e9],["lastAt",1e14]]) {
      if (!row || !Number.isInteger(row[field]) || row[field] < 0 || row[field] > max) return false;
    }
    return raw.claims.length <= 64 && raw.claims.every(id => typeof id === "string" && /^xp-[0-9]+-(plains|canyon|lava)-[a-z]+$/.test(id));
  }
  function saveExpeditionVictory(run,score,diff) {
    const records = loadExpeditionRecords(), missionId = run.missionId || TD.state().expedition && TD.state().expedition.missionId;
    if (!EXP || !hasOwn(EXP.MISSIONS,missionId) || !run.victory) return null;
    const key = `${missionId}:${diff.id}`, claim = `xp-${TD.state().runSeed}-${missionId}-${diff.id}`;
    const old = records.records[key] || { completions:0,bestScore:0,lastAt:0 };
    if (!records.claims.includes(claim)) {
      records.records[key] = { completions:old.completions+1, bestScore:Math.max(old.bestScore,Math.max(0,Math.floor(score))), lastAt:Date.now() };
      records.claims.push(claim); records.claims = records.claims.slice(-64);
    }
    try { localStorage.setItem(EXPEDITION_RECORD_KEY,JSON.stringify(records));return records.records[key]; }
    catch { pushLog("遠征打完了，但紀錄還沒存到。", "bad");return null; }
  }
  function setRunMode(mode) {
    selectedRunMode = mode === "classic" ? "classic" : "expedition";
    try { localStorage.setItem("td_run_mode",selectedRunMode); } catch {}
  }
  function renderExpedition(st) {
    const panel = $("expeditionPanel"), run = st.expedition;
    if (!panel) return;
    if (!EXP || !run || run.mode !== "expedition") { panel.hidden = true;presentationKeys.delete("expedition-panel");return; }
    panel.hidden = false;
    const active = st.running && !st.betweenWaves, contractId = active ? run.activeContract : run.selectedContract;
    const mission = EXP.getMission(run.missionId,run.stageId), next = Math.min(run.finalWave,active?st.wave:st.wave+1), phase = mission.phases.find(p => next>=p.from&&next<=p.to);
    const cycle = EXP.contractCycle(run);
    const wardUsed = !!st.expeditionLeakWardUsed && active;
    let cycleText = "";
    if (cycle && !st.over) {
      const progress = cycle.slots.length;
      if (!cycle.possible) cycleText = cycle.first + 3 > run.finalWave ? "這三波沒湊齊三種契約，契約金照樣領。" : "這組沒湊齊，第 " + (cycle.first + 3) + " 波再重新湊三種。";
      else if (cycle.armed) {
        const reduction = run.relics.includes("leakWard") ? "減傷 75%" : "傷害減半";
        cycleText = wardUsed ? "三種契約湊齊了，護盾也用掉了。" : (active ? "這一波" : "開波後") + "第一次漏怪，女神" + reduction + "。";
      } else if (active && (!cycle.chosen || cycle.slots.includes(cycle.chosen))) {
        cycleText = "這組湊不成護盾，其他照常算。";
      } else if (cycle.needed) cycleText = "選「" + EXP.CONTRACTS[cycle.needed].label + "」，這一波第一次漏怪就會減傷。";
      else cycleText = (progress ? "已完成「" + EXP.CONTRACTS[cycle.slots[0]].label + "」。" : "") + "三波各接一種不同的契約，第三波第一次漏怪會減傷。";
    }
    const signature = JSON.stringify([run.missionId,run.stageId,run.clearedWave,run.relics,run.draft,contractId,active,st.over,cycleText]);
    if (!presentationChanged("expedition-panel",signature)) return;
    const records = run.stageId ? null : loadExpeditionRecords().records[`${run.missionId}:${TD.getDifficulty().id}`];
    panel.innerHTML = `<h3>${htmlText(mission.title)} · ${run.clearedWave}/${run.finalWave} 波</h3>
      <progress class="expedition-progress" max="${run.finalWave}" value="${run.clearedWave}" aria-label="遠征進度"></progress>
      <p>${phase ? htmlText(phase.title)+"："+htmlText(phase.tip) : htmlText(mission.brief)}</p>
      <div class="owned-relics">${run.relics.map(id=>`<details class="owned-relic"><summary>${relicIcon(id)} ${htmlText(EXP.RELICS[id].label)}</summary><p>${htmlText(EXP.RELICS[id].desc)}</p></details>`).join("")||"<span>第 " + (mission.draftWaves || [3,6,9]).join("、") + " 波守完可以挑祝福</span>"}</div>
      ${run.draft ? '<button type="button" class="contract-option" data-open-draft>挑一個祝福</button>' : ""}
      <p>${active ? "這一波的契約" : "下一波要接契約嗎？（不接也行）"} · ${contractId ? htmlText(EXP.CONTRACTS[contractId].label) : "沒有接"}</p>
      ${cycleText ? `<p class="cycle-status" role="status" data-armed="${cycle.armed && !wardUsed}"><b>守壇護盾 · 第 ${cycle.first}～${cycle.first+2} 波</b> ${htmlText(cycleText)}</p>` : ""}
      <div class="contract-options"><button type="button" class="contract-option" data-contract="none" aria-pressed="${!contractId}" ${active||st.over||run.draft?"disabled":""}><b>穩定守波</b><small>敵人和技能都照平常來。</small></button>
      ${Object.values(EXP.CONTRACTS).map(c=>`<button type="button" class="contract-option" data-contract="${c.id}" aria-pressed="${contractId===c.id}" ${active||st.over||run.draft?"disabled":""}><b>${htmlText(c.label)} · +${c.gold} 金</b><small>${htmlText(c.desc)}</small></button>`).join("")}</div>
      <p>${run.stageId ? "遠征第 " + run.stageId + " 關" : "這張地圖打完 " + (records?.completions||0) + " 次"} · 祝福和契約只管這一局。</p>`;
    panel.querySelectorAll("[data-contract]").forEach(button=>button.onclick=()=>{ if(TD.chooseContract)TD.chooseContract(button.dataset.contract==="none"?null:button.dataset.contract);refreshUI(); });
    const open = panel.querySelector("[data-open-draft]");if(open)open.onclick=openRelicDraft;
  }
  function openRelicDraft() {
    const st=TD.state(),draft=st.expedition&&st.expedition.draft;
    if (!EXP||!draft||st.over||isShown("relicOverlay"))return;
    if (isBlockingOverlayOpen()) return;
    document.querySelectorAll(".panel-drawer").forEach(drawer=>drawer.open=false);syncMobileDrawerPause();
    draftPauseState={state:st,wasPaused:!!st.paused};TD.setPaused(true);syncPauseButton(true);
    $("relicTitle").textContent=`第 ${draft.wave} 波守住了，挑一個祝福`;
    const phase=EXP.getMission(st.expedition.missionId,st.stageId).phases.find(p=>draft.wave+1>=p.from&&draft.wave+1<=p.to);
    const towerNames=[...new Set(st.towers.map(t=>TOWERS[t.type].name))];
    $("relicHint").textContent=`${phase ? `下一段：${phase.tip} ` : ""}目前${towerNames.length?`有${towerNames.join("、")}`:"還沒有塔"}，${st.heroes.length?`${st.heroes.length} 位英雄在場上`:"英雄還沒上場"}。跳過的話，這一段就不能再選了。`;
    $("relicOffers").innerHTML=draft.ids.map(id=>{const card=EXP.RELICS[id];return `<button type="button" class="relic-choice" data-relic="${id}"><span class="relic-symbol">${relicIcon(id)}</span><b>${htmlText(card.label)}</b><p>${htmlText(card.role)}<br>${htmlText(card.desc)}</p></button>`;}).join("");
    $("relicOffers").querySelectorAll("[data-relic]").forEach(button=>button.onclick=()=>finishRelicChoice(button.dataset.relic));
    showExclusiveR71Modal("relicOverlay");focusSoon($("relicOffers").querySelector("button"));
  }
  function finishRelicChoice(id) {
    const ok=id==null?TD.skipRelic&&TD.skipRelic():TD.chooseRelic&&TD.chooseRelic(id);
    if (!ok) return false;
    hideR71Modal("relicOverlay");
    const pause=draftPauseState;draftPauseState=null;
    if (pause&&pause.state===TD.state()&&!pause.wasPaused&&!TD.state().over){TD.setPaused(false);syncPauseButton(false);}
    refreshUI();focusSoon($("startBtn"));return true;
  }
  const painted = (id, file) => `assets/stage/m/${id}/${file}.webp`;
  const vista = id => painted(id, window.innerWidth > window.innerHeight ? "L_base_m" : "P_base_m");
  let selectedBoardDiff = TD.getDifficulty().id;
  let selectedBoardMap = (TD.getMap && TD.getMap().id) || "plains";
  let progressWasPaused = false;
  let heroDetailWasPaused = false;
  let codexWasPaused = false;
  let codexTab = "world";
  let settingsWasPaused = false;
  let tutorialWasPaused = false;
  let tutorialFirstRun = false;
  let tutorialStepIndex = 0;
  let advisorCollapsed = false;
  let advisorHidden = false;
  let advisorMode = "control";
  let warningSerial = 0;
  let r72SelectorSerial = 0;
  let r72LoadingSerial = 0;
  let recoveryNoticeShown = false;
  const TOWER_HOTKEYS = { arrow: "1", cannon: "2", frost: "3", tesla: "4", poison: "5", support: "6", sniper: "7", arcane: "8", beacon: "9", mortar: "0" };
  const TOWER_SHORT_NAMES = { arrow: "弓箭", cannon: "加農", frost: "寒冰", tesla: "電磁", poison: "毒霧", support: "聖光", sniper: "狙擊", arcane: "奧術", beacon: "引魂", mortar: "臼砲" };
  const SKILL_SHORT_NAMES = { meteor: "隕石", freeze: "冰封", thunder: "雷暴", judgment: "裁決", sealarray: "封魔" };
  const presentationKeys = new Map();
  // Keep stable controls under a player's finger/focus while combat refreshes the HUD.
  function presentationChanged(key, signature) {
    if (presentationKeys.get(key) === signature) return false;
    presentationKeys.set(key, signature);
    return true;
  }
  const gameplayToastQueue = [];
  let activeGameplayToast = null;
  function showGameplayToast(toast, duration) {
    toast.hidden = true;
    toast.style.setProperty("--toast-lifetime", `${duration}ms`);
    document.body.appendChild(toast);
    gameplayToastQueue.push({ toast, duration });
    // The log and task panels keep the full history. A burst must not create a
    // long stream of stale notifications during the next wave.
    while (gameplayToastQueue.length > 4) gameplayToastQueue.shift().toast.remove();
    function next() {
      if (activeGameplayToast || !gameplayToastQueue.length) return;
      const item = gameplayToastQueue.shift();
      activeGameplayToast = item.toast;
      item.toast.hidden = false;
      setTimeout(() => { item.toast.remove(); activeGameplayToast = null; next(); }, item.duration);
    }
    next();
  }
  const SKILL_HOTKEYS = { meteor: "Q", freeze: "W", thunder: "E", judgment: "R", sealarray: "A" };
  const TOWER_BY_KEY = Object.fromEntries(Object.entries(TOWER_HOTKEYS).map(([id, key]) => [key, id]));
  const SKILL_BY_KEY = Object.fromEntries(Object.entries(SKILL_HOTKEYS).map(([id, key]) => [key.toLowerCase(), id]));
  const TEXT_SIZE_KEY = "td_text_size";
  const CODEX_SEEN_KEY = "td_codex_seen_v1";
  const TEXT_SIZE_LABELS = { small: "小", medium: "中", large: "大" };
  const notifiedCodexKeys = new Set();
  let textSize = loadTextSize();
  let drainedIntroCount = 0;
  let mobileDrawerPause = null;
  let lastOpenedDrawer = null;
  const hudLast = { gold: null, goddessHp: null };
  const TUTORIAL_STEPS = [
    {
      title: "蓋塔、開戰",
      body: "點下面一張塔，再點發亮的地，按「蓋這裡」。也可以直接把塔拖過去放。蓋好按「開戰」，怪就來了。",
      tip: "開戰前至少要有一座塔。路的轉彎處最好用，怪要繞一圈，塔就能多打幾下。",
    },
    {
      title: "誰怕誰",
      body: "火克冰、冰克雷、雷克火，記這三個就好。點最上面的波數，會看到下一波來什麼怪、最怕哪種塔。",
      tip: "冰系怪用火塔，雷系和跑很快的用寒冰塔，火系怪交給電磁塔。",
    },
    {
      title: "升級和拆掉",
      body: "點塔看射程，路上亮起來的地方都打得到。升到 2 級選一條改建路線，6 級再換新造型。聖光塔和引魂燈塔只負責支援。",
      tip: "來不及排塔？按右上角的暫停，選「暫停佈陣」。",
    },
    {
      title: "放技能",
      body: "怪來了，下面會換成五個技能。點一下，會自動丟到怪最擠的地方；想自己挑位置，就按住拖到戰場上再放開。",
      tip: "拖到一半不想放，拖回下面放開就好，不算用掉。",
    },
    {
      title: "英雄",
      body: "兩波之間點左邊的「＋」派英雄上場。點頭像選「駐守」或「放絕招」，想挑位置就選「瞄準」。",
      tip: "先用冰封定住怪群，再讓悟空揮棒，雷光就會跳到附近的敵人身上。",
    },
    {
      title: "每一局都不太一樣",
      body: "每張地圖都有機關。港口漲潮會把怪推回去，峽谷的石橋可以打斷。暫停就能看這張圖的守法。",
      tip: "首領蓄力時，可以用冰封或封魔陣打斷。錯過了，就照戰場上的提示驅散妖氣。",
    },
  ];

  // 戰鬥中每次刷新都會走到這裡：內容沒變就不動，手指按著的按鈕才不會被換掉。
  function setLabel(el, html) {
    if (el.tdLabel === html && el.firstChild) return;
    el.innerHTML = html;
    el.tdLabel = html;
  }


  function normalizeTextSize(value) {
    return hasOwn(TEXT_SIZE_LABELS, value) ? value : "medium";
  }

  function loadTextSize() {
    try { return normalizeTextSize(localStorage.getItem(TEXT_SIZE_KEY)); }
    catch { return "medium"; }
  }

  function applyTextSize(size) {
    const next = normalizeTextSize(size);
    document.body.classList.remove("text-size-small", "text-size-medium", "text-size-large");
    document.body.classList.add(`text-size-${next}`);
  }

  function setTextSize(size) {
    textSize = normalizeTextSize(size);
    try { localStorage.setItem(TEXT_SIZE_KEY, textSize); } catch {}
    applyTextSize(textSize);
    renderTextSizeSettings();
  }

  function focusSoon(el) {
    if (!el || typeof el.focus !== "function") return;
    setTimeout(() => {
      try { el.focus({ preventScroll: true }); }
      catch { el.focus(); }
    }, 0);
  }

  applyTextSize(textSize);

  // 元素圖示與克制提示（D3 元素克制可見化）
  const ELEM_ICON = Object.fromEntries(["physical","fire","ice","thunder"].map((id) => [id, icon(id)]));
  const ELEM_LABEL = { physical: "物理", fire: "火", ice: "冰", thunder: "雷" };
  const COUNTER_HINT = { fire: "克冰", ice: "克雷", thunder: "克火" };
  function elemChip(el) {
    const hint = COUNTER_HINT[el] ? `·${COUNTER_HINT[el]}` : "";
    return `<span class="elem-chip elem-${el}">${ELEM_ICON[el]}${ELEM_LABEL[el]}${hint}</span>`;
  }
  function enemyTrait(e) {
    if (!e) return "一般敵人";
    const parts = [];
    if (e.boss) parts.push("血很厚的首領，漏過去女神會很慘");
    if (e.ability) parts.push(`${e.ability.label || "特殊能力"}：${e.ability.desc || ""}`);
    if (e.shield) parts.push(`護盾 ${e.shield}，要先打破`);
    if (e.healRadius) parts.push(`每 ${e.healInterval} 秒幫旁邊的補血`);
    if (e.speed >= 85) parts.push("跑很快");
    if (e.hp >= 100 && !e.boss) parts.push("血厚，走得慢");
    if (!parts.length) parts.push("照著路走的普通怪");
    return parts.join("；");
  }
  function enemySummary(id) {
    const e = ENEMIES[id];
    if (!e) return "";
    return `${enemyName(id)}：${ELEM_LABEL[e.element]}系，${enemyTrait(e)}`;
  }

  // ===== R64 畫面下緣建塔 dock =====
  function towerMetaText(t) {
    if (t.slowAura) return `範圍 ${t.range} · 敵人慢 ${Math.round(t.slowAura * 100)}% · 自己不打人`;
    if (t.support) return `範圍 ${t.range} · 旁邊的塔傷害 +${Math.round(t.buff * 100)}%`;
    const extra = t.poisonDps ? ` · 毒 ${t.poisonDps}/秒` : "";
    const control = t.id === "frost" ? " · 會拖慢" : "";
    const minRange = t.minRange ? ` · 腳邊 ${t.minRange} 打不到` : "";
    return `傷害 ${t.damage} · 射程 ${t.range}${minRange} · 每秒 ${t.fireRate} 發${extra}${control}`;
  }
  function assetIcon(group, id, klass, source) {
    return `<span class="${klass} asset-ico" aria-hidden="true"><img src="${source || `assets/${group}/${id}.png`}" alt="" loading="lazy" draggable="false"></span>`;
  }
  function towerTierIndex(level) {
    const value = Math.max(1, Math.floor(Number(level) || 1));
    return value >= 7 ? 2 : value >= 4 ? 1 : 0;
  }
  function towerArt(tower, level, klass) {
    const sprites = tower && tower.sprites;
    const source = sprites && sprites[towerTierIndex(level)];
    return assetIcon("towers", tower.id, klass, source);
  }
  // R85：原生 App 殼內不顯示跨作品導流連結，避免把其他作品帶進本作的 App 體驗。
  if (window.MarsGameNative && window.MarsGameNative.native) document.body.classList.add("native-app");
  // ===== 英雄抽卡與名冊 =====
  const HERO_SAVE = "td_heroes_owned_v1";
  let ownedHeroes = loadOwned();            // 擁有的英雄 id 集合
  let deployedThisGame = new Set();          // 本局已上場的英雄

  function commonHeroes() {
    return [...ownedHeroes].filter(id=>Object.prototype.propertyIsEnumerable.call(TD.config.HEROES,id));
  }
  function loadOwned() {
    let ids=[], meta=null;
    try { meta=JSON.parse(localStorage.getItem("td_meta_v1")); } catch {}
    try { ids=Array.isArray(meta?.roster) ? meta.roster : JSON.parse(localStorage.getItem(HERO_SAVE)) || []; } catch {}
    const result=new Set(Array.isArray(ids)?ids.filter(id=>hasOwn(TD.config.HEROES,id)):[]);
    for(const id of Object.keys(window.TDLimited?.heroes || {})) {
      if(meta?.progression?.limited?.[id]) result.add(id);
    }
    return result;
  }

  function isShown(id) {
    const el = $(id);
    return !!el && el.classList.contains("show");
  }

  const R71_MODAL_IDS = ["tutorial", "diffOverlay", "mapLoadingOverlay", "settingsOverlay", "relicOverlay"];

  function setR71Inert(el, enabled) {
    if (!el) return;
    if (enabled) {
      el.inert = true;
      el.dataset.r71Inert = "1";
    } else if (el.dataset.r71Inert === "1") {
      el.inert = false;
      delete el.dataset.r71Inert;
    }
  }


  function syncR71ModalState() {
    {
      const expanded = [...document.querySelectorAll(".panel-drawer")].filter((drawer) => drawer.open);
      if (expanded.length > 1) {
        const keep = expanded.includes(lastOpenedDrawer) ? lastOpenedDrawer : expanded[0];
        expanded.forEach((drawer) => { if (drawer !== keep) drawer.open = false; });
      }
    }
    const blocking = isBlockingOverlayOpen();
    document.body.classList.toggle("r71-modal-open", blocking);

    syncMobileDrawerPause();
  }

  function mobileDrawerOpen() {
    return [...document.querySelectorAll(".panel-drawer")].some((drawer) => drawer.open);
  }
  function syncMobileDrawerPause() {
    const st = TD.state();
    if (mobileDrawerPause && mobileDrawerPause.state !== st) mobileDrawerPause = null;
    if (mobileDrawerOpen() && st.running && !st.over) {
      if (!mobileDrawerPause) mobileDrawerPause = { state: st, wasPaused: !!st.paused };
      if (!st.paused) { TD.setPaused(true); syncPauseButton(true); }
    } else if (mobileDrawerPause && !isBlockingOverlayOpen()) {
      if (!mobileDrawerPause.wasPaused && !st.over) { TD.setPaused(false); syncPauseButton(false); }
      mobileDrawerPause = null;
    }
  }

  function showExclusiveR71Modal(id) {
    R71_MODAL_IDS.forEach((otherId) => {
      if (otherId !== id) $(otherId).classList.remove("show");
    });
    $(id).classList.add("show");
    if(id==="diffOverlay")window.TDHome?.present(id);
    else if(id!=="tutorial")window.TDHome?.detach();
    syncR71ModalState();
  }

  function hideR71Modal(id) {
    $(id).classList.remove("show");
    syncR71ModalState();
  }

  function isBlockingOverlayOpen() {
    return ["gachaOverlay", "progressOverlay", "heroDetailOverlay", "codexOverlay", "settingsOverlay", "overlay", "tutorial", "diffOverlay", "mapLoadingOverlay", "relicOverlay"].some(isShown);
  }

  const r71OverlayObserver = new MutationObserver(() => syncR71ModalState());
  ["gachaOverlay", "progressOverlay", "heroDetailOverlay", "codexOverlay", "settingsOverlay", "overlay", "tutorial", "diffOverlay", "mapLoadingOverlay", "relicOverlay"]
    .map($).filter(Boolean).forEach((overlay) => r71OverlayObserver.observe(overlay, { attributes: true, attributeFilter: ["class"] }));

  function r72Mark(name) {
    if (!window.performance || typeof performance.mark !== "function") return;
    try { performance.clearMarks(name); performance.mark(name); } catch {}
  }

  function r72Measure(name, start, end) {
    if (!window.performance || typeof performance.measure !== "function") return;
    try { performance.clearMeasures(name); performance.measure(name, start, end); } catch {}
  }

  function r72ImageReady(image) {
    if (image.complete && image.naturalWidth > 0) return Promise.resolve(image);
    return new Promise((resolve, reject) => {
      image.addEventListener("load", () => resolve(image), { once: true });
      image.addEventListener("error", () => reject(new Error(`R72 image failed: ${image.currentSrc || image.src}`)), { once: true });
    });
  }

  function watchR72SelectorImages(box, serial) {
    const images = [...box.querySelectorAll(".map-visual img")];
    Promise.all(images.map(r72ImageReady)).then(() => {
      if (serial !== r72SelectorSerial) return;
      box.dataset.r72VisualReady = "true";
      r72Mark("r72-map-visual-ready");
      r72Measure("r72-map-visual-duration", "r72-map-select-open", "r72-map-visual-ready");
    }).catch((error) => {
      box.dataset.r72VisualReady = "false";
      box.dataset.r72VisualError = error.message;
    });
  }

  function isTextEntryTarget(target) {
    if (!target) return false;
    const tag = target.tagName;
    return target.isContentEditable || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  }










  function syncPauseButton(paused) {
    $("pauseBtn").textContent = paused ? "繼續" : "暫停";
    $("pauseBtn").classList.toggle("paused", paused);
  }

  function showRecoveryNotice(message) {
    if (recoveryNoticeShown) return;
    recoveryNoticeShown = true;
    const box = document.createElement("div");
    box.className = "recovery-toast";
    box.setAttribute("role", "status");
    box.setAttribute("aria-live", "polite");
    box.textContent = message || "遊戲卡了一下，進度有存好。關掉重開就能接著玩。";
    document.body.appendChild(box);
    pushLog("剛剛出了點狀況，進度已經幫你存好。", "bad");
  }

  function restartRun() {
    $("overlay").classList.remove("show");
    const mode = TD.state().mode || "classic";
    const {stageId,speed} = TD.state();
    TD.newGame({ mode, stageId });
    TD.setSpeed(speed);
    syncPauseButton(false);
    journey?.activated({stageId});
    deployedThisGame = new Set();
    renderRoster();
    refreshUI();
  }

  function returnToMainMenu() {
    journey?.stop();
    $("overlay").classList.remove("show");
    TD.newGame();
    deployedThisGame = new Set();
    renderRoster();
    refreshUI();
    showExclusiveR71Modal("diffOverlay");
  }

  // 抽卡花「魂晶」（跨局永久貨幣），不是場內金錢——場內金錢每局重置，
  // 拿它買永久英雄等於重開新局就能無限白嫖。首抽免費讓新玩家先體驗盲盒。
  function gachaCostNow(meta) {
    return (TD.config.GACHA.firstFree && (meta.gachaCount || 0) === 0) ? 0 : TD.config.GACHA.cost;
  }
  function confirmSummon(options,balance,cost) {
    let box=$("summonPrice");
    if (box?.open)return false;
    box=document.createElement("dialog");
    box.id="summonPrice";
    box.setAttribute("aria-labelledby","priceTitle");
    box.innerHTML='<h2 id="priceTitle">召喚一位英雄？</h2><p>手上有 '+balance+' 魂晶，這次用掉 '+cost+' 顆。</p><div><button autofocus>先不要</button><button disabled>用 '+cost+' 魂晶召喚</button></div>';
    document.body.append(box);
    const [cancel,yes]=box.querySelectorAll("button");
    box.onclose=()=>box.remove();
    cancel.onclick=()=>box.close();
    yes.onclick=()=>{
      if(!box.open || yes.disabled)return;
      yes.disabled=true;
      box.close();
      doGacha({...options,confirmedCost:cost});
    };
    box.showModal();
    requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(()=>{yes.disabled=false;},550)));
    return true;
  }
  function doGacha(options) {
    options = options || {};
    if ($("gachaOverlay").classList.contains("show") || $("progressOverlay").classList.contains("show")) return false;
    const meta = loadMeta();
    const cost = gachaCostNow(meta);
    if (meta.soulCrystal < cost) { pushLog(`魂晶不夠，要 ${cost} 顆，守完一波就會有`, "bad"); return false; }
    if(cost>0 && options.confirmedCost!==cost)return confirmSummon(options,meta.soulCrystal,cost);
    meta.soulCrystal -= cost;
    const roll = TD.rollHeroWithPityPreferNew
      ? TD.rollHeroWithPityPreferNew(meta.gachaPity || 0, commonHeroes())
      : TD.rollHeroWithPity(meta.gachaPity || 0);
    const { hero, pity } = roll;
    meta.gachaPity = pity;
    meta.gachaCount = (meta.gachaCount || 0) + 1;
    const isNew = !ownedHeroes.has(hero.id);
    let refund = 0;
    if (!isNew) { refund = TD.config.GACHA.dupRefund; meta.soulCrystal += refund; } // 重複補償
    meta.roster = [...new Set([...ownedHeroes,hero.id])];
    if (!saveMeta(meta,{type:"summon",heroId:hero.id})) {
      showRecoveryNotice("這次沒召喚成功，魂晶沒有扣，再按一次看看。");
      return false;
    }
    ownedHeroes.add(hero.id);
    // td_meta_v1 is authoritative. Keep the legacy read-only mirror for older builds.
    try { localStorage.setItem(HERO_SAVE,JSON.stringify(meta.roster)); } catch {}
    refreshUI();
    if (!isNew && refund) {
      const gMeta = $("gachaMeta");
      if (gMeta) gMeta.textContent = `抽到重複的，退你 ${refund} 魂晶｜現在有 ${meta.soulCrystal}`;
    }
    playGachaAnimation(hero, isNew, refund, options);  // 盲盒動畫
    return true;
  }

  // 盲盒開箱動畫：寶箱 → 點擊開啟 → 稀有度光柱 → 英雄登場（動畫期間暫停戰場，敵人不會偷跑）
  function playGachaAnimation(hero, isNew, refund, options) {
    options = options || {};
    const ov = $("gachaOverlay"), chest = $("chest"), reveal = $("reveal");
    const r = TD.config.HERO_RARITY[hero.rarity];
    const wasPaused = TD.state().paused;
    TD.setPaused(true);
    // 重置
    chest.className = "chest"; reveal.className = "reveal";
    $("revealHero").innerHTML = "";
    $("revealName").textContent = "";
    $("revealRarity").textContent = "";
    if ($("revealQuote")) $("revealQuote").textContent = "";
    $("revealOk").textContent = options.doneLabel || "收下";
    ov.classList.add("show");

    chest.onclick = () => {
      if (chest.classList.contains("opening")) return; // 連點只算一次，免得晚到的計時器把上一位英雄蓋到下一抽
      chest.classList.add("opening");
      TD.playSfx("draw_start");
      setTimeout(() => {
        chest.classList.add("hidden");
        // 揭示英雄
        ov.style.setProperty("--rev-color", r.color);
        ov.style.setProperty("--rev-glow", r.glow);
        const model = window.TDStageArt?.stand(hero.id);
        if (model) {
          const art = new Image();
          art.alt = hero.name;
          art.draggable = false;
          art.className = "summon-stand";
          art.src = model;
          $("revealHero").replaceChildren(art);
        } else $("revealHero").innerHTML = heroAvatar(hero);
        $("revealName").textContent = hero.name + (isNew ? " 新英雄" : refund ? ` 重複了，退 ${refund} 魂晶` : "");
        // R75：抽卡回饋——稱號＋台詞（HERO_LEGENDS/DEPLOY_QUOTES 純資料，缺料時安靜退回原樣）。
        const revealLore = LORE.gachaRevealFor ? LORE.gachaRevealFor(hero.id) : { epithet: "", quote: "" };
        $("revealRarity").dataset.stars = r.stars; $("revealRarity").textContent = r.label + (revealLore.epithet ? " · " + revealLore.epithet : "");
        if ($("revealQuote")) $("revealQuote").textContent = revealLore.quote ? `「${revealLore.quote}」` : "";
        reveal.classList.add("show");
        TD.playSfx(hero.rarity === "legendary" ? "draw_legend" : hero.rarity === "common" ? "draw_card" : "draw_rare");
        focusSoon($("revealOk"));
        if (hero.rarity === "legendary" || hero.rarity === "epic") gachaConfetti();
      }, 900);
    };
    chest.onkeydown = (ev) => {
      if (ev.code === "Enter" || ev.code === "Space") {
        ev.preventDefault();
        chest.click();
      }
    };
    focusSoon(chest);
    $("revealOk").onclick = () => {
      ov.classList.remove("show");
      if (!wasPaused) TD.setPaused(false); // 收下英雄後恢復戰場（原本就手動暫停的除外）
      const r2 = TD.config.HERO_RARITY[hero.rarity];
      pushLog(`抽到${r2.label}英雄${hero.name}${isNew ? "，新來的！" : `，重複了，退你 ${refund} 魂晶`}`);
      renderRoster(); refreshUI();
      if (!options.fromHome && isNew && !TD.state().heroes.some((entry) => entry.id === hero.id)) {
        const drawer = document.querySelector(".hero-drawer");
        if (drawer) drawer.open = true;
        syncMobileDrawerPause(); syncR71ModalState();
        requestAnimationFrame(() => {
          const target = document.querySelector("#heroRoster .hdeploy");
          if (target && drawer && drawer.open && !isBlockingOverlayOpen()) {
            target.scrollIntoView({ block: "nearest", inline: "nearest" });
            focusSoon(target);
          }
        });
      }
      if (typeof options.onDone === "function") options.onDone();
    };
  }

  function gachaConfetti() {
    for (let i = 0; i < 30; i++) {
      const c = document.createElement("img");
      c.src = "assets/items/r93/"+["star","talent","soul"][i % 3]+".png";
      c.width=24; c.height=24; c.alt="";
      c.style.cssText = `position:fixed;left:50%;top:45%;font-size:26px;pointer-events:none;z-index:120;transition:all 1.3s ease-out;`;
      document.body.appendChild(c);
      requestAnimationFrame(() => {
        const a = (Math.PI*2*i)/30, d = 30+Math.random()*20;
        c.style.left = 50+Math.cos(a)*d+"%"; c.style.top = 45+Math.sin(a)*d+"%"; c.style.opacity = "0";
      });
      setTimeout(() => c.remove(), 1400);
    }
  }

  function heroAvatar(hero) {
    const portrait = window.TDLimited?.heroes[hero.id] ? window.TDLimited.portrait(hero.id,loadMeta().progression?.skins?.[hero.id]) : hero.portrait;
    return `<img src="${portrait}" alt="${hero.name}" loading="lazy" draggable="false">`;
  }

  function heroProgressFor(id, meta) {
    const progress = meta && meta.heroProgress && meta.heroProgress[id];
    if (!progress) return { xp: 0, level: 1 };
    const xp = Math.max(0, Math.floor(Number(progress.xp) || 0));
    const level = RULES.heroLongLevelFromXp ? RULES.heroLongLevelFromXp(xp) : Math.max(1, Math.floor(Number(progress.level) || 1));
    return { xp, level };
  }

  function heroLongBonus(progress) {
    return RULES.heroPermanentBonus ? RULES.heroPermanentBonus(progress) : 0;
  }

  function heroLongMetaLine(id, meta) {
    const progress = heroProgressFor(id, meta);
    const bonus = heroLongBonus(progress);
    const bonusText = bonus > 0 ? `｜攻擊和跑速永久 +${Math.round(bonus * 100)}%` : "";
    return `羈絆經驗 ${progress.xp}${bonusText}`;
  }

  function heroStatLine(hero, progress) {
    const bonus = progress ? heroLongBonus(progress) : 0;
    const fixture={id:hero.id,level:1,longBonus:bonus};
    const atk = Math.round(TD.heroBattleStat(fixture,"atk"));
    const speed = Math.round(TD.heroBattleStat(fixture,"speed"));
    const parts = [`攻擊 ${atk}`, `每秒 ${TD.heroBattleStat(fixture,"atkRate").toFixed(1)} 下`, `射程 ${hero.range}`, `跑速 ${speed}`];
    if (hero.splash) parts.push(`爆炸範圍 ${hero.splash}`);
    if (hero.pierce) parts.push(`一次打穿 ${hero.pierce} 隻`);
    if (hero.slow) parts.push("打中會變慢");
    if (hero.healGoddess) parts.push(`幫女神補 ${hero.healGoddess}`);
    return parts.join(" · ");
  }

  function heroLongXpForLevel(level) {
    return RULES.heroLongXpForLevel ? RULES.heroLongXpForLevel(level) : (Math.max(1, Math.floor(Number(level) || 1)) - 1) * 24;
  }

  function nextBondNode(progress) {
    const p = progress || { xp: 0, level: 1 };
    const nodes = [5, 10, 15];
    const node = nodes.find((lv) => p.level < lv) || 15;
    const previous = nodes.filter((lv) => lv < node && p.level >= lv).pop() || 1;
    const startXp = heroLongXpForLevel(previous);
    const targetXp = heroLongXpForLevel(node);
    const span = Math.max(1, targetXp - startXp);
    const pct = node === 15 && p.level >= 15 ? 100 : Math.max(0, Math.min(100, Math.round(((p.xp - startXp) / span) * 100)));
    return {
      level: node,
      previous,
      startXp,
      targetXp,
      pct,
      maxed: p.level >= 15,
      totalBonus: Math.round(heroLongBonus({ xp: targetXp }) * 100),
    };
  }

  function heroRunSummary(id) {
    const hero = (TD.state().heroes || []).find((h) => h && h.id === id);
    if (!hero) return "這局還沒上場";
    const runXp = Math.max(0, Math.round(hero.runXp || 0));
    const gained = Math.max(0, Math.round(hero.levelsGained || 0));
    return `這局 Lv.${hero.level || 1}｜經驗 +${runXp}｜升了 ${gained} 級`;
  }

  function loadCodexSeen() {
    try {
      const raw = JSON.parse(localStorage.getItem(CODEX_SEEN_KEY));
      return {
        campaign: raw && raw.campaign && typeof raw.campaign === "object" ? raw.campaign : {},
        heroes: raw && raw.heroes && typeof raw.heroes === "object" ? raw.heroes : {},
      };
    } catch { return { campaign: {}, heroes: {} }; }
  }

  function saveCodexSeen(seen) {
    try { localStorage.setItem(CODEX_SEEN_KEY, JSON.stringify(seen || { campaign: {}, heroes: {} })); } catch {}
  }

  function codexContext(meta) {
    const st = TD.state();
    const originalBest = Object.values(loadExpeditionRecords().records).some(record=>record.completions>0) ? 12 : 0;
    const expeditionCleared = Object.keys(meta.progression?.cleared || {}).reduce((best, id) =>
      Math.max(best,window.TDCampaign?.getStage(+id)?.finalWave || 0),originalBest);
    return {
      bestWave: Math.max(meta.bestWave || 0, st.wave || 0, st.clearedWave || 0,expeditionCleared),
      clearedWave: Math.max(expeditionCleared,st.clearedWave || 0, st.betweenWaves ? (st.wave || 0) : Math.max(0, (st.wave || 1) - 1)),
      bossKills: Math.max(st.bossKills || 0, meta.bossKills || 0),
    };
  }

  function campaignSeenIds(seen) {
    return Object.keys((seen && seen.campaign) || {}).filter((id) => seen.campaign[id] === true);
  }

  function heroStageSeen(seen, heroId, bond) {
    return !!(seen && seen.heroes && seen.heroes[heroId] && seen.heroes[heroId][bond]);
  }

  function unlockedHeroStages(heroId, meta) {
    const legend = LORE.HERO_LEGENDS && LORE.HERO_LEGENDS[heroId];
    if (!legend || !Array.isArray(legend.stages)) return [];
    const progress = heroProgressFor(heroId, meta);
    const owned = ownedHeroes.has(heroId) || progress.xp > 0;
    if (!owned) return [];
    return legend.stages.filter((stage) => progress.level >= stage.bond);
  }

  function collectNewCodexKeys(meta) {
    if (!LORE.evaluateCampaignUnlocks) return [];
    const seen = loadCodexSeen();
    const ctx = codexContext(meta);
    const keys = LORE.evaluateCampaignUnlocks(campaignSeenIds(seen), ctx).map((id) => `campaign:${id}`);
    for (const id of Object.keys(TD.config.HEROES || {})) {
      for (const stage of unlockedHeroStages(id, meta)) {
        if (!heroStageSeen(seen, id, stage.bond)) keys.push(`hero:${id}:${stage.bond}`);
      }
    }
    return keys;
  }

  function markUnlockedCodexSeen(meta) {
    if (!LORE.campaignUnlockState) return;
    const seen = loadCodexSeen();
    const state = LORE.campaignUnlockState(codexContext(meta));
    seen.campaign = seen.campaign || {};
    Object.keys(state).forEach((id) => { if (state[id]) seen.campaign[id] = true; });
    seen.heroes = seen.heroes || {};
    for (const id of Object.keys(TD.config.HEROES || {})) {
      const stages = unlockedHeroStages(id, meta);
      if (!stages.length) continue;
      seen.heroes[id] = seen.heroes[id] || {};
      stages.forEach((stage) => { seen.heroes[id][stage.bond] = true; });
    }
    saveCodexSeen(seen);
  }

  function refreshCodexBadge(meta) {
    const btn = $("codexBtn");
    if (!btn) return;
    const hasNew = collectNewCodexKeys(meta || loadMeta()).length > 0;
    btn.classList.toggle("has-new", hasNew);
    btn.setAttribute("aria-label", hasNew ? "開啟神魔誌，有新內容" : "開啟神魔誌");
  }

  function showCodexOracle(meta) {
    const keys = collectNewCodexKeys(meta || loadMeta()).filter((key) => key.startsWith("campaign:") && !notifiedCodexKeys.has(key));
    if (!keys.length) return;
    const first = keys[0];
    notifiedCodexKeys.add(first);
    const id = first.split(":")[1];
    const chapter = (LORE.CAMPAIGN_CHAPTERS || []).find((item) => item.id === id);
    if (!chapter) return;
    pushLog(`女神：「${chapter.oracle}」`);
    pushLog(`神魔誌多了一頁「${chapter.title}」`);
  }

  function unlockText(unlock) {
    if (!unlock || unlock.type === "start") return "一開始就有";
    if (unlock.type === "wave") return `撐到第 ${unlock.value} 波`;
    if (unlock.type === "boss") return `打倒首領 ${unlock.value} 次`;
    return "繼續守下去就會打開";
  }

  function renderCodexOverlay(meta) {
    const content = $("codexContent");
    const tabs = $("codexTabs");
    if (!content || !tabs || !LORE.WORLD_LORE) return;
    const m = meta || loadMeta();
    const seen = loadCodexSeen();
    const ctx = codexContext(m);
    const campaignState = LORE.campaignUnlockState ? LORE.campaignUnlockState(ctx) : {};
    const tabsDef = [
      ["world", "故事開頭"],
      ["campaign", "戰役編年"],
      ["heroes", "英雄列傳"],
    ];
    tabs.innerHTML = tabsDef.map(([id, label]) =>
      `<button type="button" class="codex-tab ${codexTab === id ? "active" : ""}" data-codex-tab="${id}">${label}</button>`
    ).join("");
    tabs.querySelectorAll("[data-codex-tab]").forEach((btn) => {
      btn.onclick = () => { codexTab = btn.dataset.codexTab || "world"; renderCodexOverlay(loadMeta()); };
    });
    if (codexTab === "campaign") {
      content.innerHTML = `
        <div class="codex-list">
          ${(LORE.CAMPAIGN_CHAPTERS || []).map((chapter) => {
            const unlocked = !!campaignState[chapter.id];
            const isNew = unlocked && !seen.campaign[chapter.id];
            return `<article class="codex-entry ${unlocked ? "" : "locked"}">
              <div class="codex-entry-head">
                <span class="codex-mark">${icon(unlocked ? "codex" : "lock")}</span>
                <div><h3>${unlocked ? chapter.title : "還沒翻到這一頁"}</h3><p>${unlocked ? chapter.epithet : unlockText(chapter.unlock)}</p></div>
                ${isNew ? '<b class="new-dot">新</b>' : ""}
              </div>
              ${unlocked ? `<blockquote>${chapter.oracle}</blockquote><p>${chapter.body}</p>` : `<p class="codex-locked">怎麼打開：${unlockText(chapter.unlock)}</p>`}
            </article>`;
          }).join("")}
        </div>`;
    } else if (codexTab === "heroes") {
      content.innerHTML = `
        <div class="codex-hero-grid">
          ${Object.values(TD.config.HEROES || {}).map((hero) => {
            const progress = heroProgressFor(hero.id, m);
            const owned = ownedHeroes.has(hero.id) || progress.xp > 0;
            const legend = LORE.HERO_LEGENDS && LORE.HERO_LEGENDS[hero.id];
            const stage = LORE.legendStageFor ? LORE.legendStageFor(hero.id, progress.level) : null;
            const next = legend && legend.stages.find((item) => progress.level < item.bond);
            const stages = legend ? legend.stages.map((item) => {
              const unlocked = owned && progress.level >= item.bond;
              const isNew = unlocked && !heroStageSeen(seen, hero.id, item.bond);
              return `<div class="codex-stage ${unlocked ? "" : "locked"}">
                <b>${unlocked ? item.title : `羈絆 Lv.${item.bond}`}</b>${isNew ? '<em>新</em>' : ""}
                <span>${unlocked ? item.text : `羈絆練到 Lv.${item.bond} 就看得到`}</span>
              </div>`;
            }).join("") : "";
            return `<article class="codex-hero ${owned ? "" : "locked"}">
              <div class="codex-hero-head">
                <span class="codex-avatar">${owned ? heroAvatar(hero) : icon("lock")}</span>
                <div><h3>${owned ? hero.name : "還不認識的英雄"}</h3><p>${owned ? `${legend ? legend.epithet : hero.desc}｜羈絆 Lv.${progress.level}` : "抽到他，就會跟你說第一段"}</p></div>
              </div>
              ${owned && stage ? `<div class="codex-current"><b>讀到這裡：${stage.title}</b><span>${stage.text}</span></div>` : ""}
              ${owned && next ? `<div class="codex-next">下一篇：羈絆練到 Lv.${next.bond}，看「${next.title}」</div>` : ""}
              <div class="codex-stage-list">${stages}</div>
            </article>`;
          }).join("")}
        </div>`;
    } else {
      content.innerHTML = `
        <section class="codex-world">
          <h3>${LORE.WORLD_LORE.title}</h3>
          ${LORE.WORLD_LORE.body.map((p) => `<p>${p}</p>`).join("")}
          <div class="oracle-card"><b>女神的悄悄話</b><span>${LORE.oracleWhisper ? LORE.oracleWhisper((m.bestWave || 0) + (TD.state().wave || 0)) : ""}</span></div>
          ${(LORE.MAP_LORE ? Object.values(LORE.MAP_LORE).map((m) => `<p><b>${m.title}</b>：${(m.lines || []).join(" ")}</p>`).join("") : "")}
        </section>`;
    }
  }

  function openCodexOverlay() {
    const overlay = $("codexOverlay");
    if (!overlay || overlay.classList.contains("show")) return;
    codexWasPaused = !!TD.state().paused;
    TD.setPaused(true);
    syncPauseButton(true);
    const meta = loadMeta();
    renderCodexOverlay(meta);
    overlay.classList.add("show");
    markUnlockedCodexSeen(meta);
    refreshCodexBadge(meta);
    focusSoon($("codexClose"));
  }

  function closeCodexOverlay() {
    const overlay = $("codexOverlay");
    if (!overlay) return;
    overlay.classList.remove("show");
    if (!codexWasPaused && !TD.state().over) {
      TD.setPaused(false);
      syncPauseButton(false);
    }
    focusSoon($("codexBtn"));
  }

  function currentHeroLegendHtml(id, progress) {
    if (!LORE.legendStageFor || !LORE.HERO_LEGENDS) return "";
    const stage = LORE.legendStageFor(id, progress.level);
    const legend = LORE.HERO_LEGENDS[id];
    if (!legend) return "";
    const next = legend.stages.find((item) => progress.level < item.bond);
    const body = stage
      ? `<b>${legend.epithet}｜${stage.title}</b><span>${stage.text}</span>`
      : `<b>${legend.epithet}</b><span>跟他一起打過一場，他就會開口。</span>`;
    const nextText = next ? `下一篇：羈絆練到 Lv.${next.bond}，看「${next.title}」` : "他的故事全部看完了";
    return `<div class="hd-lore">${body}<em>${nextText}</em></div>`;
  }

  function deployHeroFromRoster(id, progress) {
    if (TD.deployHero(id, progress)) {
      deployedThisGame.add(id);
      renderRoster();
      refreshUI();
      return true;
    }
    return false;
  }

  function closeHeroDetail() {
    const overlay = $("heroDetailOverlay");
    if (!overlay || !overlay.classList.contains("show")) return;
    overlay.classList.remove("show");
    if (!heroDetailWasPaused && !TD.state().over) {
      TD.setPaused(false);
      syncPauseButton(false);
    }
  }

  function openHeroDetail(id) {
    const hero = TD.config.HEROES[id];
    const overlay = $("heroDetailOverlay");
    const content = $("heroDetailContent");
    if (!hero || !overlay || !content) return;
    const meta = loadMeta();
    const progress = heroProgressFor(id, meta);
    const node = nextBondNode(progress);
    const deployed = deployedThisGame.has(id);
    const atHome = !!window.TDHome?.active();
    const bonus = Math.round(heroLongBonus(progress) * 100);
    const nextText = node.maxed
      ? "羈絆練滿了：攻擊和跑速永久 +15%"
      : `羈絆練到 Lv.${node.level}：攻擊和跑速再 +5%（合計 +${node.totalBonus}%）`;
    if (!overlay.classList.contains("show")) {
      heroDetailWasPaused = !!TD.state().paused;
      TD.setPaused(true);
      syncPauseButton(true);
    }
    content.innerHTML = `
      <div class="hd-title">${heroAvatar(hero)} <span>英雄詳情｜${hero.name}</span></div>
      <div class="hd-sub">${hero.desc}</div>
      <div class="hd-grid">
        <div><b>上場能力</b><span>${heroStatLine(hero, progress)}</span></div>
        <div><b>羈絆（每局都會累積）</b><span>Lv.${progress.level}｜經驗 ${progress.xp}/${node.targetXp}｜攻擊和跑速永久 +${bonus}%</span></div>
      </div>
      <div class="hd-progress-head"><span>${icon("bond")}羈絆進度</span><span>Lv.${node.previous} → Lv.${node.level}</span></div>
      <div class="hd-progress"><span style="width:${node.pct}%"></span></div>
      <div class="hd-node">${nextText}</div>
      ${currentHeroLegendHtml(id, progress)}
      ${atHome ? '<div class="hd-run"><span>打仗時，兩波中間點左邊的「＋」，就能叫他上場。</span></div>' : `<div class="hd-run"><b>這局表現</b><span>${heroRunSummary(id)}</span></div>
      <div class="hd-actions">
        <button type="button" id="heroDetailDeploy" ${deployed ? "disabled" : ""}>${deployed ? "已上場" : "上場"}</button>
      </div>`}`;
    const deployBtn = $("heroDetailDeploy");
    if (deployBtn && !deployed) {
      deployBtn.setAttribute("aria-label", `派${hero.name}上場`);
      deployBtn.onclick = () => {
        if (deployHeroFromRoster(id, progress)) openHeroDetail(id);
      };
    } else if (deployBtn) {
      deployBtn.setAttribute("aria-label", `${hero.name} 已上場`);
    }
    overlay.classList.add("show");
    focusSoon($("heroDetailClose"));
  }

  function renderRoster() {
    const box = $("heroRoster");
    const HEROES = TD.config.HEROES, HR = TD.config.HERO_RARITY;
    const meta = loadMeta();
    const signature = JSON.stringify([[...ownedHeroes], [...deployedThisGame], meta.heroProgress, meta.progression?.skins]);
    if (!presentationChanged("roster", signature)) return;
    box.innerHTML = "";
    if (ownedHeroes.size === 0) {
      box.innerHTML = '<div class="deployed-empty">還沒有英雄，先抽一位</div>';
      return;
    }
    [...ownedHeroes].forEach((id) => {
      const h = HEROES[id]; if (!h) return;
      const r = HR[h.rarity];
      const deployed = deployedThisGame.has(id);
      const progress = heroProgressFor(id, meta);
      const card = document.createElement("div");
      card.className = "hero-card" + (deployed ? " deployed" : "");
      card.setAttribute("role", "button");
      card.tabIndex = 0;
      card.setAttribute("aria-label", `${h.name}英雄詳情，羈絆 Lv.${progress.level}，${deployed ? "已上場" : "可上場"}`);
      card.style.setProperty("--hr-color", r.color);
      card.style.setProperty("--hr-glow", r.glow);
      card.innerHTML = `
        <span class="hico">${heroAvatar(h)}</span>
        <span class="hinfo"><span class="hname">${h.name}</span> ${`<img class="ico star" src="assets/items/r93/star.png" alt="">`.repeat(r.stars)} <span class="hbond">羈絆 Lv.${progress.level}</span><br><span class="hmeta">${h.desc}<br>${heroStatLine(h, progress)}<br>${heroLongMetaLine(id, meta)}</span></span>
        <button type="button" class="hdeploy">${deployed ? "詳情" : "上場"}</button>`;
      card.onclick = () => openHeroDetail(id);
      card.onkeydown = (ev) => {
        if (ev.target !== card) return;
        if (ev.code === "Enter" || ev.code === "Space") {
          ev.preventDefault();
          openHeroDetail(id);
        }
      };
      const deployBtn = card.querySelector(".hdeploy");
      deployBtn.setAttribute("aria-label", deployed ? `${h.name} 已上場，開啟詳情` : `派${h.name}上場`);
      deployBtn.onclick = (ev) => {
        ev.stopPropagation();
        if (deployed) openHeroDetail(id);
        else deployHeroFromRoster(id, progress);
      };
      box.appendChild(card);
    });
  }

  function renderDeployedHeroes() {
    const box = $("deployedHeroes");
    if (!box) return;
    const st = TD.state();
    const deployed = (st.heroes || []).filter((h) => h && hasOwn(TD.config.HEROES, h.id));
    const signature = JSON.stringify([st.pendingHero, deployed.map((h) => [h.uid, h.id, h.level, h.longLevel,
      Math.round((h.hp || 0) / Math.max(1, h.maxHp || 1) * 100), h.guardPoint])]);
    if (!presentationChanged("deployed", signature)) return;
    if (!deployed.length) {
      box.innerHTML = '<div class="deployed-empty">已上場英雄會顯示在這裡</div>';
      return;
    }
    box.innerHTML = "";
    const meta = loadMeta();
    deployed.forEach((h) => {
      const def = TD.config.HEROES[h.id];
      const progress = heroProgressFor(h.id, meta);
      const bondLevel = Math.max(h.longLevel || 1, progress.level || 1);
      const xpPct = Math.min(100, Math.round((h.xp || 0) / Math.max(1, window.xpForLevel(h.level || 1)) * 100));
      const active = st.pendingHero === h.uid;
      const guarded = !!h.guardPoint;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `deployed-hero-slot${active ? " active" : ""}${guarded ? " guarded" : ""}`;
      btn.dataset.heroSlot = h.uid;
      btn.setAttribute("aria-label", `${def.name}上場英雄，這局 ${h.level || 1} 級，${active ? "選擇駐守點中" : guarded ? "已設定駐守點" : "可設定駐守點"}`);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.title = active ? "點地圖決定要守哪裡" : "點一下，再到地圖上決定要守哪裡";
      btn.innerHTML = `
        <span class="dh-avatar">${heroAvatar(def)}</span>
        <span class="dh-body">
          <span class="dh-top"><b>${def.name}</b><em>這局 Lv.${h.level || 1}｜羈絆 Lv.${bondLevel}</em></span>
          <span class="dh-xp" title="再打一些怪就升級"><span style="width:${xpPct}%"></span></span>
          <span class="dh-status">${active ? "選擇駐守點" : (guarded ? "駐守中" : "點我駐守")}</span>
        </span>`;
      btn.onclick = () => {
        if (TD.selectHeroGuard && TD.selectHeroGuard(h.uid)) {
          document.querySelector(".hero-drawer").open = false;
          renderDeployedHeroes(); refreshUI();
        }
      };
      box.appendChild(btn);
    });
  }

  function missionContext(meta) {
    const st = TD.state();
    const towers = st.towers || [];
    return {
      wave: st.wave || 0,
      clearedWave: st.clearedWave || (st.betweenWaves ? st.wave : Math.max(0, (st.wave || 1) - 1)),
      towerCount: towers.length,
      towersBuilt: st.towersBuilt || towers.length,
      maxTowerLevel: towers.reduce((max, tw) => Math.max(max, tw.level || 1), 1),
      towerUpgrades: st.towerUpgrades || 0,
      skillCasts: st.skillCasts || 0,
      bossKills: st.bossKills || 0,
      deployedHeroCount: (st.heroes || []).filter(h=>!h.guest).length,
      ownedHeroCount: commonHeroes().length,
      totalHeroCount: Object.keys(TD.config.HEROES).length,
      gachaCount: meta.gachaCount || 0,
    };
  }

  function remainingMissionReward(meta) {
    const claimed = (meta && meta.beginnerMissions) || {};
    return Object.values(BEGINNER_MISSIONS || {}).reduce((sum, mission) => (
      claimed[mission.id] === true ? sum : sum + (mission.reward || 0)
    ), 0);
  }

  function showMissionToast(unlocked) {
    if (!unlocked || !unlocked.length) return;
    const total = unlocked.reduce((sum, m) => sum + (m.reward || 0), 0);
    const toast = document.createElement("div");
    toast.className = "mission-toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.innerHTML = `${icon("done")}<span>新手任務完成，拿到 ${total} 魂晶</span>`;
    showGameplayToast(toast, 1900);
    unlocked.forEach((m) => pushLog(`「${m.label}」做到了，拿到 ${m.reward} 魂晶`));
  }

  function showBondToast(entries) {
    const gained = (entries || []).filter((entry) => entry && entry.levelGained > 0);
    if (!gained.length) return;
    const first = gained[0];
    const hero = TD.config.HEROES[first.id] || {};
    const toast = document.createElement("div");
    toast.className = "bond-toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.innerHTML = `${icon("bond")}<span>${hero.name || first.id}跟你更熟了，羈絆 Lv.${first.newLevel}</span>`;
    showGameplayToast(toast, 2100);
    gained.forEach((entry) => {
      const def = TD.config.HEROES[entry.id] || {};
      pushLog(`${def.name || entry.id}跟你更熟了：羈絆 Lv.${entry.newLevel}，攻擊和跑速永久 +${Math.round((entry.bonus || 0) * 100)}%`);
    });
  }

  function claimBeginnerMissions(baseMeta) {
    if (!RULES.evaluateBeginnerMissions) return baseMeta || loadMeta();
    const meta = baseMeta || loadMeta();
    const result = RULES.evaluateBeginnerMissions(meta, missionContext(meta));
    if (result.unlocked.length) {
      if (!saveMeta(result.meta, result.unlocked.map(m=>({type:"mission",key:m.id})))) return meta;
      const st = TD.state();
      st.runMissionSoulEarned = (st.runMissionSoulEarned || 0) + result.unlocked.reduce((sum, m) => sum + (m.reward || 0), 0);
      showMissionToast(result.unlocked);
      return result.meta;
    }
    return meta;
  }

  function renderBeginnerMissions(meta) {
    const box = $("beginnerMissions");
    if (!box) return;
    const missions = Object.values(BEGINNER_MISSIONS || {});
    if (!missions.length) { box.innerHTML = ""; return; }
    const claimed = meta.beginnerMissions || {};
    const signature = JSON.stringify([claimed, meta.soulCrystal, meta.gachaCount, ownedHeroes.size]);
    if (!presentationChanged("beginner", signature)) return;
    const claimedCount = missions.filter((m) => claimed[m.id] === true).length;
    const totalReward = missions.reduce((sum, m) => sum + (m.reward || 0), 0);
    const nextCost = TD.config.GACHA.cost;
    const balance = meta.soulCrystal || 0;
    const pathText = meta.gachaCount > 0 && commonHeroes().length < 2
      ? `第二抽要 ${nextCost} 魂晶，手上有 ${balance}。任務還能拿 ${remainingMissionReward(meta)} 魂晶。`
      : `做完 ${claimedCount} 個，還有 ${missions.length - claimedCount} 個；全部做完能拿 ${totalReward} 魂晶`;
    box.innerHTML = `
      <div class="mission-title">${icon("task")}新手任務</div>
      <div class="mission-progress">${pathText}</div>
      <div class="mission-list">
        ${missions.map((m) => {
          const done = claimed[m.id] === true;
          return `<div class="mission-row ${done ? "claimed" : ""}" data-mission="${m.id}">
            <div class="m-mark${done ? " done" : ""}">${done ? icon("done") : ""}</div>
            <div><div class="m-name">${m.label}</div><div class="m-desc">${m.desc}</div></div>
            <div class="m-reward">${done ? "領了" : `${icon("soul")}+${m.reward}`}</div>
          </div>`;
        }).join("")}
      </div>`;
  }

  function openEnemyInfo(id) {
    const e = ENEMIES[id];
    const box = $("enemyInfo");
    if (!e || !box) return;
    box.classList.remove("hidden");
    box.innerHTML = `
      <div class="enemy-title">${enemyIcon(id)} ${enemyName(id)}</div>
      <div class="enemy-stats">血量 ${e.hp}${e.shield ? ` + 護盾 ${e.shield}` : ""} · 速度 ${e.speed} · 元素 ${ELEM_ICON[e.element]}${ELEM_LABEL[e.element]}</div>
      <div class="enemy-trait">特性：${enemyTrait(e)}</div>
      <div class="enemy-counter">怎麼打：${e.counterHint || "用克制牠的元素塔集中打，不夠就補寒冰塔拖住。"}</div>
      ${e.loreLine ? `<div class="enemy-counter">聽說：${e.loreLine}</div>` : ""}`;
    document.querySelectorAll(".enemy-chip-btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.enemy === id));
  }

  function renderNextWaveCard() {
    const box = $("nextWaveCard");
    if (!box || !TD.previewNextWave) return;
    const st = TD.state();
    const signature = !st.betweenWaves || st.over ? `combat:${!!st.over}` : JSON.stringify([st.betweenWaves, st.over, st.wave, st.runSeed, st.affixSeed, st.mapId,
      TD.getDifficulty().id, st.gold, advisorMode, advisorCollapsed, advisorHidden,
      st.expedition && [st.expedition.relics,st.expedition.selectedContract,st.expedition.draft],
      (st.towers || []).map((t) => [t.uid, t.type, t.level, t.cx, t.cy, t.x, t.y])]);
    if (!presentationChanged("next-wave", signature)) return;
    if (!st.betweenWaves || st.over) {
      const banned=TD.getExpeditionModifiers&&TD.getExpeditionModifiers().skillBan;
      box.innerHTML = `<div class="nw-title">${st.over?st.victory?"遠征守完了":"這局結束了":"正在守"}</div><div class="nw-meta">${st.over?"結算完可以再來一次。":banned?"這波不能放技能，靠塔和英雄撐住。":"打不過就放技能救場。守完這波，這裡會寫下一波來什麼。"}</div>`;
      return;
    }
    const p = TD.previewNextWave({ advisorMode });
    const theme = p.theme ? `${ELEM_ICON[p.theme] || ""}${ELEM_LABEL[p.theme] || p.theme}` : "混合";
    const event = p.event
      ? `<span class="event-badge" style="--event-color:${p.event.color || "#facc15"}">${eventIcon(p.event.id)}${p.event.label}</span> ${p.event.desc}`
      : (p.isBoss ? '<span class="event-badge boss">' + icon("boss") + '首領會來</span>' : "一般的一波");
    const affixText = p.affix ? ` · 戰場${p.affix.label}` : "";
    const enemyTypes = (p.enemyTypes || []).filter((item) => ENEMIES[item.type]);
    const recs = (p.recommendations || []).filter((item) => TOWERS[item.id]);
    const advisor = (p.advisor || []).filter((item) => item && item.kind);
    const advisorModes = RULES.ADVISOR_MODES || {
      control: { label: "先拖慢牠們" },
      aoe: { label: "一次打一片" },
      boss: { label: "專打首領" },
    };
    const modeHtml = Object.entries(advisorModes).map(([id, item]) =>
      `<button type="button" data-advisor-mode="${id}" class="${advisorMode === id ? "active" : ""}">${item.label}</button>`
    ).join("");
    const advisorRestoreHtml = advisorHidden
      ? '<button type="button" class="advisor-restore" data-advisor-show>顯示顧問</button>'
      : "";
    // R75 B-02 最小版：確定性波次預告詞；channel=banner（≤40 波）才上情報卡。
    const herald = LORE.waveHeraldFor ? LORE.waveHeraldFor(p.wave, p.event && p.event.id, p.isBoss) : null;
    const heraldHtml = herald && herald.channel === "banner" && !p.expedition
      ? `<div class="nw-herald">${icon("horn")}<span>${herald.text}</span></div>`
      : "";
    const advisorHtml = advisorHidden ? "" : `
      <div class="advisor-row ${advisorCollapsed ? "collapsed" : ""}">
        <div class="advisor-head">
          <span>塔陣顧問</span>
          <span class="advisor-tools">
            <button type="button" data-advisor-toggle>${advisorCollapsed ? "展開" : "收合"}</button>
            <button type="button" data-advisor-close>關閉</button>
          </span>
        </div>
        <div class="advisor-mode">${modeHtml}</div>
        <div class="advisor-actions">
          ${advisor.map((item, index) => {
            if (item.kind === "build") return `<button type="button" class="advisor-action" data-advisor-action="${index}" data-advisor-kind="build"><b>補一座${item.towerName}</b><span>${item.reason}</span></button>`;
            if (item.kind === "upgrade") return `<button type="button" class="advisor-action" data-advisor-action="${index}" data-advisor-kind="upgrade"><b>升級${item.towerName}</b><span>Lv.${item.level} → ${item.nextLevel}｜${item.reason}</span></button>`;
            return `<button type="button" class="advisor-action" data-advisor-action="${index}" data-advisor-kind="save"><b>先存錢，等${item.towerName}</b><span>${item.reason}</span></button>`;
          }).join("") || '<div class="advisor-action static"><b>先不用動</b><span>目前沒什麼洞要補，照這樣就好。</span></div>'}
        </div>
      </div>`;
    box.innerHTML = `
      <div class="nw-title">${icon("compass")}下一波：第 ${p.wave} 波</div>
      ${p.expedition ? `<div class="nw-meta"><b>${htmlText(p.waveLabel || "遠征")}</b>${p.phase ? ` · ${htmlText(p.phase.title)}` : ""}${p.finale ? " · 終戰" : ""}${p.contract ? ` · ${htmlText(EXP.CONTRACTS[p.contract].label)}` : ""}</div>` : ""}
      <div class="nw-meta">${event} · ${p.theme ? `${theme}系最多` : "沒有特別多哪一系"} · 共 ${p.totalCount || p.count} 隻${affixText}</div>
      ${heraldHtml}
      <div class="enemy-chip-row">
        ${enemyTypes.map((item) => {
          const e = ENEMIES[item.type];
          return `<button class="enemy-chip-btn" data-enemy="${item.type}" title="${enemySummary(item.type)}">${enemyIcon(item.type)}${enemyName(item.type)} ×${item.count}</button>`;
        }).join("")}
      </div>
      <div class="tower-rec-row">
        <div class="tower-rec-title">這波蓋這些很划算</div>
        <div class="tower-rec-list">
          ${recs.map((item) => {
            const t = TOWERS[item.id];
            return `<span class="tower-rec-chip" title="${item.reason}">${towerArt(t, 1, "ico-tower")}${t.name}</span>`;
          }).join("") || '<span class="tower-rec-chip">照現在的塔補強就好</span>'}
        </div>
        ${recs[0] ? `<div class="tower-rec-reason">${recs[0].reason}</div>` : ""}
      </div>
      ${advisorRestoreHtml}
      ${advisorHtml}`;
    box.querySelectorAll(".enemy-chip-btn").forEach((btn) => {
      btn.onclick = () => openEnemyInfo(btn.dataset.enemy);
    });
    const toggle = box.querySelector("[data-advisor-toggle]");
    if (toggle) toggle.onclick = () => { advisorCollapsed = !advisorCollapsed; renderNextWaveCard(); };
    const close = box.querySelector("[data-advisor-close]");
    if (close) close.onclick = () => { advisorHidden = true; renderNextWaveCard(); };
    const showAdvisor = box.querySelector("[data-advisor-show]");
    if (showAdvisor) showAdvisor.onclick = () => { advisorHidden = false; advisorCollapsed = false; renderNextWaveCard(); };
    box.querySelectorAll("[data-advisor-mode]").forEach((btn) => {
      btn.onclick = () => {
        advisorMode = btn.dataset.advisorMode || "control";
        if (TD.setAdvisorMode) TD.setAdvisorMode(advisorMode);
        renderNextWaveCard();
      };
    });
    box.querySelectorAll("[data-advisor-action]").forEach((btn) => {
      btn.onclick = () => {
        const action = advisor[Number(btn.dataset.advisorAction)];
        if (TD.previewAdvisorAction && TD.previewAdvisorAction(action)) {
          document.querySelector(".intel-drawer").open = false;
          syncMobileDrawerPause(); syncR71ModalState();
          refreshUI();
        }
      };
    });
    syncR71ModalState();
  }

  function renderAffixCard() {
    const box = $("affixCard");
    if (!box) return;
    const st = TD.state();
    const affix = st && st.affix;
    if (!presentationChanged("affix", JSON.stringify(affix))) return;
    if (!affix) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }
    box.classList.remove("hidden");
    box.innerHTML = `
      <div class="affix-title">${icon(affix.id)}這局的戰場狀況：${affix.label}</div>
      <div class="affix-desc">${affix.desc}</div>
      <div class="affix-impact"><b>怎麼應付</b>${affix.towerImpact || "看狀況挪一下主力塔的位置就好。"}</div>`;
  }

  // R78: run contracts are evaluated from real combat telemetry, never from UI clicks.
  function refreshOperations(baseMeta) {
    const meta = baseMeta || loadMeta();
    const ops = window.TDOperations;
    if (!ops) return { meta, result: null };
    const st = TD.state();
    const context = Object.assign({}, st, { difficultyId: TD.getDifficulty().id });
    const identity = ops.runIdentity(context);
    if (!st.operations || st.operations.runKey !== identity.runKey) {
      st.operations = ops.createOperations(context, (meta.operationRuns || {})[identity.runKey]);
    }
    const result = ops.evaluateOperations(st.operations, context);
    st.operations = result.state;
    const savedClaims = (((meta.operationRuns || {})[identity.runKey]) || {}).claimed || {};
    const pending = [...(st.operationPendingAwards || []), ...result.awards]
      .filter((award, index, list) => savedClaims[award.id] !== true && list.findIndex((item) => item.id === award.id) === index);
    if (pending.length) {
      const goldAward = pending.reduce((sum, award) => sum + award.gold, 0);
      const soulAward = pending.reduce((sum, award) => sum + award.soul, 0);
      const previousOperationRuns = meta.operationRuns;
      meta.operationRuns = Object.assign({}, meta.operationRuns, {
        [identity.runKey]: ops.serializeOperations(result.state),
      });
      const previousSoul = meta.soulCrystal;
      meta.soulCrystal += soulAward;
      if (saveMeta(meta,pending.map(a=>({type:"operation",runId:st.runId,runKey:identity.runKey,key:a.id,soul:a.soul,wave:st.wave})))) {
        st.gold += goldAward;
        st.runOperationGoldEarned = (st.runOperationGoldEarned || 0) + goldAward;
        st.runOperationSoulEarned = (st.runOperationSoulEarned || 0) + soulAward;
        st.operationPendingAwards = [];
        st.operationSaveErrorLogged = false;
        const toast = document.createElement("div");
        toast.className = "mission-toast operation-toast";
        toast.setAttribute("role", "status");
        toast.textContent = `任務完成：+${goldAward} 金幣${soulAward ? `、+${soulAward} 魂晶` : ""}`;
        showGameplayToast(toast, 2100);
        pending.forEach((award) => pushLog(`任務「${award.label.replace(/完成$/, "")}」完成，拿到 ${award.gold} 金幣${award.soul ? `、${award.soul} 魂晶` : ""}。`));
      } else {
        meta.soulCrystal = previousSoul;
        meta.operationRuns = previousOperationRuns;
        st.operationPendingAwards = pending;
        result.rows = result.rows.map((row) => pending.some((award) => award.id === row.id) ? Object.assign({}, row, { status: "pending" }) : row);
        result.pending = true;
        if (!st.operationSaveErrorLogged) pushLog("任務完成了，獎勵還沒存進去；等手機存得動，就會自動入帳。", "bad");
        st.operationSaveErrorLogged = true;
      }
    } else {
      st.operationPendingAwards = [];
      const ledger = ops.serializeOperations(result.state);
      if (JSON.stringify((meta.operationRuns || {})[identity.runKey]) !== JSON.stringify(ledger)) {
        meta.operationRuns = Object.assign({}, meta.operationRuns, { [identity.runKey]: ledger });
        saveMeta(meta);
      }
    }
    renderOperations(result);
    return { meta, result };
  }

  function renderOperations(result) {
    const box = $("operationsPanel");
    if (!box || !result) return;
    const run=TD.state().expedition;
    if (EXP&&run&&run.mode==="expedition"&&result.chapter.endWave>run.finalWave) {
      const mission=EXP.getMission(run.missionId,run.stageId),phase=mission.phases[mission.phases.length-1];
      if (!presentationChanged("operations",JSON.stringify([run.missionId,run.stageId,run.clearedWave,TD.state().over])))return;
      box.innerHTML=`<div class="op-header"><b>${htmlText(phase.title)}</b><small>第 ${phase.from}–${phase.to} 波</small></div><p class="op-story">${htmlText(phase.tip)}</p><p class="op-foot">${run.completed?run.finalWave+" 波全部守住，遠征完成。":"守到第 "+run.finalWave+" 波，這趟遠征就完成了。"}</p>`;
      return;
    }
    if (!presentationChanged("operations", JSON.stringify([result.chapter, result.rows, result.summary]))) return;
    const chapter = result.chapter;
    box.innerHTML = `<div class="op-header"><b>${chapter.title}</b><small>第 ${chapter.startWave}–${chapter.endWave} 波</small></div>
      <p class="op-story">${chapter.hint}</p>
      ${result.rows.map((row) => `<div class="op-row ${row.status === "claimed" ? "completed" : row.status === "missed" ? "missed" : ""}" data-operation="${row.id}">
        <div class="op-name"><span>${row.label}</span><small>${row.status === "claimed" ? "已領取" : row.status === "pending" ? "還沒存好" : row.status === "missed" ? "已錯過" : `+${row.gold} 金${row.soul ? ` / ${row.soul} 魂晶` : ""}`}</small></div>
        <p>${row.desc} · ${row.progress}/${row.target}${row.unit || ""}</p>
        <progress max="${Math.max(1, row.target)}" value="${Math.min(row.target, row.progress)}" aria-label="${row.label}進度"></progress>
      </div>`).join("")}
      <p class="op-foot">目前守完 ${result.summary.completedChapters} 段。戰術任務做不做都可以，錯過也能接下一段。</p>`;
  }

  const TARGET_HINTS = {
    auto: "看這座塔的特性，自己挑目標。",
    first: "先打走最前面、快到終點的。",
    boss: "射程內有首領就先打首領，沒有就打最前面的。",
    strong: "先打生命加護盾最厚的。",
  };
  function renderMapTactics(st) {
    const box = $("mapTactics");
    if (!box) return;
    const map = st.mapDef || TD.getMap();
    const signature = JSON.stringify([map.id, map.designVersion, map.defenseNodes, map.routeTips]);
    if (!presentationChanged("map-tactics", signature)) return;
    box.innerHTML = `<b>${htmlText(map.label)}怎麼守</b>
      <div class="map-beats">${(map.defenseNodes || []).map((node) => `<span>${htmlText(node.label)}</span>`).join("")}</div>
      <p>${htmlText(map.entry && map.entry.label || "入口")} → ${htmlText(map.core && map.core.label || "女神")}</p>
      ${(map.routeTips || []).map((tip) => `<p>${htmlText(tip)}</p>`).join("")}`;
  }
  function htmlText(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[char]);
  }
  function renderWaveReport(st) {
    const box = $("waveReport");
    if (!box || !RULES.analyzeWaveReport || !(st.clearedWave > 0)) { if (box) box.hidden = true; return null; }
    const report = RULES.analyzeWaveReport(Object.assign({}, st, {
      wave: st.clearedWave,
      nextPlan: st.betweenWaves && !st.over && TD.previewNextWave ? TD.previewNextWave() : null,
    }));
    if (!report || report.status === "no-data") { box.hidden = true; return null; }
    box.hidden = false;
    if (!presentationChanged("wave-report", JSON.stringify(report))) return report;
    const metrics = report.metrics || {};
    const displayMetric = (value) => Number.isFinite(value) ? Math.round(value) : "—";
    const duration = Number.isFinite(metrics.durationSeconds) ? `${Math.round(metrics.durationSeconds)} 秒` : "沒記到";
    const gold = Number.isFinite(metrics.killGold) && Number.isFinite(metrics.waveGold) ? Math.round(metrics.killGold + metrics.waveGold) : null;
    const sourceNames = { tower: "砲塔", hero: "英雄", skill: "技能", goddess: "女神", poison: "毒素", dot: "持續傷害", reflect: "反傷" };
    const sources = Object.entries(metrics.damageBySource || {}).filter(([, value]) => value > 0)
      .sort((a, b) => b[1] - a[1]).slice(0, 3);
    box.innerHTML = `<div class="wr-heading"><b>第 ${report.wave} 波戰報</b><small>${htmlText(report.label || "")}</small></div>
      <div class="wr-metrics"><span><b>${displayMetric(metrics.kills)}</b>擊殺</span><span><b>${displayMetric(metrics.leaks)}</b>漏怪</span><span><b>${displayMetric(metrics.goddessDamage)}</b>女神受傷</span></div>
      <p class="wr-summary">${htmlText(report.summary || "")}</p>
      <p class="wr-income">戰鬥 ${duration} · ${gold == null ? "這波的收入沒記到" : `守波和打怪一共 +${gold} 金幣`}。任務獎勵另外算。</p>
      ${sources.length ? `<p class="wr-income">傷害來源：${sources.map(([source, amount]) => `${sourceNames[source] || "其他攻擊"} ${Math.round(amount)}`).join(" · ")}</p>` : ""}
      ${(report.recommendations || []).slice(0, 2).map((item) => `<p class="wr-advice"><b>${htmlText(item.title)}</b>${htmlText(item.detail)}</p>`).join("")}`;
    return report;
  }

  // 戰場上的數字和按鈕由 stage/hud.js 畫；這裡只管整頁的戰況、英雄、任務和開波規則。
  function refreshUI() {
    const st = TD.state();
    syncMobileDrawerPause();
    const operationRefresh = refreshOperations();
    renderWaveReport(st);
    renderMapTactics(st);
    renderExpedition(st);
    document.documentElement.classList.toggle("reduced-effects", !!TD.getJuiceSettings().reducedEffects);
    const meta = claimBeginnerMissions(operationRefresh.meta), gcost = gachaCostNow(meta), draw = $("gachaBtn");
    setLabel(draw, `${icon("summon")}<span>${gcost === 0 ? "抽英雄（第一抽免費）" : `抽英雄（${gcost} 魂晶）`}</span>`);
    draw.disabled = meta.soulCrystal < gcost;
    const pity = TD.config.GACHA.pityLegendary, shown = Math.max(0, Math.min(meta.gachaPity || 0, pity));
    const second = meta.gachaCount > 0 && commonHeroes().length < 2 ? (meta.soulCrystal >= TD.config.GACHA.cost ? "｜已存夠第二抽" : `｜第二抽還差 ${TD.config.GACHA.cost - meta.soulCrystal} 魂晶`) : "";
    $("gachaMeta").textContent = `有 ${meta.soulCrystal} 魂晶｜最多再 ${Math.max(1, pity - shown)} 抽必出傳說｜一般英雄 ${commonHeroes().length}/${Object.keys(TD.config.HEROES).length}${second}`;
    renderBeginnerMissions(meta);
    showCodexOracle(meta);
    refreshCodexBadge(meta);
    if (isShown("codexOverlay")) renderCodexOverlay(meta);
    renderRoster();
    renderDeployedHeroes();
    renderNextWaveCard();
    renderAffixCard();
    const start = $("startBtn"), drafting = !!(st.expedition && st.expedition.draft);
    start.disabled = !st.betweenWaves || st.over || drafting || st.wave === 0 && !TD.canStartFirstWave();
    start.textContent = drafting ? "先挑一個祝福" : start.disabled && st.betweenWaves && !st.over ? "先蓋一座會打人的塔" : "開戰";
    if (drafting && !st.over && !st.saveBlocked && !journey?.isAuto() && !isBlockingOverlayOpen()) openRelicDraft();
  }

  // ===== 日誌 =====
  function pushLog(msg, kind) {
    const box = $("log");
    if (!box.dataset.expandBound) {
      box.dataset.expandBound = "1";
      box.title = "點一下，看最近 20 條訊息";
      box.onclick = () => box.classList.toggle("expanded");
    }
    const d = document.createElement("div");
    d.className = kind || ""; d.textContent = msg;
    box.appendChild(d);
    while (box.children.length > 20) box.removeChild(box.firstChild);
    if (!box.classList.contains("expanded")) box.scrollTop = box.scrollHeight;
  }

  // ===== Meta 進度系統（D1：最高紀錄 + 魂晶）=====
  // 讀檔一律交給 rules.js 補齊版本與欄位，避免舊存檔缺欄位時把 meta 打成 NaN。
  const META_KEY = "td_meta_v1";
  function loadRawMeta() {
    try { return JSON.parse(localStorage.getItem(META_KEY)); } catch { return null; }
  }
  function loadMeta() {
    const meta = RULES.migrateMeta(loadRawMeta());
    if (!progress) return meta;
    return progress.migrate(meta, meta.progression ? undefined : loadExpeditionRecords());
  }
  function saveMeta(m, operation) {
    try {
      const result = RULES.protectMetaWrite
        ? RULES.protectMetaWrite(loadRawMeta(), m)
        : { ok: true, meta: RULES.migrateMeta(m) };
      if (result.ok) {
        const before = loadRawMeta();
        if (before?.version > result.meta.version || before?.progression?.version > progress.VERSION) {
          showRecoveryNotice("這份進度是比較新的版本存的，先更新遊戲再玩。");return false;
        }
        if(before && !before.progression && result.meta.progression && !localStorage.getItem("td_before_r90")) {
          // 手機空間不夠放這份備份時，正常存檔還是要存得進去。
          try { localStorage.setItem("td_before_r90", JSON.stringify({meta:before,heroes:[...ownedHeroes],expeditionRecords:loadExpeditionRecords()})); } catch {}
        }
        window.TDLocalSync?.prepareWrite(before, result.meta, operation);
        localStorage.setItem(META_KEY, JSON.stringify(result.meta));
        window.TDLocalSync?.schedule();
      }
      if (!result.ok) showRecoveryNotice("剛剛那筆沒存好，先留著上一次的進度。");
      return result.ok;
    } catch { return false; }
  }

  const SAVE_BACKUP_KEY = "td_meta_backup_v1";
  const SAVE_KIND = "td-save-v1";
  const META_IMPORT_KEYS = ["version", "soulCrystal", "bestWave", "bestByDiff", "board", "achievements", "beginnerMissions", "operationRuns", "heroProgress", "games", "totalKills", "gachaPity", "gachaCount", "runSeed", "lastMap"];

  // 剪貼簿會非同步拒絕，也可能整個不存在；兩種都退回選取文字再複製。
  async function copyText(text) {
    if (navigator.clipboard?.writeText) {
      try { await navigator.clipboard.writeText(text); return true; } catch {}
    }
    const box = document.createElement("textarea");
    box.value = text; box.readOnly = true;
    box.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:0";
    (document.querySelector("dialog[open]") || document.body).append(box);
    box.focus({ preventScroll: true }); box.select(); box.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand("copy"); } catch {}
    box.remove();
    return ok;
  }

  function encodeTextBase64(text) {
    const bytes = new TextEncoder().encode(String(text || ""));
    let binary = "";
    bytes.forEach((b) => { binary += String.fromCharCode(b); });
    return btoa(binary);
  }

  function decodeTextBase64(code) {
    const binary = atob(String(code || "").trim());
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  }

  function buildSaveBundle(internal = false) {
    const meta = loadMeta();
    if (!internal) { delete meta._pendingOps; delete meta._syncOrigin; }
    return {
      kind: internal ? SAVE_KIND : "td-save-v2",
      formatVersion: 2,
      exportedAt: Date.now(),
      meta,
      heroes: [...ownedHeroes],
      expeditionRecords: loadExpeditionRecords(),
    };
  }

  function encodeSaveBundle(bundle) {
    return encodeTextBase64(JSON.stringify(bundle || buildSaveBundle()));
  }

  function decodeSaveCode(code) {
    const payload = JSON.parse(decodeTextBase64(code));
    const known = payload && (payload.kind === SAVE_KIND || payload.kind === "td-save-v2");
    const rawMeta = known ? payload.meta : payload;
    const heroes = known ? payload.heroes : null;
    const expeditionRecords = known ? payload.expeditionRecords : undefined;
    return { payload, rawMeta, heroes, expeditionRecords };
  }

  function importableMetaShape(rawMeta) {
    if (!rawMeta || typeof rawMeta !== "object" || Array.isArray(rawMeta)) return false;
    return META_IMPORT_KEYS.some((key) => hasOwn(rawMeta, key));
  }

  function setSaveStatus(text, ok) {
    const box = $("saveStatus");
    if (!box) return;
    box.textContent = text || "";
    box.style.color = ok ? "#86efac" : "#fca5a5";
  }

  function exportSaveCode() {
    const code = encodeSaveBundle();
    const area = $("saveCode");
    if (area) area.value = code;
    copyText(code).then(ok => setSaveStatus(ok ? "存檔碼複製好了，貼到記事本收著。" : "存檔碼在上面，長按全選再複製。", true));
    return code;
  }

  function importSaveCode(code, options) {
    const opts = options || {};
    if (!opts.syncImport && window.TDLocalSync?.linked()) {
      setSaveStatus("這份進度跟另一台裝置連在一起，先選好要留哪一份。",false);
      return {ok:false,reason:"linked"};
    }
    let parsed;
    try { parsed = decodeSaveCode(code); }
    catch {
      setSaveStatus("這串存檔碼不完整，回去再複製一次。", false);
      return { ok: false, reason: "decode-failed" };
    }
    try {
      const src = parsed.rawMeta;
      if ((parsed.payload?.kind === "td-save-v2" && (!src?.progression || parsed.payload.formatVersion !== 2)) ||
          parsed.payload?.formatVersion > 2 || src?.version > RULES.migrateMeta({}).version ||
          src?.progression?.version > progress.VERSION || (src?.progression && (!Number.isSafeInteger(src.progression.totalWaves) || src.progression.totalWaves < 0)) ||
          (parsed.heroes != null && (!Array.isArray(parsed.heroes) || (parsed.payload.formatVersion >= 2 && parsed.heroes.some(id=>typeof id!=="string" || !hasOwn(TD.config.HEROES,id)))))) {
        setSaveStatus("這份存檔是比較新的版本，先更新遊戲再讀。",false);
        return {ok:false,reason:"unsupported-version"};
      }
      if (parsed.expeditionRecords !== undefined && !validExpeditionRecords(parsed.expeditionRecords)) {
        setSaveStatus("這串存檔碼有地方壞掉，沒有讀進來。你原本的進度都在。", false);
        return { ok: false, reason: "invalid-expedition-records" };
      }
      if (!importableMetaShape(parsed.rawMeta)) {
        setSaveStatus("這串不是無盡塔防的存檔碼。", false);
        return { ok: false, reason: "invalid-shape" };
      }
      const result = RULES.protectMetaWrite
        ? RULES.protectMetaWrite(loadRawMeta(), parsed.rawMeta)
        : { ok: true, meta: RULES.migrateMeta(parsed.rawMeta) };
      if (!result.ok) {
        setSaveStatus("這串存檔碼有地方壞掉，沒有讀進來。你原本的進度都在。", false);
        return { ok: false, reason: result.reason || "invalid-meta" };
      }
      const currentMetaRaw = localStorage.getItem(META_KEY);
      const currentRecordsRaw = localStorage.getItem(EXPEDITION_RECORD_KEY);
      const currentHeroesRaw = localStorage.getItem(HERO_SAVE);
      let currentHeroes = [];
      try { currentHeroes = currentHeroesRaw ? JSON.parse(currentHeroesRaw) : []; } catch { currentHeroes = []; }
      const backup = { at: Date.now(), meta: loadRawMeta(), heroes: currentHeroes, expeditionRecords: loadExpeditionRecords() };
      const validHeroes = Array.isArray(parsed.heroes) ? [...new Set(parsed.heroes.filter(id=>typeof id==="string" &&
        hasOwn(TD.config.HEROES,id) && (!window.TDLimited?.heroes[id] || result.meta.progression?.limited?.[id])))] : null;
      if(!opts.syncImport) {
        delete result.meta._pendingOps;
        delete result.meta._syncOrigin;
        const localQuota=backup.meta?.rewardAdV1;
        const incoming=result.meta.rewardAdV1;
        if (localQuota && (!incoming || incoming.day<localQuota.day || (incoming.day===localQuota.day && incoming.count<localQuota.count))) {
          result.meta.rewardAdV1=localQuota;
        }
      }
      result.meta=progress.migrate(result.meta,parsed.expeditionRecords);
      result.meta.progression.activeRun=null;
      result.meta.roster=validHeroes || [...ownedHeroes];
      const writes = [{key:META_KEY,value:JSON.stringify(result.meta),previous:currentMetaRaw}];
      if (parsed.expeditionRecords !== undefined) writes.push({key:EXPEDITION_RECORD_KEY,value:JSON.stringify(cleanExpeditionRecords(parsed.expeditionRecords)),previous:currentRecordsRaw});
      if (validHeroes) writes.push({key:HERO_SAVE,value:JSON.stringify(validHeroes),previous:currentHeroesRaw});
      const committed = [];
      try {
        localStorage.setItem(SAVE_BACKUP_KEY, JSON.stringify(backup));
        for (const write of writes) { localStorage.setItem(write.key,write.value);committed.push(write); }
      } catch {
        let rolledBack=true;
        for (const write of committed.reverse()) {
          try { if(write.previous===null)localStorage.removeItem(write.key);else localStorage.setItem(write.key,write.previous); }
          catch { rolledBack=false; }
        }
        setSaveStatus(rolledBack?"手機空間不夠，沒有讀進來。你原本的進度都在。":"讀到一半沒存好。清一點手機空間，再把存檔碼貼一次。",false);
        return {ok:false,reason:"storage-failed",rolledBack};
      }
      ownedHeroes = loadOwned();
      setSaveStatus("進度讀進來了，遊戲馬上重開。", true);
      if (!opts.skipReload) setTimeout(() => location.reload(), 120);
      else { renderRoster(); renderPerformanceSettings(); }
      return { ok: true, meta: result.meta };
    } catch (err) {
      setSaveStatus("現在讀不到存檔，等一下再試。", false);
      return { ok: false, reason: "storage-failed" };
    }
  }

  function renderTextSizeSettings() {
    document.querySelectorAll("[data-text-size]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.textSize === textSize);
      btn.setAttribute("aria-label", `文字大小${TEXT_SIZE_LABELS[btn.dataset.textSize] || btn.dataset.textSize}`);
    });
    const box = $("textSizeStatus");
    if (box) box.textContent = `目前文字大小：${TEXT_SIZE_LABELS[textSize] || "中"}`;
  }

  function renderPwaSettings() {
    const el=$("versionNumber"); if (el) el.textContent="版本 1.1.0";
  }

  function renderPerformanceSettings() {
    const status = TD.getPerformanceStatus ? TD.getPerformanceStatus() : { mode: "auto" };
    document.querySelectorAll("[data-perf-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.perfMode === status.mode);
      btn.setAttribute("aria-pressed", String(btn.dataset.perfMode === status.mode));
    });
    const box = $("perfStatus");
    if (box) box.textContent = {
      high: "特效全開，最好看。手機會比較耗電、比較燙。",
      low: "特效少一點，省電、比較不燙，也比較順。",
    }[status.mode] || "平常畫得漂亮，手機跑不動的時候自動調簡單一點。";
  }

  function renderJuiceSettings() {
    const status = TD.getJuiceSettings ? TD.getJuiceSettings() : { reducedEffects: false, audioMuted: false, audioUnlocked: false };
    const reduced = $("reducedEffectsToggle");
    const mute = $("audioMuteToggle");
    const volume = $("audioVolumeRange");
    document.documentElement.classList.toggle("reduced-effects", !!status.reducedEffects);
    if (reduced) reduced.checked = !!status.reducedEffects;
    if (mute) mute.checked = !!status.audioMuted;
    if (volume) volume.value = String(Math.round((status.audioVolume == null ? 0.8 : status.audioVolume) * 100));
    const box = $("juiceStatus");
    if (box) {
      const volumeText = Math.round((status.audioVolume == null ? 0.8 : status.audioVolume) * 100);
      box.textContent = `${status.audioMuted ? "現在是靜音" : `音效 ${volumeText}%`}${status.reducedEffects ? "，閃光和震動已經調少" : ""}`;
    }
  }

  function openSettingsOverlay() {
    if ($("settingsOverlay").classList.contains("show")) return;
    $("settingsOverlay").querySelector(".settings-card").scrollTop=0;
    settingsWasPaused = !!TD.state().paused;
    TD.setPaused(true);
    syncPauseButton(true);
    renderPerformanceSettings();
    renderTextSizeSettings();
    renderJuiceSettings();
    renderPwaSettings();
    setSaveStatus("", true);
    showExclusiveR71Modal("settingsOverlay");
    focusSoon($("settingsClose"));
  }

  let returnFromHomeSettings=false;
  function closeSettingsOverlay() {
    hideR71Modal("settingsOverlay");
    if (!settingsWasPaused && !TD.state().over) {
      TD.setPaused(false);
      syncPauseButton(false);
    }
    if(returnFromHomeSettings){returnFromHomeSettings=false;showExclusiveR71Modal("diffOverlay");}
    else focusSoon($("settingsBtn"));
  }

  function formatDate(ts) {
    try { return new Date(ts).toLocaleDateString("zh-TW"); }
    catch { return "未知日期"; }
  }

  function renderBoardTabs(meta) {
    const box = $("boardTabs"); box.innerHTML = "";
    Object.values(TD.config.DIFFICULTIES).forEach((d) => {
      const btn = document.createElement("button");
      btn.className = "progress-tab" + (selectedBoardDiff === d.id ? " active" : "");
      btn.innerHTML = `${icon(DIFF_ICON[d.id])}${d.label}`;
      btn.onclick = () => { selectedBoardDiff = d.id; renderProgressOverlay(loadMeta()); };
      box.appendChild(btn);
    });
    const mapBox = $("mapTabs");
    if (!mapBox) return;
    if (!hasOwn(TD.config.MAPS, selectedBoardMap)) selectedBoardMap = "plains";
    mapBox.innerHTML = "";
    Object.values(TD.config.MAPS).forEach((m) => {
      const btn = document.createElement("button");
      btn.className = "progress-tab" + (selectedBoardMap === m.id ? " active" : "");
      btn.textContent = m.label;
      btn.onclick = () => { selectedBoardMap = m.id; renderProgressOverlay(loadMeta()); };
      mapBox.appendChild(btn);
    });
  }

  function renderBoardList(meta) {
    const box = $("boardList"); box.innerHTML = "";
    if (!hasOwn(TD.config.MAPS, selectedBoardMap)) selectedBoardMap = "plains";
    const diffBoard = (meta.board && meta.board[selectedBoardDiff]) || {};
    const entries = diffBoard[selectedBoardMap] || [];
    if (!entries.length) {
      const map = TD.config.MAPS[selectedBoardMap];
      box.innerHTML = `<div class="empty-state">${map ? map.label : "這張地圖"}還沒有紀錄，打完一局就會出現在這裡。</div>`;
      return;
    }
    entries.forEach((entry, idx) => {
      const row = document.createElement("div");
      row.className = "board-row";
      const map = hasOwn(TD.config.MAPS, entry.map) ? TD.config.MAPS[entry.map] : null;
      const mapText = map ? ` · ${map.label}` : "";
      row.innerHTML = `
        <div class="board-rank">#${idx + 1}</div>
        <div class="board-main"><b>第 ${entry.wave} 波</b> · ${entry.score} 分<br><span class="board-sub">擊殺 ${entry.kills} 名敵人${mapText}</span></div>
        <div class="board-date">${formatDate(entry.at)}</div>`;
      box.appendChild(row);
    });
  }

  function renderAchievements(meta) {
    const box = $("achievementList"); box.innerHTML = "";
    Object.values(TD.config.ACHIEVEMENTS).forEach((ach) => {
      const unlocked = meta.achievements && meta.achievements[ach.id] === true;
      const row = document.createElement("div");
      row.className = "achievement-row" + (unlocked ? "" : " locked");
      row.innerHTML = `
        <div class="achievement-icon">${icon(unlocked ? "done" : "lock")}</div>
        <div>
          <div class="achievement-name">${ach.label}</div>
          <div class="achievement-desc">${ach.desc}</div>
        </div>
        <div class="achievement-reward">${icon("soul")}+${ach.reward}</div>`;
      box.appendChild(row);
    });
  }

  function nextMilestoneGap(wave) {
    const milestones = [10, 20, 30];
    const target = milestones.find((m) => wave < m) || Math.ceil((wave + 1) / 10) * 10;
    return { target, gap: Math.max(0, target - wave) };
  }

  function renderRunProgress(meta) {
    const box = $("runProgress");
    if (!box) return;
    const st = TD.state();
    const wave = st.wave || 0;
    const ms = nextMilestoneGap(wave);
    const runSoul = st.runSoulEarned || 0;
    const missionSoul = (st.runMissionSoulEarned || 0) + (st.runOperationSoulEarned || 0);
    const nextCost = gachaCostNow(meta);
    const secondHeroLine = commonHeroes().length < 2
      ? `再 ${Math.max(0, TD.config.GACHA.cost - (meta.soulCrystal || 0))} 魂晶就能抽第二位`
      : `已經有 ${commonHeroes().length} 位，全部 ${Object.keys(TD.config.HEROES).length} 位`;
    box.innerHTML = `
      <div class="rp-card"><div class="rp-label">這局進度</div><div class="rp-value">第 ${wave} 波 · 距離第 ${ms.target} 波還差 ${ms.gap} 波</div></div>
      <div class="rp-card"><div class="rp-label">這局魂晶</div><div class="rp-value">守波 +${runSoul} · 任務 +${missionSoul}</div></div>
      <div class="rp-card"><div class="rp-label">下一位英雄</div><div class="rp-value">${nextCost === 0 ? "第一抽免費" : secondHeroLine}</div></div>`;
  }

  function renderProgressOverlay(meta) {
    const m = meta || loadMeta();
    renderBoardTabs(m);
    renderRunProgress(m);
    renderBoardList(m);
    renderAchievements(m);
  }

  function openProgressOverlay() {
    if ($("progressOverlay").classList.contains("show")) return;
    selectedBoardDiff = TD.getDifficulty().id;
    selectedBoardMap = (TD.getMap && TD.getMap().id) || "plains";
    progressWasPaused = !!TD.state().paused;
    TD.setPaused(true);
    syncPauseButton(true);
    renderProgressOverlay();
    $("progressOverlay").classList.add("show");
    focusSoon($("progressClose"));
  }

  function closeProgressOverlay() {
    $("progressOverlay").classList.remove("show");
    if (!progressWasPaused && !TD.state().over) {
      TD.setPaused(false);
      syncPauseButton(false);
    }
    focusSoon($("boardBtn"));
  }

  function onWaveCleared(result) {
    const info = result || {};
    const reward = Math.max(0, Math.floor(Number(info.reward) || 0));
    if (reward <= 0) return;
    let meta = loadMeta();
    const state = TD.state();
    if (progress && info.runId) {
      if (info.runId !== state.runId || info.wave !== state.clearedWave) return;
      if (info.wave === 1) meta = progress.beginRun(meta, info);
      const settled = progress.settleWave(meta, info);
      if (!settled.ok && settled.reason === "duplicate-wave") return;
      if (!settled.ok || !saveMeta(settled.meta,{type:"wave",event:info})) {
        state.saveBlocked = true;
        journey?.retrySave(() => {
          if (TD.state() !== state) return;
          onWaveCleared(info);
        });
        return;
      }
      meta = settled.meta;
      state.growthCommitted = true;
      const earned = settled.awards;
      const ledger = state.permanentAwards ||= { stones:0, talents:0, drops:[], bonds:{}, unlocks:[], limited:[] };
      ledger.stones += earned.stones;
      ledger.talents += earned.talentPoints;
      ledger.unlocks.push(...earned.unlocks);
      ledger.limited.push(...earned.limited);
      if (earned.firstClear) ledger.firstClear = true;
      if (earned.equipment) ledger.drops.push(earned.equipment);
      if (earned.tutorialItem) ledger.drops.push(earned.tutorialItem);
      for (const entry of earned.heroGrowth) {
        const old = ledger.bonds[entry.id];
        ledger.bonds[entry.id] = { ...entry, savedXp:(old?.savedXp || 0) + entry.savedXp,
          levelGained:(old?.levelGained || 0) + entry.levelGained };
      }
      for (const key of earned.limited) if(window.TDLimited?.heroes[key]) ownedHeroes.add(key);
      journey?.reward(earned);
      if (state.saveBlocked) TD.resumeSavedWave();
    } else {
      meta.soulCrystal += reward;
      saveMeta(meta);
    }
    pushLog(`守完第 ${info.wave || "?"} 波，魂晶 +${reward}（現在有 ${meta.soulCrystal}）`);
    refreshUI();
  }

  // ===== 遊戲結束（含 meta 結算 + 分享鉤子）=====
  function onGameOver(wave, score, run) {
    const st = TD.state();
    if (run?.runId && (st.runId !== run.runId || st.resultsSaved)) return;
    const diff = TD.getDifficulty();
    const kills = (run && run.kills) || 0;
    const isExpedition = !!run && run.mode === "expedition";
    const priorMeta = claimBeginnerMissions();
    const settlement = RULES.settleRunRewards({
      meta: priorMeta,
      wave,
      score,
      kills,
      difficulty: (run && run.difficulty) || diff,
      soulEarned: (run && run.soulEarned) || 0,
    });
    const currentMap = TD.getMap ? TD.getMap() : null;
    const currentMapId = currentMap && currentMap.id;
    if (isExpedition) {
      settlement.meta.bestWave = priorMeta.bestWave;
      settlement.meta.bestByDiff = Object.assign({},priorMeta.bestByDiff);
    }
    const boardResult = isExpedition ? {board:settlement.meta.board,rank:null} : RULES.updateBoard(settlement.meta.board, diff.id, currentMapId, { wave, score, kills, at: Date.now() });
    const expeditionRecord = isExpedition && !run.stageId ? saveExpeditionVictory(run,score,diff) : null;
    const withBoard = Object.assign({}, settlement.meta, { board: boardResult.board });
    const heroGrowth = Array.isArray(run && run.heroGrowth) ? run.heroGrowth : [];
    const heroProgressResult = run?.runId && progress
      ? {meta:withBoard, entries:Object.values(st.permanentAwards?.bonds || {})}
      : RULES.settleHeroProgress
      ? RULES.settleHeroProgress(withBoard, heroGrowth)
      : { meta: withBoard, entries: [] };
    const chronicleComplete = LORE.campaignUnlockState
      ? Object.values(LORE.campaignUnlockState({ bestWave: Math.max(wave, withBoard.bestWave || 0), clearedWave: wave, bossKills: (run && run.bossKills) || TD.state().bossKills || 0 })).every(Boolean)
      : false;
    const achievementResult = RULES.evaluateAchievements(heroProgressResult.meta, {
      wave,
      score,
      kills,
      difficultyId: diff.id,
      ownedHeroCount: commonHeroes().length,
      totalHeroCount: Object.keys(TD.config.HEROES).length,
      chronicleComplete,
    });
    const meta = achievementResult.meta;
    const earned = settlement.earned;
    const isRecord = !isExpedition && settlement.isRecord;
    const entry=run?.runId ? {type:"gameOver",runId:run.runId,mode:isExpedition?"expedition":"classic",
      stageId:run.stageId||0,mapId:currentMapId,difficultyId:diff.id,wave,score,kills,at:Date.now(),victory:!!run.victory,chronicleComplete} : null;
    if (!saveMeta(meta,entry) && run?.runId) {
      journey?.retrySave(() => onGameOver(wave, score, run));
      return;
    }
    if (run?.runId) st.resultsSaved = true;
    showBondToast(heroProgressResult.entries);
    const ctaCost = gachaCostNow(meta);
    const ctaAffordable = meta.soulCrystal >= ctaCost;

    $("finalWave").textContent = wave;
    $("finalScore").textContent = score;
    const mission = isExpedition && EXP ? EXP.getMission(run.missionId,run.stageId) : null;
    if ($("resultTitle")) $("resultTitle").textContent = run && run.victory ? `${mission?mission.title:"遠征"}完成` : "這次沒守住";
    $("overlay").setAttribute("aria-label",run&&run.victory?"遠征勝利結算":"戰敗結算");
    if ($("nextExpeditionBtn")) $("nextExpeditionBtn").hidden = !isExpedition || !run.victory || run.stageId === 100;
    const metaLine = $("metaResult");
    if (metaLine) {
      // 高波數或高難度 → 強化「分享攻略」鉤子
      const isHard = diff.id !== "normal";
      const playUrl = "https://mars-tw.github.io/tower-defense-skill/"; // 朋友點開就能玩
      const shareText = isExpedition ? `我在「無盡塔防」${diff.label}難度${run.victory ? "完成" : "挑戰"}「${mission?mission.title:"遠征"}」！第 ${wave}/${run.finalWave || 12} 波，得分 ${score}` : `我在「無盡塔防」${diff.label}難度撐到第 ${wave} 波，得分 ${score}，換你來守看看`;
      const rankLine = isExpedition
        ? `<div class="rank-line">${run.victory ? "最後一波守住了" : "還沒打到最後一波"}${expeditionRecord ? ` · 這張地圖打完 ${expeditionRecord.completions} 次` : ""}</div><div class="meta-sub">遠征紀錄和無盡排行榜分開算。</div>`
        : boardResult.rank
        ? `<div class="rank-line">這場排第 ${boardResult.rank} 名！</div>`
        : '<div class="meta-sub">這場沒進前 10 名，塔換個位置再來。</div>';
      const unlockLine = achievementResult.unlocked.length
        ? `<div class="unlock-list">${achievementResult.unlocked.map((ach) => `<div>${icon("medal")}<span>拿到成就「${ach.label}」，+${ach.reward} 魂晶</span></div>`).join("")}</div>`
        : '<div class="meta-sub">這場沒有新成就。</div>';
      const progressById = Object.fromEntries((heroProgressResult.entries || []).map((entry) => [entry.id, entry]));
      const heroGrowthLine = heroGrowth.length
        ? `<div class="hero-growth"><div class="hg-title">英雄這局的成長</div>${heroGrowth.map((item) => {
          const def = TD.config.HEROES[item.id] || {};
          const xp = Math.max(0, Math.round(item.xp || item.runXp || 0));
          const level = Math.max(1, Math.round(item.level || 1));
          const up = Math.max(0, Math.round(item.levelsGained || 0));
          const long = progressById[item.id];
          const longText = long ? `｜羈絆經驗 +${long.savedXp}，Lv.${long.newLevel}${long.levelGained ? `（+${long.levelGained}）` : ""}` : "";
          const bonusText = long && long.bonus ? `｜攻擊和跑速永久 +${Math.round(long.bonus * 100)}%` : "";
          return `<div>${def.name || item.id}：經驗 +${xp}，Lv.${level}${up ? `（升 ${up} 級）` : ""}${longText}${bonusText}</div>`;
        }).join("")}</div>`
        : "";
      const learning = RULES.analyzeRunReport
        ? RULES.analyzeRunReport({ wave, kills, leaks: run && run.leaks, towers: run && run.towers })
        : null;
      const nextStage = run?.stageId && run.victory && window.TDCampaign?.getStage(run.stageId + 1);
      const learningLine = run?.stageId && run.victory
        ? (nextStage ? '<div class="run-review"><div class="rr-title">下一關 · 第 '+nextStage.id+' 關</div><b>'+htmlText(nextStage.objective)+'</b></div>' : "")
        : learning
        ? `<div class="run-review"><div class="rr-title">下次可以這樣打</div><b>${learning.summary}</b>${learning.adjustments.map((item) => `<div>${htmlText(item)}</div>`).join("")}</div>`
        : "";
      metaLine.innerHTML = `
        <div class="diff-tag" style="color:${diff.color}">${icon(DIFF_ICON[diff.id])}${diff.label}難度</div>
        ${rankLine}
        ${isExpedition ? `<div>${mission?htmlText(mission.title):"遠征"} · ${Math.min(wave,run.finalWave || 12)}/${run.finalWave || 12} 波</div><div class="owned-relics">${((TD.state().expedition&&TD.state().expedition.relics)||[]).map(id=>`<span>${htmlText(EXP.RELICS[id].label)}</span>`).join("")}</div>` : isRecord ? '<div class="record">破紀錄了！</div>' : `<div>這個難度最高撐到第 ${meta.bestByDiff[diff.id]} 波</div>`}
        <div class="settled-souls">這局守波拿到 ${earned} 魂晶（現在有 ${meta.soulCrystal}）</div>
        ${unlockLine}
        ${heroGrowthLine}
        ${learningLine}
        <div class="hook"><b>把這場的塔怎麼擺${isExpedition?"、挑了什麼祝福":""}丟給朋友看</b>，問他守不守得住。</div>
        <div class="share-row">
          <button class="share-btn" id="copyResult">複製戰績</button>
        </div>`;
      // 複製戰績
      setTimeout(() => {
        const cp = $("copyResult");
        if (cp) cp.onclick = async () => {
          cp.textContent = await copyText(shareText + " " + playUrl) ? "複製好了" : "沒複製成功，再按一次";
        };
      }, 0);
    }
    const deathCta = $("deathCtaBtn");
    if (deathCta) {
      if (ctaAffordable) {
        deathCta.textContent = ctaCost === 0 ? "立即抽英雄（免費）" : `抽英雄（${ctaCost} 魂晶）`;
        deathCta.onclick = () => {
          deathCta.blur();
          doGacha({
            doneLabel: "帶英雄再開局",
            onDone: restartRun,
          });
        };
      } else {
        deathCta.textContent = `再守幾波就能抽（差 ${ctaCost - meta.soulCrystal} 顆）`;
        deathCta.onclick = () => { deathCta.blur(); restartRun(); };
      }
    }
    $("overlay").classList.add("show");
    $("overlay").scrollTop = 0; // 結算頁每次都從頂部開始。
    focusSoon($("deathCtaBtn"));
    journey?.results(run, meta);
  }

  // ===== 綁定控制 =====
  $("startBtn").title = "Enter：開始下一波";
  $("speed2").title = "T：切換 1× / 2×";
  $("pauseBtn").title = "Space / P：暫停或繼續";
  $("gachaBtn").title = "H：抽英雄";
  function hideWaveWarning() {
    const box = $("waveWarning");
    if (box) box.classList.remove("show");
  }

  function showWaveWarning(warning) {
    const box = $("waveWarning");
    if (!box || !warning) return;
    const serial = ++warningSerial;
    box.innerHTML = icon("horn");
    box.append(warning.message);
    box.classList.add("show");
    setTimeout(() => {
      if (serial === warningSerial) box.classList.remove("show");
    }, 2600);
  }

  function startWaveWithAdvisor() {
    if (TD.state().expedition && TD.state().expedition.draft) { openRelicDraft(); return; }
    const p = TD.previewNextWave ? TD.previewNextWave({ advisorMode }) : null;
    if (p && p.counterWarning) showWaveWarning(p.counterWarning);
    else hideWaveWarning();
    // R75 B-02：>40 波預告詞只進戰報 log，不佔 banner/情報卡（裁決縮幅版）。
    if (p && LORE.waveHeraldFor) {
      const herald = LORE.waveHeraldFor(p.wave, p.event && p.event.id, p.isBoss);
      if (herald && herald.channel === "log") pushLog(herald.text);
    }
    TD.startWave();
    refreshUI();
  }

  $("startBtn").onclick = () => { startWaveWithAdvisor(); };
  $("gachaBtn").onclick = () => { $("gachaBtn").blur(); doGacha(); };
  $("boardBtn").onclick = () => { openProgressOverlay(); };
  $("codexBtn").onclick = () => { openCodexOverlay(); };
  $("settingsBtn").onclick = () => { openSettingsOverlay(); };
  window.addEventListener("td-native-back",ev=>{
    const scene=[...document.querySelectorAll("dialog[open]")].find(d=>d.id!=="journey" && d.id!=="journeyPrompt");
    const rules=document.querySelector(".hh-rules .hh-close");
    if (scene) { ev.preventDefault(); scene.close(); }
    else if (isShown("gachaOverlay")) { ev.preventDefault(); $($("reveal").classList.contains("show") ? "revealOk" : "chest").click(); }
    else if (rules && !isShown("settingsOverlay") && !isShown("heroDetailOverlay") && !$("journey").open) { ev.preventDefault(); rules.click(); }
    else if ($("journeyPrompt").open) {
      ev.preventDefault();
      const d=$("journeyPrompt");
      if(d.dispatchEvent(new Event("cancel",{cancelable:true}))) d.close();
    } else if ($("journey").open) { ev.preventDefault(); $("journey").close(); }
    else if (isShown("settingsOverlay")) {ev.preventDefault();closeSettingsOverlay();}
    else if (isShown("heroDetailOverlay")) {ev.preventDefault();closeHeroDetail();}
    else if (isShown("progressOverlay")) {ev.preventDefault();closeProgressOverlay();}
    else if (isShown("codexOverlay")) {ev.preventDefault();closeCodexOverlay();}
    else if (window.TDHome?.back()) ev.preventDefault();
    else if (isShown("tutorial")&&!window.TDHome?.active()) {ev.preventDefault();$("tutorialClose").click();}
    else if (!isBlockingOverlayOpen()) {
      ev.preventDefault();
      if(mobileDrawerOpen())document.querySelectorAll(".panel-drawer").forEach(d=>d.open=false);
      else if(TD.state().selectedTowerType||TD.state().selectedTower||TD.state().selectedGoddess)TD.cancelSelect();
      else window.TDHud.pause(!window.TDHud.held);
    }
  });
  function pauseForBackground() {
    if (TD.state().running && !TD.state().over && !isBlockingOverlayOpen()) { TD.setPaused(true);syncPauseButton(true); }
  }
  document.addEventListener("visibilitychange",()=>{ if (document.hidden) pauseForBackground(); });
  // 手機跳出來電或下拉通知時，網頁不一定算被蓋住，改聽原生殼的通知。
  window.addEventListener("mars-native-state",ev=>{ if (ev.detail && ev.detail.isActive === false) pauseForBackground(); });
  $("progressClose").onclick = () => { closeProgressOverlay(); };
  $("codexClose").onclick = () => { closeCodexOverlay(); };
  $("settingsClose").onclick = () => { closeSettingsOverlay(); };
  $("heroDetailClose").onclick = () => { closeHeroDetail(); };
  $("restartBtn").onclick = restartRun;
  $("mainMenuBtn").onclick = returnToMainMenu;
  if ($("nextExpeditionBtn")) $("nextExpeditionBtn").onclick = () => {
    if (!EXP) return;
    const id=TD.state().stageId;
    if (id) { if (id < 100) journey?.start(id+1); return; }
    const ids=Object.keys(EXP.MISSIONS),current=TD.getMap().id,next=ids[(ids.indexOf(current)+1)%ids.length];
    $("overlay").classList.remove("show"); setRunMode("expedition"); beginR72MapRun(TD.config.MAPS[next]);
  };
  if ($("relicSkipBtn")) $("relicSkipBtn").onclick = () => finishRelicChoice(null);
  setRunMode(selectedRunMode);
  $("exportSaveBtn").onclick = () => { exportSaveCode(); };
  $("importSaveBtn").onclick = () => { importSaveCode(($("saveCode") && $("saveCode").value) || ""); };
  document.querySelectorAll("[data-perf-mode]").forEach((btn) => {
    btn.onclick = () => {
      if (TD.setPerformanceMode) TD.setPerformanceMode(btn.dataset.perfMode);
      renderPerformanceSettings();
    };
  });
  document.querySelectorAll("[data-text-size]").forEach((btn) => {
    btn.onclick = () => setTextSize(btn.dataset.textSize);
  });
  if ($("reducedEffectsToggle")) {
    $("reducedEffectsToggle").onchange = (ev) => {
      if (TD.setReducedEffects) TD.setReducedEffects(!!ev.target.checked);
      renderJuiceSettings();
    };
  }
  if ($("audioMuteToggle")) {
    $("audioMuteToggle").onchange = (ev) => {
      if (TD.setAudioMuted) TD.setAudioMuted(!!ev.target.checked);
      renderJuiceSettings();
    };
  }
  if ($("audioVolumeRange")) {
    $("audioVolumeRange").oninput = (ev) => {
      if (TD.setAudioVolume) TD.setAudioVolume(Number(ev.target.value) / 100);
      renderJuiceSettings();
    };
  }
  document.querySelectorAll(".speed").forEach((b) => {
    b.onclick = () => {
      TD.setSpeed(Number(b.dataset.s));
      document.querySelectorAll(".speed").forEach((x) => x.classList.toggle("on", x === b));
    };
  });
  // D10 暫停按鈕 + 鍵盤（空白鍵暫停、Esc 取消選取）。
  // 抽卡盲盒開著時忽略暫停熱鍵：動畫期間是強制暫停，玩家再按 P/空白鍵切換會讓
  // playGachaAnimation 記錄的 wasPaused 對不上，關閉浮層後戰場暫停狀態錯亂
  $("pauseBtn").onclick = () => {
    if (isBlockingOverlayOpen()) return;
    if (mobileDrawerOpen()) return;
    if (window.TDHud) window.TDHud.pause(!TD.state().paused);
    else syncPauseButton(TD.togglePause());
  };
  function clickIfReady(btn) {
    if (btn && !btn.disabled) btn.click();
  }
  function isShortcutKey(e) {
    const key = (e.key || "").toLowerCase();
    return !!(TOWER_BY_KEY[e.key] || SKILL_BY_KEY[key] ||
      e.code === "Enter" || e.code === "Space" ||
      e.code === "Escape" || key === "p" || key === "h" || key === "t");
  }
  document.addEventListener("keydown", (e) => {
    if (isTextEntryTarget(e.target) || document.querySelector("dialog[open]") || e.target?.id === "autoBattle") return;
    if(e.target?.closest?.("#mhRoot") && (e.code==="Enter" || e.code==="Space")) return;
    if (isShown("relicOverlay")) {
      if (e.code === "Escape") { e.preventDefault(); finishRelicChoice(null); }
      else if (e.code !== "Tab" && e.code !== "Enter" && e.code !== "Space") e.preventDefault();
      return;
    }
    if (isShown("heroDetailOverlay")) {
      if (e.code === "Escape") { e.preventDefault(); closeHeroDetail(); }
      else if (e.code !== "Tab") e.preventDefault();
      return;
    }
    if (isShown("tutorial")) {
      if (window.TDHome?.active()) return;
      if (e.code === "Escape") { e.preventDefault(); closeTutorialOverlay({ markSeen: true, showDifficulty: tutorialFirstRun }); }
      else if (e.code !== "Tab") { e.preventDefault(); }
      return;
    }
    if (isShown("settingsOverlay")) {
      if (e.code === "Escape") { e.preventDefault(); closeSettingsOverlay(); }
      else if (e.code !== "Tab") e.preventDefault();
      return;
    }
    if (isShown("progressOverlay")) {
      if (e.code === "Escape") { e.preventDefault(); closeProgressOverlay(); }
      else if (e.code !== "Tab") { e.preventDefault(); }
      return;
    }
    if (isShown("codexOverlay")) {
      if (e.code === "Escape") { e.preventDefault(); closeCodexOverlay(); }
      else if (e.code !== "Tab") { e.preventDefault(); }
      return;
    }
    if (isBlockingOverlayOpen()) {
      // Respect keyboard activation only when the player focused this reward.
      if (!e.repeat && (e.code === "Enter" || e.code === "Space") &&
          e.target === document.activeElement && e.target.matches("#overlay.show .journey-earned button.ad-reward")) return;
      if (isShortcutKey(e)) e.preventDefault();
      return;
    }
    if ((e.code === "Enter" || e.code === "Space") && e.target && e.target.closest &&
      e.target.closest("#sHud button, .drawer-body button, .drawer-body [role='button'], .panel-drawer summary")) return;
    if (mobileDrawerOpen() && TD.state().running && !TD.state().over) {
      if (e.code === "Escape") {
        e.preventDefault();
        document.querySelectorAll(".panel-drawer").forEach((drawer) => { drawer.open = false; });
        syncMobileDrawerPause(); refreshUI();
      } else if (isShortcutKey(e)) e.preventDefault();
      return;
    }

    const key = e.key || "";
    const lower = key.toLowerCase();
    if (e.code === "Space" || lower === "p") {
      e.preventDefault();
      $("pauseBtn").click();
    } else if (e.code === "Escape") {
      e.preventDefault();
      TD.cancelSelect();
    } else if (TOWER_BY_KEY[key]) {
      e.preventDefault();
      window.TDHud?.pick(TOWER_BY_KEY[key]);
    } else if (SKILL_BY_KEY[lower]) {
      e.preventDefault();
      window.TDHud?.skill(SKILL_BY_KEY[lower]);
    } else if (e.code === "Enter") {
      e.preventDefault();
      clickIfReady($("startBtn"));
    } else if (lower === "t") {
      e.preventDefault();
      clickIfReady($(TD.state().speed === 2 ? "speed1" : "speed2"));
    } else if (lower === "h") {
      e.preventDefault();
      clickIfReady($("gachaBtn"));
    }
  });

  // 把回呼掛給 game.js
  window.__tdLoadGrowth = () => progress?.inspect(loadMeta()) || {};
  window.__tdUI = refreshUI;
  window.__tdLog = pushLog;
  window.__tdWaveCleared = onWaveCleared;
  window.__tdGameOver = onGameOver;
  window.__tdStartWaveWithAdvisor = startWaveWithAdvisor;
  window.__tdSafeSaveMeta = (meta) => {
    const before=loadRawMeta();
    const quota=meta?.rewardAdV1;
    const first=before?.rewardAdV1?.day!==quota?.day;
    const ad = quota && quota.count === (first ? 1 : before.rewardAdV1.count + 1) && meta.soulCrystal===(before?.soulCrystal || 0)+1;
    return saveMeta(meta,ad ? {type:"ad",day:quota.day,receiptId:window.crypto.randomUUID(),earned:true} : null);
  };
  window.__tdPerformanceChanged = renderPerformanceSettings;
  window.__tdSaveManager = {
    export: exportSaveCode,
    import: importSaveCode,
    encode: encodeSaveBundle,
    decode: decodeSaveCode,
    backupKey: SAVE_BACKUP_KEY,
  };
  window.__tdSettings = {
    setTextSize,
    getTextSize: () => textSize,
    renderPwaSettings,
  };
  if (TD.drainIntroLogs) {
    const intro = TD.drainIntroLogs();
    drainedIntroCount = intro.length;
    intro.forEach((msg) => pushLog(msg));
  }

  function handleRuntimeFault() {
    saveMeta(loadMeta());
    showRecoveryNotice("遊戲卡了一下，進度有存好。關掉重開就能接著玩。");
  }
  window.onerror = () => { handleRuntimeFault(); return false; };
  window.addEventListener("error", () => { handleRuntimeFault(); });
  window.addEventListener("unhandledrejection", () => { handleRuntimeFault(); });

  // 首次遊玩引導（D3）：只顯示一次，存 localStorage
  // 各難度的最高紀錄（meta 依難度分開存）
  function bestForDiff(diffId) {
    const m = loadMeta();
    return (m.bestByDiff && m.bestByDiff[diffId]) || 0;
  }

  function finishR72MapLoading(serial) {
    if (serial !== r72LoadingSerial) return;
    const overlay = $("mapLoadingOverlay");
    if (!overlay || !overlay.classList.contains("show")) return;
    overlay.setAttribute("aria-busy", "false");
    r72Mark("r72-loading-close");
    hideR71Modal("mapLoadingOverlay");
    focusSoon($("startBtn"));
    journey?.ready();
  }

  function beginR72MapRun(mapDef, options = {}) {
    const m = mapDef && hasOwn(TD.config.MAPS, mapDef.id) ? mapDef : TD.config.MAPS.plains;
    const serial = ++r72LoadingSerial;
    const overlay = $("mapLoadingOverlay");
    const image = $("mapLoadingImage");
    const title = $("mapLoadingTitle");
    const desc = $("mapLoadingDesc");
    const status = $("mapLoadingStatus");
    const source = vista(m.id); // 和戰場同一張，打開不會跳圖

    TD.setMap(m.id);
    const nextMeta = loadMeta();
    nextMeta.lastMap = m.id;
    saveMeta(nextMeta);

    title.textContent = m.label;
    desc.textContent = m.desc;
    status.textContent = "正在鋪路跟搬石頭，等一下…";
    overlay.dataset.mapId = m.id;
    overlay.dataset.r72VisualReady = "false";
    overlay.removeAttribute("data-r72-visual-error");
    overlay.setAttribute("aria-busy", "true");
    image.dataset.mapId = m.id;
    image.alt = `${m.label}戰場圖`;
    image.removeAttribute("src");

    r72Mark("r72-loading-open");
    showExclusiveR71Modal("mapLoadingOverlay");
    image.src = source;

    // 遊戲狀態同步初始化，loading 只負責視覺轉場，不改玩法或數值時序。
    const previousSpeed = TD.state().speed;
    TD.newGame({ mode: EXP ? selectedRunMode : "classic", stageId: options.stageId });
    TD.setSpeed(previousSpeed);
    syncPauseButton(false);
    journey?.activated(options);
    deployedThisGame = new Set();
    renderRoster();
    refreshUI();

    const minimumDisplay = new Promise((resolve) => setTimeout(resolve, 480));
    const battlefieldReady = new Promise((resolve, reject) => {
      const started = performance.now();
      function check() {
        if (serial !== r72LoadingSerial) return resolve();
        const s = TD.state();
        const g = window.TDStage && window.TDStage.st;
        if (g && g.ready && g.view && g.map.id === s.mapDef.id && !window.TDStageArt.pending()) return resolve();
        if (performance.now() - started > 2700) return reject(new Error("terrain timeout"));
        setTimeout(check, 30);
      }
      check();
    });
    const visualReady = Promise.all([r72ImageReady(image), battlefieldReady]).then(() => {
      if (serial !== r72LoadingSerial) return;
      overlay.dataset.r72VisualReady = "true";
      status.textContent = "路鋪好了，可以開打";
      r72Mark("r72-loading-visual-ready");
      r72Measure("r72-loading-visual-duration", "r72-loading-open", "r72-loading-visual-ready");
    });
    Promise.all([minimumDisplay, visualReady]).then(() => finishR72MapLoading(serial)).catch((error) => {
      if (serial !== r72LoadingSerial) return;
      overlay.dataset.r72VisualReady = "false";
      overlay.dataset.r72VisualError = error.message;
      status.textContent = "地圖還沒畫完，先開打沒關係";
      minimumDisplay.then(() => finishR72MapLoading(serial));
    });
    // 3 秒是硬閘；超時只解除 UI 鎖，測試仍會因 visualReady=false 失敗。
    setTimeout(() => finishR72MapLoading(serial), 2950);
  }


  (function restorePrefs() {
    try {
      const savedDiff = localStorage.getItem("td_difficulty");
      if (savedDiff) TD.setDifficulty(savedDiff);
    } catch {}
    const meta = loadMeta();
    if (meta.lastMap && TD.setMap) TD.setMap(meta.lastMap);
    selectedBoardDiff = TD.getDifficulty().id;
  })();

  function markTutorialSeen() {
    try { localStorage.setItem("td_tutorial_seen", "1"); } catch {}
  }

  function renderTutorialStep() {
    const step = TUTORIAL_STEPS[Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, tutorialStepIndex))];
    const title = $("tutorialTitle");
    const progress = $("tutorialProgress");
    const content = $("tutorialStep");
    const tip = $("tutorialTip");
    if (title) title.textContent = step.title;
    if (progress) progress.textContent = `${tutorialStepIndex + 1} / ${TUTORIAL_STEPS.length}`;
    if (content) {
      content.innerHTML = `
        <div class="tutorial-step-body">${step.body}</div>`;
    }
    if (tip) tip.textContent = step.tip;
    const prev = $("tutorialPrev");
    const next = $("tutorialNext");
    if (prev) prev.disabled = tutorialStepIndex <= 0;
    if (next) next.textContent = tutorialStepIndex >= TUTORIAL_STEPS.length - 1 ? "完成" : "下一步";
  }

  function openTutorialOverlay(options) {
    const opts = options || {};
    tutorialFirstRun = !!opts.firstRun;
    tutorialStepIndex = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, Number(opts.step) || 0));
    const st = TD.state();
    const shouldPauseRun = !tutorialFirstRun && (st.running || st.wave > 0 || st.enemies.length > 0 || st.spawnQueue.length > 0);
    tutorialWasPaused = !!st.paused;
    if (shouldPauseRun) {
      TD.setPaused(true);
      syncPauseButton(true);
    }
    renderTutorialStep();
    showExclusiveR71Modal("tutorial");
    focusSoon($("tutorialNext"));
  }

  function closeTutorialOverlay(opts) {
    const options = opts || {};
    hideR71Modal("tutorial");
    if (options.markSeen) markTutorialSeen();
    if (!tutorialWasPaused && !TD.state().over) {
      TD.setPaused(false);
      syncPauseButton(false);
    }
    if (tutorialFirstRun && options.showDifficulty) showExclusiveR71Modal("diffOverlay");
    else {
      focusSoon($("tutorialBtn") || $("settingsBtn"));
    }
    tutorialFirstRun = false;
  }

  function bindTutorialControls() {
    $("tutorialPrev").onclick = () => {
      tutorialStepIndex = Math.max(0, tutorialStepIndex - 1);
      renderTutorialStep();
    };
    $("tutorialNext").onclick = () => {
      if (tutorialStepIndex >= TUTORIAL_STEPS.length - 1) {
        if (tutorialFirstRun) closeTutorialOverlay({ markSeen: true, showDifficulty: true });
        else closeTutorialOverlay({ markSeen: true });
        return;
      }
      tutorialStepIndex++;
      renderTutorialStep();
    };
    $("tutorialClose").onclick = () => closeTutorialOverlay({ markSeen: true, showDifficulty: tutorialFirstRun });
    if ($("tutorialBtn")) $("tutorialBtn").onclick = () => openTutorialOverlay({ firstRun: false });
  }

  // 第一次打開直接進第 1 關，怪已經在路上；主城等第一場打完才第一次出現。
  let firstRun = false;
  (function chooseOpening() {
    bindTutorialControls();
    const m = loadMeta(), hasSave = [m.games, m.bestWave, m.gachaCount, m.totalKills, m.soulCrystal].some(n => (n || 0) > 0);
    let seen = false;
    try { seen = localStorage.getItem("td_tutorial_seen") === "1"; } catch {}
    firstRun = !seen && !hasSave;
    if (!firstRun) showExclusiveR71Modal("diffOverlay");
  })();

  // R64：手機只保留抽屜入口；展開一個抽屜時自動收起其他抽屜。
  const panelDrawers = [...document.querySelectorAll(".panel-drawer")];
  panelDrawers.forEach((drawer) => { drawer.open = false; });
  panelDrawers.forEach((drawer) => {
    drawer.addEventListener("toggle", () => {
      if (drawer.open) lastOpenedDrawer = drawer;
      if (drawer.open) {
        panelDrawers.forEach((other) => { if (other !== drawer) other.open = false; });
      }
      requestAnimationFrame(() => {
        syncR71ModalState();
        refreshUI();
      });
    });
  });

  renderRoster();
  function safeToSync() {
    const st=TD.state();
    return !st.saveBlocked && !st.awaitingRevive && (st.over || (!st.wave && !st.towers.length && !st.heroes.length))
      && !isShown("gachaOverlay") && !isShown("mapLoadingOverlay") && !journey?.isAuto();
  }
  window.TDLocalSync?.mount({
    getBundle:()=>buildSaveBundle(true),
    applyBundle:bundle=>{
      if(!safeToSync() || !bundle?.meta || !Array.isArray(bundle.heroes)) return false;
      const saved=importSaveCode(encodeSaveBundle({...bundle,kind:SAVE_KIND}),{skipReload:true,syncImport:true});
      if(saved.ok){refreshUI();journey?.syncBalance?.();window.TDHome?.refresh();}
      return saved.ok;
    },
    isSafe:safeToSync,
  });
  journey?.mount({
    loadMeta, saveMeta, refresh: refreshUI, owned:()=>[...ownedHeroes],
    updateWallet(){
      TD.playSfx("reward");
      const meta=loadMeta(), cost=gachaCostNow(meta);
      const cta=$("deathCtaBtn");
      if (meta.soulCrystal >= cost) {
        cta.textContent=cost?`抽英雄（${cost} 魂晶）`:"立即抽英雄（免費）";
        cta.onclick=()=>doGacha({doneLabel:"帶英雄再開局",onDone:restartRun});
      } else cta.textContent="再守幾波就能抽（差 "+(cost-meta.soulCrystal)+" 顆）";
      const line=$("metaResult").querySelector(".settled-souls");
      if(line)line.textContent="這局守波拿到 "+(TD.state().runSoulEarned||0)+" 魂晶（現在有 "+meta.soulCrystal+"）";
    },
    blocked:()=>isBlockingOverlayOpen() || mobileDrawerOpen() || !!document.querySelector("dialog[open]"),
    deploy:id=>!deployedThisGame.has(id) && deployHeroFromRoster(id, heroProgressFor(id,loadMeta())),
    openRun:(map, options)=>{
      if(isShown("tutorial")) closeTutorialOverlay({markSeen:true});
      if(isShown("settingsOverlay")) closeSettingsOverlay();
      $("overlay").classList.remove("show");
      setRunMode(options.stageId ? "expedition" : "classic");
      beginR72MapRun(map, options);
    },
    preview:id=>painted(id,"card"),
    previewHero:id=>TD.config.HEROES[id]?.portrait,
    syncPauseButton,
  });
  window.TDHome?.mount({
    loadMeta, owned:()=>[...ownedHeroes], detail:openHeroDetail,
    preview:id=>painted(id,"card"),
    vista,
    guard:()=>"assets/stage/hero/guanyu.webp",
    play:id=>{markRefundSeen();journey?.start(id);},
    noted:markRefundSeen, board:openProgressOverlay, codex:openCodexOverlay,
    guide:()=>openTutorialOverlay({firstRun:true}),
    settings:()=>{returnFromHomeSettings=true;openSettingsOverlay();},
    summon:()=>doGacha({fromHome:true,onDone:()=>window.TDHome.refresh()}),
    endless:(map,difficulty,auto,twelve)=>{
      TD.setDifficulty(difficulty);
      try { localStorage.setItem("td_difficulty", difficulty); } catch {}
      setRunMode(twelve?"expedition":"classic");
      beginR72MapRun(map,{auto});
    }
  });
  // 飾品退石的通知看過一次就收起來，順便把退好的存檔寫回去。
  function markRefundSeen() {
    const m=loadMeta();
    if (!m.progression?.accessoryRefund || m.progression.accessoryRefundSeen) return;
    m.progression.accessoryRefundSeen=true;
    saveMeta(m);
  }
  if (firstRun) {
    TD.setDifficulty("normal");
    journey?.start(1);
    TD.beginFirstWave();
    markTutorialSeen();
  }
  refreshUI();
  syncR71ModalState();
  if (!drainedIntroCount) pushLog("先蓋塔，再抽英雄上場，一起顧好女神！火克冰、冰克雷、雷克火。");
})();
