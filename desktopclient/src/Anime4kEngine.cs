using System;
using System.IO;
using System.Reflection;
using System.Text;

namespace WonderWatchDesktop
{
    internal static class Anime4kEngine
    {
        private static readonly Lazy<byte[]> BundledWebGpuBytes = new Lazy<byte[]>(LoadEmbeddedBundleBytes);

        private static byte[] LoadEmbeddedBundleBytes()
        {
            try
            {
                Assembly asm = Assembly.GetExecutingAssembly();
                using (Stream s = asm.GetManifestResourceStream("Anime4kWebGpu.js"))
                {
                    if (s == null) return new byte[0];
                    using (MemoryStream ms = new MemoryStream())
                    {
                        s.CopyTo(ms);
                        return ms.ToArray();
                    }
                }
            }
            catch
            {
                return new byte[0];
            }
        }

        public static byte[] GetWebGpuLibBytes()
        {
            return BundledWebGpuBytes.Value;
        }

        public static string GetWebGpuLibScript()
        {
            byte[] b = BundledWebGpuBytes.Value;
            return (b != null && b.Length > 0) ? Encoding.UTF8.GetString(b) : "";
        }

        public static string GetDocumentCreatedScript()
        {
            // Preload lightweight video telemetry & control engine into every child/nested iframe automatically
            // (never runs in top-level watch.html; excludes 3.5MB WebGPU bundle so WebView2 IPC never drops it)
            return "if(window!==window.top){" + Script + "}";
        }

        public static string GetHelperInjectScript()
        {
            return Script;
        }

        public static string NormalizeMode(string mode)
        {
            if (string.IsNullOrEmpty(mode)) return "off";
            string m = mode.Trim().ToLowerInvariant();
            if (m == "fast") return "mode_a";
            if (m == "hq") return "mode_aa";
            if (m == "mode_a" || m == "mode_b" || m == "mode_c" || m == "mode_aa" || m == "mode_bb" || m == "mode_ca") return m;
            return "off";
        }

        public static string GetApplyScript(string mode)
        {
            string safeMode = NormalizeMode(mode);
            return Script + "\n;if(typeof window.__wwSetAnime4kMode==='function'){window.__wwSetAnime4kMode('" + safeMode + "');}";
        }

        public static string GetSeekScript(int seconds)
        {
            if (seconds < 0) seconds = 0;
            return Script + "\n;if(typeof window.__wwSeekVideo==='function'){window.__wwSeekVideo(" + seconds + ");}";
        }

        public static string GetControlScript(string action, int seconds)
        {
            string act = (action ?? "").Trim().ToLowerInvariant();
            if (act != "play" && act != "pause" && act != "seek" && act != "sync" && act != "reset_rate") return "";
            if (seconds < 0) seconds = 0;
            return Script + "\n;if(typeof window.__wwControlVideo==='function'){window.__wwControlVideo('" + act + "'," + seconds + ");}";
        }

