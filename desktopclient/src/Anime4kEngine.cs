using System;

namespace WonderWatchDesktop
{
    internal static class Anime4kEngine
    {
        public static string GetDocumentCreatedScript()
        {
            // Preload into every child/nested iframe automatically (never runs in top-level watch.html)
            return "if(window!==window.top){" + Script + "}";
        }

        public static string GetApplyScript(string mode)
        {
            string safeMode = (mode == "fast" || mode == "hq") ? mode : "off";
            return Script + "\n;if(typeof window.__wwSetAnime4kMode==='function'){window.__wwSetAnime4kMode('" + safeMode + "');}";
        }

        // Authentic multi-pass WebGL Anime4K + FidelityFX CAS upscaling engine.
        // - Mode A (Fast): Ink Line Darken/Restore -> Sobel Gradient -> Push-Grad + CAS Upscale
        // - Mode B (HQ):   Bilateral Cel Deblock -> Ink Line Darken/Restore -> Sobel -> Push-Grad + CAS 4K Upscale
        // - Deep Shadow DOM discovery + 900ms polling + child iframe postMessage cascade
        // - preserveDrawingBuffer:true so paused/24fps anime frames never flicker or clear
        // - ShadowRoot-safe positioning, bare-<video> fullscreen guard, CORS SVG fallback, & lag watchdog
        public const string Script = @"(function(){
if(window.__WW_A4K_ENGINE_LOADED__){return;}
window.__WW_A4K_ENGINE_LOADED__=true;

var VS='attribute vec2 a_pos;varying vec2 v_uv;void main(){v_uv=a_pos*0.5+0.5;gl_Position=vec4(a_pos,0.0,1.0);}';

// Pass 0 (HQ): Edge-preserving bilateral cel de-block / mosquito-noise cleaner
var FS_RESTORE=
'precision highp float;uniform sampler2D u_tex;uniform vec2 u_pt;varying vec2 v_uv;'+
'float lum(vec3 c){return dot(c,vec3(0.299,0.587,0.114));}'+
'void main(){'+
'  vec3 c=texture2D(u_tex,v_uv).rgb;float lc=lum(c);'+
'  vec3 sum=c*2.5;float wsum=2.5;'+
'  for(int dy=-1;dy<=1;dy++){'+
'    for(int dx=-1;dx<=1;dx++){'+
'      if(dx==0&&dy==0)continue;'+
'      vec3 s=texture2D(u_tex,v_uv+vec2(float(dx),float(dy))*u_pt).rgb;'+
'      float d=abs(lum(s)-lc)+length(s-c)*0.5;'+
'      float w=exp(-d*d*36.0);'+
'      sum+=s*w;wsum+=w;'+
'    }'+
'  }'+
'  vec3 res=sum/wsum;'+
'  gl_FragColor=vec4(res,lum(res));'+
'}';

// Pass 1: Anime4K Ink Line Darkening & Outline Restoration
var FS_DARKEN=
'precision highp float;uniform sampler2D u_tex;uniform vec2 u_pt;uniform float u_strength;varying vec2 v_uv;'+
'float lum(vec3 c){return dot(c,vec3(0.299,0.587,0.114));}'+
'void main(){'+
'  vec3 c=texture2D(u_tex,v_uv).rgb;float lc=lum(c);'+
'  float n=lum(texture2D(u_tex,v_uv+vec2(0.0,-u_pt.y)).rgb);'+
'  float s=lum(texture2D(u_tex,v_uv+vec2(0.0, u_pt.y)).rgb);'+
'  float w=lum(texture2D(u_tex,v_uv+vec2(-u_pt.x,0.0)).rgb);'+
'  float e=lum(texture2D(u_tex,v_uv+vec2( u_pt.x,0.0)).rgb);'+
'  float nw=lum(texture2D(u_tex,v_uv+vec2(-u_pt.x,-u_pt.y)).rgb);'+
'  float ne=lum(texture2D(u_tex,v_uv+vec2( u_pt.x,-u_pt.y)).rgb);'+
'  float sw=lum(texture2D(u_tex,v_uv+vec2(-u_pt.x, u_pt.y)).rgb);'+
'  float se=lum(texture2D(u_tex,v_uv+vec2( u_pt.x, u_pt.y)).rgb);'+
'  float blurL=(lc*4.0+(n+s+w+e)*2.0+(nw+ne+sw+se))/16.0;'+
'  float darkDiff=clamp(blurL-lc,0.0,0.35);'+
'  vec3 darkened=clamp(c-vec3(darkDiff*u_strength),0.0,1.0);'+
'  gl_FragColor=vec4(darkened,lum(darkened));'+
'}';

// Pass 2: 3x3 Sobel gradient magnitude stored in alpha
var FS_SOBEL=
'precision highp float;uniform sampler2D u_tex;uniform vec2 u_pt;varying vec2 v_uv;'+
'float L(float dx,float dy){return texture2D(u_tex,v_uv+vec2(dx,dy)*u_pt).a;}'+
'void main(){'+
'  vec3 c=texture2D(u_tex,v_uv).rgb;'+
'  float tl=L(-1.0,-1.0),tc=L(0.0,-1.0),tr=L(1.0,-1.0);'+
'  float ml=L(-1.0, 0.0),              mr=L(1.0, 0.0);'+
'  float bl=L(-1.0, 1.0),bc=L(0.0, 1.0),br=L(1.0, 1.0);'+
'  float gx=(-tl-2.0*ml-bl)+(tr+2.0*mr+br);'+
'  float gy=(-tl-2.0*tc-tr)+(bl+2.0*bc+br);'+
'  float g=clamp(sqrt(gx*gx+gy*gy),0.0,1.0);'+
'  gl_FragColor=vec4(c,g);'+
'}';

// Pass 3: Anime4K Directional Push-Grad + FidelityFX CAS Upscaler
var FS_UPSCALE=
'precision highp float;uniform sampler2D u_tex;uniform vec2 u_pt;uniform float u_sharp;uniform float u_push;uniform float u_flipY;varying vec2 v_uv;'+
'vec4 S(vec2 uv,float dx,float dy){return texture2D(u_tex,uv+vec2(dx,dy)*u_pt);}'+
'void main(){'+
'  vec2 uv=vec2(v_uv.x,u_flipY>0.5?1.0-v_uv.y:v_uv.y);'+
'  vec4 mc=S(uv,0.0,0.0);'+
'  vec4 n=S(uv,0.0,-1.0),s=S(uv,0.0,1.0),w=S(uv,-1.0,0.0),e=S(uv,1.0,0.0);'+
'  vec4 tl=S(uv,-1.0,-1.0),tr=S(uv,1.0,-1.0),bl=S(uv,-1.0,1.0),br=S(uv,1.0,1.0);'+
'  vec3 col=mc.rgb;float g=mc.a;'+
'  if(g>0.05){'+
'    float gN=(tl.a+n.a+tr.a)/3.0,gS=(bl.a+s.a+br.a)/3.0;'+
'    float gW=(tl.a+w.a+bl.a)/3.0,gE=(tr.a+e.a+br.a)/3.0;'+
'    if(gN>g&&gN>gS)col=mix(col,n.rgb,u_push*clamp(gN-g,0.0,0.65));'+
'    else if(gS>g&&gS>gN)col=mix(col,s.rgb,u_push*clamp(gS-g,0.0,0.65));'+
'    if(gW>g&&gW>gE)col=mix(col,w.rgb,u_push*clamp(gW-g,0.0,0.65));'+
'    else if(gE>g&&gE>gW)col=mix(col,e.rgb,u_push*clamp(gE-g,0.0,0.65));'+
'  }'+
'  vec3 mn=min(col,min(min(n.rgb,s.rgb),min(w.rgb,e.rgb)));'+
'  vec3 mx=max(col,max(max(n.rgb,s.rgb),max(w.rgb,e.rgb)));'+
'  vec3 amp=sqrt(clamp(min(mn,vec3(1.0)-mx)/max(mx,vec3(0.0001)),0.0,1.0));'+
'  vec3 wt=amp*(-u_sharp);'+
'  vec3 rcpW=1.0/(1.0+4.0*wt);'+
'  vec3 cas=clamp((col+(n.rgb+s.rgb+w.rgb+e.rgb)*wt)*rcpW,0.0,1.0);'+
'  vec3 outCol=clamp((cas-0.5)*1.04+0.5,0.0,1.0);'+
'  gl_FragColor=vec4(outCol,1.0);'+
'}';

var state={
  mode:'off',
  video:null,
  canvas:null,
  gl:null,
  progs:null,
  vbo:null,
  vidTex:null,
  fboA:null,texA:null,
  fboB:null,texB:null,
  fboW:0,fboH:0,
  rafId:0,
  rvfcId:0,
  ro:null,
  mo:null,
  pollTimer:0,
  lastVidTime:-1,
  slowStreak:0,
  running:false,
  hasPaintedWebgl:false,
  lastStatusAt:0,
  usingSvgFallback:false,
  svgEl:null,
  maxOutW:(/Android|Mobile/i.test(navigator.userAgent)?2560:3840),
  maxOutH:(/Android|Mobile/i.test(navigator.userAgent)?1440:2160)
};

function notifyHost(status,detail){
  try{
    window.top.postMessage({source:'wonderwatch_a4k_status',mode:state.mode,status:status,detail:detail||''},'*');
  }catch(_){}
}

function forwardToChildIframes(mode){
  try{
    var iframes=document.querySelectorAll('iframe');
    for(var i=0;i<iframes.length;i++){
      try{
        if(iframes[i].contentWindow){
          iframes[i].contentWindow.postMessage({source:'wonderwatch_a4k',mode:mode},'*');
        }
      }catch(_){}
    }
  }catch(_){}
}

function compileShader(gl,type,src){
  var sh=gl.createShader(type);
  gl.shaderSource(sh,src);
  gl.compileShader(sh);
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function makeProg(gl,fsSrc){
  var vs=compileShader(gl,gl.VERTEX_SHADER,VS);
  var fs=compileShader(gl,gl.FRAGMENT_SHADER,fsSrc);
  if(!vs||!fs)return null;
  var p=gl.createProgram();
  gl.attachShader(p,vs);gl.attachShader(p,fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);gl.deleteShader(fs);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)){
    gl.deleteProgram(p);
    return null;
  }
  return {
    prog:p,
    aPos:gl.getAttribLocation(p,'a_pos'),
    uTex:gl.getUniformLocation(p,'u_tex'),
    uPt:gl.getUniformLocation(p,'u_pt'),
    uStrength:gl.getUniformLocation(p,'u_strength'),
    uSharp:gl.getUniformLocation(p,'u_sharp'),
    uPush:gl.getUniformLocation(p,'u_push'),
    uFlipY:gl.getUniformLocation(p,'u_flipY')
  };
}

function createTex(gl,w,h){
  var t=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,t);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  if(w>0&&h>0){
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  }
  return t;
}

