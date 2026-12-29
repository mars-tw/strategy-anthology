/* =========================================================================
 * lore.js — 《神魔誌》敘事資料層
 * 純資料與純函式；不碰 DOM、時間或隨機。UI 端負責注入 meta/state。
 * ========================================================================= */

const WORLD_LORE = {
  title: "神魔誌·序",
  body: [
    "天樞崩裂那一夜，星星像斷了線的珠子，嘩啦啦全掉進裂界。神跟魔的命數一起摔碎了。有的變成妖潮，有的只剩一個名字，在黑裡面摸來摸去，想找一個還記得自己的人。",
    "剩最後一界的時候，女神把手上最後一點神火點起來，放在聖壇上。妖魔一波一波湧過來，就為了吃掉那點光。火要是滅了，山啊河啊、走掉的人、大家拚命護過的東西，就真的沒有人記得了。",
    "女神拿魂晶去叫那些掉下來的神魔。她沒有下命令，也沒說要原諒誰。她只問一句：都到這裡了，還有沒有什麼，是你想護著的？"
  ],
};

const CAMPAIGN_CHAPTERS = [
  {
    id: "awakening-altar",
    title: "I〈覺醒之壇〉",
    epithet: "神火初燃",
    oracle: "醒來吧。抱歉把你們吵醒，天樞裂了，我能叫的只剩你們。",
    body: "荒草裡亮起一點火。封神榜上的、史書裡的、廟口講古講到一半的，那些名字被魂晶一個一個喊回來，站到同一條線上。",
    unlock: { type: "start", value: 0 },
  },
  {
    id: "first-rift",
    title: "II〈裂界初潮〉",
    epithet: "妖影聞火",
    oracle: "牠們恨的是光。火還亮著，牠們就會一直來。",
    body: "第一批妖怪踩出裂縫的時候，連風都是腥的。女神站在壇邊看了一會兒，心裡有底：這要守很久，今晚只是第一晚。",
    unlock: { type: "wave", value: 1 },
  },
  {
    id: "demon-gate",
    title: "III〈魔門啟封〉",
    epithet: "群魔識路",
    oracle: "第五波別放牠們過去。路一旦被記熟，以後天天都來。",
    body: "第五波之後，那道裂縫看起來像一扇門，有人從裡面往外推。牠們開始認塔、找哪邊比較弱，也在偷看你們會不會吵架。",
    unlock: { type: "wave", value: 5 },
  },
  {
    id: "first-boss",
    title: "IV〈王影墜壇〉",
    epithet: "首尊魔王",
    oracle: "打倒牠。順便跟底下那些講一聲，這盞燈有人顧。",
    body: "第一隻魔王倒下來，聖壇安靜了一下。女神沒有跟著鬆口氣，她聽見更底下有東西翻了個身，眼睛才剛剛睜開。",
    unlock: { type: "boss", value: 1 },
  },
  {
    id: "ashen-oath",
    title: "V〈灰誓之軍〉",
    epithet: "英靈成陣",
    oracle: "以前的事，別人愛怎麼講隨他們。現在站你旁邊的是誰，看清楚就好。",
    body: "第十五波下了一場灰雨，大家慢慢習慣肩膀靠著肩膀。妲己放火前會先喊一聲，關羽那把刀，也開始替不認識的人擋。",
    unlock: { type: "wave", value: 15 },
  },
  {
    id: "starless-front",
    title: "VI〈無星前線〉",
    epithet: "天樞沉默",
    oracle: "星星都不亮了。你們偶爾喊我一聲，我就知道該往哪走。",
    body: "第二十五波以後，天上一顆星都找不到。大家改看別的認路：哪座塔還亮著、誰在放招、誰又在跟誰鬥嘴。",
    unlock: { type: "wave", value: 25 },
  },
  {
    id: "last-flame",
    title: "VII〈最後神火〉",
    epithet: "裂界未終",
    oracle: "我本來只敢求四十波。你還在啊，那我們就繼續。",
    body: "第四十波打完，裂縫沒有關，聖壇也沒有倒。女神忽然懂了，大家說的「最後一界」就是這裡：還有人肯留下來顧火的地方。",
    unlock: { type: "wave", value: 40 },
  },
];