        // Real Anime4K v4 CNN Engine (WebGPU ModeA / ModeAA via bundled anime4k-webgpu)
        // with true 2x native upscaling (up to 4K), exact WebGPU diagnostics,
        // 4-pass WebGL Anime4K+CAS fallback, CORS SVG fallback, & universal video timestamp sync.
        public const string Script = @"(function(){
if(window.__WW_A4K_ENGINE_LOADED__){return;}
window.__WW_A4K_ENGINE_LOADED__=true;

var VS='attribute vec2 a_pos;varying vec2 v_uv;void main(){v_uv=a_pos*0.5+0.5;gl_Position=vec4(a_pos,0.0,1.0);}';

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

var WGSL_BLIT=
'struct Out{@builtin(position) p:vec4f,@location(0) uv:vec2f};'+
'@vertex fn vs(@builtin(vertex_index) i:u32)->Out{'+
'  var p=array<vec2f,4>(vec2f(-1.0,-1.0),vec2f(1.0,-1.0),vec2f(-1.0,1.0),vec2f(1.0,1.0));'+
'  var u=array<vec2f,4>(vec2f(0.0,1.0),vec2f(1.0,1.0),vec2f(0.0,0.0),vec2f(1.0,0.0));'+
'  var o:Out;o.p=vec4f(p[i],0.0,1.0);o.uv=u[i];return o;'+
'}'+
'@group(0) @binding(0) var smp:sampler;'+
'@group(0) @binding(1) var tex:texture_2d<f32>;'+
'@fragment fn fs(inp:Out)->@location(0) vec4f{return textureSample(tex,smp,inp.uv);}';

var a4kLibPromise=null;
function loadA4kWebGPU(){
  if(window.__WW_A4K_LIB__&&window.__WW_A4K_LIB__.ModeA&&window.__WW_A4K_LIB__.ModeAA){
    return Promise.resolve(window.__WW_A4K_LIB__);
  }
  if(a4kLibPromise)return a4kLibPromise;
  a4kLibPromise=(async function(){
    var urls=['https://cdn.jsdelivr.net/npm/anime4k-webgpu/+esm','https://esm.sh/anime4k-webgpu?bundle'];
    for(var i=0;i<urls.length;i++){
      try{
        var mod=await import(urls[i]);
        if(mod&&mod.ModeA&&mod.ModeAA){window.__WW_A4K_LIB__=mod;return mod;}
      }catch(e){state.lastGpuErr='CDN import blocked ('+(e&&e.message?e.message:'CSP')+')';}
    }
    return null;
  })();
  return a4kLibPromise;
}

var state={
  mode:'off',
  backend:'none',
  attachSeq:0,
  lastGpuErr:'',
  video:null,
  canvas:null,
  // WebGL
  gl:null,
  progs:null,
  vbo:null,
  vidTex:null,
  fboA:null,texA:null,
  fboB:null,texB:null,
  fboW:0,fboH:0,
  // WebGPU
  gpuLib:null,
  gpuDevice:null,
  gpuCtx:null,
  gpuFmt:null,
  gpuBlitPipe:null,
  gpuSampler:null,
  gpuInTex:null,
  gpuPipe:null,
  gpuBindGroup:null,
  gpuInW:0,gpuInH:0,gpuOutW:0,gpuOutH:0,gpuPipeMode:'',
  gpuValidated:false,
  // Loop & observers
  rafId:0,
  rvfcId:0,
  ro:null,
  mo:null,
  pollTimer:0,
  lastVidTime:-1,
  slowStreak:0,
  running:false,
  hasPainted:false,
  lastStatusAt:0,
  usingSvgFallback:false,
  corsTainted:false,
  svgEl:null,
  // Universal timestamp resume & live time sync
  pendingSeekSec:0,
  seekAppliedFor:null,
  pendingPlayState:'',
  pendingPlaySetAt:0,
  lastReportedTime:-1,
  lastReportedAt:0,
  lastCtrlSig:'',
  lastCtrlAt:0,
  lastHardSeekAt:0,
  suppressEvUntil:0,
  maxOutW:(/Android|Mobile/i.test(navigator.userAgent)?2560:3840),
  maxOutH:(/Android|Mobile/i.test(navigator.userAgent)?1440:2160)
};

function notifyHost(status,detail){
  try{
    window.top.postMessage({source:'wonderwatch_a4k_status',mode:state.mode,status:status,detail:detail||''},'*');
  }catch(_){}
}

function forwardMsgToChildren(payload){
  try{
    var iframes=document.querySelectorAll('iframe');
    for(var i=0;i<iframes.length;i++){
      try{
        if(iframes[i].contentWindow){
          iframes[i].contentWindow.postMessage(payload,'*');
        }
      }catch(_){}
    }
  }catch(_){}
}

function forwardToChildIframes(mode){
  forwardMsgToChildren({source:'wonderwatch_a4k',mode:mode});
}

function tryApplyPendingSeek(v){
  if(!v)return;
  if(state.pendingSeekSec>2&&state.seekAppliedFor!==v&&v.readyState>=1){
    var dur=Number(v.duration)||0;
    if(dur>0&&state.pendingSeekSec>=dur-3){
      state.seekAppliedFor=v;
    }else{
      if((v.currentTime||0)<3){
        state.suppressEvUntil=Date.now()+900;
        try{v.currentTime=state.pendingSeekSec;}catch(_){}
      }
      state.seekAppliedFor=v;
    }
  }
  if(state.pendingPlayState&&v.readyState>=1){
    var want=state.pendingPlayState;
    var fresh=(Date.now()-state.pendingPlaySetAt)<12000;
    state.pendingPlayState='';
    if(fresh){
      try{
        state.suppressEvUntil=Date.now()+900;
        if(want==='pause'&&!v.paused){v.pause();}
        else if(want==='play'&&v.paused){var pr=v.play();if(pr&&pr.catch)pr.catch(function(){});}
      }catch(_){}
    }
  }
}

function compileShader(gl,type,src){
  var sh=gl.createShader(type);
  gl.shaderSource(sh,src);
  gl.compileShader(sh);
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){gl.deleteShader(sh);return null;}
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
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)){gl.deleteProgram(p);return null;}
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
  if(w>0&&h>0)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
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

function isHqTier(m){return m==='mode_aa'||m==='mode_bb'||m==='mode_ca';}
function presetLabel(m){
  var map={mode_a:'Crisp',mode_b:'Balanced',mode_c:'Smooth',mode_aa:'Ultra Crisp',mode_bb:'Ultra Balanced',mode_ca:'Ultra Smooth'};
  return map[m]||'Off';
}
function getGpuPresetCtor(lib,m){
  var map={mode_a:'ModeA',mode_b:'ModeB',mode_c:'ModeC',mode_aa:'ModeAA',mode_bb:'ModeBB',mode_ca:'ModeCA'};
  var key=map[m]||'ModeA';
  return lib[key]||lib.ModeA;
}

