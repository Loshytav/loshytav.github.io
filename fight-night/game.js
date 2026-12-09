/*!
 * Kasongo Fight Night - game screen (client)
 * Draws the game and sends player actions to the backend (backend.js).
 * The client never decides results: rounds, crash points, balances and payouts come from the backend.
 */
(function(){
'use strict';
var CFG=window.KASONGO_CONFIG||{mode:'demo'};
var cv=document.getElementById('c'),ctx=cv.getContext('2d');
var W=800,H=450,DPR=Math.min(2,Math.max(1,window.devicePixelRatio||1));
cv.width=W*DPR;cv.height=H*DPR;ctx.setTransform(DPR,0,0,DPR,0,0);
var BOT=392,KR=780,NSL=2,MAXM=100000,RED='#ed1c24',GOLD='#ffc83d';
var KH=176,TH=148;
var $=function(i){return document.getElementById(i)};
var FONT='"Arial Black",system-ui,sans-serif';
var CUR=CFG.currency?CFG.currency+' ':'';
function tx(s,x,y,size,c,al,stroke){ctx.font='900 '+size+'px '+FONT;ctx.textAlign=al||'center';ctx.textBaseline='alphabetic';ctx.lineJoin='round';var lw=stroke==null?Math.max(3,size/7):stroke;if(lw>0){ctx.lineWidth=lw;ctx.strokeStyle='rgba(0,0,0,.85)';ctx.strokeText(s,x,y)}ctx.fillStyle=c;ctx.fillText(s,x,y)}
function rrPath(x,y,w,h,r){ctx.beginPath();if(ctx.roundRect)ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h)}
function rr(x,y,w,h,r,c){rrPath(x,y,w,h,r);ctx.fillStyle=c;ctx.fill()}
function fmt(n){return (+n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}
function fx(x){return fmt(x)}
function clamp(v,a,b){return v<a?a:v>b?b:v}
function pick(a){return a[Math.random()*a.length|0]}
var state='bet';
/* ================= SOUND ================= */
var AC=null,master=null,musGain=null,vGain=null,nbuf=null,sndOn=true,vol=0.6,musVol=0.5,vVol=0.8,eng=null;
var CHASE_BPM=146.38,CHASE_BEAT0=0.115,CHASE_LOOP=59.0245,RAW={},MUS={},cur=null,lastMisch=-1,vcur=null;
var MISCH_STARTS=[];for(var n0=0;n0<10;n0++)MISCH_STARTS.push(+(0.61+n0*13.714).toFixed(3));
[].forEach(function(n){try{fetch('assets/'+n+'.mp3').then(function(r){if(!r.ok)throw 0;return r.arrayBuffer()}).then(function(b){RAW[n]=b;decodeMusic(n)}).catch(function(){})}catch(e){}});
function decodeMusic(n){if(!AC||!RAW[n]||MUS[n])return;var b=RAW[n];RAW[n]=null;try{var p=AC.decodeAudioData(b,function(buf){MUS[n]=buf},function(){});if(p&&p.catch)p.catch(function(){})}catch(e){}}
function initAudio(){
 try{
  if(AC){if(AC.state==='suspended')AC.resume();return}
  var C=window.AudioContext||window.webkitAudioContext;if(!C)return;
  AC=new C();master=AC.createGain();master.gain.value=vol;master.connect(AC.destination);
  musGain=AC.createGain();musGain.gain.value=musVol;musGain.connect(master);
  vGain=AC.createGain();vGain.gain.value=vVol;vGain.connect(master);
  nbuf=AC.createBuffer(1,AC.sampleRate*1.5,AC.sampleRate);var d=nbuf.getChannelData(0);for(var i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  decodeMusic('chase');decodeMusic('mischief');decodeMusic('voice');decAllSfx();
 }catch(e){AC=null}
}
function musicPlay(name,fade){
 var buf=MUS[name];if(!AC||!buf||!sndOn||!musGain)return;
 var t=AC.currentTime,s=AC.createBufferSource(),g=AC.createGain();
 s.buffer=buf;s.loop=true;s.loopStart=0;s.loopEnd=name==='chase'?Math.min(CHASE_LOOP,buf.duration):buf.duration;
 g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(name==='mischief'?0.6:1,t+(fade||0.1));
 s.connect(g);g.connect(musGain);var off0=0;
 if(name==='mischief'){var c=MISCH_STARTS.filter(function(o){return o+12<buf.duration&&o!==lastMisch});if(c.length){off0=c[Math.random()*c.length|0];lastMisch=off0}}
 s.start(t,off0);cur={name:name,s:s,g:g,pos:0};
}
function musicStop(fade){if(!cur||!AC)return;var c=cur,t=AC.currentTime;cur=null;try{c.g.gain.cancelScheduledValues(t);c.g.gain.setValueAtTime(Math.max(0.0001,c.g.gain.value),t);c.g.gain.exponentialRampToValueAtTime(0.0001,t+fade);c.s.stop(t+fade+0.05)}catch(e){}}
function voicePlay(){var buf=MUS.voice;if(!AC||!buf||!sndOn)return;var t=AC.currentTime,s=AC.createBufferSource(),g=AC.createGain();s.buffer=buf;s.loop=true;g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(1,t+0.3);s.connect(g);g.connect(vGain);s.start(t);vcur={s:s,g:g}}
function voiceStop(fade){if(!vcur||!AC)return;var c=vcur,t=AC.currentTime;vcur=null;try{c.g.gain.cancelScheduledValues(t);c.g.gain.setValueAtTime(Math.max(0.0001,c.g.gain.value),t);c.g.gain.exponentialRampToValueAtTime(0.0001,t+fade);c.s.stop(t+fade+0.05)}catch(e){}}
var duckTO=null;
function duck(){if(!AC||!musGain||!cur)return;musGain.gain.setTargetAtTime(musVol*0.45,AC.currentTime,0.02);clearTimeout(duckTO);duckTO=setTimeout(function(){if(AC&&musGain)musGain.gain.setTargetAtTime(musVol,AC.currentTime,0.12)},400)}
function pulse(){if(!cur||cur.name!=='chase'||state!=='run')return 0;var ph=(((cur.pos%CHASE_LOOP)-CHASE_BEAT0)*CHASE_BPM/60)%1;if(ph<0)ph+=1;return Math.max(0,1-ph*3.5)}
function osc(type,f0,f1,dur,v,delay,fil){
 if(!AC||!sndOn)return;var t=AC.currentTime+(delay||0);
 var o=AC.createOscillator(),g=AC.createGain();o.type=type;
 o.frequency.setValueAtTime(f0,t);if(f1&&f1!==f0)o.frequency.exponentialRampToValueAtTime(Math.max(1,f1),t+dur);
 g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(v,t+0.012);g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
 var out=g;o.connect(g);
 if(fil){var f=AC.createBiquadFilter();f.type=fil[0];f.frequency.value=fil[1];if(fil[2])f.Q.value=fil[2];g.connect(f);out=f}
 out.connect(master);o.start(t);o.stop(t+dur+0.05);
}
function noise(dur,v,delay,ft,f0,f1,q){
 if(!AC||!sndOn)return;var t=AC.currentTime+(delay||0);
 var s=AC.createBufferSource();s.buffer=nbuf;var f=AC.createBiquadFilter();f.type=ft||'lowpass';
 f.frequency.setValueAtTime(f0||1000,t);if(f1)f.frequency.exponentialRampToValueAtTime(f1,t+dur);f.Q.value=q||1;
 var g=AC.createGain();g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(v,t+0.01);g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
 s.connect(f);f.connect(g);g.connect(master);s.start(t,Math.random()*0.4);s.stop(t+dur+0.05);
}
function engine(on,f,v){if(!AC)return;if(!eng){var o=AC.createOscillator(),g=AC.createGain(),lp=AC.createBiquadFilter();o.type='sawtooth';lp.type='lowpass';lp.frequency.value=380;g.gain.value=0;o.connect(lp);lp.connect(g);g.connect(master);o.start();eng={o:o,g:g,lp:lp}}var t=AC.currentTime;eng.g.gain.setTargetAtTime(on&&sndOn?v:0,t,0.08);if(on){eng.o.frequency.setTargetAtTime(f,t,0.12);eng.lp.frequency.setTargetAtTime(300+f*3,t,0.2)}}
function later(ms,fn){setTimeout(function(){if(AC&&sndOn)fn()},ms)}
var S={
 click:function(){osc('square',900,600,.05,.08)},
 cancel:function(){osc('square',500,300,.07,.08)},
 tick:function(){osc('sine',880,880,.09,.18)},
 go:function(){osc('sine',1320,1320,.3,.2)},
 blip:function(){osc('triangle',700,950,.08,.06)},
 yoh:function(){osc('sawtooth',380,620,.16,.07,0,['bandpass',1200,2]);osc('sawtooth',620,300,.2,.06,.16,['bandpass',1100,2])},
 whoosh:function(){noise(.22,.1,0,'bandpass',600,2000,1)},
 shout:function(){noise(.5,.12,0,'bandpass',900,600,3);osc('sawtooth',260,200,.4,.06,0,['bandpass',800,2])},
 gasp:function(){noise(.4,.14,0,'bandpass',500,1500,2);osc('triangle',300,500,.3,.06)},
 scream:function(){osc('sawtooth',600,420,.55,.12,0,['bandpass',1200,1.5]);osc('square',630,430,.5,.04)},
 skid:function(){noise(.6,.14,0,'bandpass',2400,900,1.5)},
 bonk:function(){osc('square',180,60,.15,.16);noise(.1,.14,0,'lowpass',500,200)},
 stars:function(){for(var i=0;i<4;i++)osc('sine',1600+i*300,1600+i*300,.12,.05,.1+i*.09)},
 coin:function(){osc('square',988,988,.07,.1);osc('square',1319,1319,.3,.1,.07)},
 bigwin:function(){var n=[523,659,784,1047,1319];for(var i=0;i<n.length;i++){osc('triangle',n[i],n[i],.3,.16,i*.09);osc('square',n[i],n[i],.2,.04,i*.09)}},
 lose:function(){osc('sawtooth',233,220,.28,.1,0,['lowpass',900]);osc('sawtooth',220,208,.28,.1,.3,['lowpass',900]);osc('sawtooth',208,150,.7,.1,.6,['lowpass',900])},
 kombiHorn:function(){S.bell()},
 bell:function(){for(var i=0;i<3;i++){osc('sine',1050,1040,.8,.16,i*.24);osc('sine',1580,1570,.6,.07,i*.24);osc('triangle',2630,2600,.35,.04,i*.24)}},
 bray:function(){osc('sawtooth',150,95,.5,.15,0,['lowpass',700]);osc('sawtooth',230,130,.42,.07,.04,['bandpass',500,2])},
 punch:function(){noise(.09,.3,0,'lowpass',900,220);osc('sine',160,55,.13,.35)},
 whoosh:function(){noise(.28,.13,0,'bandpass',800,2800,1.1)},
 thud:function(){osc('sine',85,32,.5,.55);noise(.35,.25,0,'lowpass',500,100)},
 gasp:function(){noise(.6,.09,0,'bandpass',1300,800,.8)},
 truckHorn:function(){osc('square',155,155,.55,.12,0,['lowpass',900]);osc('square',196,196,.55,.1,0,['lowpass',900])},
 chain:function(){for(var i=0;i<5;i++)noise(.04,.15,i*.07,'bandpass',3000+i*200,2500,4)},
 turbo:function(){osc('sawtooth',120,900,.6,.08,0,['lowpass',1600]);noise(.6,.08,0,'bandpass',900,3500,1)},
 nitro:function(){noise(1,.16,0,'bandpass',500,4000,.8);osc('sawtooth',90,500,.9,.1,0,['lowpass',1200])},
 bonus:function(){var n=[659,784,988,1319,1568,1976];for(var i=0;i<n.length;i++){osc('triangle',n[i],n[i],.35,.13,i*.07);osc('sine',n[i]*2,n[i]*2,.25,.04,i*.07+.02)}noise(.8,.05,.1,'highpass',5000,9000,1)},
 mile:function(i){osc('sine',600+i*110,600+i*110,.25,.1);osc('triangle',900+i*160,900+i*160,.25,.06,.08)},
 heart:function(){osc('sine',75,45,.13,.4);osc('sine',75,45,.13,.32,.2)},
 flash:function(){noise(.05,.25,0,'highpass',3000,6000);noise(.4,.07,.05,'highpass',5000,8000)},
 stamp:function(){osc('sine',120,40,.25,.4);noise(.12,.3,0,'lowpass',900,200)},
 blackout:function(){osc('sawtooth',240,30,.8,.12,0,['lowpass',700]);noise(.05,.2,0,'highpass',2000,4000)},
 powerOn:function(){osc('sine',200,900,.4,.08)},
 boing:function(){osc('sine',180,640,.22,.16)},
 bleat:function(){for(var i=0;i<4;i++)osc('sawtooth',560-i*14,500,.07,.07,i*.075,['bandpass',1100,3])},
 cluck:function(){for(var i=0;i<3;i++)osc('sawtooth',520,300,.07,.07,i*.1,['bandpass',900,2])},
 cheer:function(){noise(1.2,.12,0,'bandpass',1400,900,.7);noise(1,.08,.15,'bandpass',2600,1800,1)}
};
/* ---- recorded sound effects (Pixabay Content License, see assets/sfx/CREDITS.txt) ---- */
var SFXF={blk0:'blk_0',blk1:'blk_1',h0:'hit_0',h1:'hit_1',h2:'hit_2',heavy:'heavy',boom:'boom',fall:'fall',wh:'whoosh',bell:'bell'};
var SRAW={},SBUF={},crowdSrc=null,crowdG=null;
Object.keys(SFXF).forEach(function(k){try{fetch('assets/sfx/'+SFXF[k]+'.mp3').then(function(r){if(!r.ok)throw 0;return r.arrayBuffer()}).then(function(b){SRAW[k]=b;decSfx(k)}).catch(function(){})}catch(e){}});
function decSfx(k){if(!AC||!SRAW[k]||SBUF[k])return;var b=SRAW[k];SRAW[k]=null;try{var p=AC.decodeAudioData(b,function(buf){SBUF[k]=buf},function(){});if(p&&p.catch)p.catch(function(){})}catch(e){}}
function decAllSfx(){Object.keys(SRAW).forEach(decSfx)}
function playS(k,v,rate,delay){var b=SBUF[k];if(!AC||!b||!sndOn)return false;try{var t=AC.currentTime+(delay||0),s=AC.createBufferSource(),g=AC.createGain();s.buffer=b;s.playbackRate.value=rate||1;g.gain.value=v==null?1:v;s.connect(g);g.connect(master);s.start(t)}catch(e){return false}return true}
function crowdTick(){
 if(!AC||!SBUF.crowd||!sndOn||document.hidden){if(crowdSrc){try{crowdG.gain.setTargetAtTime(0.0001,AC.currentTime,.2);crowdSrc.stop(AC.currentTime+.8)}catch(e){}crowdSrc=null}return}
 if(!crowdSrc){crowdSrc=AC.createBufferSource();crowdSrc.buffer=SBUF.crowd;crowdSrc.loop=true;crowdG=AC.createGain();crowdG.gain.value=0.0001;crowdSrc.connect(crowdG);crowdG.connect(master);crowdSrc.start()}
 var tg=state==='run'?0.22+Math.min(0.3,Math.log(Math.max(1,m))/12):0.14;crowdG.gain.setTargetAtTime(tg,AC.currentTime,.6);
}
(function(){var F={};['punch','thud','bell','gasp','cheer','turbo','nitro','scream','bray','yoh','whoosh'].forEach(function(k){F[k]=S[k]});
 /* glove into glove: Kasongo's shot is blocked */
 S.block=function(){if(!playS('blk'+(Math.random()*2|0),.42,.94+Math.random()*.12))F.punch()};
 S.punch=S.block;
 /* a clean shot on the Giant; pw ~ .6 jab .. 1.6 finisher */
 S.hit=function(pw,tr){pw=pw||1;if(playS('h'+(Math.random()*3|0),Math.min(1,.55+pw*.28),.9+Math.random()*.14)){if(pw>=1)playS('heavy',Math.min(.6,.18+.22*(pw-1)+.05*(tr||0)),1.06);if(pw>=1.5)playS('boom',.5,1)}else F.punch()};
 /* air swish on hooks and uppercuts; heavier whoosh for the Giant's swing and transitions */
 S.swish=function(v){playS('wh',.16*(v||1),1.12+Math.random()*.18)};
 S.whoosh=function(){if(!playS('wh',.42,.88))F.whoosh()};
 /* the Giant's knockout punch: as hard as it gets */
 S.bigpunch=function(){if(playS('heavy',1,.94)){playS('boom',.85,1);playS('h0',.55,.8,.01)}else F.punch()};
 S.thud=function(){if(!playS('fall',.95))F.thud()};
 S.bell=function(){if(!playS('bell',.7))F.bell()};
 /* no crowd sounds at all */
 S.gasp=function(){};S.cheer=function(){};S.turbo=function(){};S.nitro=function(){};S.scream=function(){};S.shout=function(){};
 S.bray=function(){};S.yoh=function(){};
})();
document.addEventListener('pointerdown',initAudio);document.addEventListener('keydown',initAudio);
$('snd').onclick=function(){initAudio();sndOn=!sndOn;this.textContent=sndOn?'\uD83D\uDD0A':'\uD83D\uDD07';this.setAttribute('aria-label',sndOn?'Sound on':'Sound off');if(!sndOn){engine(false);musicStop(0.1);voiceStop(0.1)}};

/* ---- BezBets Fight Night arena: layered parallax scene with a 2.5D camera ---- */
function rng(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
var INK="#1d1208",ringShake=0,ringHit=0,LF=1;
var RM=false;try{RM=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches}catch(e){}
function shape(g,fill,lw){g.fillStyle=fill;g.fill();if(lw!==0){g.lineWidth=lw||3;g.strokeStyle=INK;g.lineJoin='round';g.stroke()}}
function buildLayers(){}
function tile(){}
/* camera: world point (400,250) is the pivot; x/y pan in world px, z zoom */
var CAM={x:0,y:0,z:1,tx:0,ty:0,tz:1,kick:0};
function camAim(x,y,z){CAM.tx=x;CAM.ty=y;CAM.tz=z}
function camStep(){var k=1-Math.exp(-ndt*(CAM.fast?10:3.2));CAM.x+=(CAM.tx-CAM.x)*k;CAM.y+=(CAM.ty-CAM.y)*k;CAM.z+=(CAM.tz-CAM.z)*k;CAM.kick=Math.max(0,CAM.kick-ndt*4);CAM.fast=false}
function camApply(f){var z=1+(CAM.z-1)*f+(RM?0:CAM.kick*.03*f);ctx.translate(400,250);ctx.scale(z,z);ctx.translate(-400-CAM.x*f,-250-CAM.y*f)}
/* ring placement (ring.webp is 1833x567 at stored scale; raw 2444x756) */
var RING={x:-36,w:872},RING_H=RING.w*756/2444,RING_Y=BOT-RING_H*.585;
/* blank LED screens in arena_bg.jpg, as fractions of the image */
var SCR_L=[[.072,.093],[.248,.174],[.068,.299]],SCR_R=[[.757,.178],[.931,.086],[.763,.369]];
function onScreen(tl,tr,bl,fn){ctx.save();ctx.transform((tr[0]-tl[0])/100,(tr[1]-tl[1])/100,(bl[0]-tl[0])/60,(bl[1]-tl[1])/60,tl[0],tl[1]);fn();ctx.restore()}
/* ---- promo ads (no game providers named) ---- */
var PROMOS=[
 {g:['#e3141c','#8c0a10'],ac:'#ffd447',tag:'NEW PLAYERS',h:['WELCOME','BONUS'],big:'20 FREE SPINS',sub:'on Aviator or Skypilot when you register',ic:'gift'},
 {g:['#0e7a43','#053d22'],ac:'#ffd447',tag:'CHRISTMAS PROMO',h:['BET AND','WIN'],big:'HAMPERS & PRIZES',sub:'Drop losing tickets in the box. Draw 22 Dec',ic:'ticket'},
 {g:['#1c3f9e','#0a1a4a'],ac:'#7fd3ff',tag:'SKYPILOT',h:['CHRISTMAS','TOURNAMENT'],big:'DAILY CASH PRIZES',sub:'Plus iPhone 18 Pro and PS5 Pro grand prizes',ic:'trophy'},
 {g:['#16161c','#000000'],ac:'#e3141c',tag:'SPORTS',h:['PRE-MATCH','BETTING'],big:'BET BEFORE KICK-OFF',sub:'Top football every weekend',ic:'ball'},
 {g:['#5b2a9e','#24104a'],ac:'#ffc83d',tag:'EVERY PLAYER',h:['BIRTHDAY','BONUS'],big:'FREE SPINS',sub:'on your birthday, from BezBets',ic:'cake'}];
var ADS=null,APR=null;
function rrp(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()}
function adIcon(g,k,x,y,r,ac){
 g.save();g.translate(x,y);g.lineJoin='round';g.lineCap='round';g.shadowColor='rgba(0,0,0,.35)';g.shadowBlur=r*.25;g.shadowOffsetY=r*.08;
 if(k==='gift'){g.fillStyle='#fff';g.fillRect(-r*.8,-r*.35,r*1.6,r*1.1);g.fillStyle=ac;g.fillRect(-r*.9,-r*.6,r*1.8,r*.34);g.fillStyle='#e3141c';g.fillRect(-r*.14,-r*.6,r*.28,r*1.35);
  g.strokeStyle=ac;g.lineWidth=r*.16;g.beginPath();g.ellipse(-r*.3,-r*.78,r*.32,r*.18,-.4,0,7);g.ellipse(r*.3,-r*.78,r*.32,r*.18,.4,0,7);g.stroke()}
 else if(k==='ticket'){g.rotate(-.18);g.fillStyle='#fff';g.beginPath();g.moveTo(-r,-r*.55);g.lineTo(r,-r*.55);g.lineTo(r,-r*.15);g.arc(r,0,r*.15,-Math.PI/2,Math.PI/2,true);g.lineTo(r,r*.55);g.lineTo(-r,r*.55);g.lineTo(-r,r*.15);g.arc(-r,0,r*.15,Math.PI/2,-Math.PI/2,true);g.closePath();g.fill();
  g.shadowBlur=0;g.fillStyle='#e3141c';g.font='900 '+Math.round(r*.36)+'px '+FONT;g.textAlign='center';g.fillText('BEZBETS',0,-r*.08);g.fillStyle='#0e7a43';g.font='900 '+Math.round(r*.28)+'px '+FONT;g.fillText('WIN',0,r*.32)}
 else if(k==='trophy'){g.fillStyle='#ffd447';g.beginPath();g.moveTo(-r*.6,-r*.8);g.lineTo(r*.6,-r*.8);g.quadraticCurveTo(r*.6,r*.1,0,r*.2);g.quadraticCurveTo(-r*.6,r*.1,-r*.6,-r*.8);g.fill();
  g.lineWidth=r*.14;g.strokeStyle='#ffd447';g.beginPath();g.arc(-r*.6,-r*.45,r*.28,Math.PI*.5,Math.PI*1.5);g.stroke();g.beginPath();g.arc(r*.6,-r*.45,r*.28,-Math.PI*.5,Math.PI*.5);g.stroke();
  g.fillRect(-r*.1,r*.15,r*.2,r*.4);g.fillRect(-r*.45,r*.52,r*.9,r*.22);g.shadowBlur=0;g.fillStyle='rgba(255,255,255,.45)';g.fillRect(-r*.4,-r*.72,r*.14,r*.6)}
 else if(k==='ball'){g.fillStyle='#fff';g.beginPath();g.arc(0,0,r*.8,0,7);g.fill();g.shadowBlur=0;g.fillStyle='#16161c';
  var pent=function(cx,cy,rr){g.beginPath();for(var i=0;i<5;i++){var a=-Math.PI/2+i*Math.PI*2/5;g.lineTo(cx+Math.cos(a)*rr,cy+Math.sin(a)*rr)}g.closePath();g.fill()};
  pent(0,0,r*.26);for(var i=0;i<5;i++){var a=-Math.PI/2+i*Math.PI*2/5;g.save();g.beginPath();g.arc(0,0,r*.8,0,7);g.clip();pent(Math.cos(a)*r*.72,Math.sin(a)*r*.72,r*.24);g.restore()}
  g.strokeStyle='#16161c';g.lineWidth=r*.05;g.beginPath();g.arc(0,0,r*.8,0,7);g.stroke()}
 else if(k==='cake'){g.fillStyle='#fff';g.fillRect(-r*.75,-r*.1,r*1.5,r*.7);g.fillStyle=ac;g.fillRect(-r*.75,-r*.1,r*1.5,r*.18);g.fillStyle='#ff7aa8';g.fillRect(-r*.75,r*.28,r*1.5,r*.12);
  g.shadowBlur=0;for(var c=-1;c<=1;c++){g.fillStyle='#7fd3ff';g.fillRect(c*r*.4-r*.05,-r*.5,r*.1,r*.4);g.fillStyle='#ffd447';g.beginPath();g.ellipse(c*r*.4,-r*.6,r*.07,r*.12,0,0,7);g.fill()}}
 g.restore();
}
function buildAd(p){
 var w=400,h=240,c=document.createElement('canvas');c.width=w;c.height=h;var g=c.getContext('2d');
 var gr=g.createLinearGradient(0,0,w,h);gr.addColorStop(0,p.g[0]);gr.addColorStop(1,p.g[1]);g.fillStyle=gr;g.fillRect(0,0,w,h);
 var rg=g.createRadialGradient(w*.78,h*.45,10,w*.78,h*.45,190);rg.addColorStop(0,'rgba(255,255,255,.22)');rg.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=rg;g.fillRect(0,0,w,h);
 g.fillStyle='rgba(255,255,255,.06)';g.beginPath();g.moveTo(w*.55,0);g.lineTo(w*.72,0);g.lineTo(w*.5,h);g.lineTo(w*.33,h);g.fill();
 g.fillStyle=p.ac;g.fillRect(0,h-8,w,8);
 g.fillStyle='#fff';rrp(g,18,16,118,34,8);g.fill();drawLogo(g,24,19,106,28);
 g.textAlign='left';g.fillStyle=p.ac;g.font='800 13px '+FONT;g.fillText(p.tag,150,38);
 g.fillStyle='#fff';g.font='900 38px '+FONT;g.fillText(p.h[0],20,96);g.fillText(p.h[1],20,134);
 g.fillStyle=p.ac;g.font='900 23px '+FONT;g.fillText(p.big,20,168);
 g.fillStyle='rgba(255,255,255,.88)';g.font='600 13px '+FONT;g.fillText(p.sub,20,190);
 g.fillStyle='#fff';rrp(g,20,202,150,26,13);g.fill();g.fillStyle=p.g[1];g.font='900 13px '+FONT;g.textAlign='center';g.fillText('BEZBETS.CO.ZW',95,220);
 g.strokeStyle='rgba(255,255,255,.75)';g.lineWidth=2;g.beginPath();g.arc(w-30,h-34,15,0,7);g.stroke();g.fillStyle='#fff';g.font='900 11px '+FONT;g.fillText('18+',w-30,h-30);
 adIcon(g,p.ic,w*.8,h*.42,62,p.ac);
 return c;
}
function buildApron(){
 var c=document.createElement('canvas'),h=80,g=c.getContext('2d');
 var items=[{t:'WELCOME BONUS',b:'20 FREE SPINS ON REGISTRATION',col:'#e3141c'},{t:'BET AND WIN',b:'CHRISTMAS DRAW 22 DEC',col:'#0e7a43'},{t:'SKYPILOT',b:'CHRISTMAS TOURNAMENT',col:'#1c3f9e'},{t:'PRE-MATCH',b:'BET BEFORE KICK-OFF',col:'#2a2a33'},{t:'BIRTHDAY BONUS',b:'FREE SPINS ON YOUR BIRTHDAY',col:'#5b2a9e'}];
 var W2=0;items.forEach(function(it){g.font='900 26px '+FONT;var a=g.measureText(it.t).width;g.font='700 20px '+FONT;var b=g.measureText(it.b).width;it.w=Math.max(a,b)+80;W2+=it.w+250});
 c.width=Math.ceil(W2);c.height=h;g=c.getContext('2d');var x=0;
 items.forEach(function(it){
  g.fillStyle='#fff';g.fillRect(x,0,250,h);drawLogo(g,x+20,16,210,48);
  var gr=g.createLinearGradient(0,0,0,h);gr.addColorStop(0,it.col);gr.addColorStop(1,'#000');g.fillStyle=gr;g.fillRect(x+250,0,it.w,h);
  g.fillStyle='rgba(255,255,255,.1)';g.beginPath();g.moveTo(x+250,0);g.lineTo(x+290,0);g.lineTo(x+270,h);g.lineTo(x+250,h);g.fill();
  g.textAlign='left';g.fillStyle='#ffd447';g.font='900 26px '+FONT;g.fillText(it.t,x+290,36);g.fillStyle='#fff';g.font='700 20px '+FONT;g.fillText(it.b,x+290,64);
  x+=250+it.w});
 return c;
}
function ensureAds(){if(ADS||!ok('logo'))return;ADS=PROMOS.map(buildAd);APR=buildApron()}
function adSlide(i,u){var L=BB.filter(bok).concat(ADS),n=L.length,a=L[((i%n)+n)%n],b=L[(((i-1)%n)+n)%n],f=Math.min(1,u*3);ctx.drawImage(b,0,0,100,60);ctx.globalAlpha=f;ctx.drawImage(a,0,0,100,60);ctx.globalAlpha=1}
function scan(){ctx.fillStyle='rgba(0,0,0,.06)';for(var y=0;y<60;y+=1.5)ctx.fillRect(0,y,100,.4);var g=ctx.createLinearGradient(0,0,100,60);g.addColorStop(0,'rgba(255,255,255,.10)');g.addColorStop(.5,'rgba(255,255,255,0)');ctx.fillStyle=g;ctx.fillRect(0,0,100,60)}
function screenL(){ensureAds();if(!ADS){ctx.fillStyle='#111';ctx.fillRect(0,0,100,60);return}var T=clk/6,n=Math.floor(T);adSlide(n,T-n);scan()}
function screenR(){ensureAds();if(state==='run'&&m>=1.5){var g=ctx.createLinearGradient(0,0,0,60);g.addColorStop(0,'#1b2f66');g.addColorStop(1,'#0c1738');ctx.fillStyle=g;ctx.fillRect(0,0,100,60);
  ctx.textAlign='center';ctx.fillStyle='#ffc83d';ctx.font='900 16px '+FONT;ctx.fillText(fx(m)+'x',50,32);ctx.fillStyle='#fff';ctx.font='900 8px '+FONT;ctx.fillText('KASONGO IS STILL UP!',50,48)}
 else if(ADS){var T=clk/6+2.5,n=Math.floor(T);adSlide(n+2,T-n)}else{ctx.fillStyle='#111';ctx.fillRect(0,0,100,60)}scan()}
function matLogo(){if(!bok(BIM.mark))return;var cx=430,cy=RING_Y+RING_H*.655,w=150,h=30;ctx.save();ctx.globalAlpha=.55;ctx.drawImage(BIM.mark,cx-w/2,cy-h/2,w,h);ctx.restore()}
function apron(){
 ensureAds();var x0=RING.x+RING.w*.05,x1=RING.x+RING.w*.955,y0=RING_Y+RING_H*.70,h=24;
 ctx.save();ctx.beginPath();ctx.rect(x0,y0,x1-x0,h);ctx.clip();ctx.fillStyle='#08080c';ctx.fillRect(x0,y0,x1-x0,h);
 if(APR){var w=APR.width*h/80,x=x0-((clk*24)%w);for(var k=0;k<4;k++){ctx.drawImage(APR,x,y0,w,h);x+=w}}
 ctx.fillStyle='rgba(0,0,0,.10)';for(var y=y0;y<y0+h;y+=2)ctx.fillRect(x0,y,x1-x0,.6);
 var sh=ctx.createLinearGradient(0,y0,0,y0+h);sh.addColorStop(0,'rgba(255,255,255,.14)');sh.addColorStop(.5,'rgba(255,255,255,0)');ctx.fillStyle=sh;ctx.fillRect(x0,y0,x1-x0,h);
 ctx.restore();
}
var flashes=[];
/* background layers + ring; leaves ctx inside the world camera transform (call sceneEnd after drawing the fighters) */
function sceneBegin(gold){
 camStep();
 ctx.fillStyle='#05040a';ctx.fillRect(0,0,W,H);
 /* far arena: parallax 0.35 */
 ctx.save();camApply(.35);
 var bw=W*1.14,bh=bw*1125/2000,bx=400-bw/2,by0=-34;
 if(ok('arena_bg'))ctx.drawImage(IM.arena_bg,bx,by0,bw,bh);
 var P=function(f){return[bx+f[0]*bw,by0+f[1]*bh]};
 onScreen(P(SCR_L[0]),P(SCR_L[1]),P(SCR_L[2]),screenL);onScreen(P(SCR_R[0]),P(SCR_R[1]),P(SCR_R[2]),screenR);
 /* crowd camera flashes */
 var ex=gold?1.6:1+Math.min(.8,Math.log(Math.max(1,m))/6);
 if(!RM&&Math.random()<.035*ex)flashes.push({x:bx+Math.random()*bw,y:by0+bh*(.42+Math.random()*.25),t:0});
 for(var i=flashes.length-1;i>=0;i--){var f=flashes[i];f.t+=ndt;if(f.t>.16){flashes.splice(i,1);continue}var a=(1-f.t/.16)*.55;ctx.fillStyle='rgba(255,255,255,'+a.toFixed(2)+')';ctx.beginPath();ctx.arc(f.x,f.y,1.8,0,7);ctx.fill();ctx.fillStyle='rgba(255,255,255,'+(a*.25).toFixed(2)+')';ctx.beginPath();ctx.arc(f.x,f.y,7,0,7);ctx.fill()}
 ctx.restore();
 /* depth haze between arena and ring */
 var hz=ctx.createLinearGradient(0,170,0,330);hz.addColorStop(0,'rgba(10,8,25,0)');hz.addColorStop(1,'rgba(10,8,25,.55)');ctx.fillStyle=hz;ctx.fillRect(0,170,W,280);
 /* sweeping spotlights */
 ctx.save();camApply(.6);ctx.globalCompositeOperation='lighter';
 for(i=0;i<3;i++){var sx=160+i*240+Math.sin(clk*.45+i*2)*60,tx0=sx+Math.sin(clk*.6+i)*90,gg=ctx.createLinearGradient(sx,-40,tx0,380);gg.addColorStop(0,gold?'rgba(255,190,90,.16)':'rgba(200,215,255,.10)');gg.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=gg;ctx.beginPath();ctx.moveTo(sx-6,-40);ctx.lineTo(sx+6,-40);ctx.lineTo(tx0+70,380);ctx.lineTo(tx0-70,380);ctx.fill()}
 ctx.restore();
 /* world: ring + fighters */
 ctx.save();camApply(1);
 var sh=ringShake>0&&!RM?Math.sin(clk*18)*ringShake*.15:0;
 if(ok('ring'))ctx.drawImage(IM.ring,RING.x+sh,RING_Y,RING.w,RING_H);
 apron();matLogo();
 /* pool of light on the canvas */
 var pl=ctx.createRadialGradient(430,BOT-6,10,430,BOT-6,300);pl.addColorStop(0,gold?'rgba(255,200,110,.22)':'rgba(190,210,255,.16)');pl.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=pl;ctx.fillRect(RING.x,BOT-80,RING.w,120);
 if(ringShake>0)ringShake=Math.max(0,ringShake-ndt*14);if(ringHit>0)ringHit=Math.max(0,ringHit-ndt*3);
}
function sceneEnd(gold){
 ctx.restore();
 /* foreground ringside heads: parallax 1.45, out of focus */
 if(ok('fg_crowd')){ctx.save();camApply(1.45);var fw=W*1.2,fh=fw*501/2688;ctx.globalAlpha=.8;ctx.drawImage(IM.fg_crowd,400-fw/2,H-fh*.17,fw,fh);ctx.restore()}
 /* grade + vignette */
 if(gold){ctx.fillStyle='rgba(255,150,40,.10)';ctx.fillRect(0,0,W,H)}
 var vg=ctx.createRadialGradient(400,230,160,400,240,520);vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.55)');ctx.fillStyle=vg;ctx.fillRect(0,0,W,H);
}
function drawCity(o,gold){sceneBegin(gold);sceneEnd(gold)}
S.reel=function(){osc('square',1400,1100,.03,.05)};
S.land=function(){osc('square',220,110,.18,.18);noise(.15,.2,0,'lowpass',900,200)};

/* ================= ART ================= */
var ASSET_V='1796805815';
var FILES={logo:'logo.png',head:'k_head.png',back:'k_back.png',arena_bg:'arena_bg.jpg',ring:'ring.webp',fg_crowd:'fg_crowd.webp',g_guard:'g_guard.webp',g_load:'g_load.webp',g_swing:'g_swing.webp',g_punch:'g_punch.webp',g_block:'g_block.webp',g_dazed:'g_dazed.webp',g_win:'g_win.webp',g_ko:'g_ko.webp',k_guard:'k_guard.webp',k_jab:'k_jab.webp',k_duck:'k_duck.webp',k_hit:'k_hit.webp',k_fly:'k_fly.webp',k_ko:'k_ko.webp',k_upper:'k_upper.webp',k_win:'k_win.webp',r_stand:'r_stand.webp',r_count:'r_count.webp',r_stop:'r_stop.webp',plate_wide:'plate_wide.jpg',plate_top:'plate_top.jpg',plate_corner:'plate_corner.jpg',rg_walk:'rg_walk.webp',rg_card:'rg_card.webp',rg_wave:'rg_wave.webp'};
var IM={},loaded=0,total=Object.keys(FILES).length,ready=false;
Object.keys(FILES).forEach(function(k){var i=new Image();i.onload=i.onerror=function(){loaded++;if(loaded>=total)ready=true};i.src='assets/'+FILES[k]+'?v='+ASSET_V;IM[k]=i});
function ok(k){return IM[k]&&IM[k].complete&&IM[k].naturalWidth>0}
function drawLogo(g,x,y,w,h){if(!ok('logo'))return;var im=IM.logo,k=Math.min(w/im.naturalWidth,h/im.naturalHeight),dw=im.naturalWidth*k,dh=im.naturalHeight*k;g.drawImage(im,x+(w-dw)/2,y+(h-dh)/2,dw,dh)}

/* ---- Kasongo and the Giant: cinematic sprites (Gemini art), animated in code ---- */
var SC=1,DX=300,GX=548;
var kas={lookT:0,tv:0,hop:0,cheer:0};
var KS=215/653,GS=332/648,RS=205/1353;
/* [feet anchor x fraction, stored scale] */
var SPR={k_guard:[.5,.62],k_jab:[.42,.62],k_duck:[.6,.62],k_hit:[.56,.62],k_fly:[.5,.62],k_ko:[.5,.62],k_upper:[.5,.62],k_win:[.5,.62],
 g_guard:[.5,.62],g_load:[.56,.62],g_swing:[.6,.62],g_punch:[.72,.62],g_block:[.5,.62],g_dazed:[.55,.62],g_win:[.5,.62],g_ko:[.5,.62],
 r_stand:[.5,.35],r_count:[.55,.35],r_stop:[.5,.35]};
function spr(n,x,by,s,o){
 if(!ok(n))return null;o=o||{};var im=IM[n],st=SPR[n][1],w=im.naturalWidth/st*s,h=im.naturalHeight/st*s,ax=o.ax!=null?o.ax:SPR[n][0];
 ctx.save();ctx.translate(x,by);if(o.rot)ctx.rotate(o.rot);if(o.sx||o.sy)ctx.scale(o.sx||1,o.sy||1);if(o.flip)ctx.scale(-1,1);
 if(o.a!=null)ctx.globalAlpha=o.a;ctx.drawImage(im,-w*ax,o.mid?-h/2:-h,w,h);
 if(o.tint){ctx.globalCompositeOperation='source-atop';ctx.fillStyle=o.tint;ctx.fillRect(-w*ax,o.mid?-h/2:-h,w,h)}
 ctx.restore();return{w:w,h:h};
}
function sizeOf(n,s){if(!ok(n))return{w:0,h:0};var st=SPR[n][1];return{w:IM[n].naturalWidth/st*s,h:IM[n].naturalHeight/st*s}}
function shadow(x,by,rx,a){ctx.save();var g=ctx.createRadialGradient(x,by+2,2,x,by+2,rx);g.addColorStop(0,'rgba(0,0,0,'+(a||.5)+')');g.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=g;ctx.beginPath();ctx.ellipse(x,by+2,rx,rx*.17,0,0,7);ctx.fill();ctx.restore()}
function blob(x,y,rx,ry,col,rot,lw){ctx.beginPath();ctx.ellipse(x,y,rx,ry,rot||0,0,7);shape(ctx,col,lw==null?3:lw)}
/* rim light pass: a soft coloured edge glow behind a sprite */
function rim(n,x,by,s,o,col){if(RM)return;var oo={};for(var k in o)oo[k]=o[k];ctx.save();ctx.shadowColor=col;ctx.shadowBlur=14;oo.a=.0001;spr(n,x,by,s,oo);ctx.restore()}
/* Kasongo, feet at (x,by), facing right. o: pose, bob, jab, duck, hit, stag, win, uc, rot, flip, mid */
function kPose(o){if(o.pose)return o.pose;if(o.win)return'k_win';if((o.uc||0)>.3)return'k_upper';if((o.hit||0)>.5||(o.stag||0)>.4)return'k_hit';if((o.duck||0)>.3)return'k_duck';if((o.jab||0)>.4)return'k_jab';return'k_guard'}
function drawK(x,by,o){
 o=o||{};var n=kPose(o),dx=0,bob=o.bob||0;
 if(n==='k_jab')dx=(o.jab||0)*12;if(o.stag)dx-=o.stag*18;
 var sq=n==='k_guard'?1+Math.sin(clk*8.5)*.012:1;
 if(!o.mid)shadow(x+dx,by,62);
 spr(n,x+dx,by+(o.mid?0:Math.min(0,bob)),KS,{rot:o.rot||0,flip:o.flip,mid:o.mid,sy:sq});
 var sz=sizeOf(n,KS);
 return{hx:x+dx+(n==='k_jab'?-10:0),hy:by+Math.min(0,bob)-sz.h*.86,w:sz.w,h:sz.h};
}
/* the Giant, feet at (x,by), facing left. o: pose, bob, pe (-1 wind-up .. 1 strike), hurt, block, win, roar, ko, tx, lean, flip */
function gPose(o){if(o.pose)return o.pose;if(o.ko)return'g_ko';if(o.win||o.roar)return'g_win';if(o.hurt)return'g_dazed';if(o.block)return'g_block';var pe=o.pe||0;if(pe<-.15)return'g_load';if(pe>.55)return'g_punch';if(pe>.12)return'g_swing';return'g_guard'}
function drawG(x,by,o){
 o=o||{};if(o.pass===1)return null;var n=gPose(o),dx=o.tx||0,rot=o.lean||0;
 if(n==='g_load')rot+=.04+(RM?0:Math.sin(clk*38)*.006);
 if(n==='g_punch')dx-=(o.pe||0)*14;
 if(!o.ko)shadow(x+dx,by,118);
 var bob=o.bob||0,sq=n==='g_guard'?1+Math.sin(clk*2.6)*.01:1;
 spr(n,x+dx,by+Math.min(0,bob),GS,{rot:rot,sy:sq,flip:o.flip});
 var sz=sizeOf(n,GS);
 return{hx:x+dx-sz.w*.08,hy:by+Math.min(0,bob)-sz.h*.95,w:sz.w,h:sz.h};
}
function drawRef(x,by,s,o){o=o||{};var n=o.pose||(o.count?'r_count':'r_stand');shadow(x,by,40,.35);spr(n,x,by,RS*(s||1),{flip:!!o.flip})}
/* realistic-ish impact: hot white core, light ring and spark streaks */
function impactFlare(x,y,r,a){
 if(a<=0)return;ctx.save();ctx.globalCompositeOperation='lighter';ctx.globalAlpha=Math.min(1,a);
 var g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.25,'rgba(255,230,170,.85)');g.addColorStop(.6,'rgba(255,140,60,.25)');g.addColorStop(1,'rgba(255,100,40,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill();
 ctx.strokeStyle='rgba(255,240,200,.9)';ctx.lineCap='round';for(var i=0;i<12;i++){var an=i*Math.PI/6+.2,l=r*(1.1+(i%3)*.35);ctx.lineWidth=i%2?1.4:2.4;ctx.beginPath();ctx.moveTo(x+Math.cos(an)*r*.3,y+Math.sin(an)*r*.3);ctx.lineTo(x+Math.cos(an)*l,y+Math.sin(an)*l);ctx.stroke()}
 ctx.restore();
}
function sweatBurst(x,y,n){for(var i=0;i<n;i++)fxs.parts.push({t:'spark',x:x,y:y,vx:-(60+Math.random()*200),vy:-(40+Math.random()*160),life:0,max:.35+Math.random()*.25})}
function koStars(cx,cy,t){
 ctx.save();for(var i=0;i<5;i++){var a=t*3.2+i*Math.PI*2/5,sx=cx+Math.cos(a)*30,sy=cy+Math.sin(a)*8;ctx.globalCompositeOperation='lighter';var g=ctx.createRadialGradient(sx,sy,0,sx,sy,7);g.addColorStop(0,'rgba(255,240,180,.95)');g.addColorStop(1,'rgba(255,200,80,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(sx,sy,7,0,7);ctx.fill()}ctx.restore();
}
function impactStar(x,y,r,rot){impactFlare(x,y,r*.9,1)}
function glove(x,y,r,ang,col,hi,cuff){
 ctx.save();ctx.translate(x,y);ctx.rotate(ang);
 ctx.beginPath();ctx.rect(-r*1.05,-r*.62,r*.8,r*1.24);shape(ctx,cuff,2.5);
 ctx.beginPath();ctx.ellipse(r*.18,0,r*.95,r*.82,0,0,7);shape(ctx,col,3);
 ctx.restore();
}
/* ================= CLIENT STATE ================= */
var KL=["Is that your best punch?","Come on, big man!","I can do this all day!","Is that a punch or a hug?","My grandmother hits harder!","Hold my hat!","Float like a donkey!","Too slow, too slow!","I am not scared, I am bouncing!","One more round!"];
var KL_LOOK=["Whoa! That was close!","I felt that breeze!","Ayiyo! My hat!","Missed me, big boy!","Did you see that?!","Who taught you to swing?"];
var CL_TOW=["HRRRAAH!","Stand still, little man!","I will squash you!","Grrr...","Come here, hat man!","Too fast!"];
var LINES_BET=["Do not worry, he is slow.","I have trained for this. Once.","Bet on me. Trust me.","Is that his real size?","I can take him!","Nobody told me he was this big."];
var DIST=[[1,'ROUND 1'],[2,'ROUND 2'],[5,'ROUND 3'],[10,'ROUND 4'],[25,'ROUND 5'],[100,'ROUND 6'],[1000,'FINAL ROUND']];
var MILES=[2,5,10,25,50,100,500,1000,5000,10000,50000,100000];
var MTXT=['NICE JAB!','COMBO!','HE FEELS IT!','ON FIRE!','UNSTOPPABLE!','LEGEND!','MYTH!','1,000x!!','UNREAL!','IMPOSSIBLE!','ONE PUNCH TO GLORY!','KNOCKOUT!'];
var TICK='';
var gph=0,lastCy=0,crashSpd=300;
var B=null,myId=null,rs=null,lastPhase=null,lastRound=null,conn='';
var timer=0,m=1,rt=0,off=0,bgo=0,clk=0,lastSec=99,fines=47,alertT=0,crashT=0,maxed=false,bonusShown=false,bonusLanded=false,reelIdx=-1;
var bal=0,hist=[],lastTier=0,mile=0,dist=0,roundNet=null,mine=[],mySide=null,myHist=[];
var sa={dust:0},slots=[];
var fxs={shake:0,parts:[],floats:[],bub:null,distT:0,distS:'',mileT:0,mileS:'',popT:0,popS:'',flash:0};
var gag={t:2},lun={t:0},obs=null,jump={t:0,d:1,h:0},cjump={t:0,d:1,h:0},zesa={t:0},lastCX=250,tickX=W,kInfo=null;
var tour={on:false,i:0},pend=0,revealWiped=false,lastDrawn=false;
function tierOf(x){return x<=2?0:x<=10?1:x<25?2:3}
var toastTO=null;function setMsg(s,c){var e=$('msg');e.textContent=s;e.className='toast on'+(c?' '+c:'');clearTimeout(toastTO);toastTO=setTimeout(function(){e.className='toast'+(c?' '+c:'')},2600)}
function headPos(){var k=kInfo;return k&&k.hx!==undefined?[k.hx,k.hy]:[DX+20,230]}
function myBonus(){return rs&&rs.bonus>1?rs.bonus:1}

/* ---- effects ---- */
function floatT(s,x,y,c,size){fxs.floats.push({s:s,x:x,y:y,c:c,z:size||22,life:0,max:1.4})}
function burst(x,y,n,gold){for(var i=0;i<n;i++)fxs.parts.push({t:'conf',x:x,y:y,vx:(Math.random()-.5)*420,vy:-Math.random()*360-60,life:0,max:1.2+Math.random()*.7,c:gold?pick([GOLD,'#fff3b0','#ffb400']):pick([RED,'#fff',GOLD,'#111']),r:Math.random()*6,s:4+Math.random()*5})}
function coinFly(x,y,n){for(var i=0;i<n;i++)fxs.parts.push({t:'coin',x0:x+(Math.random()-.5)*40,y0:y+(Math.random()-.5)*30,tx:W-60,ty:-10,life:0,d:Math.random()*.3,max:.9+Math.random()*.3})}
function coinRain(n){for(var i=0;i<n;i++)fxs.parts.push({t:'rain',x:Math.random()*W,y:-20-Math.random()*200,vy:160+Math.random()*160,r:Math.random()*6,life:0,max:2.6})}
function dustBurst(x,y,n,s){for(var i=0;i<n;i++)fxs.parts.push({t:'dust',x:x+Math.random()*16,y:y-Math.random()*10,vx:-(120+Math.random()*120),vy:-(10+Math.random()*40),life:0,max:.7,r:(5+Math.random()*7)*(s||1)})}
function sweat(x,y,n){for(var i=0;i<n;i++)fxs.parts.push({t:'drop',x:x,y:y,vx:-(40+Math.random()*120),vy:-(60+Math.random()*80),life:0,max:.6})}
function sparks(x,y,n){for(var i=0;i<n;i++)fxs.parts.push({t:'spark',x:x,y:y,vx:-(150+Math.random()*250),vy:-(30+Math.random()*120),life:0,max:.35+Math.random()*.2})}
function stepFx(dt){
 fxs.shake=Math.max(0,fxs.shake-dt*20);fxs.flash=Math.max(0,fxs.flash-dt*3);if(RM){fxs.shake=0;fxs.flash=0}
 ['distT','mileT','popT'].forEach(function(k){if(fxs[k]>0)fxs[k]-=dt});
 ['lookT','hop','cheer'].forEach(function(k){if(kas[k]>0)kas[k]-=dt});
 var tgt=(state==='crash'&&!maxed)||kas.lookT>0?1:0;kas.tv+=clamp(tgt-kas.tv,-dt*5.5,dt*5.5);
 if(fxs.bub){fxs.bub.t-=dt;if(fxs.bub.t<=0)fxs.bub=null}
 for(var i=fxs.parts.length-1;i>=0;i--){var p=fxs.parts[i];p.life+=dt;if(p.life>p.max){fxs.parts.splice(i,1);continue}
  if(p.t==='conf'){p.vy+=650*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.r+=dt*8}else if(p.t==='dust'){p.x+=p.vx*dt;p.y+=p.vy*dt;p.r+=22*dt}else if(p.t==='drop'||p.t==='spark'){p.vy+=500*dt;p.x+=p.vx*dt;p.y+=p.vy*dt}else if(p.t==='rain'){p.y+=p.vy*dt;p.r+=dt*6}}
 for(i=fxs.floats.length-1;i>=0;i--){var f=fxs.floats[i];f.life+=dt;f.y-=36*dt;if(f.life>f.max)fxs.floats.splice(i,1)}
}
function coin(x,y,r,spin){var w=Math.max(.15,Math.abs(Math.cos(spin||0)));ctx.save();ctx.translate(x,y);ctx.scale(w,1);ctx.fillStyle=GOLD;ctx.beginPath();ctx.arc(0,0,r,0,6.3);ctx.fill();ctx.strokeStyle='#a27200';ctx.lineWidth=2;ctx.stroke();ctx.fillStyle='#fff6c8';ctx.fillRect(-r*.3,-r*.6,r*.4,r*.4);ctx.restore()}
function drawParts(kind){
 for(var i=0;i<fxs.parts.length;i++){var p=fxs.parts[i];if((kind==='dust')!==(p.t==='dust'))continue;var q;
  if(p.t==='dust'){ctx.globalAlpha=Math.max(0,.45*(1-p.life/p.max));ctx.fillStyle='#bdb4a8';ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,6.3);ctx.fill()}
  else if(p.t==='conf'){ctx.globalAlpha=Math.max(0,1-p.life/p.max);ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.r);ctx.fillStyle=p.c;ctx.fillRect(-p.s/2,-p.s/4,p.s,p.s/2);ctx.restore()}
  else if(p.t==='drop'){ctx.globalAlpha=Math.max(0,1-p.life/p.max);ctx.fillStyle='#8fd3ff';ctx.beginPath();ctx.ellipse(p.x,p.y,3,5,0,0,6.3);ctx.fill()}
  else if(p.t==='spark'){ctx.globalAlpha=Math.max(0,1-p.life/p.max);ctx.fillStyle=pick(['#fff3b0','#ffb000','#ffffff']);ctx.fillRect(p.x,p.y,3,3)}
  else if(p.t==='rain'){ctx.globalAlpha=1;coin(p.x,p.y,9,p.r)}
  else{q=clamp((p.life-p.d)/(p.max-p.d),0,1);if(q<=0)continue;var e=q*q*(3-2*q),x=p.x0+(p.tx-p.x0)*e,y=p.y0+(p.ty-p.y0)*e-Math.sin(q*Math.PI)*90;ctx.globalAlpha=1-q*.3;coin(x,y,7,q*12)}}
 ctx.globalAlpha=1}
function drawFloats(){for(var i=0;i<fxs.floats.length;i++){var f=fxs.floats[i];ctx.globalAlpha=Math.max(0,1-f.life/f.max);tx(f.s,f.x,f.y,f.z,f.c)}ctx.globalAlpha=1}
function bubble(x,y,s,col){ctx.font='800 15px system-ui,sans-serif';var w=ctx.measureText(s).width+22,h=32,bx=clamp(x-w/2,6,W-w-6),by=y-h-10;
 ctx.fillStyle='rgba(0,0,0,.35)';rrPath(bx+3,by+3,w,h,12);ctx.fill();rr(bx,by,w,h,12,col);var tx0=clamp(x,bx+14,bx+w-14);
 ctx.beginPath();ctx.moveTo(tx0-8,by+h-1);ctx.lineTo(tx0+8,by+h-1);ctx.lineTo(tx0,by+h+10);ctx.fillStyle=col;ctx.fill();
 ctx.fillStyle='#111';ctx.textAlign='center';ctx.fillText(s,bx+w/2,by+21)}

/* ================= BACKEND EVENTS ================= */
var feedRows={},feedOrder=[],topWins=[],onlineN=0;
function newRound(s){if(!s||!rs||s.roundId===rs.roundId)return;mine=[];mySide=null;feedReset()}
B=window.KasongoBackend.create(CFG,{
 hello:function(h){myId=h.id;bal=h.balance;(h.history||[]).slice().reverse().forEach(addHist);newRound(h.state);rs=h.state;$('nameBox').classList.add('hide')},
 state:function(s){newRound(s);rs=s},
 online:function(n){onlineN=n},
 needName:function(cb){var box=$('nameBox');box.classList.remove('hide');var go=function(){var v=$('nameIn').value.trim();if(v.length<2){$('nameIn').focus();return}$('nameGo').disabled=true;initAudio();cb(v)};$('nameGo').onclick=go;$('nameIn').onkeydown=function(e){if(e.key==='Enter')go()};setTimeout(function(){$('nameIn').focus()},50)},
 error:function(t){setMsg(t,'lose');$('nameGo').disabled=false},
 balance:function(n){bal=n},
 myBet:function(b){
  if(b.cancelled){mine[b.slot]=null;return}
  var prev=mine[b.slot];mine[b.slot]=b;
  if(prev&&b.win>prev.win+1e-9){var w=Math.round((b.win-prev.win)*100)/100;celebrate(w,b.at,b.slot,b.live>0)}
 },
 side:function(sd){var prev=mySide;mySide=sd;
  if(sd&&prev&&prev.result===0&&sd.result>0){notify({title:'EARLY KO BET WON',mult:1.84,win:sd.result,tow:true});S.coin()}
  else if(sd&&prev&&prev.result===0&&sd.result<0)floatT('Early KO bet lost',260,200,'#ff7b7b',18)},
 feed:onFeed,
 chat:function(l){chatAdd(l)},
 status:function(s){var was=conn;conn=s;if(s==='offline'&&was==='online')setMsg('Connection lost. Reconnecting\u2026','lose');else if(s==='online'&&was==='offline')setMsg('Reconnected.','win')}
});
function celebrate(w,x,slot,partial){
 var hp=headPos();coinFly(hp[0],hp[1]+30,Math.min(26,6+Math.round(Math.log(1+w)*3)));kas.cheer=.7;notify({title:partial?'HALF CASHED OUT':'YOU CASHED OUT',mult:x,win:w,bonus:myBonus(),slot:slot});
 if(x*myBonus()>=10){S.bigwin();burst(400,110,40,true)}else S.coin();
}

/* ---- cash-out notifications on the game screen ---- */
var notes=[];
function notify(n){n.t=0;n.life=2.6;notes.unshift(n);if(notes.length>3)notes.pop();S.blip()}
function drawNotes(dt){
 for(var i=notes.length-1;i>=0;i--){var n=notes[i];n.t+=dt;if(n.t>n.life)notes.splice(i,1)}
 for(i=0;i<notes.length;i++){var n=notes[i],a=Math.min(1,n.t/.22,(n.life-n.t)/.3),sl=1-Math.min(1,n.t/.28),e=1-Math.pow(sl,3);
  var w=360,h=56,x=400-w/2,y=118+i*62-(1-e)*40;
  ctx.save();ctx.globalAlpha=Math.max(0,a);
  ctx.shadowColor='rgba(0,0,0,.55)';ctx.shadowBlur=18;ctx.shadowOffsetY=4;
  var g=ctx.createLinearGradient(x,0,x+w,0);g.addColorStop(0,'rgba(10,46,26,.97)');g.addColorStop(1,'rgba(18,70,40,.97)');rr(x,y,w,h,28,g);
  ctx.shadowColor='transparent';ctx.shadowBlur=0;ctx.shadowOffsetY=0;ctx.lineWidth=2;ctx.strokeStyle='rgba(74,222,128,.9)';rrPath(x+1,y+1,w-2,h-2,27);ctx.stroke();
  coin(x+30,y+h/2,15,n.t*8);
  ctx.textAlign='left';ctx.fillStyle='#bbf7d0';ctx.font='800 11px system-ui,sans-serif';ctx.fillText(n.title+(n.slot!=null&&!n.tow?' · '+(n.slot?'RIGHT':'LEFT'):'')+(n.bonus>1?' · GOLDEN x'+n.bonus:''),x+56,y+22);
  ctx.font='900 18px '+FONT;var ms=fx(n.mult)+'x',mw=ctx.measureText(ms).width;rr(x+56,y+28,mw+16,22,11,'#1e3a8a');ctx.fillStyle='#dbeafe';ctx.fillText(ms,x+64,y+45);
  ctx.textAlign='right';ctx.font='900 26px '+FONT;ctx.fillStyle='#4ade80';ctx.fillText('+'+fmt(n.win),x+w-20,y+38);
  ctx.restore();
 }
}
/* ---- BezBets wipe between screens ---- */
var snapC=document.createElement('canvas'),snapX=snapC.getContext('2d'),wipe={on:false,t:0,dur:.65};
function startWipe(){if(!lastDrawn)return;snapC.width=cv.width;snapC.height=cv.height;snapX.drawImage(cv,0,0);wipe.on=true;wipe.t=0;S.whoosh()}
function drawWipe(){
 if(!wipe.on)return;var p=clamp(wipe.t/wipe.dur,0,1),e=p<.5?2*p*p:1-Math.pow(-2*p+2,2)/2,bx=-180+e*(W+360),sk=90;
 ctx.save();ctx.beginPath();ctx.moveTo(bx+70,0);ctx.lineTo(W+20,0);ctx.lineTo(W+20,H);ctx.lineTo(bx+70-sk,H);ctx.closePath();ctx.clip();
 ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(snapC,0,0);ctx.restore();
 ctx.save();ctx.beginPath();ctx.moveTo(bx-70,0);ctx.lineTo(bx+70,0);ctx.lineTo(bx+70-sk,H);ctx.lineTo(bx-70-sk,H);ctx.closePath();
 var g=ctx.createLinearGradient(bx-70,0,bx+70,0);g.addColorStop(0,'#a30f15');g.addColorStop(.5,RED);g.addColorStop(1,'#a30f15');ctx.fillStyle=g;ctx.fill();
 ctx.fillStyle='#fff';ctx.beginPath();ctx.moveTo(bx+62,0);ctx.lineTo(bx+70,0);ctx.lineTo(bx+70-sk,H);ctx.lineTo(bx+62-sk,H);ctx.closePath();ctx.fill();
 ctx.fillStyle='rgba(0,0,0,.35)';ctx.beginPath();ctx.moveTo(bx-70,0);ctx.lineTo(bx-62,0);ctx.lineTo(bx-62-sk,H);ctx.lineTo(bx-70-sk,H);ctx.closePath();ctx.fill();
 var cx=bx-sk/2;ctx.shadowColor='rgba(0,0,0,.4)';ctx.shadowBlur=12;rr(cx-62,H/2-22,124,44,22,'#fff');ctx.shadowColor='transparent';ctx.shadowBlur=0;drawLogo(ctx,cx-54,H/2-16,108,32);ctx.restore();
}

/* ================= PLAYERS PANEL ================= */
function hue(s){var h=0;for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))%360;return h}
function cf(n){return n>=1e6?(n/1e6).toFixed(2)+'M':n>=1e4?(n/1e3).toFixed(1)+'k':fmt(n)}
function pill(x){var c=x<2?'p1':x<10?'p2':x<100?'p3':'p4';return '<b class="pill '+c+'">'+cf(x)+'x</b>'}
function rowKey(e){return e.key||(e.pid+':'+e.slot)}
function isMine(k){return myId!=null&&k.split(':')[0]===String(myId)}
function onFeed(e){
 var k=rowKey(e),r=feedRows[k];
 if(e.type==='bet'){if(r)return;r={k:k,name:e.name||'Player',amount:e.amount,win:0,mult:0,st:'bet',mine:isMine(k)};feedRows[k]=r;
  var i=0;while(i<feedOrder.length&&feedRows[feedOrder[i]].amount>=r.amount)i++;feedOrder.splice(i,0,k);r.el=mkRow(r);var host=$('feedAll');host.insertBefore(r.el,host.children[i]||null)}
 else if(e.type==='cancel'){if(!r)return;r.el.remove();delete feedRows[k];feedOrder.splice(feedOrder.indexOf(k),1)}
 else if(e.type==='cashout'){if(!r)return;r.win=Math.round((r.win+e.win)*100)/100;r.mult=e.mult;r.st=e.done?'won':'part';updRow(r,true);
  topWins.push({name:r.name,amount:r.amount,mult:e.mult*(e.bonus||1),win:e.win,mine:r.mine});bigWin(r,e);topWins.sort(function(a,b){return b.win-a.win});topWins=topWins.slice(0,25);topDirty=true}
 else if(e.type==='lost'){if(!r)return;r.st=r.win>0?'won':'lost';updRow(r)}
 sumDirty=true;
}
var sumDirty=true,topDirty=true;
function mkRow(r){var d=document.createElement('div');d.className='fr'+(r.mine?' you':'');var h=hue(r.name);
 d.innerHTML='<span class="pl"><i class="av" style="background:hsl('+h+',55%,42%)">'+r.name.charAt(0).toUpperCase()+'</i><em>'+(r.mine?'You':r.name)+'</em></span><span class="am">'+cf(r.amount)+'</span><span class="mx"></span><span class="wn"></span>';return d}
function updRow(r,flash){var e=r.el;e.classList.toggle('won',r.st==='won'||r.st==='part');e.classList.toggle('lost',r.st==='lost');
 e.querySelector('.mx').innerHTML=r.mult?pill(r.mult):'';e.querySelector('.wn').textContent=r.win>0?cf(r.win):r.st==='lost'?'0.00':'';
 if(flash){e.classList.remove('flash');void e.offsetWidth;e.classList.add('flash')}}
function feedReset(){feedRows={};feedOrder=[];$('feedAll').innerHTML='';sumDirty=true}
function renderSummary(){
 var n=feedOrder.length,tot=0,won=0,cashed=0;feedOrder.forEach(function(k){var r=feedRows[k];tot+=r.amount;won+=r.win;if(r.win>0)cashed++});
 $('fBets').textContent=n;$('fTot').textContent=cf(tot);$('fWon').textContent=cf(won);$('fProg').style.width=(n?cashed/n*100:0)+'%';
 if(topDirty){topDirty=false;$('feedTop').innerHTML=topWins.map(function(t){return '<div class="fr won'+(t.mine?' you':'')+'"><span class="pl"><i class="av" style="background:hsl('+hue(t.name)+',55%,42%)">'+t.name.charAt(0)+'</i><em>'+(t.mine?'You':t.name)+'</em></span><span class="am">'+cf(t.amount)+'</span><span class="mx">'+pill(t.mult)+'</span><span class="wn">'+cf(t.win)+'</span></div>'}).join('')||'<div class="empty">Big wins this session show here.</div>'}
}
function renderMine(){$('feedMine').innerHTML=myHist.map(function(h){return '<div class="fr'+(h.win>0?' won':' lost')+'"><span class="pl"><i class="av rd">#</i><em>Round '+h.round+'</em></span><span class="am">'+cf(h.stake)+'</span><span class="mx">'+(h.at?pill(h.at):'')+'</span><span class="wn">'+cf(h.win)+'</span></div>'}).join('')||'<div class="empty">Your bets will show here.</div>'}
document.querySelectorAll('.ftabs button').forEach(function(b){b.onclick=function(){document.querySelectorAll('.ftabs button').forEach(function(x){x.classList.toggle('on',x===b)});['All','Mine','Top'].forEach(function(n){$('feed'+n).classList.toggle('hide','feed'+n!==b.getAttribute('data-f'))})}});

/* ================= BET PANELS (left and right) ================= */
(function(){
 var host=$('slots');
 for(var i=0;i<NSL;i++){
  var d=document.createElement('div');d.className='bp';
  d.innerHTML=
   '<div class="amt"><button class="mn" aria-label="Less">&minus;</button><input class="a" type="number" min="1" step="1" inputmode="decimal" value="'+(i===0?10:5)+'" aria-label="Bet amount"><button class="pl" aria-label="More">+</button></div>'+
   '<div class="chips"><button data-v="1">1</button><button data-v="5">5</button><button data-v="10">10</button><button data-v="50">50</button></div>'+
   '<div class="bpb"><button class="sb">BET</button><button class="hb hide" title="Cash out half, keep half running" aria-label="Cash out half">&frac12;</button></div>'+
   '<div class="bpt"><label class="sw"><input type="checkbox" class="abt"><span></span>Auto bet</label><span class="acw"><label class="sw"><input type="checkbox" class="ack"><span></span>Cash out at</label><input class="ac" type="number" min="1.01" step="0.01" value="2.00" aria-label="Auto cash-out multiplier"></span></div>';
  host.appendChild(d);
  var o={el:d,a:d.querySelector('.a'),abt:d.querySelector('.abt'),ack:d.querySelector('.ack'),ac:d.querySelector('.ac'),b:d.querySelector('.sb'),hb:d.querySelector('.hb'),k:'',hv:null};
  (function(idx,o){
   o.b.onclick=function(){slotClick(idx)};o.hb.onclick=function(){if(state==='run')doCash(idx,.5)};
   d.querySelector('.mn').onclick=function(){if(!mine[idx])o.a.value=Math.max(1,(parseInt(o.a.value)||1)-1)};
   d.querySelector('.pl').onclick=function(){if(!mine[idx])o.a.value=(parseInt(o.a.value)||0)+1};
   d.querySelectorAll('.chips button').forEach(function(c){c.onclick=function(){if(!mine[idx])o.a.value=c.getAttribute('data-v')}});
   o.abt.onchange=function(){initAudio();if(o.abt.checked&&state==='bet'&&!mine[idx])placeSlot(idx,true);setMsg('Auto bet '+(o.abt.checked?'on':'off')+' for the '+(idx?'right':'left')+' panel.')};
  })(i,o);
  slots.push(o);
 }
})();
function amtOf(i){return Math.floor(parseFloat(slots[i].a.value)||0)}
function autoOf(i){var s=slots[i];return s.ack.checked?(parseFloat(s.ac.value)||0):0}
function placeSlot(i,quiet){if(state!=='bet'||mine[i])return Promise.resolve(false);var a=amtOf(i);
 if(!quiet)S.click();return B.placeBet(i,a,autoOf(i)).then(function(r){if(!r.ok){setMsg(r.error,'lose');if(quiet)slots[i].abt.checked=false;return false}return true})}
function doCash(i,f){var s=slots[i],b=mine[i];if(s.cashing||!b)return;s.cashing=true;s.cashAmt=(f<1&&b.live>=.02?Math.floor(b.live*50)/100:b.live)*m*myBonus();S.click();
 B.cashOut(i,f).then(function(r){s.cashing=false;if(!r.ok)setMsg(r.error,'lose')},function(){s.cashing=false})}
function slotClick(i){initAudio();if(state==='bet'){if(mine[i]){S.cancel();B.cancelBet(i).then(function(r){if(!r.ok)setMsg(r.error,'lose')})}else placeSlot(i)}else if(state==='run'&&mine[i]&&!mine[i].done)doCash(i,1)}
function autoPlace(){for(var i=0;i<NSL;i++)if(slots[i].abt.checked)placeSlot(i,true)}
document.addEventListener('keydown',function(e){if(e.code!=='Space')return;var t=e.target.tagName;if(t==='INPUT'||t==='SELECT'||t==='BUTTON'||t==='TEXTAREA')return;e.preventDefault();slotClick(0)});

/* ---------- Early KO bet: tap the card on the game screen (uses the left panel amount) ---------- */
function towToggle(){initAudio();if(state!=='bet')return;
 if(mySide){B.cancelSide().then(function(r){if(r.ok){S.cancel();setMsg('Early KO bet cancelled.')}});return}
 var a=amtOf(0);
 B.placeSide(a).then(function(r){if(!r.ok){setMsg(r.error,'lose');return}S.bell();setMsg('Early KO bet '+fmt(a)+': wins 1.84x if Kasongo is knocked out before 2.00x.')})}
var TB={x:-9999,y:-9999,w:0,h:0};
cv.addEventListener('click',function(e){if(state!=='bet')return;var r=cv.getBoundingClientRect(),x=(e.clientX-r.left)*W/r.width,y=(e.clientY-r.top)*H/r.height;if(x>=TB.x&&x<=TB.x+TB.w&&y>=TB.y&&y<=TB.y+TB.h)towToggle()});

/* ---------- results row, players toggle, rules ---------- */
$('histMore').onclick=function(){var on=!$('histAll').classList.toggle('hide');this.classList.toggle('on',on);this.setAttribute('aria-expanded',String(on))};
$('plToggle').onclick=function(){var on=!$('players').classList.toggle('hide');this.classList.toggle('on',on);this.setAttribute('aria-expanded',String(on))};
$('rulesBtn').onclick=function(){$('rules').classList.remove('hide')};$('rClose').onclick=function(){$('rules').classList.add('hide')};
$('rules').onclick=function(e){if(e.target===this)this.classList.add('hide')};
document.addEventListener('keydown',function(e){if(e.key==='Escape'){$('rules').classList.add('hide');$('fair').classList.add('hide')}});

/* ---------- presenter controls (demo backend only) ---------- */
var TOUR=[{cp:1.8,b:1},{cp:6.5,b:1},{cp:18,b:2},{cp:40,b:1},{cp:250,b:3},{cp:5000,b:1},{cp:100000,b:1}];
var D=B.demo;
if(!D||!CFG.presenter){var pc=$('presenter');if(pc)pc.remove();}
else{$('presenter').classList.remove('hide');
 var tourLabel=function(){$('tour').textContent=tour.on?'Stop demo tour':'Start demo tour';$('tour').className=tour.on?'red':'gold';
  var t=TOUR[tour.i-1];$('tourst').textContent=tour.on&&t?'Tour round '+tour.i+' of '+TOUR.length+': '+fx(t.cp)+'x'+(t.b>1?' with golden x'+t.b:''):'Plays 7 quick rounds: cruising, speeding, turbo + golden x2, nitro, legend zone + golden x3, 5,000x and the 100,000x max win.'};
 window.__tourLabel=tourLabel;tourLabel();
 var applySel=function(){var f=parseFloat($('dCP').value),bn=$('dBN').value;if(f>0||bn!=='r')D.force(f>0?f:null,bn!=='r'?parseInt(bn,10):null)};
 $('dCP').onchange=$('dBN').onchange=function(){if(state==='bet'&&!tour.on)applySel()};
 $('dSpd').onchange=function(){D.speed(parseFloat(this.value)||1)};
 $('skip').onclick=function(){initAudio();D.endBetting(0)};
 $('reset').onclick=function(){D.setBalance(1000);setMsg('Demo balance reset to 1,000.')};
 $('tour').onclick=function(){initAudio();if(tour.on){tour.on=false;tourLabel();return}tour.on=true;tour.i=0;$('dSpd').value='6';D.speed(6);if(state==='bet')demoRound();tourLabel()};
 document.querySelectorAll('.qs').forEach(function(b){b.onclick=function(){initAudio();var X=parseFloat(b.getAttribute('data-x'));
  if(state==='bet')quickRound(X);else if(state==='run')D.jump(X);else pend=X}});
 window.__applySel=applySel;
}
var QSPD=+((location.search.match(/[?&]qspd=([\d.]+)/)||[])[1])||8;
function quickRound(X){D.force(X,null);D.roundSpeed(QSPD);D.introScale(.55);D.endBetting(700);setMsg('Demo: this round will run to '+fx(X)+'x.')}
function demoRound(){ /* called when a betting window opens */
 if(!D||!CFG.presenter)return;D.introScale(1);
 if(tour.on){if(tour.i<TOUR.length){var t=TOUR[tour.i++];D.force(t.cp,t.b);D.introScale(.55);D.endBetting(3000)}else tour.on=false;window.__tourLabel();return}
 if(pend){var X=pend;pend=0;quickRound(X);return}
 window.__applySel();
}

/* ================= ROUND FLOW (driven by the backend) ================= */
function addHist(h){if(hist.some(function(x){return x.roundId===h.roundId}))return;hist.unshift(h);if(hist.length>50)hist.pop()}
function onEnter(ph,prev){
 if((ph==='betting'&&prev==='crashed')||(ph==='intro'&&prev==='betting'))startWipe();
 if(ph==='betting'){revealWiped=false;
  m=1;lastTier=0;off=0;lastSec=99;mile=0;dist=0;roundNet=null;maxed=false;bonusLanded=false;reelIdx=-1;fines=12+((rs.roundId*37)%80);
  obs=null;lun.t=0;zesa.t=0;jump.t=0;cjump.t=0;fxs.bub=null;gag.t=1.6;tickX=W;kas.lookT=0;ftReset();
  engine(false);
  demoRound();autoPlace();
 }else if(ph==='intro'){
  S.go();fxs.shake=5;
 }else if(ph==='running'){
  rt=0;off=bgo;S.go();ftReset();FSH.k='wide';FSH.t=0;FSH.next=3.5;cine('ROUND 1');
 }else if(ph==='crashed'){
  m=rs.crashPoint;maxed=rs.crashPoint>=(rs.maxMultiplier||MAXM);FT.cpush=FT.push;FT.cadv=FT.adv;if(maxed&&FT.cpush<60){FT.cpush=88;FT.cadv=92}FT.mx=0;FT.bnc=0;
  addHist({roundId:rs.roundId,crashPoint:rs.crashPoint,bonus:rs.bonus,hash:rs.hash,serverSeed:rs.serverSeed,clientSeed:rs.clientSeed,forced:rs.forced});
  var staked=0,ret=0,any=false;mine.forEach(function(b){if(!b)return;any=true;staked+=b.stake;ret+=b.win;myHist.unshift({round:rs.roundId,stake:b.stake,at:b.win>0?b.at:0,win:b.win})});
  if(mySide){any=true;staked+=mySide.amount;ret+=Math.max(0,mySide.result);myHist.unshift({round:rs.roundId,stake:mySide.amount,at:mySide.result>0?1.84:0,win:Math.max(0,mySide.result)})}
  myHist=myHist.slice(0,30);renderMine();
  roundNet=any?Math.round((ret-staked)*100)/100:null;
  feedOrder.forEach(function(k){var r=feedRows[k];if(r.st==='bet'){r.st='lost';updRow(r)}});sumDirty=true;
  engine(false);musicStop(0.25);voiceStop(0.25);
  if(maxed){S.whoosh();later(1750,S.bigwin);setTimeout(function(){burst(400,140,90,true)},1750)}
  else{S.whoosh();later(1500,S.stars);
   if(any&&ret===0)later(1400,S.lose)}
 }
}
function sync(){
 if(!rs||rs.phase==='waiting')return false;
 var now=B.now(),ph=rs.phase;
 if(ph!==lastPhase||rs.roundId!==lastRound){var pv=lastPhase;lastPhase=ph;lastRound=rs.roundId;onEnter(ph,pv)}
 if(ph==='intro'&&rs.bonus>1&&now>=rs.revealAt&&!revealWiped){revealWiped=true;startWipe()}
 bonusShown=rs.bonus>1&&(ph==='running'||ph==='crashed'||(ph==='intro'&&now>=rs.revealAt));
 if(ph==='betting'){state='bet';timer=Math.max(0,(rs.endsAt-now)/1000)}
 else if(ph==='intro'){state='alert';alertT=(now-rs.introAt)/1000}
 else if(ph==='running'){state='run';m=Math.min(rs.maxMultiplier||MAXM,Math.max(1,Math.exp(rs.growth*(rs.speed||1)*(now-rs.startedAt)/1000)))}
 else if(ph==='crashed'){state='crash';m=rs.crashPoint;crashT=(now-rs.crashedAt)/1000}
 return true;
}

/* ---- cosmetic chase events (never linked to the result) ---- */
function say(who){
 if(who==='k'){fxs.bub={w:'k',s:pick(kas.lookT>0?KL_LOOK:KL),t:2.1};S.yoh();kas.hop=.45}
 else{fxs.bub={w:'d',s:pick(tierOf(m)>=2?CL_HURT:CL_TOW),t:2.1};duck();S.bray()}
}
function lookBack(t){kas.lookT=Math.max(kas.lookT,t||1.1)}
function lunge(){if(lun.t>0)return;lun.t=.75;S.heart();fxs.shake=3;lookBack(1.3);var hp=headPos();sweat(hp[0]-30,hp[1]+20,6);0;later(450,function(){if(state==='run'){fxs.bub={w:'k',s:pick(KL_LOOK),t:1.8};S.yoh()}})}
function spawnObs(){obs={k:pick(['jab','hook','haymaker']),x:W+60,hk:0,hc:0};S.bray()}
function hitObs(){
 jump={t:.75,d:.75,h:22};kas.hop=0;FT.q=[];FT.cur=null;FT.ctr=1;FT.rest=.5}
var CL_HURT=["Ugh...","Stop... stop!","Who IS this guy?!","Ref! REF!","My jaw...","Not the face!"];
function doGag(){var tr=tierOf(m),r=Math.random(),pA=[.6,.5,.25,0][tr];
 if(r<pA&&!obs&&!FT.cur&&!FT.q.length)spawnObs();
 else if(r<pA+.22)say(Math.random()<.55?'k':'c');
}
function jumpY(j){if(j.t<=0)return 0;var p=1-j.t/j.d;return Math.sin(p*Math.PI)*j.h}
function runStep(dt){
 rt+=dt;off+=(260+Math.min(m,40)*15)*dt;
 var tr=tierOf(m);
 if(tr>lastTier){var jmp=tr-lastTier;lastTier=tr;
  if(jmp===1&&rt>1.2){obs=null;FT.cur=null;queueCombo(tr,FIN[tr],true)}else if(tr>=3)FT.ropes=true;
  kas.hop=.35}
 var nmi=mile;while(nmi<MILES.length&&m>=MILES[nmi])nmi++;if(nmi>mile){mile=nmi;var k=mile-1;fxs.mileS=MTXT[k];fxs.mileT=1.4;S.mile(k);kas.cheer=.5;if(MILES[k]>=10)burst(400,250,26+k*4,MILES[k]>=100);if(MILES[k]>=100)later(120,S.cheer)}
 var nd=dist;while(nd+1<DIST.length&&m>=DIST[nd+1][0])nd++;if(nd>dist){dist=nd;if(rt>.5)cine(DIST[nd][1])}
 gag.t-=dt;if(gag.t<=0){doGag();gag.t=1.8+Math.random()*2.6}
 if(lun.t>0)lun.t-=dt;if(jump.t>0)jump.t-=dt;if(cjump.t>0)cjump.t-=dt;if(zesa.t>0)zesa.t-=dt;
 if(obs){obs.x-=(420+Math.min(m,40)*6)*(tr>=2?.8:1)*dt;
  if(!obs.hk&&obs.x<395){obs.hk=1;hitObs()}
  if(obs.x<240)obs=null}
 if(cur&&cur.name==='chase'){cur.pos+=dt*cur.s.playbackRate.value;cur.s.playbackRate.setTargetAtTime(1+0.12*Math.min(1,Math.log(m)/Math.log(100)),AC.currentTime,0.4)}
 var rate=4.2+tr*.5+Math.min(m,40)*.01;gph+=dt*rate;var cyc=Math.floor(gph/3.2);if(cyc!==lastCy){lastCy=cyc;0}
 sa.dust-=dt;if(sa.dust<=0){if(tr>=3&&Math.random()<.5)sparks(GX-90,BOT-170,1);if(tr>=2&&Math.random()<.3){var hp=headPos();sweat(hp[0],hp[1]+20,1)}sa.dust=tr?.06:.1}
}

/* ================= DRAWING ================= */
function liveTag(){}
function ticker(){}
function ring(x,y,r,p,n){ctx.lineWidth=6;ctx.strokeStyle='rgba(255,255,255,.15)';ctx.beginPath();ctx.arc(x,y,r,0,6.3);ctx.stroke();ctx.strokeStyle=n<=3?GOLD:RED;ctx.beginPath();ctx.arc(x,y,r,-Math.PI/2,-Math.PI/2+6.283*p);ctx.stroke();tx(String(n),x,y+8,22,'#fff')}
/* golden round: slot reel lands on x2 / x3 before the chase */
function drawBonusIntro(t,len){
 drawCity(bgo,true);ctx.fillStyle='rgba(8,5,0,.72)';ctx.fillRect(0,0,W,H);
 ctx.save();ctx.translate(400,230);ctx.rotate(clk*.6);ctx.globalCompositeOperation='lighter';
 for(var i=0;i<14;i++){ctx.rotate(Math.PI/7);var g=ctx.createLinearGradient(0,0,0,-520);g.addColorStop(0,'rgba(255,200,61,.35)');g.addColorStop(1,'rgba(255,200,61,0)');ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-34,-520);ctx.lineTo(34,-520);ctx.fill()}
 ctx.restore();
 var ap=clamp(t/.35,0,1);ctx.save();ctx.translate(400,92);ctx.scale(.6+.4*ap,.6+.4*ap);ctx.globalAlpha=ap;tx('GOLDEN ROUND',0,0,52,GOLD);ctx.restore();
 var land=len*.62,q=clamp(t/land,0,1),N=22,pos=N*(1-Math.pow(1-q,3)),idx=Math.floor(pos),fr=pos-idx,bv=rs.bonus,other=bv===3?2:3;
 function sym(k){return ((N-k)%2===0?bv:other)}
 if(idx!==reelIdx){reelIdx=idx;if(q<1)S.reel()}
 if(q>=1&&!bonusLanded){bonusLanded=true;S.land();later(80,S.bonus);later(300,S.bigwin);burst(400,230,70,true);coinRain(40);fxs.shake=8}
 var bx=300,by=150,bw=200,bh=140,pulseS=bonusLanded?1+Math.max(0,.15-(t-land)*.4)*Math.sin((t-land)*30):1;
 ctx.save();ctx.translate(400,220);ctx.scale(pulseS,pulseS);ctx.translate(-400,-220);
 ctx.save();ctx.shadowColor=GOLD;ctx.shadowBlur=30;rr(bx-12,by-12,bw+24,bh+24,22,'#5a3a00');ctx.restore();
 rr(bx-6,by-6,bw+12,bh+12,18,GOLD);rr(bx,by,bw,bh,14,'#140d00');
 ctx.save();rrPath(bx,by,bw,bh,14);ctx.clip();
 for(var j=-1;j<=1;j++){var k=idx+j,y=by+bh/2+(j-fr)*bh*.9;if(k<0||k>N)continue;tx('x'+sym(k),400,y+28,82,k===N&&bonusLanded?'#fff3b0':GOLD,'center',6)}
 var gg=ctx.createLinearGradient(0,by,0,by+bh);gg.addColorStop(0,'rgba(20,13,0,.95)');gg.addColorStop(.3,'rgba(20,13,0,0)');gg.addColorStop(.7,'rgba(20,13,0,0)');gg.addColorStop(1,'rgba(20,13,0,.95)');ctx.fillStyle=gg;ctx.fillRect(bx,by,bw,bh);
 ctx.restore();ctx.restore();
 ctx.fillStyle=GOLD;ctx.beginPath();ctx.moveTo(bx-22,by+bh/2-12);ctx.lineTo(bx-8,by+bh/2);ctx.lineTo(bx-22,by+bh/2+12);ctx.fill();ctx.beginPath();ctx.moveTo(bx+bw+22,by+bh/2-12);ctx.lineTo(bx+bw+8,by+bh/2);ctx.lineTo(bx+bw+22,by+bh/2+12);ctx.fill();
 if(bonusLanded){var a2=clamp((t-land)/.3,0,1);ctx.globalAlpha=a2;tx('EVERY CASH-OUT x'+bv,400,350,34,'#fff');tx('this round only',400,378,15,'#ffe9a8','center',3);ctx.globalAlpha=1}
}
function bigText(gold){
 var s=fx(m)+'x',sz=s.length>11?46:s.length>9?54:s.length>7?62:70,p=pulse();
 if(p>0){ctx.fillStyle='rgba(255,255,255,'+(0.06*p).toFixed(3)+')';ctx.fillRect(0,0,W,H)}
 ctx.save();ctx.translate(340,112);var k=1+0.07*p;ctx.scale(k,k);tx(s,0,0,sz,lun.t>0?'#ff5a5f':m>=10?GOLD:'#fff');ctx.restore();
}
/* result screen: only the multiplier reached, big, with TOWED beneath it */
var jf={a:0,b:0},gRec=0,gBlk=0,koLand=false,koHit=false,gHurtT=0,strk=false,lastPe=0;
function easeO(u){u=clamp(u,0,1);return 1-Math.pow(1-u,3)}
function easeIO(u){u=clamp(u,0,1);return u<.5?4*u*u*u:1-Math.pow(-2*u+2,3)/2}
function jabPh(g){var L=3.2,u=(((g%L)+L)%L)/L;return u<.34?Math.sin(u/.34*Math.PI):0}
/* Kasongo's rhythm: lead jab, then more hands as the multiplier climbs */
function jabs(tr){
 var g=gph*(tr>=3?1.1:tr>=2?1.05:1),c=Math.floor(g/3.2),a=jabPh(g),b=tr>=2?jabPh(g+1.6):(c%3===2?jabPh(g+1.2):0);
 if(tr<2&&c%3===2)a=a*.3;return[a,b];
}
/* ---- fight director: combos, blocks vs clean hits, the Giant's pain and the ropes ---- */
var FT={q:[],cur:null,rest:.8,push:0,adv:0,ropes:false,stop:0,slo:0,snap:0,snapD:1,flare:null,ctr:0,cine:null,cpush:0,cadv:0,mx:0,bnc:0,rb:0};
var CMB=[
 [['jab'],['jab','jab'],['jab','jab','cross']],
 [['jab','cross'],['jab','jab','cross'],['jab','upper'],['jab','cross','jab']],
 [['jab','cross','hook'],['jab','jab','upper'],['cross','hook','cross'],['jab','cross','upper']],
 [['jab','cross','hook','cross'],['jab','jab','cross','hook','upper'],['hook','cross','hook','upper'],['jab','cross','jab','cross','hook']]];
