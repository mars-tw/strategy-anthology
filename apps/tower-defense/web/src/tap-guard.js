/* 防連點：手指連點兩下時，第二下不能按到新畫面同一個位置的按鈕。
 * 從新畫面真的畫出來才開始算 0.55 秒，手機卡住也不會放行。換位置馬上有反應；同一顆本來就能連按的不擋。 */
(function (win) {
  "use strict";
  const doc = win.document, WAIT = 550, NEAR = 30, TAP = "button,a,[role=button],summary,label,select,input,textarea,#chest,.hero-card,canvas";
  const now = () => win.performance.now(); let last = null, blocked = false; const popped = new Map();
  const rewardTouches = new WeakMap();
  // 畫完兩格才算玩家看得到；分頁在背景時不會畫，用計時器保底
  const painted = f => { let done = false; const go = () => { if (!done) { done = true; f(now()); } }; win.requestAnimationFrame(() => win.requestAnimationFrame(go)); win.setTimeout(go, 1500); };
  // 這是哪一顆：字變了就算另一顆（拆掉→真的拆、升一階→升二階），開關和升塔這種要連按的只看身分
  function sign(t) {
    const b = t.closest(TAP); if (!b) return "空白"; if (b.tagName === "CANVAS") return "戰場"; const d = b.dataset || {}, layer = b.closest("dialog,[role=dialog],#mhRoot,#sHud"), at = (layer && (layer.id || layer.className)) + "|" + (d.a || b.id || d.mh || d.p || d.growth || d.sk || d.tw || d.stage || b.getAttribute("aria-label") || b.className || b.tagName);
    return d.a === "up" || d.a === "god" || b.hasAttribute("aria-pressed") && !d.growth || b.matches(".spd,.aut,.sk,.card,input,select,textarea") ? at : at + "|" + (b.textContent || "").trim();
  }
  const fresh = t => { for (const [el, at] of popped) if (el.contains(t)) return at === null || now() < at + WAIT; return false; };
  function stop(e) { e.preventDefault(); e.stopImmediatePropagation(); }
  function mark(e, sig) { const m = last = { x: e.clientX, y: e.clientY, sig, at: null }; painted(t => { m.at = t; }); }
  win.addEventListener("pointerdown", e => {
    if (!e.isTrusted || !e.target.closest) return; const sig = sign(e.target), near = last && Math.hypot(e.clientX - last.x, e.clientY - last.y) < NEAR;
    const at = Math.min(e.timeStamp || 1e15, now());
    blocked = fresh(e.target) || !!near && sig !== last.sig && (last.at === null || at < last.at + WAIT);
    // 連點戰場時，即使視窗已顯示超過半秒，也要等玩家停手才可選看廣告。
    // 只看實際按下的時間，不重複計入同一手勢的 pointerup、click 或鍵盤啟動。
    const reward = e.target.closest("#takeRevive,.journey-earned .ad-reward");
    if (reward) {
      const previous = rewardTouches.get(reward);
      if (previous !== undefined && at - previous < WAIT) blocked = true;
      rewardTouches.set(reward, at);
    }
    if (blocked) return stop(e); mark(e, sig);
  }, true);
  for (const k of ["pointerup", "click"]) win.addEventListener(k, e => { if (!e.isTrusted) return; if (blocked && (k !== "click" || e.detail)) return stop(e); if (k === "click" && last && e.detail) { const m = last; m.at = null; painted(t => { m.at = t; }); } }, true);
  // 沒按也會自己跳出來的視窗：玩家正在猛點戰場，不分位置都先擋一下
  for (const id of ["journeyPrompt", "overlay", "relicOverlay", "reveal"]) { const el = doc.getElementById(id); if (!el) continue; let on = false; new win.MutationObserver(() => { const is = el.open || el.classList.contains("show"); if (is === on) return; on = is; if (!is) return void popped.delete(el); popped.set(el, null); painted(t => { if (popped.has(el)) popped.set(el, t); }); }).observe(el, { attributes: true, attributeFilter: ["class", "open"] }); }
  win.TDTapGuard = { wait: WAIT };
})(window);