function ensureFbos(gl,w,h){
  if(state.fboW===w&&state.fboH===h&&state.fboA&&state.fboB)return;
  if(state.fboA)gl.deleteFramebuffer(state.fboA);
  if(state.fboB)gl.deleteFramebuffer(state.fboB);
  if(state.texA)gl.deleteTexture(state.texA);
  if(state.texB)gl.deleteTexture(state.texB);
  state.texA=createTex(gl,w,h);
  state.fboA=gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,state.fboA);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,state.texA,0);
  state.texB=createTex(gl,w,h);
  state.fboB=gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,state.fboB);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,state.texB,0);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  state.fboW=w;state.fboH=h;
}

function removeSvgFallback(){
  if(state.video&&state.usingSvgFallback){
    try{state.video.style.removeProperty('filter');}catch(_){}
  }
  state.usingSvgFallback=false;
  if(state.svgEl&&state.svgEl.parentNode){
    try{state.svgEl.parentNode.removeChild(state.svgEl);}catch(_){}
  }
  state.svgEl=null;
}

function applySvgFallback(video){
  teardownWebGL(false);
  if(!video)return;
  removeSvgFallback();
  var isHq=state.mode==='hq';
  var k=isHq?'-0.55':'-0.38';
  var c=isHq?'3.20':'2.52';
  var ns='http://www.w3.org/2000/svg';
  var svg=document.createElementNS(ns,'svg');
  svg.setAttribute('style','position:fixed;width:0;height:0;pointer-events:none;opacity:0;');
  svg.innerHTML='<defs><filter id=""ww-a4k-svg-f"" color-interpolation-filters=""sRGB""><feConvolveMatrix order=""3"" kernelMatrix=""0 '+k+' 0 '+k+' '+c+' '+k+' 0 '+k+' 0"" preserveAlpha=""true""/></filter></defs>';
  var root=(typeof video.getRootNode==='function')?video.getRootNode():document;
  var host=(root&&root!==document&&root.appendChild)?root:(document.body||document.documentElement);
  host.appendChild(svg);
  state.svgEl=svg;
  state.usingSvgFallback=true;
  video.style.setProperty('filter','url(#ww-a4k-svg-f) contrast('+(isHq?'1.06':'1.03')+') saturate('+(isHq?'1.06':'1.03')+')','important');
  notifyHost('active_svg','GPU Edge-Restore ('+(isHq?'HQ':'Fast')+') active — CORS-protected stream');
}