const HERO_LEGENDS = {
  knight: {
    epithet: "誓盾聖騎",
    stages: [
      { bond: 1, title: "序·破盾", text: "我以前在一座小城顧城門。城破那天，我把盾插在橋頭，叫孩子們從我背後跑。我不敢回頭數。" },
      { bond: 5, title: "承·守誓", text: "這裡的火一亮，很像那座小城開城門的時候。我那時候只顧一個門。這次，還能回家的路，我都顧。" },
      { bond: 10, title: "轉·同行", text: "盾借別人拿了一下，手有點空。牧師叫我坐著給他看傷口，我就坐了。原來撐不住是可以講的。" },
      { bond: 15, title: "合·不退", text: "盔甲上到處是傷，修的人問我要不要換一副。不用。每一道我都記得是替誰擋的。明天我還是站最前面。" },
    ],
  },
  archer: {
    epithet: "逐風遊俠",
    stages: [
      { bond: 1, title: "序·離林", text: "我出森林的時候就帶這把舊弓。哪家的旗我都不跟，哪裡缺一個先聽見風聲的人，我就去哪。" },
      { bond: 5, title: "承·聽風", text: "草倒下去是有聲音的，你仔細聽。牠們還沒露臉我就知道了。我先放一箭，後面的人就能多喘一口氣。" },
      { bond: 10, title: "轉·定弦", text: "我以前覺得，能一直走才叫自由。最近這把弓每天都掛在同一根釘子上，掛著掛著，我也沒有很想走。" },
      { bond: 15, title: "合·歸路", text: "裂界一颳風，東西南北全亂掉。我把箭放在手心轉，看它停哪邊。轉了三次，都指著你們這裡。……沒有啦，跟你講一聲而已。" },
    ],
  },
  mage: {
    epithet: "燼頁大法師",
    stages: [
      { bond: 1, title: "序·焚書", text: "那半座圖書塔是我燒的，不用替我講話。禁咒要是流出去，會死更多人。我站在那裡看它燒完，才知道書也會傷人。" },
      { bond: 5, title: "承·控焰", text: "剩下這幾頁焦掉的，我重新讀了一遍，旁邊都加了註。年輕時畫火紋，是想聽人說一聲厲害。你看這幾條，是界線，火到這裡就停。" },
      { bond: 10, title: "轉·留白", text: "把東西炸掉，學徒第一年就會了，難的是收。我現在畫法陣都會空一塊，那塊留給你們走位，順便讓我自己喘一下。" },
      { bond: 15, title: "合·明燈", text: "那把火燒過我半座書塔，後來拿來照書，晚上看字剛剛好。你要借書自己拿，燈我會留著。" },
    ],
  },
  iceMage: {
    epithet: "霜心法師",
    stages: [
      { bond: 1, title: "序·封河", text: "我封過一條河。對岸有瘟疫，不封，會過來。這邊的人都活下來了。後來沒有人敢走近我。" },
      { bond: 5, title: "承·慢息", text: "昨天有人跟我說謝謝。牠們在冰上走得慢，他才有時間站起來。我不知道要回什麼。我有點頭。" },
      { bond: 10, title: "轉·融雪", text: "大家以為我冷是在趕人。冬天的種子也要先埋在雪裡，才等得到春天。我沒有在趕你。" },
      { bond: 15, title: "合·清晨", text: "天快亮的時候，風會停。你蹲低一點看，冰底下有光在走。以前都我一個人看。今天有你。" },
    ],
  },
  valkyrie: {
    epithet: "雷翼女武神",
    stages: [
      { bond: 1, title: "序·墜翼", text: "我掉下來那天，號角早就沒人吹了，槍也斷成兩截。可是滿地都是我的人。我得一個一個帶回去，一個都不能少。" },
      { bond: 5, title: "承·再臨", text: "以前我只挑最勇敢的帶走。現在我換位置了，站在還沒準備好要死的人前面。雷我來擋，你躲好。" },
      { bond: 10, title: "轉·改命", text: "我有一本冊子，記的是誰在哪一天戰死。前陣子我換了一本新的，記誰活到明天。這本快寫滿了，我很喜歡。" },
      { bond: 15, title: "合·鳴槍", text: "翅膀好了，我試飛過，聲音還是一樣大。有人問我什麼時候回英靈殿。我說我已經到了，剛剛點過名，全員都在。" },
    ],
  },
  cleric: {
    epithet: "微光牧師",
    stages: [
      { bond: 1, title: "序·殘燭", text: "我那間神殿很小，沒出過什麼神蹟，就一根快燒完的蠟燭。不認識的人我也天天替他們求，求久了，總覺得有人在聽。" },
      { bond: 5, title: "承·回聲", text: "後來女神真的回我了。傷口啊，我沒辦法讓它沒發生過。最痛的那一下，我可以坐在旁邊，陪你等它過去。" },
      { bond: 10, title: "轉·同禱", text: "晚上我也替外面那些求一求。牠們做過的事，我不會幫忙說情。我是想，萬一有誰還想回家，總要有盞燈吧。" },
      { bond: 15, title: "合·晨鐘", text: "我早上敲鐘，敲得不大聲，前線聽得到就好。聽到了，就是又過了一晚。你昨天有睡嗎？粥還熱，先吃再說。" },
    ],
  },
  daji: {
    epithet: "九尾妖狐",
    stages: [
      { bond: 1, title: "序·九尾妖狐", text: "我原本是有蘇氏的女兒，什麼也沒做錯。是畫軸裡那雙眼睛先看上我這張臉。最後一個還屬於我的早上，窗紙上有露水，我記到現在。" },
      { bond: 5, title: "承·焚心", text: "摘星樓燒了七天七夜。大家都說是狐狸害的，這樣講比較快嘛。可是你有沒有聽過誰問一句：當初是誰把我鎖進那座宮，連哭都要我笑著哭？" },
      { bond: 10, title: "轉·契約", text: "女神把我從灰裡面撿起來，說：「妳的火燒得掉一座宮，也護得住一座壇。」我活了這麼久，第一次有人讓我自己選要燒什麼。" },
      { bond: 15, title: "合·護焰", text: "我的火只往裂縫那邊燒，燒不到你們，不用一直往後退。我還是很愛笑，這你知道的。只是最近有幾次是真的，封神榜大概沒空寫這個。" },
    ],
  },
  guanyu: {
    epithet: "赤面魔關羽",
    stages: [
      { bond: 1, title: "序·赤刃", text: "人家提到關某，先想到的是忠義。我醒來那天，胸口的血是黑的。青龍刀還認得我的手，我自己倒要多看兩眼，才認得自己。" },
      { bond: 5, title: "承·失義", text: "別人怕我，我不怪。我怕的是哪天早上起來，忘了什麼叫義，忘了桃園那天風吹過來是什麼聲音。所以我每天都想一遍。" },
      { bond: 10, title: "轉·聖壇", text: "女神沒說要替我把血洗乾淨。她只問，我的刀要對著哪邊。我想了很久，把刀轉過去，對著裂縫。上回這樣答應人，是在桃園。" },
      { bond: 15, title: "合·義火", text: "我一直以為，講義氣的人不會摔跤。結果我摔得比誰都重。爬起來，回頭把人護好，那才算數。欠你們的，關某慢慢還。" },
    ],
  },
  wukong: {
    epithet: "鬥戰行者",
    stages: [
      { bond: 1, title: "序·金箍", text: "五行山一碎，俺想說這下總沒東西壓得住俺了吧。結果天樞裂開那晚，到處都有人壓在石頭底下喊痛。那個聲音俺熟，俺自己喊過五百年。" },
      { bond: 5, title: "承·不馴", text: "別叫俺英雄，聽了渾身癢。每次妖怪一靠近聖壇，俺嘴巴還在罵，棍子已經打下去了。棍子比俺老實，你看棍子就好。" },
      { bond: 10, title: "轉·回首", text: "女神問俺想不想回花果山。俺看著那盞火，先想到滿山的猴子，再想到那個家，俺當年沒守住。胸口忽然重重的。你先去睡，俺再坐一下。" },
      { bond: 15, title: "合·齊天", text: "當年喊齊天，是要跟天比高。今天俺再喊一次，是喊給裂界聽的：只要俺老孫在，這盞火就低不了頭，也不會孤單。" },
    ],
  },
  nezha: {
    epithet: "蓮火少年",
    stages: [
      { bond: 1, title: "序·剔骨", text: "命我還過一次了，骨頭也還了。現在這身是蓮藕做的，輕得跟風一樣。可是心裡有塊東西很重，比海還重。我不太想講，先跳過。" },
      { bond: 5, title: "承·風火", text: "大家都嫌我風火輪踩太快。不是啊，你有沒有晚到過一步？就一步。到了那邊，怎麼喊都沒有人回你。所以我會一直這麼快。" },
      { bond: 10, title: "轉·不欠", text: "女神說，留在這裡不是還債，叫我不要一直算。我第一次把槍放下來，重新數了一遍要保護的人。這次有把我自己算進去。" },
      { bond: 15, title: "合·蓮心", text: "今天打完，胸口竟然不痛了。我就一直笑，他們問我在笑什麼，我也不知道。我到底有沒有錯，改天再吵，先讓我笑完。" },
    ],
  },
  leizhenzi: {
    epithet: "雷翼天將",
    stages: [
      { bond: 1, title: "序·雷翼", text: "我一出生就跟打雷一樣，大家都抬頭看我的翅膀，沒有人問我怕不怕。我那時候很小，雷聲太近我也會怕。我只是想回家。" },
      { bond: 5, title: "承·震野", text: "雲壓很低的時候，我就飛上去引雷。亮那一下，底下的人就看得到腳要踩哪裡。我自己也是靠那一下，才找得到地方可以停。" },
      { bond: 10, title: "轉·人聲", text: "天上叫我打哪裡，我就打哪裡，我以為這樣才叫乖。後來我會先聽塔下面的人喘得急不急，急的話，我就收一點力、打準一點。小聲打雷，我練了很久。" },
      { bond: 15, title: "合·破雲", text: "剛剛我把黑雲撕開，火光照到翅膀上，暖暖的。打雷的聲音聽起來不像在罵人了，像很遠的地方寄信來，說我可以留下來。" },
    ],
  },
  niumowang: {
    epithet: "平天牛魔",
    stages: [
      { bond: 1, title: "序·平天", text: "以前我說要平天，整座山都在抖，有夠威風。後來鐵扇走了，兄弟也散了，那張椅子坐起來真正冷。我沒跟人講過，我會後悔。" },
      { bond: 5, title: "承·怒斧", text: "好聽話我不會講啦。看到妖怪靠過來，我就一斧頭把牠劈回去。女神講我那個不是生氣，是怕。……她沒講錯，我怕又剩我一個。" },
      { bond: 10, title: "轉·低首", text: "前幾天我跟人說歹勢，講完耳朵燒到晚上，打魔王都沒這麼累。結果人家講沒要緊，照樣盛飯給我。我坐在那邊都沒出聲，也沒人在怕我。" },
      { bond: 15, title: "合·護山", text: "我還是牛魔王，斧頭也還是這支。差別是以前這座山只放得下我一張椅子，現在多擺了好幾張。要回來的，攏總來坐。" },
    ],
  },
  baisuzhen: {
    epithet: "白蛇靈醫",
    stages: [
      { bond: 1, title: "序·斷橋", text: "斷橋那天的雨聲，我到現在都記得。後來塔的影子蓋下來，外面的人講到我，開頭一定是個「妖」字。後面那一大段感情，我想講，沒有人要聽。" },
      { bond: 5, title: "承·青霜", text: "這個陣我佈得慢，你別急，先坐。每下一層霜，我就想到一個跟我一樣被誤會過的人。能替他們爭一口氣也好，哪怕只有一口。" },
      { bond: 10, title: "轉·不悔", text: "女神問我，後不後悔下山。不後悔。愛過一個人，也為他吃過苦，才知道凡人一個小小的願望，一碰就碎。所以我要守。" },
      { bond: 15, title: "合·歸水", text: "你看，霜繞著火走，火也沒有熄。在塔裡那些年，我一直在等誰來放我出去。後來路是我自己開的，一直開到水邊。改天帶你去走走。" },
    ],
  },
  erlangshen: {
    epithet: "天眼真君",
    stages: [
      { bond: 1, title: "序·天眼", text: "第三隻眼什麼都看得到。妖怪看得到，人心裡在想什麼也看得到。看得太清楚，結果很多年我不敢讓誰靠近。只有哮天犬例外。" },
      { bond: 5, title: "承·哮影", text: "哮天犬趴在裂縫旁邊，耳朵沒有豎起來，表示沒事。我照樣出刀。跟以前不一樣的只有一件：背後有人。我不用一直回頭。" },
      { bond: 10, title: "轉·閉目", text: "女神叫我有空把天眼閉起來。我試了。閉著眼睛，聽得到你們走來走去、拿碗、講話。沒有盯著，也沒出事。我多閉了一會兒。" },
      { bond: 15, title: "合·破邪", text: "天眼睜開，躲在哪我都找得到。闔起來以後，我聽腳步聲就知道是誰回來了。巡邏我走得快，到轉角會停一下，等你們跟上。" },
    ],
  },
  zhongkui: {
    epithet: "封魔判官",
    stages: [
      { bond: 1, title: "序·落榜", text: "我考過試。文章沒有問題，輸在這張臉，榜上就沒有我。後來的人只記得我長得兇、會抓鬼。那年我也是滿心歡喜去的，只求有人公平看我一眼。" },
      { bond: 5, title: "承·判筆", text: "鬼的案子我判得很快。人的案子，我一定從頭聽到尾。被人看一眼就定罪，那種痛我知道。受冤的人最怕的，是講了也沒有人聽。" },
      { bond: 10, title: "轉·封陣", text: "女神把封魔陣交給我，我沒問舊帳能不能一筆勾銷。我只問她，這一筆畫下去，火能不能多亮一會兒，讓那些冤魂今晚少怕一點。" },
      { bond: 15, title: "合·正名", text: "人家把我貼在門上，是要我趕鬼。聖壇這邊，我自己站門口。兇的不敢來，受委屈的敲門就進得來。只有這種，我准他插隊。" },
    ],
  },
};

