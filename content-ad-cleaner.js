(() => {
  "use strict";
  const host = location.hostname.toLowerCase();
  if (["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com"].includes(host)) return;
  const AD_SELECTORS = [
    "ins.adsbygoogle", "iframe[src*='doubleclick.net']", "iframe[src*='googlesyndication.com']",
    "[id^='google_ads']", "[id^='div-gpt-ad']", "[class~='ad-banner']", "[class~='ad-container']",
    "[class~='advertisement']", "[class~='advertising']", "[data-ad-slot]", "[data-ad-unit]",
    "[aria-label='Advertisement']"
  ];
  const HIDDEN_ATTR = "data-rolex-adblock-hidden";
  let queued = false;

  async function shouldRun() {
    try {
      const {enabled = true, allowlist = [], temporaryAllowlist = {}} = await chrome.storage.local.get(["enabled","allowlist","temporaryAllowlist"]);
      if (!enabled) return false;
      const host = location.hostname.toLowerCase();
      const permanent = (allowlist || []).some((item) => {
        const domain = String(item).trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0].replace(/:\d+$/, "");
        return domain && (host === domain || host.endsWith("." + domain));
      });
      const temporary = Object.entries(temporaryAllowlist || {}).some(([domain, expiresAt]) => {
        const normalized = String(domain).toLowerCase();
        return Number.isFinite(expiresAt) && expiresAt > Date.now() && (host === normalized || host.endsWith("." + normalized));
      });
      return !permanent && !temporary;
    } catch (_) { return true; }
  }

  function reportAdAction(element,kind){if(!element||element.hasAttribute("data-rolex-ad-counted"))return;element.setAttribute("data-rolex-ad-counted","1");try{chrome.runtime.sendMessage({type:"record-ad-action",kind}).catch(()=>{});}catch(_){}}
  function hideAdSlots() {
    for (const element of document.querySelectorAll(AD_SELECTORS.join(","))) {
      if (element.hasAttribute(HIDDEN_ATTR)) continue;
      if (element.closest("header, nav, main") &&
          !element.matches("ins.adsbygoogle, [data-ad-slot], [data-ad-unit], iframe, [id^='google_ads'], [id^='div-gpt-ad']")) continue;
      element.dataset.rolexOriginalDisplay = element.style.getPropertyValue("display");
      element.dataset.rolexOriginalVisibility = element.style.getPropertyValue("visibility");
      element.setAttribute(HIDDEN_ATTR,"1");
      element.style.setProperty("display","none","important");
      element.style.setProperty("visibility","hidden","important");
    }
  }

  function restorePage() {
    for (const element of document.querySelectorAll("[" + HIDDEN_ATTR + "]")) {
      const display = element.dataset.rolexOriginalDisplay || "";
      const visibility = element.dataset.rolexOriginalVisibility || "";
      if (display) element.style.setProperty("display", display); else element.style.removeProperty("display");
      if (visibility) element.style.setProperty("visibility", visibility); else element.style.removeProperty("visibility");
      element.removeAttribute(HIDDEN_ATTR);
      delete element.dataset.rolexOriginalDisplay;
      delete element.dataset.rolexOriginalVisibility;
    }
  }

  async function cleanup() { if (!(await shouldRun())) { restorePage(); return; } hideAdSlots(); }
  function queueCleanup() {
    if (queued) return; queued=true;
    requestAnimationFrame(() => { queued=false; void cleanup(); });
  }
  void cleanup();
  new MutationObserver(queueCleanup).observe(document.documentElement,{childList:true,subtree:true});
  window.setInterval(() => { void cleanup(); },1000);
  window.addEventListener("yt-navigate-finish",queueCleanup);
  chrome.storage.onChanged.addListener(queueCleanup);
})();