function applySvgFallback(video){
  teardownEngine(false);
  if(!video)return;
  removeSvgFallback();
  var isHq=isHqTier(state.mode);
  var k=isHq?'-0.55':'-0.38';
  var c=isHq?'3.20':'2.52';
  var ns='http://www.w3.org/2000/svg';
  var svg=document.createElementNS(ns,'svg');
  svg.setAttribute('style','position:fixed;width:0;height:0;pointer-events:none;opacity:0;');
  var defs=document.createElementNS(ns,'defs');
  var flt=document.createElementNS(ns,'filter');
  flt.setAttribute('id','ww-a4k-svg-f');
  flt.setAttribute('color-interpolation-filters','sRGB');
  var conv=document.createElementNS(ns,'feConvolveMatrix');
  conv.setAttribute('order','3');
  conv.setAttribute('kernelMatrix','0 '+k+' 0 '+k+' '+c+' '+k+' 0 '+k+' 0');
  conv.setAttribute('preserveAlpha','true');
  flt.appendChild(conv);
  defs.appendChild(flt);
  svg.appendChild(defs);
  var root=(typeof video.getRootNode==='function')?video.getRootNode():document;
  var host=(root&&root!==document&&root.appendChild)?root:(document.body||document.documentElement);
  host.appendChild(svg);
  state.svgEl=svg;
  state.usingSvgFallback=true;
  state.backend='svg';
  video.style.setProperty('filter','url(#ww-a4k-svg-f) contrast('+(isHq?'1.06':'1.03')+') saturate('+(isHq?'1.06':'1.03')+')','important');
  notifyHost('active_svg','Upscaler ('+presetLabel(state.mode)+') active');
}

function teardownEngine(clearSvg,destroyDevice){
  state.running=false;
  state.hasPainted=false;
  state.backend='none';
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
    try{var ext=state.gl.getExtension('WEBGL_lose_context');if(ext)ext.loseContext();}catch(_){}
  }
  if(state.canvas&&state.canvas.parentNode){
    try{state.canvas.parentNode.removeChild(state.canvas);}catch(_){}
  }
  state.canvas=null;state.gl=null;state.progs=null;state.vbo=null;state.vidTex=null;
  state.fboA=null;state.fboB=null;state.texA=null;state.texB=null;state.fboW=0;state.fboH=0;
  state.gpuCtx=null;
  if(destroyDevice){
    if(state.gpuInTex){try{state.gpuInTex.destroy();}catch(_){}}
    if(state.gpuDevice){try{state.gpuDevice.destroy();}catch(_){}}
    state.gpuDevice=null;state.gpuFmt=null;state.gpuBlitPipe=null;state.gpuSampler=null;
    state.gpuInTex=null;state.gpuPipe=null;state.gpuBindGroup=null;
    state.gpuInW=0;state.gpuInH=0;state.gpuOutW=0;state.gpuOutH=0;state.gpuPipeMode='';state.gpuValidated=false;
  }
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

  // Always upscale to true 2x native video resolution (up to 4K Desktop / 1440p Mobile)
  // so ModeA / ModeAA CNN shaders run at full 2x scale even in windowed player view!
  var scaleFactor=Math.min(2.0,state.maxOutW/vw,state.maxOutH/vh);
  if(scaleFactor<1.0)scaleFactor=1.0;
  var cw=Math.max(vw,Math.round(vw*scaleFactor));
  var ch=Math.max(vh,Math.round(vh*scaleFactor));
  if(c.width!==cw||c.height!==ch){
    c.width=cw;c.height=ch;
  }
  return true;
}

function handleSlowFrame(elapsed){
  if(elapsed>38){
    state.slowStreak++;
    if(state.slowStreak>=30){
      state.slowStreak=0;
      if(isHqTier(state.mode)){
        var down={mode_aa:'mode_a',mode_bb:'mode_b',mode_ca:'mode_c'}[state.mode]||'mode_a';
        state.mode=down;
        state.lastStatusAt=0;
        notifyHost('stepdown_fast','Stepped down to '+presetLabel(down)+' for smooth playback');
      }else{
        state.mode='off';
        teardownEngine(true);
        notifyHost('auto_disabled','Auto-disabled to prevent lag');
        return true;
      }
    }
  }else{
    state.slowStreak=Math.max(0,state.slowStreak-2);
  }
  return false;
}