// 登場台詞：每位英雄 1 句（R74 B-03 縮幅版），依 HERO_LEGENDS 傳記人設撰寫，≤22 字。
const DEPLOY_QUOTES = {
  knight: "你們往後站，門我來顧。",
  archer: "我只是路過啦。好啦，幫你射完再走。",
  mage: "退後三步。上次沒退的，眉毛還沒長。",
  iceMage: "地上滑，慢慢走。對，我在說妖怪。",
  valkyrie: "全員報數！少一個，我都去搶回來。",
  cleric: "哪裡痛先跟我講，不要忍喔。",
  daji: "哎喲，又要怪我放火囉？",
  guanyu: "茶先泡著。關某砍完回來，茶還是燙的。",
  wukong: "俺老孫來也！筋斗雲停這，不會被拖吊吧？",
  nezha: "到了到了！沒有遲到，先不要罵。",
  leizhenzi: "要打雷了喔！先摀耳朵，我盡量小聲。",
  niumowang: "夭壽，吃飯時間也要來亂？緊，劈完開飯。",
  baisuzhen: "天氣要涼了，多穿一件。霜是我下的。",
  erlangshen: "躲草叢那隻，我看到你了。哮天犬，坐。",
  zhongkui: "下一位。名字報上來，不准插隊。",
};

