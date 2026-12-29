(() => {
  "use strict";
  const id = name => document.getElementById(name);
  const box = id("save"), note = id("note"), copy = id("copy"), area = id("code");
  const get = name => JSON.parse(localStorage.getItem(name) || "null");
  const show = message => { box.hidden = false; note.textContent = message; };
  let payload;
  try {
    const meta = get("td_meta_v1");
    if (!meta || Array.isArray(meta) || typeof meta !== "object" || !Object.keys(meta).length) return;
    const heroes = Array.isArray(meta.roster) ? meta.roster : get("td_heroes_owned_v1") || [];
    if (!Array.isArray(heroes)) throw new Error();
    delete meta._pendingOps;
    delete meta._syncOrigin;
    const modern = !!meta.progression;
    payload = {kind: modern ? "td-save-v2" : "td-save-v1", formatVersion: modern ? 2 : 1, exportedAt: Date.now(), meta, heroes};
    const records = get("td_expedition_records_v1");
    if (records) payload.expeditionRecords = records;
    box.hidden = false;
  } catch {
    show("目前讀不到完整存檔。請保留這台裝置上的資料，稍後重試或聯絡遊戲支援。");
    copy.hidden = true;
    return;
  }
  copy.addEventListener("click", async () => {
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let raw = "";
    for (const b of bytes) raw += String.fromCharCode(b);
    const code = btoa(raw);
    id("help").hidden = false;
    try {
      await navigator.clipboard.writeText(code);
      show("已複製，請先貼到自己的記事本保管。");
    } catch {
      area.value = code;
      area.hidden = false;
      area.focus();
      area.select();
      show("請選取下方整段存檔碼複製，保存在自己的記事本。");
    }
  });
})();