function teardownWebGL(clearSvg){
  state.running=false;
  state.hasPaintedWebgl=false;
  if(state.rafId){cancelAnimationFrame(state.rafId);state.rafId=0;}
  if(state.rvfcId&&state.video&&state.video.cancelVideoFrameCallback){
    try{state.video.cancelVideoFrameCallback(state.rvfcId);}catch(_){}
    state.rvfcId=0;
  }
  if(state.ro){try{state.ro.disconnect();}catch(_){}state.ro=null;}
  if(state.video){
    try{state.video.style.removeProperty('opacity');}catch(_){}
  }
  if(state.gl){
    try{
      var ext=state.gl.getExtension('WEBGL_lose_context');
      if(ext)ext.loseContext();
    }catch(_){}
  }
  if(state.canvas&&state.canvas.parentNode){
    try{state.canvas.parentNode.removeChild(state.canvas);}catch(_){}
  }
  state.canvas=null;state.gl=null;state.progs=null;state.vbo=null;state.vidTex=null;
  state.fboA=null;state.fboB=null;state.texA=null;state.texB=null;state.fboW=0;state.fboH=0;
  state.lastVidTime=-1;state.slowStreak=0;
  if(clearSvg!==false)removeSvgFallback();
}

function getRefElement(v){
  var p=v.parentNode;
  if(p&&p.nodeType===1)return p;
  if(p&&p.host&&p.host.nodeType===1)return p.host;
  return null;
}

