// Run with: node tests/youtube-autoskip.cjs
const fs=require("node:fs");
const path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"..","content-youtube-autoskip.js"),"utf8");
(async()=>{const log=console.log;

const run=new Function("window","location","document","chrome","MutationObserver","HTMLVideoElement","getComputedStyle","setInterval","setTimeout","Date",source);
let now=10000,tick,onChange,events={},clicks=0,ad=false,skip=false,shadowSkip=false,settings={enabled:true,autoSkipEnabled:true,streamingCleanupEnabled:true,allowlist:[],temporaryAllowlist:{}};
class Video{};const video=Object.assign(new Video(),{readyState:4,duration:30,currentSrc:"blob:test",ended:false,paused:false,playbackRate:1.25,muted:false,currentTime:0});
const elem={isConnected:true,closest:()=>null,getBoundingClientRect:()=>({width:100,height:30}),matches:()=>true,click:()=>{clicks++}};
const shadowHost={shadowRoot:{querySelectorAll:s=>s.includes("ytp-skip-ad-button")&&shadowSkip?[elem]:[]}};
const player={matches:()=>ad,querySelector:()=>video,querySelectorAll:s=>s.startsWith("yt-button-shape")?[shadowHost]:s.includes("ytp-skip-ad-button")?(skip?[elem]:[]):(ad?[elem]:[])};
const other={querySelector:()=>null,querySelectorAll:()=>[],matches:()=>false};
const doc={fullscreenElement:null,querySelector:()=>doc.fullscreenElement?other:player,addEventListener:(e,h)=>{events[e]=h}};
const chrome={storage:{local:{get:async()=>({...settings})},onChanged:{addListener:f=>onChange=f}},runtime:{sendMessage:async()=>{}}};
run({addEventListener(){}},{hostname:"www.youtube.com"},doc,chrome,class{observe(){}},Video,()=>({display:"block",visibility:"visible",opacity:"1",pointerEvents:"auto"}),fn=>{tick=fn},fn=>fn(),{now:()=>now});
await Promise.resolve();await Promise.resolve();
const check=(v,msg)=>{if(!v)throw Error(msg);log("PASS: "+msg)};
tick();check(video.playbackRate===1.25&&!video.muted,"normal video untouched");
skip=true;tick();check(clicks===1,"visible skip without ad-state class");
now+=100;tick();check(clicks===1,"skip retry throttled");
skip=false;shadowSkip=true;now+=1000;tick();check(clicks===2,"open shadow-root skip detected");
shadowSkip=false;ad=true;now+=1000;tick();now+=300;tick();check(video.playbackRate===8&&video.muted,"confirmed ad accelerated");
video.currentTime=4;now+=600;tick();check(video.playbackRate===16,"progress permits adaptive 16x boost");
now+=1300;tick();check(video.playbackRate===4,"stall falls back to 4x");
ad=false;tick();check(video.playbackRate===1.25&&!video.muted,"normal playback restored");
doc.fullscreenElement={closest:()=>player};skip=true;now+=4000;events.fullscreenchange();check(clicks===3,"fullscreen player selected instead of inactive document player");
skip=false;ad=true;now+=1000;tick();now+=300;tick();check(video.playbackRate===8,"fullscreen ad accelerated");
doc.fullscreenElement={closest:()=>null,querySelector:()=>null};events.fullscreenchange();check(video.playbackRate===1.25&&!video.muted,"unrelated fullscreen restores and ignores video");
doc.fullscreenElement=null;events.fullscreenchange();now+=300;tick();check(video.playbackRate===8,"exit fullscreen resumes detection");
settings.autoSkipEnabled=false;onChange({autoSkipEnabled:{newValue:false}},"local");check(video.playbackRate===1.25&&!video.muted,"disable restores immediately");
await Promise.resolve();await Promise.resolve();tick();check(video.playbackRate===1.25,"disabled remains respected");
settings.autoSkipEnabled=true;settings.allowlist=["youtube.com"];onChange({allowlist:{newValue:settings.allowlist}},"local");await Promise.resolve();await Promise.resolve();skip=true;now+=4000;tick();check(clicks===3,"allowlist prevents skip");

})().catch(error=>{console.error(error);process.exitCode=1;});