// 限定英雄不在常駐名單裡，台詞另外放；少了這兩句，上場時會一句話都不說。
const LIMITED_DEPLOY_QUOTES = {
  expeditionHero: "漲潮囉，鞋子先脫。剩下的我來沖掉。",
  endlessHero: "先許願再放箭。這支許的是準時下班。",
};

const ORACLE_WHISPERS = [
  "火本來就會滅啊。是一直有人來添柴，才亮到現在。",
  "牆倒了可以再砌。名字我都有記，牠們吞不掉。",
  "把魂晶貼在耳邊，會聽到他們最後說的那句話。",
  "慌的時候先看火。火沒歪，就還有時間喘口氣。",
  "門我沒有封死，留了一條縫。明天要從那裡進來。",
  "外面怎麼傳你，我沒在聽。你自己講，我聽。",
  "天上很久沒回話了。沒關係，我們自己商量。",
  "受傷要講。上次有人躲在石橋底下自己包，我有看到。",
  "撐過幾波我有在數。誰陪你撐的，你自己要記得。",
  "牠們最怕的，是你們吵完架還坐下來一起吃飯。",
  "我沒有要命令你。就問一聲，今天能不能留下來？",
  "天亮了，火還在，你也還在。跟你說喔，昨晚我其實有點怕。",
];