function ensureGpuPipeline(vw,vh,cw,ch){
  if(state.gpuPipe&&state.gpuInTex&&state.gpuInW===vw&&state.gpuInH===vh&&state.gpuOutW===cw&&state.gpuOutH===ch&&state.gpuPipeMode===state.mode){
    return true;
  }
  try{
    if(state.gpuInTex){try{state.gpuInTex.destroy();}catch(_){}}
    state.gpuInTex=state.gpuDevice.createTexture({
      size:[vw,vh,1],
      format:'rgba16float',
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT
    });
    var Ctor=getGpuPresetCtor(state.gpuLib,state.mode);
    state.gpuPipe=new Ctor({
      device:state.gpuDevice,
      inputTexture:state.gpuInTex,
      nativeDimensions:{width:vw,height:vh},
      targetDimensions:{width:cw,height:ch}
    });
    var outTex=state.gpuPipe.getOutputTexture();
    state.gpuBindGroup=state.gpuDevice.createBindGroup({
      layout:state.gpuBlitPipe.getBindGroupLayout(0),
      entries:[
        {binding:0,resource:state.gpuSampler},
        {binding:1,resource:outTex.createView()}
      ]
    });
    state.gpuInW=vw;state.gpuInH=vh;state.gpuOutW=cw;state.gpuOutH=ch;state.gpuPipeMode=state.mode;
    return true;
  }catch(e){
    state.lastGpuErr='Pipeline init: '+(e&&e.message?e.message:String(e));
    return false;
  }
}

function renderOneFrameGpu(){
  if(!state.running||state.backend!=='webgpu'||!state.video||!state.gpuDevice||state.mode==='off')return;
  var v=state.video,c=state.canvas;
  var fsEl=document.fullscreenElement||document.webkitFullscreenElement;
  if(fsEl===v){try{v.style.removeProperty('opacity');}catch(_){}return;}
  if(v.readyState<2||v.videoWidth<16||v.videoHeight<16)return;
  if(!syncCanvasLayout())return;

  var vw=v.videoWidth,vh=v.videoHeight;
  if(!ensureGpuPipeline(vw,vh,c.width,c.height)){
    attachWebGL(v);
    return;
  }

  var t0=performance.now();
  var checkScope=!state.gpuValidated;
  if(checkScope){try{state.gpuDevice.pushErrorScope('validation');}catch(_){checkScope=false;}}

  try{
    state.gpuDevice.queue.copyExternalImageToTexture({source:v},{texture:state.gpuInTex},[vw,vh]);
  }catch(e){
    if(checkScope){try{state.gpuDevice.popErrorScope();}catch(_){}}
    var isSec=!!(e&&(e.name==='SecurityError'||/taint|cross-origin|origin-clean|security/i.test(String(e.message||e))));
    if(isSec){
      state.corsTainted=true;
      applySvgFallback(v);
    }else{
      state.lastGpuErr='Frame copy: '+(e&&e.message?e.message:String(e));
      attachWebGL(v);
    }
    return;
  }

  try{
    var enc=state.gpuDevice.createCommandEncoder();
    state.gpuPipe.pass(enc);
    var view=state.gpuCtx.getCurrentTexture().createView();
    var rp=enc.beginRenderPass({
      colorAttachments:[{view:view,loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]
    });
    rp.setPipeline(state.gpuBlitPipe);
    rp.setBindGroup(0,state.gpuBindGroup);
    rp.draw(4,1,0,0);
    rp.end();
    state.gpuDevice.queue.submit([enc.finish()]);
  }catch(e){
    if(checkScope){try{state.gpuDevice.popErrorScope();}catch(_){}}
    state.lastGpuErr='Render pass: '+(e&&e.message?e.message:String(e));
    attachWebGL(v);
    return;
  }

  if(checkScope){
    state.gpuValidated=true;
    state.gpuDevice.popErrorScope().then(function(err){
      if(err&&state.running&&state.backend==='webgpu'&&state.video===v){
        state.lastGpuErr='Validation: '+(err.message||String(err));
        attachWebGL(v);
      }
    }).catch(function(){});
  }

  c.style.setProperty('visibility','visible','important');
  c.style.setProperty('opacity','1','important');
  v.style.setProperty('opacity','0.001','important');
  var elapsed=performance.now()-t0;
  var now=Date.now();
  if(!state.hasPainted||(now-state.lastStatusAt)>4000){
    state.hasPainted=true;
    state.lastStatusAt=now;
    notifyHost('active_webgl','WebGPU • '+presetLabel(state.mode)+' • '+vw+'x'+vh+' → '+c.width+'x'+c.height+' • '+elapsed.toFixed(1)+' ms');
  }
  handleSlowFrame(elapsed);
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

function renderOneFrameGl(){
  if(!state.running||state.backend!=='webgl'||!state.video||!state.gl||state.mode==='off')return;
  var v=state.video,gl=state.gl,P=state.progs;
  var fsEl=document.fullscreenElement||document.webkitFullscreenElement;
  if(fsEl===v){try{v.style.removeProperty('opacity');}catch(_){}return;}
  if(v.readyState<2||v.videoWidth<16||v.videoHeight<16)return;
  if(!syncCanvasLayout())return;

  var t0=performance.now();
  var vw=v.videoWidth,vh=v.videoHeight;
  var hq=isHqTier(state.mode);
  var maxProcW=hq?1920:1280;
  var procScale=Math.min(1.0,maxProcW/vw);
  var pw=Math.max(16,Math.round(vw*procScale));
  var ph=Math.max(16,Math.round(vh*procScale));
  ensureFbos(gl,pw,ph);

  try{
    gl.bindTexture(gl.TEXTURE_2D,state.vidTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,v);
  }catch(e){
    state.corsTainted=true;
    applySvgFallback(v);
    return;
  }

  var px=1.0/pw,py=1.0/ph;
  if(hq){
    drawPass(gl,P.restore,state.vidTex,state.fboA,pw,ph,px,py,0,0,0,0);
    drawPass(gl,P.darken,state.texA,state.fboB,pw,ph,px,py,0.85,0,0,0);
    drawPass(gl,P.sobel,state.texB,state.fboA,pw,ph,px,py,0,0,0,0);
    drawPass(gl,P.upscale,state.texA,null,state.canvas.width,state.canvas.height,px,py,0,0.195,0.65,1.0);
  }else{
    drawPass(gl,P.darken,state.vidTex,state.fboA,pw,ph,px,py,0.58,0,0,0);
    drawPass(gl,P.sobel,state.texA,state.fboB,pw,ph,px,py,0,0,0,0);
    drawPass(gl,P.upscale,state.texB,null,state.canvas.width,state.canvas.height,px,py,0,0.16,0.45,1.0);
  }

  state.canvas.style.setProperty('visibility','visible','important');
  state.canvas.style.setProperty('opacity','1','important');
  v.style.setProperty('opacity','0.001','important');
  var elapsed=performance.now()-t0;
  var now=Date.now();
  if(!state.hasPainted||(now-state.lastStatusAt)>4000){
    state.hasPainted=true;
    state.lastStatusAt=now;
    var errSuffix=state.lastGpuErr?(' ['+state.lastGpuErr.slice(0,55)+']'):'';
    notifyHost('active_webgl','WebGL • '+presetLabel(state.mode)+' • '+vw+'x'+vh+' → '+state.canvas.width+'x'+state.canvas.height+errSuffix);
  }
  handleSlowFrame(elapsed);
}

function renderOneFrame(){
  if(state.backend==='webgpu')renderOneFrameGpu();
  else if(state.backend==='webgl')renderOneFrameGl();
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
      if(v.currentTime!==state.lastVidTime||!state.hasPainted){
        state.lastVidTime=v.currentTime;
        renderOneFrame();
      }
      scheduleNextFrame();
    });
  }
}