var SDUR={jab:.34,cross:.42,hook:.46,upper:.52},REACH={jab:14,cross:26,hook:18,upper:16};
var FIN=[null,['jab','cross'],['jab','cross','hook'],['cross','hook','upper']];
function landP(tr,k){return tr===0?0:tr===1?(k==='jab'?.12:.55):tr===2?(k==='jab'?.45:.9):1}
function ftReset(){FT.q=[];FT.cur=null;FT.rest=.8;FT.push=0;FT.adv=0;FT.ropes=false;FT.stop=0;FT.slo=0;FT.snap=0;FT.flare=null;FT.ctr=0;FT.cine=null;FT.rb=0}
function queueCombo(tr,list,fin){var sp=tr>=3?.78:tr>=2?.88:1;FT.q=list.map(function(k,i){return{k:k,d:SDUR[k]*sp,p:0,hit:false,land:fin&&i===list.length-1?true:Math.random()<landP(tr,k),fin:!!fin&&i===list.length-1}});
 var R=[[.9,1.6],[.7,1.3],[.5,1],[.25,.6]][tr];FT.rest=R[0]+Math.random()*(R[1]-R[0])}
function strikeExt(p){return p<.36?easeO(p/.36):p<.52?1:1-easeIO((p-.52)/.48)}
function spray(x,y,n,col){for(var i=0;i<n;i++)fxs.parts.push({t:'drop',x:x,y:y,vx:60+Math.random()*220,vy:-(40+Math.random()*170),life:0,max:.5+Math.random()*.3})}
function strikeLands(c,tr){
 var gx=GX+FT.push;
 if(!c.land){S.block();gBlk=.24;gRec=.6;FT.flare={x:gx-104,y:BOT-208,r:15,t:.12,m:.12};sweatBurst(gx-96,BOT-212,2);return}
 var pw=c.fin?1.6:c.k==='jab'?.6:c.k==='upper'?1.3:1,hy=BOT-(c.k==='upper'?262:c.k==='hook'?250:244);
 S.hit(pw,tr);
 gHurtT=.26+.1*tr+(c.fin?.45:0);gRec=Math.max(gRec,.7+pw*.5);FT.snap=1;FT.snapD=c.k==='upper'?1.4:c.k==='hook'?1.1:.8;
 var fx0=FT.gh?FT.gh[0]-30:gx-80,fy0=FT.gh?FT.gh[1]+(c.k==='upper'?44:34):hy;FT.flare={x:fx0,y:fy0,r:16+11*pw+tr*3,t:.14+.05*pw,m:.14+.05*pw};
 spray(fx0+10,fy0+6,3+tr*2+(c.fin?6:0));
 if(!RM){CAM.kick=Math.max(CAM.kick,.3*pw);fxs.shake=Math.max(fxs.shake,1.2*pw)}
 if(tr>=3||FT.ropes)ringShake=Math.max(ringShake,2+pw);
 if(c.fin){FT.stop=.1;FT.slo=.45;if(!RM)fxs.flash=.12;CAM.kick=1;if(tr>=3)FT.ropes=true}
}
function fightStep(dt,tr,busy){
 if(!FT.cur){
  if(FT.q.length){FT.cur=FT.q.shift();if(FT.cur.k!=='jab')S.swish(FT.cur.k==='upper'?1.3:.8)}
  else if(!busy){FT.rest-=dt;if(FT.rest<=0){if(FT.ctr){FT.ctr=0;queueCombo(tr,tr>=1?pick([['cross','hook'],['upper'],['jab','upper']]):['jab','jab'],false);FT.q.forEach(function(q){if(tr>=1)q.land=true})}else queueCombo(tr,pick(CMB[tr]),false)}}
 }
 if(FT.cur){var c=FT.cur;c.p+=dt/c.d;if(!c.hit&&c.p>=.36){c.hit=true;strikeLands(c,tr)}if(c.p>=1)FT.cur=null}
 var pt=tr>=3&&FT.ropes?88:tr>=2?22:0,at=tr>=3&&FT.ropes?92:tr>=2?20:0;
 var pp=FT.push;FT.push+=(pt-FT.push)*(1-Math.exp(-dt*(pt>FT.push?3.2:1.5)));FT.adv+=(at-FT.adv)*(1-Math.exp(-dt*1.8));
 if(pt>=88&&pp<80&&FT.push>=80&&!FT.rb){FT.rb=1;ringShake=6;if(!RM)fxs.shake=4;S.thud()}
 FT.snap=Math.max(0,FT.snap-dt*3.2);
}
var RSUB={'ROUND 1':'FIGHT!','ROUND 2':'KASONGO STARTS LANDING','ROUND 3':'THE GIANT IS SLOWING','ROUND 4':'THE GIANT IS HURT','ROUND 5':'ON THE ROPES!','ROUND 6':'GOLDEN ROUND','FINAL ROUND':'ONE PUNCH FROM GLORY'};
function cine(a){FT.cine={a:a,b:RSUB[a]||'',t:0};S.bell()}
/* round card: letterbox, light streak, title band */
function drawCine(){
 var c=FT.cine;if(!c||state!=='run')return;c.t+=ndt;var t=c.t,D=1.9;if(t>D){FT.cine=null;return}
 var a=Math.min(easeO(t/.22),1-easeIO(clamp((t-(D-.4))/.4,0,1)));
 var bh=26*a;ctx.fillStyle='#000';ctx.fillRect(0,0,W,bh);ctx.fillRect(0,H-bh,W,bh);
 var bw=W*easeO(t/.32),y0=196,hh=58;ctx.save();ctx.globalAlpha=a;
 var g=ctx.createLinearGradient(400-bw/2,0,400+bw/2,0);g.addColorStop(0,'rgba(6,4,10,0)');g.addColorStop(.18,'rgba(6,4,10,.82)');g.addColorStop(.82,'rgba(6,4,10,.82)');g.addColorStop(1,'rgba(6,4,10,0)');
 ctx.fillStyle=g;ctx.fillRect(400-bw/2,y0,bw,hh);ctx.fillStyle=m>=100?GOLD:RED;ctx.fillRect(400-bw*.36,y0,bw*.72,2);ctx.fillRect(400-bw*.36,y0+hh-2,bw*.72,2);
 var sl=(1-easeO(t/.35))*60;tx(c.a,400+sl,y0+34,34,'#fff','center',0);ctx.globalAlpha=a*clamp((t-.15)/.2,0,1);tx(c.b,400-sl*.6,y0+51,12,m>=100?GOLD:'#ffd447','center',0);ctx.restore();
 if(t<.75&&!RM){var sx=-260+(t/.75)*(W+520);ctx.save();ctx.globalCompositeOperation='lighter';ctx.transform(1,0,-.45,1,0,0);var lg=ctx.createLinearGradient(sx+90-120,0,sx+90+120,0);lg.addColorStop(0,'rgba(255,255,255,0)');lg.addColorStop(.5,'rgba(255,236,200,.38)');lg.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=lg;ctx.fillRect(sx+90-120,y0-30,240,hh+60);ctx.restore()}
}
function w2s(x,y){var z=CAM.z+(RM?0:CAM.kick*.03);return[(x-400-CAM.x)*z+400,(y-250-CAM.y)*z+250]}
function kBob(tr){var b=-Math.abs(Math.sin(clk*(3.4+tr*.25)))*(3+tr*.4);if(kas.hop>0)b-=Math.sin(Math.min(1,kas.hop/.45)*Math.PI)*14;return b}
/* ---------- betting: fighters in their corners, camera slowly dollies ---------- */
/* ================= BRANDING + CAMERA DIRECTOR (betting shots, ring card girl, fight cuts) ================= */
var BR=window.KF_BRAND||{},BIM={},BB=[];
function bimg(src){var i=new Image();i.src=src+(src.indexOf('?')<0?'?v='+ASSET_V:'');return i}
['mark','markDark','wordmark'].forEach(function(k){if(BR[k])BIM[k]=bimg(BR[k])});
(BR.billboards||[]).forEach(function(s){BB.push(bimg(s))});
function bok(i){return!!(i&&i.complete&&i.naturalWidth>0)}
/* affine-mapped triangle; quadImg draws an image into any 4-point quad (TL,TR,BR,BL) via a subdivided mesh */
function solve3(x0,y0,x1,y1,x2,y2,r0,r1,r2){var D=x0*(y1-y2)+x1*(y2-y0)+x2*(y0-y1);if(!D)return null;
 return[(r0*(y1-y2)+r1*(y2-y0)+r2*(y0-y1))/D,(r0*(x2-x1)+r1*(x0-x2)+r2*(x1-x0))/D,(r0*(x1*y2-x2*y1)+r1*(x2*y0-x0*y2)+r2*(x0*y1-x1*y0))/D]}
