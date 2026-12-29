/* Legacy expeditions and numbered campaign stages share one transition engine. */
(function(root,factory){const exported=factory(...(typeof module!=="undefined"&&module.exports?[require("./config.js"),require("./boss-moves.js")]:[root,root.TDBossMoves]));if(typeof window!=="undefined")window.TDExpedition=exported;if(typeof module!=="undefined"&&module.exports)module.exports=exported;})(typeof globalThis!=="undefined"?globalThis:this,function(cfg,bossMoves){
 "use strict";
 const own=(object,key)=>!!object&&Object.prototype.hasOwnProperty.call(object,key);
 const number=(value,fallback=0)=>typeof value==="number"&&Number.isFinite(value)?value:fallback;
 const integer=value=>Math.max(0,Math.floor(number(value)));
 const clone=value=>Array.isArray(value)?value.map(clone):value&&typeof value==="object"?Object.fromEntries(Object.entries(value).filter(([key])=>!["__proto__","constructor","prototype"].includes(key)).map(([key,item])=>[key,clone(item)])):value;
 const RELICS={
  physicalPierce:{id:"physicalPierce",label:"連矢刻印",role:"箭能多穿一隻",desc:"物理投射物會多穿過 1 個附近的敵人；近戰和爆炸不算。",effect:{physicalPierceBonus:1}},
  cannonSplash:{id:"cannonSplash",label:"擴焰砲環",role:"一炸一大片",desc:"加農砲炸得更開，爆炸半徑 +20%。",effect:{cannonSplashMul:1.2}},
  frostDuration:{id:"frostDuration",label:"長霜符石",role:"拖得更久",desc:"寒冰塔緩速和冰封術凍結時間 +30%；英雄的緩速和封魔陣不算。",effect:{frostDurationMul:1.3}},
  thunderVsSlow:{id:"thunderVsSlow",label:"引雷霜紋",role:"先冰再雷",desc:"敵人被緩速或凍住時，雷系直接傷害 +15%；引魂燈的緩速也算。",effect:{thunderVsSlowMul:1.15}},
  poisonDps:{id:"poisonDps",label:"蝕盾毒芯",role:"專咬盾厚的",desc:"毒霧塔的毒咬得更痛，持續傷害 +20%。",effect:{poisonDpsMul:1.2}},
  skillCooldown:{id:"skillCooldown",label:"回響法頁",role:"技能更常放",desc:"主動技能冷卻時間減少 15%；接了「禁法守陣」那波還是不能放。",effect:{skillCooldownMul:.85}},
  upgradeCost:{id:"upgradeCost",label:"匠魂銅印",role:"升級打折",desc:"砲塔升級費用減少 10%；蓋新塔和升級女神照原價。",effect:{upgradeCostMul:.9}},
  killGold:{id:"killGold",label:"獵魂錢契",role:"打怪多賺",desc:"每打倒一隻多拿 1 金，連殺多拿的算完，再加這 1 金。",effect:{killGoldBonus:1}},
  healBetween:{id:"healBetween",label:"續火聖燈",role:"每波補一點血",desc:"每守完一波，女神回 5 點生命，最多回到滿。",effect:{healBetween:5}},
  leakWard:{id:"leakWard",label:"守壇薄幕",role:"漏一隻沒關係",desc:"每波第一次漏怪，女神受的傷減半；同一波後面再漏就照算。",effect:{firstLeakWardPerWave:.5}},
  heroDamage:{id:"heroDamage",label:"英靈戰誓",role:"英雄更能打",desc:"這一局英雄傷害 +12%；羈絆等級不會變。",effect:{heroDamageMul:1.12}},
  heroSpeed:{id:"heroSpeed",label:"逐橋風羽",role:"英雄跑更快",desc:"英雄移動速度 +20%；過河還是要乖乖走橋。",effect:{heroSpeedMul:1.2}},
 };
 const CONTRACTS={
  rush:{id:"rush",label:"疾行追獵",desc:"這一波敵人速度 +20%；守完多拿 25 金。",gold:25,enemySpeedMul:1.2},
  reinforcements:{id:"reinforcements",label:"迎擊援軍",desc:"這一波多來 2 隻援軍，第 7 波起多 3 隻；守完多拿 30 金。",gold:30},
  skillBan:{id:"skillBan",label:"禁法守陣",desc:"這一波不能放主動技能；守完多拿 35 金。",gold:35,skillBan:true},
 };
 const wave=(label,groups)=>({label,groups});
 const MISSIONS={
  plains:{id:"plains",mapId:"plains",title:"溪橋守望",finalWave:12,brief:"先守林口，過橋後換元素接手，最後擋住往東岸石壇衝的首領。",finale:{type:"yaksha",name:bossMoves.nameFor("plains",0,cfg.ENEMIES.yaksha.name),hpMul:1.08},
   phases:[{from:1,to:3,title:"林口試探",tip:"先蓋便宜的攻擊塔配緩速，站穩了再升級。"},{from:4,to:6,title:"溪橋接力",tip:"蝠群怕冰，凶狼怕火，火童怕雷；兩岸的塔輪流接手。"},{from:7,to:9,title:"東岸厚甲",tip:"毒霧會穿盾。鏡童先讓塔打，技能晚一點再放。"},{from:10,to:12,title:"石壇決戰",tip:"先收掉護衛和醫鬼，再把主力設成首領優先。"}],
   waves:[wave("林口小隊",[["slime",4],["goblin",2]]),wave("斥候探路",[["slime",4],["goblin",3]]),wave("群翼先鋒",[["goblin",4],["slime",3],["bat",1]]),wave("冰狼過橋",[["bat",4],["goblin",4],["frostwolf",2]]),wave("魔王試橋",[["bat",3],["slime",2],["frostwolf",2]]),wave("三系接力",[["bat",4],["frostwolf",3],["imp",3]]),wave("盾隊登岸",[["frostwolf",4],["shieldman",3],["bat",3]]),wave("醫鬼護行",[["shieldman",4],["medic",2],["goblin",5]]),wave("拆鏡留火",[["mirrorling",2],["shieldman",4],["frostwolf",4],["bat",2]]),wave("夜叉先陣",[["frostwraith",3],["shieldman",3],["bat",2]]),wave("尾線疾奔",[["abysshound",4],["frostwolf",4],["silencer",2],["goblin",3]]),wave("溪橋守望終戰",[["frostwolf",3],["shieldman",3],["medic",1],["abysshound",2]])]},
  canyon:{id:"canyon",mapId:"canyon",title:"裂谷封鎖",finalWave:12,brief:"西口先擋盾鬼，東岸打醫鬼和妖僧，最後顧好崖腳那條長尾線。",finale:{type:"boss",name:bossMoves.nameFor("canyon",0,cfg.ENEMIES.boss.name),hpMul:.58},
   phases:[{from:1,to:3,title:"西口迎盾",tip:"盾鬼會比無盡早到，能穿盾或範圍打的塔先備好。"},{from:4,to:6,title:"醫鬼護隊",tip:"別讓醫鬼拖時間；毒霧和能穿透的塔可以拆護衛。"},{from:7,to:9,title:"東岸噤聲",tip:"主力分開放，先打會噤聲的妖僧和帶光環的門將。"},{from:10,to:12,title:"封住裂谷",tip:"過了下橋還有一段尾線，升級的錢和打首領的火力都要留。"}],
   waves:[wave("西口前哨",[["slime",4],["goblin",2]]),wave("重步上坡",[["slime",3],["orc",2],["goblin",2]]),wave("盾隊上橋",[["shieldman",2],["slime",3],["goblin",3]]),wave("護衛醫鬼",[["shieldman",2],["orc",2],["medic",1],["goblin",2]]),wave("魔王破口",[["shieldman",2],["orc",2],["medic",1]]),wave("厚甲接續",[["shieldman",3],["orc",2],["medic",2]]),wave("噤聲過橋",[["silencer",2],["shieldman",3],["goblin",3]]),wave("醫鬼噤聲陣",[["medic",2],["silencer",2],["shieldman",4]]),wave("守門護陣",[["warden",1],["shieldman",4],["orc",3]]),wave("夜叉壓橋",[["warden",1],["shieldman",3],["medic",1]]),wave("下橋封鎖",[["warden",1],["silencer",2],["shieldman",4],["goblin",4]]),wave("裂谷封鎖終戰",[["warden",1],["shieldman",3],["medic",1],["goblin",3]])]},
  lava:{id:"lava",mapId:"lava",title:"熔心封印",finalWave:12,brief:"右上裂口先接火系怪，島台換元素打熔甲，最後守住南岸黑曜壇。",finale:{type:"boss",name:bossMoves.nameFor("lava",0,cfg.ENEMIES.boss.name),hpMul:.60},
   phases:[{from:1,to:3,title:"裂口迎火",tip:"火童和妖蝠會提早到。電磁塔打得痛，寒冰塔拖得住。"},{from:4,to:6,title:"島台熔甲",tip:"碑靈會把盾補回來。要一直打別停，或用毒霧直接咬本體。"},{from:7,to:9,title:"冰火換陣",tip:"冰魄和火系怪混著走，火系塔和電磁塔都要有。"},{from:10,to:12,title:"熔心封印",tip:"先打鏡童和妖僧，再用技能和主力收尾。"}],
   waves:[wave("裂口斥候",[["goblin",3],["slime",3]]),wave("火童先行",[["imp",3],["slime",3],["goblin",1]]),wave("餘燼分裂",[["emberbat",3],["imp",3],["goblin",2]]),wave("火潮護盾",[["imp",4],["emberbat",3],["shieldman",1]]),wave("魔王探壇",[["imp",3],["emberbat",2],["shieldman",1]]),wave("熔甲登島",[["lavagolem",2],["imp",3],["emberbat",3]]),wave("冰火換陣",[["frostwraith",3],["lavagolem",2],["imp",3]]),wave("雷刃與焰翼",[["thunderronin",3],["emberbat",4],["imp",3]]),wave("熔鏡護衛",[["lavagolem",3],["thunderronin",3],["mirrorling",2],["imp",2]]),wave("夜叉踏火",[["lavagolem",2],["thunderronin",2],["emberbat",3]]),wave("拆鏡封聲",[["silencer",2],["mirrorling",3],["emberbat",4],["imp",3]]),wave("熔心封印終戰",[["lavagolem",2],["thunderronin",2],["mirrorling",2],["emberbat",3]])]},
 };
 function freezeData(value){if(value&&typeof value==="object"){Object.values(value).forEach(freezeData);Object.freeze(value);}return value;}
 freezeData(MISSIONS);freezeData(RELICS);freezeData(CONTRACTS);
 const catalogue = typeof module !== "undefined" && module.exports ? require("./campaign.js") : null;
 const legacyDrafts = [3,6,9];
 const legacyBosses = [5,10];
 function resolveMission(mapId, stageId) {
   if (!stageId) return own(MISSIONS, mapId) ? MISSIONS[mapId] : null;
   const stage = (catalogue || cfg.TDCampaign)?.getStage(stageId);
   return stage && (!mapId || mapId === stage.mapId) ? stage : null;
 }
 function getMission(mapId, stageId) {
   const mission = resolveMission(mapId, stageId);
   // Campaign stages are deeply frozen and shared by the combat HUD.
   return stageId ? mission : clone(mission);
 }
 function getRelic(id){return own(RELICS,id)?clone(RELICS[id]):null;}
 function getContract(id){return own(CONTRACTS,id)?clone(CONTRACTS[id]):null;}
 function createRun(options) {
   const input = options || {};
   const mode = input.mode === "expedition" ? "expedition" : "classic";
   const numbered = mode === "expedition" && !!input.stageId;
   const mission = numbered ? resolveMission(input.mapId, input.stageId) :
     mode === "expedition" ? resolveMission(input.mapId) || MISSIONS.plains : null;
   if (numbered && !mission) throw new RangeError("關卡與地圖不符");
   return {
     mode, missionId: mission?.mapId || null, finalWave: mission?.finalWave || null,
     ...(numbered ? { stageId: mission.id } : {}),
     runSeed: (integer(input.runSeed) >>> 0) || 1, relics: [], draft: null,
     selectedContract: null, activeContract: null, contractClaims: {}, completed: false,
     startedWave: 0, clearedWave: 0, finishedWaves: {}, draftClaims: {},
   };
 }
 const expedition = run => !!run && run.mode === "expedition" &&
   resolveMission(run.missionId, run.stageId)?.finalWave === run.finalWave && !!run.finalWave;
 const hasDraft = (run, wave) => (resolveMission(run.missionId, run.stageId)?.draftWaves || legacyDrafts).includes(wave);
 function copy(run){return clone(run||createRun());}
 // Each three-wave chapter uses its actual payouts as proof of prior clears.
 function contractCycle(run){
  if (!expedition(run) || run.completed || run.clearedWave >= run.finalWave) return null;
  const wave = run.clearedWave + 1;
  const first = wave - (wave - 1) % 3;
  if (first + 2 > run.finalWave) return null;
  const ids = Object.keys(CONTRACTS);
  const slots = [];
  for (let w = first; w < wave; ++w) {
   const matches = ids.filter(id => run.contractClaims?.[w + ":" + id] === true);
   slots.push(matches.length === 1 ? matches[0] : null);
  }
  const possible = !slots.includes(null) && new Set(slots).size === slots.length;
  const needed = possible && slots.length === 2 ? ids.find(id => !slots.includes(id)) : null;
  const active = run.startedWave === wave;
  const chosen = active ? run.activeContract : run.selectedContract;
  return {first, slots, possible, needed, chosen, active, armed: !!needed && chosen === needed};
 }
 function modifiers(run){
  const result={physicalPierceBonus:0,cannonSplashMul:1,frostDurationMul:1,thunderVsSlowMul:1,poisonDpsMul:1,skillCooldownMul:1,upgradeCostMul:1,killGoldBonus:0,healBetween:0,firstLeakWardPerWave:0,heroDamageMul:1,heroSpeedMul:1,skillBan:false};
  if(!expedition(run))return result;
  for(const id of new Set(Array.isArray(run.relics)?run.relics:[]))if(own(RELICS,id))Object.assign(result,RELICS[id].effect);
  const cycle = contractCycle(run);
  if (cycle?.active && cycle.armed) result.firstLeakWardPerWave = (result.firstLeakWardPerWave || 1) * 0.5;
  result.skillBan=run.activeContract==="skillBan"&&!run.completed&&run.startedWave>run.clearedWave;
  return result;
 }
 function offerDraft(run,clearedWave){
  const next=copy(run),wave=integer(clearedWave);
  if(!expedition(next)||next.completed||next.draft||!hasDraft(next,wave)||next.draftClaims&&next.draftClaims[wave])return next;
  const pool=Object.keys(RELICS).filter(id=>!(next.relics||[]).includes(id));
  let seed=((integer(next.runSeed)||1)^Math.imul(wave,2654435761))>>>0;
  const roll=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
  for(let index=pool.length-1;index>0;index--){const target=roll()%(index+1);[pool[index],pool[target]]=[pool[target],pool[index]];}
  const ids=pool.slice(0,3);next.draft={wave,ids:ids.slice(),cards:ids.slice(),offers:ids.map(id=>getRelic(id))};return next;
 }
 function validDraft(run){return expedition(run)&&!run.completed&&run.draft&&hasDraft(run,run.draft.wave)&&Array.isArray(run.draft.ids)&&run.draft.ids.length===3&&new Set(run.draft.ids).size===3&&run.draft.ids.every(id=>own(RELICS,id));}
 function chooseRelic(run,id){if(!validDraft(run)||!own(RELICS,id)||!run.draft.ids.includes(id)||!Array.isArray(run.relics)||run.relics.includes(id))return false;const next=copy(run);next.relics.push(id);next.draftClaims=next.draftClaims||{};next.draftClaims[next.draft.wave]=id;next.draft=null;return next;}
 function skipDraft(run){if(!validDraft(run))return false;const next=copy(run);next.draftClaims=next.draftClaims||{};next.draftClaims[next.draft.wave]="skip";next.draft=null;return next;}
 function selectContract(run,id){if(!expedition(run)||run.completed||run.startedWave>run.clearedWave||id!==null&&!own(CONTRACTS,id))return false;const next=copy(run);next.selectedContract=id;return next;}
 function beginWave(run,waveInput){const next=copy(run),wave=integer(waveInput);if(!expedition(next))return next.mode==="expedition"?false:next;if(next.completed||next.draft||wave<1||wave>next.finalWave||wave!==next.clearedWave+1||next.startedWave>next.clearedWave)return false;next.startedWave=wave;next.activeContract=own(CONTRACTS,next.selectedContract)?next.selectedContract:null;next.selectedContract=null;return next;}
 function finishWave(run,waveInput){
  let next=copy(run);const wave=integer(waveInput),result={run:next,goldBonus:0,heal:0};
  if(!expedition(next)||next.completed||wave<1||wave>next.finalWave||wave!==next.startedWave||wave<=next.clearedWave||next.finishedWaves&&next.finishedWaves[wave])return result;
  next.finishedWaves=next.finishedWaves||{};next.finishedWaves[wave]=true;next.clearedWave=wave;
  const active=own(CONTRACTS,next.activeContract)?CONTRACTS[next.activeContract]:null;
  if(active){const key=`${wave}:${active.id}`;next.contractClaims=next.contractClaims||{};if(!next.contractClaims[key]){next.contractClaims[key]=true;result.goldBonus=active.gold;}}
  result.heal=modifiers(next).healBetween;next.activeContract=null;next.selectedContract=null;
  if(wave===next.finalWave){next.completed=true;next.draft=null;}else next=offerDraft(next,wave);
  result.run=next;return result;
 }
 function planWave(basePlan,context){
  const input=context||{},run=input.run,base=clone(basePlan||{}),wave=integer(input.wave||base.wave);
  if(!expedition(run))return base;
  const mission=resolveMission(run.missionId,run.stageId);
  if (run.stageId) { base.stageId = run.stageId; base.finalWave = run.finalWave; }
  if(run.completed||wave<1||wave>run.finalWave)return Object.assign(base,{wave,count:0,totalCount:0,isBoss:false,event:null,queue:[],missionId:run.missionId,expedition:true,finale:false,phase:null,waveLabel:"遠征已結束",contract:null});
  const normalScale=wave<=10?Math.pow(1+cfg.GAME.hpGrowthEarly,wave-1):Math.pow(1+cfg.GAME.hpGrowthEarly,9)*Math.pow(1+cfg.GAME.hpGrowthLate,wave-10);
  const suppliedScale=number(base.hpScale,normalScale);
  const authored = mission.waves[wave - 1], phase = mission.phases.find(p => wave >= p.from && wave <= p.to);
  const scale = (suppliedScale > 0 ? suppliedScale : normalScale) * (mission.hpMul || 1);
  const queue = [], affix = base.affix?.id || null;
  authored.groups.forEach(([type, count], groupIndex) => {
    const timing = authored.spacing?.[groupIndex];
    for (let index = 0; index < count; index++) {
      const spec = { type, hpScale: scale, event: null, affix };
      if (timing) {
        spec.spacing = index === count - 1 ? timing.tail : timing.gap;
        spec.speedMul = timing.speed;
      }
      queue.push(spec);
    }
  });
  const checkpoint = (mission.checkpoints || legacyBosses).includes(wave);
  const finale = wave === mission.finalWave;
  if (checkpoint && run.stageId) {
    // A campaign milestone is authored independently from the endless boss timer.
    queue.push({ type:"yaksha", hpScale:scale * .9, role:"expedition-guard", event:null, affix });
  } else if (checkpoint) {
    const supplied = (Array.isArray(base.queue) ? base.queue : []).filter(s => own(cfg.ENEMIES,s.type) && cfg.ENEMIES[s.type].boss);
    if (supplied.length) queue.push(...supplied);
    else queue.push({
      type:wave===5?"boss":"yaksha", hpScale:scale*cfg.GAME.bossHpMul*(wave===10?1.1:1),
      speedMul:wave===5?number(cfg.DIFFICULTIES.normal.firstBossSpeedMul,1):1,
      rewardMul:wave===5?number(cfg.DIFFICULTIES.normal.firstBossRewardMul,1):1,event:null,affix,
    });
  }
  if (finale && mission.finale) queue.push({
    type:mission.finale.type, hpScale:scale*mission.finale.hpMul, nameOverride:mission.finale.name,
    role:"expedition-finale", event:null, affix,
  });
  if (authored.surge) {
    for (const spec of queue) {
      spec.speedMul = (spec.speedMul || 1) * (1 + authored.surge);
      spec.hpScale *= 1 + authored.surge * .8;
    }
  }
  const contractId=wave===run.startedWave?run.activeContract:run.selectedContract,contract=own(CONTRACTS,contractId)?CONTRACTS[contractId]:null;
  if(contract&&contract.id==="rush")for(const spec of queue)spec.speedMul=number(spec.speedMul,1)*1.2;
  if(contract&&contract.id==="reinforcements"){const count=wave<=6?2:3,pool=authored.groups.map(group=>group[0]);for(let index=0;index<count;index++)queue.unshift({type:pool[(wave+index)%pool.length],hpScale:scale,event:null,role:"expedition-reinforcement",affix:base.affix&&base.affix.id||null});}
  return Object.assign(base,{wave,count:queue.filter(spec=>!cfg.ENEMIES[spec.type].boss).length,totalCount:queue.length,isBoss:checkpoint||!!(finale&&mission.finale),event:null,theme:null,queue,missionId:run.missionId,expedition:true,finale,phase:clone(phase),waveLabel:authored.label,contract:contract?contract.id:null});
 }
 return {MISSIONS,RELICS,CONTRACTS,contractCycle,createRun,getMission,getRelic,getContract,planWave,offerDraft,chooseRelic,skipDraft,selectContract,chooseContract:selectContract,beginWave,finishWave,modifiers,getModifiers:modifiers,isDraftPending:run=>!!(expedition(run)&&run.draft)};
});
