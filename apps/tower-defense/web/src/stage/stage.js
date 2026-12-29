/* 戰場畫面。規則、數值、存檔全部留在 game.js，這裡只讀狀態、收事件、畫畫面。
 * 世界座標沿用 960×640；每張地圖自己帶鏡頭矩陣（view.json），格子、路線和畫好的場景才對得上。 */
(function () {
  "use strict";
  const PXM = 32, TAU = Math.PI * 2, SINP = Math.sin(47 * Math.PI / 180), DIST = 52, W1 = [1, 1, 1], DIR = "assets/stage/";
  const SH = (() => { const a = 309 * Math.PI / 180, k = 1.30; return { x: Math.cos(a) * k * PXM, y: -Math.sin(a) * k * PXM }; })();
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, ss = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rr = (a, b) => a + (b - a) * rnd();
  const Q = new URLSearchParams(location.search), A = window.TDStageArt;
  const st = { ready: false, view: null, V: {}, T: {}, D: null, R: null, s: null, map: null, W: 0, H: 0, dpr: 1, time: 0, dt: 0, dtf: 0, ts: 1, fx: 1, cam: { x: 0, y: 0, z: 1, bx: 0, by: 0, bz: 1 }, pan: { x: 0, y: 0, z: 1 }, shake: { a: 0, t: 0, d: 1 }, sx: 0, sy: 0, insets: { t: 0, b: 0, l: 0, r: 0 }, parts: [], texts: [], decals: [], corpses: [], exits: [], danger:null, debris: [], lights: [], bolts: [], later: [], bars: [], ult: null, dim: 0, flash: 0, ripple: { x: 0, y: 0, t: 9 }, aim: null, ghost: null, gHit: 0, vis: new WeakMap(), ui: 1, reduced: false, diag: { marks: [], fallback: null, first: 0 } };
  const note = (n, ms, d) => { const q = Object.assign({ n, at: Math.round(performance.now()), ms: Math.round((ms || 0) * 10) / 10 }, d); st.diag.marks.push(q); if (st.diag.marks.length > 90) st.diag.marks.shift(); try { window.TDStageLog && window.TDStageLog(q); } catch (e) {} };

  // ---------- 鏡頭 ----------
  class View {
    constructor(name, c, tw) { this.name = name; this.s = tw / c.size[0]; this.tw = tw; this.th = c.size[1] * this.s; this.ppm = c.ppm * this.s; this.occ = c.occ || []; const P = c.P, s = this.s, m = this.m = [P[0].map(v => v * s), P[1].map(v => v * s), P[2]]; const [a, b, d] = m.map(r => [r[0], r[1], r[3]]), D = a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0]); this.inv = [(b[1] * d[2] - b[2] * d[1]) / D, (a[2] * d[1] - a[1] * d[2]) / D, (a[1] * b[2] - a[2] * b[1]) / D, (b[2] * d[0] - b[0] * d[2]) / D, (a[0] * d[2] - a[2] * d[0]) / D, (a[2] * b[0] - a[0] * b[2]) / D, (b[0] * d[1] - b[1] * d[0]) / D, (a[1] * d[0] - a[0] * d[1]) / D, (a[0] * b[1] - a[1] * b[0]) / D]; }
    proj(x, y, h, o) { const X = (x - 480) / PXM, Y = (320 - y) / PXM, m = this.m, w = m[2][0] * X + m[2][1] * Y + m[2][2] * h + m[2][3]; o.x = (m[0][0] * X + m[0][1] * Y + m[0][2] * h + m[0][3]) / w; o.y = (m[1][0] * X + m[1][1] * Y + m[1][2] * h + m[1][3]) / w; o.k = DIST / w; o.w = w; return o; }
    unproj(px, py) { const i = this.inv, w = i[6] * px + i[7] * py + i[8]; return { x: (i[0] * px + i[1] * py + i[2]) / w * PXM + 480, y: 320 - (i[3] * px + i[4] * py + i[5]) / w * PXM }; }
  }
  const _p = {}, _q = {}, C = {};
  function S(x, y, h, o) { const V = st.view, c = st.cam; o = o || C; V.proj(x, y, h || 0, o); o.x = (o.x - c.x) * c.z + st.W / 2 + st.sx; o.y = (o.y - c.y) * c.z + st.H / 2 + st.sy; o.m = V.ppm * o.k * c.z; return o; }
  function toWorld(cx, cy) { const r = st.R.cv.getBoundingClientRect(), k = st.W / r.width, c = st.cam; return st.view.unproj(((cx - r.left) * k - st.W / 2 - st.sx) / c.z + c.x, ((cy - r.top) * k - st.H / 2 - st.sy) / c.z + c.y); }
  const rightward = (x0, y0, x1, y1) => { const a = st.view.proj(x0, y0, 0, _p).x; return st.view.proj(x1, y1, 0, _q).x > a; };
  // Fit the ground as well as the units. The nominal art crop may extend
  // behind the controls, but the road and the altar must remain playable.
  function frameCam() {
    const V = st.view, I = st.insets, k = st.dpr, m = st.map;
    if (!V || !m) return;
    if (!V.frame) {
      const points = [];
      const add = (p, h) => points.push(V.proj(p.x, p.y, h, {}));
      for (const p of m.path) { add(p, 0); add(p, 1.1); }
      for (const p of m.buildPads) { add(p, 0); add(p, 1.6); }
      add(m.core, 0); add(m.core, 2.6);
      V.frame = {
        points, x0: Math.min(...points.map(p => p.x)), x1: Math.max(...points.map(p => p.x)),
        y0: Math.min(...points.map(p => p.y)), y1: Math.max(...points.map(p => p.y)),
      };
    }
    // The path is fixed. Reserve headroom for the entrance without moving the units.
    const {points, x0, x1, y1} = V.frame;
    const y0=st.bossFrame ? Math.min(V.frame.y0, ...m.path.map(pt=>{
      const foot=V.proj(pt.x,pt.y,0,{});
      return foot.y - V.ppm * Math.max(1,foot.k) * 7.55;
    })) : V.frame.y0, W = st.W, H = st.H;
    const top = I.t * k, bottom = I.b * k, left = I.l * k, right = I.r * k;
    const fw = Math.max(1, W - left - right), fh = Math.max(1, H - top - bottom);
    const scale = Math.min(fw / (x1 - x0), fh / (y1 - y0));
    // Portrait controls only occupy the upper corners. Constrain points in
    // those rows instead of reducing the width of the entire battlefield.
    let fit = scale, shift = 0;
    if (I.rail > 0) {
      const mid = (x0+x1)/2, cx = (W+left-right)/2, cy = (H+top-bottom)/2;
      for (let n=0; n<12; n++) {
        let min = left-cx+(mid-x0)*fit, max = W-right-cx-(x1-mid)*fit;
        for (const p of points) {
          const y = cy+(p.y-(y0+y1)/2)*fit;
          if (y > I.railBottom*k) continue;
          const x = cx+(p.x-mid)*fit;
          min=Math.max(min, left+I.rail*k-x);
          max=Math.min(max, W-right-I.rail*k-x);
        }
        if (min <= max) { shift=clamp(0,min,max); break; }
        fit *= .965;
      }
    }
    const c = st.cam, z = c.bz = fit * st.pan.z;
    const axis = (a,b,lo,hi,total,size,pan,offset) => {
      const centre=(a+b)/2 + ((hi-lo)/2-offset)/z;
      const half=total/(2*z), min=(b-(total/2-hi)/z), max=(a+(total/2-lo)/z);
      if (min<=max) {
        const fullLo=Math.max(min,half), fullHi=Math.min(max,size-half);
        return fullLo<=fullHi && !offset ? clamp(centre,fullLo,fullHi) : clamp(centre,min,max);
      }
      return clamp(centre+pan,Math.min(centre,half),Math.max(centre,size-half));
    };
    c.bx=axis(x0,x1,left,right,W,V.tw,st.pan.x,shift);
    c.by=axis(y0,y1,top,bottom,H,V.th,st.pan.y,0);
  }
  function snap() { frameCam(); const c = st.cam; c.x = c.bx; c.y = c.by; c.z = c.bz; }
  const side = () => innerWidth > innerHeight * 1.05 ? "L" : "P";
  function resize() { const w = innerWidth, h = innerHeight; if (!w || !h || !st.R) return; const cap = Q.get("dpr") ? +Q.get("dpr") : st.quality === "low" ? 1.5 : Math.min(w, h) > 700 ? 2 : 2.5; st.dpr = Math.min(devicePixelRatio || 1, cap); st.W = Math.round(w * st.dpr); st.H = Math.round(h * st.dpr); st.R.cv.width = st.W; st.R.cv.height = st.H; st.R.resize(st.W, st.H); st.pan = { x: 0, y: 0, z: 1 }; if (st.map) useView(); }

  // ---------- 載入 ----------
  const viaBlob = (u, raw) => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.blob(); }).then(b => createImageBitmap(b, { premultiplyAlpha: raw ? "none" : "default", colorSpaceConversion: "none" }));
  const img = (u, raw) => { const t = performance.now(); return viaBlob(u, raw).catch(() => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("讀不到 " + u)); i.src = u; })).then(i => { note("image", performance.now() - t, { name: u }); return i; }, e => { note("image-failed", performance.now() - t, { name: u, why: String(e.message || e) }); throw e; }); };
  const small = () => Math.min(innerWidth, innerHeight) <= 700 ? "_m" : "";
  function useView() { const n = side(), id = st.map.id, key = id + n; if (!st.V[key]) { st.V[key] = "wait"; loadView(id, n).then(v => { st.V[key] = v; if (st.map && st.map.id === id && side() === n) { st.view = v; snap(); st.onview && st.onview(); } }).catch(e => { delete st.V[key]; note("map-failed", 0, { why: String(e) }); setTimeout(() => { if (st.map && st.map.id === id && !st.view) useView(); }, 1500); }); } if (st.V[key] !== "wait") { st.view = st.V[key]; snap(); } }
  async function loadView(id, n) {
    const R = st.R;
    for (const k of Object.keys(st.V)) if (!k.startsWith(id) && st.V[k] !== "wait") { const T = st.V[k].T; for (const t of Object.values(T)) R.free && t && R.free(t); delete st.V[k]; } // 只留現在這張地圖
    const j = await fetch(`${DIR}m/${id}/view.json`).then(r => r.json()), c = j.views[n], d = `${DIR}m/${id}/${n}_`, gl = R.kind === "webgl", [b, o, k, f] = await Promise.all([img(d + `base${small()}.webp`), c.occ.length ? img(d + "occ.webp") : null, gl ? img(d + "msk.webp", true) : null, gl ? img(d + "flow.webp", true).catch(() => null) : null]); const v = new View(n, c, b.width); v.frame = null; v.lamps = (j.lamps || []).map(l => ({ x: l[0] * PXM + 480, y: 320 - l[1] * PXM, h: l[2], s: rnd() * 9 })); v.tone = j.light || {}; v.T = { base: R.tex(b), mask: k && R.tex(k, { data: 1 }), flow: f && R.tex(f, { data: 1 }), occ: o && R.tex(o) }; v.T.w = v.tw; v.T.h = v.th; return v;
  }

  const TRY = "td_gl_try", VER = "2", LIMIT = 5000, canvas = () => { const c = document.createElement("canvas"); c.id = "stageCanvas"; c.setAttribute("aria-label", "戰場"); return c; };
  function to2d(why) { st.diag.fallback = why; note("fallback", 0, { why }); const old = document.getElementById("stageCanvas"), c = canvas(); if (old) old.replaceWith(c); else document.body.appendChild(c); api.onswap && api.onswap(c); return new window.TDStageBackends.C2D(c); }
  // 能用 WebGL 就用。試跑卡住、著色器有錯、連兩次開到一半就死掉，都改用 Canvas 2D。
  async function choose() {
    const B = window.TDStageBackends, cv = canvas(); document.body.appendChild(cv); if (Q.get("backend") === "2d") return new B.C2D(cv);
    let n = 0; try { const v = (localStorage.getItem(TRY) || "").split("|"); n = v[0] === VER ? +v[1] || 0 : 0; } catch (e) {} if (n >= 2) return to2d("前兩次開 WebGL 都沒有完成");
    const mark = k => { try { k ? localStorage.setItem(TRY, VER + "|" + k) : localStorage.removeItem(TRY); } catch (e) {} }, p = await B.GL.probe(LIMIT); note("gl-probe", p.ms, { state: p.state, last: p.last, why: p.why }); if (p.state === "timeout") return to2d("試跑 WebGL 卡在 " + p.last); if (p.state === "failed") return to2d("著色器編不過：" + p.why);
    mark(n + 1); try { const R = await B.GL.create(cv, LIMIT, note); mark(0); return R; } catch (e) { mark(0); return to2d(String(e && e.message || e)); }
  }
  function watch(R) { if (R.kind !== "webgl") return; if (Q.get("post") === "0") R.post = false; let k = 0; const again = async make => { clearTimeout(k); st.R = await make(); st.T = {}; st.V = {}; st.view = null; watch(st.R); await shared(); resize(); st.ready = true; st.lost = false; }; R.cv.addEventListener("webglcontextlost", e => { e.preventDefault(); st.ready = false; st.lost = true; note("gl-lost"); k = setTimeout(() => again(async () => to2d("顯示資源被收回，四秒沒有還")).catch(x => console.error(x)), 4000); }, { once: true }); R.cv.addEventListener("webglcontextrestored", () => { clearTimeout(k); note("gl-restored"); again(() => window.TDStageBackends.GL.create(R.cv, LIMIT, note).catch(x => to2d(String(x && x.message || x)))).catch(x => console.error(x)); }, { once: true }); }
  async function shared() { const R = st.R, D = st.D; A.bind(R, img); await Promise.all(Object.keys(D.sheets).map(async k => { const q = D.sheets[k], im = await img(DIR + (small() && q.m ? q.m : q.file)), t = st.T[k] = R.tex(im, { mip: k !== "fx" }); t.k = t.w / q.size[0]; t.w = q.size[0]; t.h = q.size[1]; })); const sk = st.T.skills = R.tex(await img(DIR + "ui/skills.webp")); sk.noTint = true; st.fxt = {}; await Promise.all([["fx_tower", 3072, 1920], ["fx_skill", 4096, 1024]].map(async ([n, w, h]) => { const [i, j] = await Promise.all([img(DIR + n + small() + ".webp"), fetch(DIR + n + ".json").then(r => r.json())]), t = R.tex(i, { mip: true }); t.k = t.w / w; t.w = w; t.h = h; for (const k in j) st.fxt[k] = Object.assign(j[k], { T: t }); })); [st.T.level, st.lvAt] = await Promise.all([img(DIR + "ui/level.webp").then(i => R.tex(i, { mip: true })), fetch(DIR + "ui/level.json").then(r => r.json())]); const wc = document.createElement("canvas"); wc.width = wc.height = 4; const g = wc.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 4, 4); st.T.white = R.tex(wc); if (R.kind === "canvas2d") R.lightTex = true; glyphs(); }
  async function boot() { note("stage-boot"); st.R = await choose(); watch(st.R); st.D = await fetch(DIR + "stage.json").then(r => r.json()); await shared(); addEventListener("resize", () => setTimeout(resize, 30)); resize(); st.ready = true; note("stage-ready", 0, { by: st.R.kind }); api.onready && api.onready(); }
  function glyphs() { const c = document.createElement("canvas"), s = 96, ch = "0123456789!+"; c.width = s * ch.length; c.height = s * 3; const g = c.getContext("2d"), cols = [["#ffffff", "#ffe9a8", "#4a2408"], ["#fff3b8", "#ff7a1c", "#4d0a02"], ["#fff6d8", "#ffc93c", "#3a1c02"]]; g.font = `900 ${s * .72}px "Arial Black","Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round"; st.gw = {}; cols.forEach((k, r) => [...ch].forEach((t, i) => { const x = i * s + s / 2, y = r * s + s * .54; g.lineWidth = s * .30; g.strokeStyle = "#0b0408"; g.strokeText(t, x, y); g.lineWidth = s * .13; g.strokeStyle = k[2]; g.strokeText(t, x, y); const q = g.createLinearGradient(0, r * s + 18, 0, r * s + s - 18); q.addColorStop(.1, k[0]); q.addColorStop(.85, k[1]); g.fillStyle = q; g.fillText(t, x, y); st.gw[t] = [i * s, Math.min(1, g.measureText(t).width / s * 1.08)]; })); st.T.num = st.R.tex(c, { mip: true }); st.T.num.gs = s; }
  function setMap(map) { if (st.map && st.map.id === map.id && st.view) return; st.map = map; st.parts.length = st.decals.length = st.corpses.length = st.debris.length = st.bolts.length = st.texts.length = st.later.length = 0; st.ult = null; st.view = null; st.pan = { x: 0, y: 0, z: 1 }; if (st.R) useView(); }

  // ---------- 畫圖小工具 ----------
  function spr(T, f, x, y, s, flip, t, a, add, fl) { const w = f[2] * s, h = f[3] * s, px = (flip ? f[2] - f[4] : f[4]) * s, x0 = x - px, y0 = y - f[5] * s; st.R.quad(T, f, x0, y0, x0 + w, y0, x0 + w, y0 + h, x0, y0 + h, t[0], t[1], t[2], a, add || 0, fl || 0, flip); }
  function shadow(T, f, x, y, ppm, flip, a, len, offset=0) { const o = S(x, y, 0, _p); o.x+=offset; const s = o.m / ppm, hm = f[5] / ppm * (len || 1), t = S(x + SH.x * hm, y + SH.y * hm, 0, _q), vx = t.x + offset - o.x, vy = t.y - o.y, k = (f[3] - f[5]) / Math.max(1, f[5]), px = (flip ? f[2] - f[4] : f[4]) * s, w = f[2] * s, ox = o.x - px, oy = o.y; st.R.quad(T, f, ox + vx, oy + vy, ox + vx + w, oy + vy, ox + w - vx * k, oy - vy * k, ox - vx * k, oy - vy * k, 0, 0, 0, a, 0, 0, flip); const F = st.D.fx.shadow, r = w * .34; st.R.quad(st.T.fx, F, o.x - r, o.y - r * .42, o.x + r, o.y - r * .42, o.x + r, o.y + r * .42, o.x - r, o.y + r * .42, 0, 0, 0, a * 1.2, 0, 0, false); }
  const has = k => !!(st.fxt && st.fxt[k]); // 手繪的塔特效，名稱是 塔_fire／_fly／_hit
  function board(key, x, y, h, size, o) { const own = has(key), F = own ? st.fxt[key] : st.D.fx[key], c = S(x, y, h, _p), s = size * c.m, f = o.f ? [F[0] + (o.f % F[4]) * F[2], F[1] + Math.floor(o.f / F[4]) * F[3], F[2], F[3]] : F, w = s / 2 * (o.sx || 1), hh = s / 2 * (o.sy || 1) * f[3] / f[2], r = o.rot || 0, ca = Math.cos(r), sa = Math.sin(r), X = (a, b) => c.x + a * ca - b * sa, Y = (a, b) => c.y + (o.ay || 0) * s + a * sa + b * ca, t = o.c || W1; st.R.quad(own ? F.T : st.T.fx, f, X(-w, -hh), Y(-w, -hh), X(w, -hh), Y(w, -hh), X(w, hh), Y(w, hh), X(-w, hh), Y(-w, hh), t[0], t[1], t[2], o.a == null ? 1 : o.a, o.add ?? 1, 0, o.flip); }
  function ground(key, x, y, r, o) { const F = st.D.fx[key], t = o.c || W1, P = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const p = S(x + a * r, y + b * r, .03, {}); return p; }); st.R.quad(st.T.fx, F, P[0].x, P[0].y, P[1].x, P[1].y, P[2].x, P[2].y, P[3].x, P[3].y, t[0], t[1], t[2], o.a == null ? 1 : o.a, o.add || 0, 0, false); }
  function streak(ax, ay, bx, by, w, c, a, key, T, F) { F = F || st.D.fx[key || "trail"]; const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w, ny = dx / l * w; st.R.quad(T || st.T.fx, F, ax + nx, ay + ny, bx + nx, by + ny, bx - nx, by - ny, ax - nx, ay - ny, c[0], c[1], c[2], a, 1, 0, false); }
  function light(x, y, h, R, c, life) { st.lights.push({ x, y, h, R, c, t: 0, v: 1, life: life || 0 }); }
  function part(p) { if (st.parts.length > (st.quality === "low" ? 160 : 420)) st.parts.splice(0, 40); st.parts.push(Object.assign({ x: 0, y: 0, h: 0, vx: 0, vy: 0, vh: 0, g: 0, drag: 0, t: 0, life: 1, size: .3, grow: 0, rot: 0, vr: 0, key: "glow", add: 1, a: 1, c: W1 }, p)); }
  function num(v, x, y, k) { if (st.texts.length > 34) st.texts.shift(); st.texts.push({ s: String(v), x: x + rr(-9, 9), y, h: 2, t: 0, k: k || 0, dx: rr(-.35, .35) }); }
  const vis = e => { let v = st.vis.get(e); if (!v) st.vis.set(e, v = { kick: 0, kx: 0, fl: 0, n: 0, px: e.x, py: e.y }); return v; };
  const litAt = (x, y) => { let r = 0, g = 0, b = 0; for (const l of st.lights) { const d = Math.hypot(x - l.x, y - l.y) / PXM / l.R; if (d < 1) { const k = (1 - d * d) * (1 - d * d) * l.v; r += l.c[0] * k; g += l.c[1] * k; b += l.c[2] * k; } } const m = 1.06 - st.dim * .55; return [m + Math.min(1, r * .3), m + Math.min(1, g * .3), m + Math.min(1, b * .3)]; };
  const depth = (x, y) => st.view.proj(x, y, 0, _p).w;

  // ---------- 怪、英雄、女神、塔 ----------
  // Nominal heights are based on the actor's measured standing height, not sheet bounds.
  // Limit perspective for the largest and smallest actors. Elite seals do not change size.
  function BIG(e,o) {
    const tall=o?.tall || (e.boss?3.4:2);
    const perspective=st.view.proj(e.x,e.y,0,{}).k;
    const meters=e.boss?7.2:clamp(tall*1.11+(e.event?.id==="elite" ? .15 : 0),1.82,2.18);
    return meters / tall * (e.boss?Math.max(1,1/perspective):Math.min(1,1/perspective));
  }
  function roomForLabel(box, others, pad) {
    return !others.some(b=>box.x<b.x+b.w+pad && box.x+box.w>b.x-pad &&
      box.y<b.y+b.h+pad && box.y+box.h>b.y-pad);
  }
  function assignLane(e,x,y) {
    const foot=S(x,y,0,{}), k=st.dpr*st.ui, v=vis(e);
    if (v.lane==null) {
      const available=[0,-11,11,-19,19];
      v.lane=e.boss ? 0 : available.find(n=>st.feet.every(f=>Math.abs(f.y-foot.y)>23*k || Math.abs(f.x-foot.x-n*k)>10*k)) ?? 0;
    }
    const dx=clamp(v.lane*k,Math.min(0,22*k-foot.x),Math.max(0,st.W-foot.x-22*k));
    v.offset=dx/k; st.feet.push({x:foot.x+dx,y:foot.y});
    return dx;
  }
  function enemyItem(e, al, list) {
    const o = A.enemy(e, st.s.clock), v = vis(e), x = lerp(e._renderPrevX ?? e.x, e.x, al), y = lerp(e._renderPrevY ?? e.y, e.y, al); if (!o) return; if (Math.hypot(x - v.px, y - v.py) > .05 || v.right == null) v.right = rightward(v.px, v.py, x + (e.vx || .01), y + (e.vy || 0)); o.flip = v.right !== (o.faces === "right"); v.flip = o.flip; v.px = x; v.py = y;
    const lane=assignLane(e,x,y), k = BIG(e,o), c = st.s.clock, frozen = e.frozenUntil > c, slow = e.slowUntil > c, poison = e.poisonStacks && e.poisonStacks.length || e.poison && e.poison.length, z = o.fly ? 1.1 + .16 * Math.sin(st.time * 5 + (e.animSeed || 0) * 9) : 0; let fl = 0; if (v.fl > 0) { fl = Math.min(.55, v.fl * 5); v.fl -= st.dtf; } if (v.kick > 0) v.kick -= st.dtf * 6; const kick = Math.max(0, v.kick) * .12, t = frozen ? [.50, .80, 1.25] : slow ? [.68, .86, 1.08] : poison ? [.78, 1.06, .72] : W1, ppm = o.ppm / k;
    list.push({ d: depth(x, y), layer: 2, sh: () => shadow(o.T, o.f, x, y, ppm, o.flip, o.fly ? .26 : .42, undefined, lane), draw: () => { const q = S(x, y, z, _p), s = q.m / ppm, L = litAt(x, y); const X = q.x + lane + kick * v.kx * q.m, Y = q.y; if (st.R.kind === "webgl" && !st.reduced && st.quality!=="low") for (const [a, b] of [[-1, 0], [1, 0], [0, -1]]) spr(o.T, o.f, X + a * 1.3 * st.dpr, Y + b * 1.3 * st.dpr, s, o.flip, e.boss ? [1, .30, .12] : [1, .86, .55], .55, .25, 1); spr(o.T, o.f, X, Y, s, o.flip, [L[0] * t[0] * 1.1, L[1] * t[1] * 1.1, L[2] * t[2] * 1.1], 1, 0, fl); } });
    const top = o.tall * k * .72 + z; if (frozen && rnd() < st.dtf * 9) part({ x: x + rr(-10, 10), y, h: rr(.1, top * .8), life: .5, size: .5, key: "star", c: [.55, .85, 1], a: .8 }); if (slow && rnd() < st.dtf * 5) part({ x: x + rr(-12, 12), y: y + rr(-6, 6), h: .12, vh: .1, life: .8, size: .8, key: "puff", c: [.5, .85, 1], a: .35 }); if (poison && rnd() < st.dtf * 7) part({ x: x + rr(-9, 9), y, h: rr(.2, top * .7), vh: .6, life: .7, size: .26, key: "glow", c: [.4, 1, .3], a: .9 }); if (e.vulnUntil > c && rnd() < st.dtf * 5) part({ x: x + rr(-8, 8), y, h: top + .1, vh: .2, life: .6, size: .3, key: "star", c: [.9, .5, 1] });
    const life = e.hp + (e.shield || 0); if (v.life > life + .01) v.hurt = st.time; v.life = life;
    const point=S(x,y,z,{}), height=point.m * k * o.tall;
    v.body={x:point.x+lane,top:point.y-Math.max(height,o.f[5]*point.m/ppm),bottom:point.y,height};
    if(e.boss) st.bossBodies.push(v.body);
    if (e.boss || v.hurt != null) st.bars.push({ x, y, y0:point.y, body:v.body, p: clamp(e.hp / e.maxHp, 0, 1), s: e.maxShield ? clamp(e.shield / e.maxShield, 0, 1) : 0, b: e.boss, w: e.boss ? 2.6 : .85, v });
  }
  function heroItem(h, al, list) {
    const v = vis(h), x = lerp(h._renderPrevX ?? h.x, h.x, al), y = lerp(h._renderPrevY ?? h.y, h.y, al), tg = h.attackTarget && !h.attackTarget._dead ? h.attackTarget : null; const look = (x0, y0, x1, y1) => { const a = st.view.proj(x0, y0, 0, _p), ax = a.x, ay = a.y, b = st.view.proj(x1, y1, 0, _q), dx = b.x - ax, dy = b.y - ay; v.right = dx > 0; v.dir = Math.abs(dx) > Math.abs(dy) ? dx > 0 ? "right" : "left" : dy > 0 ? "down" : "up"; }; if (h.command) look(x,y,h.command.x,h.command.y); else if (tg) look(x, y, tg.x, tg.y); else if (Math.hypot(x - v.px, y - v.py) > .3) look(v.px, v.py, x, y); v.px = x; v.py = y; const TD = window.TD, o = A.hero(h, TD.heroMotion.duration(TD.config.HEROES[h.id], h.attackPhase), st.time, st.s.growth && st.s.growth.skins && st.s.growth.skins[h.id], v.dir || "down", !!v.right, st.ult); if (!o) return; const c = (TD.config.HEROES[h.id].color || "#ffd76a").match(/\w\w/g).map(q => parseInt(q, 16) / 255), ppm = o.ppm / 1.2, z = 0;
    if (o.leap && v.leap > .7 && o.leap < .3) { dust(x, y, 6, .7); shake(1.2, .1); } else if (o.leap && !(v.leap > 0)) dust(x, y, 5, .6); v.leap = o.leap; if (o.leap > .2 && o.leap < .8 && rnd() < st.dtf * 26) (st.trail = st.trail || []).push({ o, x, y, z, ppm, t: 0, c });
    list.push({ d: depth(x, y) - .01, layer: 3, sh: () => { ground("glow", x, y, 26, { c, a: .20, add: 1 }); shadow(o.T, o.f, x, y, ppm, o.flip, .42 * (1 - z * .4)); }, draw: () => { const q = S(x, y, z, _p), s = q.m / ppm, L = litAt(x, y); if (st.R.kind==="webgl" && !st.reduced && st.quality!=="low") {
      for(const dx of [-1,1]) spr(o.T,o.f,q.x+dx*1.5*st.dpr,q.y,s,o.flip,[.22,.95,1],.67,.1,1);
    }
    spr(o.T, o.f, q.x, q.y, s, o.flip, L.map(n => n * 1.08), 1, 0, 0); } });
  }
  function trails(dt, list) { st.trail = (st.trail || []).filter(t => (t.t += dt) < .26); for (const t of st.trail) list.push({ d: depth(t.x, t.y) + .1, layer:2, draw: () => { const q = S(t.x, t.y, t.z, _p); spr(t.o.T, t.o.f, q.x, q.y, q.m / t.ppm, t.o.flip, t.c, .42 * (1 - t.t / .26), .6, .5); } }); }
  const EL = { arrow: [1, .82, .5], sniper: [.75, .9, 1], poison: [.45, 1, .3], cannon: [1, .42, .10], mortar: [1, .5, .12], frost: [.32, .74, 1], arcane: [.78, .42, 1], tesla: [.62, .52, 1], support: [1, .86, .42], beacon: [1, .38, .42] };
  function towerItem(tw, al, list) {
    const o = A.tower(tw.type, tw.level, tw.route), v = vis(tw), x = tw.x, y = tw.y, el = EL[tw.type]; if (!o) return; if (v.born == null) v.born = st.time > 1 && st.s.clock > .1 ? 0 : 1; v.born = Math.min(1, v.born + st.dt * 2.8); v.kick = Math.max(0, v.kick - st.dtf * 6); v.glow = Math.max(0, (v.glow || 0) - st.dtf * 4); const up = 1 - Math.pow(1 - v.born, 3), z = (1 - up) * 3, off = tw.stunnedUntil > st.s.clock || tw.mutedUntil > st.s.clock, fk = .85 + .15 * Math.sin(st.time * 8 + tw.order * 4), tr = A.tier(tw.level); if (!off) light(x, y, 1.2, 1.5 + tr * .5, el.map(c => c * .16 * tr * fk + c * v.glow));
    list.push({ d: depth(x, y) - .25, layer: 1, sh: () => shadow(o.T, o.f, x, y, o.ppm, false, .40 * up, .62), draw: () => { const q = S(x, y, z, _p), s = q.m / o.ppm, L = litAt(x, y), d = off ? .5 : 1, r = v.kick * .135; spr(o.T, [...o.f], q.x, q.y + r * q.m, s, false, L.map(n => n * 1.05 * d), 1, 0, v.up > 0 ? Math.min(.8, v.up) : 0); if (v.up > 0) v.up -= st.dt * 1.6; if (off) board("puff", x, y, o.tall * .8, 1.5, { c: [.5, .5, .6], a: .4, add: 0, rot: st.time }); else if (has(tw.type + "_aura")) board(tw.type + "_aura", x, y, o.tall * .8, 2.2 + tr * .4, { f: Math.floor(st.time * 9 + tw.order) % 8, a: .8, add: .3, ay: .36 }); else if (tr > 1) board("glow", x, y, o.tall * .72, .7 + tr * .35, { c: el, a: (.10 + .07 * tr) * fk + v.glow * .5 }); } });
    st.lv.push({ x, y, n: tw.level, tr }); if (st.s.selectedTower === tw) st.sel = { x, y, r: window.TD.towerStat(tw, "range"), min:window.TD.towerStat(tw,"minRange"), c: el, support:tw.type==="support" };
  }
  function goddessItem(s, list) { const G = st.D.goddess, g = s.goddess, f = A.guardian(G, g, s.clock, st.gHit, st.ult), x = g.x, y = g.y, z = .4 + .05 * Math.sin(st.time * 1.4), ppm = G.ppm / 1.25; list.push({ d: depth(x, y) - .3, layer: 1, sh: () => shadow(st.T.c_goddess, f, x, y, ppm, false, .3), draw: () => { board("glow", x, y, z + 1.3, 3.6 + .2 * Math.sin(st.time * 2), { c: [1, .66, .26], a: .2 }); const q = S(x, y, z, _p); spr(st.T.c_goddess, f, q.x, q.y, q.m / ppm, false, litAt(x, y), 1, 0, st.gHit * .5); } }); if (rnd() < st.dtf * 5) part({ x: x + rr(-34, 34), y: y + rr(-30, 30), h: rr(0, .5), vh: rr(.3, .8), life: rr(1.2, 2.2), size: rr(.08, .16), c: [1, .82, .42] }); }

  // ---------- 事件 ----------
  const topOf = tw => ({ x: tw.x, y: tw.y, h: [2, 2.4, 2.7][A.tier(tw.level) - 1] });
  const sparks = (x, y, h, n, v, c, s) => { for (let i = 0; i < n; i++) part({ x, y, h, vx: rr(-v, v), vy: rr(-v, v), vh: rr(.6, 3), g: 7, life: rr(.18, .36), size: rr(.16, .3) * (s || 1), key: "spark", stretch: 1, c }); };
  const star = (x, y, h, size, c, life) => part({ x, y, h, key: "star", life: life || .12, size, c });
  const on = {
    terrain(p) { part(p); },
    signature({tw,type,title,x,y,targets}) {
      const c=EL[type], m=topOf(tw);
      vis(tw).glow=1.5;
      star(m.x,m.y,m.h,2.7,c,.24);
      light(x,y,1,4.8,c,.46);
      if(st.time-(st.lastCall??-3)>1.65 && !st.ult && !st.aim){
        window.TDHud?.tip(title); st.lastCall=st.time;
      }
      if(type==="cannon"||type==="mortar") {
        boom(x,y,1.4); shake(5,.24);
        if(type==="mortar" && targets[1]) boom(targets[1].x,targets[1].y,1.25);
      }
      for(const [i,t] of targets.slice(0,st.reduced?2:6).entries()){
        const p={x:t.x,y:t.y,h:type==="support"?2:.88};
        if(type==="tesla"||type==="arcane") arc(i?{x:targets[i-1].x,y:targets[i-1].y,h:.9}:m,p,.21,1.18);
        if(type==="frost") frost(t.x,t.y,.95);
        if(type==="arrow"||type==="sniper") {
          part({...p,h:2.7,vh:-13,life:.19,key:"spark",size:.54,stretch:1,c});
        }
        if(type==="support"||type==="beacon"||type==="poison")
          part({...p,key:type==="poison"?"puff":"ray",vh:1.1,life:.54,size:2.1,c,a:.82});
        star(t.x,t.y,p.h,1.7,c,.22);
        sparks(t.x,t.y,p.h,st.reduced?2:6,75,c,1.22);
      }
    },
    fire({ tw, target, bullet }) { const v = vis(tw), m = topOf(tw), c = EL[tw.type]; v.kick = v.glow = 1; if(!st.reduced)sparks(m.x,m.y,m.h,3,48,c,1.1); Object.assign(bullet, { _sx: m.x, _sy: m.y, _sh: m.h, _k: tw.type, _lv: A.tier(tw.level) }); if (has(tw.type + "_fire")) { S(m.x, m.y, m.h, _p); S(target.x, target.y, .9, _q); part({ ...m, key: tw.type + "_fire", fr: tw.type === "arrow" || tw.type === "poison" ? 2 : 4, life: tw.type === "arrow" ? .1 : .2, size: 1.7 + .25 * A.tier(tw.level), add: .12, rot: tw.type === "mortar" ? 0 : Math.atan2(_q.y - _p.y, _q.x - _p.x) }); light(m.x, m.y, 1.8, 4.4, c.map(q => q * 1.2), .18); if (tw.type === "mortar") shake(2, .15); return; } star(m.x, m.y, m.h, tw.type === "arrow" ? .8 : 1.5, c, .1); if (tw.type === "cannon" || tw.type === "mortar") { const b = tw.type === "mortar"; light(m.x, m.y, 1.6, b ? 6 : 4.6, [1.7, .66, .13], .2); part({ ...m, key: "boom", fr: 14, life: .26, size: b ? 1.7 : 1.15, add: .75 }); for (let i = 0; i < (b ? 9 : 5); i++) part({ ...m, vx: rr(-24, 24), vy: rr(-24, 24), vh: rr(.2, b ? 2.2 : .9), drag: 3, key: "dust", fr: 24, life: rr(.6, 1), size: rr(.5, .9), add: 0, a: .5, c: [.7, .68, .7] }); if (b) shake(2, .15); } else if (tw.type === "poison") for (let i = 0; i < 4; i++) part({ ...m, vx: rr(-20, 20), vy: rr(-20, 20), vh: .8, key: "puff", life: .6, size: .7, c: [.4, .9, .3], a: .4, add: .3 }); else light(m.x, m.y, 2, 3.4, c.map(q => q * .7), .16); },
    hit({ bullet: b, targets }) { const t = b.target, k = b._heroOwner ? "hero" : b._k; if (!t) return; const v = vis(t); v.kx = clamp((t.x - (b._sx ?? b.x)) / 60, -1, 1); const c = EL[k] || [1, .8, .4], n = b._lv || 1; if(!st.reduced && k!=="hero") { sparks(t.x,t.y,.85,3+n,76,c,1.15); light(t.x,t.y,.9,2,c,.13); }
      const low = k === "frost" || k === "poison" || k === "mortar", drawn = (e, z) => { part({ x: e.x, y: e.y, h: low ? .05 : .85, ay: low ? -.35 : 0, sort: low ? 1 : 0, key: k + "_hit", fr: 6, life: { mortar: .75, poison: .65, frost: .55 }[k] || .4, size: z, add: .12, fade: 1, rot: low || k === "cannon" ? 0 : rr(-.5, .5) }); light(e.x, e.y, 1, z * 1.4, c.map(q => q * 1.4), .26); };
      if (has(k + "_hit")) { const z = { mortar: 5, cannon: 3.1, sniper: 2.6, poison: 3, frost: 2.6, tesla: 2.3, arrow: 1.5 }[k] || 2; if (k === "tesla") { let a = { x: b.x, y: b.y, h: 1.6 }; (targets || [t]).slice(0, 5).forEach((e, i) => { arc(a, { x: e.x, y: e.y, h: .9 }, i ? .24 : .16, .6 + n * .12); a = { x: e.x, y: e.y, h: .9 }; drawn(e, z * (1 + n * .08)); }); return; } drawn(t, z * (.88 + n * .12)); if (k === "cannon" || k === "mortar") { const w = k === "mortar" ? 1.9 : 1; st.decals.push({ x: t.x, y: t.y, r: 30 * w, t: 0, life: 5 }); chunks(t.x, t.y, 5 * w, .75 * w); dust(t.x, t.y, 4 * w, .8 * w); shake(2.6 * w, .18); } else if (k === "frost") debrisOf(st.D.props.ice, t.x, t.y, 5, 80, .8, .2); return; }
      if (k === "cannon") boom(t.x, t.y, 1 + n * .12); else if (k === "mortar") { boom(t.x, t.y, 1.9); dust(t.x, t.y, 12, 1.5); chunks(t.x, t.y, 12, 1.1); shake(6, .3); } else if (k === "arrow") { sparks(t.x, t.y, 1, 6, 70, c); star(t.x, t.y, 1, 1.2, c, .09); } else if (k === "sniper") { sparks(t.x, t.y, 1.2, 14, 120, [.8, .92, 1], 1.3); star(t.x, t.y, 1.2, 2.8, [.8, .92, 1], .14); light(t.x, t.y, 1.2, 3, [.7, .9, 1.2], .15); } else if (k === "poison") { for (let i = 0; i < 9; i++) part({ x: t.x, y: t.y, h: .7, vx: rr(-50, 50), vy: rr(-50, 50), vh: rr(0, 1.4), drag: 2, key: "puff", life: rr(.6, 1.2), size: rr(.7, 1.3), grow: .5, c: [.34, .86, .24], a: .5, add: .25, sort: 1, rot: rr(0, 6) }); light(t.x, t.y, 1, 2.6, [.2, .8, .15], .4); } else if (k === "frost") frost(t.x, t.y, .85 + n * .15); else if (k === "arcane") { star(t.x, t.y, 1.2, 2.4, [.85, .5, 1], .2); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; part({ x: t.x + Math.cos(a) * 26, y: t.y + Math.sin(a) * 26, h: 1.1, vx: -Math.cos(a) * 60, vy: -Math.sin(a) * 60, life: .35, size: .3, c: [.8, .45, 1] }); } light(t.x, t.y, 1.2, 2.8, [.7, .3, 1.2], .25); }
      else if (k === "tesla") { let a = { x: b.x, y: b.y, h: 1.6 }; (targets || [t]).slice(0, 5).forEach((e, i) => { arc(a, { x: e.x, y: e.y, h: .9 }, i ? .24 : .18, .7 + n * .15); a = { x: e.x, y: e.y, h: .9 }; light(e.x, e.y, 1, 2.6, [.55, .45, 1.2], .16); star(e.x, e.y, .9, 1.7, [.8, .74, 1]); sparks(e.x, e.y, .8, 4, 80, [.8, .75, 1], .8); }); } else if (k === "hero") heroHit(b._heroOwner, t); },
    damage({ e, amount, mult, source }) { const v = vis(e); v.fl = .10; v.kick = 1; if (amount < 1) return; const k = source === "skill" || mult >= 1.4 ? 1 : 0, o = v.num; if (o && o.k === k && o.t < .34 && st.texts.includes(o)) { o.v += amount; o.s = String(Math.round(o.v)); return; } if (!k && st.texts.length > 16) return; num(Math.round(amount), e.x, e.y, k); v.num = st.texts[st.texts.length - 1]; v.num.v = amount; v.num.owner=v; }, // 同一隻連續挨打就加在一起，滿場都是數字反而看不清
    heroHit({ h, t }) { heroHit(h, t); },
    kill({ e }) { const v = vis(e); st.corpses.push({ e, t: 0, clock: st.s.clock, flip: v.flip, offset:v.offset||0, k: BIG(e,A.enemy(e,st.s.clock)), vx: v.kx * 30 }); if (st.corpses.length > 26) st.corpses.shift(); for (let i = 0; i < (e.boss ? 40 : 7); i++) part({ x: e.x + rr(-9, 9), y: e.y + rr(-9, 9), h: rr(.2, 1.2), vx: rr(-26, 26), vy: rr(-26, 26), vh: rr(.6, e.boss ? 4 : 1.8), life: rr(.5, 1.1), size: rr(.14, .32), c: [1, .74, .34] }); if (e.boss) { boom(e.x, e.y, 2.2); dust(e.x, e.y, 18, 2); chunks(e.x, e.y, 18, 1.3); shake(16, .8); st.flash = st.reduced ? .08 : .35; st.ripple = { x: e.x, y: e.y, t: 0 }; } },
    build({ tw }) { vis(tw).born = 0; st.later.push({ t: .32, f: () => { dust(tw.x, tw.y, 10, 1); shake(3, .22); for (let i = 0; i < 12; i++) part({ x: tw.x + rr(-22, 22), y: tw.y + rr(-18, 18), h: 0, vh: rr(1.5, 3.4), life: rr(.4, .8), size: rr(.14, .26), c: [1, .82, .4] }); } }); },
    upgrade({ tw }) { const v = vis(tw), t = A.tier(tw.level) > A.tier(tw.level - 1); v.up = t ? 1.4 : .8;
      const m=topOf(tw);
      sparks(tw.x,tw.y,m.h,t?14:6,72,EL[tw.type],1.4);
      if(t)st.later.push({t:.18,f:()=>star(m.x,m.y,m.h,2.8,EL[tw.type],.29)}); light(tw.x, tw.y, 1.5, t ? 7 : 4.5, [2.2, 1.6, .7], t ? .9 : .6); for (let i = 0; i < (t ? 44 : 18); i++) { const a = rnd() * TAU; part({ x: tw.x + Math.cos(a) * 26, y: tw.y + Math.sin(a) * 26, h: rr(0, .4), vh: rr(2, t ? 7 : 4.6), life: rr(.5, 1), size: rr(.16, .34), c: [1, .8, .35] }); } part({ x: tw.x, y: tw.y, h: 1.6, key: "ray", life: .6, size: t ? 2.6 : 1.6, c: [1, .8, .4], a: .8 }); if (t) { dust(tw.x, tw.y, 12, 1.2); shake(5, .3); } },
    leak({e}) {
      if (e && A.READY.chars.includes(e.look || e.id)) {
        // A single visual follow-through, detached from wave counts and targeting.
        const actor={ id:e.id, boss:!!e.boss, look:e.look, castAt:0 };
        st.exits.push({actor, x:e.x, y:e.y, flip:vis(e).flip, offset:vis(e).offset||0, t:0});
        if (st.exits.length>8) st.exits.shift();
      }
      const g = st.s.goddess; st.gHit = 1; shake(8, .4); light(g.x, g.y, 1.5, 6, [2.6, .3, .2], .4); star(g.x, g.y, 1.4, 4, [1, .35, .25], .2); sparks(g.x, g.y, 1.4, 16, 110, [1, .5, .3], 1.2); },
    boss({ e }) { st.arrival={e,at:st.time}; light(e.x, e.y, 2, 9, [1.4, .3, 1.8], 1.6); for (let i = 0; i < 26; i++) { const a = rnd() * TAU, r = rr(0, 40); part({ x: e.x + Math.cos(a) * r, y: e.y + Math.sin(a) * r, h: rr(0, 1.5), vx: Math.cos(a) * 30, vy: Math.sin(a) * 30, vh: rr(.2, 1.2), drag: 1, key: "puff", life: rr(1, 2.2), size: rr(1.4, 3), grow: .6, c: [.30, .14, .40], a: .6, add: 0, sort: 1, rot: rr(0, 6) }); } dust(e.x, e.y, 16, 2); shake(10, .9); st.ripple = { x: e.x, y: e.y, t: 0 }; },
    move({ e, kind }) { bossMove(e, kind); },
    skill({ id, x, y, targets }) {
      for (const e of targets) vis(e).fl = .16; const key = "sk_" + id, cast = (x, y, size, life, delay) => part({ x, y, h: .05, ay: -.35, key, fr: 13, life, size, delay: delay || 0, add: .1, fade: 1, sort: 1 });
      if (id === "freeze") { st.wash = { c: [.35, .7, 1], t: 0 }; targets.slice(0, 12).forEach((e, i) => cast(e.x, e.y, e.boss ? 5 : 3.4, .95, i * .035)); light(x, y, 1, 9, [.3, .8, 1.5], .6); shake(5, .3); }
      else if (id === "thunder") { st.flash = st.reduced ? .06 : .3; targets.slice(0, 12).forEach((e, i) => { cast(e.x, e.y, e.boss ? 6 : 4.4, .75, i * .04); light(e.x, e.y, 1, 3.6, [1.6, 1.4, 3], .3); }); shake(7, .35); }
      else if (id === "judgment") { cast(x, y, 9.5, 1.15); light(x, y, 2, 8, [2.4, 1.9, .9], .9); dust(x, y, 14, 1.8); chunks(x, y, 10, 1); shake(9, .4); }
      else if (id === "sealarray") { cast(x, y, 8.5, 1.4); light(x, y, 1, 7, [1.1, .4, 1.8], 1.2); shake(4, .3); }
    }
  };
  function heroHit(h, t) { const c = (window.TD.config.HEROES[h.id].color || "#ffd76a").match(/\w\w/g).map(q => parseInt(q, 16) / 255), def = window.TD.config.HEROES[h.id], v = vis(h); v.n++; if (def.role === "melee") part({ x: lerp(h.x, t.x, .6), y: lerp(h.y, t.y, .6), h: 1, key: "slash", life: .17, size: 3, sy: .62, rot: rr(-.5, .5) + (v.n % 2 ? Math.PI : 0), vr: 9, c: c.map(q => Math.min(1, q + .35)) }); star(t.x, t.y, .9, 2, c, .12); light(t.x, t.y, 1, 3, c, .15); sparks(t.x, t.y, .9, 8, 90, c); if (def.element === "ice") frost(t.x, t.y, .9); else if (def.element === "fire") boom(t.x, t.y, def.splash > 40 ? 1.2 : .8); else if (def.element === "thunder") arc({ x: h.x, y: h.y, h: 1.4 }, { x: t.x, y: t.y, h: 1 }, .16, .8); }
  function bossMove(e, k) { const at = (n, f) => { for (let i = 0; i < n; i++) f(i); }; shake(6, .4); if (k === "mist") at(26, () => part({ x: e.x + rr(-34, 34), y: e.y + rr(-24, 24), h: rr(0, 2), key: "puff", life: rr(1, 2), size: rr(1.4, 2.6), c: [.6, .85, .8], a: .55, add: 0, sort: 1, grow: .4 })); else if (k === "ice") { frost(e.x, e.y, 2.2); at(20, () => part({ x: e.x, y: e.y, h: 1.4, vx: rr(-160, 160), vy: rr(-160, 160), key: "puff", drag: 1.4, life: 1, size: 1.6, c: [.7, .9, 1], a: .5 })); } else if (k === "thunder") sky(e.x, e.y, .4); else { dust(e.x, e.y, 16, 1.8); light(e.x, e.y, 1.6, 6, [2, .8, .3], .6); star(e.x, e.y, 2, 4, [1, .7, .3], .2); } }
  function boom(x, y, k) { part({ x, y, h: .85 * k, key: "boom", fr: 36, life: .82, size: 3 * k, add: .1, addEnd: .28, sort: 1, c: [.95, .80, .70] }); star(x, y, .6, 3.4 * k, [1, .8, .5], .1); light(x, y, 1.1, 4.6 * k, [1.8, .68, .12], .34); st.decals.push({ x, y, r: 30 * k, t: 0, life: 5 }); chunks(x, y, 5, .75 * k); dust(x, y, 4, .8 * k); shake(2.4 * k, .16); }
  function frost(x, y, k) { part({ x, y, h: .6, key: "frost", fr: 24, life: .75, size: 2 * k, add: .06, a: .6, sort: 1, c: [.80, .92, 1] }); star(x, y, .6, 1.5 * k, [.40, .72, 1], .1); light(x, y, 1, 3 * k, [.18, .60, 1], .22); debrisOf(st.D.props.ice, x, y, 6, 80, .8, .2); }
  const debrisOf = (F, x, y, n, v, life, s) => { for (let i = 0; i < n; i++) { const a = rnd() * TAU, q = rr(.25, 1) * v; st.debris.push({ F, x, y, h: .4, vx: Math.cos(a) * q, vy: Math.sin(a) * q, vh: rr(1.5, 4.5), t: 0, life: rr(.6, 1) * life, s: rr(.5, 1) * s, i: rnd() * F.length, spin: rr(6, 18) }); } };
  const chunks = (x, y, n, k) => debrisOf(st.D.props.rock, x, y, n, 110 * k, 1.9, .3 * k);
  function dust(x, y, n, k) { for (let i = 0; i < n; i++) { const a = i / n * TAU + rr(-.2, .2), v = rr(40, 85) * k; part({ x: x + Math.cos(a) * 14 * k, y: y + Math.sin(a) * 14 * k, h: .22, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vh: rr(.1, .7), drag: 2.6, key: "dust", fr: 24, life: rr(.7, 1.2), size: rr(.8, 1.4) * k, grow: .5, add: 0, a: .62, sort: 1, c: [.82, .74, .66] }); } }
  // 閃電把畫好的雷拉在兩點之間，每一下換格、翻面
  const arc = (a, b, life, w) => st.bolts.push({ a, b, t: 0, life, w: w || 1, r: rnd() }), sky = (x, y, life) => arc({ x: x + rr(-30, 30), y: y - 20, h: 11 }, { x, y, h: .1 }, life, 2.6);
  function bolts(dt) { st.bolts = st.bolts.filter(b => (b.t += dt) < b.life); const F = st.fxt.tesla_fly; if (F) for (const b of st.bolts) { const p = S(b.a.x, b.a.y, b.a.h, _p), ax = p.x, ay = p.y, m = p.m, q = S(b.b.x, b.b.y, b.b.h, _q), n = Math.floor(b.t * 22 + b.r * 9), a = 1 - b.t / b.life; streak(ax, ay, q.x, q.y, m * .8 * b.w * (n & 1 ? 1 : -1), [1.15, 1.1, 1.25], a, "", F.T, [F[0] + n % 4 * F[2] + 12, F[1], F[2] - 24, F[3]]); board("glow", b.b.x, b.b.y, b.b.h, 1.2 * b.w, { c: [.6, .5, 1], a: a * .7 }); } }
  function shake(a, d) { if (st.reduced) a *= .3; if (a > st.shake.a * (1 - st.shake.t / st.shake.d)) st.shake = { a, d, t: 0 }; }

  // ---------- 隕石術：蓄力、落下、停格、地痕 ----------
  const U = { fall: .5, hit: .64, stay: 1.75, end: 2.9 };
  function castSkill(id, x, y) { const TD = window.TD, s = st.s; if (st.ult || !s || s.over || s.paused || s.awaitingRevive || s.saveBlocked) return false; const sk = TD.config.SKILLS[id]; if (!sk || s.skillCooldowns[id] > 0 || TD.isSkillLocked()) return false; if (id !== "meteor" || !st.ready || !st.view || !s.enemies.some(e => !e._dead && !e._leaked && Math.hypot(e.x - x, e.y - y) <= sk.radius)) return TD.castSkill(id, x, y); st.ult = { id, x, y, t: 0, hitAt: U.hit, hit: false, r: sk.radius, run: s.runId }; st.hud && st.hud.ult(true); window.TDSound && window.TDSound.play("sk_meteor_a"); return true; }
  function tickUlt(dt) { const u = st.ult; if (!u) { st.ts = st.fx = 1; st.dim = Math.max(0, st.dim - dt * 2.2); return; } if (u.stop > 0) u.stop -= dt; else u.t += dt; const t = u.t; if (!st.s || st.s.over || st.s.runId !== u.run) { st.ult = null; st.hud && st.hud.ult(false); return; } if (!u.hit) { st.ts = 0; st.fx = .55; st.dim = ss(t, 0, .26) * .8; if (rnd() < dt * 46) { const a = rnd() * TAU, r = rr(.4, 1) * u.r; part({ x: u.x + Math.cos(a) * r, y: u.y + Math.sin(a) * r, h: rr(0, .3), vh: rr(2, 6), life: rr(.3, .6), size: rr(.16, .3), c: [1, .75, .25] }); } if (t >= U.hit) impact(u); } else { const k = t - U.hit; st.ts = u.stop > 0 ? 0 : k < .42 ? .22 : lerp(.22, 1, ss(k, .42, .95)); st.fx = u.stop > 0 ? .05 : k < .42 ? .48 : lerp(.48, 1, ss(k, .42, .9)); st.dim = Math.max(0, .8 - k * .95); if (t > U.end) { st.ult = null; st.hud && st.hud.ult(false); } } }
  function impact(u) {
    u.hit = true; u.stop = .11;
    const { x, y } = u;
    if (!window.TD.castSkill(u.id, x, y)) return;
    // Signature trails use the existing painted FX. They never apply extra damage.
    for(const h of st.s.heroes) {
      if(h.id==="guanyu") {
        for (const side of [-1,1]) part({key:"slash", x:h.x,y:h.y,h:1.3,size:4.2,life:.32,sy:.58,rot:side*.65,vr:side*2.1,c:[.52,1,.74]});
      } else if(h.id==="wukong") {
        for (const offset of [0,.10]) part({key:"ring",x:h.x,y:h.y,h:.9,life:.3,delay:offset,size:1.4,grow:2.1,sy:.56,c:[1,.72,.14]});
      }
    } st.flash = st.reduced ? .1 : .5; shake(26, .85); st.ripple = { x, y, t: 0 }; light(x, y, 1.4, 11, [2.9, 1.35, .32], .95); light(x, y, .5, 5.5, [1.5, .42, .05], 2.8); part({ x, y, h: 1.5, key: "boom", fr: 36, life: 1.3, size: 6.6, add: .03, addEnd: .3, sort: 1, c: [.94, .74, .62] }); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + .4; part({ x: x + Math.cos(a) * 48, y: y + Math.sin(a) * 48, h: .7, vx: Math.cos(a) * 36, vy: Math.sin(a) * 36, key: "boom", fr: 36, life: rr(.8, 1.1), size: rr(2.2, 3.3), c: [.9, .7, .58], add: .03, addEnd: .3, sort: 1, rot: rr(-1, 1), delay: rr(0, .1) }); } star(x, y, 1.2, 10, [1, .66, .3], .11); dust(x, y, 18, 2.1); dust(x, y, 10, 1.2); chunks(x, y, 34, 1.35); sparks(x, y, .4, 44, 300, [1, .74, .32], 1.6); st.decals.push({ x, y, r: u.r * 1.28, t: 0, life: 9, crater: 1 }); if (navigator.vibrate && !st.reduced) navigator.vibrate([30, 20, 60]); }

  // ---------- 每一格 ----------
  function tick(dt) { if (!st.ready || !st.view) return; st.dt += dt; st.time += dt; if(!st.s?.paused && !document.hidden) tickUlt(dt); st.dtf += dt * st.fx * (st.s && st.s.paused ? 0 : 1); st.flash = Math.max(0, st.flash - dt * (st.ult && st.ult.stop > 0 ? 2.4 : 4.6)); st.ripple.t += dt * st.fx; st.gHit = Math.max(0, st.gHit - dt * 2.5); for (const l of st.later) { l.t -= dt; if (l.t <= 0) l.f(); } st.later = st.later.filter(l => l.t > 0); const c = st.cam, u = st.ult, V = st.view; if (u && !st.reduced) { const p = V.proj(u.x, u.y, 1.2, _p), w = ss(u.t, 0, .45) * (1 - ss(u.t, 1.25, 2.3)), z = c.z = c.bz * (1 + .4 * w), hw = st.W / 2 / z, hh = st.H / 2 / z; c.x = clamp(lerp(c.bx, p.x, w * .86), hw, V.tw - hw); c.y = clamp(lerp(c.by, p.y - V.ppm * .7, w * .86), hh, V.th - hh); } else { const e = 1 - Math.exp(-dt * 7); c.x += (c.bx - c.x) * e; c.y += (c.by - c.y) * e; c.z += (c.bz - c.z) * e; } const s = st.shake; if (s.a > 0) { s.t += dt; const q = Math.max(0, 1 - s.t / s.d), a = s.a * q * q * st.dpr; st.sx = Math.sin(s.t * 71) * a * .8; st.sy = Math.cos(s.t * 93) * a; if (q <= 0) s.a = 0; } else st.sx = st.sy = 0; }
  let warmed = "";
  function warm(s) { // 這一波（遠征是整關）會出現的角色先載好
    const k = [s.runId, s.wave, s.betweenWaves, s.heroes.length].join("|"); if (k === warmed) return; const fresh = !warmed.startsWith(s.runId + "|"); warmed = k; if (fresh) st.gHit = 0; const ids = new Set(s.enemies.map(e => e.look || e.id)), sg = s.stageId && window.TDCampaign.getStage(s.stageId);
    if (sg) for (const w of sg.waves) for (const g of w.groups) ids.add(g[0]); else for (const q of window.TD.previewNextWave().queue || []) ids.add(q.type); if (sg && sg.finale) ids.add(sg.finale.type); if (ids.has("yaksha") || ids.has("boss") || s.spawnQueue.some(e=>e.type==="boss" || e.type==="yaksha")) ids.add(window.TD.bossLook(s.wave+(s.betweenWaves?1:0)));
    A.prepare(ids, s.heroes.map(h => (s.growth && s.growth.skins && s.growth.skins[h.id]) || h.id), fresh).catch(() => {});
  }
  function render(s, al) {
    if (st.s && st.s !== s) {
      st.parts.length=st.decals.length=st.corpses.length=st.exits.length=st.lights.length=st.debris.length=st.bolts.length=st.texts.length=st.later.length=0;
      st.trail=[]; st.arrival=null; st.bossFrame=false; st.ult=st.wash=st.danger=st.aim=st.ghost=null;
      st.ts=st.fx=1; st.dim=st.flash=st.sx=st.sy=st.shake.a=0;
      st.ripple.t=9; st.hud?.ult(false);
      st.pan={x:0,y:0,z:1};
      if (st.map?.id===s.mapDef.id && st.view) snap();
    }
    st.s = s; if (!st.ready) return; if (!st.map || st.map.id !== s.mapDef.id) setMap(s.mapDef); warm(s); const R = st.R, V = st.view; if (!V) { R.begin(); R.end({ ripple: [0, 0, 0, 0], flash: 0, sat: 1, vig: 0, grade: [0, 0, 0] }); return; }
    const hasBoss=s.enemies.some(e=>e.boss&&!e._dead&&!e._leaked) || st.corpses.some(c=>c.e.boss);
    if (!!st.bossFrame!==hasBoss) {st.bossFrame=hasBoss;frameCam();}
    const c = st.cam, dt = st.dtf, d = 1 - st.dim, q = { x: (0 - c.x) * c.z + st.W / 2 + st.sx, y: (0 - c.y) * c.z + st.H / 2 + st.sy, w: V.tw * c.z, h: V.th * c.z }; R.begin(); R.plate(V.T, q, { time: st.time, dim: [d, d, Math.min(1, d + .06)], amp: s.mapId === "lava" ? .0095 : .017 });
    st.lights = st.lights.filter(l => l.life > 0 && (l.t += dt) < l.life); for (const l of st.lights) { const k = 1 - l.t / l.life; l.v = k * k; } const n0 = st.lights.length, list = []; st.bars = []; st.bossBodies=[]; st.feet=[]; st.lv = []; st.sel = null; for (const tw of s.towers) towerItem(tw, al, list); for (const h of s.heroes) heroItem(h, al, list); for (const e of s.enemies) if (!e._dead && !e._leaked) enemyItem(e, al, list); goddessItem(s, list); const E = s.mapDef.path[0]; if (s.enemies.length || !s.betweenWaves) light(E.x, E.y, 1.2, 4, [.24, .05, .6]); for (let i = n0; i < st.lights.length; i++) if (!st.lights[i].life) { st.lights[i].v = 1; st.lights[i].life = -1; }
    for (const l of st.lights) ground("light", l.x, l.y, l.R * PXM, { c: l.c.map(v => Math.min(1.6, v)), a: Math.min(1, .55 * l.v), add: 1 }); decals(dt); if (s.selectedTowerType) buildGrid(s); if (st.sel) showCoverage(st.sel,s); if (s.pendingHero) { const h = s.heroes.find(x => x.uid === s.pendingHero); if (h) ground("glow", h.x, h.y, 46, { c: [1, .85, .4], a: .5 + .2 * Math.sin(st.time * 6), add: 1 }); } if (st.aim) { const a = st.aim; a.n = 0; for (const e of s.enemies) if (!e._dead && Math.hypot(e.x - a.x, e.y - a.y) <= a.r) { a.n++; vis(e).fl = Math.max(vis(e).fl, .05); } reach(a.x, a.y, a.r, a.n ? [1, .7, .25] : [1, .3, .25]); }
    for (const it of list) it.sh && it.sh(); finishStrikes(dt,list); corpses(dt, list); debris(dt, list); trails(dt, list); for (const o of V.occ) list.push({ d: o.d, draw: () => { const k = V.s * c.z, x = (o.x * V.s - c.x) * c.z + st.W / 2 + st.sx, y = (o.y * V.s - c.y) * c.z + st.H / 2 + st.sy, near = o.soft && nearOcc(o, s) ? .45 : 1; o.al = lerp(o.al ?? 1, near, .12); R.quad(V.T.occ, o.f, x, y, x + o.w * k, y, x + o.w * k, y + o.h * k, x, y + o.h * k, d, d, d, o.al, 0, 0, false); } }); parts(dt, list); shots(s, al, list, dt); if (st.ult) staff(list); // Scenery and ground marks, then towers, enemies, allies and short flashes.
    list.sort((a,b)=>(a.layer??0)-(b.layer??0)||b.d-a.d); for (const it of list) it.draw();
    ambience(s, V); bolts(dt); drawWarnings(s); if (st.wash) { st.wash.t += st.dt; const a = .28 * (1 - st.wash.t / .7); if (a > 0) { const w = st.wash.c; R.quad(st.T.white, [0, 0, 4, 4], 0, 0, st.W, 0, st.W, st.H, 0, st.H, w[0], w[1], w[2], a, .6, 0, false); } else st.wash = null; } layoutBars(); levels(); texts(st.dt); bars(); st.dt = st.dtf = 0; const p = V.proj(st.ripple.x, st.ripple.y, .5, _p), rt = st.ripple.t; R.end({ ripple: [((p.x - c.x) * c.z + st.W / 2) / st.W, 1 - ((p.y - c.y) * c.z + st.H / 2) / st.H, rt * 1.15, rt < .7 && !st.reduced ? (1 - rt / .7) ** 1.5 : 0], flash: st.flash, sat: 1.04, vig: .34 + st.dim * .3, grade: [1.04, 1.03, 1.02] }); st.lights = st.lights.filter(l => l.life > 0); if (!st.diag.first) { st.diag.first = 1; note("first-frame", 0, { by: R.kind }); }
  }
  function nearOcc(o, s) { const k = 1 / st.view.s, t = (e, h) => { const p = st.view.proj(e.x, e.y, h, _q), x = p.x * k, y = p.y * k; return p.w > o.d && x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h; }; return s.enemies.some(e => !e._dead && t(e, .8)) || s.towers.some(e => t(e, 1.2)) || s.heroes.some(e => t(e, 1)); }
  function finishStrikes(dt,list) {
    for(const a of st.exits) {
      const o=A.enemy(a.actor,a.t);
      if(o) {
        const alpha=1-ss(a.t,.22,.34);
        list.push({d:depth(a.x,a.y)-.4,draw:()=>{
          const q=S(a.x,a.y,0,_p);
          spr(o.T,o.f,q.x+a.offset*st.ui*st.dpr,q.y,q.m*BIG({...a,boss:a.actor.boss},o)/o.ppm,a.flip,litAt(a.x,a.y),alpha,0,0);
        }});
      }
      a.t+=dt;
    }
    if(st.exits.length)st.exits=st.exits.filter(a=>a.t<.34);
  }

  function drawWarnings(s) {
    const danger=st.danger, e=danger?.boss;
    if(!e || !e.castShow || e.castShow<=0 || e._dead || e._leaked || e.frozenUntil>s.clock) return;
    const progress=1-e.castShow/e.castFull;
    const color=[1,.36,.10];
    ground("ring",e.x,e.y,46,{c:[1,.66,.2],a:.75,add:.65});
    for(const tw of danger.marks) if(s.towers.includes(tw)) {
      ground("ring",tw.x,tw.y,30,{c:color,a:.9,add:.45});
      // A dark inset keeps the warning legible against fire and icy scenery.
      const size=st.reduced?2.35:2.65-progress*.6;
      board("disc",tw.x,tw.y,2.65,size*.79,{c:[.33,.032,.024],a:.91,add:0});
      board("seal",tw.x,tw.y,2.65,size*.86,{c:[1,.82,.34],a:1,add:.48,rot:st.reduced?0:progress*1.6});
      board("ring",tw.x,tw.y,2.65,size,{c:[1,.78,.37],a:.98,add:.76});
      board("star",tw.x,tw.y,2.65,size*.4,{c:[1,.92,.7],a:.97,add:.8});
    }
  }

  function corpses(dt, list) { st.corpses = st.corpses.filter(k => (k.t += dt) < 1.5); for (const k of st.corpses) { const e = k.e; k.x = (k.x ?? e.x) + k.vx * dt * Math.max(0, 1 - k.t * 2); const o = A.enemy({ id: e.id, type: e.type, look: e.look, boss: e.boss, _dead: true, deathStartedAt: 0, deathShow: .8, vx: e.vx }, k.t); if (!o) continue; const a = 1 - ss(k.t, .85, 1.45), ppm = o.ppm / k.k; list.push({ d: depth(k.x, e.y) + .5, layer:1, draw: () => { const q = S(k.x, e.y, 0, _p); spr(o.T, o.f, q.x+k.offset*st.ui*st.dpr, q.y, q.m / ppm, k.flip, litAt(k.x, e.y), a, 0, Math.max(0, .3 - k.t * 3)); } }); if (k.t > .6 && rnd() < dt * 22) part({ x: k.x + rr(-14, 14), y: e.y + rr(-8, 8), h: rr(.05, .5), vh: rr(.5, 1.4), life: rr(.5, 1), size: rr(.08, .18), c: [.6, .8, 1] }); } }
  function debris(dt, list) { st.debris = st.debris.filter(b => b.t < b.life); if (st.debris.length > 90) st.debris.splice(0, 20); for (const b of st.debris) { b.t += dt; b.vh -= 13 * dt; b.h += b.vh * dt; if (b.h < .05 && b.vh < 0) { b.h = .05; b.vh *= -.34; b.vx *= .55; b.vy *= .55; b.spin *= .4; } b.x += b.vx * dt; b.y += b.vy * dt; b.i += b.spin * dt; const F = b.F[((Math.floor(b.i) % b.F.length) + b.F.length) % b.F.length], a = 1 - ss(b.t, b.life * .7, b.life); list.push({ d: depth(b.x, b.y), draw: () => { const c = S(b.x, b.y, b.h, _p); spr(st.T.props, F, c.x, c.y, b.s * 2 * c.m / Math.max(F[2], F[3]), false, litAt(b.x, b.y), a, 0, 0); } }); } }
  function decals(dt) { st.decals = st.decals.filter(d => d.t < d.life); if (st.decals.length > 16) st.decals.shift(); for (const d of st.decals) { d.t += dt; const a = 1 - ss(d.t, d.life * .72, d.life); ground("shadow", d.x, d.y, d.r * (d.crater ? 1.5 : 1.25), { c: [.05, .03, .02], a: .55 * a }); if (d.crater) { const P = st.D.props, o = S(d.x, d.y, 0, _p), s = o.m / P.ppm * d.r / P.craterR; spr(st.T.props, P.crater, o.x, o.y, s, false, litAt(d.x, d.y), a, 0, 0); const g = Math.max(0, 1 - d.t / 3.6); if (g > 0) spr(st.T.props, P.craterE, o.x, o.y, s, false, [1, .9, .8], Math.min(1, g * 1.4), 1, 0); } } }
  function parts(dt, list) { let n = 0; for (const p of st.parts) { if (p.delay > 0) { p.delay -= dt; st.parts[n++] = p; continue; } p.t += dt; if (p.t >= p.life) continue; st.parts[n++] = p; if (p.drag) { const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; p.vh *= k; } p.vh -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.h += p.vh * dt; if (p.h < .03 && p.g) { p.h = .03; p.vh *= -.3; } p.size += p.grow * dt; p.rot += p.vr * dt; const u = p.t / p.life, a = p.a * (p.fr ? (p.fade ? 1 - ss(u, .55, 1) : 1) : (1 - u) * (u < .12 ? u / .12 * .6 + .4 : 1)), long = p.key === "boom" && p.fr > 20 ? 4 : 0; list.push({ d: depth(p.x, p.y) - (p.sort ? .4 : 6), layer:p.sort?1:4, draw: () => { if (p.stretch) { const o = S(p.x, p.y, p.h, _p), x = o.x, y = o.y, m = o.m; S(p.x - p.vx * .035, p.y - p.vy * .035, Math.max(0, p.h - p.vh * .035), _q); return streak(_q.x, _q.y, x + (x - _q.x) * .2, y + (y - _q.y) * .2, p.size * m * .16, p.c, a, "spark"); } board(p.key, p.x, p.y, p.h, p.size, { a, c: p.c, add: p.addEnd != null ? (u < p.addEnd ? p.add : p.add * Math.max(0, 1 - (u - p.addEnd) * 4)) : p.add, rot: p.rot, ay: p.ay, f: p.fr ? Math.min(p.fr - 1, long + Math.floor(u * (p.fr - long))) : 0, sy: p.sy }); } }); } st.parts.length = n; }
  function shots(s, al, list, dt) { for (const b of s.bullets) { const k = b._heroOwner ? { ice: "frost", fire: "mortar", thunder: "tesla" }[b.element] || "arrow" : b._k || (b._holy ? "holy" : "arrow"), t = b.target; if (b._sx == null) { b._sx = b.x; b._sy = b.y; b._sh = b._heroOwner ? 1.6 : 2.2; } const bx = lerp(b._renderPrevX ?? b.x, b.x, al), by = lerp(b._renderPrevY ?? b.y, b.y, al), dn = Math.hypot(bx - b._sx, by - b._sy), dl = t ? Math.hypot(t.x - bx, t.y - by) : 1, p = dn / Math.max(1, dn + dl), lob = k === "cannon" ? 1.3 : k === "mortar" && !b._heroOwner ? 5.5 : k === "poison" ? 1.6 : .2, x = lerp(b._sx, t ? t.x : bx, p), y = lerp(b._sy, t ? t.y : by, p), h = lerp(b._sh, .9, p) + Math.sin(p * Math.PI) * lob, ox = b._ox ?? x, oy = b._oy ?? y, oh = b._oh ?? h; b._ox = lerp(ox, x, .45); b._oy = lerp(oy, y, .45); b._oh = lerp(oh, h, .45); const D = depth(x, y) - 1.5, c = EL[k] || [1, .85, .45], tail = (w, col, a) => { const q = S(x, y, h, _p), ax = q.x, ay = q.y, m = q.m; S(ox, oy, oh, _q); const dx = ax - _q.x, dy = ay - _q.y, l = Math.hypot(dx, dy) || 1; streak(ax - dx / l * m * 1.6, ay - dy / l * m * 1.6, ax, ay, m * w, col, a); return { ax, ay, m, ux: dx / l, uy: dy / l }; };
      if (has(k + "_fly")) { light(x, y, h, 2.2, c.map(q => q * .5), .05); list.push({ d: D, layer:4, draw: () => { S(x, y, h, _p); const ax = _p.x, ay = _p.y; S(ox, oy, oh, _q); board(k + "_fly", x, y, h, k === "mortar" ? 2.4 : 1.7, { f: Math.floor(st.time * 16) % 4 || 0, rot: Math.atan2(ay - _q.y, ax - _q.x), add: .12 }); } }); continue; }
      if (k === "cannon" || k === "mortar") { light(x, y, h, 2.4, [.7, .26, .04], .05); if (dt && rnd() < dt * 60) part({ x, y, h, key: "dust", fr: 24, life: .5, size: rr(.35, .6), add: 0, a: .4, c: [.55, .5, .5] }); const z = k === "mortar" ? 1.5 : 1; list.push({ d: D, layer:4, draw: () => { tail(.3 * z, [1, .5, .12], .8); board("flame", x, y, h, 1.1 * z, { f: Math.floor(st.time * 20) % 16, add: .8 }); board("glow", x, y, h, .6 * z, { c: [1, .9, .65] }); } }); }
      else if (k === "arrow" || k === "sniper") list.push({ d: D, layer:4, draw: () => { const { ax, ay, m, ux, uy } = tail(k === "sniper" ? .2 : .11, c, k === "sniper" ? 1 : .7), F = st.D.props.dart, L = m * (k === "sniper" ? 1.5 : 1), w = L * F[3] / F[2] / 2; st.R.quad(st.T.props, F, ax - ux * L * .7 + uy * w, ay - uy * L * .7 - ux * w, ax + ux * L * .3 + uy * w, ay + uy * L * .3 - ux * w, ax + ux * L * .3 - uy * w, ay + uy * L * .3 + ux * w, ax - ux * L * .7 - uy * w, ay - uy * L * .7 + ux * w, 1, 1, 1, 1, 0, 0, false); } });
      else { light(x, y, h, 2, c.map(v => v * .36), .05); if (dt && rnd() < dt * 40) part({ x: x + rr(-3, 3), y, h, vh: -.3, life: .4, size: rr(.14, .28), key: k === "poison" ? "puff" : "glow", c }); list.push({ d: D, layer:4, draw: () => { tail(.24, c, .9); board("glow", x, y, h, 1, { c }); if (k === "poison") board("puff", x, y, h, .9, { c, a: .9, rot: st.time * 5 }); else board("star", x, y, h, k === "tesla" ? 1.4 : .9, { c, rot: st.time * 9 }); } }); } } }
  function staff(list) { const u = st.ult, P = st.D.props, t = u.t; if (t < U.fall - .02 && !u.hit || t > U.stay) return; const p = clamp((t - U.fall) / (U.hit - U.fall), 0, 1), h = u.hit ? -.55 : lerp(20, -.55, p * p); list.push({ d: depth(u.x, u.y) - .2, layer:4, draw: () => { const o = S(u.x, u.y, h, _p), s = o.m / P.ppm, a = 1 - ss(t, U.stay - .3, U.stay); if (!u.hit) streak(o.x, o.y - o.m * 20, o.x, o.y, o.m * 1.5, [1, .66, .2], .85); for (const [f, L, add, k] of [[P.staff, u.hit ? [1.25, 1.05, .85] : [1.5, 1.2, .9], 0, a], [P.staffE, [1, .85, .6], 1, a * (.75 + .25 * Math.sin(st.time * 14))]]) spr(st.T.props, f[4] == null ? [...f, P.staff[4], P.staff[5]] : f, o.x, o.y, s, false, L, k, add, 0); board("glow", u.x, u.y, h + 1, 5, { c: [1, .55, .15], a: .5 * a }); } }); }
  // 射程：地面亮起來、邊緣有餘燼，不畫線
  // Use painted light and flame frames to mark only the sections of road
  // this tower can shoot. A mortar's inner blind spot remains unlit.
  function showCoverage(sel,s) {
    const {x,y,r,min,c}=sel;
    ground("light",x,y,r*1.24,{c,a:.42,add:1});
    if(sel.support) {
      for(const t of s.towers)if(!window.TD.config.TOWERS[t.type].support && Math.hypot(t.x-x,t.y-y)<=r)
        board("glow",t.x,t.y,1.4,3.6,{c:[1,.87,.35],a:.82,add:1});
      return;
    }
    const hue=[.38,1,.92];
    for(let i=1;i<s.path.length;i++){
      const a=s.path[i-1],b=s.path[i],n=Math.ceil(s.pathSegmentLengths[i]/21);
      for(let j=0;j<n;j++){
        const px=lerp(a.x,b.x,j/n),py=lerp(a.y,b.y,j/n),d=Math.hypot(px-x,py-y);
        if(d>r || d<min)continue;
        ground("glow",px,py,24,{c:hue,a:.79,add:1});
        if(j%2===0)board("flame",px,py,.23,.9,{c:hue,a:1,f:(Math.floor(st.time*12)+j)%16});
      }
    }
  }
  function reach(x, y, r, c) { ground("light", x, y, r * 1.28, { c, a: .34, add: 1 }); const n = 26; for (let i = 0; i < n; i++) { const a = i / n * TAU + st.time * .12, f = .55 + .45 * Math.sin(st.time * 5 + i * 2.4); board("flame", x + Math.cos(a) * r, y + Math.sin(a) * r, .18, .34 + .16 * f, { c, a: .8 * f, f: (Math.floor(st.time * 14) + i * 5) % 16 }); } }
  function buildGrid(s) { const g = window.TD, type = s.selectedTowerType, pr = st.ghost, key = type + s.towers.length + s.runId; if (!st.grid || st.grid.key !== key) st.grid = { key, c: s.map.buildCells.filter(c => { const p = g.buildPreviewAt(c.x, c.y); return p.ok || p.reason === "金錢不足"; }), best: new Set(s.mapDef.buildPads.map(p => Math.floor(p.x / 48) + "," + Math.floor(p.y / 48))) }; for (const c of st.grid.c) { const hot = pr && pr.cx === c.cx && pr.cy === c.cy, best = st.grid.best.has(c.cx + "," + c.cy), q = .5 + .5 * Math.sin(st.time * 3 - (c.x + c.y) * .02); ground("glow", c.x, c.y, hot ? 40 : 27, { c: hot ? [1, .8, .35] : best ? [1, .86, .42] : [.42, .95, .72], a: hot ? .95 : (best ? .55 : .30) + .16 * q, add: 1 }); } if (pr) { const o = A.tower(type, 1), p = g.buildPreviewAt(pr.x, pr.y); reach(p.x, p.y, p.range || g.config.TOWERS[type].range, p.ok ? EL[type] : [1, .25, .2]); if (o) { const q = S(p.x, p.y, .15 + .08 * Math.sin(st.time * 5), _p); spr(o.T, o.f, q.x, q.y, q.m / o.ppm, false, p.ok ? [1.15, 1.15, 1.15] : [1.3, .5, .5], .85, .1, 0); } } }
  function ambience(s, V) { for (const l of V.lamps) { const f = .8 + .2 * Math.sin(st.time * 6.1 + l.s) * Math.sin(st.time * 3.7 + l.s * 2), c = V.tone.lamp || [1, .52, .18]; board("glow", l.x, l.y, l.h, 2.3, { c, a: .30 * f }); } const E = s.mapDef.path[0]; if (s.enemies.length || s.spawnQueue.length) { board("glow", E.x, E.y, 1.5, 4.4, { c: [.5, .16, 1], a: .34 + .1 * Math.sin(st.time * 2) }); if (rnd() < st.dtf * 14) part({ x: E.x + rr(-22, 22), y: E.y + rr(-34, 34), h: rr(.2, 2.4), vh: rr(.1, .8), life: rr(.6, 1.3), size: rr(.1, .3), key: rnd() < .3 ? "puff" : "glow", c: [.62, .26, 1] }); }
    if (st.quality === "low") return; const kind = V.tone.particles || { frost: "snow", storm: "rain", crown: "star", harbor: "dust", canyon: "dust", ruins: "dust", mirror: "star" }[s.mapId] || "petal"; if (!st.pet) { st.pet = []; for (let i = 0; i < 24; i++) st.pet.push({ x: rnd(), y: rnd(), z: rr(.5, 1.3), s: rnd() * 9, v: rr(.018, .05) }); } const up = kind === "ember" || kind === "spore", fast = kind === "snow" ? 1.6 : 1, F = kind === "petal" ? st.D.fx.petal : st.D.fx.glow, col = { ember: [1, .5, .15], spore: [.4, 1, .85], snow: [.95, .98, 1], star: [.85, .85, 1], dust: [1, .85, .6], rain: [.7, .8, 1] }[kind] || W1; for (const p of st.pet) { p.x += (p.v * .5 + Math.sin(st.time * .7 + p.s) * .012) * st.dtf; p.y += (up ? -p.v : p.v) * fast * st.dtf; if (p.y > 1.04) p.y = -.04; if (p.y < -.04) p.y = 1.04; if (p.x > 1.05) p.x -= 1.1; const pet = kind === "petal", i = pet ? Math.floor(st.time * 5 * p.z + p.s) % 8 : 0, z = (pet ? 5.2 : 3.2) * p.z * st.dpr, x = p.x * st.W, y = p.y * st.H, r = pet ? st.time * .9 + p.s : 0, ca = Math.cos(r) * z, sa = Math.sin(r) * z, m = 1 - st.dim * .5; st.R.quad(st.T.fx, pet ? [F[0] + (i % F[4]) * F[2], F[1] + Math.floor(i / F[4]) * F[3], F[2], F[3]] : F, x - ca + sa, y - sa - ca, x + ca + sa, y + sa - ca, x + ca - sa, y + sa + ca, x - ca - sa, y - sa + ca, col[0] * m, col[1] * m, col[2] * m, pet ? .82 : .55 + .3 * Math.sin(st.time * 2 + p.s), pet ? 0 : 1, 0, false); } }
  const box = (x, y, w, h, c, a) => st.R.quad(st.T.white, [0, 0, 4, 4], x, y, x + w, y, x + w, y + h, x, y + h, c[0], c[1], c[2], a, 0, 0, false);
  // 小怪的血條：剛挨打才出現，兩秒後收掉；疊在一起時只留最前面那條。首領看上面的大血條，同時來兩隻才在頭上也畫
  function layoutBars() {
    const k=st.dpr*Math.min(1.35,st.ui), floor=(st.insets.t||68)*st.dpr;
    st.labels=[]; st.hpRows=[];
    // A single boss already has a persistent bar in the HUD.
    const many=st.bars.filter(b=>b.b).length>1;
    st.bars.sort((a,b)=>Number(b.b)-Number(a.b)||b.y0-a.y0);
    for(const b of st.bars){
      const v=b.v;
      v.hp=v.hp==null?b.p:Math.max(b.p,v.hp-st.dtf*.55);
      const left=b.b?1:2.25-(st.time-v.hurt);
      if((b.b&&!many)||left<=0)continue;
      const w=(b.b?65:23)*k,h=(b.b?5:3.8)*k;
      const x=clamp(b.body.x-w/2,2*k,st.W-w-2*k);
      const top=Math.max(floor,b.body.top-10*k), step=(b.s?11:8)*k;
      const shield=b.s?2.8*k:0, row={x,y:top,w,h:h+shield};
      let fit=false;
      for(let n=0;n<8;n++){
        row.y=top-n*step;
        if(row.y<floor)row.y=top+n*step;
        if(roomForLabel(row,st.labels,2.2*k)){fit=true;break;}
      }
      if(!fit)continue;
      st.labels.push(row);st.hpRows.push({b,x,y:row.y+shield,w,h,a:Math.min(1,left/.26)});
    }
  }
  function bars() {
    const k=st.dpr*Math.min(1.35,st.ui);
    for(const {b,x,y,w,h,a} of st.hpRows) {
      const v=b.v;
      box(x - k, y - k, w + 2 * k, h + 2 * k, [.03, .02, .04], .85 * a); box(x, y, w * v.hp, h, [1, .93, .75], .85 * a); box(x, y, w * b.p, h, b.b ? [1, .24, .14] : [.96, .34, .20], a); box(x, y, w * b.p, h * .38, W1, .28 * a); if (b.s) box(x, y - 2.8 * k, w * b.s, 2 * k, [.6, .82, 1], a); }
  }
  function digits(str, x, y, z, row, a) { const g = st.T.num; let w = 0; for (const c of str) w += (st.gw[c] ? st.gw[c][1] : .6) * g.gs * z * .84; x -= w / 2; for (const c of str) { const q = st.gw[c]; if (!q) continue; const cw = q[1] * g.gs * z * .84, m = x + cw / 2, hw = g.gs * z / 2; st.R.quad(g, [q[0], row * g.gs, g.gs, g.gs], m - hw, y - hw, m + hw, y - hw, m + hw, y + hw, m - hw, y + hw, 1, 1, 1, a, 0, 0, false); x += cw; } }
  function levels() { const T = st.T.level, m = st.lvAt; if (!T || !m || st.ult && st.dim > .3) return; const w = 23 * st.dpr * st.ui; for (const l of st.lv) { const f = m[l.n], o = f && S(l.x, l.y + 16, 0, _p); if (!f) continue; const h = w * f[3] / f[2], x = o.x - w / 2, y = o.y - h * .35;
      const box={x,y,w,h};
      if(!roomForLabel(box,st.labels,1))continue;
      st.labels.push(box); st.R.quad(T, f, x, y, x + w, y, x + w, y + h, x, y + h, 1, 1, 1, 1, 0, 0, false); } }
  function texts(dt) {
    const k=st.dpr*st.ui;
    st.texts=st.texts.filter(t=>(t.t+=dt*(st.ult?.stop>0 ? .1 : 1))<.85);
    const labels=st.labels;
    for(const b of st.bossBodies)labels.push({x:b.x-b.height*.29,y:b.top,w:b.height*.58,h:b.height*.55});
    for(const t of st.texts){
      const u=t.t/.85, size=(t.k===1?17:13)*k*(1+.26*Math.max(0,1-t.t/.1));
      const p=S(t.x,t.y,t.h,{}), body=t.owner?.body, w=size*t.s.length*.72;
      const cy=(body?.top??p.y)-(19+u*23)*k, cx=body?.x??p.x;
      const lower=(st.insets.t||70)*st.dpr+size;
      for(const dx of [0,1,-1,2,-2]){
        const x=clamp(cx+dx*(w+3*k),w/2+4*k,st.W-w/2-4*k),y=Math.max(lower,cy);
        const box={x:x-w/2,y:y-size/2,w,h:size};
        if(!roomForLabel(box,labels,2*k))continue;
        digits(t.s,x,y,size/st.T.num.gs,t.k,1-ss(u,.62,1)); labels.push(box);break;
      }
    }
  }

  const api = window.TDStage = { st, boot, tick, render, castSkill, toWorld, resize, frameCam, setMap, timeScale: () => st.lost ? 0 : st.ready ? st.ts : 1, on(k, d) { if (st.ready && st.view && on[k]) { st.s = st.s || window.TD.state(); on[k](d); } }, setInsets(i) { st.insets = i; if (st.view && !st.ult) snap(); }, setQuality(q) { if (st.quality === q) return; st.quality = q; if (st.R && st.R.kind === "webgl") st.R.post = q !== "low" && Q.get("post") !== "0"; resize(); }, screenOf(x, y, h) { const o = S(x, y, h || 0, {}), r = st.R.cv.getBoundingClientRect(); return { x: o.x / st.dpr + r.left, y: o.y / st.dpr + r.top }; } };
})();
