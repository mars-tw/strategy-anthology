/* 限定英雄和外觀各自使用完整的動作圖集，抽卡名單維持常駐英雄。 */
(function (root, factory) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const api = factory(node ? require("./heroes.js").HEROES : root.HEROES, root);
  if (node) module.exports = api;
  else root.TDLimited = api;
})(typeof window !== "undefined" ? window : globalThis, function (roster, root) {
  "use strict";
  const HERO = "expeditionHero";
  const ARCHER = "endlessHero";
  const skins = Object.freeze({ expeditionHero: "expeditionSkin", endlessHero: "endlessSkin" });
  const styles = Object.freeze({ expeditionHero: "珊瑚焰甲", endlessHero: "月桂銀羽" });
  function variant(id, skin) {
    if (!Object.hasOwn(skins,id)) return null;
    return skin === true || skin === skins[id] ? skins[id] : id;
  }
  const portrait = (id, skin) => variant(id,skin) && "assets/stage/face/" + variant(id,skin) + ".webp";
  const sprite = (id, skin) => variant(id,skin) && "assets/stage/hero/" + variant(id,skin) + ".webp";

  const heroes = {
    expeditionHero: { id: HERO, name: "靛潮衛", rarity: "epic", element: "ice", role: "melee",
      atk: 19, speed: 69, range: 44, atkRate: 1.05, color: "#5bddd4", pierce: 2,
      desc: "拿潮刃守前線，近身一刀砍兩隻。" },
    endlessHero: { id: ARCHER, name: "逐星弓手", rarity: "epic", element: "physical", role: "ranged",
      atk: 14, speed: 82, range: 138, atkRate: 1.22, color: "#deb3ff", splash: 24,
      desc: "星箭射中會散開，怪擠在一起時最好用。" },
  };
  for (const [id, def] of Object.entries(heroes)) {
    def.portrait = portrait(id);
    def.sprite = sprite(id);
    Object.freeze(def);
    // Direct lookup permits deployment. Enumeration remains the standard pool.
    if (!Object.hasOwn(roster, id)) Object.defineProperty(roster, id, { value: def, enumerable: false });
  }

  return Object.freeze({ heroes: Object.freeze(heroes), skins, styles, variant, sprite, portrait });
});
