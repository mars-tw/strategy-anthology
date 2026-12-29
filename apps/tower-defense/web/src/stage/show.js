/* 看動作用的小舞台：魔物圖鑑和演武場共用。只讀 assets/stage/c 的逐格圖，不碰戰場和存檔。 */
(function () {
  "use strict";
  const A = window.TDStageArt, DIR = "assets/stage/c/", ready = id => A.READY.chars.includes(id), books = new Map();
  function book(id) { // 一個角色的全部動作
    let p = books.get(id); if (p) return p; p = fetch(`${DIR}${id}/${id}.json`).then(r => r.json()).then(async j => { const pic = {}; await Promise.all(Object.entries(j.anims).map(async ([k, a]) => { const i = new Image(); i.src = `${DIR}${id}/${a.file}`; await i.decode(); pic[k] = i; })); return { id, j, pic }; }); p.catch(() => books.delete(id)); books.set(id, p); if (books.size > 4) books.delete(books.keys().next().value); return p;
  }
  const total = a => a.ms.reduce((s, v) => s + v, 0);
  function frameAt(a, ms) { if (a.loop) ms %= total(a); let t = 0; for (let i = 0; i < a.n; i++) { t += a.ms[i]; if (ms < t) return i; } return a.n - 1; }
  const tall = b => b.j.height || (b.j.anims.idle || b.j.anims.walk).h - 8;
  function draw(ctx, b, an, ms, x, y, h, right, alpha = 1) { const a = b.j.anims[an], i = frameAt(a, ms), p = a.pad || 0, w = a.w + p * 2, k = h / tall(b); ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); if (A.lightFilter && "filter" in ctx) ctx.filter = A.lightFilter(b.id); ctx.scale(right === (b.j.faces === "right") ? k : -k, k); ctx.drawImage(b.pic[an], (i % a.cols) * w + p, Math.floor(i / a.cols) * (a.h + p * 2) + p, a.w, a.h, -a.foot[0], -a.foot[1], a.w, a.h); ctx.restore(); }
  // paint(ctx, 毫秒, 寬, 高) 回 false 就停；回傳停止用的函式
  function run(cv, paint, done) {
    const ctx = cv.getContext("2d"); let id = 0, t = 0, last = 0, off = false; const stop = () => { off = true; cancelAnimationFrame(id); };
    const tick = now => { if (off || !cv.isConnected) return; id = requestAnimationFrame(tick); if (document.hidden) { last = 0; return; } if (last) t += Math.min(60, now - last); last = now; const k = Math.min(2, devicePixelRatio || 1), w = Math.round(cv.clientWidth * k), h = Math.round(cv.clientHeight * k); if (!w || !h) return; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h); ctx.setTransform(k, 0, 0, k, 0, 0); ctx.imageSmoothingQuality = "high"; if (paint(ctx, t, w / k, h / k) === false) { stop(); done && done(); } };
    id = requestAnimationFrame(tick); return stop;
  }
  // 圖鑑：走進來、出招、挨打、倒下，從頭演一次
  async function monster(cv, id, onact, done) {
    const b = await book(id), a = b.j.anims, seq = [["walk", Math.max(1800, total(a.walk) * 2)], ...(a.idle ? [["idle", total(a.idle)]] : []), ...(a.cast ? [["cast", total(a.cast)]] : []), ["hit", total(a.hit) + 120], ["down", total(a.down) + 700]], sum = seq.reduce((s, q) => s + q[1], 0); let now = "";
    return run(cv, (ctx, t, w, h) => { if (t >= sum) return false; let i = 0, u = t; while (u >= seq[i][1]) u -= seq[i++][1]; const [an, len] = seq[i], H = Math.min(h * .72, w * .5), x = an === "walk" ? w * (.72 - .22 * u / len) : w * .5; if (now !== an) { now = an; onact && onact(an); } draw(ctx, b, an, u, x, h * .9, H, false, an === "down" && len - u < 400 ? Math.max(0, (len - u) / 400) : 1); }, done);
  }
  // 演武場：躍過去、出招、對手倒下，一直輪到關掉為止
  async function duel(cv, id, foe = "orc", owner = id) {
    const [b, f] = await Promise.all([book(id), book(foe)]);
    const a = b.j.anims, melee = window.HEROES[owner]?.role !== "ranged";
    const idle = 900, leap = a.leap && melee ? total(a.leap) : 0;
    const down = total(f.j.anims.down);
    // 有大招時交替示範普攻和大招。受擊只在演武場展示，英雄沒有血量。
    const rounds = (a.cast ? ["attack", "cast"] : ["attack"]).map(name => {
      const move = a[name], hitAt = move.ms.slice(0, move.hit).reduce((s, v) => s + v, 0);
      const end = Math.max(total(move), hitAt + down) + 500;
      const hit = name === "cast" ? total(a.hit) : 0;
      return { name, hitAt, end, hit, length: idle + leap + end + hit + 400 };
    });
    const sum = rounds.reduce((n, r) => n + r.length, 0);
    return run(cv, (ctx, t, w, h) => {
      let u = t % sum, round = rounds[0];
      if (u >= round.length && rounds[1]) { u -= round.length; round = rounds[1]; }
      const { name, hitAt, end, hit } = round;
      const H = Math.min(h * .56, w * .42), y = h * .86, near = w * .36;
      const far = melee ? w * .2 : near, t2 = u - idle - leap, struck = t2 - hitAt;
      if (struck < 0) draw(ctx, f, "walk", t, w * .7, y, H * .86, false);
      else if (struck < down + 500) draw(ctx, f, "down", struck, w * .7, y, H * .86, false, struck > down ? 1 - (struck - down) / 500 : 1);
      if (u < idle) draw(ctx, b, "idle", t, far, y, H, true);
      else if (t2 < 0) draw(ctx, b, "leap", u - idle, far + (near - far) * (u - idle) / leap, y, H, true);
      else if (t2 < total(a[name])) draw(ctx, b, name, t2, near, y, H, true);
      else if (t2 >= end && t2 < end + hit) draw(ctx, b, "hit", t2 - end, near, y, H, true);
      else draw(ctx, b, "idle", t, near, y, H, true);
    });
  }
  window.TDStageShow = { ready, monster, duel, portrait: id => (A.READY.portraits || []).includes(id) ? `${DIR}${id}/portrait.webp` : null };
})();
