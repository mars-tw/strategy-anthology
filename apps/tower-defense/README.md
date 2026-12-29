# 無盡塔防

第一波怪已經過橋了。弓箭塔該蓋在橋頭，還是留在彎道多射幾箭？

![四座元素塔守護神殿](docs/cover.png)

這份 Android 原始碼以 1.0.3 為底，支援自行設定 Play Games。

## 手機畫面

| 主城 | 遠征 | 熔岩峽道 | 英雄 |
| --- | --- | --- | --- |
| ![主城開戰](docs/iphone-home.png) | ![遠征選關](docs/iphone-campaign.png) | ![守住彎道](docs/iphone-lava.png) | ![英雄陣容](docs/iphone-heroes.png) |

## 第一場怎麼守

1. 點「開戰」，找路邊的空位。第一座弓箭塔蓋在彎道，怪物轉彎時還在射程裡。
2. 怪物跑太快，補一座寒冰塔拖住牠們。等怪群聚在一起，把隕石拖到路上。
3. 遇到會讓塔停火的封口妖僧，把主力分開。想換個打法，在英雄的「演武場」先看招式。
4. 遠征有十張地圖、一百關。想試試能撐幾波，到「無盡」選「一直守」。

遊戲免登入，單人離線也能玩。第一次召喚英雄免費，之後用守城賺到的魂晶召喚。

## 自己編譯

安裝 Node.js 22 或更新版本。在專案根目錄執行以下指令，將遊戲資料放入 Android 專案。

~~~sh
npm ci
node prepare.mjs
~~~

### Android

準備 Java 21、Android SDK 36 和 Android Studio。用 Android Studio 開啟 `android` 資料夾，同步 Gradle，再選擇裝置執行。也可以在 `android` 目錄執行 `./gradlew assembleDebug`，Windows 使用 `gradlew.bat assembleDebug`。

測試簽章和商店簽章不同。手機上已經有正式版時，請先將本機專案的 `applicationId` 換成自己的識別碼，保留正式版和存檔。

## 授權與支援

此版本採用 Google 測試廣告設定。原版的五首背景曲未隨原始碼提供，音效與環境音仍保留。程式依 [MIT 授權](LICENSE) 提供。素材說明和個別授權見[素材來源](CREDITS.md)與[音效表](docs/audio-credits.md)。

[隱私政策](docs/privacy.html)　[遊戲支援](docs/support.html)

## Android Play Games

[Android 隱私權政策](https://mars-tw.github.io/strategy-anthology/site/tower-defense/android-privacy.html)

預設建置不會啟動 Play Games。若要測試登入、成就、排行榜與手動備份，請使用自己的遊戲專案和測試帳號。

1. 在 Play Console 建立自己的遊戲服務，用 Android 應用程式識別碼及測試簽章設定 OAuth。啟用 Saved Games，建立一個分數越高越好的排行榜與三項成就。
2. 在 `android/app/src/main/res/values/mars_games.xml` 填入遊戲服務專案編號。在 `android/app/src/main/java/tw/mars/pgs/GameConfig.java` 填入實際的 `PACKAGE`、`BOARD` 與三個 `AWARDS`，確認設定後將 `LIVE` 改為 `true`。請勿提交金鑰或簽章。
3. 執行 `node prepare.mjs --play-games`，再建置 Android。每次更新遊戲內容後都要重新執行這道指令。分數取自最高波次，三項成就的門檻依序為 1、10、30。
4. 在遊戲設定開啟 Google Play Games。確認備份後才會上傳進度。還原會取代本機進度，請先留一份備份。發布前請用自己的帳號核對權限、資料安全、隱私權政策及適用的目標年齡規範。