function syncCanvasLayout(){
  var v=state.video,c=state.canvas;
  if(!v||!c)return false;
  var vw=v.videoWidth||0,vh=v.videoHeight||0;
  if(vw<16||vh<16)return false;
  var vr=v.getBoundingClientRect();
  var boxW=vr.width||v.clientWidth||v.offsetWidth||0;
  var boxH=vr.height||v.clientHeight||v.offsetHeight||0;
  if(boxW<16||boxH<16)return false;

  var vidAspect=vw/vh;
  var boxAspect=boxW/boxH;
  var drawW=boxW,drawH=boxH,offX=0,offY=0;
  if(boxAspect>vidAspect){
    drawH=boxH;
    drawW=boxH*vidAspect;
    offX=(boxW-drawW)*0.5;
  }else{
    drawW=boxW;
    drawH=boxW/vidAspect;
    offY=(boxH-drawH)*0.5;
  }

  var refEl=getRefElement(v);
  var pr=refEl?refEl.getBoundingClientRect():vr;
  var left=(vr.left-pr.left)+offX;
  var top=(vr.top-pr.top)+offY;
  c.style.setProperty('left',left+'px','important');
  c.style.setProperty('top',top+'px','important');
  c.style.setProperty('width',drawW+'px','important');
  c.style.setProperty('height',drawH+'px','important');
  try{
    var vz=getComputedStyle(v).zIndex;
    if(vz&&vz!=='auto')c.style.setProperty('z-index',vz,'important');
    else c.style.removeProperty('z-index');
  }catch(_){}

  var dpr=Math.min(window.devicePixelRatio||1,2);
  var targetScale=(state.mode==='hq')?Math.max(dpr,1.5):Math.max(dpr,1.25);
  var cw=Math.min(state.maxOutW,Math.max(vw,Math.round(drawW*targetScale)));
  var ch=Math.min(state.maxOutH,Math.max(vh,Math.round(drawH*targetScale)));
  if(c.width!==cw||c.height!==ch){
    c.width=cw;c.height=ch;
  }
  return true;
}