function tri(g,img,s0,s1,s2,p0,p1,p2){
 var A=solve3(s0[0],s0[1],s1[0],s1[1],s2[0],s2[1],p0[0],p1[0],p2[0]),Bv=solve3(s0[0],s0[1],s1[0],s1[1],s2[0],s2[1],p0[1],p1[1],p2[1]);if(!A||!Bv)return;
 var cx=(p0[0]+p1[0]+p2[0])/3,cy=(p0[1]+p1[1]+p2[1])/3;function e(p){var dx=p[0]-cx,dy=p[1]-cy,l=Math.hypot(dx,dy)||1;return[p[0]+dx/l*.8,p[1]+dy/l*.8]}
 var a=e(p0),b=e(p1),c=e(p2);g.save();g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.lineTo(c[0],c[1]);g.closePath();g.clip();
 g.transform(A[0],Bv[0],A[1],Bv[1],A[2],Bv[2]);g.drawImage(img,0,0);g.restore()}
function qpt(q,u,v){return[(q[0][0]*(1-u)+q[1][0]*u)*(1-v)+(q[3][0]*(1-u)+q[2][0]*u)*v,(q[0][1]*(1-u)+q[1][1]*u)*(1-v)+(q[3][1]*(1-u)+q[2][1]*u)*v]}
function subQ(q,u0,v0,u1,v1){return[qpt(q,u0,v0),qpt(q,u1,v0),qpt(q,u1,v1),qpt(q,u0,v1)]}
function quadImg(g,img,q,N){var Wi=img.naturalWidth||img.width,Hi=img.naturalHeight||img.height;N=N||5;
 for(var i=0;i<N;i++)for(var j=0;j<N;j++){var u0=i/N,u1=(i+1)/N,v0=j/N,v1=(j+1)/N,a=qpt(q,u0,v0),b=qpt(q,u1,v0),c=qpt(q,u1,v1),d=qpt(q,u0,v1);
  tri(g,img,[u0*Wi,v0*Hi],[u1*Wi,v0*Hi],[u1*Wi,v1*Hi],a,b,c);tri(g,img,[u0*Wi,v0*Hi],[u1*Wi,v1*Hi],[u0*Wi,v1*Hi],a,c,d)}}
