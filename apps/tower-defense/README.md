# 無盡塔防

怪物過橋會慢下來。這一箭，你要留在橋頭，還是留到彎道？

![無盡塔防封面](../../docs/site/tower-defense/cover.png)

## 下載

[下載 Android APK](https://github.com/mars-tw/strategy-anthology/releases/download/tower-defense-v1.1.0-open.12/EndlessTower-1.1.0-open.apk)　[遊戲介紹](https://mars-tw.github.io/strategy-anthology/site/tower-defense/android.html)　iPhone、iPad 版審查中。

開源 APK 和商店版、試玩版分開安裝，進度不會自動共用。請先備份，保留原本的 App。

這份 APK 使用 Google 測試廣告，沒有內購。可以離線守城，測試廣告需要連線。Play Games 連線預設關閉。開發者可另行設定登入、成就、排行榜與玩家確認的備份及還原。本版保留音效和環境音，未附背景配樂。

## 手機畫面

| 選一條改建路線 | 解鎖六級戰技 |
| --- | --- |
| ![選一條改建路線](../../docs/site/tower-defense/paths.png) | ![解鎖六級戰技](../../docs/site/tower-defense/upgrade.png) |

| 讓悟空出戰 | 預覽英雄出招 |
| --- | --- |
| ![讓悟空出戰](../../docs/site/tower-defense/heroes.png) | ![預覽英雄出招](../../docs/site/tower-defense/attack.png) |

## 怎麼玩

- **先看地形，再蓋塔**　橋上能讓怪物慢下來，港口漲潮還會把牠們推回去。十張地圖各有守法。
- **十座塔，三條改建路線**　二級選路線，六級解鎖戰技。要讓箭飛得更遠，或多射幾個目標？
- **讓冰與雷接上**　先派英雄凍住敵人，趁牠們擠在一起放雷。手動指定技能落點，能改變一整波的走向。
- **試試一直守**　每守過十波，就從三個祝福選一個。這局用祝福，下局還能拿強化石培養英雄。

支援繁體中文、簡體中文、英文、日文和韓文。第一次跟隨裝置，也可在「設定」切換。

## 把進度帶到 App

在原本的 App 開啟「設定 → 備份進度」，複製存檔碼。到新 App 貼上後按「讀取」。如果這台裝置還留有同站的舊進度，頁面會出現「把進度帶到 App」。

## 自己編譯

在合輯根目錄的 `apps/tower-defense` 準備 Node.js 22，執行 `npm ci`、`node prepare.mjs`。這會把遊戲檔案複製到兩個原生專案。

### Android

用 JDK 21、Android SDK 36 和 Android Studio 開啟 `android`。先把 `android/app/build.gradle` 的 applicationId 改為個人識別碼，或使用本頁 APK 的 `tw.mars.towerdefense.open`。同時更新 Android 的 capacitor.config.json。同步 Gradle 後，在 android 目錄執行 `./gradlew assembleDebug`，Windows 使用 `gradlew.bat assembleDebug`。

### iPhone

在 Mac 用 Xcode 開啟 `ios/App/App.xcodeproj`，等套件解析完成，選擇 App 的 Signing & Capabilities，設定自己的團隊和 Bundle Identifier，再選裝置執行。

## 授權

程式採 [MIT](LICENSE)，素材與音效來源見[製作名單](CREDITS.md)和[聲音清單](docs/audio-credits.md)。

## Android Play Games

[Android 隱私權政策](https://mars-tw.github.io/strategy-anthology/site/tower-defense/android-privacy.html)

預設建置不會啟動 Play Games。若要測試登入、成就、排行榜與手動備份，請使用自己的遊戲專案和測試帳號。

1. 在 Play Console 建立自己的遊戲服務，用 Android 應用程式識別碼及測試簽章設定 OAuth。啟用 Saved Games，建立一個分數越高越好的排行榜與三項成就。
2. 在 `android/app/src/main/res/values/mars_games.xml` 填入遊戲服務專案編號。在 `android/app/src/main/java/tw/mars/pgs/GameConfig.java` 填入實際的 `PACKAGE`、`BOARD` 與三個 `AWARDS`，確認設定後將 `LIVE` 改為 `true`。請勿提交金鑰或簽章。
3. 執行 `node prepare.mjs --play-games`，再建置 Android。每次更新遊戲內容後都要重新執行這道指令。分數取自最高波次，三項成就的門檻依序為 1、10、30。
4. 在遊戲設定開啟 Google Play Games。確認備份後才會上傳進度。還原會取代本機進度，請先留一份備份。發布前請用自己的帳號核對權限、資料安全、隱私權政策及適用的目標年齡規範。

[Android 隱私權政策](https://mars-tw.github.io/strategy-anthology/site/tower-defense/android-privacy.html)　[遊戲隱私權政策](https://mars-tw.github.io/tower-defense-skill/privacy.html)　[支援](https://mars-tw.github.io/tower-defense-skill/support.html)
