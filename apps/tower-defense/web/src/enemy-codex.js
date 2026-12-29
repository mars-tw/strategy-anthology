"use strict";
// 魔物圖鑑：主畫面是牠的畫像、故事、招式、弱點和在哪裡遇到。
// 「看牠動一動」會把走路、出手、受傷、倒下從頭演一次再回到畫像。
// 所有角色、時鐘和特效都只屬於這個視窗，關掉就丟，不會動到戰場。
(function (win) {
  const moves = {
    slime:"毒涎飛濺", goblin:"疾步短匕", orc:"裂地重槌", bat:"紫翼音波",
    frostwolf:"霜爪突襲", imp:"爆焰火種", shieldman:"鐵盾震擊", medic:"翠葉回春",
    frostwraith:"霜鏡冰棘", lavagolem:"熔核震盪", emberbat:"雙翼焰潮",
    thunderronin:"迅雷拔刀", abysshound:"裂界雷牙", silencer:"封聲咒印",
    mirrorling:"幻鏡反照", warden:"金門守陣"
  };
  const stories = {
    charge:"河面一點風都沒有，橋板卻一塊接一塊震了起來。牠要衝過來了。",
    throw:"峽谷裡那排缺了角的石壁，全是牠扳下來的。下一塊要往哪座塔扔？",
    shell:"岩漿流過牠的肩頭，凝成一層新殼。殼底下的傷口正慢慢合起來。",
    mist:"霧裡傳來第二聲木頭響，守塔人往前一看，路上只剩一排空腳印。",
    horn:"錨尖一碰碼頭，沉船的甲板就傳來腳步聲。船員還記得集合的暗號。",
    gate:"這座城明明只剩廢墟，怎麼又多了一扇門？石王走到哪，城門就跟到哪。",
    lance:"寒風一停，槍尖也跟著不動了。順著槍尖看過去，正好指著那座塔。",
    ice:"山脊上積了一整夜的雪。牠一張口，連塔裡的齒輪都結了冰。",
    mirror:"守塔人對著鏡子舉起手，鏡子裡的人卻先動了。這一招可得看準再放。",
    thunder:"遠處的雷聲還沒到，錘子就舉起來了。塔頂先亮起一道細細的白光。",
    dash:"鐵門上留著兩道刀痕，守衛還沒來得及拔劍，牠已經衝過第二道門。",
    star:"王城上空的星星一顆接著一顆熄了。帝君抬起手，又有一顆往城裡掉。"
  };
  const counters={ice:["fire","怕火"],thunder:["ice","怕冰"],fire:["thunder","怕雷"]};
  const elements={physical:"物理系",fire:"火系",ice:"冰系",thunder:"雷系"};
  // 出沒地點直接讀百關資料，關卡改了這裡就跟著改。
  function haunts(id) {
    const stages=(win.TDCampaign?.stages || []).filter(stage=>stage.finale?.type===id ||
      stage.waves.some(wave=>wave.groups.some(([type])=>type===id)));
    if(!stages.length)return "只在無盡出現。";
    const seen=new Map();
    for(const stage of stages)seen.set(stage.mapName,(seen.get(stage.mapName) || 0)+1);
    const where=seen.size>=10 ? "每張地圖都有" :
      (seen.size>3 ? "最常在" : "在")+[...seen].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([name])=>name).join("、");
    return "第 "+stages[0].id+" 關開始出現，"+where+"。";
  }
  const face=id=>win.TDStageShow.portrait(id);
  function pace(def) {return def.speed>=80 ? "跑很快" : def.speed<=35 ? "走很慢" : "走得普通";}
  function open(selected) {
    if(document.getElementById("enemyCodex"))return;
    const tales=win.TD_LORE.ENEMY_TALES, B=win.TDBossMoves;
    const entries={};
    for(const key of Object.keys(moves)) {
      entries[key]={def:win.ENEMIES[key],tale:tales[key],skill:moves[key],place:haunts(key)};
    }
    for(const stage of win.TDCampaign.stages) {
      if(!stage.finale)continue;
      const key=B.idFor(stage.mapId,stage.id), boss=B.BOSSES[key], action=B.MOVES[boss.move];
      const def={...win.ENEMIES[stage.finale.type],name:boss.name};
      entries[key]={def,tale:{story:stories[boss.move],move:action.tip},skill:action.label,
                    place:"第 "+stage.id+" 關，"+stage.mapName+"。"};
    }
    const ids=Object.keys(entries);
    const dialog=document.createElement("dialog");
    dialog.id="enemyCodex";
    dialog.setAttribute("aria-label","魔物圖鑑");
    dialog.innerHTML=`<div class="ec-shell">
      <header>
        <strong>魔物圖鑑</strong><span class="ec-count"></span>
        <button type="button" data-close aria-label="離開魔物圖鑑">關閉</button>
      </header>
      <section class="ec-stage">
        <img class="ec-portrait" alt="" draggable="false">
        <canvas width="220" height="146" hidden></canvas>
        <div class="ec-caption"><b></b><span></span></div>
        <button type="button" class="ec-turn" data-step="-1" aria-label="上一隻">‹</button>
        <button type="button" class="ec-turn" data-step="1" aria-label="下一隻">›</button>
        <button type="button" class="ec-play" data-play>看牠動一動</button>
        <div class="ec-notice" role="status" hidden></div>
      </section>
      <div class="ec-panel">
        <section class="ec-tale" aria-live="polite" tabindex="0" aria-label="魔物介紹">
          <p class="ec-story"></p>
          <dl>
            <div><dt>招式</dt><dd data-move></dd></div>
            <div data-row="knack"><dt>本事</dt><dd data-knack></dd></div>
            <div><dt>弱點</dt><dd data-weak></dd></div>
            <div><dt>出沒</dt><dd data-haunt></dd></div>
          </dl>
        </section>
        <section class="ec-roster" role="group" aria-label="選一隻魔物"></section>
      </div>
    </div>`;
    const $=s=>dialog.querySelector(s);
    const panel=$(".ec-roster"), notice=$(".ec-notice"), portrait=$(".ec-portrait"), stage=$(".ec-stage"), play=$("[data-play]");
    const screen=$("canvas"), caption=$(".ec-caption span");
    let stopShow=null, id, playing=false, sequence=0, summary="";
    function say(text) {notice.textContent=text;notice.hidden=!text;}
    function rest() {
      ++sequence;
      if(stopShow){stopShow();stopShow=null;}
      playing=false;
      stage.dataset.mode="portrait";
      screen.hidden=true;portrait.hidden=false;
      caption.textContent=summary;
      play.textContent="看牠動一動";play.setAttribute("aria-pressed","false");
    }
    async function perform() {
      if(playing) {rest();return;}
      const ticket=++sequence;
      say("");
      playing=true;stage.dataset.mode="live";portrait.hidden=true;screen.hidden=false;screen.classList.add("fine");
      play.textContent="回到畫像";play.setAttribute("aria-pressed","true");
      try {
        const {def,skill}=entries[id];
        const cue={walk:"靠近女神",idle:"伺機而動",cast:skill,hit:"挨了一擊",down:"倒下了"};
        const stop=await win.TDStageShow.monster(screen,id,a=>{
          if(ticket!==sequence)return;
          screen.dataset.act=a;
          caption.textContent=cue[a] || summary;
          screen.setAttribute("aria-label",def.name+" · "+caption.textContent);
        },()=>{
          if(ticket===sequence){stopShow=null;rest();}
        });
        if(!dialog.open || ticket!==sequence)stop();else stopShow=stop;
      } catch {
        if(dialog.open && ticket===sequence){rest();say("牠今天不想動，請再試一次。");}
      }
    }
    function choose(enemyId) {
      rest();say("");
      id=enemyId;
      const {def,tale,skill,place}=entries[id], counter=counters[def.element];
      dialog.dataset.enemy=id;
      stage.style.setProperty("--ec-glow",def.color);
      portrait.src=face(id);
      portrait.alt=def.name;
      screen.setAttribute("aria-label",def.name+"正在動");
      $(".ec-count").textContent=(ids.indexOf(id)+1)+" / "+ids.length;
      $(".ec-caption b").textContent=(def.boss?"首領 · ":"")+def.name;
      summary=elements[def.element]+" · 生命 "+def.hp+(def.shield?" · 護盾 "+def.shield:"")+" · "+pace(def);
      caption.textContent=summary;
      $(".ec-story").textContent=tale.story;
      const strong=text=>{const b=document.createElement("b");b.textContent=text;return b;};
      $("[data-move]").replaceChildren(strong(skill),tale.move);
      const knack=def.ability ? [strong(def.ability.label),def.ability.desc] :
        def.healRadius ? [strong("幫旁邊補血"),"每 "+def.healInterval+" 秒補一次，靠近牠的都有份。"] :
        def.shield ? [strong("先擋再說"),"護盾 "+def.shield+"，沒打破就傷不到本體。"] : null;
      $('[data-row="knack"]').hidden=!knack;
      $("[data-knack]").replaceChildren(...(knack || []));
      // 前面已經用圖示寫了怕什麼，打法就不用再講一次。
      const weak=[counter ? def.counterHint.replace(/^怕[火冰雷][，、]/,"") : def.counterHint];
      if(counter) {
        const mark=document.createElement("img");
        mark.src="assets/items/r93/"+counter[0]+".png";mark.alt="";mark.className="ico";
        weak.unshift(mark,strong(counter[1]));
      } else weak.unshift(strong("不挑哪一系"));
      $("[data-weak]").replaceChildren(...weak);
      $("[data-haunt]").textContent=place;
      $(".ec-tale").scrollTop=0;
      for(const tile of panel.children) {
        const active=tile.dataset.enemyId===id;
        tile.setAttribute("aria-pressed",String(active));
        if(active)tile.scrollIntoView({block:"nearest",inline:"center"});
      }
    }
    function step(delta) {choose(ids[(ids.indexOf(id)+delta+ids.length)%ids.length]);}
    for(const key of ids) {
      const tile=document.createElement("button"),img=document.createElement("img");
      tile.type="button";
      tile.dataset.enemyId=key;
      tile.setAttribute("aria-label",entries[key].def.name);
      img.alt="";img.draggable=false;img.decoding="async";
      img.src=face(key);
      tile.append(img);
      tile.onclick=()=>choose(key);
      panel.append(tile);
    }
    portrait.onerror=()=>say("圖沒載出來，關掉再開一次。");
    portrait.onclick=play.onclick=perform;
    dialog.querySelectorAll("[data-step]").forEach(b=>{b.onclick=()=>step(Number(b.dataset.step));});
    dialog.onkeydown=e=>{
      if(e.key==="ArrowLeft" || e.key==="ArrowRight") {e.preventDefault();step(e.key==="ArrowLeft"?-1:1);}
    };
    $("[data-close]").onclick=()=>dialog.close();
    dialog.onclose=()=>{rest();dialog.remove();};
    document.body.append(dialog);
    dialog.showModal();
    choose(ids.includes(selected)?selected:ids[0]);
    play.focus({preventScroll:true});
  }
  win.TDEnemyCodex=Object.freeze({open});
})(window);