function bindVideoListeners(video){
  if(typeof ResizeObserver==='function'){
    state.ro=new ResizeObserver(function(){syncCanvasLayout();renderOneFrame();});
    state.ro.observe(video);
  }
  if(!video.__wwA4kListeners){
    video.__wwA4kListeners=true;
    var postTimeState=function(evName){
      try{
        var ev=(evName && Date.now()>=state.suppressEvUntil)?evName:'time';
        window.top.postMessage({
          source:'wonderwatch_time',
          event:ev,
          currentTime:video.currentTime||0,
          duration:(isFinite(video.duration)&&video.duration>0)?video.duration:0,
          paused:!!video.paused,
          buffering:!!(video.seeking||video.readyState<3)
        },'*');
      }catch(_){}
    };
    video.addEventListener('loadedmetadata',function(){tryApplyPendingSeek(video);postTimeState('metadata');});
    video.addEventListener('loadeddata',function(){tryApplyPendingSeek(video);if(state.video===video){syncCanvasLayout();renderOneFrame();}});
    video.addEventListener('canplay',function(){tryApplyPendingSeek(video);postTimeState('time');if(state.video===video){syncCanvasLayout();renderOneFrame();}});
    video.addEventListener('waiting',function(){postTimeState('time');});
    video.addEventListener('play',function(){tryApplyPendingSeek(video);postTimeState('play');if(state.video===video){syncCanvasLayout();renderOneFrame();}});
    video.addEventListener('playing',function(){tryApplyPendingSeek(video);postTimeState('play');if(state.video===video){syncCanvasLayout();renderOneFrame();}});
    video.addEventListener('pause',function(){postTimeState('pause');if(state.video===video)renderOneFrame();});
    video.addEventListener('seeked',function(){postTimeState('seeked');if(state.video===video)renderOneFrame();});
    video.addEventListener('ended',function(){
      try{window.top.postMessage({source:'wonderwatch_time',ended:true,paused:true,currentTime:video.currentTime||0},'*');}catch(_){}
    });
  }
  if(!window.__wwA4kWinListeners){
    window.__wwA4kWinListeners=true;
    document.addEventListener('fullscreenchange',function(){setTimeout(function(){syncCanvasLayout();renderOneFrame();},90);});
    window.addEventListener('resize',function(){syncCanvasLayout();renderOneFrame();});
  }
}