/* fit a logo with its own aspect inside a quad (centred) */
function quadLogo(g,img,q,fill,a){if(!bok(img))return;var ar=img.naturalWidth/img.naturalHeight,w=Math.hypot(q[1][0]-q[0][0],q[1][1]-q[0][1]),h=Math.hypot(q[3][0]-q[0][0],q[3][1]-q[0][1]),fw=fill||1,fu,fv;
 if(w/h>ar){fv=fw;fu=fw*ar*h/w}else{fu=fw;fv=fw*w/ar/h}g.save();g.globalAlpha=a==null?1:a;quadImg(g,img,subQ(q,.5-fu/2,.5-fv/2,.5+fu/2,.5+fv/2),6);g.restore()}
/* plates: three arena angles (1344x756) with BezBets branding printed onto them */
var PL={},PLQ={
 wide:{mat:[[448,529],[676,482],[905,527],[678,598]],apL:[[440,538],[676,606],[676,676],[440,604]],apR:[[684,606],[918,538],[918,604],[684,676]],
  jl:[[521,157],[659,124],[666,262],[527,265]],jr:[[701,124],[834,155],[827,266],[690,262]],tick:[[562,273],[795,273],[795,292],[562,292]]},
 top:{mat:[[442,162],[903,162],[903,594],[442,594]]},
 corner:{pad:[[297,152],[452,190],[440,514],[212,496]],mat:[[540,636],[1070,632],[1150,716],[470,722]]}};
