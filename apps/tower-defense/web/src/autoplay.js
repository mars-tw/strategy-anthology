/* One synchronous action at a time. No queued actions survive a handover. */
(function (root, build) {
  const api = build();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.TDAutoplay = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";
  const phases = new WeakMap();

  function buildNear(td, type, pad) {
    const s = td.state(), def = td.config.TOWERS[type];
    if (!def || !pad || s.gold < def.cost) return false;
    const offsets = [[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
    const cell = td.config.GAME.cellSize;
    // Prefer a clear silhouette while keeping the intended bend and route.
    const clear=([dx,dy])=>s.towers.every(t=>Math.hypot(pad.x+cell*dx-t.x,pad.y+cell*dy-t.y)>=cell*1.45);
    offsets.sort((a,b)=>Number(clear(b))-Number(clear(a)));
    return offsets.some(([dx,dy])=>{
      const x=pad.x+cell*dx, y=pad.y+cell*dy;
      return x>=0 && y>=0 && x<960 && y<640 && td.buildTowerAt(type,x,y);
    });
  }

  function develop(td) {
    const s=td.state(), next=s.wave+1;
    const pads=s.mapDef.buildPads || [], has=id=>s.towers.some(t=>t.type===id);
    const cost=id=>td.config.TOWERS[id].cost;
    // Concentrate splash fire in the frost field on the Mirror Lake bend
    // and long mob waves. Spread support on chapter finales to limit jams.
    // Tougher packs survive the bend. Keep separate firing lanes there.
    const normal=!!s.stageId && td.getDifficulty?.().id==="normal";
    const cluster=normal && s.stageId%10!==0 && s.expedition?.finalWave>=16;
    const focus=cluster || (normal && s.mapId==="mirror");
    const setup=[["arrow",0,1],["frost",1,1],["cannon",focus?1:2,1],["tesla",3,2],
      ["poison",4,3],["support",cluster?1:2,5],["sniper",3,7],["arcane",1,10],["mortar",0,13]];
    if (s.goddess.hp < s.goddess.maxHp * .52 && s.goddess.level < td.config.GODDESS.maxLevel &&
        s.gold>=td.goddessUpgradeCost() && td.canStartFirstWave()) {
      td.upgradeGoddess();
      return true;
    }
    for (const [type,pos,from] of setup) {
      if (from>next || has(type) || s.gold<cost(type)) continue;
      if (buildNear(td,type,pads[pos])) return true;
    }
    const priority=["cannon","tesla","arrow","poison","sniper","frost","arcane","support","mortar","beacon"];
    const cap = Math.min(td.config.UPGRADE.maxLevel, 2 + Math.floor(next/3));
    const picks = s.towers.filter(t=>t.level<cap && td.upgradeCost(t)<=s.gold)
      .sort((a,b)=>a.level-b.level || priority.indexOf(a.type)-priority.indexOf(b.type));
    if (picks.length && td.upgradeTowerByOrder(picks[0].order)) return true;
    if (!td.canStartFirstWave() || (s.gold>220 && s.towers.length<16)) {
      const advice=td.previewNextWave().advisor || [];
      for (const a of advice) if (a.kind==="build" && td.buildTowerAt(a.towerId,a.x,a.y)) return true;
    }
    return false;
  }

  function cast(td) {
    const s=td.state();
    if (td.isSkillLocked()) return false;
    const ready=id=>!(s.skillCooldowns[id]>0);
    if (!Object.keys(td.config.SKILLS).some(ready)) return false;
    const alive=s.enemies.filter(e=>!e._dead && !e._leaked && e.hp>0 &&
      !(e.hiddenUntil>s.clock) && !(e.mirrorUntil>s.clock));
    if (!alive.length) return false;
    // Use visible travel distance. A long last segment needs time to react.
    const front=alive.reduce((a,b)=>b.walkDist>a.walkDist ? b : a);
    const urgent=s.pathTotalLength>0 && front.walkDist>=s.pathTotalLength*.73;
    const windup=alive.find(e=>e.boss && e.castShow>0 && !(e.frozenUntil>s.clock));
    const boss=windup || alive.find(e=>e.boss);
    if (!urgent && !boss && alive.length<3) return false;
    const target=urgent ? front : boss;
    const fire=(id,e)=>ready(id) && td.castSkill(id,e.x,e.y);
    // A freeze reaches both the runner and the boss. Keep targeted control
    // for a runner about to leak, otherwise interrupt a visible windup.
    if (windup && (fire("freeze",windup) || (!urgent && fire("sealarray",windup)))) return true;
    if (target) {
      if (!(target.frozenUntil>s.clock) && urgent &&
          (fire("freeze",target) || fire("sealarray",target))) return true;
      if (target.boss && !(target.vulnUntil>s.clock) && fire("judgment",target)) return true;
      if (fire("meteor",target) || fire("thunder",target) || fire("judgment",target)) return true;
      const reserve=target.move && target.moveCd<=3 && !ready("freeze");
      return !!(target.boss && !reserve && !(target.frozenUntil>s.clock) && fire("sealarray",target));
    }
    // Avoid dumping both control spells into the first pack. Limit the search
    // to 12 visible centres per poll, even in late endless waves.
    let focus=front, best=0;
    const r2=td.config.SKILLS.meteor.radius ** 2;
    if (ready("meteor") || ready("judgment") || ready("sealarray")) {
      for (let i=0;i<Math.min(12,alive.length);i++) {
        const centre=alive[i];
        let hits=0;
        for (const e of alive) if ((centre.x-e.x)**2+(centre.y-e.y)**2<=r2) hits++;
        if (hits>best) { focus=centre; best=hits; }
      }
      if (best>=3 && fire("meteor",focus)) return true;
      if (best>=4 && !(focus.vulnUntil>s.clock) && fire("judgment",focus)) return true;
      if (best>=3 && !(focus.frozenUntil>s.clock) && fire("sealarray",focus)) return true;
    }
    if (alive.length>=4 && fire("thunder",front)) return true;
    // Commit the reserve only when several moving enemies have crossed midfield.
    return !(front.frozenUntil>s.clock) && front.walkDist>=s.pathTotalLength*.52 &&
      alive.filter(e=>!(e.frozenUntil>s.clock)).length>=3 && fire("freeze",front);
  }

  function tick(td, allies=[]) {
    const s=td.state();
    if (!s || s.gift || s.over || s.paused || s.awaitingRevive || s.saveBlocked || s.victory) return "idle";
    let phase=phases.get(s);
    if (!phase || phase.wave!==s.wave) {
      phase={wave:s.wave,actions:0,nextCast:0};
      phases.set(s,phase);
    }
    if (!s.betweenWaves) {
      // The tutorial starts with the wave already moving. Use the ordinary
      // build path (including its cost and validation) to leave teaching speed.
      if (s.waitFirstTower && !s.towers.length) {
        const pads=s.mapDef.buildPads || [];
        return pads.some(pad=>buildNear(td,"arrow",pad)) ? "build" : "blocked";
      }
      if (s.clock<phase.nextCast) return "idle";
      const fired=cast(td);
      phase.nextCast=s.clock+(fired ? 0.90 : 0.20);
      return fired ? "cast" : "idle";
    }
    const draft=s.expedition?.draft;
    if (draft) {
      const order=["killGold","upgradeCost","cannonSplash","frostDuration","thunderVsSlow","poisonDps","physicalPierce","healBetween","heroDamage","leakWard","skillCooldown","heroSpeed"];
      return td.chooseRelic(order.find(id=>draft.ids.includes(id)) || draft.ids[0]) ? "blessing":"blocked";
    }
    if (phase.actions++ < 18) {
      for (const ally of allies) {
        if (!s.heroes.some(h=>h.id===ally.id) && ally.deploy()) return "deploy";
      }
      if (develop(td)) return "build";
    }
    if (!td.canStartFirstWave()) return "blocked";
    return td.startWave() ? "wave" : "blocked";
  }
  return Object.freeze({tick});
});
