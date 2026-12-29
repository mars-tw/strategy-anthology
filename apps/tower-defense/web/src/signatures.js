/* 末階塔身的戰技。只按本局的戰鬥時間計時，不另設按鈕或貨幣。 */
(function (root) {
  "use strict";
  const LEVEL = 6;
  const moves = {
    arrow:   ["穿雲箭雨", "追射跑在最前面的四隻怪", 6],
    cannon:  ["裂地砲", "震暈爆心附近的敵人", 9],
    frost:   ["冰封渡口", "凍住最多三隻怪", 9],
    tesla:   ["奔雷", "雷電在六隻怪之間跳躍", 7],
    poison:  ["百蠱", "讓附近的怪一次中三層毒", 8],
    sniper:  ["穿心", "專打護盾，敵人血少時更痛", 8],
    arcane:  ["連心咒", "中咒的敵人多受四成傷害", 9],
    mortar:  ["雙星墜", "再轟炸遠處另一群怪", 10],
    support: ["鳴鼓", "讓三座友塔立刻再開火", 9],
    beacon:  ["引魂渡", "拖住跑在最前面的三隻怪", 8]
  };
  const ready = (tw, clock) => tw.level >= LEVEL && (tw.signatureAt || 0) <= clock;
  function info(tw, clock = 0) {
    const [title, detail, seconds] = moves[tw.type];
    return { title, detail, level: LEVEL, unlocked: tw.level >= LEVEL,
      remaining: Math.max(0, (tw.signatureAt || 0) - clock),
      cooldown: tw.level >= 10 ? seconds - 2 : seconds };
  }
  function emit(tw, clock, at, targets, say) {
    if (!targets.length) return;
    const {title, cooldown} = info(tw, clock);
    tw.signatureAt = clock + cooldown;
    say("signature", {tw, type:tw.type, title, x:at.x, y:at.y, targets});
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const front = (a, b) => b.wp - a.wp || b.walkDist - a.walkDist;
  const visible = (e, t) => !e._dead && !e._leaked && e.hp > 0 && !(e.hiddenUntil > t);
  const inSight = (tw, e, range) => dist(tw, e) <= Math.min(range, e.terrainSight || Infinity);

  // Reuse the normal projectile's contact. Never append a second damage pass to
  // an enemy already caught by splash, a split shot, or expedition piercing.
  function impact(s, b, normal, env) {
    const tw = b.signatureTower, target = b.target, t = s.clock;
    if (!tw || !ready(tw, t) || !s.towers.includes(tw) || env.disabled(tw) || !visible(target, t)) return false;
    const pool = s.enemies.filter(e => visible(e, t));
    const near = (p, r) => pool.filter(e => dist(e, p) <= r).sort((a, c) => dist(a, p) - dist(c, p));
    const range = env.stat(tw, "range");
    const bonus = new Map([[target, .5]]);
    const spread = (list, weight) => {
      for (const e of list) if (!bonus.has(e)) bonus.set(e, weight);
    };
    switch (tw.type) {
      case "arrow":
        spread(pool.filter(e => inSight(tw, e, range)).sort(front).slice(0, 4), .85);
        break;
      case "cannon": spread(near(target, 55).slice(0, 5), .45); break;
      case "frost": spread(near(target, 74).filter(e => e !== target).slice(0, 2), .65); break;
      case "tesla": {
        let from = target;
        while (bonus.size < 6) {
          const next = near(from, 86).find(e => !bonus.has(e));
          if (!next) break;
          bonus.set(next, .85);
          from = next;
        }
        break;
      }
      case "poison": spread(near(target, 78).slice(0, 4), .55); break;
      case "sniper":
        bonus.set(target, (target.hp <= target.maxHp / 3 ? 1.25 : .6) +
          Math.min(1, (target.shield || 0) / Math.max(1, b.damage)));
        break;
      case "arcane": spread(near(target, 86).slice(0, 4), .55); break;
      case "mortar": {
        const min = env.stat(tw, "minRange");
        const other = pool.filter(e => dist(target, e) > b.splash && dist(tw, e) >= min &&
          inSight(tw, e, range)).sort(front)[0];
        if (other) spread(near(other, 56).slice(0, 5), .85);
        break;
      }
    }
    // Freeze the target list before any kill can spawn a child. The normal
    // centre is always first. A dodged centre cannot spend or spread the move.
    const base = new Set(normal), touched = [];
    for (const e of new Set([...normal, ...bonus.keys()])) {
      const extra = bonus.get(e);
      if (!extra) { if (base.has(e)) env.deal(e, b); continue; }
      const damage = b.damage * ((base.has(e) ? 1 : 0) + extra);
      if (!(env.deal(e, {...b, damage}) > 0)) {
        if (e === target) bonus.clear();
        continue;
      }
      touched.push(e);
      if (e._dead) continue;
      if ((tw.type === "cannon" || tw.type === "frost") && !(e.holdGuardUntil > t)) {
        const seconds = tw.type === "frost" ? 1.4 : .65;
        e.frozenUntil = Math.max(e.frozenUntil || 0, t + seconds * (e.boss ? .4 : 1));
        e.holdGuardUntil = t + 3;
      } else if (tw.type === "poison") {
        // The normal hit already supplied the first stack.
        env.poison(e, b.poison);
        env.poison(e, b.poison);
      } else if (tw.type === "arcane") {
        e.runeUntil = t + 3;
      }
    }
    emit(tw, t, target, touched, env.say);
    return true;
  }

  // Support towers do not fire projectiles. Only spend a pulse if it can
  // affect an eligible unit. Allies still aim and fire via the regular loop.
  function pulse(s, tw, env) {
    const t = s.clock;
    if (!ready(tw, t) || s.betweenWaves) return;
    const range = env.stat(tw, "range");
    let targets;
    if (tw.type === "support") {
      targets = s.towers.filter(w => w !== tw && w.cd > .05 && !(w.ralliedUntil > t) &&
        !env.disabled(w) && dist(tw, w) <= range && env.target(w)).sort((a, b) => b.cd - a.cd).slice(0, 3);
      for (const w of targets) { w.cd = 0; w.ralliedUntil = t + 2; }
    } else {
      targets = s.enemies.filter(e => visible(e, t) && !(e.soulGuardUntil > t) &&
        dist(tw, e) <= range).sort(front).slice(0, 3);
      for (const e of targets) { e.soulUntil = t + 2; e.soulGuardUntil = t + 4; }
    }
    emit(tw, t, tw, targets, env.say);
  }
  root.TDSignatures = Object.freeze({ info, ready, impact, pulse });
})(typeof window === "undefined" ? globalThis : window);
