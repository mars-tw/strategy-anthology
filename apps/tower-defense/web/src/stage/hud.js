/* 戰鬥介面：整個螢幕都是戰場，只留最上一條和最下一排，要用才出現。只呼叫 window.TD 的公開介面，不碰規則。 */
(function () {
  "use strict";
  const UI = "assets/stage/ui/", IC = "assets/items/r93/", G = window.TDStage, st = G.st, el = document.documentElement, $ = (q, r = root) => r.querySelector(q), by = id => document.getElementById(id);
  const ORDER = ["arrow", "cannon", "frost", "tesla", "poison", "sniper", "arcane", "mortar", "support", "beacon"], SK = ["meteor", "freeze", "thunder", "judgment", "sealarray"];
  const KIND = { arrow: "單體", cannon: "範圍", frost: "緩速", tesla: "連鎖", poison: "持續傷害", sniper: "遠距", arcane: "易傷", mortar: "大範圍", support: "加傷害", beacon: "讓怪變慢" }, NAME = { meteor: "隕石", freeze: "冰封", thunder: "雷暴", judgment: "裁決", sealarray: "封魔" };
  let root, S, last = 0, drag = null, sheetKey = "", banner = null, waveNo = -1, sell = null, held = false, leave = false, sellT = 0;
  const TD = () => window.TD, tier = lv => window.TDStageArt.tier(lv), pic = (id, lv) => `${UI}t_${id}${tier(lv)}.webp`;
  const sound = k => window.TDSound && window.TDSound.play(k);
  let plan=false, actor=null, aiming=false, chooser=null, run=null;
  const tactics=window.TDTactics;
  function orderHero(h) {
    if(!h)return;
    TD().cancelSelect();
    actor=h; aiming=false;
    paint();
  }
  function commandAt(point){
    const h=actor;
    if(!h)return;
    if(st.ult || !point || !TD().castHero(h.uid,point.x,point.y)){
      tip(st.ult?"等隕石落地再放":"點怪群中央，沒打到不扣冷卻");
      return;
    }
    actor=null; aiming=false; paint();
  }
  function startPlanning(){
    plan=true; actor=chooser=null; held=true;
    TD().cancelSelect(); TD().setPaused(true); paint();
  }
  function bindTactics(){
    $(".s-resume").onclick=()=>pause(false);
    $(".s-command").onclick=e=>{
      const key=e.target.closest("[data-order]")?.dataset.order;
      if(!key || !actor)return;
      if(key==="aim"){aiming=true;paint();return;}
      if(key==="fire")return commandAt(crowd(tactics.command(actor).radius));
      if(key==="guard"){
        TD().selectHeroGuard(actor.uid);tip("點一下駐守位置");
      }
      aiming=false;actor=null;paint();
    };
    $(".s-paths").onclick=e=>{
      const b=e.target.closest("button");
      if(!b || !chooser)return;
      const t=chooser;
      if(b.dataset.route && S.selectedTower===t){
        if(!TD().upgradeSelected(b.dataset.route)){
          tip("還差 "+Math.max(0,TD().upgradeCost(t)-S.gold)+" 金");return;
        }
        sound("holy");
      }
      chooser=null;sheetKey="";paint();
    };
    $(".s-gift").onclick=e=>{
      const b=e.target.closest("[data-gift]");
      if(!b || b.disabled)return;
      if(TD().chooseGift(b.dataset.gift,Number(b.dataset.wave))){
        tip("選了"+b.querySelector("b").textContent+"，這局都有效");
        paint();
      }
    };
  }
  function paintTactics(modal){
    const T=TD();
    if(run!==S){run=S;plan=aiming=false;actor=chooser=null;sheetKey="";}
    if(!S.paused)plan=false;
    if(chooser && (chooser!==S.selectedTower || chooser.route))chooser=null;
    if(actor && (S.selectedTower || S.selectedTowerType || S.selectedGoddess || S.over || !S.heroes.includes(actor)))actor=null;
    if(!actor)aiming=false;
    const terrain=$(".s-terrain"),msg=window.TDTerrain?.status(S);
    set(terrain,"text",msg||"");
    terrain.hidden=!msg || !!by("journeyToast") && !by("journeyToast").hidden || plan || S.over || modal || !!S.gift || root.classList.contains("L") && !$(".s-guide").hidden;
    if(S.paused)set($(".s-terrain-help"),"text",window.TDTerrain?.tip(S)||"");
    $(".s-resume").hidden=!plan || modal || S.over;
    root.classList.toggle("planning",plan);
    const paths=$(".s-paths");
    paths.hidden=!chooser || modal || S.over;
    if(chooser && paths._tower!==chooser){
      paths._tower=chooser;
      const c=chooser;
      paths.innerHTML='<header>選擇改建路線　'+T.upgradeCost(c)+' 金<button aria-label="取消改建">取消</button></header><div>'+
        tactics.options(c.type).map(o=>'<button data-route="'+o.key+'"><img alt="" src="'+tactics.sprite(c.type,o.key,2)+'"><b>'+o.title+'</b><small>'+o.detail+'</small></button>').join("")+
        '</div><p>改建後不能換路線。升到 6 級就能使出「'+window.TDSignatures.info(c).title+'」。</p>';
    }
    const cmd=$(".s-command");
    cmd.hidden=!actor || modal;
    if(actor){
      const a=tactics.command(actor),cool=Math.max(0,Math.ceil((actor.skillReady||0)-S.clock));
      const info=S.paused?"暫停佈陣中":S.betweenWaves?"開戰後能用":T.isSkillLocked()?"這波禁招":cool?"再等 "+cool+" 秒":actor.stagger?"正在起身":actor.command?"出招中":"";
      const k=[actor.uid,aiming,info].join();
      if(k!==cmd._key){
        cmd._key=k;
        const dis=info?" disabled":"";
        cmd.innerHTML=aiming?'<b>'+a.title+'　點要打的位置</b><button data-order="close">取消</button>':
          '<b>'+(actor.guest?"助陣 · ":"")+T.config.HEROES[actor.id].name+' · '+a.title+'</b><small>'+(info||a.detail)+'</small><div>'+
          '<button data-order="guard">駐守</button><button data-order="aim"'+dis+'>瞄準</button><button data-order="fire"'+dis+'>放絕招</button><button data-order="close">取消</button></div>';
      }
      if(aiming && info){actor=null;aiming=false;cmd.hidden=true;}
    }
    for(const button of root.querySelectorAll("[data-h]")){
      const h=S.heroes.find(q=>q.uid===button.dataset.h);
      if(!h)continue;
      const cd=Math.max(0,Math.ceil((h.skillReady||0)-S.clock));
      const ready=!cd && !h.command && !h.stagger && !S.betweenWaves && !S.paused && !T.isSkillLocked();
      button.classList.toggle("can-cast",ready);
      set(button.querySelector("b"),"text",cd?cd+"秒":ready?"絕招":h.level+"級");
    }
    const gift=$(".s-gift");
    gift.hidden=!S.gift || S.over || S.saveBlocked || modal;
    if(!gift.hidden && gift._id!==S.gift){
      gift._id=S.gift;
      gift.innerHTML='<section><strong>守住第 '+S.wave+' 波</strong><p>每守住 10 波，多拿 2 顆強化石。選一項祝福，這局都有效。</p>'+
        S.gift.map(([key,title,detail,img])=>'<button disabled data-gift="'+key+'" data-wave="'+S.wave+'"><img src="'+IC+img+'.png" alt=""><span><b>'+title+'</b><small>'+detail+'</small></span></button>').join("")+'</section>';
      const buttons=gift.querySelectorAll("button");
      requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(()=>buttons.forEach(b=>b.disabled=false),550)));
    }
  }
  function build() {
    root = document.createElement("div"); root.id = "sHud"; root.innerHTML = `
      <div class="s-fade t"></div><div class="s-fade b"></div>
      <button class="s-god" aria-label="守護女神"><i class="face"></i><i class="ring"></i><span class="hp"><b></b><em></em></span></button>
      <div class="s-gold"><i></i><b>0</b></div>
      <button class="s-wave" aria-label="看下一波情報"><span class="n"></span><span class="s"></span><i class="p"><u></u></i></button>
      <button class="s-pause" aria-label="暫停"><i></i></button>
      <div class="s-boss" hidden>
        <div class="s-boss-title"><b></b><span></span><strong></strong></div>
        <i class="s-hp-meter"><u></u><span></span></i>
        <div class="s-cast"><span></span><time></time></div>
        <i class="s-cast-meter"><u></u></i>
      </div>
      <div class="s-terrain" hidden></div><button class="s-resume" hidden>佈陣中 · 繼續打</button>
      <div class="s-heroes"></div>
      <div class="s-paths" hidden role="group" aria-label="改建防禦塔"></div>
      <div class="s-command" hidden></div>
      <div class="s-gift" hidden role="dialog" aria-modal="true" aria-label="挑一項祝福"></div>
      <div class="s-side"><button class="spd" aria-label="速度"><b>1×</b></button><button class="aut" aria-label="全自動"><b>自動</b></button></div>
      <div class="s-foot"><div class="s-skills">${SK.map(k => `<button class="sk" data-sk="${k}" aria-label="${NAME[k]}"><i class="ic ic-${k}"></i><i class="ring"></i><em></em><span>${NAME[k]}</span></button>`).join("")}</div><button class="s-start"><b></b><small></small></button>
      <div class="s-cards" role="toolbar" aria-label="可以蓋的塔">${ORDER.map(k => { const d = TD().config.TOWERS[k]; return `<button class="card" data-tw="${k}" aria-label="${d.name}，${KIND[k]}，${d.cost} 金"><i class="fr"></i><i class="pic" style="background-image:url(${pic(k, 1)})"></i><span class="nm">${d.name}</span><span class="ct"><i></i><b>${d.cost}</b></span></button>`; }).join("")}</div></div>
      <div class="s-sheet" hidden></div><div class="s-ok" hidden><div class="build-balance"><b></b><small></small></div><button class="no">取消</button><button class="yes">確認建造</button></div>
      <div class="s-entrance" hidden><img alt=""><div><span>首領現身</span><b></b><small></small></div></div><div class="s-banner"><b></b><span></span></div><div class="s-ultname"><b>隕石術</b></div><div class="s-guide" role="status" hidden></div><div class="s-tip" role="status" aria-live="polite"></div>
      <div class="s-paused" hidden role="dialog" aria-label="暫停"><b>暫停</b><small class="s-terrain-help"></small><section><button data-p="plan">暫停佈陣</button><button data-p="go" class="main">繼續打</button></section><div><button data-p="hero"><img src="${IC}heroes.png" alt="">英雄</button><button data-p="intel"><img src="${IC}spyglass.png" alt="">戰況</button><button data-p="help"><img src="${IC}signpost.png" alt="">怎麼玩</button><button data-p="set"><img src="${IC}settings.png" alt="">設定</button></div><button data-p="leave" class="leave">結束這局，回主城</button><p></p></div>`;
    document.body.append(root); const side = document.querySelector("aside.panel"); if (side) document.body.append(side); bind(); bindTactics();
  }
  const tip = t => { const e = $(".s-tip"); e.onanimationend=()=>{ e.classList.remove("on");root.classList.remove("show-tip"); };root.classList.add("show-tip"); e.textContent = t; e.classList.remove("on"); void e.offsetWidth; e.classList.add("on"); };
  const alive = e => !e._dead && !e._leaked;
  function crowd(r) { let b = null, n = 0; for (const e of S.enemies) { if (!alive(e)) continue; let c = 0, x = 0, y = 0; for (const o of S.enemies) if (alive(o) && Math.hypot(o.x - e.x, o.y - e.y) <= r * .8) { c += o.boss ? 4 : 1; x += o.x * (o.boss ? 4 : 1); y += o.y * (o.boss ? 4 : 1); } const v = c + e.walkDist / 1e4; if (v > n) { n = v; b = { x: x / c, y: y / c }; } } return b; }
  function useSkill(id, p) { if (S.paused || S.gift) return tip("繼續打才能放招"); const T = TD(), sk = T.config.SKILLS[id]; if (S.betweenWaves) return tip("等牠們來了再放"); if (T.isSkillLocked()) return tip("這波不能放技能"); if (S.skillCooldowns[id] > 0) return tip(`還要 ${Math.ceil(S.skillCooldowns[id])} 秒`); const at = p || (sk.radius > 200 ? { x: 480, y: 320 } : id==="sealarray" && S.enemies.find(e=>alive(e) && e.boss && e.castShow>0) || crowd(sk.radius)); if (!at) return tip("現在沒有怪可以打"); G.castSkill(id, at.x, at.y); paint(); }
  // Offer a legal arrow-tower site once per first battle. A preview cannot charge gold.
  const openingShown = new WeakSet();
  function firstPlacement(){
    if(!S.waitFirstTower || S.stageId!==1 || !st.ready || !st.view || !S.mapDef?.buildPads?.length ||
       openingShown.has(S) || by("mhRoot") || S.paused || S.over || S.towers.length || window.TDJourney?.isAuto())return;
    openingShown.add(S);
    if(S.selectedTowerType || S.selectedTower || S.pendingHero || S.selectedGoddess || drag || st.ghost)return;
    const T=TD();
    if(S.gold<T.config.TOWERS.arrow.cost)return;
    const choices=S.mapDef.buildPads.map(c=>{
      const at=G.screenOf(c.x,c.y,0);
      return {c,at,d:Math.hypot(at.x-innerWidth*.48,at.y-innerHeight*.42)};
    }).filter(({at})=>at.x>105&&at.x<innerWidth-105&&at.y>95&&at.y<innerHeight-204).sort((a,b)=>a.d-b.d);
    const best=choices.find(({c})=>T.buildOptionsAt(c.x,c.y).includes("arrow"));
    if(!best)return;
    T.selectTower("arrow");
    const preview=T.buildPreviewAt(best.c.x,best.c.y);
    if(preview.ok)st.ghost={...cell(preview),recommended:true};
  }
  // A real next-wave plan drives the hint and the suggested position on the existing tower card.
  let forecast=null, waveBrief=null;
  const buildReceipt=new WeakMap();
  function planWave(T){
    if(S.wave<1||S.paused||plan||S.gift||S.over||S.selectedTowerType||S.selectedTower||S.pendingHero||
       S.selectedGoddess||S.awaitingRevive||drag||by("mhRoot")||window.TDJourney?.isAuto())return null;
    if(buildReceipt.get(S)?.wave===S.wave)return null;
    const key=[S.wave,S.gold,S.towers.map(t=>t.order+":"+t.level+":"+t.route).join(","),innerWidth,innerHeight].join("/");
    if(waveBrief?.state===S&&waveBrief.key===key)return waveBrief;
    const wave=T.previewNextWave();
    const crowd=wave.enemyTypes[0];
    const foe=crowd&&T.config.ENEMIES[crowd.type]?.name;
    const label=wave.isBoss?"首領來襲":foe?foe+" × "+crowd.count:"下一波 "+wave.count+" 隻";
    const candidates=[];
    const visible=c=>{
      const pos=G.screenOf(c.x,c.y,0);
      return pos.x>95&&pos.x<innerWidth-95&&pos.y>98&&pos.y<innerHeight-196;
    };
    const add=(type,site)=>{
      if(!ORDER.includes(type)||T.config.TOWERS[type].cost>S.gold||!visible(site))return;
      if(T.buildOptionsAt(site.x,site.y).includes(type))candidates.push({type,site:cell(site)});
    };
    for(const a of wave.advisor||[])if(a.kind==="build")add(a.towerId,a);
    // A sold tower or a terrain hazard can invalidate the advisor. Stick to legal, reachable pads.
    if(!candidates.length)for(const r of wave.recommendations||[]){
      for(const pad of S.mapDef.buildPads||[])if(!candidates.length)add(r.id,pad);
      if(candidates.length)break;
    }
    const proposal=candidates[0]||null;
    if(proposal){
      const card=root.querySelector('[data-tw="'+proposal.type+'"]');
      if(card&&card.parentElement.scrollWidth>card.parentElement.clientWidth){
        const deck=card.parentElement;
        deck.scrollLeft=Math.max(0,card.offsetLeft-(deck.clientWidth-card.offsetWidth)*.5);
      }
    }
    waveBrief={state:S,key,wave,label,proposal};
    return waveBrief;
  }
  function pick(id) { const T = TD();
    if(forecast?.proposal?.type===id && forecast.state===S && S.betweenWaves && !S.selectedTowerType){
      const site=forecast.proposal.site;
      T.selectTower(id);
      if(T.buildPreviewAt(site.x,site.y).ok){
        st.ghost={...site,waveChoice:true};
        return paint();
      }
      tip("點發亮的地，選個塔位");return paint();
    }
    if(st.ghost?.recommended && S.selectedTowerType===id){st.ghost=null;tip("點發亮的地，選個塔位");return paint();}
    st.ghost = null; if (S.selectedTowerType === id) { T.cancelSelect(); return paint(); } T.selectTower(id); const c = T.config.TOWERS[id].cost; tip(S.gold < c ? `還差 ${c - S.gold} 金` : "點發亮的地，或直接拖過去"); paint(); }
  const cell = p => { const cx = Math.floor(p.x / 48), cy = Math.floor(p.y / 48); return { cx, cy, x: cx * 48 + 24, y: cy * 48 + 24 }; };
  const nearCell = p => { const c = cell(p), T = TD(), ok = q => { const r = T.buildPreviewAt(q.x, q.y); return r.ok || r.shortfall > 0; }; if (ok(c)) return c; let b = c, d = 34; for (const q of S.map.buildCells) { const k = Math.hypot(q.x - p.x, q.y - p.y); if (k < d && ok(q)) { d = k; b = { cx: q.cx, cy: q.cy, x: q.x, y: q.y }; } } return b; }; // 手指偏一點也算
  // Reuse operation evaluation on a projected tower list, never changing claims or paying on preview.
  function buildQuote(T,g,preview) {
    const price=preview.cost, held=Math.round(S.gold);
    if (!preview.ok) {
      return {line:preview.reason,change:preview.shortfall > 0 ? "現有 "+held+" 金，還差 "+preview.shortfall+" 金" : ""};
    }
    const ops=window.TDOperations;
    let earned=0;
    if(ops && S.operations && !S.operationSaveErrorLogged){
      const ctx={...S,difficultyId:T.getDifficulty().id};
      const extra={type:S.selectedTowerType,cx:g.cx,cy:g.cy,x:g.x,y:g.y,level:1,order:S.towerSeq};
      const before=ops.evaluateOperations(S.operations,ctx);
      const after=ops.evaluateOperations(S.operations,{...ctx,gold:S.gold-price,towers:S.towers.concat(extra),towersBuilt:(S.towersBuilt||0)+1});
      earned=after.awards.filter(a=>!before.awards.some(old=>old.id===a.id)).reduce((sum,a)=>sum+a.gold,0);
    }
    const line="現有 "+held+" 金，建造扣 "+price+" 金";
    const change=(earned?"戰術獎勵 +"+earned+" 金，":"")+"預計剩 "+(held-price+earned)+" 金";
    return {line,change};
  }
  function place() {
    const T=TD(), g=st.ghost, id=S.selectedTowerType;
    if(!g||!id)return;
    const p=T.buildPreviewAt(g.x,g.y);
    if(!p.ok)return tip(p.reason);
    const paidBefore=S.runOperationGoldEarned||0;
    if(T.buildTowerAt(id,g.x,g.y)){
      st.ghost=null;
      T.cancelSelect();
      const bonus=(S.runOperationGoldEarned||0)-paidBefore;
      const receipt="已扣 "+p.cost+" 金"+(bonus>0?"，任務 +"+bonus+" 金":"")+"，剩 "+Math.round(S.gold)+" 金";
      if(S.betweenWaves)buildReceipt.set(S,{wave:S.wave,text:receipt});
      tip(receipt);
    }
    paint();
  }
  function tap(e) {
    const T = TD(), p = G.toWorld(e.clientX, e.clientY); if (S.gift) return; if (actor && aiming) return commandAt(p); if (actor || chooser) {actor=chooser=null; return paint();} if (S.selectedTowerType) { const c = nearCell(p); if (st.ghost && st.ghost.cx === c.cx && st.ghost.cy === c.cy) {
      const current = T.buildPreviewAt(c.x,c.y);
      if (!current.ok) return tip(current.reason);
      if (S.waitFirstTower || st.ghost.recommended || st.ghost.waveChoice) return tip("這是預覽。按確認建造才扣金幣。");
      return place();
    } const q = T.buildPreviewAt(c.x, c.y); if (!q.ok && !q.shortfall) { st.ghost = null; tip(q.reason); } else st.ghost = c; return paint(); }
    if (S.pendingHero) { const id = S.heroes.find(h => h.uid === S.pendingHero)?.id, r = T.setHeroGuard(S.pendingHero, p.x, p.y); tip(r === "off" ? "不用守了，自己去找怪打" : r ? `${T.config.HEROES[id].name}守在這裡` : "這裡站不了人"); return paint(); }
    let b = null, d = 40; const hit = (x, y, h) => { const q = G.screenOf(x, y, h); return Math.hypot(q.x - e.clientX, q.y - e.clientY); }; for (const t of S.towers) { const k = Math.min(hit(t.x, t.y, .3), hit(t.x, t.y, 1.4)); if (k < d) { d = k; b = t; } } const g = Math.min(hit(S.goddess.x, S.goddess.y, .5), hit(S.goddess.x, S.goddess.y, 1.8)); let h = null; for (const q of S.heroes) { const k = Math.min(hit(q.x, q.y, .3), hit(q.x, q.y, 1.2)); if (k < d && k < 30) { d = k; h = q; } }
    if (h && !(b && d > 26)) { T.selectHeroGuard(h.uid); tip("點一下駐守位置"); return paint(); } if (b && d <= g) T.inspectTower(b.order); else if (g < 46) T.selectGoddess(); else T.cancelSelect(); paint();
  }
  function field(cv) {
    let down = null, two = null; const pts = new Map(), gap = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); };
    cv.addEventListener("pointerdown", e => { pts.set(e.pointerId, e); if (!down) down = { x: e.clientX, y: e.clientY, px: st.pan.x, py: st.pan.y, m: false }; if (pts.size === 2) two = { d: gap(), z: st.pan.z }; });
    cv.addEventListener("pointermove", e => { if (!pts.has(e.pointerId) || !down) return; pts.set(e.pointerId, e); if (two && pts.size === 2) { st.pan.z = Math.max(1, Math.min(2, two.z * gap() / two.d)); down.m = true; return G.frameCam(); } const dx = e.clientX - down.x, dy = e.clientY - down.y; if (down.m || Math.hypot(dx, dy) > 12) { down.m = true; if (st.pan.z > 1.02) { const k = st.dpr / st.cam.bz; st.pan.x = down.px - dx * k; st.pan.y = down.py - dy * k; G.frameCam(); } } });
    const up = e => { if (!pts.delete(e.pointerId)) return; if (pts.size < 2) two = null; if (down && !down.m && e.type === "pointerup") tap(e); if (!pts.size) down = null; }; cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  }
  const drawer = k => { const d = document.querySelector("." + k + "-drawer"); if (!d) return; d.open = true; paint(); };
  function bind() {
    const T = TD(); field(st.R.cv); G.onswap = field; const cards = $(".s-cards");
    root.addEventListener("pointerdown", e => { const c = e.target.closest("[data-tw]"), k = e.target.closest("[data-sk]"), b = c || k; if (!b) return; drag = { id: c ? c.dataset.tw : k.dataset.sk, tw: !!c, x: e.clientX, y: e.clientY, sl: cards.scrollLeft, m: 0, pid: e.pointerId, el: b }; b.setPointerCapture(e.pointerId); b.classList.add("press"); });
    root.addEventListener("pointermove", e => {
      if (!drag || e.pointerId !== drag.pid) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.m && Math.hypot(dx, dy) > 12) { drag.m = drag.tw && Math.abs(dx) > -dy * 1.1 && cards.scrollWidth > cards.clientWidth + 4 ? 2 : 1; if (drag.m === 1) { if (drag.tw) { if (S.selectedTowerType !== drag.id) T.selectTower(drag.id); } else if (S.skillCooldowns[drag.id] > 0 || S.betweenWaves || T.isSkillLocked()) drag.m = 3; } }
      if (drag.m === 2) cards.scrollLeft = drag.sl - dx; else if (drag.m === 1) { const p = G.toWorld(e.clientX, e.clientY - (e.pointerType === "mouse" ? 0 : 52)); if (drag.tw) st.ghost = nearCell(p); else st.aim = { x: p.x, y: p.y, r: Math.min(220, T.config.SKILLS[drag.id].radius) }; } });
    const end = e => { if (!drag || e.pointerId !== drag.pid) return; const d = drag; drag = null; d.el.classList.remove("press"); const aim = st.aim; st.aim = null; if (e.type === "pointercancel" || d.m > 1) {
        if (d.tw && d.m === 1) { st.ghost = null; T.cancelSelect(); }
        return paint();
      } if (!d.m) return d.tw ? pick(d.id) : useSkill(d.id); const back = e.clientY > $(".s-cards").getBoundingClientRect().top; if (d.tw) { const g = st.ghost, q = g && T.buildPreviewAt(g.x, g.y); if (!back && q && (q.ok || q.shortfall > 0)) {
        if (q.ok && !S.waitFirstTower) place();
      } else { st.ghost = null; T.cancelSelect(); if (q && !back) tip(q.reason); } } else if (back) tip("先不放"); else if (aim) useSkill(d.id, aim); paint(); }; root.addEventListener("pointerup", end); root.addEventListener("pointercancel", end);
    $(".s-start").onclick = () => { const b = by("startBtn"); if (b.disabled) tip(b.textContent); else b.click(); T.cancelSelect(); paint(); }; $(".spd").onclick = () => { by(S.speed === 2 ? "speed1" : "speed2").click(); paint(); }; $(".aut").onclick = () => { by("autoBattle").click(); paint(); }; $(".s-pause").onclick = () => pause(true); $(".s-wave").onclick = () => drawer("intel"); $(".s-god").onclick = () => { S.selectedGoddess ? T.cancelSelect() : T.selectGoddess(); paint(); }; $(".s-ok .yes").onclick = place; $(".s-ok .no").onclick = () => { st.ghost = null; T.cancelSelect(); paint(); };
    $(".s-heroes").onclick = e => { const b = e.target.closest("[data-h]"); if (!b) return; if (b.dataset.h === "+") return drawer("hero"); if(actor?.uid===b.dataset.h){actor=null;aiming=false;}else orderHero(S.heroes.find(h=>h.uid===b.dataset.h)); paint(); };
    $(".s-sheet").onclick = e => { const b = e.target.closest("[data-a]"); if (!b) return; const a = b.dataset.a, w = S.selectedTower; if (a==="up" && w && !w.route){chooser=w;return paint();} if (a === "up") T.upgradeSelected(); else if (a === "sell") { if (sell !== w && (w.level >= 3 || refund(w) >= 90)) { sell = w; b.textContent = `真的拆？拿回 ${refund(w)}`; clearTimeout(sellT); sellT = setTimeout(() => { sell = null; sheetKey = ""; }, 2500); return; } sell = null; T.sellSelected(); } else if (a === "god") T.upgradeGoddess(); else if (a === "pri") { const o = Object.keys(T.TOWER_PRIORITIES); T.setTowerPriority(w, o[(o.indexOf(T.getTowerPriority(w)) + 1) % o.length]); } else T.cancelSelect(); sheetKey = ""; paint(); };
    $(".s-paused").onclick = e => { const b = e.target.closest("[data-p]"); if (!b) return; const p = b.dataset.p; if(p==="plan")return startPlanning(); if (p === "go") return pause(false); if (p === "leave") { if (!leave) { leave = true; b.textContent = "真的要結束"; $(".s-paused p").textContent = "這局的塔和金幣會清掉，守完的波數和魂晶都留著。"; return; } pause(false, true); return by("mainMenuBtn").click(); } if (p === "hero" || p === "intel") return drawer(p); if (p === "help") return by("tutorialBtn").click(); by("settingsBtn").click(); };
  }
  function pause(on, keep) { plan=aiming=false;actor=chooser=null;st.ghost=null;TD().cancelSelect(); held = on; leave = false; $(".leave").textContent = "結束這局，回主城"; $(".s-paused p").textContent = ""; TD().setPaused(on); if (!keep) paint(); }
  const refund = w => Math.round(TD().config.TOWERS[w.type].cost * .6 * w.level);
  const set = (e, k, v) => { if (!e || e["_" + k] === v) return; e["_" + k] = v; if (k === "text") e.textContent = v; else if (k === "hidden") e.hidden = v; else e.style.setProperty(k, v); };
  function sheet() {
    const T = TD(), w = S.selectedTower, g = S.selectedGoddess, e = $(".s-sheet"); set(e, "hidden", !(w || g)); if (!w && !g) { sheetKey = ""; sell = null; return; } if (sell && sell === w) return; sell = null; const C = T.config, cost = w ? T.upgradeCost(w) : T.goddessUpgradeCost(), k = w ? [w.order, w.level, S.gold >= cost, T.getTowerPriority(w), Math.round(T.effectiveTowerDamage(w)), T.getTowerBuff(w)].join() : ["g", S.goddess.level, Math.ceil(S.goddess.hp), S.gold >= cost].join(); const special=w && window.TDSignatures.info(w,S.clock);
    const readyLabel=()=>special.remaining>0 ? "再等 "+Math.ceil(special.remaining)+" 秒" : "就緒";
    if (k === sheetKey) {
      if (special?.unlocked && $(".s-sig-time")) set($(".s-sig-time"),"text",readyLabel());
      return;
    }
    sheetKey = k; const go = (a, max) => `<button class="go${!max && S.gold >= cost ? "" : " off"}" data-a="${a}">${max ? "滿級了" : `${w && !w.route?"改建":"升級"}<i></i>${cost}`}</button>`, x = `<button class="x" data-a="x" aria-label="關閉">×</button>`;
    if (w) { const d = C.TOWERS[w.type], buff = T.getTowerBuff(w), n = v => `<u>${v}</u>`, rng = `<span>射程 ${n(Math.round(T.towerStat(w, "range")))}</span>`, stats = d.slowAura ? `<span>怪變慢 ${n(Math.round(T.towerStat(w,"slowAura") * 100) + "%")}</span>${rng}` : d.support ? `<span>旁邊的塔傷害 ${n("+" + Math.round(T.towerStat(w, "buff") * 100) + "%")}</span>${rng}` : `<span>傷害 ${n(Math.round(T.effectiveTowerDamage(w)))}</span>${rng}<span>每秒 ${n((T.towerStat(w, "fireRate") || 0).toFixed(1))} 發</span>${d.poisonDps ? `<span>毒 ${n(T.towerStat(w, "poisonDps").toFixed(0))}／秒</span>` : ""}`; const note = !w.route ? "升到 2 級，選一條改建路線" : w.level===5 ? "下次升級會換成最終型態" : w.route ? tactics.options(w.type,w.level).find(o=>o.key===w.route).detail : buff > 0 ? `聖光加成 +${Math.round(buff * 100)}%` : d.minRange ? "腳邊打不到，旁邊要有別的塔" : d.desc; e.innerHTML = `<i class="pic" style="background-image:url(${tactics.sprite(w.type,w.route,w.level)})"></i><div class="tx"><b>${w.route?tactics.options(w.type,w.level).find(o=>o.key===w.route).title:d.name}<em>${w.level} 級</em></b><p>${stats}</p><small>${note}</small>${special.unlocked?'<div class="s-special"><strong>'+special.title+'</strong> · <span class="s-sig-time">'+readyLabel()+'</span><br>'+special.detail+'</div>':w.level===5?'<div class="s-special">升級後學會「'+special.title+'」</div>':''}</div>${x}<div class="bt">${T.getTowerPriority(w) ? `<button data-a="pri">先打：${T.TOWER_PRIORITIES[T.getTowerPriority(w)]}</button>` : ""}<button data-a="sell">拆掉 +${refund(w)}</button>${go("up", w.level >= C.UPGRADE.maxLevel)}</div>`; }
    else { const o = S.goddess; e.innerHTML = `<i class="pic face"></i><div class="tx"><b>守護女神<em>${o.level} 級</em></b><p><span>生命 <u>${Math.ceil(o.hp)}</u>／${o.maxHp}</span></p><small>${o.level < C.GODDESS.smiteUnlockLevel ? "升到 2 級，她會自己出手打靠近的怪" : `升級多 ${C.GODDESS.hpPerLevel} 點生命，順便補滿`}</small></div>${x}<div class="bt">${go("god", o.level >= C.GODDESS.maxLevel)}</div>`; }
  }
  function bossPanel(T, boss, ban) {
    const panel=$(".s-boss"), clock=S.clock;
    set(panel,"hidden",!boss);
    root.classList.toggle("has-boss",!!boss);
    let counter=null, marks=[];
    if (boss) {
      const moves=window.TDBossMoves, move=moves?.MOVES[boss.move];
      const health=Math.max(0,Math.min(1,boss.hp/boss.maxHp));
      const shield=boss.shield>0 && boss.maxShield>0 ? Math.min(1,boss.shield/boss.maxShield) : 0;
      set($(".s-boss b"),"text",boss.name);
      set($(".s-boss strong"),"text",Math.ceil(health*100)+"%");
      set($(".s-hp-meter u"),"width",health*100+"%");
      set($(".s-hp-meter span"),"width",shield*100+"%");
      let phase="ready", label=move?.label || "首領", remaining=boss.moveCd || 0, ratio=0;
      if (boss.siege) {
        phase="danger";label="攻擊女神";
        remaining=boss.siege.duration-boss.siege.elapsed;
        ratio=boss.siege.elapsed/boss.siege.duration;
      } else if (boss.castShow>0 && move) {
        phase="danger";remaining=boss.castShow;ratio=1-remaining/boss.castFull;
        marks=moves.targets(boss,{towers:S.towers,power:T.effectiveTowerDamage});
        if (!ban && !(boss.hiddenUntil>clock) && !(boss.mirrorUntil>clock)) {
          counter=["freeze","sealarray"].find(id=>!(S.skillCooldowns[id]>0));
        }
      } else if (boss.interruptedAt!=null && clock-boss.interruptedAt<.92) {
        phase="stopped"; label="已打斷"; remaining=0;
      } else if (boss.frozenUntil>clock) {
        phase="stopped"; label="已定住"; remaining=boss.frozenUntil-clock;
      } else if (shield && boss.shellUntil>clock) {
        phase="ward";label="擊破熔殼";remaining=boss.shellUntil-clock;
      } else if (boss.hiddenUntil>clock) {
        phase="ward";label="化霧中";remaining=boss.hiddenUntil-clock;
      } else if (boss.mirrorUntil>clock) {
        phase="ward";label="反彈技能";remaining=boss.mirrorUntil-clock;
      } else if (boss.gateUntil>clock) {
        phase="ward";label="城門減傷";remaining=boss.gateUntil-clock;
      } else if (boss.dashUntil>clock) {
        phase="ward";label="衝刺中";remaining=boss.dashUntil-clock;
      }
      if(phase==="danger" && counter) label+=" · 可打斷";
      const timer=remaining>0 ? (phase==="danger" ? (Math.ceil(remaining*10)/10).toFixed(1) : String(Math.ceil(remaining)))+"秒" : "";
      if(panel.dataset.phase!==phase)panel.dataset.phase=phase;
      set($(".s-cast span"),"text",label);
      set($(".s-cast time"),"text",timer);
      set($(".s-cast-meter u"),"width",Math.round(Math.max(0,Math.min(1,ratio))*100)+"%");
    }
    st.danger=marks.length ? {boss,marks} : null;
    for(const id of ["freeze","sealarray"]){
      const card=$('[data-sk="'+id+'"]');
      card.classList.toggle("counter",counter===id);
      if(card.dataset.counter !== String(counter===id)) {
        card.dataset.counter=String(counter===id);
        card.setAttribute("aria-label",NAME[id]+(counter===id?"，可打斷首領":""));
      }
    }
  }
  function paint() {
    if (!root) return; const T = TD(); S = T.state(); const j = T.getJuiceSettings(); st.reduced = !!j.reducedEffects; G.setQuality(T.getPerformanceStatus().quality === "low" ? "low" : "high"); const g = S.goddess, p = Math.max(0, g.hp / g.maxHp), ex = S.expedition, fin = ex && S.mode === "expedition" ? ex.finalWave : 0;
    set($(".hp b"), "width", p * 100 + "%"); set($(".hp em"), "text", String(Math.max(0, Math.ceil(g.hp)))); $(".s-god").classList.toggle("low", p < .35); set($(".s-gold b"), "text", String(Math.round(S.gold))); const left = S.enemies.filter(e => !e._dead).length + S.spawnQueue.length, now = S.betweenWaves ? S.wave + 1 : S.wave; set($(".s-wave .n"), "text", fin ? `第 ${Math.min(fin, now)}／${fin} 波` : `第 ${now} 波`); set($(".s-wave .s"), "text", S.betweenWaves ? (S.stageId ? `第 ${S.stageId} 關` : S.mapDef.label) : `剩 ${left} 隻`); set($(".s-wave .p u"), "width", (S.betweenWaves ? 0 : S.waveTotal ? S.waveResolved / S.waveTotal * 100 : 0) + "%");
    set($(".spd b"), "text", (S.speed || 1) + "×"); const auto = by("autoBattle").getAttribute("aria-pressed") === "true"; $(".aut").classList.toggle("on", auto);
    if ($(".aut").getAttribute("aria-pressed") !== String(auto)) {
      $(".aut").setAttribute("aria-pressed",String(auto));
      $(".aut").setAttribute("aria-label",auto?"切回手動":"開啟全自動戰鬥");
      set($(".aut b"),"text",auto?"接管":"自動");
    } const modal = !!document.querySelector("dialog[open],.panel-drawer[open]") || document.body.classList.contains("r71-modal-open"); if (held && !S.paused) held = false; set($(".s-paused"), "hidden", plan || !S.paused || modal || S.awaitingRevive || S.countdown && !held || S.over || !!S.selectedTowerType); el.classList.toggle("stage-modal", modal);
    const bw = S.betweenWaves && !S.over, busy = !!(S.selectedTower || S.selectedGoddess);
    forecast=bw&&!auto&&!modal?planWave(T):null;
    set($(".s-start"), "hidden", !bw || !!S.selectedTowerType || busy || auto || plan || !!S.gift); const ready = T.canStartFirstWave(); $(".s-start").classList.toggle("off", !ready); set($(".s-start b"), "text", ready ? "開戰" : "先蓋一座塔"); if (bw) { const w = forecast?.wave || T.previewNextWave(); set($(".s-start small"), "text", ready ? `${w.event ? w.event.label + " · " : ""}${w.count} 隻${w.isBoss ? " · "+(window.TDBossMoves.BOSSES[T.bossLook(now)]?.name||"首領") : ""}` : "點下面的塔，再點路邊"); } set($(".s-skills"), "hidden", bw || busy || plan || !!S.selectedTowerType); $(".s-foot").classList.toggle("busy", busy);
    for (const c of root.querySelectorAll(".card")) { const k = c.dataset.tw; c.classList.toggle("wave-pick",forecast?.proposal?.type===k); c.classList.toggle("on", S.selectedTowerType === k); c.classList.toggle("off", S.gold < T.config.TOWERS[k].cost); }
    const ban = T.isSkillLocked(); for (const b of root.querySelectorAll(".sk")) { const k = b.dataset.sk, cd = S.skillCooldowns[k] || 0; set(b.querySelector("em"), "text", ban ? "禁" : cd > 0 ? String(Math.ceil(cd)) : ""); b.classList.toggle("wait", cd > 0 || ban); }
    const hs = S.heroes.map(h => h.uid + h.level + (S.pendingHero === h.uid)).join() + bw, hb = $(".s-heroes"); if (hb._k !== hs) { hb._k = hs; hb.innerHTML = S.heroes.map(h => { const d = T.config.HEROES[h.id], f = window.TDLimited?.portrait(h.id, S.growth?.skins?.[h.id]) || d.portrait; return `<button data-h="${h.uid}" class="${S.pendingHero === h.uid ? "on" : ""}" aria-label="${h.guest?"本場助陣，":""}${d.name}，${h.level} 級，點選絕招或駐守"><i class="face" style="background-image:url(${f})"></i><i class="ring"></i><b>${h.level}</b></button>`; }).join("") + (bw ? `<button data-h="+" class="add" aria-label="叫英雄上場"><i class="ring"></i><img src="${IC}heroes.png" alt=""></button>` : ""); }
    const boss = S.enemies.find(e=>e.boss && alive(e) && e.castShow>0) || S.enemies.find(e=>e.boss && alive(e));
    if(boss) set($(".s-boss-title span"),"text",fin ? Math.min(fin,now)+"/"+fin+" 波" : "第 "+now+" 波");
    bossPanel(T,boss,ban);
    if(!modal)firstPlacement();
    guide(); sheet(); paintTactics(modal);
    const ok=$(".s-ok"),gh=st.ghost;
    set(ok,"hidden",!(gh&&S.selectedTowerType&&!drag&&!modal));
    if(!ok.hidden){
      const at=G.screenOf(gh.x,gh.y,0);
      const preview=T.buildPreviewAt(gh.x,gh.y), quote=buildQuote(T,gh,preview);
      set($(".build-balance b"),"text",quote.line);
      set($(".build-balance small"),"text",quote.change);
      set($(".yes"),"text",preview.ok?"確認建造":"無法建造");
      $(".yes").disabled=!preview.ok;
      const half=ok.offsetWidth*.5+8, highest=$(".s-cards").getBoundingClientRect().top-ok.offsetHeight-6;
      set(ok,"left",Math.max(half,Math.min(innerWidth-half,at.x))+"px");
      set(ok,"top",Math.max(0,Math.min(at.y+24,highest))+"px");
    }
    const intro=$(".s-entrance");
    const arriving=st.arrival?.e;
    if (arriving && alive(arriving) && S.enemies.includes(arriving) && !S.paused && !S.over && st.time-st.arrival.at<1.85) {
      if(intro._actor!==arriving) {
        intro._actor=arriving;
        const src=window.TDStageShow.portrait(arriving.look || arriving.id);
        if(src) $("img",intro).src=src;
        $("img",intro).hidden=!src;
        $("b",intro).textContent=arriving.name;
        $("small",intro).textContent=window.TDBossMoves?.MOVES[arriving.move]?.label || "";
        intro.classList.toggle("still",st.reduced);
        intro.classList.toggle("above",G.screenOf(arriving.x,arriving.y).y>innerHeight*.55);
      }
      intro.hidden=false;
    } else intro.hidden=true;
    if(!intro.hidden && S.banner?.boss)banner=S.banner;
    if (S.banner && S.banner !== banner) { banner = S.banner; const e = $(".s-banner"); e.querySelector("b").textContent = banner.text; e.querySelector("span").textContent = banner.subtitle || ""; e.className = "s-banner" + (banner.boss ? " boss" : ""); void e.offsetWidth; e.classList.add("on"); }
    const warn = by("waveWarning"); if (warn && warn.classList.contains("show") && warn._said !== warn.textContent) { warn._said = warn.textContent; tip(warn.textContent); }
  }
  // 第一場：一次一行，做到就消失
  function guide() { const e = $(".s-guide"), first = S.stageId === 1 && !by("mhRoot") && S.guided; if (S.waitFirstTower && !S.guided) S.guided = true; let t = "", k = ""; if (first && !root.classList.contains('has-boss') && !S.over && !S.paused && !S.selectedTower && !S.selectedGoddess && !st.ghost && !window.TDJourney?.isAuto()) { if (S.waitFirstTower) { if (!S.selectedTowerType) { t = S.spawnQueue.length || S.enemies.some(alive) ? "怪來了！點弓箭塔" : "先蓋一座塔，守下一波"; k = "card"; } else t = "點發亮的地"; } else if (S.wave === 1 && !S.betweenWaves && !S.skillCasts && S.enemies.filter(alive).length > 1) { t = S.heroes.some(h=>h.guest) ? "悟空來助陣了！點頭像放絕招" : "怪擠一起就放隕石"; k = S.heroes.some(h=>h.guest) ? "" : "skill"; } else if (S.wave === 1 && S.betweenWaves) t = S.towers.some(w=>!w.route && S.gold>=TD().upgradeCost(w)) ? "點塔選改建路線" : "準備好就按開戰"; }
    if(buildReceipt.get(S)?.wave===S.wave&&S.betweenWaves&&!S.paused&&!S.over&&!S.gift&&!S.selectedTowerType&&!S.selectedTower&&!S.selectedGoddess&&!actor&&!chooser&&!window.TDJourney?.isAuto()){
      t=buildReceipt.get(S).text;k="";
    }
    if(forecast&&!st.ghost&&!actor&&!chooser){
      const next=forecast.proposal;
      t=forecast.label+"　"+(next?"點"+TD().config.TOWERS[next.type].name+"看塔位":"守住現有塔，準備開戰");
      k="";
    }
    set(e, "text", t); set(e, "hidden", !t); root.classList.toggle("g-card", k === "card"); root.classList.toggle("g-skill", k === "skill"); }
  function layout() {
    const w=innerWidth, h=innerHeight, L=w>h*1.05;
    const U=Math.max(.86,Math.min(1.6,L?Math.min(w/844,h/390):Math.min(w/390,h/800)));
    root.classList.toggle("L",L);
    root.classList.toggle("P",!L);
    root.style.setProperty("--u",U+"px");
    st.ui=U;
    const cs=getComputedStyle(root), sa=k=>parseFloat(cs.getPropertyValue("--sa"+k))||0;
    const side=Math.max(44,48*U)+12*U;
    G.setInsets({
      t: (L ? 79 : 97)*U + sa("t"), b: (L ? 96 : 178)*U + sa("b"),
      l: (L ? side : 6*U)+sa("l"), r: (L ? side : 6*U)+sa("r"),
      rail:L?0:side+10*U, railBottom:sa("t")+280*U
    });
  }
  function step(t) { const on = st.ready && !by("mhRoot") && window.TD.state(); if (el.classList.contains("stage-battle") !== !!on) { el.classList.toggle("stage-battle", !!on); if (on) { G.resize(); layout(); } } if (on && t - last > 80) { last = t; paint(); } }
  function loop(t) { requestAnimationFrame(loop); step(t); }
  G.onready = () => { st.hud = { ult(on) { root.classList.toggle("cine", on); if (on) { const e = $(".s-ultname"); e.classList.remove("on"); void e.offsetWidth; e.classList.add("on"); } } }; build(); addEventListener("resize", () => setTimeout(layout, 60)); G.onview = layout; layout(); loop(0); };
  window.TDHud = { get held() { return held; }, paint, step, layout, tip, pause, pick: id => root && pick(id), skill: id => root && useSkill(id) };
  let went = false; const go = () => { if (went) return; went = true; G.boot().catch(e => console.error("戰場載入失敗", e)); }; requestAnimationFrame(() => setTimeout(go, 0)); setTimeout(go, 1200);
})();
