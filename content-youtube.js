(() => {
  "use strict";

  // Rolex Key AdBlocker — YouTube page cleanup
  // Cosmetic-only filtering. Does not alter media streams or DRM.

  const SUPPORTED_HOSTS = new Set([
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com"
  ]);
  const HIDDEN_ATTR = "data-rolex-youtube-hidden";
  const SHORTS_NOTICE_ID = "rolex-shorts-block-notice";

  // Keep selectors independent: one selector unsupported by a future YouTube
  // layout must not prevent the remaining selectors from being processed.
  const AD_SELECTORS = [
    "ytd-ad-slot-renderer",
    "ytd-in-feed-ad-layout-renderer",
    "ytd-promoted-sparkles-web-renderer",
    "ytd-display-ad-renderer",
    "ytd-banner-promo-renderer",
    "ytd-video-masthead-ad-v3-renderer",
    "#offer-module",
    "#sticker-layer",
    "#promotion-shelf",
    "#description-inner > ytd-merch-shelf-renderer > #main.ytd-merch-shelf-renderer",
    "#shorts-inner-container > .ytd-shorts:has(> .ytd-reel-video-renderer > ytd-ad-slot-renderer)",
    "ytd-rich-item-renderer:has(> #content > ytd-ad-slot-renderer)",
    ".ytReelMetapanelViewModelHost > .ytReelMetapanelViewModelMetapanelItem > .ytShortsSuggestedActionViewModelStaticHost",
    ".ytd-section-list-renderer > .ytd-item-section-renderer > ytd-search-pyv-renderer.ytd-item-section-renderer",
    ".ytd-two-column-browse-results-renderer > ytd-rich-grid-renderer > #masthead-ad.ytd-rich-grid-renderer",
    ".ytd-watch-flexy > .ytd-watch-next-secondary-results-renderer > ytd-ad-slot-renderer.ytd-watch-next-secondary-results-renderer",
    ".ytd-watch-flexy > ytd-merch-shelf-renderer > #main.ytd-merch-shelf-renderer",
    ".grid.ytd-browse > #primary > .style-scope > .ytd-rich-grid-renderer > .ytd-rich-grid-renderer > .ytd-ad-slot-renderer",
    ".ytd-rich-item-renderer.style-scope > .ytd-rich-item-renderer > .ytd-ad-slot-renderer.style-scope",
    "ytd-item-section-renderer > .ytd-item-section-renderer > ytd-ad-slot-renderer.style-scope",
    ".ytp-suggested-action > .ytp-suggested-action-badge",
    ".yt-badge-shape--ad",
    "ad-badge-view-model",
    "ytm-ad-slot-renderer",
    "ytm-promoted-sparkles-web-renderer",
    "ytd-promoted-video-renderer",
    "ytd-companion-slot-renderer",
    "ytd-action-companion-ad-renderer",
    "ytd-player-legacy-desktop-watch-ads-renderer",
    "ytd-engagement-panel-section-list-renderer[target-id='engagement-panel-ads']",
    "ytd-rich-item-renderer:has(> #content > ytd-in-feed-ad-layout-renderer)",
    "ins.adsbygoogle",
    "iframe[src*='doubleclick.net']",
    "iframe[src*='googlesyndication.com']"
  ];

  const SHORTS_SELECTORS = [
    "ytd-guide-entry-renderer:has(a[title='Shorts'])",
    "ytd-mini-guide-entry-renderer:has(a[title='Shorts'])",
    "ytd-reel-shelf-renderer",
    "ytd-rich-shelf-renderer[is-shorts]",
    "ytd-reel-item-renderer",
    "ytd-shorts-lockup-view-model"
  ];

  let queued = false, settings = null, revision = 0, lastAllowed = null;
  const defaults = {enabled:true,youtubeShortsEnabled:true,allowlist:[],temporaryAllowlist:{}};

  function isSupported() {
    return SUPPORTED_HOSTS.has(location.hostname.toLowerCase());
  }

  function reportHiddenAd(element) {
    if (element.hasAttribute("data-rolex-ad-counted")) return;
    element.setAttribute("data-rolex-ad-counted", "1");

    try {
      const pending = chrome.runtime.sendMessage({
        type: "record-ad-action",
        kind: "pageAdHidden"
      });
      if (pending && typeof pending.catch === "function") pending.catch(() => {});
    } catch (_) {
      // Statistics are optional; page cleanup must continue.
    }
  }

  const STYLE_ID = "rolex-youtube-cosmetic-style";
  function ensureStyle() {
    if (document.getElementById(STYLE_ID) || !document.documentElement) return;
    const style=document.createElement("style");
    style.id=STYLE_ID;
    style.textContent="["+HIDDEN_ATTR+"] { display:none !important; }";
    (document.head||document.documentElement).append(style);
  }
  const fullscreen=()=>document.fullscreenElement||document.webkitFullscreenElement||null;
  function protectedPlayer(el){const fs=fullscreen();return !!(fs&&(el===fs||el.contains(fs)||fs.contains(el)))||!!el.closest("#movie_player,.html5-video-player,video-player,ytm-player,.ytp-chrome-bottom,.ytp-chrome-top,.ytp-popup,.ytp-settings-menu")||!!el.querySelector("video,audio,#movie_player,.html5-video-player,ytm-player");}
  function collect(selectors, result) {
    for(const selector of selectors) {
      try {
        for(const el of document.querySelectorAll(selector)) {
          if(!el.isConnected || el.matches("html,body,main,video,audio,#movie_player,.html5-video-player")) continue;
          if(el.querySelector("video,audio,#movie_player,.html5-video-player,.ytp-ad-skip-button,.ytp-ad-skip-button-modern,.ytp-skip-ad-button")) continue;
          if(protectedPlayer(el))continue;
          result.add(el);
        }
      } catch (_) {}
    }
  }

  function showShortsNotice() {
    if (!/^\/shorts\//.test(location.pathname)) {
      document.getElementById(SHORTS_NOTICE_ID)?.remove();
      return;
    }
    if (document.getElementById(SHORTS_NOTICE_ID) || !document.body) return;

    const box = document.createElement("section");
    box.id = SHORTS_NOTICE_ID;
    box.setAttribute("role", "status");
    Object.assign(box.style, {
      position: "fixed",
      zIndex: "2147483647",
      top: "18%",
      left: "50%",
      transform: "translateX(-50%)",
      width: "min(520px, 85vw)",
      padding: "28px",
      borderRadius: "16px",
      background: "#151515",
      color: "#fff",
      boxShadow: "0 8px 40px #0008",
      font: "16px/1.5 system-ui, sans-serif",
      textAlign: "center"
    });

    const title = document.createElement("h2");
    title.textContent = "YouTube Shorts blocked";
    title.style.margin = "0 0 10px";

    const message = document.createElement("p");
    message.textContent =
      "Shorts are hidden by Rolex Key AdBlocker. You can continue watching regular videos.";

    const home = document.createElement("a");
    home.href = "https://www.youtube.com/";
    home.textContent = "Open YouTube Home";
    home.style.cssText =
      "display:inline-block;margin-top:8px;padding:10px 16px;border-radius:8px;background:#fff;color:#111;text-decoration:none;font-weight:600";

    box.append(title, message, home);
    document.body.append(box);
  }

  function allowed() {
    const matches=d=>{const domain=String(d).trim().toLowerCase();return !!domain&&(location.hostname.toLowerCase()===domain||location.hostname.toLowerCase().endsWith("."+domain));};
    return !settings||!settings.enabled||
      (Array.isArray(settings.allowlist)&&settings.allowlist.some(matches))||
      Object.entries(settings.temporaryAllowlist||{}).some(([d,t])=>Number(t)>Date.now()&&matches(d));
  }
  function update() {
    lastAllowed=allowed();
    const ads=new Set(), shorts=new Set();
    if(!lastAllowed) {
      ensureStyle();
      collect(AD_SELECTORS,ads);
      if(settings.youtubeShortsEnabled!==false) {
        collect(SHORTS_SELECTORS,shorts);
        for(const link of document.querySelectorAll("a[href^='/shorts/']")) {
          const card=link.closest("ytd-rich-item-renderer,ytd-video-renderer,ytd-compact-video-renderer,ytd-grid-video-renderer,ytd-reel-item-renderer,ytd-guide-entry-renderer,ytd-mini-guide-entry-renderer");
          if(card&&!protectedPlayer(card))shorts.add(card);
        }
        if(/^\/shorts\//.test(location.pathname)){
          const page=document.querySelector("ytd-shorts");
          if(page&&!fullscreen())shorts.add(page);
        }
        if(!fullscreen())showShortsNotice();else document.getElementById(SHORTS_NOTICE_ID)?.remove();
      } else document.getElementById(SHORTS_NOTICE_ID)?.remove();
    } else document.getElementById(SHORTS_NOTICE_ID)?.remove();
    for(const el of document.querySelectorAll("["+HIDDEN_ATTR+"]")) {
      if(!ads.has(el)&&!shorts.has(el))el.removeAttribute(HIDDEN_ATTR);
    }
    for(const el of ads) {
      if(el.getAttribute(HIDDEN_ATTR)!=="ad")el.setAttribute(HIDDEN_ATTR,"ad");
      reportHiddenAd(el);
    }
    for(const el of shorts)if(!ads.has(el)&&el.getAttribute(HIDDEN_ATTR)!=="shorts")el.setAttribute(HIDDEN_ATTR,"shorts");
  }
  function queueUpdate() {
    if(queued)return;
    queued=true;
    setTimeout(()=>{queued=false;update();},150);
  }
  async function readSettings(){
    const token=++revision;
    try {const next=await chrome.storage.local.get(defaults);if(token!==revision)return;settings=next;}
    catch(_){if(token!==revision)return;settings=null;}
    update();
  }
  if(!isSupported())return;
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==="local"&&Object.keys(defaults).some(k=>k in changes))void readSettings();
  });
  new MutationObserver(queueUpdate).observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:["class","id","href","is-shorts","title"]});
  window.addEventListener("yt-navigate-finish",queueUpdate);
  window.addEventListener("popstate",queueUpdate);
  for(const event of ["fullscreenchange","webkitfullscreenchange"])document.addEventListener(event,update);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)queueUpdate();});
  setInterval(()=>{if(lastAllowed!==allowed())queueUpdate();},1000);
  void readSettings();
})();
