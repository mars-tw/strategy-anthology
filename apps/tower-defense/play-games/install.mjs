// Apply after copying the public web game. Do not modify web/ or the iOS payload.
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
const target = 'android/app/src/main/assets/public/';
const replace = (name, match, replacement) => {
  const body = readFileSync(target + name, 'utf8');
  if (body.split(match).length !== 2) throw Error('Review Play Games integration in ' + name);
  writeFileSync(target + name, body.replace(match, () => replacement));
};
copyFileSync(new URL('./mars-play.js', import.meta.url), target + 'mars-play.js');
replace("index.html", "</head>", "<script defer src=\"mars-play.js\" data-game=\"towerdefense\"></script></head>");
replace("index.html", "<div class=\"settings-head\">", "<button type=\"button\" data-mars-play translate=\"no\" style=\"min-height:46px;min-width:140px;padding:8px 16px;border-radius:14px;color:#fff;background:#136348;border:1px solid #98eac1;font:600 15px sans-serif\">Google Play Games</button><div class=\"settings-head\">");
replace("src/ui.js", "function safeToSync() {", "\n  window.marsGame = {\n    ready: () => safeToSync() && !window.TDLocalSync?.linked(),\n    take: () => buildSaveBundle(),\n    restore(data) {\n      if (data.kind !== \"td-save-v2\" || data.formatVersion !== 2 ||\n          !Array.isArray(data.heroes) || !data.meta) return false;\n      return importSaveCode(encodeSaveBundle(data),{skipReload:true}).ok;\n    }\n  };\nfunction safeToSync() {");
