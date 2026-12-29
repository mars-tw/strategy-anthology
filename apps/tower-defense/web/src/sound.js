/* 聲音：配樂、音效、環境音全部是真的音檔（assets/audio）。只聽遊戲發生什麼事，不影響規則。 */
(function () {
  "use strict";
  const DIR = "assets/audio/", get = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }, put = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const num = (k, d) => { const v = get(k, null), n = v === null ? NaN : Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : d; }; // 沒調過要給預設值，不能變成 0
  const set = { muted: get("td_audio_muted", "0") === "1", sfx: num("td_audio_volume", .8), music: num("td_music_volume", .7) };
  let ctx = null, bus = null, M = null, loading = null, want = null, cur = null, amb = null, oneShot = null, uiCue = 0;
  const buf = new Map(), pending = new Set(), live = [], lastAt = {}, turn = {};
  const running = () => !!ctx && ctx.state === "running", now = () => ctx.currentTime;
  function unlock() {
    if (set.muted) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      if (!ctx) { ctx = new AC({ latencyHint: "interactive" }); const g = (v, to) => { const n = ctx.createGain(); n.gain.value = v; n.connect(to); return n; }; const out = ctx.createDynamicsCompressor(); out.threshold.value = -8; out.ratio.value = 6; out.attack.value = .003; out.release.value = .18; out.connect(ctx.destination); bus = { out, music: g(set.music, out), sfx: g(set.sfx, out) }; bus.duckMusic = g(1, bus.music); bus.low = g(1, bus.sfx); }
      if (!M) load();
      if (ctx.state !== "running" && ctx.state !== "closed" && !document.hidden) { const p = ctx.resume(); p && p.then && p.then(() => follow()).catch(() => {}); } // iPhone 接完電話是 interrupted，一樣要叫醒
    } catch (e) {}
  }
  function load() { return loading || (loading = fetch(DIR + "audio.json").then(r => r.json()).then(j => { M = j; follow(); for (const k of ["tap", "build", "arrow", "cannon", "frost", "hit_flesh", "hit_armor", "boom", "die_small", "wave_start", "leak", "coin", "upgrade"]) (j.sfx[k] ? j.sfx[k].files : []).forEach(file); }).catch(() => { loading = null; })); }
  function file(f) { let b = buf.get(f); if (b) return b; b = { d: null, p: null }; buf.set(f, b); b.p = fetch(DIR + f).then(r => { if (!r.ok) throw Error(f); return r.arrayBuffer(); }).then(a => new Promise((ok, no) => { const p = ctx.decodeAudioData(a, ok, no); p && p.catch && p.catch(no); })).then(d => b.d = d).catch(() => { buf.delete(f); }); return b; }
  function reap() { for (let i = live.length - 1; i >= 0; i--) if (live[i].end < now()) live.splice(i, 1); }
  // 第一次解碼完就播。過場或延遲太久便略過，不把前一局的聲音帶到下一局。
  function defer(k, o, promise, b) {
    const run = window.TD?.state()?.runId, started = performance.now();
    pending.add(k);
    promise.then(() => {
      pending.delete(k);
      if (M && (!b || b.d) && performance.now() - started < 500 && window.TD?.state()?.runId === run) play(k, o, b);
    });
    return false;
  }
  function play(k, o = {}, decoded) {
    if (set.muted || !ctx || document.hidden || pending.has(k)) return false;
    if (!M) return defer(k, o, load());
    const q = M.sfx[k];
    if (!q) return false;
    const G = M.groups[q.group] || {}, t = now(), group = "g:" + q.group;
    if (q.group === "ui" && k !== "tap" && k !== "tap_main") uiCue++;
    if (t - (lastAt[k] ?? -9) < (q.gap || .03)) return false;
    // 同幀最後一隻漏怪或首領倒地，優先保留結算與關鍵提示。
    const priority = k === "win" || k === "lose" || k === "boss_down";
    if (!priority && t - (lastAt[group] ?? -9) < (G.gap || 0)) return false;
    reap();
    if (live.filter(v => v.k === k).length >= (q.max || 3)) return false;
    const mates = live.filter(v => v.g === q.group).length;
    if (G.max && mates >= G.max && !priority) return false;
    let b = decoded;
    if (!b) {
      const n = q.files.length;
      const i = turn[k] = ((turn[k] ?? Math.floor(Math.random() * n)) + 1 + Math.floor(Math.random() * Math.max(1, n - 1))) % n;
      b = file(q.files[i]);
      if (!b.d) return defer(k, o, b.p, b);
    }
    if (!running()) return false;
    if (live.length >= (M.mix.voices || 18) || G.max && mates >= G.max) {
      const pool = G.max && mates >= G.max ? live.filter(v => v.g === q.group) : live;
      const low = pool.reduce((a, b) => b.pr < a.pr ? b : a);
      if (low.pr >= (q.prio ?? 1) && !priority) return false;
      try { low.s.stop(); } catch (e) {}
      live.splice(live.indexOf(low), 1);
    }
    lastAt[k] = lastAt[group] = t;
    const s = ctx.createBufferSource(), g = ctx.createGain(), [a, z] = q.rate || [1, 1];
    s.buffer = b.d;
    s.playbackRate.value = (a + Math.random() * (z - a)) * (o.rate ?? 1);
    const gain = (q.gain ?? .7) * (o.gain ?? 1) * Math.pow(G.crowd || 1, mates);
    g.gain.value = gain;
    if (o.punch) {
      // Keep the first transient, pull the tail back before the next shot.
      g.gain.setValueAtTime(gain * o.punch, t);
      g.gain.setTargetAtTime(gain * .84, t + .048, .042);
    }
    s.connect(g);
    const output = q.group === "tower" || q.group === "hit" ? bus.low : bus.sfx;
    if (o.pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-.7, Math.min(.7, o.pan));
      g.connect(p);
      p.connect(output);
    } else g.connect(output);
    s.start();
    live.push({ k, g: q.group, pr: q.prio ?? 1, s, end: t + b.d.duration / s.playbackRate.value });
    const D = M.mix.duck;
    if (D && D.by.includes(q.group)) {
      duck(bus.low.gain, D.tower, D, b.d.duration);
      duck(bus.duckMusic.gain, D.music, D, b.d.duration);
    }
    return true;
  }
  function duck(p, v, D, dur) { const t = now(); p.cancelScheduledValues(t); p.setTargetAtTime(v, t, D.attack || .03); p.setTargetAtTime(1, t + Math.min(1.2, dur * .6), D.release || .5); }
  function stopTrack(c, fade) { if (!c) return; const t = now(); c.g.gain.cancelScheduledValues(t); c.g.gain.setTargetAtTime(0, t, fade / 3); try { c.s.stop(t + fade + .1); } catch (e) {} }
  function music(k) {
    if (k === want) return;
    want = k;
    oneShot = null;
    follow();
  }
  function follow() {
    if (!running() || !M || set.muted) return;
    const k = want;
    if (!k) { stopTrack(cur, 1.2); cur = null; return; }
    if (cur?.k === k || oneShot === k || !M.music[k]) return;
    const q = M.music[k], b = file(q.file);
    if (!b.d) { b.p.then(() => b.d && want === k && follow()); return; }
    if (!q.loop) oneShot = k;
    const beat = q.bpm ? 60 / q.bpm : 0, x = cur ? (M.mix.xfade[cur.k + ">" + k] || 0) * beat || 1.2 : .6; let at = now() + .03; if (cur && beat && M.music[cur.k].bpm === q.bpm) { const bar = beat * 4, el = now() - cur.t0; at = cur.t0 + Math.ceil(el / bar) * bar; if (at - now() > 2) at = now() + .03; }
    if (cur) { const c = cur; c.g.gain.setValueAtTime(M.music[c.k].gain, at); c.g.gain.linearRampToValueAtTime(0, at + x); try { c.s.stop(at + x + .1); } catch (e) {} } const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b.d; const L = q.loop; if (L) { s.loop = true; s.loopStart = L[0]; s.loopEnd = L[1]; } g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(q.gain, at + (cur ? x : .5)); s.connect(g); g.connect(bus.duckMusic); s.start(at, L ? L[0] : 0); cur = { k, s, g, t0: at }; s.onended = () => { if (cur && cur.s === s) cur = null; };
    for (const [n, m] of Object.entries(M.music)) if (n !== k) buf.delete(m.file); // 解開的配樂很吃記憶體，只留正在放的
  }
  function ambient(k) { if (!running() || !M || set.muted || amb && amb.k === k) return; const q = k && M.amb[k]; if (amb) { stopTrack(amb, 1); amb = null; } if (!q) return; const b = file(q.file); if (!b.d) return; const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b.d; s.loop = true; if (q.loop) { s.loopStart = q.loop[0]; s.loopEnd = q.loop[1]; } g.gain.setValueAtTime(0, now()); g.gain.linearRampToValueAtTime(q.gain ?? .3, now() + 1.5); s.connect(g); g.connect(bus.sfx); s.start(0, q.loop ? q.loop[0] : 0); amb = { k, s, g }; }

  // ---------- 遊戲發生什麼事 ----------
  const HIT = { slime: "hit_flesh", shieldman: "hit_armor", lavagolem: "hit_armor", warden: "hit_armor", thunderronin: "hit_armor", frostwolf: "hit_flesh", frostwraith: "hit_ice", mirrorling: "hit_ice" }, DIE = { slime: "die_slime", lavagolem: "die_stone", warden: "die_big", orc: "die_big", shieldman: "die_big", thunderronin: "die_big", frostwolf: "die_beast", abysshound: "die_beast", frostwraith: "die_ghost", silencer: "die_ghost", mirrorling: "die_stone" };
  const pan = o => window.TDStage && window.TDStage.st.view ? (window.TDStage.screenOf(o.x, o.y).x / innerWidth - .5) * 1.1 : 0;
  const shotRate = { arrow:.93, cannon:.86, frost:.94, tesla:.91, poison:.96, sniper:.87, arcane:.94, mortar:.86 };
  const accents = { arrow:"bow", cannon:"swing_heavy", frost:"ice_cast", tesla:"thunder_cast",
    poison:"swing_light", sniper:"shield_break", arcane:"summon", mortar:"fire_cast", support:"holy", beacon:"merge" };
  const on = {
    fire({tw}) {
      play(tw.type, { pan:pan(tw), rate:shotRate[tw.type], punch:tw.level >= 6 ? 1.24 : 1.15 });
    },
    signature({type, x, y}) {
      play(accents[type], { pan:pan({x, y}), gain:.83, rate:.88, punch:1.18 });
    },
    upgrade({tw}) {
      const evolved = tw.level === 2 || tw.level === 6 || tw.level === 10;
      const pos = pan(tw);
      play(tw.level >= 6 && evolved ? "upgrade_max" : "upgrade", {pan:pos, punch:1.13});
      play(evolved ? "boom" : "hit_armor", {pan:pos, rate:.78, gain:evolved ? .61 : .44, punch:1.2});
    },
    hit({ bullet: b }) {
      const t = b.target;
      if (!t || b._holy) return; // 女神在揮杖時已經命中，光束抵達不再播第二聲。
      const p = b._heroOwner ? {pan:pan(t)} : {pan:pan(t), rate:t.boss ? .84 : .91, punch:1.23};
      if (b.type === "mortar") play("boom_big", p);
      else if (b.type === "cannon") play("boom", p);
      else play(b.element === "ice" ? "hit_ice" : b.type === "arcane" ? "hit_arcane" : HIT[t.type] || "hit_flesh", p);
      if (b._heroOwner) heroCast(b._heroOwner, p);
    },
    heroHit: ({ h, t }) => heroCast(h, { pan: pan(t) }), kill({ e }) { play(e.boss ? "boss_down" : DIE[e.type] || "die_small", { pan: pan(e) }); if (Math.random() < .3) play("coin", { gain: .5 }); }, leak() { play("leak"); }, build() { play("build"); }, boss({ e }) {
      play("boss_enter");
      setTimeout(() => {
        const s = window.TD.state();
        if (!s.over && !e._dead && !e._leaked && s.enemies.includes(e)) play("boss_roar");
      }, 700);
    }, move({ kind }) { play({ charge: "bs_charge", throw: "bs_throw", shell: "bs_shell", mist: "bs_mist", horn: "bs_horn", gate: "bs_gate", ice: "bs_icebreath", mirror: "bs_mirror", thunder: "bs_thunder", star: "bs_star" }[kind]); }, shield: ({ e }) => play("shield_break", { pan: pan(e) }),
    skill({ id, x, y }) {
      play(id === "meteor" ? "sk_meteor_b" : "sk_" + id);
      // 隕石協同動作只混入一位英雄，避免同時疊上整隊的音效。
      if (id !== "meteor" || !window.TDStage?.st.ult) return;
      const dist = h => Math.hypot(h.x - x, h.y - y);
      const h = window.TD.state().heroes.reduce((a, b) => !a || dist(b) < dist(a) ? b : a, null);
      if (h) play("ult_" + h.id, { pan: pan(h), gain: .65 });
    }
  };
  function heroCast(h, p) { const d = window.TD.config.HEROES[h.id]; play(d.element === "fire" ? "fire_cast" : d.element === "ice" ? "ice_cast" : d.element === "thunder" ? "thunder_cast" : d.healGoddess ? "holy" : d.role === "ranged" ? "bow" : d.atk > 30 ? "swing_heavy" : "swing_light", p); }
  const KIND = { ui: "tap", wave: "wave_start", clear: "wave_clear", sell: "sell", deny: "deny", open: "open", close: "close", gem: "gem", reward: "reward", win: "win", lose: "lose" };
  function scene() { // 半秒看一次現在該放哪一首
    if (!running() || !window.TD) return;
    const s = window.TD.state();
    if (document.getElementById("mhRoot")) { music("home"); ambient(null); return; }
    if (!s) return;
    if (s.over) { music(s.victory ? "win" : null); ambient(null); return; }
    const boss = s.enemies.some(e => e.boss && !e._dead && !e._leaked);
    music(boss ? "boss" : s.stageId > 50 || !s.stageId && s.wave > 15 ? "battle_b" : "battle_a");
    const a = { plains: "plains", canyon: "plains", lava: "lava", mist: "mist", harbor: "harbor", frost: "frost", storm: "storm", crown: "storm", mirror: "mist", ruins: "plains" }[s.mapId];
    ambient("amb_" + a);
    if (s.goddess.hp / s.goddess.maxHp < .3 && !s.betweenWaves && !s.paused) play("low_hp");
  }
  setInterval(scene, 500);
  document.addEventListener("visibilitychange", () => { if (!ctx) return; if (document.hidden) { ctx.suspend && ctx.suspend().catch(() => {}); } else unlock(); });
  window.addEventListener("mars-native-state", e => { if (!ctx || !e.detail) return; if (e.detail.isActive === false) ctx.suspend && ctx.suspend().catch(() => {}); else unlock(); });
  ["pointerdown", "pointerup", "touchend", "keydown"].forEach(k => document.addEventListener(k, unlock, { capture: true, passive: true }));
  document.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("button,[role=button],summary,select");
    if (!b) return;
    const cue = uiCue;
    const sound = b.disabled || b.getAttribute("aria-disabled") === "true" ? "deny" :
      b.matches("#mhBack,[data-close],.journey-close,.hh-close") ? "close" :
      b.matches("#mhSettings,[data-book],.hh-drill") ? "open" :
      b.matches(".s-start,.main,#mhPlay,.mh-confirm,#journeyStart") ? "tap_main" : "tap";
    // 優先播放建塔、召喚等操作本身的聲音，避免按鈕音搶掉同一拍。
    setTimeout(() => { if (cue === uiCue) play(sound); }, 0);
  }, true);
  window.TDSound = { play: k => play(KIND[k] || k), on(k, d) { if (ctx && !set.muted && on[k]) on[k](d); }, music, unlock,
    get muted() { return set.muted; }, get volume() { return set.sfx; }, get musicVolume() { return set.music; }, get unlocked() { return running(); },
    setMuted(v) { set.muted = !!v; put("td_audio_muted", v ? "1" : "0"); if (!ctx) return v || unlock(); if (v) ctx.suspend().catch(() => {}); else unlock(); }, setVolume(v) { set.sfx = Number.isFinite(+v) ? Math.max(0, Math.min(1, +v)) : .8; put("td_audio_volume", set.sfx); if (bus) bus.sfx.gain.value = set.sfx; }, setMusicVolume(v) { set.music = Number.isFinite(+v) ? Math.max(0, Math.min(1, +v)) : .7; put("td_music_volume", set.music); if (bus) bus.music.gain.value = set.music; },
    debug: () => ({ state: ctx && ctx.state, track: cur && cur.k, amb: amb && amb.k, voices: live.length, ready: [...buf.values()].filter(b => b.d).length }) };
})();