function drawPass(gl,p,inTex,outFbo,w,h,ptX,ptY,strength,sharp,push,flipY){
  gl.bindFramebuffer(gl.FRAMEBUFFER,outFbo);
  gl.viewport(0,0,w,h);
  gl.useProgram(p.prog);
  gl.bindBuffer(gl.ARRAY_BUFFER,state.vbo);
  gl.enableVertexAttribArray(p.aPos);
  gl.vertexAttribPointer(p.aPos,2,gl.FLOAT,false,0,0);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D,inTex);
  gl.uniform1i(p.uTex,0);
  if(p.uPt)gl.uniform2f(p.uPt,ptX,ptY);
  if(p.uStrength)gl.uniform1f(p.uStrength,strength);
  if(p.uSharp)gl.uniform1f(p.uSharp,sharp);
  if(p.uPush)gl.uniform1f(p.uPush,push);
  if(p.uFlipY)gl.uniform1f(p.uFlipY,flipY);
  gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
}

function renderOneFrame(){
  if(!state.running||!state.video||!state.gl||state.mode==='off')return;
  var v=state.video,gl=state.gl,P=state.progs;
  var fsEl=document.fullscreenElement||document.webkitFullscreenElement;
  if(fsEl===v){
    try{v.style.removeProperty('opacity');}catch(_){}
    return;
  }
  if(v.readyState<2||v.videoWidth<16||v.videoHeight<16)return;
  if(!syncCanvasLayout())return;

  var t0=performance.now();
  var vw=v.videoWidth,vh=v.videoHeight;
  var maxProcW=(state.mode==='hq')?1920:1280;
  var procScale=Math.min(1.0,maxProcW/vw);
  var pw=Math.max(16,Math.round(vw*procScale));
  var ph=Math.max(16,Math.round(vh*procScale));
  ensureFbos(gl,pw,ph);

  try{
    gl.bindTexture(gl.TEXTURE_2D,state.vidTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,v);
  }catch(e){
    applySvgFallback(v);
    return;
  }

  var px=1.0/pw,py=1.0/ph;
  if(state.mode==='hq'){
    // Mode B (HQ): Bilateral Cel Deblock -> Ink Line Darken -> Sobel -> Push-Grad + CAS 4K
    drawPass(gl,P.restore,state.vidTex,state.fboA,pw,ph,px,py,0,0,0,0);
    drawPass(gl,P.darken,state.texA,state.fboB,pw,ph,px,py,0.85,0,0,0);
    drawPass(gl,P.sobel,state.texB,state.fboA,pw,ph,px,py,0,0,0,0);
    drawPass(gl,P.upscale,state.texA,null,state.canvas.width,state.canvas.height,px,py,0,0.195,0.65,1.0);
  }else{
    // Mode A (Fast): Ink Line Darken -> Sobel -> Push-Grad + CAS Upscale
    drawPass(gl,P.darken,state.vidTex,state.fboA,pw,ph,px,py,0.58,0,0,0);
    drawPass(gl,P.sobel,state.texA,state.fboB,pw,ph,px,py,0,0,0,0);
    drawPass(gl,P.upscale,state.texB,null,state.canvas.width,state.canvas.height,px,py,0,0.16,0.45,1.0);
  }

  // Hide native video layer ONLY after a real WebGL frame has painted
  v.style.setProperty('opacity','0.001','important');
  var elapsed=performance.now()-t0;

  var now=Date.now();
  if(!state.hasPaintedWebgl||(now-state.lastStatusAt)>4000){
    state.hasPaintedWebgl=true;
    state.lastStatusAt=now;
    var tag=state.mode==='hq'?'Mode B HQ':'Mode A Fast';
    notifyHost('active_webgl','WebGL Active ('+tag+') • '+vw+'x'+vh+' → '+state.canvas.width+'x'+state.canvas.height+' • '+elapsed.toFixed(1)+' ms');
  }

  if(elapsed>38){
    state.slowStreak++;
    if(state.slowStreak>=30){
      state.slowStreak=0;
      if(state.mode==='hq'){
        state.mode='fast';
        state.lastStatusAt=0;
        notifyHost('stepdown_fast','Stepped down to Mode A (Fast) to keep playback smooth');
      }else{
        state.mode='off';
        teardownWebGL(true);
        notifyHost('auto_disabled','Auto-disabled to prevent lag on this device');
        return;
      }
    }
  }else{
    state.slowStreak=Math.max(0,state.slowStreak-2);
  }
}

