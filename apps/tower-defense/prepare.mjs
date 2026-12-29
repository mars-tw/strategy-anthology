import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
for (const target of ['ios/App/App/public', 'android/app/src/main/assets/public']) {
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  cpSync('web', target, { recursive: true });
  for (const file of ['cordova.js', 'cordova_plugins.js']) writeFileSync(target + '/' + file, '');
}

// Android only. Optional online services require a separately configured project.
if (process.argv.includes("--play-games")) await import("./play-games/install.mjs");