function buildPlate(k){var src=IM['plate_'+k];if(!ok('plate_'+k)||!bok(BIM.mark)||!bok(BIM.wordmark)||!bok(BIM.markDark))return null;
 var c=document.createElement('canvas');c.width=1344;c.height=756;var g=c.getContext('2d');g.drawImage(src,0,0,1344,756);var Q=PLQ[k];
 if(k==='wide'){g.globalCompositeOperation='source-over';quadLogo(g,BIM.mark,subQ(Q.mat,.2,.2,.8,.8),1,.82);quadLogo(g,BIM.wordmark,Q.apL,.8,.92);quadLogo(g,BIM.wordmark,Q.apR,.8,.92)}
 else if(k==='top'){var cx=672.5,cy=378;quadLogo(g,BIM.mark,[[cx-130,cy-130],[cx+130,cy-130],[cx+130,cy+130],[cx-130,cy+130]],1,.85);
  quadLogo(g,BIM.wordmark,[[cx-150,198],[cx+150,198],[cx+150,252],[cx-150,252]],1,.75);
  g.save();g.translate(cx,546);g.rotate(Math.PI);quadLogo(g,BIM.wordmark,[[-150,-27],[150,-27],[150,27],[-150,27]],1,.75);g.restore()}
 else if(k==='corner'){quadLogo(g,BIM.markDark,subQ(Q.pad,.08,.12,.92,.88),.95,.95);quadLogo(g,BIM.wordmark,Q.mat,.85,.8)}
 return c}