function scheduleNextFrame(){
  if(!state.running||!state.video||state.mode==='off')return;
  var v=state.video;
  if(typeof v.requestVideoFrameCallback==='function'){
    state.rvfcId=v.requestVideoFrameCallback(function(){
      state.rvfcId=0;
      renderOneFrame();
      scheduleNextFrame();
    });
  }else{
    state.rafId=requestAnimationFrame(function(){
      state.rafId=0;
      if(v.currentTime!==state.lastVidTime||!state.hasPaintedWebgl){
        state.lastVidTime=v.currentTime;
        renderOneFrame();
      }
      scheduleNextFrame();
    });
  }
}

function attachToVideo(video){
  if(!video||state.mode==='off')return;
  if(state.video===video&&(state.running||state.usingSvgFallback))return;
  teardownWebGL(true);
  state.video=video;

  var parent=video.parentNode;
  if(!parent)return;
  var refEl=getRefElement(video);
  if(refEl){
    try{
      if(getComputedStyle(refEl).position==='static'){
        refEl.style.position='relative';
      }
    }catch(_){}
  }

  var canvas=document.createElement('canvas');
  canvas.setAttribute('data-ww-anime4k','1');
  canvas.style.cssText='position:absolute!important;pointer-events:none!important;background:transparent!important;display:block!important;visibility:visible!important;opacity:1!important;margin:0!important;padding:0!important;border:0!important;max-width:none!important;max-height:none!important;';
  parent.insertBefore(canvas,video.nextSibling);

  var opts={alpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:true,powerPreference:'high-performance'};
  var gl=canvas.getContext('webgl2',opts)||canvas.getContext('webgl',opts)||canvas.getContext('experimental-webgl',opts);
  if(!gl){
    if(canvas.parentNode)canvas.parentNode.removeChild(canvas);
    applySvgFallback(video);
    return;
  }

  var progs={
    restore:makeProg(gl,FS_RESTORE),
    darken:makeProg(gl,FS_DARKEN),
    sobel:makeProg(gl,FS_SOBEL),
    upscale:makeProg(gl,FS_UPSCALE)
  };
  if(!progs.restore||!progs.darken||!progs.sobel||!progs.upscale){
    if(canvas.parentNode)canvas.parentNode.removeChild(canvas);
    applySvgFallback(video);
    return;
  }

  var vbo=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,vbo);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);

  state.canvas=canvas;
  state.gl=gl;
  state.progs=progs;
  state.vbo=vbo;
  state.vidTex=createTex(gl,0,0);
  state.running=true;
  state.hasPaintedWebgl=false;
  state.lastStatusAt=0;

  canvas.addEventListener('webglcontextlost',function(ev){
    ev.preventDefault();
    state.mode='off';
    teardownWebGL(true);
    notifyHost('context_lost','WebGL context lost — Anime4K disabled safely');
  },false);

  if(typeof ResizeObserver==='function'){
    state.ro=new ResizeObserver(function(){syncCanvasLayout();renderOneFrame();});
    state.ro.observe(video);
  }
  video.addEventListener('loadeddata',function(){syncCanvasLayout();renderOneFrame();});
  video.addEventListener('canplay',function(){syncCanvasLayout();renderOneFrame();});
  video.addEventListener('play',function(){syncCanvasLayout();renderOneFrame();});
  video.addEventListener('playing',function(){syncCanvasLayout();renderOneFrame();});
  video.addEventListener('pause',function(){renderOneFrame();});
  video.addEventListener('seeked',function(){renderOneFrame();});
  document.addEventListener('fullscreenchange',function(){setTimeout(function(){syncCanvasLayout();renderOneFrame();},90);});
  window.addEventListener('resize',function(){syncCanvasLayout();renderOneFrame();});

  syncCanvasLayout();
  renderOneFrame();
  scheduleNextFrame();
}

