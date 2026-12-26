/* Vulcain : neige dynamique (fêtes de fin d'année)
   - Version légère : peu de flocons, discrets. Un seul fichier, aucune image, aucune dépendance.
   - Active du 1er décembre au 6 janvier (ou en forçant : ?neige=1 ou window.NEIGE_FORCE=true).
   - Désactivable : ?neige=off. Coupée si l'appareil demande de réduire les animations.
   - Le canvas ne capte aucun clic (pointer-events:none). */
(function(){
'use strict';
var params=new URLSearchParams(location.search);
var now=new Date(),m=now.getMonth(),d=now.getDate();
var season=(m===11)||(m===0&&d<=6);
var force=params.get('neige')==='1'||window.NEIGE_FORCE===true;
if(params.get('neige')==='off'||(!season&&!force))return;
if(window.matchMedia&&matchMedia('(prefers-reduced-motion:reduce)').matches&&!force)return;

var c=document.createElement('canvas');c.id='neige';c.setAttribute('aria-hidden','true');
c.style.cssText='position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:2147483000';
document.body.appendChild(c);
var x=c.getContext('2d');
var W=0,H=0,dpr=Math.min(window.devicePixelRatio||1,1.5);
function size(){W=innerWidth;H=innerHeight;c.width=Math.round(W*dpr);c.height=Math.round(H*dpr);target()}

/* mode clair / sombre : lu sur la page */
function mode(){
  var p=document.getElementById('phone');if(p&&p.dataset.mode)return p.dataset.mode;
  var t=document.documentElement.dataset.theme;
  if(t==='clair')return'day';
  if(t==='sombre')return'night';
  return(window.matchMedia&&matchMedia('(prefers-color-scheme:light)').matches)?'day':'night';
}

/* sprites pré-dessinés */
var spr={},sprMode='';
function mk(w,h,fn){var o=document.createElement('canvas');o.width=Math.ceil(w*dpr);o.height=Math.ceil(h*dpr);var g=o.getContext('2d');g.scale(dpr,dpr);fn(g,w,h);return o}
function build(md){
  var day=md==='day';spr={};
  [1.2,1.8,2.5,3.3].forEach(function(r,i){spr['f'+i]=mk(r*2+6,r*2+6,function(g,w){var q=w/2;
    if(day){g.shadowColor='rgba(70,110,170,.55)';g.shadowBlur=2.5;g.fillStyle='#fff';g.beginPath();g.arc(q,q,r,0,7);g.fill();g.shadowBlur=0;g.strokeStyle='rgba(100,135,185,.45)';g.lineWidth=.7;g.stroke()}
    else{var gr=g.createRadialGradient(q,q,0,q,q,r*1.6);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.55,'rgba(255,255,255,.95)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.beginPath();g.arc(q,q,r*1.6,0,7);g.fill()}})});
  [8,12].forEach(function(r,i){spr['b'+i]=mk(r*2+4,r*2+4,function(g,w){var q=w/2,gr=g.createRadialGradient(q,q,0,q,q,r);
    if(day){gr.addColorStop(0,'rgba(255,255,255,.95)');gr.addColorStop(.7,'rgba(255,255,255,.7)');gr.addColorStop(1,'rgba(150,180,220,0)')}
    else{gr.addColorStop(0,'rgba(255,255,255,.55)');gr.addColorStop(.65,'rgba(235,245,255,.35)');gr.addColorStop(1,'rgba(235,245,255,0)')}
    g.fillStyle=gr;g.beginPath();g.arc(q,q,r,0,7);g.fill()})});
  sprMode=md}

/* flocons */
var F=[];
function flake(initial){
  var z=Math.random(),t,s=1,a,vy,sw;
  if(z<.55){t='f'+(Math.random()<.65?0:1);a=.35+Math.random()*.25;vy=.4+Math.random()*.3;sw=.25}
  else if(z<.93){t='f'+(Math.random()<.6?2:1);a=.55+Math.random()*.25;vy=.75+Math.random()*.45;sw=.55}
  else{t='b0';a=.5;vy=1.3+Math.random()*.7;sw=.9}
  return{x:Math.random()*(W+120)-60,y:initial?Math.random()*H:-30-Math.random()*H*.3,z:z,t:t,s:s,a:a,vy:vy,sw:sw,ph:Math.random()*6.28,pf:.6+Math.random()*1.1,rot:Math.random()*6.28,vr:(Math.random()-.5)*.03,ex:0,ey:0}}
function target(){var n=Math.max(45,Math.min(120,Math.round(W*H/(390*844)*80)));while(F.length<n)F.push(flake(true));if(F.length>n)F.length=n}

/* vent, défilement, doigt, inclinaison */
var gust=0,gdir=1,tilt=0,sv=0,px=-999,py=-999,pvx=0,pvy=0,lp=0,last=0,lastTop=new WeakMap();
document.addEventListener('scroll',function(e){var t=e.target;if(!t||t.scrollTop===undefined)return;var p=lastTop.get(t)||0;sv+=t.scrollTop-p;lastTop.set(t,t.scrollTop)},true);
addEventListener('pointermove',function(e){var n=performance.now(),dt=Math.max(8,n-lp);pvx=(e.clientX-px)/dt*16;pvy=(e.clientY-py)/dt*16;px=e.clientX;py=e.clientY;lp=n},{passive:true});
document.addEventListener('pointerleave',function(){px=py=-999});
addEventListener('pointerdown',function(){gust+=.8;gdir=Math.random()<.5?-1:1},{passive:true});
addEventListener('deviceorientation',function(e){if(e.gamma!=null)tilt=Math.max(-1,Math.min(1,e.gamma/35))});
setInterval(function(){if(Math.random()<.4){gust+=.5+Math.random()*.9;gdir=Math.random()<.5?-1:1}},7000);

function frame(ts){
  requestAnimationFrame(frame);
  if(document.hidden)return;
  var dt=Math.min(40,ts-(last||ts))/16.67;last=ts;
  var md=mode();if(md==='int'){x.clearRect(0,0,c.width,c.height);return}
  if(md!==sprMode)build(md);
  var wind=(Math.sin(ts*.00031)*.6+Math.sin(ts*.00083+2)*.4)*.4+.15+gust*gdir*.45+tilt*1.4;
  gust*=Math.pow(.985,dt);sv*=Math.pow(.88,dt);
  x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,c.width,c.height);x.setTransform(dpr,0,0,dpr,0,0);
  var am=md==='day'?.92:1;
  for(var i=0;i<F.length;i++){var f=F[i],dz=.35+f.z*1.25;
    f.ph+=.012*f.pf*dt;
    var vx=wind*dz+Math.sin(f.ph)*f.sw*(.6+f.z)+f.ex,vy=f.vy*.85*dt-sv*f.z*.4+f.ey;
    var dx=f.x-px,dy=f.y-py,d2=dx*dx+dy*dy;
    if(d2<6400&&px>-900){var k=1-Math.sqrt(d2)/80;f.ex+=pvx*k*.10*dz+dx/80*k*.35;f.ey+=pvy*k*.06*dz+dy/80*k*.25}
    f.ex*=Math.pow(.95,dt);f.ey*=Math.pow(.95,dt);
    f.x+=vx*dt;f.y+=vy;f.rot+=f.vr*dt;
    if(f.y>H+30||f.y<-80){var up=f.y<0,n=flake(false);for(var kk in n)f[kk]=n[kk];f.y=up?H+20:-20;if(up)f.vy=Math.abs(f.vy)}
    if(f.x>W+70)f.x=-60;else if(f.x<-70)f.x=W+60;
    x.globalAlpha=f.a*am;
    var s=spr[f.t];if(!s)continue;var w=s.width/dpr,h=s.height/dpr;
    x.drawImage(s,f.x-w/2,f.y-h/2,w,h)}
  x.globalAlpha=1}

size();addEventListener('resize',size);
requestAnimationFrame(frame);
})();
