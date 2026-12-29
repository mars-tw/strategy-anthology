/* Hundred-stage campaign screen and battle controls. No automation clicks on shop or ad UI. */
(function (win) {
  "use strict";
  const $ = id => document.getElementById(id);
  const campaign=win.TDCampaign, P=win.TDProgression;
  const names={hero:"英雄",tower:"塔專精",goddess:"女神",talent:"天賦",equipment:"裝備"};
  const loot={expeditionHero:"遠征英雄",expeditionEquipment:"遠征護符",expeditionSkin:"遠征外觀",
    endlessHero:"無盡英雄",endlessEquipment:"無盡長弓",endlessSkin:"無盡外觀"};
  const dialog=$("journey"), prompt=$("journeyPrompt");
  let refreshHeader=()=>{}, selectedParty=null;
  let api, selected=1, chain="once", repeats=3, play="manual", difficulty="normal";
  let session=null, automatic=false, runningId=null, transition=0, frozen=false, showTime=0;
  const progress=()=>P.inspect(api.loadMeta());
  const stage=()=>campaign.getStage(selected);
  const fmt=n=>String(n).padStart(2,"0");
  const canAd=kind=>Boolean(win.TDRewardAds?.available?.(kind));
  const rewardName=id=>P.ITEMS[id]?.name || loot[id] || id;
  // 沒領到要講對原因。只有真的中途關掉，才說廣告沒看完。
  const adNote=status=>({cancel:"廣告沒看完，再看一次",offline:"沒有網路，連上再看",storage:"手機空間不夠，清一點再看",
    limit:"今天領完了，明天再來",earned:"拿到 1 魂晶了"})[status] || "廣告還沒好，等等再試";
  const dayKey=()=>new Date().toDateString();
  function notify(message) {
    const el=$("journeyToast");
    if(!el) return;
    el.textContent=message;
    el.hidden=false;
    clearTimeout(showTime);
    showTime=setTimeout(()=>{el.hidden=true;},3000);
  }
  function stop() {
    session=null;
    clearTimeout(transition);
    setAuto(false);
  }
  function setAuto(active) {
    automatic=!!active;
    const btn=$("autoBattle");
    btn.textContent=automatic ? "接管":"自動";
    btn.setAttribute("aria-pressed",String(automatic));
    btn.setAttribute("aria-label",automatic?"全自動中，切回手動":"開啟全自動戰鬥");
    if(session)session.auto=automatic;
  }
  function activated(options={}) {
    const s=TD.state();
    runningId=s.runId;
    selectedParty=null;
    try {
      const saved=JSON.parse(win.localStorage.getItem("td_auto_party_v1"));
      if(Array.isArray(saved))selectedParty=saved;
    } catch {}
    if(!options.continuation) {
      clearTimeout(transition);
      session={kind:options.chain || "once",left:options.repeats || 1,auto:!!options.auto,played:0,stones:0,souls:0};
    }
    setAuto(options.auto);
    frozen=true;
    $("autoBattle").dataset.run=s.stageId || "";
    // Restart can bypass loading; don't leave a stale modal or suspended autopilot.
    if (!$("mapLoadingOverlay").classList.contains("show")) ready();
  }
  function ready(){frozen=false;}
  function isAuto(){return automatic && runningId===TD.state().runId;}
  function step(){
    const s=TD.state();
    if(!isAuto() || frozen || s.gift || s.over || s.paused || s.saveBlocked || document.hidden || api.blocked()) return;
    const available=s.betweenWaves ? api.owned().filter(id=>TD.config.HEROES[id]) : [];
    const chosen=selectedParty ? [...new Set(selectedParty)].filter(id=>available.includes(id)) : [];
    const allies=(chosen.length?chosen:available).map(id=>({id,deploy:()=>api.deploy(id)}));
    const outcome=win.TDAutoplay.tick(TD,allies);
    if(outcome==="blocked"){
      setAuto(false);api.refresh();notify("自動找不到地方蓋塔了，換你來放。");
    }
  }
  function open(origin, initialView = "stages") {
    if (dialog.open || prompt.open) return;
    const meta=api.loadMeta(),p=P.inspect(meta);
    const next=campaign.stages.find(s=>!p.cleared[s.id]);
    selected=TD.state().stageId || next?.id || 100;
    difficulty=TD.getDifficulty().id;
    chain="once";repeats=3;play="manual";
    const s=TD.state();
    dialog.innerHTML=`<div class="journey-frame">
      <header class="journey-head">
        <div><h2 id="journeyTitle">選關</h2></div>
        <div class="journey-score" id="journeyBalance"></div>
        <button type="button" class="journey-close" aria-label="關閉選關">×</button>
      </header>
      <section class="journey-body" id="journeyStages">
        <div class="journey-grid">
          <div class="journey-map-col">
            <div class="journey-mapbar">
              <button type="button" data-delta="-1" aria-label="上一張地圖">‹</button>
              <select id="journeyMap" aria-label="選地圖">${campaign.maps.map((m,i)=>`<option value="${i}">${fmt(i+1)}　${m.label}</option>`).join("")}</select>
              <button type="button" data-delta="1" aria-label="下一張地圖">›</button>
            </div>
            <button type="button" class="journey-map-art" id="zoomRoute" aria-label="把地圖放大看"><img id="journeyArt" alt=""><span id="journeyMapProgress"></span><span class="zoom-label">完整路線 ⤢</span></button>
            <div id="journeyNumbers" class="journey-numbers" role="group" aria-label="關卡"></div>
          </div>
          <div class="journey-info">
            <div class="journey-goal" aria-live="polite" id="journeyGoal"></div>
            <div class="journey-style level-picks" aria-label="難度" role="group">${Object.values(TD.config.DIFFICULTIES).map((d,i)=>`<button type="button" data-level="${d.id}"><img alt="" src="assets/items/r93/${["leakWard","heroDamage","cannonSplash"][i]}.png">${["普通","嚴酷","煉獄"][i]}</button>`).join("")}</div>
            <div class="journey-style" role="group" aria-label="戰鬥操作"><button data-play="manual" type="button">手動</button><button data-play="auto" type="button">全自動</button></div>
            <div class="journey-style" role="group" aria-label="通關之後"><button data-chain="once" type="button">單關</button><button data-chain="next" type="button">連續闖關</button><button data-chain="repeat" type="button">重刷</button></div>
            <div class="journey-field" id="repeatField" hidden><label for="repeatCount">共打幾次</label><div class="repeat-count"><button type="button" data-count="-1" aria-label="減少次數">−</button><input type="number" min="1" max="99" step="1" inputmode="numeric" id="repeatCount" value="3"><button type="button" data-count="1" aria-label="增加次數">＋</button></div></div>
            <p class="journey-note" id="journeyNote"></p>
          </div>
        </div>
      </section>
      <section class="journey-body" id="growthHost" hidden></section>
      <footer class="journey-foot"><span id="journeyTip"></span><button type="button" id="journeyStart">出戰</button></footer>
    </div>`;
    const syncBalance=refreshHeader=()=>{
      const m=api.loadMeta(), info=P.inspect(m);
      $("journeyBalance").innerHTML=[["waves",info.totalWaves,"累計守波"],["soul",m.soulCrystal,"魂晶"],["stone",info.stones,"強化石"]].map(([key,n,label])=>`<span><img src="assets/items/r93/${key}.png" alt="${label}">${n}</span>`).join("");
    };
    const view=key=>{
      const growth=key==="growth";
      $("journeyTitle").textContent=growth?"養成":"選關";
      $("journeyStages").hidden=growth;
      $("growthHost").hidden=!growth;
      dialog.querySelector(".journey-foot").hidden=growth;
      if(growth)win.TDGrowthPanel?.render($("growthHost"),{...api,refresh:()=>{syncBalance();api.refresh();}});
      else render();
    };
    const render=()=>{
      const t=stage(),m=campaign.getMap(t.mapId);
      const group=campaign.stages.slice((t.mapIndex-1)*10,t.mapIndex*10);
      const done=group.filter(g=>p.cleared[g.id]).length;
      $("journeyMap").value=t.mapIndex-1;
      if($("journeyArt").dataset.map!==m.id){
        $("journeyArt").dataset.map=m.id;
        $("journeyArt").src=api.preview(m.id);
        $("journeyArt").alt=m.label+"防線預覽";
      }
      $("journeyMapProgress").textContent=`已通關　${done} / 10`;
      $("journeyNumbers").innerHTML=group.map(g=>`<button data-stage="${g.id}" type="button" aria-pressed="${g.id===selected}" aria-label="第 ${g.id} 關，${g.finalWave} 波${p.cleared[g.id]?"，已通過":""}"><b>${fmt(g.id)}</b><small>${p.cleared[g.id]?"通關":g.chapterBoss?"首領":g.finalWave+" 波"}</small></button>`).join("");
      $("journeyGoal").innerHTML=`<div class="journey-kicker">第 ${t.id} 關　／　${t.finalWave} 波${t.finale?"　首領 "+t.finale.name:""}</div><h3>${t.objective}</h3><p>${t.phases[t.phases.length-1].tip}</p>`;
      dialog.querySelectorAll("[data-level]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.level===difficulty)));
      if (!p.cleared[t.id] && chain==="repeat") chain="once";
      if (t.id===100 && chain==="next") chain="once";
      dialog.querySelectorAll("[data-play]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.play===play)));
      dialog.querySelectorAll("[data-chain]").forEach(b=>{
        b.disabled=b.dataset.chain==="repeat"&&!p.cleared[t.id] || b.dataset.chain==="next"&&selected===100;
        b.setAttribute("aria-pressed",String(b.dataset.chain===chain));
      });
      $("repeatField").hidden=chain!=="repeat";
      if(t.finale)$("journeyGoal").classList.add("boss-goal");
      else $("journeyGoal").classList.remove("boss-goal");
      $("journeyNote").textContent=chain==="next"?"過關就自動打下一關，輸了就停。":chain==="repeat"?"開一局算一次，復活不另外算。":p.cleared[t.id]?"再打一次，守波數和強化石照樣累積。":"第一次過關多送強化石，過了之後就能重刷。";
      $("journeyTip").textContent="已通過 "+Object.keys(p.cleared).length+" / 100 關";
      $("journeyStart").textContent=`${play==="auto"?"自動":"手動"}出戰　›`;
    };
    dialog.querySelector(".journey-close").onclick=()=>dialog.close();
    dialog.querySelectorAll("[data-delta]").forEach(b=>b.onclick=()=>{
      selected=((stage().mapIndex-1+Number(b.dataset.delta)+10)%10)*10+1;
      render();
    });
    $("journeyNumbers").onclick=e=>{
      const b=e.target.closest("[data-stage]");
      if(!b)return;
      selected=Number(b.dataset.stage);render();
      $("journeyNumbers").querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    };
    $("zoomRoute").onclick=()=>{
      prompt.classList.add("route-detail");
      prompt.innerHTML='<h2 id="journeyPromptTitle"></h2><img alt=""><button type="button">返回選關</button>';
      prompt.querySelector("h2").textContent=stage().mapName+" · 完整路線";
      prompt.querySelector("img").src=$("journeyArt").src;
      prompt.querySelector("img").alt=$("journeyArt").alt;
      prompt.querySelector("button").onclick=()=>prompt.close();
      prompt.onclose=()=>{prompt.classList.remove("route-detail");prompt.onclose=null;};
      prompt.oncancel=null;
      prompt.showModal();
    };
    $("journeyMap").onchange=e=>{selected=Number(e.target.value)*10+1;render();};
    dialog.querySelectorAll("[data-level]").forEach(b=>b.onclick=()=>{difficulty=b.dataset.level;render();});
    dialog.querySelectorAll("[data-play]").forEach(b=>b.onclick=()=>{
      play=b.dataset.play;if(play==="manual")chain="once";render();
    });
    dialog.querySelectorAll("[data-chain]").forEach(b=>b.onclick=()=>{
      chain=b.dataset.chain;if(chain!=="once")play="auto";render();
      if(chain==="repeat")$("repeatField").scrollIntoView({block:"nearest"});
    });
    dialog.querySelectorAll("[data-count]").forEach(b=>b.onclick=()=>{
      $("repeatCount").value=Math.max(1,Math.min(99,Number($("repeatCount").value)+Number(b.dataset.count)));
    });
    $("journeyStart").onclick=()=>{
      if(chain==="repeat" && (!$("repeatCount").value || !$("repeatCount").reportValidity()))return;
      repeats=chain==="repeat"?Number($("repeatCount").value):1;
      dialog.close();
      TD.setDifficulty(difficulty);
      start(selected,{chain,repeats,auto:play==="auto"});
    };
    syncBalance();render();
    dialog.showModal();
    if (["growth","milestones"].includes(initialView)) {
      view("growth");
      if(initialView==="milestones") $("growthHost").querySelector('[data-growth="group-journey"]')?.click();
    }
    $("journeyStages").scrollTop=0;
  }
  function start(stageId,config={}) {
    const t=campaign.getStage(stageId);
    if(!t || (config.chain==="repeat"&&!progress().cleared[stageId]))return false;
    clearTimeout(transition);
    api.openRun(campaign.getMap(t.mapId),{...config,stageId});
    return true;
  }
  function reward(award) {
    const parts=[...award.unlocks.map(k=>"開放"+names[k]),...award.limited.map(rewardName)];
    if(award.stones)parts.push("強化石 +"+award.stones);
    if(award.equipment)parts.push(rewardName(award.equipment));
    if(parts.length && !TD.state().victory)notify(parts.join("　·　"));
  }
  function results(run,meta) {
    const s=TD.state(), stageId=run?.stageId, ledger=s.permanentAwards;
    $("journeyToast").hidden=true;
    $("overlay").classList.toggle("campaign-won",!!(stageId&&run.victory));
    $("overlay").classList.toggle("campaign-result",!!stageId);
    if(stageId && run.victory) $("resultTitle").textContent="第 "+stageId+" 關　守住了";
    $("journeyResults").hidden=!stageId;
    $("nextExpeditionBtn").textContent=stageId?"下一關":"下一座戰場";
    document.querySelectorAll(".journey-earned").forEach(el=>el.remove());
    const line=document.createElement("div");
    line.className="journey-earned";
    const fragments=[];
    if(stageId===100&&run.victory)fragments.push("一百關，全部守完了");
    if(ledger?.firstClear)fragments.push("首次通關");
    if(ledger?.stones)fragments.push("強化石 +"+ledger.stones);
    if(ledger?.talents)fragments.push("天賦 +"+ledger.talents);
    if(ledger)fragments.push(...ledger.drops.map(rewardName),...ledger.limited.map(rewardName));
    const summary=document.createElement("div");
    if(ledger?.unlocks?.length)fragments.push("新開放："+ledger.unlocks.map(k=>names[k]).join("、"));
    summary.textContent=fragments.join("　·　");
    line.append(summary);
    $("metaResult").prepend(line);
    document.getElementById("lossGrowth")?.remove();
    if (!run?.victory) {
      const b=document.createElement("button");
      b.id="lossGrowth"; b.type="button";
      b.textContent="先去強化　·　"+progress().stones+" 石";
      b.onclick=()=>{stop();open("results","growth");};
      line.append(b);
    }
    if(session && run?.runId===runningId) {
      session.played++;session.left--;
      session.souls+=(s.runSoulEarned||0)+(s.runMissionSoulEarned||0)+(s.runOperationSoulEarned||0);
      session.stones+=ledger?.stones || 0;
      if(session.kind!=="once"){
        const total=document.createElement("div");
        total.textContent=`連戰 ${session.played} 場　守波與任務 ${session.souls} 魂晶　${session.stones} 石`;
        line.append(total);
      }
      const following=session.kind==="next" && stageId<100 ? stageId+1 :
        session.kind==="repeat"&&session.left>0 ? stageId : 0;
      if(run.victory && stageId && following && session.auto) {
        const cancel=document.createElement("button");
        cancel.id="stopChain";cancel.type="button";
        cancel.textContent="停止連戰　·　"+(session.kind==="repeat"?"剩 "+session.left+" 場":"即將前往第 "+following+" 關");
        cancel.onclick=()=>{stop();cancel.remove();};
        line.append(cancel);
        const continueAfterPause=()=>{
          if(TD.state()!==s||!session||!cancel.isConnected||!$("overlay").classList.contains("show"))return;
          if(document.hidden||document.querySelector("dialog[open]")){transition=setTimeout(continueAfterPause,800);return;}
          start(following,{continuation:true,auto:true});
        };
        transition=setTimeout(continueAfterPause,3500);
        return;
      }
    }
    stop();
    // 前三關都沒有廣告；過了第三關才出現，而且只在結算頁。
    if(canAd("crystal") && progress().cleared[3]) {
      const btn=document.createElement("button");
      btn.type="button";btn.className="ad-reward";btn.textContent="看廣告 +1 魂晶（一天三次，不看也沒關係）";
      btn.onclick=async()=>{
        btn.disabled=true;
        const outcome=await win.TDRewardAds.watch("crystal",s.runId).catch(()=>"unavailable");
        if(TD.state()!==s || !btn.isConnected)return;
        btn.disabled=outcome==="earned" || outcome==="limit";
        btn.textContent=adNote(outcome);
        if(outcome==="earned")api.updateWallet();
      };
      line.append(btn);
    }
  }

  function retrySave(retry) {
    let again=false;
    prompt.innerHTML='<h2 id="journeyPromptTitle">進度還沒存好</h2><p>看一下手機空間夠不夠。不急，存好了才會開下一波。</p><button type="button">再存一次</button>';
    prompt.querySelector("button").onclick=()=>{again=true;prompt.close();retry();};
    prompt.oncancel=e=>e.preventDefault();
    // 連按兩次 Esc，瀏覽器會不理 preventDefault 直接關掉；不重開就會卡在存檔中。
    prompt.onclose=()=>{if(!again&&!prompt.open)prompt.showModal();};
    if(!prompt.open)prompt.showModal();
  }
  function offerRevive(id){
    if(!canAd("revive") || !navigator.onLine || !progress().cleared[3])return false;
    prompt.innerHTML='<h2 id="journeyPromptTitle" tabindex="-1" autofocus>女神倒下了</h2><p>看完廣告，她會恢復 30% 生命，塔都還在，從這裡接著守。這一局只有一次。</p><button type="button" id="takeRevive">看廣告復活</button><button type="button" id="endJourneyRun">直接結算</button>';
    let pending=false,done=false;
    const finish=earned=>{
      if(done||id!==TD.state().runId)return;
      done=true;
      prompt.close();
      if(!TD.finishRevive(id,earned)||!earned)return;
      let remaining=3;
      frozen=true;TD.state().countdown=true;
      const countdown=()=>{
        if(TD.state().runId!==id)return;
        if(!TD.state().paused){frozen=TD.state().countdown=false;return;}
        if(!document.hidden && !api.blocked() && !win.TDHud?.held) {
          if(!remaining){frozen=TD.state().countdown=false;TD.setPaused(false);api.syncPauseButton(false);return;}
          notify("女神站起來了　"+remaining--);
        }
        setTimeout(countdown,1000);
      };
      countdown();
    };
    $("takeRevive").onclick=async()=>{
      if(pending)return;
      pending=true;
      $("takeRevive").disabled=true;
      const status=await win.TDRewardAds.watch("revive",id).catch(()=>"unavailable");
      if(status!=="earned" && !done && TD.state().runId===id && TD.state().awaitingRevive){
        pending=false;
        $("takeRevive").disabled=false;
        $("takeRevive").textContent=adNote(status);
        return;
      }
      finish(status==="earned");
    };
    $("endJourneyRun").onclick=()=>finish(false);
    prompt.oncancel=e=>{e.preventDefault();finish(false);};
    prompt.onclose=()=>{if(!prompt.open)finish(false);};
    prompt.showModal();
    return true;
  }
  function mount(bridge) {
    api=bridge;
    const toast=document.createElement("div");
    toast.id="journeyToast";toast.hidden=true;
    toast.setAttribute("role","status");document.body.append(toast);
    $("journeyResults").onclick=()=>{stop();open("results");};
    $("autoBattle").onclick=()=>{
      if (TD.state().over||api.blocked())return;
      const active=!isAuto();
      if(active)TD.cancelSelect();
      runningId=TD.state().runId;
      setAuto(active);
      if (!active && session) session.kind="once";
      api.refresh();
      const msg=active?"已開啟自動戰鬥":"已切回手動";
      if(win.TDHud?.tip && document.documentElement.classList.contains("stage-battle"))win.TDHud.tip(msg);
      else notify(msg);
    };
    $("overlay").addEventListener("click",e=>{
      if(e.target.closest("button,a") && e.target.id!=="stopChain")stop();
    },true);
    document.addEventListener("pointerdown",e=>{
      if (!isAuto() || api.blocked() || e.target.closest("#touchFocusPage") || !e.target.closest("#stageCanvas,#sHud .card,#sHud .sk,#sHud .s-heroes,.hero-card")) return;
      setAuto(false);
      if(session) session.kind="once";
    },true);
    if (canAd("crystal")) {
      const privacy=$("openRewardPrivacy");
      if (privacy && win.TDRewardAds.privacyOptions) {
        $("rewardPrivacy").hidden=false;
        privacy.onclick=async()=>{
          privacy.disabled=true;
          const result=await win.TDRewardAds.privacyOptions().catch(()=>"unavailable");
          $("rewardPrivacyStatus").textContent=({notRequired:"你這裡不用另外設定。",updated:"設定好了。",offline:"先連上網路再試。",busy:"先把眼前這支廣告看完。"})[result] || "現在打不開，等一下再試。";
          privacy.disabled=false;
        };
      }
    }
    win.__tdOfferRevive=offerRevive;
    setInterval(step,240);
  }
  win.TDJourney=Object.freeze({mount,start,open,ready,activated,stop,isAuto,reward,results,retrySave,step,syncBalance:()=>{if(dialog.open)refreshHeader();}});
})(window);