function createOverlayCanvas(video){
  var parent=video.parentNode;
  if(!parent)return null;
  var refEl=getRefElement(video);
  if(refEl){
    try{if(getComputedStyle(refEl).position==='static')refEl.style.position='relative';}catch(_){}
  }
  var canvas=document.createElement('canvas');
  canvas.setAttribute('data-ww-anime4k','1');
  canvas.style.cssText='position:absolute!important;pointer-events:none!important;background:transparent!important;display:block!important;visibility:hidden!important;opacity:0!important;margin:0!important;padding:0!important;border:0!important;max-width:none!important;max-height:none!important;';
  parent.insertBefore(canvas,video.nextSibling);
  return canvas;
}

function attachWebGL(video){
  if(!video||state.mode==='off')return;
  teardownEngine(true);
  state.video=video;
  var canvas=createOverlayCanvas(video);
  if(!canvas)return;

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
  state.backend='webgl';
  state.running=true;
  state.hasPainted=false;
  state.lastStatusAt=0;

  canvas.addEventListener('webglcontextlost',function(ev){
    ev.preventDefault();
    state.mode='off';
    teardownEngine(true);
    notifyHost('context_lost','WebGL context lost — Upscaler disabled safely');
  },false);

  bindVideoListeners(video);
  syncCanvasLayout();
  renderOneFrame();
  scheduleNextFrame();
}

async function attachToVideo(video){
  if(!video||state.mode==='off')return;
  var canUpgradeGpu=(state.video===video&&state.backend!=='webgpu'&&!state.corsTainted&&navigator.gpu&&window.__WW_A4K_LIB__&&window.__WW_A4K_LIB__.ModeA);
  if(state.video===video&&(state.running||state.usingSvgFallback)&&!canUpgradeGpu)return;
  if(state.video!==video)state.corsTainted=false;
  var mySeq=++state.attachSeq;
  state.lastGpuErr='';
  teardownEngine(true);
  state.video=video;

  if(navigator.gpu){
    try{
      var lib=await loadA4kWebGPU();
      if(mySeq!==state.attachSeq||state.mode==='off')return;
      if(!lib){
        if(!state.lastGpuErr)state.lastGpuErr='anime4k-webgpu library unavailable';
      }else{
        var device=state.gpuDevice;
        var fmt=state.gpuFmt;
        var blitPipe=state.gpuBlitPipe;
        var sampler=state.gpuSampler;
        if(!device){
          var adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});
          if(mySeq!==state.attachSeq||state.mode==='off')return;
          if(!adapter){
            state.lastGpuErr='No WebGPU adapter';
          }else{
            device=await adapter.requestDevice();
            if(mySeq!==state.attachSeq||state.mode==='off'){try{device.destroy();}catch(_){}return;}
            fmt=navigator.gpu.getPreferredCanvasFormat();
            var mod=device.createShaderModule({code:WGSL_BLIT});
            blitPipe=device.createRenderPipeline({
              layout:'auto',
              vertex:{module:mod,entryPoint:'vs'},
              fragment:{module:mod,entryPoint:'fs',targets:[{format:fmt}]},
              primitive:{topology:'triangle-strip'}
            });
            sampler=device.createSampler({magFilter:'linear',minFilter:'linear'});
            device.lost.then(function(){
              if(state.gpuDevice===device){
                state.mode='off';
                teardownEngine(true,true);
                notifyHost('context_lost','WebGPU device lost — Upscaler disabled safely');
              }
            });
          }
        }
        if(device){
          var canvas=createOverlayCanvas(video);
          if(canvas){
            var ctx=canvas.getContext('webgpu');
            if(ctx){
              ctx.configure({device:device,format:fmt,alphaMode:'opaque'});
              state.canvas=canvas;
              state.gpuLib=lib;
              state.gpuDevice=device;
              state.gpuCtx=ctx;
              state.gpuFmt=fmt;
              state.gpuBlitPipe=blitPipe;
              state.gpuSampler=sampler;
              state.backend='webgpu';
              state.running=true;
              state.hasPainted=false;
              state.lastStatusAt=0;

              bindVideoListeners(video);
              syncCanvasLayout();
              setTimeout(function(){
                if(mySeq!==state.attachSeq||!state.running||state.video!==video)return;
                renderOneFrame();
                scheduleNextFrame();
              },120);
              return;
            }
            state.lastGpuErr='canvas.getContext(webgpu) returned null';
            if(canvas.parentNode)canvas.parentNode.removeChild(canvas);
          }
        }
      }
    }catch(e){
      state.lastGpuErr=(e&&e.message)?e.message:String(e);
    }
  }else{
    state.lastGpuErr='navigator.gpu unavailable';
  }

  if(mySeq!==state.attachSeq||state.mode==='off')return;
  attachWebGL(video);
}