function collectVideos(root,out){
  if(!root||!root.querySelectorAll)return;
  var vids=root.querySelectorAll('video');
  for(var i=0;i<vids.length;i++)out.push(vids[i]);
  var all=root.querySelectorAll('*');
  for(var j=0;j<all.length;j++){
    if(all[j].shadowRoot)collectVideos(all[j].shadowRoot,out);
  }
}

function findBestVideo(){
  var vids=[];
  collectVideos(document,vids);
  var best=null,bestArea=-1;
  for(var i=0;i<vids.length;i++){
    var v=vids[i];
    var r=v.getBoundingClientRect();
    var area=r.width*r.height;
    if(area>bestArea){bestArea=area;best=v;}
  }
  return best;
}

function ensureObserver(){
  if(!state.mo&&document.documentElement){
    state.mo=new MutationObserver(function(){
      if(state.mode==='off')return;
      var v=findBestVideo();
      if(v&&v!==state.video)attachToVideo(v);
    });
    state.mo.observe(document.documentElement,{childList:true,subtree:true});
  }
  if(!state.pollTimer){
    state.pollTimer=setInterval(function(){
      if(state.mode==='off')return;
      var v=findBestVideo();
      if(v){
        if(v!==state.video||(!state.running&&!state.usingSvgFallback)){
          attachToVideo(v);
        }else if(state.running&&!state.hasPaintedWebgl&&v.readyState>=2){
          renderOneFrame();
        }
      }
      forwardToChildIframes(state.mode);
    },900);
  }
}

window.__wwSetAnime4kMode=function(mode){
  var next=(mode==='fast'||mode==='hq')?mode:'off';
  state.mode=next;
  forwardToChildIframes(next);
  if(next==='off'){
    teardownWebGL(true);
    state.video=null;
    notifyHost('off','Anime4K off');
    return;
  }
  ensureObserver();
  var v=findBestVideo();
  if(v){
    if(state.usingSvgFallback){
      applySvgFallback(v);
    }else if(state.video===v&&state.running){
      state.lastStatusAt=0;
      syncCanvasLayout();
      renderOneFrame();
    }else{
      attachToVideo(v);
    }
  }
};

window.addEventListener('message',function(ev){
  try{
    var d=typeof ev.data==='string'?JSON.parse(ev.data):ev.data;
    if(d&&d.source==='wonderwatch_a4k'&&typeof d.mode==='string'){
      window.__wwSetAnime4kMode(d.mode);
    }
  }catch(_){}
});
})();";
    }
}
