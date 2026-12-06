(() => {
  "use strict";
  if (window.__rolexYoutubeAutoskip50) return;
  window.__rolexYoutubeAutoskip50 = true;
  const host = location.hostname.toLowerCase();
  if (!["youtube.com","www.youtube.com","m.youtube.com","music.youtube.com"].includes(host)) return;
  const defaults = {enabled:true, autoSkipEnabled:true, streamingCleanupEnabled:true, allowlist:[], temporaryAllowlist:{}};
  const SKIP = "ytm-skip-ad-button,ytm-skip-ad-button button,.ytp-ad-skip-button-container [role=button],.ytp-skip-ad-button,.ytp-ad-skip-button-modern,.ytp-ad-skip-button,.ytp-ad-skip-button-container button,button[aria-label='Skip ad' i],button[aria-label='Skip ads' i],button[title='Skip ad' i]";
  const AD_UI = ".ytp-ad-player-overlay,.ytp-ad-preview-container,.ytp-ad-duration-remaining,.ytp-ad-simple-ad-badge,.ytp-ad-text,.ytp-ad-pod-container";
  const PLAYER = "#movie_player,.html5-video-player,ytm-player";
  const fullscreen = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  function findPlayer() {
    const fs=fullscreen();
    if(fs) return fs.closest?.(PLAYER) || fs.querySelector?.(PLAYER) || null;
    return document.querySelector("#movie_player") || document.querySelector(".html5-video-player,ytm-player");
  }
  function findControls(player, selector) {
    const result=new Set(player.querySelectorAll(selector));
    // Inspect open shadow roots on ad/control components only; avoid scanning the entire page.
    for(const host of [player,...Array.from(player.querySelectorAll("yt-button-shape,yt-touch-feedback-shape,ytm-skip-ad-button,ytm-player, [class*=skip-ad], [class*=ad-skip]")).slice(0,80)]) {
      if(host.shadowRoot) for(const el of host.shadowRoot.querySelectorAll(selector))result.add(el);
    }
    return result;
  }
  let settings = null, revision = 0, queued = false, active = null, candidate = null;
  const clicks = new WeakMap(), firstClicks = new WeakMap(), reported = new WeakSet();
  let lastClick = 0;
  function allowed() {
    if (!settings || !settings.enabled || settings.autoSkipEnabled === false || settings.streamingCleanupEnabled === false) return false;
    const match = d => {
      const domain = String(d).trim().toLowerCase();
      return !!domain && (host === domain || host.endsWith("." + domain));
    };
    return !(Array.isArray(settings.allowlist) && settings.allowlist.some(match)) &&
      !Object.entries(settings.temporaryAllowlist || {}).some(([d,t]) => Number(t)>Date.now() && match(d));
  }
  function visible(el, clickable = false) {
    if (!el || !el.isConnected || (clickable && (el.disabled || el.closest("[disabled],[aria-disabled='true']"))) || el.closest("[hidden],[aria-hidden='true']")) return false;
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.display !== "none" && s.visibility !== "hidden" && Number(s.opacity || 1) > .05 && (!clickable || s.pointerEvents !== "none");
  }
  function report(el) {
    if (reported.has(el)) return;
    reported.add(el);
    try { chrome.runtime.sendMessage({type:"record-ad-action",kind:"skipClicked"}).catch(()=>{}); } catch (_) {}
  }
  function skip(player) {
    for (const found of findControls(player,SKIP)) {
      const el = found.matches("button,[role='button']") ? found : (found.querySelector("button,[role='button']") || found.shadowRoot?.querySelector("button,[role='button']"));
      if (!visible(el,true)) continue;
      const now = Date.now();
      const first=now-(clicks.get(el)||0)>3000 ? now : (firstClicks.get(el) ?? now);
      firstClicks.set(el,first);
      const waiting=now-first<1000;
      if (now-lastClick < 300 || now-(clicks.get(el)||0)<800) return waiting;
      try {
        lastClick=now; clicks.set(el,now);
        el.click(); report(el);
        return waiting;
      } catch (_) {}
    }
    return false;
  }
  function restore() {
    if (!active) return;
    const {video,rate,muted,appliedRate,appliedMute} = active;
    active = null;
    try { if (appliedRate !== null && video.playbackRate === appliedRate) video.playbackRate = rate; } catch (_) {}
    try { if (appliedMute && video.muted) video.muted = muted; } catch (_) {}
  }
  function reset() { candidate=null; restore(); }
  function evaluate() {
    if (!allowed()) { reset(); return; }
    const player = findPlayer();
    if (!player) { reset(); return; }
    // A visible, explicit Skip Ad control is sufficient even if the player class is late.
    if (skip(player)) { reset(); return; }
    const video = player.querySelector("video.html5-main-video,video");
    const confirmed = player.matches(".ad-showing,.ad-interrupting") &&
      Array.from(findControls(player,AD_UI)).some(el=>visible(el));
    // Never seek shared video streams; accelerate only confirmed short, finite ad media.
    if (!confirmed || !video || video.readyState < 2 || !Number.isFinite(video.duration) ||
        video.duration <= 0 || video.duration > 180 || video.ended || video.paused) { reset(); return; }
    const source = video.currentSrc, duration=video.duration;
    if (!source) { reset(); return; }
    if (active && (active.video!==video || active.source!==source || active.duration!==duration)) reset();
    if (!candidate || candidate.video!==video || candidate.source!==source || candidate.duration!==duration) {
      candidate={video,source,duration,since:Date.now()}; return;
    }
    if (Date.now()-candidate.since<250) return;
    if (active) {
      // Adaptive acceleration: try 16x only after observed progress at 8x.
      // Fall back if buffering stalls or the browser/player rejects the speed.
      const now=Date.now(), time=video.currentTime;
      if (video.playbackRate!==active.appliedRate && active.appliedRate!==null) {
        active.appliedRate=null; active.userOverride=true;
      }
      if (Number.isFinite(time) && time>active.lastTime+0.05) {
        active.lastTime=time; active.lastProgress=now;
        if(!active.userOverride && !active.boostTried && now-active.started>=500 && video.readyState>=3 && active.appliedRate===8) {
          active.boostTried=true;
          try { video.playbackRate=16; active.appliedRate=video.playbackRate; } catch (_) {}
        }
      } else if(!active.userOverride && active.appliedRate!==null && active.appliedRate>4 && now-active.lastProgress>=1200) {
        active.boostTried=true;
        try {video.playbackRate=Math.max(4,active.rate);active.appliedRate=video.playbackRate;}catch(_){}
      }
      return;
    }
    const rate=video.playbackRate, muted=video.muted;
    active={video,source,duration,rate,muted,appliedRate:null,appliedMute:false,started:Date.now(),lastProgress:Date.now(),lastTime:video.currentTime,boostTried:false,userOverride:false};
    try { if(rate<8){video.playbackRate=8; active.appliedRate=video.playbackRate;} } catch (_) {}
    try { if(!muted){video.muted=true;active.appliedMute=video.muted;} } catch (_) {}
  }
  function queue() {
    if (queued) return;
    queued=true;
    setTimeout(()=>{queued=false;evaluate();},40);
  }
  async function read() {
    const token=++revision;
    try { const next=await chrome.storage.local.get(defaults); if(token!==revision)return; settings=next; }
    catch (_) { if(token!==revision)return; settings=null; }
    evaluate();
  }
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==="local" && Object.keys(defaults).some(k=>k in changes)) {
      // Restore immediately on a settings change, before asynchronous reread.
      settings=null; reset(); void read();
    }
  });
  const observer=new MutationObserver(records=>{
    if(records.some(r=>r.type==="attributes" ? !!r.target.closest?.(PLAYER) : !!r.target.closest?.(PLAYER) || Array.from(r.addedNodes).some(n=>n.nodeType===1&&(n.matches(PLAYER)||n.querySelector(PLAYER))))) queue();
  });
  observer.observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:["class","disabled","aria-disabled","aria-hidden","hidden","style","aria-label"]});
  for(const event of ["loadstart","emptied","loadedmetadata","durationchange","ended","error","pause"]) document.addEventListener(event,e=>{if(e.target instanceof HTMLVideoElement && (active?.video===e.target || candidate?.video===e.target))reset();queue();},true);
  window.addEventListener("yt-navigate-start",reset);
  window.addEventListener("yt-navigate-finish",queue);
  window.addEventListener("popstate",()=>{reset();queue();});
  window.addEventListener("pagehide",reset);
  document.addEventListener("visibilitychange",queue);
  for(const event of ["fullscreenchange","webkitfullscreenchange","enterpictureinpicture","leavepictureinpicture"]) document.addEventListener(event,()=>{reset();queue();},true);
  window.addEventListener("pageshow",queue);
  setInterval(evaluate,200);
  void read();
})();