const MAP_LORE = {
  plains: {
    title: "翠綠平原",
    lines: [
      "西側林口先有腳步聲，牠們每次都從那裡進來。溪邊的石門早就倒了，要過河只剩中間那座石橋。",
      "橋頭擋得住就先擋，漏掉的到東岸再收。女神的石壇在右下角，再過去就沒路退了。",
    ],
  },
  canyon: {
    title: "迂迴峽谷",
    lines: [
      "妖潮從西口爬上高地，過了上橋，再沿東岸石壁一路往下走。兩座石橋中間是斷崖，往下看腿會軟。",
      "過了下橋，牠們就回到崖腳，再走南側長尾路去右下聖壇。前線、東岸、尾段都要有人顧，少顧一邊就會破。",
    ],
  },
  lava: {
    title: "熔岩峽道",
    lines: [
      "牠們從右上裂口冒出來，左上整片都是熔岩海。能站人的只有幾塊島台，靠黑曜堤連著，站久了鞋底會黏。",
      "過了島台就是南岸那條長路，直通右下的黑曜壇。裂口、島台、尾段，斷掉一段，牠們就近一步。",
    ],
  },
  // 百關遠征第 31 關之後的七張地圖。少了這些會退回翠綠平原，開場就講錯地方。
  mist: {
    title: "迷霧林地",
    lines: [
      "霧從林口一路漫到松徑，塔打不遠，連自己人都要喊名字才找得到。",
      "山澗上只有一座苔石橋，牠們一定走那裡。聽到青苔被踩滑的聲音，就可以打了。",
    ],
  },
  harbor: {
    title: "潮汐港灣",
    lines: [
      "船會分兩批靠西碼頭，下來的怪有快有慢，眼睛要放亮一點。",
      "中間隔著一條水道，只有浮橋能過。過了橋就是東港，再後面就是石壇。",
    ],
  },
  ruins: {
    title: "風蝕古城",
    lines: [
      "城門只剩半邊，風從洞裡灌進來，聽起來很像有人在嘆氣。",
      "牠們會繞過斷塔、穿過石庭，再從東廊下來。能蓋塔的空地不多，每一塊都要算。",
    ],
  },
  frost: {
    title: "霜脊山道",
    lines: [
      "牠們從右上的雪口進來，腳印很快就被雪蓋掉，要靠耳朵聽。",
      "冰隙上有南北兩條棧道，走完才到峰頂。冰裡長大的怪不怎麼怕冷，緩速別指望太多。",
    ],
  },
  mirror: {
    title: "鏡湖神殿",
    lines: [
      "湖水平得像鏡子，走過去會看到兩個自己。有一個，不會跟著你停下來。",
      "牠們沿湖岸繞進來，過神殿長橋，再往下走到石壇。隊伍裡有人抱著鏡子，先找到那一個。",
    ],
  },
  storm: {
    title: "雷鳴要塞",
    lines: [
      "要塞的避雷柱早就斷了，雷愛打哪就打哪。每三波，會有一座塔被震到停火。",
      "西壘跟東壘隔著斷崖，中間一條鐵索橋。兩邊都要有塔，停火的時候才有人頂。",
    ],
  },
  crown: {
    title: "星落王城",
    lines: [
      "星星就是掉在這座城裡的，外城的牆到現在摸起來還溫溫的。",
      "從外城、內庭到王座，一共三道防線。牠們很清楚，你最怕哪一道先破。",
    ],
  },
};