function plate(k){if(!PL[k])PL[k]=buildPlate(k);return PL[k]}
/* jumbotron / screen content: billboards from brand.js, the next round, the multiplier */
var SCRC=null;function scrCanvas(){if(!SCRC){SCRC=document.createElement('canvas');SCRC.width=400;SCRC.height=240}return SCRC}
function bbAt(t){if(!BB.length)return null;var n=BB.length,i=Math.floor(t/(BR.billboardSeconds||6));for(var k=0;k<n;k++){var im=BB[((i+k)%n+n)%n];if(bok(im))return im}return null}
function drawRoundCard(g,w,h,dark){var rid=rs&&rs.roundId!=null?rs.roundId:'';g.fillStyle=dark?'#0b0b12':'#fff';g.fillRect(0,0,w,h);
 var gr=g.createLinearGradient(0,0,w,0);gr.addColorStop(0,'#ed1c24');gr.addColorStop(1,'#8c0a10');g.fillStyle=gr;g.fillRect(0,0,w,h*.24);
 g.fillStyle='#fff';g.font='900 '+Math.round(h*.13)+'px '+FONT;g.textAlign='center';g.textBaseline='middle';g.fillText(state==='bet'?'NEXT FIGHT':'NOW FIGHTING',w/2,h*.125);
 g.fillStyle=dark?'#fff':'#111';g.font='900 '+Math.round(h*.16)+'px '+FONT;g.fillText('ROUND',w/2,h*.4);
 var s=String(rid);g.fillStyle='#ed1c24';g.font='900 '+Math.round(h*(s.length>6?.24:.32))+'px '+FONT;g.fillText(s,w/2,h*.66);
 g.fillStyle=dark?'rgba(255,255,255,.7)':'#555';g.font='800 '+Math.round(h*.08)+'px '+FONT;g.fillText(BR.site||'BEZBETS.CO.ZW',w/2,h*.9);g.textBaseline='alphabetic'}
function jumboFace(which){var c=scrCanvas(),g=c.getContext('2d');g.save();
 if(which===1){if(state==='run'&&m>=1.2){g.fillStyle='#0b0b12';g.fillRect(0,0,400,240);g.fillStyle='#ffc83d';g.font='900 72px '+FONT;g.textAlign='center';g.fillText(fx(m)+'x',200,140);g.fillStyle='#fff';g.font='900 24px '+FONT;g.fillText('KASONGO IS STILL UP!',200,190)}else drawRoundCard(g,400,240,true)}
 else{var im=bbAt(clk);if(im)g.drawImage(im,0,0,400,240);else{g.fillStyle='#111';g.fillRect(0,0,400,240)}}
 g.fillStyle='rgba(0,0,0,.08)';for(var y=0;y<240;y+=3)g.fillRect(0,y,400,1);g.restore();return c}
/* draw a plate shot filling the screen; mv(u) gives {s,x,y,r} camera move */
function shotPlate(k,u,mv){var c=plate(k);if(!c){ctx.fillStyle='#05040a';ctx.fillRect(0,0,W,H);return}
 var p=mv(u),s=W/1344*p.s;ctx.save();ctx.translate(400+p.x,225+p.y);if(p.r)ctx.rotate(p.r);ctx.scale(s,s);ctx.translate(-672,-378);ctx.drawImage(c,0,0);
 if(k==='wide'){var Q=PLQ.wide;ctx.globalAlpha=.93;quadImg(ctx,jumboFace(0),Q.jl,4);quadImg(ctx,jumboFace(1),Q.jr,4);ctx.globalAlpha=1;
  /* ticker */ctx.save();ctx.beginPath();ctx.rect(562,273,233,19);ctx.clip();ctx.fillStyle='#0b0b12';ctx.fillRect(562,273,233,19);ctx.fillStyle='#ffc83d';ctx.font='900 13px '+FONT;ctx.textAlign='left';
  var tt=(BR.site||'BEZBETS.CO.ZW')+'   ·   KASONGO FIGHT NIGHT   ·   WIN UP TO 100,000x   ·   ',tw=ctx.measureText(tt).width,x0=795-((clk*40)%tw);ctx.fillText(tt+tt+tt,x0-tw,287);ctx.restore();
  /* spotlight flicker */if(!RM){ctx.globalCompositeOperation='lighter';ctx.fillStyle='rgba(255,240,220,'+(.04+.03*Math.sin(clk*9)).toFixed(3)+')';ctx.beginPath();ctx.ellipse(676,540,260,70,0,0,7);ctx.fill()}}
 ctx.restore()}
/* ---- ring card girl ---- */
var RGS=232/574;
function rgDraw(n,x,by,s){if(!ok(n))return null;var im=IM[n],w=im.naturalWidth*s,h=im.naturalHeight*s;ctx.drawImage(im,x-w/2,by-h,w,h);return{x:x-w/2,y:by-h,s:s}}
var CARDC=null;function cardCanvas(){if(!CARDC){CARDC=document.createElement('canvas');CARDC.width=360;CARDC.height=260}var g=CARDC.getContext('2d');g.clearRect(0,0,360,260);
 var rid=rs&&rs.roundId!=null?String(rs.roundId):'';g.textAlign='center';g.fillStyle='#ed1c24';g.font='900 44px '+FONT;g.fillText('ROUND',180,70);
 g.fillStyle='#111';g.font='900 '+(rid.length>6?92:rid.length>4?118:140)+'px '+FONT;g.fillText(rid,180,196);if(bok(BIM.markDark))g.drawImage(BIM.markDark,158,212,44,44);return CARDC}
function drawGirl(s,x0){ /* s: seconds into her walk-on; returns head point */
 var walkT=1.5,x=x0+Math.min(1,s/walkT)*(400-x0),by=BOT+6,r;
 if(s<walkT){var bob=-Math.abs(Math.sin(s*7.5))*3;shadow(x,BOT,40,.35);r=rgDraw('rg_walk',x,by+bob,RGS)}
 else if(s<walkT+1.9){shadow(400,BOT,36,.35);var lift=Math.min(1,(s-walkT)/.25);r=rgDraw('rg_card',400,by+(1-lift)*6,RGS);
  if(r){var Q=[[18,2],[186,6],[197,130],[29,133]].map(function(p){return[r.x+p[0]*r.s,r.y+p[1]*r.s]});quadImg(ctx,cardCanvas(),subQ(Q,.06,.1,.94,.92),3);
   if(!RM&&s-walkT<.35){ctx.save();ctx.globalCompositeOperation='lighter';ctx.globalAlpha=1-(s-walkT)/.35;var c=qpt(Q,.5,.5),gg=ctx.createRadialGradient(c[0],c[1],0,c[0],c[1],60);gg.addColorStop(0,'rgba(255,255,255,.8)');gg.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=gg;ctx.fillRect(c[0]-60,c[1]-60,120,120);ctx.restore()}}}
 else{shadow(400,BOT,36,.35);r=rgDraw('rg_wave',400,by,RGS)}
 return{x:x,s:s}}
/* broadcast lower third: NEXT FIGHT  ROUND #### */
function lowerThird(t){if(t<0)return;var a=easeO(t/.35),rid=rs&&rs.roundId!=null?String(rs.roundId):'';ctx.save();var x=40-(1-a)*360,y=356;
 ctx.fillStyle='rgba(8,6,14,.88)';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+330,y);ctx.lineTo(x+310,y+56);ctx.lineTo(x,y+56);ctx.fill();
 ctx.fillStyle=RED;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+118,y);ctx.lineTo(x+98,y+56);ctx.lineTo(x,y+56);ctx.fill();
 tx('NEXT',x+50,y+25,14,'#fff','center',0);tx('FIGHT',x+50,y+44,14,'#fff','center',0);
 tx('ROUND',x+128,y+22,12,'#ffc83d','left',0);tx(rid,x+128,y+48,26,'#fff','left',0);
 ctx.globalAlpha=a;if(bok(BIM.mark))ctx.drawImage(BIM.mark,x+262,y+8,40,40);ctx.restore()}
/* ---- betting-phase shot list: a different running order every round ---- */
var DIR={rid:null,list:[]};
function shuffle(a,rnd){for(var i=a.length-1;i>0;i--){var j=Math.floor(rnd()*(i+1)),t=a[i];a[i]=a[j];a[j]=t}return a}
function planBet(){var rnd=rng(((rs&&rs.roundId)||1)*7919+13),est=shuffle(['wide','top','corner'],rnd);
 DIR.list=[{k:est[0],d:2.1,v:rnd()},{k:'girl',d:3.9,v:rnd()},{k:rnd()<.55?'face':est[1],d:99,v:rnd()}];DIR.rid=rs&&rs.roundId;DIR.cur=-1}
var MOVES={
 wide:function(v){return function(u){return{s:1.02+u*.1,x:(v-.5)*30*(1-u),y:-10+u*12}}},
 top:function(v){var d=v<.5?1:-1;return function(u){return{s:1.16-u*.05,x:0,y:-14,r:d*(-.07+u*.14)}}},
 corner:function(v){return function(u){return{s:1.04+u*.08,x:30-u*60,y:6-u*10}}}};