function collectVideos(root,out,scanShadow){
  if(!root||!root.querySelectorAll)return;
  var vids=root.querySelectorAll('video');
  for(var i=0;i<vids.length;i++)out.push(vids[i]);
  if(!scanShadow)return;
  var all=root.querySelectorAll('*');
  for(var j=0;j<all.length;j++){
    if(all[j].shadowRoot)collectVideos(all[j].shadowRoot,out,true);
  }
}

function isVideoVisible(v){
  if(!v||!v.isConnected)return false;
  try{
    var cs=getComputedStyle(v);
    if(cs.display==='none'||cs.visibility==='hidden')return false;
  }catch(_){}
  var r=v.getBoundingClientRect();
  return (r.width>=16&&r.height>=16&&(r.width*r.height)>=100);
}

function findBestVideo(allowShadowScan){
  var vids=[];
  collectVideos(document,vids,false);
  var best=null,bestArea=0;
  for(var i=0;i<vids.length;i++){
    var v=vids[i];
    if(!isVideoVisible(v))continue;
    if(!v.currentSrc&&!v.src&&v.readyState===0)continue;
    var r=v.getBoundingClientRect();
    var area=r.width*r.height;
    if(area>bestArea){bestArea=area;best=v;}
  }
  if(!best&&allowShadowScan){
    vids=[];
    collectVideos(document,vids,true);
    for(var k=0;k<vids.length;k++){
      var sv=vids[k];
      if(!isVideoVisible(sv))continue;
      if(!sv.currentSrc&&!sv.src&&sv.readyState===0)continue;
      var sr=sv.getBoundingClientRect();
      var sa=sr.width*sr.height;
      if(sa>bestArea){bestArea=sa;best=sv;}
    }
  }
  return best;
}

function ensureObserver(){
  if(!state.mo&&document.documentElement){
    var moTimer=0;
    state.mo=new MutationObserver(function(){
      if(state.mode==='off'||moTimer)return;
      moTimer=setTimeout(function(){
        moTimer=0;
        if(state.mode==='off')return;
        var v=findBestVideo(false);
        if(v&&v!==state.video)attachToVideo(v);
        else if(!v&&state.video){teardownEngine(true);state.video=null;}
      },600);
    });
    state.mo.observe(document.documentElement,{childList:true,subtree:true});
  }
  if(!state.pollTimer){
    state.pollTimer=setInterval(function(){
      var v=findBestVideo(true);
      if(v){
        if(!v.__wwA4kListeners)bindVideoListeners(v);
        tryApplyPendingSeek(v);
        var now=Date.now();
        var curT=v.currentTime||0;
        var moved=!v.paused&&Math.abs(curT-state.lastReportedTime)>=1.5;
        var hbDue=v.readyState>=1&&(now-state.lastReportedAt)>=3000;
        if(moved||hbDue){
          state.lastReportedTime=curT;
          state.lastReportedAt=now;
          try{window.top.postMessage({source:'wonderwatch_time',event:'time',currentTime:curT,duration:(isFinite(v.duration)&&v.duration>0)?v.duration:0,paused:!!v.paused,buffering:!!(v.seeking||v.readyState<3)},'*');}catch(_){}
        }
        if(state.mode!=='off'){
          var upgradeReady=(state.video===v&&state.backend!=='webgpu'&&!state.corsTainted&&navigator.gpu&&window.__WW_A4K_LIB__&&window.__WW_A4K_LIB__.ModeA);
          if(v!==state.video||(!state.running&&!state.usingSvgFallback)||upgradeReady){
            attachToVideo(v);
          }else if(state.running&&!state.hasPainted&&v.readyState>=2){
            renderOneFrame();
          }
        }
      }else if(state.video&&(state.running||state.usingSvgFallback||state.canvas)){
        teardownEngine(true);
        state.video=null;
      }
      if(state.mode!=='off')forwardToChildIframes(state.mode);
      if(state.pendingSeekSec>2&&!state.seekAppliedFor)forwardMsgToChildren({source:'wonderwatch_seek',time:state.pendingSeekSec});
    },1200);
  }
}

// Always keep lightweight observer running for universal timestamp sync & resume across all streams
ensureObserver();

