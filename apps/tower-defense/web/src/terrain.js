/* U5. Battle-only terrain uses the same road, fixed-step clock and hit test
 * as combat. Never change the frozen campaign maps or a player's save. */
(function (root, factory) {
  const api = factory();
  if (root) root.TDTerrain = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";

  // wp is the next point in map.path. The local fraction runs from 0 to 1
  // on that segment. This also works for summoned enemies and split bats.
  const maps = {
    plains: ["橋上走得慢", "怪一上石橋就會放慢腳步。把塔蓋在兩岸，讓牠們多挨幾箭。"],
    canyon: ["打兩下就斷橋", "打中上橋的敵人兩次，就能轟斷石橋，堵住後面的怪。橋修好後還能再炸。"],
    lava: ["火攻點燃黑曜堤", "用加農砲或隕石打中堤上的怪。兩條堤道都會燒起來，這時攻擊特別痛。"],
    mist: ["引魂燈塔能破霧", "霧會淹過苔石橋，遠處的塔瞄不到橋上的敵人。橋邊蓋引魂燈塔就能照出牠們。"],
    harbor: ["漲潮會把怪推回去", "漲潮時，浮橋上的怪會被推回橋頭。把範圍塔放在西岸，等牠們擠在一起。"],
    ruins: ["集火砸開城門", "在西門長廊打中三次，石門就會壓垮路面。這一波過門的敵人都會露出破綻。"],
    frost: ["火攻融冰能拖慢敵人", "火攻打中棧道上的怪，兩座橋的冰都會化成雪泥。連不怕冷的怪也走不快。"],
    mirror: ["鏡門會傳送敵人", "敵人快過完長橋時，鏡門會把牠們送回西岸。每隻只傳送一次，留一招等牠們回來。"],
    storm: ["往鐵索橋引雷", "用電磁塔或雷暴術打中橋上的敵人，鐵索就會帶電，把整群怪留在橋上。"],
    crown: ["三道防線輪流加持", "每波換一道防線。守在亮起的路段能多打傷害，先冰住再打更痛。"],
  };
  const walls = ["外城", "內庭", "王座"];
  const wall = wave => (Math.max(wave, 1) - 1) % 3;
  const chill = (e,t) => e.frozenUntil > t || e.slowUntil > t || e.beaconSlowUntil > t;
  const alive = e => e && !e._dead && !e._leaked && e.hp > 0;
  const counterNames = { ice: "冰", fire: "火", thunder: "雷", skill: "技能" };
  const flashes = { flame:16, dust:24, frost:24, tesla_hit:8, arcane_hit:8, mortar_hit:8, arrow_hit:8 };

  function fx(say, point, key, size, tint) {
    if (!say || !point) return;
    say("terrain", {
      x:point.x, y:point.y, h:.14, key, fr:flashes[key], size, sort:1,
      life:key === "dust" ? 1.15 : .8, fade:1, a:.82, add:.12, c:tint || [1,1,1],
    });
  }

  function point(s,wp,f) {
    const a=s.path[wp-1], b=s.path[wp];
    return {x:a.x + (b.x-a.x)*f, y:a.y + (b.y-a.y)*f};
  }
  function progress(s,e) {
    const a=s.path[e.wp-1], b=s.path[e.wp];
    const dx=b.x-a.x, dy=b.y-a.y;
    return ((e.x-a.x)*dx + (e.y-a.y)*dy) / (dx*dx+dy*dy || 1);
  }
  function rewind(s,e,to,say,key) {
    const p=point(s,e.wp,to);
    fx(say,e,key,2.7);
    e.walkDist=Math.max(0,e.walkDist-Math.hypot(e.x-p.x,e.y-p.y));
    // Never interpolate right across the lake when leaving a portal.
    e.x=e._renderPrevX=p.x;
    e.y=e._renderPrevY=p.y;
    fx(say,p,key,3.5);
  }

  function terrain(s) {
    let f=s.terrain;
    if (!f || f.wave !== s.wave || f.map !== s.mapId) {
      f=s.terrain={
        wave:s.wave, map:s.mapId, start:s.combatTelemetry?.waves?.[s.wave]?.startedAt ?? s.clock,
        hits:0, until:0, ready:0, pulse:0, traps:[],
      };
    }
    return f;
  }

  // Only a landed direct hit can break a road or change the terrain.
  // Poison ticks, dodges, reflected skills and a missed cast cannot count.
  function hit(s,e,opts,say) {
    if (!maps[s.mapId] || s.betweenWaves || s.over || s.paused ||
        (opts.source!=="tower" && opts.source!=="hero" && opts.source!=="skill")) return;
    const f=terrain(s), t=s.clock;
    dispel(f,e,opts,t,say);
    if (t < f.ready) return;
    switch (s.mapId) {
      case "canyon":
        if (e.wp !== 4) return;
        fx(say,e,"dust",2.2);
        if (++f.hits < 2) return;
        f.hits=0;
        f.until=t+2.5;
        f.ready=t+8;
        fx(say,point(s,4,.5),"mortar_hit",4);
        break;
      case "lava":
        if (opts.element !== "fire" || (e.wp !== 4 && e.wp !== 7)) return;
        f.until=t+4;
        f.ready=t+6;
        break;
      case "ruins":
        if (e.wp !== 4 || f.hits >= 3) return;
        if (++f.hits === 3) fx(say,point(s,4,.56),"mortar_hit",4.6);
        break;
      case "frost":
        if (opts.element !== "fire" || (e.wp !== 3 && e.wp !== 9)) return;
        f.until=t+5;
        f.ready=t+7;
        break;
      case "storm":
        if (e.wp !== 5 || opts.element !== "thunder") return;
        f.until=t+1.35;
        f.ready=t+5;
        break;
      default: return;
    }
    f.pulse=t;
  }

  // Periodic markers use only the shipped painted frame strips. No extra
  // textures, generated shapes or timers outside the battle simulation.
  function mark(s,f,phase,say) {
    const active=f.until>s.clock;
    const at=(wp,key,size=2.6,where=.5,tint) => fx(say,point(s,wp,where),key,size,tint);
    switch (s.mapId) {
      case "plains": at(7,"dust",2.5,.57,[.55,.91,1]); break;
      case "canyon": at(4,"dust",active ? 4.6 : 2.2); break;
      case "lava": for (const wp of [4,7]) at(wp,"flame",active ? 4.5 : 2); break;
      case "mist":
        if (phase < 4) for (const u of [.25,.5,.75]) at(7,"dust",4.2,u,[.65,.91,1]);
        break;
      case "harbor":
        if (phase >= 6) for (const u of [.32,.68]) at(6,"dust",3.5,u,[.35,.71,1]);
        break;
      case "ruins": at(4,"dust",f.hits===3 ? 4 : 2); break;
      case "frost": for (const wp of [3,9]) at(wp,active?"dust":"frost",2.7); break;
      case "mirror": at(7,"arcane_hit",3.2,.12); at(7,"arcane_hit",3.2,.78); break;
      case "storm": at(5,"tesla_hit",active ? 4.4 : 2.2); break;
      case "crown":
        for (let i=1;i<=4;i++) at(wall(s.wave)*4+i,"arrow_hit",2.2);
        break;
    }
  }

  function applyMap(s,f,e,phase,say) {
    const t=s.clock, active=f.until>t, wp=e.wp;
    switch (s.mapId) {
      case "plains":
        if (wp===7) e.terrainSpeed=.72;
        break;
      case "canyon":
        if (wp===4 && active) {
          // A slow boss cannot cross a full span between successive breaks.
          // Subsequent breaks can hold it, but never push it back indefinitely.
          if (!e.bridgeRepelled && !(e.frozenUntil>t) && progress(s,e)>.05) {
            e.bridgeRepelled=true;
            rewind(s,e,.04,say,"dust");
          }
          e.terrainSpeed=0;
        }
        break;
      case "lava":
        if ((wp===4 || wp===7) && active) e.terrainDamage=1.32;
        break;
      case "mist":
        if (wp===7 && phase<4 && !(e.revealedUntil>t)) e.terrainSight=105;
        break;
      case "harbor":
        if (wp===6 && phase>=6 && !(e.frozenUntil>t)) {
          const tide=Math.floor((t-f.start)/10);
          if (e.lastTide!==tide && progress(s,e)>=.35) {
            e.lastTide=tide;
            rewind(s,e,.12,say,"dust");
          }
        }
        break;
      case "ruins":
        if (wp===4 && f.hits>=3) e.gateBreach=true;
        if (e.gateBreach) e.terrainDamage=1.22;
        break;
      case "frost":
        if ((wp===3 || wp===9) && active) e.terrainSpeed=.55;
        break;
      case "mirror":
        if (wp===7 && !e.usedMirror && !(e.frozenUntil>t) && progress(s,e)>=.78) {
          e.usedMirror=true;
          rewind(s,e,.12,say,"arcane_hit");
        }
        break;
      case "storm":
        if (wp===5 && active) e.terrainSpeed=0;
        break;
      case "crown":
        if (Math.floor((wp-1)/4)===wall(s.wave)) e.terrainDamage=chill(e,t) ? 1.35 : 1.14;
        break;
    }
  }

  function step(s,say) {
    if (!maps[s.mapId] || s.betweenWaves || s.paused || s.over) return;
    const f=terrain(s), t=s.clock, phase=(t-f.start)%10;
    for (let i=f.traps.length-1; i>=0; i--) {
      const trap=f.traps[i];
      if (trap.end<=t) f.traps.splice(i,1);
      else if (trap.pulse<=t) {
        fx(say,trap,trap.effect.key,4.6,trap.effect.tint);
        trap.pulse=t+1.15;
      }
    }
    if (t>=f.pulse) {
      mark(s,f,phase,say);
      f.pulse=t+(f.until>t || s.mapId==="mist" || s.mapId==="harbor" ? .78 : 1.6);
    }
    for (const e of s.enemies) {
      if (!alive(e)) continue;
      e.terrainSpeed=1;
      e.terrainDamage=1;
      e.terrainSight=0;
      if (e.siege || !s.path[e.wp]) continue;
      applyMap(s,f,e,phase,say);
      for (const trap of f.traps) affect(s,e,trap);
    }
  }

  function status(s) {
    const id=s?.mapId;
    if (!maps[id]) return "";
    const wave=s.wave+(s.betweenWaves?1:0);
    const label=id==="crown" ? walls[wall(wave)]+"守軍增傷" : maps[id][0];
    if (s.betweenWaves || s.over || !s.terrain || s.wave!==s.terrain.wave) return label;
    const f=s.terrain, t=s.clock, phase=(t-f.start)%10;
    const warning=threat(s,f);
    if (warning) return warning;
    const timed=(name,left) => name+" "+Math.ceil(left)+"秒";
    if (id==="mist") return phase<4 ? timed("橋上起霧",4-phase) : timed("距起霧",10-phase);
    if (id==="harbor") return phase>=6 ? timed("浮橋漲潮",10-phase) : timed("距漲潮",6-phase);
    if (id==="ruins") return f.hits===3 ? "城門已破，過門增傷" : "打中"+(3-f.hits)+"次砸開城門";
    if (f.until>t) return timed(({canyon:"斷橋攔路",lava:"堤上火勢正旺",frost:"雪泥緩速",storm:"鐵索帶電"})[id],f.until-t);
    if (f.ready>t) return timed(({canyon:"石橋加固",lava:"堤道冷卻",frost:"冰面凝結",storm:"鐵索蓄電"})[id],f.ready-t);
    if (id==="canyon" && f.hits) return "再中一下就斷橋";
    return label;
  }
  function tip(s) {
    const text=maps[s?.mapId]?.[1] || "";
    return text + (s?.enemies?.some(e=>e.move && alive(e)) ?
      "首領蓄力時可用冰封或封魔打斷。出招後，照提示打中地上的妖氣範圍內任一敵人，就能驅散妖氣。" : "");
  }

  // A cast leaves a hazard on the road at the point of contact, not a buff
  // attached to the boss. Later arrivals can use it even after the boss moves.
  const fields = {
    charge:  {name:"急流加速", key:"dust",       counter:"ice",     speed:1.26, tint:[.4,.8,1]},
    throw:   {name:"沙塵遮蔽", key:"dust",       counter:"thunder", sight:95},
    shell:   {name:"熔岩護甲", key:"flame",      counter:"ice",     damage:.78},
    mist:    {name:"濃霧遮蔽", key:"dust",       counter:"thunder", sight:83, tint:[.5,.9,1]},
    horn:    {name:"順潮加速", key:"frost",      counter:"fire",    speed:1.2, radius:145},
    gate:    {name:"石牆減傷", key:"mortar_hit", counter:"skill",   damage:.68, escorts:true},
    ice:     {name:"冰道加速", key:"frost",      counter:"fire",    speed:1.24, radius:160},
    mirror:  {name:"鏡光護甲", key:"arcane_hit", counter:"thunder", damage:.72},
    thunder: {name:"雷雲遮蔽", key:"tesla_hit",  counter:"ice",     sight:98, speed:1.1},
    star:    {name:"星火加速", key:"flame",      counter:"skill",   speed:1.18, damage:.88},
    lance:   {name:"冰霧遮蔽", key:"frost",      counter:"fire",    sight:95, damage:.92},
    dash:    {name:"刀陣加速", key:"arrow_hit",  counter:"ice",     speed:1.3, radius:100},
  };
  function cast(s,e,say) {
    const effect=fields[e.move];
    if (!effect || !alive(e) || s.paused || s.betweenWaves || s.over || !maps[s.mapId]) return;
    const f=terrain(s);
    const trap={x:e.x, y:e.y, end:s.clock+3.6, pulse:s.clock+1.15, effect};
    f.traps.push(trap);
    if (f.traps.length>4) f.traps.shift();
    fx(say,trap,effect.key,4.6,effect.tint);
  }
  function inside(trap,e) {
    const r=trap.effect.radius || 120;
    return (trap.x-e.x)**2+(trap.y-e.y)**2 <= r*r;
  }
  function affect(s,e,trap) {
    if (!inside(trap,e)) return;
    const k=trap.effect;
    if (k.escorts && e.boss) return;
    // Overlapping fields take the strongest effect. Closed bridges stay
    // closed, beacons still reveal enemies, and damage never compounds.
    if (k.speed && e.terrainSpeed>=1) e.terrainSpeed=Math.max(k.speed,e.terrainSpeed);
    if (k.damage) e.terrainDamage=Math.min(e.terrainDamage,k.damage);
    if (k.sight && !(e.revealedUntil>s.clock)) e.terrainSight=Math.min(e.terrainSight || Infinity,k.sight);
  }
  function dispel(f,e,opts,t,say) {
    for (let i=f.traps.length-1; i>=0; i--) {
      const trap=f.traps[i], by=trap.effect.counter;
      if (t>=trap.end || !inside(trap,e) || (opts.source!==by && opts.element!==by)) continue;
      f.traps.splice(i,1);
      fx(say,trap,"arcane_hit",4.2);
      f.cleared=t+.9;
    }
  }
  function threat(s,f) {
    const t=s.clock;
    for (const e of s.enemies) {
      if (!e.move || !alive(e) || e.siege || e.frozenUntil>t || !fields[e.move]) continue;
      if (e.castShow>0) return "即將"+fields[e.move].name+"，可打斷";
      if (e.moveCd<=1.4) return "準備"+fields[e.move].name+"，留冰封";
    }
    const trap=f.traps[f.traps.length-1];
    if (trap && t<trap.end) {
      const k=trap.effect;
      return k.name+" "+Math.ceil(trap.end-t)+"秒 · 用"+counterNames[k.counter]+"破";
    }
    return t<f.cleared ? "妖氣已散" : "";
  }
  return Object.freeze({step, hit, status, tip, cast});
});
