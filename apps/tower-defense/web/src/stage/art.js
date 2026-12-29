/* 美術對照表：編號 → 畫哪一張、哪一格。畫面引擎只認這裡，換一位英雄或一種怪的圖不用動引擎。
 */
(function () {
  "use strict";
  const READY = window.TDStageReady; // scripts/build-stage-index.js 掃出來的
  const DIR = "assets/stage/", clampi = (v, n) => v < 0 ? 0 : v >= n ? n - 1 : v | 0;
  const small = Math.min(innerWidth, innerHeight) <= 700 ? "_m" : "";
  const FLY = new Set(["bat", "emberbat"]);
  // 站姿高度（公尺）。小怪在手機上會太小，實際畫出來再乘 boost。
  const TALL = { slime: 1.25, goblin: 1.6, orc: 2.2, bat: 1.7, frostwolf: 1.6, imp: 1.6, shieldman: 2.1, medic: 1.9, frostwraith: 2.2, lavagolem: 2.6, emberbat: 1.7, thunderronin: 2.2, abysshound: 1.6, silencer: 2.1, mirrorling: 1.8, warden: 2.6, yaksha: 3.2, boss: 3.4 };
  const HERO_TALL = { niumowang: 2.8, guanyu: 2.6 };
  // 場景光補償只套在顯示層，避免黑袍在深色路面消失，白衣留住翠綠滾邊。
  const lighting = {
    // 保留原插畫。薄翼、骨架和灰甲在深色路面縮小時容易融進背景。
    slime: "brightness(1.27) saturate(1.35)",
    goblin: "brightness(1.20) saturate(1.32)",
    boss_canyon: "brightness(1.12) saturate(1.30)",
    guanyu: "brightness(1.10)",
    bat: "brightness(1.26) saturate(1.38)",
    abysshound: "brightness(1.20) saturate(1.42)",
    frostwolf: "brightness(1.14) saturate(1.81)",
    lavagolem: "brightness(1.16) saturate(1.58)",
    medic: "brightness(1.08) saturate(1.18)",
    mirrorling: "brightness(1.10) saturate(1.74)",
    orc: "brightness(1.09) saturate(1.14)",
    shieldman: "brightness(1.19) saturate(1.44)",
    thunderronin: "brightness(1.16) saturate(2.12)",
    warden: "brightness(1.14) saturate(1.25)",
    silencer: "brightness(1.26) saturate(2.42)",
    boss_harbor: "brightness(1.08) saturate(1.34)",
    boss_plains: "brightness(1.10) saturate(1.26)",
    zhongkui: "brightness(1.35)",
    baisuzhen: "saturate(2.35)",
    expeditionHero: "brightness(1.1)",
    expeditionSkin: "brightness(1.05)",
    endlessSkin: "saturate(1.4)",
    mage: "brightness(1.30)",
    iceMage: "saturate(2.35)",
    endlessHero: "brightness(1.35)",
    knight: "brightness(1.08)",
    archer: "brightness(1.42)",
    erlangshen: "brightness(1.14)",
    niumowang: "brightness(1.15)"
  };
  const lightFilter = id => lighting[id] || "none";
  function litTexture(url, image) {
    const filter = lightFilter(/\/c\/(\w+)\//.exec(url)?.[1]);
    if (filter === "none" || typeof document === "undefined") return image;
    const cv = document.createElement("canvas");
    cv.width = image.width; cv.height = image.height;
    const ctx = cv.getContext("2d");
    if (!ctx || !("filter" in ctx)) return image;
    ctx.filter = filter;
    ctx.drawImage(image, 0, 0);
    return cv;
  }
  const metas = new Map();
  let R = null, load = null; const tex = new Map();
  function bind(render, loader) { R = render; load = loader; tex.clear(); }
  // 要用到才載；還沒好就回 null，那一格先不畫。
  function T(url, o) {
    let t = tex.get(url); if (t) { t.at = performance.now(); return t.ready ? t.T : null; }
    t = { ready: false, T: null, at: performance.now() }; tex.set(url, t); const mine = R;
    t.p = load(url).then(i => { if (R !== mine) return; t.T = R.tex(litTexture(url, i), Object.assign({ mip: true }, o)); t.ready = true; }).catch(() => { setTimeout(() => tex.delete(url), 4000); }); return null;
  }
  const meta = id => { let m = metas.get(id); if (m) return m.j; m = { j: null }; metas.set(id, m); m.p = fetch(`${DIR}c/${id}/${id}.json`).then(r => r.json()).then(j => { m.j = j; }); return null; };
  function sheetFrame(j, an, i) { const a = j.anims[an], w = a.w + (a.pad || 0) * 2, h = a.h + (a.pad || 0) * 2, k = clampi(i, a.n); return { T: T(`${DIR}c/${j.id}/${a.file}`), f: [(k % a.cols) * w + (a.pad || 0), Math.floor(k / a.cols) * h + (a.pad || 0), a.w, a.h, a.foot[0], a.foot[1]] }; }
  function byTime(a, ms) { let t = 0; for (let i = 0; i < a.n; i++) { t += a.ms[i]; if (ms < t) return i; } return a.n - 1; }
  const total = a => a.total || (a.total = a.ms.reduce((s, v) => s + v, 0));
  // 出招：打中那一格要剛好落在規則結算傷害的瞬間
  function strike(a, phase, p) { const h = a.hit ?? Math.round(a.n * .45); return phase === "anticipation" ? p * h : phase === "impact" ? h + p : h + 1 + p * (a.n - h - 1); }

  function guardian(G, g, clock, hit, ult) {
    const { idle, attack, cast, hit: hurt } = G.anims;
    if (hit > 0) return hurt.f[clampi((1 - hit) * hurt.n, hurt.n)];
    if (ult && ult.t < ult.hitAt + .38) {
      const dt = ult.t - ult.hitAt;
      return cast.f[dt < 0 ? (ult.t < ult.hitAt * .5 ? 0 : 1) : dt < .15 ? 2 : 3];
    }
    if (g.smiteTarget) return attack.f[g.smiteCd > .09 ? 0 : 1];
    const since = clock - (g.smiteAt ?? -1);
    if (since >= 0 && since < .28) return attack.f[since < .12 ? 2 : 3];
    return idle.f[Math.floor(clock / 1.6 % 1 * idle.n)];
  }
  function enemy(e, clock) { // o：{T,f,ppm,flip,fly}
    const id = e.boss && e.look && READY.chars.includes(e.look) ? e.look : e.id || e.type, tall = TALL[id] || TALL[e.id] || 2; let an = "walk", p = 0;
    const since = clock - (e.castAt ?? -10);
    if (e._dead) { an = "down"; p = (clock - (e.deathStartedAt ?? clock)) / Math.max(.1, e.deathShow || .9); }
    else if (e.siege) { an = "cast"; p = e.siege.elapsed / e.siege.duration; }
    else if (e.castShow > 0) { an = "cast"; p = 1 - e.castShow / e.castFull; }
    else if (since >= 0 && since < .34) an = "cast";
    else if (e.hurtUntil > clock) { an = "hit"; p = 1 - (e.hurtUntil - clock) / .15; }
    else if (e.frozenUntil > clock || !e.walkDist || e.speed === 0 || e.terrainSpeed===0) an = "idle";
    if (READY.chars.includes(id)) {
      const j = meta(id); if (!j) return null; if (!j.anims[an]) an = "walk"; const a = j.anims[an];
      let i;
      // 同一波冰封的怪各自呼吸或拍翅，不共用走路格或整排同時換格。
      if (an === "idle") i = byTime(a, (clock * 1000 + (e.animSeed || 0) * total(a)) % total(a));
      else if (an === "walk") i = Math.floor((((e.walkDist || 0) / 32 / (tall * (a.stride || .9)) + (e.animSeed || 0)) % 1) * a.n);
      else if (an === "cast" && a.hit != null) {
        // 技能真的發動才會寫 castAt。凍住而中斷的招式不能演命中。
        if (e.siege || e.castShow > 0) i = Math.floor(Math.max(0,Math.min(.9999,p)) * a.hit);
        else i = a.hit + Math.floor(since / .34 * (a.n - a.hit));
      } else i = p * a.n;
      const o = sheetFrame(j, an, i); return o.T && Object.assign(o, { ppm: (j.height || j.anims.walk.h - 6) / tall, faces: j.faces || "left", tall, fly: FLY.has(id) });
    }
    return null;
  }
  function hero(h, dur, clock, skin, dir, right, ultimate) {
    const tall = HERO_TALL[h.id] || 2.35, ph = h.attackPhase && h.attackPhase !== "idle" ? h.attackPhase : null, p = ph ? Math.min(.999, Math.max(0, 1 - h.attackTimer / (dur || .1))) : 0, id = window.TDLimited?.variant(h.id, skin) || h.id;
    if (READY.chars.includes(id)) {
      const j = meta(id); if (!j) return null; const A = j.anims, idle = A.idle; let an = "idle", i = byTime(idle, ((clock + (h.animSeed || 0) * 3) * 1000) % total(idle));
      // 跟著隕石落地的時間播協同動作，不額外結算一次傷害。
      if(h.command)ultimate=h.command;
      if(h.stagger){
        const s=h.stagger;
        an=s.down && s.elapsed>.12?"down":"hit";
        const age=an==="down"?(s.elapsed-.12)/(s.duration-.12):s.elapsed/(s.down ? .12:s.duration);
        i=clampi(age*A[an].n,A[an].n);
      } else if (A.cast && ultimate && ultimate.t < ultimate.hitAt + .48) {
        an = "cast";
        const t=ultimate.t,hit=A.cast.hit,after=t-ultimate.hitAt;
        i=after<0 ? Math.floor(t/ultimate.hitAt*hit) :
          after<.13 ? hit : hit+1+Math.floor((after-.13)/.35*(A.cast.n-hit-1));
      } else if (ph) { an = "attack"; i = strike(A.attack, ph, p); } else if (h.moving) { an = "leap"; i = hop(h) * A.leap.n; }
      const o = sheetFrame(j, an, i); return o.T && Object.assign(o, { ppm: (idle.h - 8) / tall, flip: right === (j.faces !== "right"), tall, leap: an === "leap" ? hop(h) : 0, jumps: true });
    }
    return null;
  }
  const HOP = 74, hop = h => ((h.walkDist || 0) % HOP) / HOP; // 英雄追怪是一段一段躍過去的
  const tier = lv => window.TDTactics?.tier(lv) ?? (lv>=7 ? 3 : lv>=4 ? 2 : 1);
  function tower(type, lv, route) {
    if(lv>=2 && (route==="reach" || route==="split")) {
      const tex=T(window.TDTactics.sprite(type,route,lv));
      if(tex){
        // Anchor at the masonry, independent of projecting weapons.
        const foot=route==="reach" ? ({arrow:.59,cannon:.60,sniper:.66,frost:.61,tesla:.61,beacon:.55}[type]||.5) : .5;
        const tall=Math.min(tier(lv)===3?4.18:3.42,3.3*tex.h/tex.w);
        return {T:tex,f:[0,0,tex.w,tex.h,tex.w*foot,tex.h*.91],ppm:tex.h*.91/tall,tall};
      }
    }
    const id = type + tier(lv), F = READY.feet[id], t = F && T(`${DIR}t/${id}${small}.webp`); return t ? { T: t, f: [0, 0, t.w, t.h, t.w * F[0], t.h * F[1]], ppm: 96 * t.h * F[1] / (F[2] * 100), tall: F[2] * 1.04 } : null; }
  // 開打前把會出現的怪和出戰的英雄先載好；換一局就把用不到的圖還給顯示卡，手機記憶體才夠
  function sweep(keep, all) { const old = performance.now() - 45000; for (const [url, t] of tex) { const m = /assets\/stage\/c\/([^/]+)\//.exec(url); if (!m || keep.has(m[1]) || !t.ready || !all && t.at > old) continue; R.free && t.T && R.free(t.T); tex.delete(url); } }
  async function prepare(types, heroes, all) { const W = []; sweep(new Set([...types, ...heroes]), all); for (const id of new Set([...types, ...heroes])) if (READY.chars.includes(id)) { meta(id); await metas.get(id).p; const j = meta(id); for (const a of Object.values(j.anims)) { T(`${DIR}c/${id}/${a.file}`); } } for (const t of tex.values()) if (!t.ready) W.push(t.p); return Promise.all(W); }
  window.TDStageArt = { READY, stand: id => READY.stands.includes(id) ? `${DIR}hero/${id}.webp` : null, bind, T, lightFilter, enemy, guardian, hero, tower, tier, prepare, HOP, pending: () => [...tex.values()].filter(t => !t.ready).length };
})();