window.__wwControlVideo=function(action,sec){
  var act=String(action||'').toLowerCase();
  var s=Math.max(0,Number(sec)||0);
  var now=Date.now();
  var sig=act+':'+Math.round(s);
  if(sig===state.lastCtrlSig&&(now-state.lastCtrlAt)<280)return;
  state.lastCtrlSig=sig;
  state.lastCtrlAt=now;
  forwardMsgToChildren({source:'wonderwatch_control',action:act,time:s});
  var v=findBestVideo();
  if(!v)return;
  bindVideoListeners(v);
  try{
    if(v.readyState<1){
      if(s>2){state.pendingSeekSec=Math.floor(s);state.seekAppliedFor=null;}
      if(act==='pause'||act==='play'){state.pendingPlayState=act;state.pendingPlaySetAt=now;}
      if(act==='play'){var p0=v.play();if(p0&&p0.catch)p0.catch(function(){});}
      return;
    }
    var diff=s-(v.currentTime||0);
    if(act==='reset_rate'){
      if(v.playbackRate!==1.0)v.playbackRate=1.0;
      return;
    }
    if(act==='sync'){
      // Adaptive zero-buffer catchup: NEVER touch while buffering; engage at >=1.5s drift, settle to <=0.5s!
      if(v.paused||v.seeking||v.readyState<3)return;
      if((now-state.lastHardSeekAt)<3000)return;
      var absD=Math.abs(diff);
      var adjusting=Math.abs((v.playbackRate||1.0)-1.0)>0.005;
      if(absD<=0.5||(!adjusting&&absD<1.5)){
        if(v.playbackRate!==1.0)v.playbackRate=1.0;
      }else if(absD<=15.0){
        try{v.preservesPitch=true;v.webkitPreservesPitch=true;}catch(_){}
        var delta=Math.min(0.12,Math.max(0.04,absD*0.02));
        v.playbackRate=diff>0?(1.0+delta):(1.0-Math.min(0.08,delta));
      }else if((now-state.lastHardSeekAt)>20000){
        state.lastHardSeekAt=now;
        state.suppressEvUntil=now+1800;
        v.playbackRate=1.0;
        v.currentTime=s;
      }
    }else if(act==='seek'){
      v.playbackRate=1.0;
      if(s>=0&&Math.abs(diff)>2.0){
        state.lastHardSeekAt=now;
        state.suppressEvUntil=now+1800;
        v.currentTime=s;
      }
    }else if(act==='pause'){
      state.pendingPlayState='';
      v.playbackRate=1.0;
      if(v.readyState<2&&(v.currentTime||0)<0.5&&s===0)return;
      state.suppressEvUntil=now+1400;
      if(s>0&&Math.abs(diff)>3.5){state.lastHardSeekAt=now;v.currentTime=s;}
      if(!v.paused)v.pause();
    }else if(act==='play'){
      state.pendingPlayState='';
      v.playbackRate=1.0;
      state.suppressEvUntil=now+1400;
      if(s>0&&Math.abs(diff)>4.5){state.lastHardSeekAt=now;v.currentTime=s;}
      if(v.paused){var p=v.play();if(p&&p.catch)p.catch(function(){});}
    }
    if(act!=='sync'){
      setTimeout(function(){
        try{
          state.lastReportedTime=v.currentTime||0;
          state.lastReportedAt=Date.now();
          window.top.postMessage({source:'wonderwatch_time',event:'time',currentTime:v.currentTime||0,duration:(isFinite(v.duration)&&v.duration>0)?v.duration:0,paused:!!v.paused,buffering:!!(v.seeking||v.readyState<3)},'*');
        }catch(_){}
      },160);
    }
  }catch(_){}
};

window.__wwSeekVideo=function(sec){
  var s=Math.floor(Number(sec)||0);
  if(s<=2)return;
  state.pendingSeekSec=s;
  state.seekAppliedFor=null;
  forwardMsgToChildren({source:'wonderwatch_seek',time:s});
  var v=findBestVideo();
  if(v){
    bindVideoListeners(v);
    tryApplyPendingSeek(v);
  }
};

window.__wwSetAnime4kMode=function(mode){
  var m=String(mode||'off').toLowerCase();
  if(m==='fast')m='mode_a';
  else if(m==='hq')m='mode_aa';
  var next=(m==='mode_a'||m==='mode_b'||m==='mode_c'||m==='mode_aa'||m==='mode_bb'||m==='mode_ca')?m:'off';
  state.mode=next;
  forwardToChildIframes(next);
  if(next==='off'){
    state.attachSeq++;
    teardownEngine(true);
    state.video=null;
    notifyHost('off','Upscaler off');
    return;
  }
  ensureObserver();
  var v=findBestVideo(true);
  if(v){
    var canUpgrade=(state.video===v&&state.backend!=='webgpu'&&!state.corsTainted&&navigator.gpu&&window.__WW_A4K_LIB__&&window.__WW_A4K_LIB__.ModeA);
    if(canUpgrade){
      attachToVideo(v);
    }else if(state.usingSvgFallback){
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
    if(!d)return;
    if(d.source==='wonderwatch_a4k'&&typeof d.mode==='string'){
      window.__wwSetAnime4kMode(d.mode);
    }else if(d.source==='wonderwatch_seek'&&typeof d.time==='number'){
      window.__wwSeekVideo(d.time);
    }else if(d.source==='wonderwatch_control'&&typeof d.action==='string'){
      window.__wwControlVideo(d.action,d.time);
    }
  }catch(_){}
});
})();";
    }
}
