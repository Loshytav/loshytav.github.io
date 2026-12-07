/*!
 * Kasongo Kombi Chase - game screen (client)
 * Draws the game and sends player actions to the backend (backend.js).
 * The client never decides results: rounds, crash points, balances and payouts come from the backend.
 */
(function(){
'use strict';
var CFG=window.KASONGO_CONFIG||{mode:'demo'};
var cv=document.getElementById('c'),ctx=cv.getContext('2d');
var W=800,H=450,DPR=Math.min(2,Math.max(1,window.devicePixelRatio||1));
cv.width=W*DPR;cv.height=H*DPR;ctx.setTransform(DPR,0,0,DPR,0,0);
var BOT=436,KR=780,NSL=2,MAXM=100000,RED='#ed1c24',GOLD='#ffc83d';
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
['chase','mischief','voice'].forEach(function(n){try{fetch('assets/'+n+'.mp3').then(function(r){if(!r.ok)throw 0;return r.arrayBuffer()}).then(function(b){RAW[n]=b;decodeMusic(n)}).catch(function(){})}catch(e){}});
function decodeMusic(n){if(!AC||!RAW[n]||MUS[n])return;var b=RAW[n];RAW[n]=null;try{var p=AC.decodeAudioData(b,function(buf){MUS[n]=buf},function(){});if(p&&p.catch)p.catch(function(){})}catch(e){}}
function initAudio(){
 try{
  if(AC){if(AC.state==='suspended')AC.resume();return}
  var C=window.AudioContext||window.webkitAudioContext;if(!C)return;
  AC=new C();master=AC.createGain();master.gain.value=vol;master.connect(AC.destination);
  musGain=AC.createGain();musGain.gain.value=musVol;musGain.connect(master);
  vGain=AC.createGain();vGain.gain.value=vVol;vGain.connect(master);
  nbuf=AC.createBuffer(1,AC.sampleRate*1.5,AC.sampleRate);var d=nbuf.getChannelData(0);for(var i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  decodeMusic('chase');decodeMusic('mischief');decodeMusic('voice');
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
 kombiHorn:function(){for(var i=0;i<3;i++){osc('square',330,330,.2,.1,i*.28);osc('square',415,415,.2,.1,i*.28);osc('sawtooth',165,165,.2,.05,i*.28,['lowpass',600])}},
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
document.addEventListener('pointerdown',initAudio);document.addEventListener('keydown',initAudio);
$('snd').onclick=function(){initAudio();sndOn=!sndOn;this.textContent=sndOn?'\uD83D\uDD0A':'\uD83D\uDD07';this.setAttribute('aria-label',sndOn?'Sound on':'Sound off');if(!sndOn){engine(false);musicStop(0.1);voiceStop(0.1)}};

/* ---- BezBets city, drawn once into layers ---- */
function rng(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
var LF=null,LM=null;
function bld(g,x,y,w,h,R,o){
 g.fillStyle=o.col;g.fillRect(x,y,w,h);g.fillStyle=o.edge;g.fillRect(x,y,2,h);g.fillRect(x,y,w,2);
 if(R()<.3){g.fillStyle=o.col;g.fillRect(x+w*.25,y-14,w*.22,14)}
 if(R()<.3){g.fillStyle=o.col;g.fillRect(x+w*.7,y-30,2,30);g.fillStyle='#ff2b33';g.fillRect(x+w*.7-1.5,y-33,5,4)}
 var ww=o.win[0],wh=o.win[1],sx=o.win[2],sy=o.win[3];
 for(var yy=y+10;yy<o.base-wh-6;yy+=sy)for(var xx=x+7;xx<x+w-ww-5;xx+=sx){var r=R();
  if(r<o.lit){g.fillStyle=r<o.lit*.22?'rgba(237,28,36,.9)':r<o.lit*.65?'rgba(255,233,185,.85)':'rgba(255,255,255,.6)'}else g.fillStyle='rgba(255,255,255,.035)';
  g.fillRect(xx,yy,ww,wh)}
 if(o.bill&&w>104&&R()<o.bill){var bw=Math.min(150,w-14),bh=bw*.36,bx=x+(w-bw)/2,by=y-bh-16;
  g.fillStyle='#0b0b0d';g.fillRect(bx+bw*.2,by+bh,4,18);g.fillRect(bx+bw*.8-4,by+bh,4,18);
  g.save();g.shadowColor='rgba(255,255,255,.7)';g.shadowBlur=16;g.fillStyle='#fff';g.fillRect(bx,by,bw,bh);g.restore();
  g.strokeStyle=RED;g.lineWidth=3;g.strokeRect(bx+1.5,by+1.5,bw-3,bh-3);drawLogo(g,bx+8,by+6,bw-16,bh-12)}
 else if(o.neon&&h>120&&R()<o.neon){var t=pick(['BETS','LIVE','WIN','ODDS','BEZ']);g.save();g.font='900 17px '+FONT;g.textAlign='center';g.shadowColor=RED;g.shadowBlur=16;g.fillStyle='#ff4a50';for(var i=0;i<t.length;i++)g.fillText(t[i],x+w-15,y+32+i*19);g.restore()}
}
function mkLayer(seed,tw,o){
 var c=document.createElement('canvas');c.width=tw*DPR;c.height=H*DPR;var g=c.getContext('2d');g.scale(DPR,DPR);
 var R=rng(seed),x=4;while(x<tw-36){var bw=Math.min(o.wmin+R()*(o.wmax-o.wmin),tw-x-4);var bh=o.hmin+R()*(o.hmax-o.hmin);bld(g,x,o.base-bh,bw,bh,R,o);x+=bw+4+R()*o.gap}
 return c}
function buildLayers(){
 LF=mkLayer(7,1600,{col:'#111116',edge:'#17171d',base:350,wmin:40,wmax:110,hmin:70,hmax:190,gap:8,win:[3,4,8,10],lit:.2});
 LM=mkLayer(21,2000,{col:'#1b1b21',edge:'#2a2a33',base:350,wmin:96,wmax:190,hmin:120,hmax:245,gap:34,win:[7,9,15,18],lit:.33,bill:.55,neon:.5});
}
function tile(c,o){var w=c.width/DPR,u=((o%w)+w)%w;for(var x=-u;x<W;x+=w)ctx.drawImage(c,x,0,w,H)}
function drawCity(o,gold){
 var g=ctx.createLinearGradient(0,0,0,352);g.addColorStop(0,'#040406');g.addColorStop(.55,'#100608');g.addColorStop(1,gold?'#4a3405':'#470b10');ctx.fillStyle=g;ctx.fillRect(0,0,W,352);
 var hg=ctx.createRadialGradient(400,360,10,400,360,420);hg.addColorStop(0,gold?'rgba(255,200,61,.35)':'rgba(237,28,36,.32)');hg.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=hg;ctx.fillRect(0,0,W,360);
 if(LF){tile(LF,o*.12);ctx.fillStyle='rgba(8,4,6,.25)';ctx.fillRect(0,0,W,350);tile(LM,o*.42)}
 lamps(o);ground(o,gold);
}
function lamps(o){var P=320,u=((o%P)+P)%P;
 for(var x=-u+40;x<W+80;x+=P){ctx.fillStyle='#0c0c0f';ctx.fillRect(x-3,206,6,146);ctx.fillRect(x-3,204,42,5);
  var lx=x+34,ly=212;ctx.fillStyle='rgba(255,224,170,.07)';ctx.beginPath();ctx.moveTo(lx-9,ly);ctx.lineTo(lx+9,ly);ctx.lineTo(lx+80,376);ctx.lineTo(lx-80,376);ctx.fill();
  var gr=ctx.createRadialGradient(lx,ly,2,lx,ly,60);gr.addColorStop(0,'rgba(255,232,185,.6)');gr.addColorStop(1,'rgba(255,232,185,0)');ctx.fillStyle=gr;ctx.fillRect(lx-60,ly-60,120,120);
  ctx.fillStyle='#fff3d6';ctx.fillRect(lx-11,ly-5,22,6)}}
function ground(o,gold){
 ctx.fillStyle='#232329';ctx.fillRect(0,350,W,22);
 ctx.fillStyle='rgba(255,255,255,.06)';var P=40,u=((o%P)+P)%P;for(var x=-u;x<W;x+=P)ctx.fillRect(x,350,2,22);
 var C=36,b=Math.floor(o/C),x0=-(o-b*C);for(var i=0;x0+i*C<W;i++){ctx.fillStyle=(b+i)%2?'#f2f2f2':(gold?GOLD:RED);ctx.fillRect(x0+i*C,372,C,7)}
 var rg=ctx.createLinearGradient(0,379,0,450);rg.addColorStop(0,'#1b1b1f');rg.addColorStop(1,'#0d0d0f');ctx.fillStyle=rg;ctx.fillRect(0,379,W,71);
 for(i=0;i<6;i++){var rx=((i*170-o*.42)%960+960)%960-80;ctx.fillStyle=i%3?'rgba(237,28,36,.09)':'rgba(255,233,185,.06)';ctx.fillRect(rx,384,46,30)}
 var D=90,u3=((o%D)+D)%D;ctx.fillStyle='rgba(255,255,255,.8)';for(x=-u3;x<W;x+=D)ctx.fillRect(x,441,48,4);
}

S.reel=function(){osc('square',1400,1100,.03,.05)};
S.land=function(){osc('square',220,110,.18,.18);noise(.15,.2,0,'lowpass',900,200)};

/* ================= ART ================= */
var FILES={kombi:'v_kombi2.png',head:'k_head.png',back:'k_back.png',tow:'c_tow.png',logo:'logo.png'};
var IM={},loaded=0,total=Object.keys(FILES).length,ready=false;
Object.keys(FILES).forEach(function(k){var i=new Image();i.onload=i.onerror=function(){loaded++;if(loaded>=total)ready=true};i.src='assets/'+FILES[k];IM[k]=i});
function ok(k){return IM[k]&&IM[k].complete&&IM[k].naturalWidth>0}
function drawLogo(g,x,y,w,h){if(!ok('logo'))return;var im=IM.logo,k=Math.min(w/im.naturalWidth,h/im.naturalHeight),dw=im.naturalWidth*k,dh=im.naturalHeight*k;g.drawImage(im,x+(w-dw)/2,y+(h-dh)/2,dw,dh)}

/* ---- spinning wheels drawn over the wheels in the artwork ---- */
var WK=[[232.5,358.5,63],[741,370.5,66]],WT=[[95,238,45],[428,238,45]];
function wheelAt(x,y,r,ang){
 ctx.save();ctx.translate(x,y);
 ctx.fillStyle='#151515';ctx.beginPath();ctx.arc(0,0,r,0,6.283);ctx.fill();ctx.lineWidth=Math.max(1.5,r*.09);ctx.strokeStyle='#000';ctx.stroke();
 ctx.rotate(ang);ctx.strokeStyle='#3c3c3c';ctx.lineWidth=Math.max(1,r*.08);ctx.beginPath();
 for(var i=0;i<12;i++){var a=i*Math.PI/6;ctx.moveTo(Math.cos(a)*r*.76,Math.sin(a)*r*.76);ctx.lineTo(Math.cos(a)*r*.94,Math.sin(a)*r*.94)}ctx.stroke();
 ctx.fillStyle='#cfd3d8';ctx.beginPath();ctx.arc(0,0,r*.6,0,6.283);ctx.fill();ctx.lineWidth=Math.max(1,r*.06);ctx.strokeStyle='#2a2a2a';ctx.stroke();
 ctx.fillStyle='#3b3f45';for(i=0;i<5;i++){var b=i*1.2566;ctx.beginPath();ctx.arc(Math.cos(b)*r*.35,Math.sin(b)*r*.35,r*.11,0,6.283);ctx.fill()}
 ctx.fillStyle='#6d7278';ctx.beginPath();ctx.arc(0,0,r*.17,0,6.283);ctx.fill();ctx.stroke();
 ctx.fillStyle='rgba(255,255,255,.5)';ctx.fillRect(r*.08,-r*.5,r*.12,r*.18);
 ctx.restore();
}

/* ---- Kasongo: two poses (forward / looking back) with a cartoon head-turn between them ---- */
var kas={lookT:0,tv:0,hop:0,cheer:0};
function drawKasongo(x0,y0,s,mode){
 if(!ok('head'))return;var t=clk,tv=kas.tv,back=tv>=.5&&ok('back'),sx=Math.max(.06,Math.abs(Math.cos(tv*Math.PI)));
 var rot=0,dy=0,sc=1;
 if(mode==='idle'){rot=Math.sin(t*2.2)*.05;dy=-Math.abs(Math.sin(t*3))*2}
 else if(mode==='towed'){rot=Math.sin(t*24)*.06;dy=-Math.abs(Math.sin(t*15))*5}
 else if(mode==='win'){rot=Math.sin(t*9)*.12;dy=-Math.abs(Math.sin(t*7))*16;sc=1.04}
 else{rot=back?Math.sin(t*28)*.035:Math.sin(t*6.5)*.06-(tierOf(m)>=2?.06:0);dy=-Math.abs(Math.sin(t*9.5))*3.5}
 if(kas.hop>0){dy-=Math.sin(kas.hop/.45*Math.PI)*14;rot+=Math.sin(kas.hop*20)*.05}
 if(kas.cheer>0&&!back){dy-=Math.abs(Math.sin(kas.cheer*14))*10;rot=Math.sin(kas.cheer*18)*.13}
 var im=back?IM.back:IM.head,ox=back?566:609,oy=back?4.4:10;
 ctx.save();ctx.beginPath();ctx.rect(x0+530*s,y0-300*s,320*s,(178+300)*s);ctx.clip();
 ctx.translate(x0+675*s,y0+178*s+dy*s/.383);ctx.rotate(rot);ctx.scale(sx*sc,sc);
 ctx.drawImage(im,(ox-675)*s,(oy-178)*s,im.naturalWidth*s,im.naturalHeight*s);ctx.restore();
 if(back&&tv>.9&&mode!=='idle'){ctx.save();ctx.strokeStyle='#111';ctx.lineWidth=3;var hx=x0+560*s,hy=y0+20*s;ctx.beginPath();for(var i=0;i<3;i++){var a=-2.4+i*.45;ctx.moveTo(hx+Math.cos(a)*22,hy+Math.sin(a)*22);ctx.lineTo(hx+Math.cos(a)*36,hy+Math.sin(a)*36)}ctx.stroke();ctx.restore()}
}
function flames(x,y,s,kind){
 var L=(kind==='nitro'?150:80)*s/.35*(0.8+Math.random()*.4),Hh=(kind==='nitro'?22:15)*s/.35;
 ctx.save();ctx.globalCompositeOperation='lighter';
 var g=ctx.createLinearGradient(x,0,x-L,0);
 if(kind==='nitro'){g.addColorStop(0,'rgba(255,255,255,.95)');g.addColorStop(.25,'rgba(110,190,255,.9)');g.addColorStop(1,'rgba(40,80,255,0)')}
 else{g.addColorStop(0,'rgba(255,255,200,.95)');g.addColorStop(.3,'rgba(255,160,30,.9)');g.addColorStop(1,'rgba(237,28,36,0)')}
 ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(x,y-Hh/2);ctx.quadraticCurveTo(x-L*.5,y-Hh,x-L,y);ctx.quadraticCurveTo(x-L*.5,y+Hh,x,y+Hh/2);ctx.fill();ctx.restore();
}
function drawKombi(xR,by,ang,o){
 if(!ok('kombi'))return null;o=o||{};var im=IM.kombi,s=(o.h||KH)/im.naturalHeight,dw=im.naturalWidth*s,dh=im.naturalHeight*s,x0=xR-dw,y0=by-dh,bob=o.bob||0;
 ctx.save();if(o.tilt){var px=x0+232*s,py=by;ctx.translate(px,py);ctx.rotate(-o.tilt);ctx.translate(-px,-py)}
 if(o.fl)flames(x0+40*s,y0+400*s+bob,s,o.fl);
 ctx.drawImage(im,x0,y0+bob,dw,dh);
 drawKasongo(x0,y0+bob,s,o.mode||'run');
 WK.forEach(function(q){wheelAt(x0+q[0]*s,y0+q[1]*s,q[2]*s*1.09,ang||0)});
 ctx.restore();
 return{x0:x0,y0:y0,s:s,w:dw,h:dh};
}
function beacons(r,mirror){if(!r||Math.floor(clk*6)%2)return;var pts=[[210,14],[280,42]];ctx.save();ctx.globalCompositeOperation='lighter';
 pts.forEach(function(q){var x=mirror?r.x0+(528-q[0])*r.s:r.x0+q[0]*r.s,y=r.y0+q[1]*r.s,g=ctx.createRadialGradient(x,y,1,x,y,36);g.addColorStop(0,'rgba(255,170,40,.95)');g.addColorStop(1,'rgba(255,120,0,0)');ctx.fillStyle=g;ctx.fillRect(x-36,y-36,72,72)});ctx.restore()}
function drawDriver(r,mirror,shout){
 var s=r.s,wx=mirror?r.x0+(528-247)*s:r.x0+163*s,wy=r.y0+62*s,ww=84*s,wh=64*s,dir=mirror?1:-1;
 var cx=wx+ww/2+dir*4*s,cy=wy+wh*.62+Math.sin(clk*13)*1.4,hr=17*s;
 ctx.save();ctx.beginPath();ctx.rect(wx,wy,ww,wh);ctx.clip();
 ctx.fillStyle='#e05a00';ctx.beginPath();ctx.ellipse(cx,cy+hr*2,hr*1.6,hr*1.2,0,0,6.283);ctx.fill();
 ctx.fillStyle='#7a4a2e';ctx.beginPath();ctx.arc(cx,cy,hr,0,6.283);ctx.fill();ctx.lineWidth=Math.max(1.5,2.6*s);ctx.strokeStyle='#111';ctx.stroke();
 ctx.fillStyle='#ffb000';ctx.beginPath();ctx.arc(cx,cy-hr*.2,hr*1.02,Math.PI,0);ctx.fill();ctx.stroke();ctx.fillRect(cx+(dir>0?0:-hr*1.6),cy-hr*.32,hr*1.6,hr*.28);
 var ex=cx+dir*hr*.35,ey=cy+hr*.05;ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(ex-dir*hr*.3,ey,hr*.2,0,6.283);ctx.arc(ex+dir*hr*.15,ey,hr*.2,0,6.283);ctx.fill();
 ctx.fillStyle='#111';ctx.beginPath();ctx.arc(ex-dir*hr*.25,ey,hr*.09,0,6.283);ctx.arc(ex+dir*hr*.2,ey,hr*.09,0,6.283);ctx.fill();
 ctx.lineWidth=Math.max(1.5,2.4*s);ctx.beginPath();ctx.moveTo(ex-dir*hr*.55,ey-hr*.42);ctx.lineTo(ex-dir*hr*.1,ey-hr*.22);ctx.moveTo(ex+dir*hr*.45,ey-hr*.42);ctx.lineTo(ex,ey-hr*.22);ctx.stroke();
 if(shout||Math.sin(clk*5)>.6){ctx.fillStyle='#3a0d0d';ctx.beginPath();ctx.ellipse(cx+dir*hr*.35,cy+hr*.55,hr*.25,hr*.2+Math.abs(Math.sin(clk*18))*hr*.12,0,0,6.283);ctx.fill()}
 else{ctx.beginPath();ctx.moveTo(cx+dir*hr*.15,cy+hr*.55);ctx.lineTo(cx+dir*hr*.6,cy+hr*.5);ctx.stroke()}
 ctx.restore();
}
function drawTow(cx,by,ang,mirror,shout,h){
 if(!ok('tow'))return null;var im=IM.tow,s=(h||TH)/im.naturalHeight,dw=im.naturalWidth*s,dh=im.naturalHeight*s,x0=cx-dw/2,y0=by-dh;
 if(mirror){ctx.save();ctx.translate(x0+dw,y0);ctx.scale(-1,1);ctx.drawImage(im,0,0,dw,dh);ctx.restore()}else ctx.drawImage(im,x0,y0,dw,dh);
 var r={x0:x0,y0:y0,s:s,w:dw,h:dh};drawDriver(r,mirror,shout);
 if(ang!=null)WT.forEach(function(q){wheelAt(mirror?x0+(528-q[0])*s:x0+q[0]*s,y0+q[1]*s,q[2]*s*1.05,ang)});
 beacons(r,mirror);return r;
}

/* ================= CLIENT STATE ================= */
var KL=["I'll pay the fines on Monday!","This kombi is my office!","Yoh! Yoh! Yoh!","Not today, tow truck!","Hold on to your seats!","Town! Town! One dollar!","No change, no change!","Squeeze in, squeeze in!","Next stop: freedom!","Call my lawyer!","It's my cousin's kombi!"];
var KL_LOOK=["Leave my kombi alone!","You'll never catch me!","Go home, tow truck!","Hamba! Go away!","Not today!"];
var CL_TOW=["Pull over! This kombi is unlicensed!","Six months of parking fines!","This kombi is getting towed!","Stop! Stop! STOP!","Hook it, hook it!","Kasongo! I know it's you!"];
var DIST=[[1,'KOMBI RANK'],[2,'BULAWAYO CBD'],[10,'VIC FALLS ROAD'],[25,'NITRO HIGHWAY'],[100,'LEGEND ZONE'],[1000,'MILLIONAIRE MILE']];
var MILES=[2,5,10,25,50,100,500,1000,5000,10000,50000,100000];
var MTXT=['NICE!','FASTER!','HUSTLE!','NITRO!','UNSTOPPABLE!','LEGEND!','MYTH!','1,000x!!','UNREAL!','IMPOSSIBLE!','WHAT?!','MAX WIN!'];
var TICK="TOW TRUCK SPOTTED NEAR THE KOMBI RANK   •   KASONGO'S KOMBI STILL HAS NO LICENCE DISC   •   COUNCIL: \"WE WILL TOW HIM TODAY\"   •   ZESA: LOAD-SHEDDING CONTINUES   •   KASONGO STILL HAS NO CHANGE   •   PLACE YOUR BETS NOW   •   ";
var B=null,myId=null,rs=null,lastPhase=null,lastRound=null,conn='';
var timer=0,m=1,rt=0,off=0,bgo=0,clk=0,lastSec=99,fines=47,alertT=0,crashT=0,maxed=false,bonusShown=false,bonusLanded=false,reelIdx=-1;
var bal=0,hist=[],lastTier=0,mile=0,dist=0,roundNet=null,mine=[],mySide=null,myHist=[];
var sa={dust:0},slots=[];
var fxs={shake:0,parts:[],floats:[],bub:null,distT:0,distS:'',mileT:0,mileS:'',popT:0,popS:'',flash:0};
var gag={t:2},lun={t:0},obs=null,jump={t:0,d:1,h:0},cjump={t:0,d:1,h:0},zesa={t:0},lastCX=250,tickX=W,kInfo=null;
var tour={on:false,i:0},pend=0,revealWiped=false,lastDrawn=false;
function tierOf(x){return x<=2?0:x<=10?1:x<25?2:3}
var toastTO=null;function setMsg(s,c){var e=$('msg');e.textContent=s;e.className='toast on'+(c?' '+c:'');clearTimeout(toastTO);toastTO=setTimeout(function(){e.className='toast'+(c?' '+c:'')},2600)}
function headPos(){var k=kInfo;return k?[k.x0+690*k.s,k.y0+20*k.s]:[650,280]}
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
 fxs.shake=Math.max(0,fxs.shake-dt*20);fxs.flash=Math.max(0,fxs.flash-dt*3);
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
  if(sd&&prev&&prev.result===0&&sd.result>0){notify({title:'TOW TRUCK BET WON',mult:1.84,win:sd.result,tow:true});S.coin()}
  else if(sd&&prev&&prev.result===0&&sd.result<0)floatT('Tow bet lost',260,200,'#ff7b7b',18)},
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
  if(n.tow)drawTow(x+34,y+h-12,null,true,false,30);else coin(x+30,y+h/2,15,n.t*8);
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

/* ---------- tow truck bet: tap the card on the game screen (uses the left panel amount) ---------- */
function towToggle(){initAudio();if(state!=='bet')return;
 if(mySide){B.cancelSide().then(function(r){if(r.ok){S.cancel();setMsg('Tow truck bet cancelled.')}});return}
 var a=amtOf(0);
 B.placeSide(a).then(function(r){if(!r.ok){setMsg(r.error,'lose');return}S.truckHorn();setMsg('Tow truck bet '+fmt(a)+': wins 1.84x if he is towed before 2.00x.')})}
var TB={x:440,y:150,w:330,h:150};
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
function quickRound(X){D.force(X,null);D.roundSpeed(8);D.introScale(.55);D.endBetting(700);setMsg('Demo: this round will run to '+fx(X)+'x.')}
function demoRound(){ /* called when a betting window opens */
 if(!D||!CFG.presenter)return;D.introScale(1);
 if(tour.on){if(tour.i<TOUR.length){var t=TOUR[tour.i++];D.force(t.cp,t.b);D.introScale(.55);D.endBetting(3000)}else tour.on=false;window.__tourLabel();return}
 if(pend){var X=pend;pend=0;quickRound(X);return}
 window.__applySel();
}

/* ================= ROUND FLOW (driven by the backend) ================= */
function addHist(h){if(hist.some(function(x){return x.roundId===h.roundId}))return;hist.unshift(h);if(hist.length>20)hist.pop()}
function onEnter(ph,prev){
 if((ph==='betting'&&prev==='crashed')||(ph==='intro'&&prev==='betting'))startWipe();
 if(ph==='betting'){revealWiped=false;
  m=1;lastTier=0;off=0;lastSec=99;mile=0;dist=0;roundNet=null;maxed=false;bonusLanded=false;reelIdx=-1;fines=12+((rs.roundId*37)%80);
  obs=null;lun.t=0;zesa.t=0;jump.t=0;cjump.t=0;fxs.bub=null;gag.t=1.6;tickX=W;kas.lookT=0;
  engine(false);
  demoRound();autoPlace();
 }else if(ph==='intro'){
  S.go();fxs.shake=5;
 }else if(ph==='running'){
  rt=0;off=bgo;S.go();S.kombiHorn();fxs.distS=DIST[0][1];fxs.distT=2.4;dustBurst(KR-300,BOT-6,14,1.4);
 }else if(ph==='crashed'){
  m=rs.crashPoint;maxed=rs.crashPoint>=(rs.maxMultiplier||MAXM);
  addHist({roundId:rs.roundId,crashPoint:rs.crashPoint,bonus:rs.bonus,hash:rs.hash,serverSeed:rs.serverSeed,clientSeed:rs.clientSeed,forced:rs.forced});
  var staked=0,ret=0,any=false;mine.forEach(function(b){if(!b)return;any=true;staked+=b.stake;ret+=b.win;myHist.unshift({round:rs.roundId,stake:b.stake,at:b.win>0?b.at:0,win:b.win})});
  if(mySide){any=true;staked+=mySide.amount;ret+=Math.max(0,mySide.result);myHist.unshift({round:rs.roundId,stake:mySide.amount,at:mySide.result>0?1.84:0,win:Math.max(0,mySide.result)})}
  myHist=myHist.slice(0,30);renderMine();
  roundNet=any?Math.round((ret-staked)*100)/100:null;
  feedOrder.forEach(function(k){var r=feedRows[k];if(r.st==='bet'){r.st='lost';updRow(r)}});sumDirty=true;
  engine(false);musicStop(0.25);voiceStop(0.25);
  if(maxed){S.bigwin();later(300,S.cheer);burst(400,140,90,true);0}
  else{S.truckHorn();later(150,S.skid);later(330,S.bonk);later(380,S.flash);later(420,S.stamp);later(600,S.chain);later(900,S.scream);fxs.shake=10;fxs.flash=.9;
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
 else{fxs.bub={w:'c',s:pick(CL_TOW),t:2.1};duck();S.truckHorn();if(Math.random()<.6)lookBack(.9)}
}
function lookBack(t){kas.lookT=Math.max(kas.lookT,t||1.1)}
function lunge(){if(lun.t>0)return;lun.t=.75;S.heart();fxs.shake=5;lookBack(1.3);var hp=headPos();sweat(hp[0]-30,hp[1]+20,6);floatT('CLOSE CALL!',330,BOT-210,'#ff3b42',30);later(450,function(){if(state==='run'){fxs.bub={w:'k',s:pick(KL_LOOK),t:1.8};S.yoh()}})}
function spawnObs(){obs={k:pick(['pothole','goat','chicken','cone']),x:W+60,hk:0,hc:0};if(obs.k==='goat')S.bleat();else if(obs.k==='chicken')S.cluck()}
function hitObs(){var lbl={pothole:'Pothole!',goat:'Goat on the road!',chicken:'Chicken crossing!',cone:'Roadworks!'}[obs.k];floatT(lbl,KR-170,BOT-190,'#fff',20);
 jump={t:.42,d:.42,h:22};kas.hop=.45;S.boing();later(200,S.yoh);fxs.shake=5;if(obs.k!=='pothole')later(120,S.kombiHorn)}
function doGag(){var r=Math.random();
 if(r<.27)say('k');else if(r<.5)say('c');else if(r<.68)lunge();
 else if(r<.87){if(!obs)spawnObs();else say('k')}
 else if(zesa.t<=0&&rt>2.5){zesa.t=2.4;S.blackout();later(2300,S.powerOn)}else lunge();
}
function jumpY(j){if(j.t<=0)return 0;var p=1-j.t/j.d;return Math.sin(p*Math.PI)*j.h}
function runStep(dt){
 rt+=dt;off+=(260+Math.min(m,40)*15)*dt;
 var tr=tierOf(m);
 if(tr>lastTier){lastTier=tr;fxs.popS=['','Speeding!','TURBO! Flames out!','NITRO!! Hold your hat!'][tr];fxs.popT=2;duck();
  if(tr===1)S.kombiHorn();else if(tr===2)S.turbo();else{S.nitro();sparks(KR-330,BOT-20,20)}kas.hop=.45;fxs.shake=7}
 var nmi=mile;while(nmi<MILES.length&&m>=MILES[nmi])nmi++;if(nmi>mile){mile=nmi;var k=mile-1;fxs.mileS=MTXT[k];fxs.mileT=1.4;S.mile(k);kas.cheer=.5;if(MILES[k]>=10)burst(400,250,26+k*4,MILES[k]>=100);if(MILES[k]>=100)later(120,S.cheer)}
 var nd=dist;while(nd+1<DIST.length&&m>=DIST[nd+1][0])nd++;if(nd>dist){dist=nd;fxs.distS=DIST[nd][1];fxs.distT=2.6}
 gag.t-=dt;if(gag.t<=0){doGag();gag.t=1.8+Math.random()*2.6}
 if(lun.t>0)lun.t-=dt;if(jump.t>0)jump.t-=dt;if(cjump.t>0)cjump.t-=dt;if(zesa.t>0)zesa.t-=dt;
 if(obs){obs.x-=(260+Math.min(m,40)*15+(obs.k==='goat'?90:obs.k==='chicken'?40:0))*dt;
  if(!obs.hk&&obs.x<KR-120){obs.hk=1;hitObs()}
  if(!obs.hc&&obs.x<lastCX+60){obs.hc=1;cjump={t:.42,d:.42,h:16};later(80,S.bonk)}
  if(obs.x<-90)obs=null}
 if(cur&&cur.name==='chase'){cur.pos+=dt*cur.s.playbackRate.value;cur.s.playbackRate.setTargetAtTime(1+0.12*Math.min(1,Math.log(m)/Math.log(100)),AC.currentTime,0.4)}
 engine(true,58+tr*14+Math.min(30,Math.log(m)*4)+Math.sin(rt*9)*3,.09);
 sa.dust-=dt;if(sa.dust<=0){dustBurst(KR-300,BOT-6,2,1+tr*.2);dustBurst(lastCX-90,BOT-6,1,1);if(tr>=3)sparks(KR-330,BOT-12,2);if(tr>=2&&Math.random()<.3){var hp=headPos();sweat(hp[0],hp[1]+20,1)}sa.dust=tr?.06:.1}
}

/* ================= DRAWING ================= */
function liveTag(){rr(16,16,72,28,6,RED);if(Math.sin(clk*6)>-.2){ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(30,30,5,0,6.3);ctx.fill()}tx('LIVE',60,36,14,'#fff','center',0);rr(92,16,150,28,6,'rgba(0,0,0,.78)');tx('BEZBETS NEWS',167,36,13,'#fff','center',0)}
function ticker(){ctx.fillStyle='#0b0b0d';ctx.fillRect(0,422,W,28);ctx.font='800 14px system-ui,sans-serif';var tw=ctx.measureText(TICK).width;
 ctx.save();ctx.beginPath();ctx.rect(100,422,W-100,28);ctx.clip();ctx.fillStyle='#fff';ctx.textAlign='left';for(var x=tickX;x<W;x+=tw)ctx.fillText(TICK,x,441);ctx.restore();
 if(tickX<100-tw)tickX+=tw;rr(0,422,100,28,0,RED);tx('BEZBETS',50,441,13,'#fff','center',0)}
function ring(x,y,r,p,n){ctx.lineWidth=6;ctx.strokeStyle='rgba(255,255,255,.15)';ctx.beginPath();ctx.arc(x,y,r,0,6.3);ctx.stroke();ctx.strokeStyle=n<=3?GOLD:RED;ctx.beginPath();ctx.arc(x,y,r,-Math.PI/2,-Math.PI/2+6.283*p);ctx.stroke();tx(String(n),x,y+8,22,'#fff')}
function drawBet(){
 var el=rs.bettingAt?(B.now()-rs.bettingAt)/1000:9,ein=function(d){var q=clamp((el-d)/.45,0,1);return 1-Math.pow(1-q,3)};
 drawCity(bgo,false);ctx.fillStyle='rgba(5,5,8,.55)';ctx.fillRect(0,0,W,H);
 ctx.save();ctx.translate(200-(1-ein(.05))*360,222);ctx.rotate(-.045+Math.sin(clk*1.3)*.01);
 ctx.fillStyle='rgba(0,0,0,.4)';ctx.fillRect(-108,-146,224,290);rr(-112,-150,224,290,4,'#efe2c2');ctx.strokeStyle='#8a6a3a';ctx.lineWidth=2;ctx.strokeRect(-104,-142,208,274);
 tx('WANTED',0,-110,34,'#8b1a1a','center',0);
 var useBack=Math.sin(clk*1.1)>.55&&ok('back'),im=useBack?IM.back:IM.head;
 if(ok('head')){var sc=1.02,bob=Math.sin(clk*2.6)*2;ctx.save();ctx.translate(0,-10+bob);ctx.rotate(Math.sin(clk*2)*.05);ctx.drawImage(im,-im.naturalWidth*sc/2,-im.naturalHeight*sc/2-6,im.naturalWidth*sc,im.naturalHeight*sc);ctx.restore()}
 tx('KASONGO',0,98,26,'#2a1a0a','center',0);tx(fines+' UNPAID PARKING FINES',0,121,12,'#8b1a1a','center',0);ctx.restore();
 ctx.save();ctx.globalAlpha=ein(.15);ctx.translate(0,(1-ein(.15))*-20);tx('THE TOW TRUCK IS ON PATROL',605,98,20,'#fff');tx('Kasongo, are you feeling lucky?',605,122,14,'#ffd7d9','center',3);
 ctx.restore();ctx.save();ctx.translate((1-ein(.25))*380,0);var on=!!mySide,b=on?Math.sin(clk*5)*2:0;rrPath(TB.x,TB.y+b,TB.w,TB.h,14);ctx.fillStyle=on?'#2e2408':'rgba(18,18,24,.94)';ctx.fill();ctx.lineWidth=on?3:2;ctx.strokeStyle=on?GOLD:'rgba(237,28,36,.85)';ctx.stroke();
 drawTow(TB.x+92,TB.y+b+118,null,true,false,92);
 tx('BET ON THE',TB.x+178,TB.y+b+40,15,'#fff','left',3);tx('TOW TRUCK',TB.x+178,TB.y+b+64,22,'#fff','left',3);
 tx('Towed before 2.00x',TB.x+178,TB.y+b+88,13,'#ffd7d9','left',3);tx('pays 1.84x',TB.x+178,TB.y+b+116,22,GOLD,'left',3);
 tx(on?'YOUR BET: '+fmt(mySide.amount)+' (tap to cancel)':'Tap to bet '+fmt(amtOf(0))+' against Kasongo',TB.x+TB.w/2,TB.y+TB.h+20,12,on?GOLD:'#bbb','center',3);ctx.restore();
 var t=Math.ceil(timer);ctx.fillStyle=RED;ctx.fillRect(0,352,W,34);tx('PLACE YOUR BETS  ·  THE CHASE STARTS IN '+t+'s',400,376,17,'#fff','center',0);
 liveTag();ring(W-44,44,25,clamp(timer/((rs.endsAt-(rs.bettingAt||rs.endsAt-8000))/1000||8),0,1),t);ticker();
}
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
function drawReveal(t,RT){
 drawCity(bgo,false);var out0=clamp((t-(RT-.5))/.5,0,1);ctx.fillStyle='rgba(5,5,8,'+(.25*(1-out0)).toFixed(3)+')';ctx.fillRect(0,0,W,H);
 var p=clamp(t/RT,0,1),e=1-Math.pow(1-p,3);
 if(t>RT*.35&&t<RT*.75)kas.lookT=Math.max(kas.lookT,.1);
 var out=clamp((t-(RT-.5))/.5,0,1),oe=out*out*(3-2*out),vy=392+(BOT-392)*oe;
 kInfo=drawKombi(KR,vy,(t>RT*.5?(t-RT*.5)*8:0),{mode:t>RT*.5?'run':'idle',bob:Math.sin(clk*20)*(t>RT*.5?1.5:.5)});
 var tr=drawTow(-200+e*440,vy,t*8,true,t>.6);
 if(tr&&t>.6&&t<RT-.45)bubble(tr.x0+tr.w*.62,tr.y0+6,'Kasongo! Pull over!','#ffe1e2');
 ctx.save();ctx.translate(0,oe*70);ctx.fillStyle=RED;ctx.fillRect(0,392,W,30);ctx.fillStyle='#fff';ctx.fillRect(0,392,118,30);tx('BREAKING',59,413,15,RED,'center',0);tx('Tow truck spots Kasongo\'s kombi: '+fines+' unpaid parking fines!',132,414,15,'#fff','left',0);ctx.restore();
 if(t>.25){var q=clamp((t-.25)/.25,0,1)*(1-oe);ctx.save();ctx.translate(400,96);ctx.scale(1+(1-q)*1.3,1+(1-q)*1.3);ctx.rotate(-.04);ctx.globalAlpha=q;tx('TOW TRUCK IS COMING!',0,0,44,'#fff');ctx.restore()}
 if(t>RT*.55){ctx.globalAlpha=1-oe;tx('DRIVE, KASONGO, DRIVE!',400+Math.sin(clk*40)*2,142,28,'#ff5a5f');ctx.globalAlpha=1}
 ctx.save();ctx.translate(0,oe*40);ticker();ctx.restore();ctx.save();ctx.globalAlpha=1-oe;liveTag();ctx.restore();
}
function bigText(gold){
 var s=fx(m)+'x',sz=s.length>11?46:s.length>9?54:s.length>7?62:70,p=pulse();
 if(p>0){ctx.fillStyle='rgba(255,255,255,'+(0.06*p).toFixed(3)+')';ctx.fillRect(0,0,W,H)}
 ctx.save();ctx.translate(400,96);var k=1+0.07*p;ctx.scale(k,k);tx(s,0,0,sz,lun.t>0?'#ff5a5f':m>=10?GOLD:'#fff');ctx.restore();
}
function drawObs(){if(!obs)return;var x=obs.x;
 if(obs.k==='pothole'){ctx.fillStyle='#050506';ctx.beginPath();ctx.ellipse(x,BOT+2,40,9,0,0,6.3);ctx.fill();ctx.strokeStyle='#33333b';ctx.lineWidth=3;ctx.stroke()}
 else{ctx.font='54px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';ctx.textAlign='center';ctx.textBaseline='bottom';var hop=obs.k==='chicken'?Math.abs(Math.sin(clk*14))*10:obs.k==='goat'?Math.abs(Math.sin(clk*10))*5:0;ctx.fillText(obs.k==='goat'?'🐐':obs.k==='chicken'?'🐔':'🚧',x,BOT+8-hop);ctx.textBaseline='alphabetic'}}
function drawRun(cl){
 var tr=tierOf(m),gold=m>=100,t=clk;
 drawCity(off,gold);drawObs();drawParts('dust');
 var la=cl!=null?cl:(lun.t>0?Math.sin((1-lun.t/.75)*Math.PI)*.85:0);
 var kx0=KR-960*KH/459,tw=528*TH/288;
 var g=36+14*Math.sin(rt*2.3),cx=kx0-g+la*(g+tw*.25)-tw/2;lastCX=cx;
 var trk=drawTow(cx,BOT-jumpY(cjump)+Math.sin(t*17)*1.2,off/24,true,fxs.bub&&fxs.bub.w==='c');
 var tilt=tr>=3?.025+Math.sin(t*3)*.012:tr>=2?.012:0;
 kInfo=drawKombi(KR+Math.sin(t*2.1)*6,BOT-jumpY(jump),off/26,{bob:Math.sin(t*20)*1.6+(jump.t>0?-4:0),tilt:tilt,fl:tr>=3?'nitro':tr>=2?'turbo':null,mode:'run'});
 if(fxs.bub&&cl==null){var hp=fxs.bub.w==='k'?headPos():trk?[trk.x0+trk.w*.62,trk.y0+4]:[cx,BOT-TH];bubble(hp[0],hp[1]-(fxs.bub.w==='k'?jumpY(jump):jumpY(cjump)),fxs.bub.s,fxs.bub.w==='k'?'#fff':'#ffe1e2')}
 var nl=[5,8,11,16][tr];ctx.fillStyle=tr>=3?'rgba(140,200,255,.3)':'rgba(255,255,255,.2)';for(var i=0;i<nl;i++){var lx=((i*137-off*1.6)%900+900)%900-50;ctx.fillRect(lx,150+(i*53)%190,30+nl*5,2)}
 drawParts('fx');
 if(zesa.t>0){var zp=1-zesa.t/2.4,a=zp<.12?(Math.floor(clk*20)%2?.78:.1):zp>.85?(1-zp)/.15*.78:.78;ctx.fillStyle='rgba(0,0,0,'+a.toFixed(2)+')';ctx.fillRect(0,0,W,H);
  if(zp>=.12){ctx.save();ctx.shadowColor='#fff';ctx.shadowBlur=30;rr(290,152,220,58,12,'#fff');ctx.restore();drawLogo(ctx,302,160,196,42);tx('ZESA LOAD-SHEDDING!',400,246,22,'#fff');tx('Only BezBets stays on',400,270,15,'#ffd7d9','center',3)}}
 if(rt<1.1&&cl==null)tx('DRIVE, KASONGO!',400,206,40,'#ff5a5f');
 if(cl==null)bigText(gold);
 if(fxs.popT>0&&cl==null){ctx.globalAlpha=Math.min(1,fxs.popT*2);tx(fxs.popS,400,notes.length?210:150,24,tr>=3?'#8fd3ff':'#7dffb0');ctx.globalAlpha=1}
}
/* result screen: only the multiplier reached, big, with TOWED beneath it */
function drawTowed(){
 var cp=rs.crashPoint;drawCity(off,cp>=100);ctx.fillStyle='rgba(0,0,0,.45)';ctx.fillRect(0,0,W,H);
 var t2=crashT-.35,lift=clamp(t2/.6,0,1),th=.3*lift*(2-lift)+Math.sin(clk*3)*.015*lift;
 var tr=drawTow(250,BOT,null,false,t2<1.6,150);
 if(tr&&ok('kombi')){var im=IM.kombi,s=140/im.naturalHeight,px=548,py=BOT;
  ctx.save();ctx.translate(px,py);ctx.rotate(th);drawKombi((960-741)*s,(459-436.5)*s,0,{h:140,mode:'towed'});ctx.restore();
  var rx=-645*s,ry=-142*s,bx=px+rx*Math.cos(th)-ry*Math.sin(th),by=py+rx*Math.sin(th)+ry*Math.cos(th),hx=tr.x0+492*tr.s,hy=tr.y0+92*tr.s;
  ctx.strokeStyle='#222';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(hx,hy);ctx.lineTo(bx,by);ctx.stroke();ctx.strokeStyle='#888';ctx.lineWidth=1.5;ctx.stroke()}
 var s=fx(cp)+'x',sz=s.length>11?84:s.length>9?96:112,p=clamp(t2/.25,0,1),k=1.6-.6*(1-Math.pow(1-p,3));
 ctx.save();ctx.translate(400,150);ctx.scale(k,k);ctx.globalAlpha=p;ctx.shadowColor='rgba(237,28,36,.8)';ctx.shadowBlur=30;tx(s,0,0,sz,'#ff3b42','center',Math.max(6,sz/9));ctx.restore();
 var q=clamp((t2-.2)/.22,0,1);ctx.save();ctx.translate(400,212);ctx.rotate(-.05);ctx.scale(2.2-1.2*q,2.2-1.2*q);ctx.globalAlpha=q;
 rr(-118,-34,236,56,10,'rgba(255,255,255,.95)');ctx.strokeStyle=RED;ctx.lineWidth=5;rrPath(-112,-28,224,44,7);ctx.stroke();tx('TOWED!',0,8,40,RED,'center',0);ctx.restore();
 var nx=rs.nextAt&&rs.crashedAt?clamp((B.now()-rs.crashedAt)/(rs.nextAt-rs.crashedAt),0,1):0;ctx.fillStyle='rgba(255,255,255,.12)';ctx.fillRect(0,H-5,W,5);ctx.fillStyle=RED;ctx.fillRect(0,H-5,W*nx,5);
}
function drawMax(){
 drawCity(off,true);kInfo=drawKombi(600,BOT,off/26,{mode:'win',bob:Math.sin(clk*20)*1.6,fl:'nitro'});
 var q=Math.min(1,crashT/.3);ctx.save();ctx.translate(400,140);ctx.scale(.5+.5*q,.5+.5*q);tx('100,000.00x',0,0,96,GOLD,'center',10);ctx.restore();
 tx('MAX WIN!',400,206,40,'#fff');
 if(Math.random()<.3)burst(Math.random()*W,-10,3,true);
}
function hud(){
 if(fxs.distT>0&&state==='run'){var e=Math.min(1,(2.6-fxs.distT)*5,fxs.distT*3),x=16-(1-e)*280,gold=m>=100;rr(x,16,250,46,8,'rgba(8,8,10,.9)');ctx.fillStyle=gold?GOLD:RED;ctx.fillRect(x,16,6,46);tx('ENTERING',x+20,33,11,'#9a9aa6','left',0);tx(fxs.distS,x+20,54,18,'#fff','left',0)}
 if(fxs.mileT>0&&state==='run'){var mp=1-fxs.mileT/1.4,s=1.6-.6*Math.min(1,mp*5);ctx.save();ctx.globalAlpha=Math.min(1,fxs.mileT*3);ctx.translate(400,zesa.t>0?318:250);ctx.scale(s,s);tx(fxs.mileS,0,0,40,GOLD);ctx.restore()}
 var by0=bonusShown?56:16;
 if(mySide&&mySide.result===0&&state==='run'){rr(W-196,by0,180,26,13,'rgba(0,0,0,.7)');tx('🚛 TOW BET: before 2.00x',W-106,by0+18,12,'#ffd7d9','center',0)}
 if(bonusShown&&state!=='crash'){var bp=.5+.5*Math.sin(clk*6);ctx.save();ctx.lineWidth=8;ctx.strokeStyle='rgba(255,200,61,'+(.5+.35*bp).toFixed(2)+')';ctx.shadowColor=GOLD;ctx.shadowBlur=24;ctx.strokeRect(4,4,W-8,H-8);ctx.restore();rr(W-196,16,180,32,16,'rgba(40,28,0,.85)');tx('★ GOLDEN x'+rs.bonus+' WINS',W-106,38,15,GOLD,'center',0)}
}
function draw(){
 ctx.setTransform(DPR,0,0,DPR,0,0);ctx.clearRect(0,0,W,H);
 if(!ready||!rs||rs.phase==='waiting'){ctx.fillStyle='#0a0a0c';ctx.fillRect(0,0,W,H);tx(conn==='offline'?'Connecting to the game server…':'Loading Kasongo Kombi Chase…',400,230,24,RED);return}
 ctx.save();if(fxs.shake>0)ctx.translate((Math.random()-.5)*fxs.shake,(Math.random()-.5)*fxs.shake);
 if(state==='bet')drawBet();
 else if(state==='alert'){var now=B.now();if(rs.bonus>1&&now<rs.revealAt)drawBonusIntro(alertT,(rs.revealAt-rs.introAt)/1000);else drawReveal((now-(rs.revealAt||rs.introAt))/1000,Math.max(.6,(rs.startsAt-(rs.revealAt||rs.introAt))/1000))}
 else if(state==='run')drawRun(null);
 else if(maxed)drawMax();
 else if(crashT<.35)drawRun(crashT/.35*1.2);else drawTowed();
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
  var s1=hist.slice(0,20).map(chipHtml).join(''),h=$('hist');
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