function cutFlash(){if(RM)return;fxs.flash=Math.max(fxs.flash,.22);S.swish(.7)}
function drawBet(){
 if(DIR.rid!==(rs&&rs.roundId))planBet();
 var el=rs.bettingAt?(B.now()-rs.bettingAt)/1000:9,acc=0,i=0;
 for(;i<DIR.list.length-1;i++){if(el<acc+DIR.list[i].d)break;acc+=DIR.list[i].d}
 var sh=DIR.list[i],st=el-acc;if(i!==DIR.cur){if(DIR.cur!==-1)cutFlash();DIR.cur=i;CAM.snap=1}
 if(sh.k==='wide'||sh.k==='top'||sh.k==='corner'){shotPlate(sh.k,clamp(st/sh.d,0,1),MOVES[sh.k](sh.v));
  var q=clamp(st/.4,0,1);ctx.save();ctx.globalAlpha=q;var ty=sh.k==='wide'?250:sh.k==='top'?412:120,tX=sh.k==='wide'?36:400,al=sh.k==='wide'?'left':'center';tx('KASONGO FIGHT NIGHT',tX,ty,sh.k==='wide'?26:30,'#fff',al);tx(sh.k==='top'?'LIVE FROM THE BEZBETS ARENA':sh.k==='corner'?'THE BELL IS ABOUT TO RING':'TONIGHT: KASONGO vs THE GIANT',tX,ty+22,13,'#ffc83d',al,3);ctx.restore()}
 else if(sh.k==='girl'){
  var gx=st<1.5?-70+Math.min(1,st/1.5)*470:400;camAim(gx-400+20,-34,1.28);if(CAM.snap){CAM.x=CAM.tx;CAM.y=CAM.ty;CAM.z=CAM.tz;CAM.snap=0}
  sceneBegin(false);drawG(GX+70,BOT,{bob:Math.sin(clk*2.2)*2,tx:Math.sin(clk*1.4)*3});var ki=drawK(DX-70,BOT,{bob:-Math.abs(Math.sin(clk*3.2))*3});kInfo=ki;
  drawGirl(st,-70);sceneEnd(false);lowerThird(st-1.55)}
 else{ /* face-off close-ups, Kasongo then the Giant */
  var kc=st<1.6||st>3.6;if(sh.lastK!==kc){if(sh.lastK!=null)cutFlash();sh.lastK=kc;CAM.snap=1}
  if(kc)camAim(DX-400+30,-46,1.42);else camAim(GX-400-20,-70,1.3);if(CAM.snap){CAM.x=CAM.tx;CAM.y=CAM.ty;CAM.z=CAM.tz;CAM.snap=0}
  sceneBegin(false);drawRef(430,BOT-30,.8,{});
  var gi=drawG(GX,BOT,{bob:Math.sin(clk*2.2)*2,roar:!kc&&Math.sin(clk*1.3)>.2?1:0,tx:Math.sin(clk*1.4)*3});
  var ki2=drawK(DX,BOT,{bob:-Math.abs(Math.sin(clk*3.2))*3,jab:kc&&Math.max(0,Math.sin(clk*2.6))>.9?.6:0});kInfo=ki2;sceneEnd(false);
  var gl=Math.floor(clk/2.8)%LINES_BET.length;if(kc){var hp=w2s(ki2.hx,ki2.hy);bubble(hp[0],Math.max(70,hp[1]-6),LINES_BET[gl],'#fff')}
  else{var hg=w2s(gi.hx,gi.hy);bubble(hg[0],Math.max(70,hg[1]),pick2(CL_TOW,gl),'#ffe9bf')}
  tx(kc?'KASONGO':'THE GIANT',kc?140:660,410,30,kc?'#fff':'#ffc83d');tx(kc?'"THE BOUNCER" · 1.62 m':'UNBEATEN · 2.31 m',kc?140:660,430,12,'#fff','center',3)}
 var t=Math.ceil(timer);rr(236,14,328,30,15,'rgba(10,8,18,.78)');tx('PLACE YOUR BETS  ·  THE BELL RINGS IN '+t+'s',400,35,14,'#fff','center',0);
 ring(W-44,44,24,clamp(timer/((rs.endsAt-(rs.bettingAt||rs.endsAt-8000))/1000||8),0,1),t);
}
function pick2(a,i){return a[((i%a.length)+a.length)%a.length]}
/* ---- fight-phase camera cuts ---- */
var FSH={k:'wide',t:0,next:3.5};
function fightShot(tr,c,busy){
 FSH.t+=ndt;var can=!busy&&!FT.cine&&FT.stop<=0&&FT.slo<=0&&rt>2;
 if(busy&&(FSH.k==='kc'||FSH.k==='gc')){FSH.k='two';FSH.t=0;FSH.next=2.5;CAM.snap=1;cutFlash()}
 else if(can&&FSH.t>FSH.next){var opts=[['wide',3],['two',3],['kc',c?3:1.5],['gc',tr>=1?3:1],['low',2]].filter(function(o){return o[0]!==FSH.k}),sum=0;opts.forEach(function(o){sum+=o[1]});
  var r=Math.random()*sum;for(var i=0;i<opts.length;i++){r-=opts[i][1];if(r<=0){FSH.k=opts[i][0];break}}FSH.t=0;FSH.next=2.6+Math.random()*2.4;CAM.snap=1;cutFlash()}
 var kx=DX+FT.adv,gx=GX+FT.push;
 switch(FSH.k){case'two':return[(kx+gx)/2-400+20,-18,1.2];case'kc':return[kx-400+50,-48,1.45];case'gc':return[gx-400-40,-62,1.36];case'low':return[(kx+gx)/2-400,22,1.14];default:return null}
}
/* ---------- intro: camera pushes in, title cards, bell ---------- */
function drawReveal(t,RT){
 var p=clamp(t/RT,0,1),out=clamp((t-(RT-.5))/.5,0,1),oe=out*out*(3-2*out);
 camAim(0,-10+p*6,1.16-p*.14);
 sceneBegin(false);
 var roar=p>.12&&p<.5?1:0,fight=p>.74;
 drawRef(430,BOT-30,.8,{pose:p>.6&&p<.78?'r_stop':'r_stand'});
 drawG(GX,BOT,{bob:roar?-Math.abs(Math.sin(clk*8))*3:Math.sin(clk*3)*2,roar:roar,tx:-p*8});
 var ki=drawK(DX,BOT,{bob:-Math.abs(Math.sin(clk*6))*4,jab:p>.3&&p<.6&&Math.sin(clk*7)>.7?.6:0});kInfo=ki;
 sceneEnd(false);
 ctx.fillStyle='rgba(6,2,14,'+(.28*(1-oe)).toFixed(3)+')';ctx.fillRect(0,0,W,H);
 if(t>.2){var q=clamp((t-.2)/.25,0,1)*(1-oe);ctx.save();ctx.translate(300,104);ctx.scale(1+(1-q)*.6,1+(1-q)*.6);ctx.globalAlpha=q;tx(p<.5?'KASONGO vs THE GIANT':p<.74?'ROUND 1':'',0,0,30,'#fff');ctx.restore()}
 if(fight){ctx.globalAlpha=1-oe;ctx.save();ctx.translate(310,156);var fs=1+(p-.74)*1.2;ctx.scale(fs,fs);tx('FIGHT!',0,0,56,'#ff3b42');ctx.restore();ctx.globalAlpha=1}
}
function drawObs(){}
/* ---------- the fight ---------- */
function drawRun(){
 var tr=tierOf(m),gold=m>=100,t=clk;
 /* fight clock: hit-stop and slow motion on the big shots */
 var fdt=FT.stop>0?0:FT.slo>0?ndt*.35:ndt;if(FT.stop>0)FT.stop-=ndt;else if(FT.slo>0)FT.slo-=ndt;
 var dk=clamp(jumpY(jump)/22*1.7,0,1);
 /* the Giant's attack: wind-up (telegraph) -> fast strike that Kasongo slips under -> recover. It never lands in the fight. */
 var pe=0,phase=0;
 if(obs){var q=(obs.x-300)/560;
  if(q>.17){pe=-easeO((1-q)/.83);phase=1}
  else if(q>=0){pe=.15+easeO((.17-q)/.17)*.85;phase=2}
  else{pe=clamp(1+q/.107,0,1);phase=3}}
 if(phase===2&&!strk){strk=true;S.whoosh();CAM.kick=Math.max(CAM.kick,.5)}if(phase!==2)strk=false;
 fightStep(fdt,tr,!!obs);
 gRec=Math.max(0,gRec-fdt*4);gBlk=Math.max(0,gBlk-fdt);gHurtT=Math.max(0,gHurtT-fdt);
 /* Kasongo's current strike */
 var c=FT.cur,ex=c?strikeExt(c.p):0,kj=0,ku=0,krot=0,reach=0;
 if(c){reach=ex*REACH[c.k];if(c.k==='upper')ku=ex;else kj=Math.max(.45,ex)*(ex>.05?1:0);if(c.k==='hook')krot=-.07*ex}
 /* camera: drifts, leans into combos, tightens with the multiplier, follows the Giant to the ropes */
 var ca=c?.6:0,fs=fightShot(tr,c,!!obs);
 if(fs)camAim(fs[0]+Math.sin(t*.4)*4,fs[1],fs[2]+(FT.slo>0?.05:0));else camAim(Math.sin(t*.35)*8+FT.push*.35+(phase===1?-6:0)+ca*6,-4-ca*3,1.02+Math.min(.08,tr*.02)+(phase===1?.025:0)+ca*.015+(FT.slo>0?.05:0));
 if(CAM.snap){CAM.x=CAM.tx;CAM.y=CAM.ty;CAM.z=CAM.tz;CAM.snap=0}
 sceneBegin(gold);
 drawRef(440+Math.sin(clk*.5)*30+FT.push*.3,BOT-30,.8,{flip:Math.cos(clk*.5)<0});
 /* the Giant: guard -> dented -> hurting -> on the ropes */
 var hurtIdle=tr>=3?(Math.sin(t*1.3)>-.2):tr>=2?Math.sin(t*.9)>.75:false;
 var gb=tr>=2?Math.sin(t*(2.4-tr*.35))*(2+tr):Math.sin(t*2.4)*2;
 var glean=(FT.snap>0?FT.snap*.09*FT.snapD:0)+(tr>=3?.05+Math.sin(t*1.1)*.025:tr>=2?.02:0);
 var go={bob:gb,tx:Math.sin(t*1.5)*(tr>=3?5:3)+gRec*8+FT.push,pe:phase?pe:0,
  block:!phase&&(gBlk>0||(tr>=3&&!hurtIdle&&gHurtT<=0)),hurt:!phase&&(gHurtT>0||hurtIdle),
  roar:fxs.bub&&fxs.bub.w==='d'&&fxs.bub.t>1.5&&!phase&&tr<2?1:0,lean:phase>=2&&pe>.55?-.13:glean};
 var gi=drawG(GX,BOT,go);if(gi)FT.gh=[gi.hx,gi.hy];
 var kx=DX+FT.adv+Math.sin(t*1.9)*(c?1:4)+reach;
 var ki=drawK(kx,BOT,{bob:kBob(tr)-(ku*8),jab:kj,uc:ku,duck:dk,rot:krot});kInfo=ki;
 drawParts('dust');drawParts('fx');
 var f=FT.flare;if(f){f.t-=ndt;if(f.t<=0)FT.flare=null;else impactFlare(f.x,f.y,f.r*(.7+.3*f.t/f.m),f.t/f.m)}
 sceneEnd(gold);
 if(FT.slo>0&&!RM){ctx.fillStyle='rgba(0,0,0,'+(.18*Math.min(1,FT.slo/.2)).toFixed(3)+')';ctx.fillRect(0,0,W,H)}
 if(fxs.bub){var hp=fxs.bub.w==='k'?w2s(ki.hx,ki.hy):w2s(gi.hx,gi.hy);bubble(hp[0],Math.max(60,hp[1]-6),fxs.bub.s,fxs.bub.w==='k'?'#fff':'#ffe9bf')}
 bigText(gold);
 drawCine();
}
/* ---------- knockout: strike, hit-stop, slow motion, fly, count ---------- */
function koTime(t){return t<.16?t:t<.30?.16:t<1.0?.16+(t-.30)*.4:.44+(t-1.0)*1.1}
function drawThrown(){
 var t=crashT,cp=rs.crashPoint,by=BOT,HT=.16,tv=koTime(t);
 if(t<.05){koLand=false;koHit=false}
 if(t>=HT&&!koHit){koHit=true;if(t<HT+.5){S.bigpunch();fxs.shake=6;fxs.flash=.25;CAM.kick=1}}
 /* Kasongo path */
 var KX=DX+FT.cadv,GXo=GX+FT.cpush*(1-easeO(clamp(t/HT,0,1)));
 var u=clamp((tv-HT)/1.0,0,1),e=1-Math.pow(1-u,2.2),px=KX+6-e*(KX-190),py=(by-120)+e*80-Math.sin(u*Math.PI)*90,lying=u>=1;
 /* camera: snap in on the impact, then follow him across the ring */
 if(t<HT)camAim(-30,-20,1.08);else if(t<.30){camAim(KX+40-400,by-200-250+60,1.32);CAM.fast=true}else if(!lying)camAim((px-400)*.6,-10,1.18-(t-.3)*.08);else camAim(-60,-6,1.06);
 sceneBegin(false);
 var cnt=t>1.95?Math.min(10,Math.floor((t-1.95)/.9)+1):0,rx=t>1.7?Math.min(1,(t-1.7)/.6):0,rfx=470-rx*180;
 drawRef(rfx,BOT-30,.8,{count:cnt>0,flip:cnt>0});
 var pe=tv<HT?.15+easeO(tv/HT)*.85:tv<.5?1:Math.max(0,1-(tv-.5)/.25),win=t>1.4?1:0;
 var gi=drawG(GXo,by,{bob:win?-Math.abs(Math.sin(t*6))*8:0,tx:tv<HT?-10:4,pe:win?0:pe,win:win,lean:!win&&pe>.55?-.36*Math.min(1,pe):0});
 var ki;
 if(tv<HT)ki=drawK(KX,by,{bob:-2});
 else if(tv<.42){ki=drawK(KX-(tv-HT)*120,by,{pose:'k_hit'})}
 else if(!lying){spr('k_fly',px,py,KS,{mid:1,rot:-u*.5});shadow(px,by,60*(1-Math.sin(u*Math.PI)*.5),.4);ki={hx:px,hy:py-80}}
 else{shadow(190,by,100,.5);spr('k_ko',190,by+4,KS,{flip:true});ki={hx:150,hy:by-90};if(!koLand){koLand=true;dustBurst(190,by-4,10,1.4);ringShake=4;fxs.shake=4;S.thud()}}
 if(t>=HT&&t<.55)impactFlare(KX+30,by-185,70*(1-(t-HT)/.39)+20,1-(t-HT)/.39);
 if(lying)koStars(130,by-60,t);
 drawParts('dust');drawParts('fx');
 sceneEnd(false);
 if(t>1.4&&gi){var hp=w2s(gi.hx,gi.hy);ctx.globalAlpha=clamp((t-1.4)/.2,0,1);bubble(hp[0],Math.max(60,hp[1]),t<3?'HAHAHA!':'Who is next?!','#fff');ctx.globalAlpha=1}
 if(t>1.25){ctx.fillStyle='rgba(0,0,0,'+(.35*clamp((t-1.25)/.3,0,1)).toFixed(2)+')';ctx.fillRect(0,0,W,H)}
 var t2=t-1.3,s=fx(cp)+'x',sz=s.length>11?84:s.length>9?96:112,pp=clamp(t2/.25,0,1),k=1.5-.5*(1-Math.pow(1-pp,3));
 if(t2>0){ctx.save();ctx.translate(400,150);ctx.scale(k,k);ctx.globalAlpha=pp;ctx.shadowColor='rgba(237,28,36,.8)';ctx.shadowBlur=30;tx(s,0,0,sz,'#ff3b42','center',Math.max(6,sz/9));ctx.restore();
  var q=clamp((t2-.2)/.22,0,1);ctx.save();ctx.translate(400,212);ctx.rotate(-.04);ctx.scale(2-q,2-q);ctx.globalAlpha=q;
  rr(-120,-34,240,56,10,'rgba(255,255,255,.95)');ctx.strokeStyle=RED;ctx.lineWidth=5;rrPath(-114,-28,228,44,7);ctx.stroke();tx('KNOCKED OUT!',0,7,26,RED,'center',0);ctx.restore()}
 if(cnt>0){var cs=w2s(rfx+70,by-110);ctx.save();ctx.translate(cs[0],cs[1]);var ck=1+Math.max(0,1-((t-1.95)%.9)*5)*.4;ctx.scale(ck,ck);tx(String(cnt),0,0,50,GOLD,'center',6);ctx.restore()}
 var nx=rs.nextAt&&rs.crashedAt?clamp((B.now()-rs.crashedAt)/(rs.nextAt-rs.crashedAt),0,1):0;ctx.fillStyle='rgba(255,255,255,.12)';ctx.fillRect(0,H-5,W,5);ctx.fillStyle=RED;ctx.fillRect(0,H-5,W*nx,5);
}
/* ---------- 100,000x: a last combo on the ropes, the uppercut, and the Giant goes down ---------- */
function drawMax(){
 var t=crashT,by=BOT,HT=.82,tv=t<HT?t:t<1.0?HT:t<1.85?HT+(t-1.0)*.35:HT+.2975+(t-1.85)*1.05;
 if(t<.05){koLand=false;koHit=false;FT.mx=0;FT.bnc=0}
 var CT=[.16,.36,.58],KS3=['jab','cross','hook'];
 while(FT.mx<3&&t>=CT[FT.mx]){if(t<CT[FT.mx]+.3){S.hit(FT.mx===2?1.2:.9,3);if(!RM)fxs.shake=3;CAM.kick=.5;ringShake=4;spray(GX+FT.cpush-70,by-246,6)}FT.mx++}
 if(t>=HT&&!koHit){koHit=true;if(t<HT+.5){S.bigpunch();if(!RM){fxs.shake=7;fxs.flash=.3}CAM.kick=1;spray(GX+FT.cpush-70,by-262,14)}}
 var gx0=GX+FT.cpush,kx0=DX+FT.cadv;
 /* Kasongo */
 var kp={bob:-2},reach=0;
 if(t<HT){for(var i=0;i<3;i++){var p=(t-(CT[i]-.09))/.26;if(p>=0&&p<1){var e=strikeExt(p);kp.jab=Math.max(.45,e);reach=e*REACH[KS3[i]];if(i===2)kp.rot=-.07*e}}
  var pu=(t-(HT-.13))/.3;if(pu>=0){kp.uc=strikeExt(Math.min(pu,.4));kp.jab=0;reach=kp.uc*16;kp.bob=-kp.uc*10}}
 else if(t<1.6){kp.uc=1;reach=16;kp.bob=-10}
 else{kp.win=1;kp.bob=-Math.abs(Math.sin(t*6))*20}
 var back=easeO((t-1.6)/.8),kx=kx0+easeO(t/.14)*70+reach-back*170;
 /* camera */
 var u=clamp((tv-HT)/.9,0,1);
 if(t<HT)camAim(70+t*20,-22,1.14+t*.05);else if(t<1.0){camAim(gx0-70-400,by-275-250+80,1.36);CAM.fast=true}else if(u<.62)camAim(gx0-380+u*40,-30+u*20,1.2);else camAim(66,-6,1.04);
 sceneBegin(true);
 var cnt=t>2.5?Math.min(10,Math.floor((t-2.5)/.9)+1):0,rf=t>2.2?Math.min(1,(t-2.2)/.6):0,rx=430+rf*90;
 drawRef(rx,BOT-30,.8,{count:cnt>0});
 /* the Giant */
 var gi,LX=gx0-34;
 if(tv<HT){var lh=-1;for(i=0;i<3;i++)if(t>=CT[i])lh=i;var sinceH=lh>=0?t-CT[lh]:9;
  gi=drawG(gx0,by,{hurt:sinceH<.18||t>.7,block:sinceH>=.18&&t<=.7,tx:Math.max(0,.18-sinceH)*60-6,lean:.06+Math.max(0,.2-sinceH)*.6,bob:Math.sin(t*3)*3})}
 else if(u<.62){var q=u/.62;gi=drawG(gx0+q*(LX-gx0),by-Math.sin(q*Math.PI)*64,{pose:'g_dazed',lean:q*1.7})}
 else{if(!koLand){koLand=true;FT.bnc=t;dustBurst(LX-20,by-4,18,2);ringShake=9;if(!RM){fxs.shake=8;fxs.flash=.15}S.thud()}
  var s2=t-FT.bnc,yb=-Math.abs(Math.sin(s2*8))*18*Math.exp(-s2*5);
  if(s2>.36&&FT.bnc>0&&!FT.b2){FT.b2=1;playS('fall',.35,1.25);dustBurst(LX-20,by-4,8,1.2);ringShake=Math.max(ringShake,4)}
  shadow(LX,by,170,.55);spr('g_ko',LX,by+6+yb,GS,{flip:true});gi={hx:LX+90,hy:by-90}}
 if(t<.05)FT.b2=0;
 if(u>=.62)koStars(LX+130,by-50,t);
 var ki=drawK(kx,by,kp);kInfo=ki;
 for(i=0;i<3;i++)if(t>=CT[i]&&t<CT[i]+.16)impactFlare(gx0-80,by-246,(30+i*8)*(1-(t-CT[i])/.16)+14,1-(t-CT[i])/.16);
 if(t>=HT&&t<1.3)impactFlare(gx0-70,by-275,90*(1-(t-HT)/.48)+24,1-(t-HT)/.48);
 drawParts('dust');drawParts('fx');
 sceneEnd(true);
 if(t>=HT&&t<1.85&&!RM){ctx.fillStyle='rgba(0,0,0,.18)';ctx.fillRect(0,0,W,H)}
 if(t>1.7){ctx.fillStyle='rgba(0,0,0,'+(.25*clamp((t-1.7)/.3,0,1)).toFixed(2)+')';ctx.fillRect(0,0,W,H)}
 var q2=Math.min(1,Math.max(0,t-1.0)/.3);ctx.save();ctx.translate(400,104);ctx.scale(.5+.5*q2,.5+.5*q2);ctx.globalAlpha=q2;tx('100,000.00x',0,0,84,GOLD,'center',9);ctx.restore();
 if(t>1.75){var q3=clamp((t-1.75)/.25,0,1);ctx.save();ctx.translate(400,152);ctx.scale(2-q3,2-q3);ctx.globalAlpha=q3;tx('KNOCKOUT!',0,0,38,'#fff');ctx.restore()}
 if(t>2.1)tx('KASONGO LASTED ALL THE WAY!',400,178,15,'#ffe9bf','center',3);
 if(cnt>0){var cs=w2s(rx+70,by-110);ctx.save();ctx.translate(cs[0],cs[1]);var ck=1+Math.max(0,1-((t-2.5)%.9)*5)*.4;ctx.scale(ck,ck);tx(String(cnt),0,0,50,GOLD,'center',6);ctx.restore()}
 if(t>1.75&&Math.random()<.3)burst(Math.random()*W,-10,3,true);
}
function hud(){
 if(fxs.distT>0&&state==='run'){var e=Math.min(1,(2.6-fxs.distT)*5,fxs.distT*3),x=16-(1-e)*280,gold=m>=100;rr(x,16,250,46,8,'rgba(8,8,10,.9)');ctx.fillStyle=gold?GOLD:RED;ctx.fillRect(x,16,6,46);tx('ENTERING',x+20,33,11,'#9a9aa6','left',0);tx(fxs.distS,x+20,54,18,'#fff','left',0)}
 if(fxs.mileT>0&&state==='run'&&!FT.cine){var mp=1-fxs.mileT/1.4,s=1.6-.6*Math.min(1,mp*5);ctx.save();ctx.globalAlpha=Math.min(1,fxs.mileT*3);ctx.translate(400,384);ctx.scale(s,s);tx(fxs.mileS,0,0,28,GOLD);ctx.restore()}
 var by0=bonusShown?56:16;
 if(mySide&&mySide.result===0&&state==='run'){rr(W-196,by0,180,26,13,'rgba(0,0,0,.7)');tx('EARLY KO BET: before 2.00x',W-106,by0+18,11,'#ffe9bf','center',0)}
 if(bonusShown&&state!=='crash'){var bp=.5+.5*Math.sin(clk*6);ctx.save();ctx.lineWidth=8;ctx.strokeStyle='rgba(255,200,61,'+(.5+.35*bp).toFixed(2)+')';ctx.shadowColor=GOLD;ctx.shadowBlur=24;ctx.strokeRect(4,4,W-8,H-8);ctx.restore();rr(W-196,16,180,32,16,'rgba(40,28,0,.85)');tx('★ GOLDEN x'+rs.bonus+' WINS',W-106,38,15,GOLD,'center',0)}
}
function draw(){
 ctx.setTransform(DPR,0,0,DPR,0,0);ctx.clearRect(0,0,W,H);
 if(!ready||!rs||rs.phase==='waiting'){ctx.fillStyle='#0a0a0c';ctx.fillRect(0,0,W,H);tx(conn==='offline'?'Connecting to the game server…':'Loading Kasongo Fight Night…',400,230,24,RED);return}
 ctx.save();if(fxs.shake>0)ctx.translate((Math.random()-.5)*fxs.shake,(Math.random()-.5)*fxs.shake);
 if(state==='bet')drawBet();
 else if(state==='alert'){var now=B.now();if(rs.bonus>1&&now<rs.revealAt)drawBonusIntro(alertT,(rs.revealAt-rs.introAt)/1000);else drawReveal((now-(rs.revealAt||rs.introAt))/1000,Math.max(.6,(rs.startsAt-(rs.revealAt||rs.introAt))/1000))}
 else if(state==='run')drawRun(null);
 else if(maxed)drawMax();
 else drawThrown();
 if(state!=='run'&&!(state==='crash'&&crashT<.35))drawParts('fx');
 drawFloats();hud();drawNotes(ndt);
 if(fxs.flash>0){ctx.fillStyle='rgba(255,255,255,'+fxs.flash.toFixed(2)+')';ctx.fillRect(0,0,W,H)}
 var vg=ctx.createRadialGradient(400,225,200,400,225,520);vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.45)');ctx.fillStyle=vg;ctx.fillRect(0,0,W,H);
 ctx.restore();
 ctx.save();drawWipe();ctx.restore();lastDrawn=true;
}
var ndt=0;