const WAVE_BEATS = {
  1: { title: "神火初燃", line: "草長得比人高，燈倒是先亮了。欸，今天第一個到的是你。" },
  5: { title: "魔門試探", line: "第五波。牠們開始認得路了，傷腦筋。" },
  10: { title: "灰雨前線", line: "雨下了一整晚。走過來的，都是沒人接回家的。別讓牠們碰到火。" },
  15: { title: "灰誓成陣", line: "以前女神晚上都是一個人。今天塔跟英雄，排了滿滿一排。" },
  25: { title: "無星前線", line: "天上一顆星都沒有。還好塔有亮，跟著塔走就不會迷路。" },
  40: { title: "最後神火", line: "第四十波。女神又往火裡添了一把柴，看來今晚還沒有要收。" },
};

const EVENT_FLAVOR = {
  rush: "連風都在逃。",
  elite: "來的不多，每隻都是硬骨頭，打起來手會痠。",
  swarm: "先聽到翅膀聲，抬頭才發現天暗了一半。",
  treasure: "妖怪堆裡有金光在晃。手可以快，眼睛別花。",
  rift: "裂縫張大了一點，混進幾張沒看過的臉。",
  eclipse: "神火被陰影蓋住一半，塔打起來沒力，不過賞金比較肥。",
  pilgrim: "有人提燈要借過。護衛看起來弱弱的，錢袋倒是很沉。",
};

const BOSS_INTRO = {
  boss: "魔王低聲笑了：燈還亮著啊？沒關係，我來關。",
  yaksha: "夜叉王舉刃敲了敲門：有人在家嗎？我自己進來囉。",
};

// 有名字的首領各講各的；名字對到關卡資料的 finale.name，對不到就用上面兩句。
const BOSS_NAMED_INTRO = {
  "渡魂橋叉": "渡魂橋叉蹲在橋頭：過橋要收費，你們一人一盞燈。",
  "裂谷羊魔": "裂谷羊魔朝兩頭喊：喂！有聽到回音嗎？那些都是我的石頭。",
  "赤爐鬼王": "赤爐鬼王敲敲胸口的爐門：你們嫌熱？我還沒開始燒咧。",
  "幽棺判母": "霧裡傳來幽棺判母的聲音：不用找了，我就在你旁邊。",
  "沉淵龍帥": "沉淵龍帥把鐵錨往岸上一頓：本船已靠岸，只下客，不載人回去。",
  "鎮門石王": "鎮門石王動了一下，灰掉滿地：站了三百年，剛好活動一下。",
  "寒關槍將": "寒關槍將把槍一橫：大的還在睡。要打可以，打小聲一點。",
  "雪脊狻猊": "雪脊狻猊哈了一口白氣，整條山道的燈都抖了一下。",
  "照魂神女": "照魂神女和倒影一起開口：你打我，先想想會打到誰。",
  "霹靂嶽君": "霹靂嶽君抬頭看天：下一道雷，你猜會打中哪一座塔？",
  "破陣雙刀": "破陣雙刀轉了轉手腕：主上說不用排隊，那我先上。",
  "隕星帝君": "隕星帝君沒有站起來：走到這裡辛苦了。燈放下，就可以回家。",
};

