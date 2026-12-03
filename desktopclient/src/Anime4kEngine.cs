using System;

namespace WonderWatchDesktop
{
    internal static class Anime4kEngine
    {
        public static string GetApplyScript(string mode)
        {
            string safeMode = (mode == "fast" || mode == "hq") ? mode : "off";
            return Script + "\n;if(typeof window.__wwSetAnime4kMode==='function'){window.__wwSetAnime4kMode('" + safeMode + "');}";
        }

        // Self-contained multi-pass WebGL Anime4K upscaler & line-restoration engine.
        // Injects cleanly into player iframes, places a pointer-events:none WebGL canvas
        // right above <video> (below subtitles & player UI), runs only on new video frames
        // via requestVideoFrameCallback, falls back to GPU SVG edge-restore on CORS taint,
        // and includes an automatic lag/context-lost watchdog to prevent crashes.
        public const string Script = @"(function(){
if(window.__WW_A4K_ENGINE_LOADED__){return;}
window.__WW_A4K_ENGINE_LOADED__=true;

var VS='attribute vec2 a_pos;varying vec2 v_uv;void main(){v_uv=a_pos*0.5+0.5;gl_Position=vec4(a_pos,0.0,1.0);}';

// Pass 1: Perceptual luma in alpha + Anime4K highlight clamp to prevent ringing
var FS_LUMA_CLAMP=
'precision highp float;uniform sampler2D u_tex;uniform vec2 u_pt;varying vec2 v_uv;'+
'float luma(vec3 c){return dot(c,vec3(0.299,0.587,0.114));}'+
'void main(){'+
'  vec3 c=texture2D(u_tex,v_uv).rgb;'+
'  vec3 n=texture2D(u_tex,v_uv+vec2(0.0,-u_pt.y)).rgb;'+
'  vec3 s=texture2D(u_tex,v_uv+vec2(0.0, u_pt.y)).rgb;'+
'  vec3 w=texture2D(u_tex,v_uv+vec2(-u_pt.x,0.0)).rgb;'+
'  vec3 e=texture2D(u_tex,v_uv+vec2( u_pt.x,0.0)).rgb;'+
'  vec3 mx=max(c,max(max(n,s),max(w,e)));'+
'  vec3 mn=min(c,min(min(n,s),min(w,e)));'+
'  vec3 clamped=clamp(c,mn,mx);'+
'  gl_FragColor=vec4(clamped,luma(clamped));'+
'}';

// Pass 0 (HQ only): Edge-preserving bilateral cel-denoise / deblock restore
var FS_RESTORE=
'precision highp float;uniform sampler2D u_tex;uniform vec2 u_pt;varying vec2 v_uv;'+
'void main(){'+
'  vec4 c=texture2D(u_tex,v_uv);'+
'  vec3 sum=c.rgb*2.0;float wsum=2.0;'+
'  for(int dy=-1;dy<=1;dy++){'+
'    for(int dx=-1;dx<=1;dx++){'+
'      if(dx==0&&dy==0)continue;'+
'      vec4 s=texture2D(u_tex,v_uv+vec2(float(dx),float(dy))*u_pt);'+
'      float diff=abs(s.a-c.a)+length(s.rgb-c.rgb)*0.5;'+
'      float w=exp(-diff*diff*22.0);'+
'      sum+=s.rgb*w;wsum+=w;'+
'    }'+
'  }'+
'  vec3 res=sum/wsum;'+
'  float l=dot(res,vec3(0.299,0.587,0.114));'+
'  gl_FragColor=vec4(res,l);'+
'}';

// Pass 2: 3x3 Sobel gradient magnitude stored in alpha
var FS_SOBEL=
'precision highp float;uniform sampler2D u_tex;uniform vec2 u_pt;varying vec2 v_uv;'+
'float L(float dx,float dy){return texture2D(u_tex,v_uv+vec2(dx,dy)*u_pt).a;}'+
'void main(){'+
'  vec4 c=texture2D(u_tex,v_uv);'+
'  float tl=L(-1.0,-1.0),tc=L(0.0,-1.0),tr=L(1.0,-1.0);'+
'  float ml=L(-1.0, 0.0),              mr=L(1.0, 0.0);'+
'  float bl=L(-1.0, 1.0),bc=L(0.0, 1.0),br=L(1.0, 1.0);'+
'  float gx=(-tl-2.0*ml-bl)+(tr+2.0*mr+br);'+
'  float gy=(-tl-2.0*tc-tr)+(bl+2.0*bc+br);'+
'  float g=clamp(sqrt(gx*gx+gy*gy),0.0,1.0);'+
'  gl_FragColor=vec4(c.rgb,1.0-g);'+
'}';

// Pass 3: Anime4K Thin Lines / Dark Ink Line Refinement
var FS_THIN=
'precision highp float;uniform sampler2D u_tex;uniform vec2 u_pt;uniform float u_strength;varying vec2 v_uv;'+
'vec4 S(float dx,float dy){return texture2D(u_tex,v_uv+vec2(dx,dy)*u_pt);}'+
'float lum(vec3 c){return dot(c,vec3(0.299,0.587,0.114));}'+
'vec3 pushDark(vec3 c,vec3 a,vec3 b,vec3 d,float st){'+
'  vec3 avg=(a+b+d)/3.0;'+
'  return mix(c,avg,st);'+
'}'+
'void main(){'+
'  vec4 cc=S(0.0,0.0);vec3 mc=cc.rgb;float lm=lum(mc);'+
'  vec3 tl=S(-1.0,-1.0).rgb,tc=S(0.0,-1.0).rgb,tr=S(1.0,-1.0).rgb;'+
'  vec3 ml=S(-1.0, 0.0).rgb,                  mr=S(1.0, 0.0).rgb;'+
'  vec3 bl=S(-1.0, 1.0).rgb,bc=S(0.0, 1.0).rgb,br=S(1.0, 1.0).rgb;'+
'  float ltl=lum(tl),ltc=lum(tc),ltr=lum(tr),lml=lum(ml),lmr=lum(mr),lbl=lum(bl),lbc=lum(bc),lbr=lum(br);'+
'  float minN=min(ltl,min(ltc,ltr));float maxS=max(lbl,max(lbc,lbr));'+
'  float minS=min(lbl,min(lbc,lbr));float maxN=max(ltl,max(ltc,ltr));'+
'  float minW=min(ltl,min(lml,lbl));float maxE=max(ltr,max(lmr,lbr));'+
'  float minE=min(ltr,min(lmr,lbr));float maxW=max(ltl,max(lml,lbl));'+
'  vec3 res=mc;'+
'  if(minN>lm&&minN>maxS)res=pushDark(res,tl,tc,tr,u_strength);'+
'  else if(minS>lm&&minS>maxN)res=pushDark(res,bl,bc,br,u_strength);'+
'  if(minW>lm&&minW>maxE)res=pushDark(res,tl,ml,bl,u_strength);'+
'  else if(minE>lm&&minE>maxW)res=pushDark(res,tr,mr,br,u_strength);'+
'  gl_FragColor=vec4(res,lum(res));'+
'}';

// Pass 4: Anime4K Directional Push-Gradient Upscale + Highlight-Safe Adaptive Sharpen
var FS_PUSHGRAD=
'precision highp float;uniform sampler2D u_tex;uniform vec2 u_pt;uniform float u_sharp;uniform float u_push;uniform float u_flipY;varying vec2 v_uv;'+
'vec4 G(vec2 uv,float dx,float dy){return texture2D(u_tex,uv+vec2(dx,dy)*u_pt);}'+
'vec4 pickMin(vec4 a,vec4 b,vec4 c){return (a.a<b.a&&a.a<c.a)?a:(b.a<c.a?b:c);}'+
'vec4 pickMax(vec4 a,vec4 b,vec4 c){return (a.a>b.a&&a.a>c.a)?a:(b.a>c.a?b:c);}'+
'void main(){'+
'  vec2 uv=vec2(v_uv.x,u_flipY>0.5?1.0-v_uv.y:v_uv.y);'+
'  vec4 mc=G(uv,0.0,0.0);'+
'  vec4 tl=G(uv,-1.0,-1.0),tc=G(uv,0.0,-1.0),tr=G(uv,1.0,-1.0);'+
'  vec4 ml=G(uv,-1.0, 0.0),                  mr=G(uv,1.0, 0.0);'+
'  vec4 bl=G(uv,-1.0, 1.0),bc=G(uv,0.0, 1.0),br=G(uv,1.0, 1.0);'+
'  vec3 col=mc.rgb;float g=mc.a;'+
'  float minN=min(tl.a,min(tc.a,tr.a)),maxS=max(bl.a,max(bc.a,br.a));'+
'  float minS=min(bl.a,min(bc.a,br.a)),maxN=max(tl.a,max(tc.a,tr.a));'+
'  float minW=min(tl.a,min(ml.a,bl.a)),maxE=max(tr.a,max(mr.a,br.a));'+
'  float minE=min(tr.a,min(mr.a,br.a)),maxW=max(tl.a,max(ml.a,bl.a));'+
'  if(minN>g&&minN>maxS){col=mix(col,(tl.rgb+tc.rgb+tr.rgb)/3.0,u_push);}'+
'  else if(minS>g&&minS>maxN){col=mix(col,(bl.rgb+bc.rgb+br.rgb)/3.0,u_push);}'+
'  if(minW>g&&minW>maxE){col=mix(col,(tl.rgb+ml.rgb+bl.rgb)/3.0,u_push);}'+
'  else if(minE>g&&minE>maxW){col=mix(col,(tr.rgb+mr.rgb+br.rgb)/3.0,u_push);}'+
'  vec3 blur=(tc.rgb+bc.rgb+ml.rgb+mr.rgb)*0.25;'+
'  vec3 detail=col-blur;'+
'  vec3 nMin=min(col,min(min(tc.rgb,bc.rgb),min(ml.rgb,mr.rgb)));'+
'  vec3 nMax=max(col,max(max(tc.rgb,bc.rgb),max(ml.rgb,mr.rgb)));'+
'  vec3 sharp=clamp(col+detail*u_sharp,nMin-vec3(0.10),nMax+vec3(0.10));'+
'  vec3 outCol=clamp((sharp-0.5)*1.03+0.5,0.0,1.0);'+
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
  lastVidTime:-1,
  slowStreak:0,
  running:false,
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
    try{state.video.style.filter='';}catch(_){}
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
  var k=isHq?'-0.50':'-0.35';
  var c=isHq?'3.00':'2.40';
  var ns='http://www.w3.org/2000/svg';
  var svg=document.createElementNS(ns,'svg');
  svg.setAttribute('style','position:fixed;width:0;height:0;pointer-events:none;opacity:0;');
  svg.innerHTML='<defs><filter id=""ww-a4k-svg-f"" color-interpolation-filters=""sRGB""><feConvolveMatrix order=""3"" kernelMatrix=""0 '+k+' 0 '+k+' '+c+' '+k+' 0 '+k+' 0"" preserveAlpha=""true""/></filter></defs>';
  var root=(typeof video.getRootNode==='function')?video.getRootNode():document;
  var host=(root&&root!==document&&root.appendChild)?root:(document.body||document.documentElement);
  host.appendChild(svg);
  state.svgEl=svg;
  state.usingSvgFallback=true;
  video.style.filter='url(#ww-a4k-svg-f) contrast('+(isHq?'1.05':'1.03')+') saturate('+(isHq?'1.06':'1.03')+')';
  notifyHost('active_svg','CORS-protected stream — GPU Edge-Restore active');
}

function teardownWebGL(clearSvg){
  state.running=false;
  if(state.rafId){cancelAnimationFrame(state.rafId);state.rafId=0;}
  if(state.rvfcId&&state.video&&state.video.cancelVideoFrameCallback){
    try{state.video.cancelVideoFrameCallback(state.rvfcId);}catch(_){}
    state.rvfcId=0;
  }
  if(state.ro){try{state.ro.disconnect();}catch(_){}state.ro=null;}
  if(state.video){
    try{state.video.style.opacity='';}catch(_){}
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

function syncCanvasLayout(){
  var v=state.video,c=state.canvas;
  if(!v||!c)return false;
  var vw=v.videoWidth||0,vh=v.videoHeight||0;
  if(vw<16||vh<16)return false;
  var boxW=v.clientWidth||v.offsetWidth||0;
  var boxH=v.clientHeight||v.offsetHeight||0;
  if(boxW<16||boxH<16)return false;

  // Preserve exact aspect ratio (object-fit: contain letterboxing)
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
  var parent=v.parentNode;
  var vr=v.getBoundingClientRect();
  var pr=(parent&&parent.getBoundingClientRect)?parent.getBoundingClientRect():vr;
  var left=(vr.left-pr.left)+offX;
  var top=(vr.top-pr.top)+offY;
  c.style.left=left+'px';
  c.style.top=top+'px';
  c.style.width=drawW+'px';
  c.style.height=drawH+'px';
  try{
    var vz=getComputedStyle(v).zIndex;
    c.style.zIndex=(vz&&vz!=='auto')?vz:'';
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
    if(v.style.opacity!=='')v.style.opacity='';
    return;
  }
  if(v.readyState<2||v.videoWidth<16||v.videoHeight<16)return;
  if(!syncCanvasLayout())return;

  var t0=performance.now();
  var vw=v.videoWidth,vh=v.videoHeight;
  // Cap internal shader processing resolution for fast/mobile stability while final canvas upscales to 4K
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
    // Cross-origin tainted <video> -> seamless GPU SVG Anime4K edge-restore fallback
    applySvgFallback(v);
    return;
  }

  var px=1.0/pw,py=1.0/ph;
  if(state.mode==='hq'){
    // Mode B (HQ): LumaClamp -> Bilateral Restore -> Thin -> Sobel -> PushGrad 4K Upscale
    drawPass(gl,P.luma,state.vidTex,state.fboA,pw,ph,px,py,0,0,0,0);
    drawPass(gl,P.restore,state.texA,state.fboB,pw,ph,px,py,0,0,0,0);
    drawPass(gl,P.thin,state.texB,state.fboA,pw,ph,px,py,0.42,0,0,0);
    drawPass(gl,P.sobel,state.texA,state.fboB,pw,ph,px,py,0,0,0,0);
    drawPass(gl,P.pushgrad,state.texB,null,state.canvas.width,state.canvas.height,px,py,0,1.05,0.62,1.0);
  }else{
    // Mode A (Fast): LumaClamp -> Thin -> Sobel -> PushGrad Upscale
    drawPass(gl,P.luma,state.vidTex,state.fboA,pw,ph,px,py,0,0,0,0);
    drawPass(gl,P.thin,state.texA,state.fboB,pw,ph,px,py,0.30,0,0,0);
    drawPass(gl,P.sobel,state.texB,state.fboA,pw,ph,px,py,0,0,0,0);
    drawPass(gl,P.pushgrad,state.texA,null,state.canvas.width,state.canvas.height,px,py,0,0.72,0.45,1.0);
  }

  // Keep original video invisible ONLY once WebGL frames are actively painting
  if(v.style.opacity!=='0.001')v.style.opacity='0.001';

  var elapsed=performance.now()-t0;
  if(elapsed>38){
    state.slowStreak++;
    if(state.slowStreak>=30){
      state.slowStreak=0;
      if(state.mode==='hq'){
        state.mode='fast';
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
      if(v.currentTime!==state.lastVidTime||v.paused){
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
  var pcs=getComputedStyle(parent);
  if(pcs.position==='static'){
    parent.style.position='relative';
  }

  var canvas=document.createElement('canvas');
  canvas.setAttribute('data-ww-anime4k','1');
  canvas.style.cssText='position:absolute;pointer-events:none;background:transparent;display:block;';
  parent.insertBefore(canvas,video.nextSibling);

  var opts={alpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:false,powerPreference:'high-performance'};
  var gl=canvas.getContext('webgl2',opts)||canvas.getContext('webgl',opts)||canvas.getContext('experimental-webgl',opts);
  if(!gl){
    if(canvas.parentNode)canvas.parentNode.removeChild(canvas);
    applySvgFallback(video);
    return;
  }

  var progs={
    luma:makeProg(gl,FS_LUMA_CLAMP),
    restore:makeProg(gl,FS_RESTORE),
    sobel:makeProg(gl,FS_SOBEL),
    thin:makeProg(gl,FS_THIN),
    pushgrad:makeProg(gl,FS_PUSHGRAD)
  };
  if(!progs.luma||!progs.restore||!progs.sobel||!progs.thin||!progs.pushgrad){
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
  video.addEventListener('play',function(){syncCanvasLayout();renderOneFrame();});
  video.addEventListener('seeked',function(){renderOneFrame();});
  document.addEventListener('fullscreenchange',function(){setTimeout(function(){syncCanvasLayout();renderOneFrame();},80);});
  window.addEventListener('resize',function(){syncCanvasLayout();renderOneFrame();});

  syncCanvasLayout();
  renderOneFrame();
  scheduleNextFrame();
  notifyHost('active_webgl','Anime4K WebGL ('+(state.mode==='hq'?'Mode B HQ':'Mode A Fast')+') active');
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
  var best=null,bestArea=0;
  for(var i=0;i<vids.length;i++){
    var v=vids[i];
    var r=v.getBoundingClientRect();
    var area=r.width*r.height;
    if(area>=bestArea){bestArea=area;best=v;}
  }
  return best;
}

var pollTimer=0;
function ensureObserver(){
  if(!state.mo){
    state.mo=new MutationObserver(function(){
      if(state.mode==='off')return;
      var v=findBestVideo();
      if(v&&v!==state.video)attachToVideo(v);
    });
    state.mo.observe(document.documentElement,{childList:true,subtree:true});
  }
  if(!pollTimer){
    pollTimer=setInterval(function(){
      if(state.mode==='off')return;
      var v=findBestVideo();
      if(v&&v!==state.video)attachToVideo(v);
    },1000);
  }
}

window.__wwSetAnime4kMode=function(mode){
  var next=(mode==='fast'||mode==='hq')?mode:'off';
  state.mode=next;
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
      syncCanvasLayout();
      renderOneFrame();
      notifyHost('active_webgl','Anime4K WebGL ('+(next==='hq'?'Mode B HQ':'Mode A Fast')+') active');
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