/* ================= HTML UI ================= */
var lastUi=0;
function chipHtml(h){var x=h.crashPoint,hb=h.bonus;return '<button class="chip '+(x<2?'lo':x<10?'mid':'hi')+(hb>1?' bon':'')+'" data-r="'+h.roundId+'">'+fx(x)+'x'+(hb>1?' ★'+hb:'')+'</button>'}
function ui(now){
 $('bal').textContent=CUR+fmt(bal);
 var bm=myBonus();
 for(var i=0;i<NSL;i++){
  var s=slots[i],b=mine[i],t,sub='',c='sb',d=false,hv=false;
  if(state==='bet'){if(b){t='CANCEL';sub=fmt(b.stake);c='sb cancel'}else{t='BET';sub=fmt(Math.max(0,amtOf(i)))}}
  else if(state==='run'&&b&&!b.done&&s.cashing){t='CASHING OUT';sub=fmt(s.cashAmt);c='sb cash';d=true}
  else if(state==='run'&&b&&!b.done){t='CASH OUT';sub=fmt(b.live*m*bm);c='sb cash';hv=true}
  else if(b&&b.win>0){t='WON';sub='+'+fmt(b.win);c='sb won';d=true}
  else if(b&&b.done){t='LOST';sub=fmt(b.stake);c='sb lost';d=true}
  else if(b){t='GOOD LUCK';sub=fmt(b.stake);c='sb wait';d=true}
  else{t=state==='alert'?'BETS CLOSED':'WAIT';sub='next round';c='sb wait';d=true}
  var key=t+sub+c+d;if(s.k!==key){var cls0=s.b.className;s.k=key;s.b.innerHTML=t+'<small>'+sub+'</small>';s.b.disabled=d;if(cls0.replace(/ pop$/,'')!==c){s.b.className=c+' pop'}else s.b.className=c}
  if(s.hv!==hv){s.hv=hv;s.hb.classList.toggle('hide',!hv)}
  s.a.disabled=!!b;s.ack.disabled=!!b;s.ac.disabled=!!b;
 }
 if(now-lastUi>150){lastUi=now;if(sumDirty||topDirty){sumDirty=false;renderSummary()}
  $('plCount').textContent=feedOrder.length;$('plOnline').textContent=onlineN?onlineN+' online':'';$('chatOnline').textContent=onlineN?onlineN+' online':'';$('refill').classList.toggle('hide',!(B.refill&&rs&&bal<1&&state!=='run'));
  var s1=hist.slice(0,50).map(chipHtml).join(''),h=$('hist');
  if(h.dataset.k!==s1){h.dataset.k=s1;h.innerHTML=s1||'<span class="chip">No results yet</span>';$('histGrid').innerHTML=s1}}
}

/* ---------- provably fair check ---------- */
function chipClick(e){var b=e.target.closest('.chip[data-r]');if(!b)return;var r=+b.getAttribute('data-r'),h=hist.filter(function(x){return x.roundId===r})[0];if(h)openFair(h)}
$('hist').addEventListener('click',chipClick);$('histGrid').addEventListener('click',chipClick);
var fairCur=null;
function openFair(h){fairCur=h;$('fRid').textContent=h.roundId;$('fCp').textContent=fx(h.crashPoint)+'x';$('fBon').textContent=h.bonus>1?'Golden x'+h.bonus:'';
 $('fHash').textContent=h.hash;$('fSeed').textContent=h.serverSeed;$('fCs').textContent=h.clientSeed+':'+h.roundId;$('fOut').textContent=h.forced?'This round was forced from the presenter controls (demo only), so it is not a fair round.':'';$('fOut').className='';$('fair').classList.remove('hide')}
$('fClose').onclick=function(){$('fair').classList.add('hide')};
$('fair').onclick=function(e){if(e.target===this)this.classList.add('hide')};
$('fVerify').onclick=function(){var h=fairCur,C=window.KasongoCrypto,cfgE=Object.assign({},window.KasongoEngine.DEFAULTS,CFG.engine||{},rs&&rs.houseEdge!=null?{houseEdge:rs.houseEdge,bonusChance:rs.bonusChance,bonusX3Share:rs.bonusX3Share,maxMultiplier:+rs.maxMultiplier}:{});if(h&&h.houseEdge!=null){cfgE.houseEdge=+h.houseEdge;cfgE.bonusChance=+h.bonusChance;cfgE.bonusX3Share=+h.bonusX3Share}if(!h||!C.ok){$('fOut').textContent='Verification needs a secure (https) page.';return}
 Promise.all([C.sha256(h.serverSeed),C.hmac(h.serverSeed,h.clientSeed+':'+h.roundId)]).then(function(v){var o=window.KasongoEngine.outcomeFromHmac(v[1],cfgE),okH=v[0]===h.hash,okC=Math.abs(o.crashPoint-h.crashPoint)<1e-9&&o.bonus===h.bonus;
  $('fOut').className=okH&&okC?'good':'bad';
  $('fOut').textContent=(okH?'✓ Seed matches the hash published before the round. ':'✗ Seed does not match the hash. ')+(okC?'✓ Result recalculates to '+fx(o.crashPoint)+'x'+(o.bonus>1?' golden x'+o.bonus:'')+'.':'✗ Recalculated '+fx(o.crashPoint)+'x'+(h.forced?' (round was forced in demo mode).':'.'))})};


/* ================= CHAT ================= */
var chatOn=false,chatUnread=0,chatSeen={},chatSys=0,lastSys=0;
function chatTime(t){var d=new Date(t||Date.now());return ('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2)}
function chatAdd(list){
 var L=$('chatList'),near=L.scrollHeight-L.scrollTop-L.clientHeight<80,added=0;
 list.forEach(function(m){
  var k=(m.sys?'s':'m')+m.id;if(chatSeen[k])return;chatSeen[k]=1;added++;
  var row=document.createElement('div');row.className='cm'+(m.sys?' sys':m.mine?' me':'');
  var bd=document.createElement('div');bd.className='bd';
  if(!m.sys){var nm=m.mine?'You':(m.name||'Player'),av=document.createElement('i');av.className='av';av.style.background='hsl('+hue(nm==='You'?'me':nm)+',55%,42%)';av.textContent=nm.charAt(0).toUpperCase();row.appendChild(av);
   var hd=document.createElement('div');hd.className='nm';var sp=document.createElement('span');sp.textContent=nm;var tm=document.createElement('time');tm.textContent=chatTime(m.at);hd.appendChild(sp);hd.appendChild(tm);bd.appendChild(hd)}
  var tx=document.createElement('div');tx.className='tx';tx.textContent=m.text;bd.appendChild(tx);row.appendChild(bd);L.appendChild(row);
  if(!chatOn&&!m.mine&&!m.sys)chatUnread++;
 });
 while(L.children.length>80)L.removeChild(L.firstChild);
 if(added&&(near||list.some(function(m){return m.mine})))L.scrollTop=L.scrollHeight;
 chatBadge();
}
function chatBadge(){var b=$('chatBadge');b.textContent=chatUnread>99?'99+':chatUnread;b.classList.toggle('hide',chatOn||!chatUnread)}
function bigWin(r,e){var x=e.mult*(e.bonus||1),now=Date.now();if(x<10||now-lastSys<2500)return;lastSys=now;
 chatAdd([{sys:true,id:++chatSys,text:'🏆 '+(r.mine?'You':r.name)+' cashed out at '+fx(x)+'x and won '+cf(e.win)+'!'}])}
function setChat(on){chatOn=on;$('chat').classList.toggle('hide',!on);document.body.classList.toggle('chaton',on);$('chatBtn').classList.toggle('on',on);$('chatBtn').setAttribute('aria-expanded',String(on));
 if(on){chatUnread=0;var L=$('chatList');L.scrollTop=L.scrollHeight;if(window.matchMedia('(min-width:1100px)').matches)$('chatIn').focus()}
 fitChat();chatBadge();if(B&&B.chatOpen)B.chatOpen(on);try{localStorage.setItem('kasongo_chat_open',on?'1':'0')}catch(err){}
 window.dispatchEvent(new Event('resize'))}
/* on phones the chat sits under the bet buttons so Bet / Cash out stay reachable */
function fitChat(){var c=$('chat');if(!chatOn||window.matchMedia('(min-width:1100px)').matches){c.style.height='';return}
 if(window.scrollY>0)window.scrollTo(0,0);var sb=document.querySelector('.sb'),top=sb?sb.getBoundingClientRect().bottom+8:innerHeight*.42;c.style.height=Math.max(250,Math.round(innerHeight-top))+'px'}
window.addEventListener('resize',function(){if(chatOn)fitChat()});
$('chatBtn').onclick=function(){setChat(!chatOn)};$('chatClose').onclick=function(){setChat(false)};
$('chatForm').onsubmit=function(ev){ev.preventDefault();var inp=$('chatIn'),v=inp.value.trim(),note=$('chatNote');if(!v||!B||!B.sendChat)return;
 $('chatSend').disabled=true;B.sendChat(v).then(function(r){$('chatSend').disabled=false;if(r&&r.ok){inp.value='';note.className='chn';note.textContent='Be respectful. No links or phone numbers.'}else{note.className='chn err';note.textContent=(r&&r.error)||'Message not sent.'}})};
$('chatQuick').addEventListener('click',function(ev){var b=ev.target.closest('button');if(!b)return;var inp=$('chatIn'),t=b.textContent;
 if(t.length>3){inp.value=t;$('chatForm').requestSubmit?$('chatForm').requestSubmit():$('chatForm').onsubmit(new Event('submit'))}else{inp.value=(inp.value+t).slice(0,160);if(window.matchMedia('(min-width:1100px)').matches)inp.focus()}});
document.addEventListener('keydown',function(ev){if(ev.key==='Escape'&&chatOn)setChat(false)});
try{if(localStorage.getItem('kasongo_chat_open')==='1'&&window.matchMedia('(min-width:1100px)').matches)setTimeout(function(){setChat(true)},0)}catch(err){}

/* ================= LOOP ================= */
var last=performance.now();
function frame(now){
 var dt=Math.min(0.05,(now-last)/1000);last=now;clk+=dt;ndt=dt;if(wipe.on){wipe.t+=dt;if(wipe.t>=wipe.dur)wipe.on=false}
 var live=sync();
 if(AC&&sndOn&&live){
  crowdTick();
  var want=state==='run'?'chase':state==='bet'?'mischief':null;
  if(want&&MUS[want]&&(!cur||cur.name!==want)){musicStop(0.1);musicPlay(want,want==='chase'?0.05:0.6)}
  else if(cur&&cur.name==='mischief'&&state==='alert')musicStop(0.8);
  if(state==='run'&&MUS.voice&&!vcur)voicePlay();else if(state!=='run'&&vcur)voiceStop(0.25);
 }
 if(ready&&live){
  if(!LF)buildLayers();
  if(state==='bet'||state==='alert'){bgo+=16*dt;tickX-=70*dt}
  if(state==='bet'){var sec=Math.ceil(timer);if(sec!==lastSec){lastSec=sec;if(sec>=1&&sec<=3)S.tick()}}
  else if(state==='run')runStep(dt);
  else if(state==='crash'&&maxed)off+=300*dt;
  stepFx(dt);
 }
 draw();ui(now);requestAnimationFrame(frame);
}
$('refill').onclick=function(){B.refill().then(function(r){if(r&&r.ok){S.coin();setMsg('1,000 free demo credits added.','win')}else if(r)setMsg(r.error,'lose')})};
renderMine();renderSummary();
requestAnimationFrame(frame);
})();