// 魔物圖鑑：牠從哪來、出手是什麼樣子。數值、弱點和出沒關卡由圖鑑從遊戲資料讀，不寫在這裡。
const ENEMY_TALES = {
  slime: { story: "裂縫滴下來的第一灘東西就是牠。吞過幾個走錯路的人，骨頭還卡在身上。聞到神火就一路爬過來，踩到還會黏鞋底。", move: "撐起上半身，兩隻爛泥手一起拍下來，毒涎濺一圈。" },
  goblin: { story: "專撿別人不要的裝備來穿。膽子小、腳程快，被瞄準就往旁邊一閃，閃完還回頭笑你。", move: "溜到你旁邊，短刀連捅兩下就跑。" },
  orc: { story: "本來在山腳幫人扛石頭，裂界塌下來那晚被埋了三天。爬出來以後，誰擋路牠就推誰。", move: "狼牙棒舉過頭，一棒下去地都裂開。" },
  bat: { story: "一大家子住在廢棄的鐘樓，一起飛、一起餓。你以為打散了，小的又自己跟上來。", move: "整群一起尖叫，聲音一圈一圈推過來。" },
  frostwolf: { story: "從北邊雪線退下來的狼。牠呼一口氣路面就結冰，自己倒是踩得很穩。聽說牠怕灶火。", move: "前爪撲過來，碎冰跟著炸開。" },
  imp: { story: "從廟口香爐偷跑出來的一點火苗，越玩越大隻。看到什麼都想點點看，包括你的塔。", move: "搓一團火丟過來，丟完自己先笑。" },
  shieldman: { story: "他守的那座城早就不在了，盾牌上的字也磨平了，還是捨不得放。盾打穿，才看得到人。", move: "整面盾牌往前撞，像一扇門砸過來。" },
  medic: { story: "穿綠袍走最慢的那個，手卻沒停過。牠不太打你，牠只負責讓旁邊的打不死。", move: "木杖點一下，旁邊的傷口就合起來。" },
  frostwraith: { story: "掉進河底的名字，凍久了就自己站起來。你一停手，牠身上的冰又一片一片長回去。", move: "碎冰繞著身體轉，手一指全部飛出去。" },
  lavagolem: { story: "火山自己捏的保鑣，胸口那團火就是心臟。走這麼慢，是因為每一步都要先把地面燒軟。", move: "一拳捶進地裡，火從裂縫噴出來。" },
  emberbat: { story: "鐘樓那家蝙蝠的遠房親戚，搬去火山口住，住到全身著火。打下來，還會掉一隻小的。", move: "翅膀一收往下衝，後面拖一條火。" },
  thunderronin: { story: "雷劈在刀上那天，主人倒了，刀還在往前走。血越少，雷聲就越近。", move: "拔刀只有一下。等你聽到雷聲，已經砍完了。" },
  abysshound: { story: "裂縫最底下養的狗，聞過一次神火就忘不掉。受傷不會逃，只會越跑越快。", move: "咬住不放，牙縫裡一直放電。" },
  silencer: { story: "食指放在嘴巴前面那個就是牠。唸一句咒，旁邊的塔就啞了。牠不拆塔，只偷走塔的聲音。", move: "一張符貼上來，連風聲都沒了。" },
  mirrorling: { story: "躲在破鏡子裡長大的孩子，只記得被雷劈的那一下。你先出招，牠就原封不動還你。", move: "鏡盾舉起來，照到什麼就還什麼。" },
  warden: { story: "背著門板走路的大個子。門還在，後面那群就還敢走；牠倒了，大家才開始怕。", move: "門板往地上一插，金光罩住旁邊的人。" },
  yaksha: { story: "以前替天樞巡夜，天樞塌了，沒人叫牠下班。兩把刀拖在地上，聽到那個聲音就是牠到了。", move: "雙刀交叉劈下來，雷跟著落一整排。" },
  boss: { story: "裂縫那頭一直在推門的就是牠。牠不急，每次都走最後面，等你把錢花光了才到。", move: "吸一口氣，整條路都是火。" },
};

// R75 B-02 最小版：波次預告詞——4 句確定性模板（以波數輪替，不用亂數），
// 里程碑波優先用 WAVE_BEATS、Boss 波用 BOSS_INTRO、事件波附掛 EVENT_FLAVOR。
// 第 40 波之後只進戰報 log、不上 banner/情報卡（channel 由呼叫端遵守）。
const WAVE_HERALD_TEMPLATES = [
  "斥候回報：第 {wave} 波出發了，走老路。箭塔先上弦啦。",
  "斥候蹲在裂縫旁邊：第 {wave} 波，腳步聲很近了，我先撤。",
  "聖壇的火抖了一下。第 {wave} 波，這批看起來餓很久了。",
  "烽火點起來了！第 {wave} 波，這批比上一批還難趕。",
];
const WAVE_HERALD_BANNER_MAX_WAVE = 40;

function normalizeBondLevel(bondLevel) {
  const n = Math.floor(Number(bondLevel) || 0);
  return n > 0 ? n : 0;
}

function legendStageFor(heroId, bondLevel) {
  const legend = HERO_LEGENDS[heroId];
  if (!legend || !Array.isArray(legend.stages)) return null;
  const level = normalizeBondLevel(bondLevel);
  let unlocked = null;
  for (const stage of legend.stages) {
    if (level >= stage.bond) unlocked = stage;
  }
  return unlocked;
}

