/* Public demo only. The SDK uses one sample unit per platform. A completed
 * sample grants only the action selected before loading it, at most once.
 * Store builds have a separate adapter with their own unit and item checks.
 */
(function (win, factory) {
  'use strict';
  const sample = Object.freeze({
    ios: 'ca-app-pub-3940256099942544/1712485313',
    android: 'ca-app-pub-3940256099942544/5224354917'
  });
  if (typeof module === 'object' && module.exports) {
    module.exports = {createRewardAds: (host, config) => factory(host, config, sample)};
  } else if (win && win.top === win && !win.TDRewardAds) {
    // Only Google sample inventory is permitted in this distribution.
    const platform = win.Capacitor?.getPlatform?.();
    const unit = sample[platform];
    const config = { platform, testing:true, crystal:{unit}, revive:{unit} };
    win.TDRewardAds = factory(win, config, sample);
  }
})(typeof window === 'object' ? window : null, function createRewardAds(win, config, sample) {
  'use strict';
  const walletKey = 'td_meta_v1';
  const types = Object.freeze({crystal: '魂晶', revive: '遠征復活'});
  const daily = 3;
  const granted = new Set();
  let busy = false, initialized = false;
  const unitFor = kind => typeof config?.[kind]?.unit === 'string' ? config[kind].unit.trim() : '';
  const units = {crystal: unitFor('crystal'), revive: unitFor('revive')};

  function bridge(kind) {
    if (kind !== 'crystal' && kind !== 'revive') return null;
    try {
      const cap = win.Capacitor;
      const platform = cap?.getPlatform?.();
      if (!cap?.isNativePlatform?.() || (platform !== 'android' && platform !== 'ios') ||
          platform !== config?.platform || typeof config?.testing !== 'boolean' ||
          config.testing !== true || units[kind] !== sample[platform] ||
          !cap.isPluginAvailable('AdMob')) return null;
      const ads = cap.Plugins?.AdMob;
      if (!['initialize','requestConsentInfo','prepareRewardVideoAd','showRewardVideoAd']
          .every(name => typeof ads?.[name] === 'function')) return null;
      return ads;
    } catch { return null; }
  }

  function earnedSample(item, kind, adId) {
    if (config.testing !== true || adId !== sample[config.platform] ||
        typeof item.type !== 'string' || !item.type.trim()) return false;
    // A game-specific item may never be swapped for another item.
    if (Object.values(types).includes(item.type.trim())) {
      return item.type === types[kind] && (item.amount === 1 || item.amount === '1');
    }
    // A demo unit's label and amount describe the sample, not the player's
    // wallet. Never copy the advertised number into the game.
    return Number.isSafeInteger(item.amount) && item.amount > 0;
  }

  function mayRevive(runId) {
    const run = win.TD?.state?.();
    return typeof runId === 'string' && !!runId && run?.runId === runId &&
      run.mode === 'expedition' && run.awaitingRevive === true && !run.over &&
      !run.victory && !run.revived && !granted.has(runId);
  }

  function wallet() {
    const raw = win.localStorage.getItem(walletKey);
    const meta = raw === null ? {} : JSON.parse(raw);
    const amount = meta?.soulCrystal ?? 0;
    if (!meta || typeof meta !== 'object' || Array.isArray(meta) ||
        !Number.isSafeInteger(amount) || amount < 0 || !Number.isSafeInteger(amount + 1) ||
        typeof win.__tdSafeSaveMeta !== 'function') throw new Error('Invalid wallet');
    const now = new Date();
    const day = now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
    const last = meta.rewardAdV1;
    if (last != null && (!Number.isSafeInteger(last.day) || !Number.isInteger(last.count) ||
        last.count < 0 || last.count > daily)) throw new Error('Invalid quota');
    const count = last?.day > day ? daily : last?.day === day ? last.count : 0;
    return {meta, amount, day, count};
  }

  // A full device must be reported before the player spends time on an ad.
  function canStore() {
    try {
      win.localStorage.setItem('td_ad_probe', '0'.repeat(256));
      win.localStorage.removeItem('td_ad_probe');
      return true;
    } catch { return false; }
  }

  function grantCrystal() {
    // Re-read after playback so intervening saves and previous quota survive.
    try {
      const {meta, amount, day, count} = wallet();
      if (count >= daily) return 'limit';
      meta.soulCrystal = amount + 1;
      meta.rewardAdV1 = {day, count: count + 1};
      if (!win.__tdSafeSaveMeta(meta)) return 'storage';
      const saved = wallet();
      if (saved.amount !== amount + 1 || saved.meta.rewardAdV1?.day !== day ||
          saved.meta.rewardAdV1.count !== count + 1) return 'storage';
    } catch { return 'storage'; }
    // A visual refresh failure must never reissue an already committed reward.
    try { win.__tdUI?.(); } catch {}
    return 'earned';
  }

  async function bounded(promise, ms) {
    let timer;
    try {
      return await Promise.race([promise, new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Native timeout')), ms);
      })]);
    } finally { clearTimeout(timer); }
  }

  function activated() {
    const e = win.event;
    if (e) return e.isTrusted === true && ['click','pointerup','touchend','keydown','keyup'].includes(e.type);
    return win.navigator?.userActivation?.isActive === true;
  }

  async function privacyOptions() {
    const ads = bridge('crystal');
    if (!ads || typeof ads.showPrivacyOptionsForm !== 'function') return 'unavailable';
    if (busy) return 'busy';
    if (!activated()) return 'cancel';
    if (win.navigator.onLine === false) return 'offline';
    busy = true;
    try {
      const info = await bounded(ads.requestConsentInfo(),12000);
      if (info?.privacyOptionsRequirementStatus === 'NOT_REQUIRED') return 'notRequired';
      if (info?.privacyOptionsRequirementStatus !== 'REQUIRED') return 'unavailable';
      await bounded(ads.showPrivacyOptionsForm(),120000);
      return 'updated';
    } catch { return 'unavailable'; }
    finally { busy = false; }
  }

  // The show call resolves when the reward is earned, while the end card may
  // still cover the game. A revived battle must wait until the ad is closed.
  async function onClosed(ads) {
    if (typeof ads.addListener !== 'function') return null;
    let done, handle;
    const closed = new Promise(resolve => { done = resolve; });
    try { handle = await bounded(Promise.resolve(ads.addListener('onRewardedVideoAdDismissed', done)), 3000); }
    catch { return null; }
    // A touch that reaches the game proves the ad is gone, even without the event.
    win.addEventListener?.('pointerdown', done, true);
    return {
      wait: () => bounded(closed, 120000).catch(() => {}),
      stop() { win.removeEventListener?.('pointerdown', done, true); try { handle?.remove?.()?.catch?.(() => {}); } catch {} },
    };
  }

  async function watch(kind, runId) {
    let screen = null;
    const ads = bridge(kind);
    if (!ads) return 'unavailable';
    if (busy) return 'busy';
    if (!activated()) return 'cancel';
    if (win.navigator?.onLine === false) return 'offline';
    busy = true;
    try {
      const valid = () => kind === 'crystal' || mayRevive(runId);
      if (kind === 'revive' && granted.has(runId)) return 'limit';
      if (!valid()) return 'cancel';
      if (kind === 'crystal') {
        try { if (wallet().count >= daily) return 'limit'; }
        catch { return 'storage'; }
        if (!canStore()) return 'storage';
      }
      let consent = await bounded(ads.requestConsentInfo(), 12000);
      if (!valid()) return 'cancel';
      if (consent?.status === 'REQUIRED' && consent.isConsentFormAvailable) {
        consent = await bounded(ads.showConsentForm(), 120000);
      }
      if (consent?.canRequestAds !== true) return 'consent';
      if (!valid()) return 'cancel';
      if (!initialized) {
        await bounded(ads.initialize({maxAdContentRating: 'General', initializeForTesting: config.testing}), 12000);
        initialized = true;
      }
      if (!valid()) return 'cancel';
      const adId = units[kind];
      const loaded = await bounded(ads.prepareRewardVideoAd({adId, npa: true, isTesting: config.testing}), 18000);
      if (!valid()) return 'cancel';
      if (loaded?.adUnitId !== adId) return 'mismatch';
      // The plugin resolves the show call on earned reward. Never subscribe
      // to the parallel reward event, which would pay the same view twice.
      if (kind === 'revive') {
        screen = await onClosed(ads);
        if (!valid()) return 'cancel';
      }
      const item = await bounded(ads.showRewardVideoAd({adId}), 180000);
      if (!valid() || !item) return 'cancel';
      if (!earnedSample(item, kind, adId)) return 'mismatch';
      if (kind === 'crystal') return grantCrystal();
      // Only the game may update HP. No wallet or daily counter mutation.
      granted.add(runId);
      if (screen) await screen.wait();
      return 'earned';
    } catch (error) {
      return error?.code === 'REWARDED_AD_CANCELLED' ? 'cancel' : 'unavailable';
    } finally { screen?.stop(); busy = false; }
  }

  return Object.freeze({available: kind => !!bridge(kind), watch, privacyOptions});
});
