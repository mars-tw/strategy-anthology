/* 塔的改建、英雄合擊和無盡祝福。只保留在這一局，永久獎勵由 progression 結算。 */
(function (root) {
  "use strict";
  const titles = {
    arrow:["穿甲弩","望風樓","連珠弩"], cannon:["龍焰砲","望海砲","雙龍砲"],
    frost:["凝霜柱","冰槍閣","雪崩陣"], tesla:["天罰臺","引雷閣","雷網"],
    poison:["蝕骨鼎","青蛇臺","雙毒爐"], sniper:["破甲銃","千里眼","雙鷹銃"],
    arcane:["咒印塔","望月臺","蓮華陣"], mortar:["隕星砲","飛火臺","流星雨"],
    support:["戰鼓壇","日照臺","雙日殿"], beacon:["鎮魂燈","引路燈","百鬼燈"]
  };
  const routes=["power","reach","split"];
  const defaultRoute = type => ["frost","arcane","poison"].includes(type) ? "split" :
    ["support","beacon","mortar"].includes(type) ? "reach" : "power";
  const tier = lv => lv>=6 ? 3 : lv>=2 ? 2 : 1;
  function sprite(id, route, level) {
    const t=tier(level);
    return t>1 && (route==="reach" || route==="split")
      ? "assets/stage/paths/"+id+"-"+route+t+".webp"
      : "assets/stage/ui/t_"+id+t+".webp";
  }
  function options(type,level=2) {
    const detail=type==="support" ? ["增傷再加 10%","支援距離 +24%","友塔射速 +12%"] :
      type==="beacon" ? ["減速提高到 28%","照明距離 +24%","照出弱點，多傷 12%"] :
      ["重擊首領和盾兵","射程增加 24%",["cannon","mortar"].includes(type)?"爆炸範圍加大":"多打兩個目標"];
    if(level>=6){
      detail[1]=detail[1].replace("24%","35%");
      detail[0]=detail[0].replace("28%","35%").replace("10%","16%");
      detail[2]=detail[2].replace("12%","20%").replace("兩個","三個");
    }
    return routes.map((key,i)=>({key,title:titles[type][i],detail:detail[i]}));
  }
  function stat(t,key,value) {
    const high=t.level>=6;
    if(t.route==="power"){
      if(key==="buff" && t.type==="support")return value+(high ? .16:.10);
      if(key==="slowAura" && t.type==="beacon")return high ? .35:.28;
      if(key==="damage" || key==="poisonDps")return value*(high?1.2:1.12);
    }
    if(t.route==="reach"){
      if(key==="range")return value*(high?1.35:1.24);
      if(key==="minRange")return value*.60;
    }
    if(t.route==="split"){
      if(key==="splash" && value)return value*(high?1.60:1.36);
      if(key==="pierce" && !["mortar","cannon"].includes(t.type))return Math.max(1,value||0)+(high?3:2);
      if(key==="damage" || key==="poisonDps")return value*(high ? .93:.84);
    }
    return value;
  }

  // Each hero has a named command. The hit and its follow-up share one target set.
  const commands={
    knight:["盾擊",85,3.5,"stun"], archer:["箭雨",118,4,"volley"],
    mage:["燎原",130,4,"burn"], iceMage:["冰牢",118,3,"freeze"],
    cleric:["回春",118,2,"heal"], valkyrie:["雷槍",103,5,"bolt"],
    wukong:["定海神針",126,5,"staff"], guanyu:["青龍斷月",116,5,"blade"],
    daji:["狐火",118,4,"burn"], nezha:["火輪穿心",105,5,"burn"],
    leizhenzi:["五雷轟頂",145,4,"bolt"], niumowang:["撼地",108,4,"stun"],
    baisuzhen:["水漫金山",143,3,"freeze"], erlangshen:["天眼",110,4,"mark"],
    zhongkui:["鎮魂",113,4,"mark"], expeditionHero:["寒潮",125,4,"freeze"],
    endlessHero:["追星",150,4,"volley"]
  };
  const descriptions={
    freeze:"凍住敵人，接雷擊能連鎖", bolt:"對凍住的敵人連鎖放電",
    staff:"落棒定身，擊碎冰甲引雷", blade:"斬破護盾，追斬殘血敵人",
    stun:"擊暈敵人，能打斷首領", mark:"讓敵人接下來多受三成傷害",
    volley:"箭雨追擊離終點最近的敵人", heal:"擊中敵人，幫女神補血",
    burn:"引燃敵人，碰上寒冰會爆裂"
  };
  function command(h){
    const [title,radius,scale,kind]=commands[h.id];
    return {title,radius,scale,kind,detail:descriptions[kind]};
  }
  const boons=[
    ["forge","淬火","所有塔的傷害加 12%","heroDamage"],
    ["wall","固守","女神多 35 點生命，立刻補滿","leakWard"],
    ["echo","回響","每次施放技能，冷卻縮短一成","skillCooldown"],
    ["income","糧道","立刻拿 150 金，每波多 20 金","gold"],
    ["vow","並肩","英雄普攻與絕招加強 20%","heroes"],
    ["spring","甘泉","每守住一波，女神回 8 點血","healBetween"]
  ];
  function offer(s){
    if(s.mode!=="classic" || s.wave<10 || s.wave%10 || s.lastGift>=s.wave || s.gift)return;
    const offset=(Math.floor(s.wave/10)-1)*3%boons.length;
    s.gift=[0,1,2].map(i=>i+offset===2 && s.boons.echo>=8 ? boons[3] : boons[i+offset]);
  }
  function take(s,key,wave){
    if(!s.betweenWaves || s.saveBlocked || s.over || s.wave!==wave || !s.gift?.some(row=>row[0]===key))return false;
    s.gift=null;
    s.lastGift=wave;
    s.boons[key]=(s.boons[key]||0)+1;
    if(key==="wall"){s.goddess.maxHp+=35;s.goddess.hp=s.goddess.maxHp;}
    if(key==="income")s.gold+=150;
    return true;
  }
  root.TDTactics=Object.freeze({routes,defaultRoute,options,tier,sprite,stat,command,offer,take});
})(typeof window==="undefined"?globalThis:window);