function unlockSatisfied(unlock, ctx) {
  const c = ctx || {};
  const wave = Math.max(0, Math.floor(Number(c.bestWave) || 0), Math.floor(Number(c.clearedWave) || 0));
  const bossKills = Math.max(0, Math.floor(Number(c.bossKills) || 0));
  if (!unlock || unlock.type === "start") return true;
  if (unlock.type === "wave") return wave >= Math.max(0, Math.floor(Number(unlock.value) || 0));
  if (unlock.type === "boss") return bossKills >= Math.max(1, Math.floor(Number(unlock.value) || 1));
  return false;
}

function campaignUnlockState(ctx) {
  const out = {};
  for (const chapter of CAMPAIGN_CHAPTERS) out[chapter.id] = unlockSatisfied(chapter.unlock, ctx);
  return out;
}

function normalizeSeenIds(seenIds) {
  if (seenIds instanceof Set) return seenIds;
  if (Array.isArray(seenIds)) return new Set(seenIds);
  if (seenIds && typeof seenIds === "object") return new Set(Object.keys(seenIds).filter((id) => seenIds[id]));
  return new Set();
}

function evaluateCampaignUnlocks(seenIds, ctx) {
  const seen = normalizeSeenIds(seenIds);
  const state = campaignUnlockState(ctx);
  return CAMPAIGN_CHAPTERS
    .filter((chapter) => state[chapter.id] && !seen.has(chapter.id))
    .map((chapter) => chapter.id);
}

function oracleWhisper(index) {
  const len = ORACLE_WHISPERS.length;
  const n = Math.floor(Number(index) || 0);
  return ORACLE_WHISPERS[((n % len) + len) % len];
}

function mapLoreFor(mapId) {
  return MAP_LORE[mapId] || MAP_LORE.plains;
}

function deployQuoteFor(heroId) {
  return DEPLOY_QUOTES[heroId] || LIMITED_DEPLOY_QUOTES[heroId] || "";
}

// 英雄頭頂只飄第一句，斷在標點，不會切掉半句。
function deployLeadFor(heroId) {
  const quote = deployQuoteFor(heroId);
  const lead = quote.match(/^.{4,12}?(?=[，。！？…])/u);
  return lead ? lead[0] : quote.slice(0, 12);
}

function waveBeatFor(wave) {
  const key = Math.max(0, Math.floor(Number(wave) || 0));
  return WAVE_BEATS[key] || null;
}

// 確定性波次預告：同一 (wave, eventId, isBoss) 永遠回同一句；不碰時間與亂數。
function waveHeraldFor(wave, eventId, isBoss) {
  const w = Math.max(1, Math.floor(Number(wave) || 1));
  const channel = w > WAVE_HERALD_BANNER_MAX_WAVE ? "log" : "banner";
  const beat = WAVE_BEATS[w];
  if (beat) return { wave: w, channel, source: "beat", text: `${beat.title}：${beat.line}` };
  if (isBoss) return { wave: w, channel, source: "boss", text: BOSS_INTRO.boss };
  const base = WAVE_HERALD_TEMPLATES[(w - 1) % WAVE_HERALD_TEMPLATES.length].replace("{wave}", String(w));
  const flavor = EVENT_FLAVOR[eventId] || "";
  return {
    wave: w,
    channel,
    source: flavor ? "event" : "template",
    text: flavor ? `${base}（${flavor}）` : base,
  };
}

// R75 抽卡回饋：稱號＋台詞（重用 HERO_LEGENDS 傳記稱號與 DEPLOY_QUOTES 人設台詞）。
function gachaRevealFor(heroId) {
  const legend = HERO_LEGENDS[heroId];
  return {
    epithet: legend && legend.epithet ? legend.epithet : "",
    quote: DEPLOY_QUOTES[heroId] || "",
  };
}

function eventFlavorFor(eventId) {
  return EVENT_FLAVOR[eventId] || "";
}

function bossIntroFor(type, name) {
  if (name && Object.prototype.hasOwnProperty.call(BOSS_NAMED_INTRO, name)) return BOSS_NAMED_INTRO[name];
  return BOSS_INTRO[type] || "";
}

const TD_LORE = {
  WORLD_LORE,
  CAMPAIGN_CHAPTERS,
  HERO_LEGENDS,
  DEPLOY_QUOTES,
  LIMITED_DEPLOY_QUOTES,
  ORACLE_WHISPERS,
  MAP_LORE,
  WAVE_BEATS,
  EVENT_FLAVOR,
  BOSS_INTRO,
  BOSS_NAMED_INTRO,
  ENEMY_TALES,
  WAVE_HERALD_TEMPLATES,
  legendStageFor,
  campaignUnlockState,
  evaluateCampaignUnlocks,
  oracleWhisper,
  mapLoreFor,
  deployQuoteFor,
  deployLeadFor,
  waveBeatFor,
  waveHeraldFor,
  gachaRevealFor,
  eventFlavorFor,
  bossIntroFor,
};

if (typeof window !== "undefined") {
  Object.assign(window, TD_LORE, { TD_LORE });
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = TD_LORE;
}
