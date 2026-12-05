package com.wonderwatch.app;

import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

public final class Anime4kEngine {

    private static volatile String cachedBundleJs = null;

    private Anime4kEngine() {}

    private static String loadBundleJs(Context context) {
        if (cachedBundleJs != null) return cachedBundleJs;
        if (context == null) return "";
        try {
            InputStream is = context.getAssets().open("anime4k-webgpu.js");
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) > 0) {
                baos.write(buf, 0, n);
            }
            is.close();
            cachedBundleJs = new String(baos.toByteArray(), StandardCharsets.UTF_8).replace("</script", "<\\/script");
            return cachedBundleJs;
        } catch (Exception ignored) {
            return "";
        }
    }

    public static String normalizeMode(String mode) {
        if (mode == null) return "off";
        String m = mode.trim().toLowerCase(java.util.Locale.US);
        if ("fast".equals(m)) return "mode_a";
        if ("hq".equals(m)) return "mode_aa";
        if ("mode_a".equals(m) || "mode_b".equals(m) || "mode_c".equals(m)
            || "mode_aa".equals(m) || "mode_bb".equals(m) || "mode_ca".equals(m)) {
            return m;
        }
        return "off";
    }

    public static String getInjectionScriptTag(Context context, String mode, int resumeSec) {
        String safeMode = normalizeMode(mode);
        String libJs = !"off".equals(safeMode) ? loadBundleJs(context) : "";
        String seekCall = resumeSec > 2 ? (";if(typeof window.__wwSeekVideo==='function'){window.__wwSeekVideo(" + resumeSec + ");}") : "";
        return "<script data-ww-a4k=\"1\">"
            + libJs + ";"
            + ENGINE_JS
            + ";if(typeof window.__wwSetAnime4kMode==='function'){window.__wwSetAnime4kMode('" + safeMode + "');}"
            + seekCall
            + "</script>";
    }

    // Real Anime4K v4 CNN Engine (WebGPU ModeA / ModeAA via bundled anime4k-webgpu)
    // with true 2x upscaling, STORAGE_BINDING, live WebGPU diagnostics, WebGL/SVG fallback, & universal timestamp sync.
    private static final String ENGINE_JS =
        "(function(){"
        + "if(window.__WW_A4K_ENGINE_LOADED__){return;}"
        + "window.__WW_A4K_ENGINE_LOADED__=true;"
        + "var VS='attribute vec2 a_pos;varying vec2 v_uv;void main(){v_uv=a_pos*0.5+0.5;gl_Position=vec4(a_pos,0.0,1.0);}';"
        + "var FS_RESTORE="
        + "'precision highp float;uniform sampler2D u_tex;uniform vec2 u_pt;varying vec2 v_uv;'"
        + "+'float lum(vec3 c){return dot(c,vec3(0.299,0.587,0.114));}'"
        + "+'void main(){vec3 c=texture2D(u_tex,v_uv).rgb;float lc=lum(c);vec3 sum=c*2.5;float wsum=2.5;'"
        + "+'for(int dy=-1;dy<=1;dy++){for(int dx=-1;dx<=1;dx++){if(dx==0&&dy==0)continue;'"
        + "+'vec3 s=texture2D(u_tex,v_uv+vec2(float(dx),float(dy))*u_pt).rgb;'"
        + "+'float d=abs(lum(s)-lc)+length(s-c)*0.5;float w=exp(-d*d*36.0);sum+=s*w;wsum+=w;}}'"
        + "+'vec3 res=sum/wsum;gl_FragColor=vec4(res,lum(res));}';"
        + "var FS_DARKEN="
        + "'precision highp float;uniform sampler2D u_tex;uniform vec2 u_pt;uniform float u_strength;varying vec2 v_uv;'"
        + "+'float lum(vec3 c){return dot(c,vec3(0.299,0.587,0.114));}'"
        + "+'void main(){vec3 c=texture2D(u_tex,v_uv).rgb;float lc=lum(c);'"
        + "+'float n=lum(texture2D(u_tex,v_uv+vec2(0.0,-u_pt.y)).rgb),s=lum(texture2D(u_tex,v_uv+vec2(0.0,u_pt.y)).rgb);'"
        + "+'float w=lum(texture2D(u_tex,v_uv+vec2(-u_pt.x,0.0)).rgb),e=lum(texture2D(u_tex,v_uv+vec2(u_pt.x,0.0)).rgb);'"
        + "+'float nw=lum(texture2D(u_tex,v_uv+vec2(-u_pt.x,-u_pt.y)).rgb),ne=lum(texture2D(u_tex,v_uv+vec2(u_pt.x,-u_pt.y)).rgb);'"
        + "+'float sw=lum(texture2D(u_tex,v_uv+vec2(-u_pt.x,u_pt.y)).rgb),se=lum(texture2D(u_tex,v_uv+vec2(u_pt.x,u_pt.y)).rgb);'"
        + "+'float blurL=(lc*4.0+(n+s+w+e)*2.0+(nw+ne+sw+se))/16.0;'"
        + "+'float darkDiff=clamp(blurL-lc,0.0,0.35);vec3 dk=clamp(c-vec3(darkDiff*u_strength),0.0,1.0);gl_FragColor=vec4(dk,lum(dk));}';"
        + "var FS_SOBEL="
        + "'precision highp float;uniform sampler2D u_tex;uniform vec2 u_pt;varying vec2 v_uv;'"
        + "+'float L(float dx,float dy){return texture2D(u_tex,v_uv+vec2(dx,dy)*u_pt).a;}'"
        + "+'void main(){vec3 c=texture2D(u_tex,v_uv).rgb;'"
        + "+'float tl=L(-1.0,-1.0),tc=L(0.0,-1.0),tr=L(1.0,-1.0),ml=L(-1.0,0.0),mr=L(1.0,0.0),bl=L(-1.0,1.0),bc=L(0.0,1.0),br=L(1.0,1.0);'"
        + "+'float gx=(-tl-2.0*ml-bl)+(tr+2.0*mr+br),gy=(-tl-2.0*tc-tr)+(bl+2.0*bc+br);'"
        + "+'gl_FragColor=vec4(c,clamp(sqrt(gx*gx+gy*gy),0.0,1.0));}';"
        + "var FS_UPSCALE="
        + "'precision highp float;uniform sampler2D u_tex;uniform vec2 u_pt;uniform float u_sharp;uniform float u_push;uniform float u_flipY;varying vec2 v_uv;'"
        + "+'vec4 S(vec2 uv,float dx,float dy){return texture2D(u_tex,uv+vec2(dx,dy)*u_pt);}'"
        + "+'void main(){vec2 uv=vec2(v_uv.x,u_flipY>0.5?1.0-v_uv.y:v_uv.y);vec4 mc=S(uv,0.0,0.0);'"
        + "+'vec4 n=S(uv,0.0,-1.0),s=S(uv,0.0,1.0),w=S(uv,-1.0,0.0),e=S(uv,1.0,0.0);'"
        + "+'vec4 tl=S(uv,-1.0,-1.0),tr=S(uv,1.0,-1.0),bl=S(uv,-1.0,1.0),br=S(uv,1.0,1.0);'"
        + "+'vec3 col=mc.rgb;float g=mc.a;'"
        + "+'if(g>0.05){float gN=(tl.a+n.a+tr.a)/3.0,gS=(bl.a+s.a+br.a)/3.0,gW=(tl.a+w.a+bl.a)/3.0,gE=(tr.a+e.a+br.a)/3.0;'"
        + "+'if(gN>g&&gN>gS)col=mix(col,n.rgb,u_push*clamp(gN-g,0.0,0.65));else if(gS>g&&gS>gN)col=mix(col,s.rgb,u_push*clamp(gS-g,0.0,0.65));'"
        + "+'if(gW>g&&gW>gE)col=mix(col,w.rgb,u_push*clamp(gW-g,0.0,0.65));else if(gE>g&&gE>gW)col=mix(col,e.rgb,u_push*clamp(gE-g,0.0,0.65));}'"
        + "+'vec3 mn=min(col,min(min(n.rgb,s.rgb),min(w.rgb,e.rgb))),mx=max(col,max(max(n.rgb,s.rgb),max(w.rgb,e.rgb)));'"
        + "+'vec3 amp=sqrt(clamp(min(mn,vec3(1.0)-mx)/max(mx,vec3(0.0001)),0.0,1.0));'"
        + "+'vec3 wt=amp*(-u_sharp);vec3 cas=clamp((col+(n.rgb+s.rgb+w.rgb+e.rgb)*wt)/(1.0+4.0*wt),0.0,1.0);'"
        + "+'gl_FragColor=vec4(clamp((cas-0.5)*1.04+0.5,0.0,1.0),1.0);}';"
        + "var WGSL_BLIT='struct Out{@builtin(position) p:vec4f,@location(0) uv:vec2f};@vertex fn vs(@builtin(vertex_index) i:u32)->Out{var p=array<vec2f,4>(vec2f(-1.0,-1.0),vec2f(1.0,-1.0),vec2f(-1.0,1.0),vec2f(1.0,1.0));var u=array<vec2f,4>(vec2f(0.0,1.0),vec2f(1.0,1.0),vec2f(0.0,0.0),vec2f(1.0,0.0));var o:Out;o.p=vec4f(p[i],0.0,1.0);o.uv=u[i];return o;}@group(0) @binding(0) var smp:sampler;@group(0) @binding(1) var tex:texture_2d<f32>;@fragment fn fs(inp:Out)->@location(0) vec4f{return textureSample(tex,smp,inp.uv);}';"
        + "var libP=null;function loadLib(){if(window.__WW_A4K_LIB__&&window.__WW_A4K_LIB__.ModeA&&window.__WW_A4K_LIB__.ModeAA)return Promise.resolve(window.__WW_A4K_LIB__);if(libP)return libP;libP=(async function(){var us=['https://cdn.jsdelivr.net/npm/anime4k-webgpu/+esm','https://esm.sh/anime4k-webgpu?bundle'];for(var i=0;i<us.length;i++){try{var m=await import(us[i]);if(m&&m.ModeA&&m.ModeAA){window.__WW_A4K_LIB__=m;return m;}}catch(e){state.gErr='CDN import: '+(e&&e.message?e.message:'blocked');}}return null;})();return libP;}"
        + "var state={mode:'off',backend:'none',seq:0,gErr:'',video:null,canvas:null,gl:null,progs:null,vbo:null,vidTex:null,fboA:null,texA:null,fboB:null,texB:null,fboW:0,fboH:0,gLib:null,gDev:null,gCtx:null,gBlit:null,gSmp:null,gIn:null,gPipe:null,gBg:null,gIW:0,gIH:0,gOW:0,gOH:0,gPm:'',gVal:false,rafId:0,rvfcId:0,ro:null,mo:null,pt:0,lastVidTime:-1,slowStreak:0,running:false,painted:false,lastSt:0,usingSvgFallback:false,svgEl:null,pSeek:0,seekDoneFor:null,lastRepT:-1,maxOutW:2560,maxOutH:1440};"
        + "function notifyHost(st,dt){try{window.top.postMessage({source:'wonderwatch_a4k_status',mode:state.mode,status:st,detail:dt||''},'*');}catch(_){}}"
        + "function fwdMsg(p){try{var f=document.querySelectorAll('iframe');for(var i=0;i<f.length;i++){try{if(f[i].contentWindow)f[i].contentWindow.postMessage(p,'*');}catch(_){}}}catch(_){}}"
        + "function fwd(m){fwdMsg({source:'wonderwatch_a4k',mode:m});}"
        + "function trySeek(v){if(!v||state.pSeek<=2||state.seekDoneFor===v)return;if(v.readyState>=1){var d=Number(v.duration)||0;if(d>0&&state.pSeek>=d-3){state.seekDoneFor=v;return;}if((v.currentTime||0)<3){try{v.currentTime=state.pSeek;}catch(_){}}state.seekDoneFor=v;}}"
        + "function cs(gl,t,s){var sh=gl.createShader(t);gl.shaderSource(sh,s);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){gl.deleteShader(sh);return null;}return sh;}"
        + "function mp(gl,fs){var v=cs(gl,gl.VERTEX_SHADER,VS),f=cs(gl,gl.FRAGMENT_SHADER,fs);if(!v||!f)return null;var p=gl.createProgram();gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);if(!gl.getProgramParameter(p,gl.LINK_STATUS)){gl.deleteProgram(p);return null;}return{prog:p,aPos:gl.getAttribLocation(p,'a_pos'),uTex:gl.getUniformLocation(p,'u_tex'),uPt:gl.getUniformLocation(p,'u_pt'),uStrength:gl.getUniformLocation(p,'u_strength'),uSharp:gl.getUniformLocation(p,'u_sharp'),uPush:gl.getUniformLocation(p,'u_push'),uFlipY:gl.getUniformLocation(p,'u_flipY')};}"
        + "function ct(gl,w,h){var t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);if(w>0&&h>0)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);return t;}"
        + "function ef(gl,w,h){if(state.fboW===w&&state.fboH===h&&state.fboA&&state.fboB)return;if(state.fboA)gl.deleteFramebuffer(state.fboA);if(state.fboB)gl.deleteFramebuffer(state.fboB);if(state.texA)gl.deleteTexture(state.texA);if(state.texB)gl.deleteTexture(state.texB);state.texA=ct(gl,w,h);state.fboA=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,state.fboA);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,state.texA,0);state.texB=ct(gl,w,h);state.fboB=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,state.fboB);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,state.texB,0);gl.bindFramebuffer(gl.FRAMEBUFFER,null);state.fboW=w;state.fboH=h;}"
        + "function rsvg(){if(state.video&&state.usingSvgFallback){try{state.video.style.removeProperty('filter');}catch(_){}}state.usingSvgFallback=false;if(state.svgEl&&state.svgEl.parentNode){try{state.svgEl.parentNode.removeChild(state.svgEl);}catch(_){}}state.svgEl=null;}"
        + "function isHq(m){return m==='mode_aa'||m==='mode_bb'||m==='mode_ca';}"
        + "function pLbl(m){return({mode_a:'Mode A',mode_b:'Mode B',mode_c:'Mode C',mode_aa:'Mode A+A',mode_bb:'Mode B+B',mode_ca:'Mode C+A'})[m]||'Off';}"
        + "function pCtor(lib,m){var k=({mode_a:'ModeA',mode_b:'ModeB',mode_c:'ModeC',mode_aa:'ModeAA',mode_bb:'ModeBB',mode_ca:'ModeCA'})[m]||'ModeA';return lib[k]||lib.ModeA;}"
        + "function asvg(v){td(false);if(!v)return;rsvg();var hq=isHq(state.mode),k=hq?'-0.55':'-0.38',c=hq?'3.20':'2.52';var s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('style','position:fixed;width:0;height:0;pointer-events:none;opacity:0;');s.innerHTML='<defs><filter id=\"ww-a4k-svg-f\" color-interpolation-filters=\"sRGB\"><feConvolveMatrix order=\"3\" kernelMatrix=\"0 '+k+' 0 '+k+' '+c+' '+k+' 0 '+k+' 0\" preserveAlpha=\"true\"/></filter></defs>';var rt=(typeof v.getRootNode==='function')?v.getRootNode():document;var h=(rt&&rt!==document&&rt.appendChild)?rt:(document.body||document.documentElement);h.appendChild(s);state.svgEl=s;state.usingSvgFallback=true;state.backend='svg';v.style.setProperty('filter','url(#ww-a4k-svg-f) contrast('+(hq?'1.06':'1.03')+') saturate('+(hq?'1.06':'1.03')+')','important');notifyHost('active_svg','Edge-Restore ('+pLbl(state.mode)+') • CORS stream');}"
        + "function td(clr){state.running=false;state.painted=false;state.backend='none';if(state.rafId){cancelAnimationFrame(state.rafId);state.rafId=0;}if(state.rvfcId&&state.video&&state.video.cancelVideoFrameCallback){try{state.video.cancelVideoFrameCallback(state.rvfcId);}catch(_){}state.rvfcId=0;}if(state.ro){try{state.ro.disconnect();}catch(_){}state.ro=null;}if(state.video){try{state.video.style.removeProperty('opacity');}catch(_){}}if(state.gl){try{var e=state.gl.getExtension('WEBGL_lose_context');if(e)e.loseContext();}catch(_){}}if(state.gIn){try{state.gIn.destroy();}catch(_){}}if(state.gDev){try{state.gDev.destroy();}catch(_){}}if(state.canvas&&state.canvas.parentNode){try{state.canvas.parentNode.removeChild(state.canvas);}catch(_){}}state.canvas=null;state.gl=null;state.progs=null;state.vbo=null;state.vidTex=null;state.fboA=null;state.fboB=null;state.texA=null;state.texB=null;state.fboW=0;state.fboH=0;state.gDev=null;state.gCtx=null;state.gBlit=null;state.gSmp=null;state.gIn=null;state.gPipe=null;state.gBg=null;state.gIW=0;state.gIH=0;state.gOW=0;state.gOH=0;state.gPm='';state.gVal=false;state.lastVidTime=-1;state.slowStreak=0;if(clr!==false)rsvg();}"
        + "function gref(v){var p=v.parentNode;if(p&&p.nodeType===1)return p;if(p&&p.host&&p.host.nodeType===1)return p.host;return null;}"
        + "function sync(){var v=state.video,c=state.canvas;if(!v||!c)return false;var vw=v.videoWidth||0,vh=v.videoHeight||0;if(vw<16||vh<16)return false;var vr=v.getBoundingClientRect(),bw=vr.width||v.clientWidth||v.offsetWidth||0,bh=vr.height||v.clientHeight||v.offsetHeight||0;if(bw<16||bh<16)return false;var va=vw/vh,ba=bw/bh,dw=bw,dh=bh,ox=0,oy=0;if(ba>va){dh=bh;dw=bh*va;ox=(bw-dw)*0.5;}else{dw=bw;dh=bw/va;oy=(bh-dh)*0.5;}var ref=gref(v),pr=ref?ref.getBoundingClientRect():vr;c.style.setProperty('left',((vr.left-pr.left)+ox)+'px','important');c.style.setProperty('top',((vr.top-pr.top)+oy)+'px','important');c.style.setProperty('width',dw+'px','important');c.style.setProperty('height',dh+'px','important');try{var vz=getComputedStyle(v).zIndex;if(vz&&vz!=='auto')c.style.setProperty('z-index',vz,'important');else c.style.removeProperty('z-index');}catch(_){}var sf=Math.min(2.0,state.maxOutW/vw,state.maxOutH/vh);if(sf<1.0)sf=1.0;var cw=Math.max(vw,Math.round(vw*sf)),ch=Math.max(vh,Math.round(vh*sf));if(c.width!==cw||c.height!==ch){c.width=cw;c.height=ch;}return true;}"
        + "function hslow(el){if(el>38){state.slowStreak++;if(state.slowStreak>=30){state.slowStreak=0;if(isHq(state.mode)){var dn=({mode_aa:'mode_a',mode_bb:'mode_b',mode_ca:'mode_c'})[state.mode]||'mode_a';state.mode=dn;state.lastSt=0;notifyHost('stepdown_fast','Stepped down to '+pLbl(dn)+' for smooth playback');}else{state.mode='off';td(true);notifyHost('auto_disabled','Auto-disabled to prevent lag');return true;}}}else{state.slowStreak=Math.max(0,state.slowStreak-2);}return false;}"
        + "function egp(vw,vh,cw,ch){if(state.gPipe&&state.gIn&&state.gIW===vw&&state.gIH===vh&&state.gOW===cw&&state.gOH===ch&&state.gPm===state.mode)return true;try{if(state.gIn){try{state.gIn.destroy();}catch(_){}}state.gIn=state.gDev.createTexture({size:[vw,vh,1],format:'rgba16float',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});var C=pCtor(state.gLib,state.mode);state.gPipe=new C({device:state.gDev,inputTexture:state.gIn,nativeDimensions:{width:vw,height:vh},targetDimensions:{width:cw,height:ch}});state.gBg=state.gDev.createBindGroup({layout:state.gBlit.getBindGroupLayout(0),entries:[{binding:0,resource:state.gSmp},{binding:1,resource:state.gPipe.getOutputTexture().createView()}]});state.gIW=vw;state.gIH=vh;state.gOW=cw;state.gOH=ch;state.gPm=state.mode;return true;}catch(e){state.gErr='Pipeline: '+(e&&e.message?e.message:String(e));return false;}}"
        + "function rfg(){if(!state.running||state.backend!=='webgpu'||!state.video||!state.gDev||state.mode==='off')return;var v=state.video,c=state.canvas;var fsEl=document.fullscreenElement||document.webkitFullscreenElement;if(fsEl===v){try{v.style.removeProperty('opacity');}catch(_){}return;}if(v.readyState<2||v.videoWidth<16||v.videoHeight<16)return;if(!sync())return;var vw=v.videoWidth,vh=v.videoHeight;if(!egp(vw,vh,c.width,c.height)){attGl(v);return;}var t0=performance.now(),cs=!state.gVal;if(cs){try{state.gDev.pushErrorScope('validation');}catch(_){cs=false;}}try{state.gDev.queue.copyExternalImageToTexture({source:v},{texture:state.gIn},[vw,vh]);}catch(e){if(cs){try{state.gDev.popErrorScope();}catch(_){}}asvg(v);return;}try{var enc=state.gDev.createCommandEncoder();state.gPipe.pass(enc);var rp=enc.beginRenderPass({colorAttachments:[{view:state.gCtx.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]});rp.setPipeline(state.gBlit);rp.setBindGroup(0,state.gBg);rp.draw(4,1,0,0);rp.end();state.gDev.queue.submit([enc.finish()]);}catch(e){if(cs){try{state.gDev.popErrorScope();}catch(_){}}state.gErr='Render: '+(e&&e.message?e.message:String(e));attGl(v);return;}if(cs){state.gVal=true;state.gDev.popErrorScope().then(function(err){if(err&&state.running&&state.backend==='webgpu'&&state.video===v){state.gErr='Val: '+(err.message||String(err));attGl(v);}}).catch(function(){});}v.style.setProperty('opacity','0.001','important');var el=performance.now()-t0,now=Date.now();if(!state.painted||(now-state.lastSt)>4000){state.painted=true;state.lastSt=now;notifyHost('active_webgl','WebGPU • '+pLbl(state.mode)+' • '+vw+'x'+vh+' → '+c.width+'x'+c.height+' • '+el.toFixed(1)+' ms');}hslow(el);}"
        + "function dp(gl,p,it,of,w,h,px,py,st,sh,pu,fy){gl.bindFramebuffer(gl.FRAMEBUFFER,of);gl.viewport(0,0,w,h);gl.useProgram(p.prog);gl.bindBuffer(gl.ARRAY_BUFFER,state.vbo);gl.enableVertexAttribArray(p.aPos);gl.vertexAttribPointer(p.aPos,2,gl.FLOAT,false,0,0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,it);gl.uniform1i(p.uTex,0);if(p.uPt)gl.uniform2f(p.uPt,px,py);if(p.uStrength)gl.uniform1f(p.uStrength,st);if(p.uSharp)gl.uniform1f(p.uSharp,sh);if(p.uPush)gl.uniform1f(p.uPush,pu);if(p.uFlipY)gl.uniform1f(p.uFlipY,fy);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);}"
        + "function rfgl(){if(!state.running||state.backend!=='webgl'||!state.video||!state.gl||state.mode==='off')return;var v=state.video,gl=state.gl,P=state.progs;var fsEl=document.fullscreenElement||document.webkitFullscreenElement;if(fsEl===v){try{v.style.removeProperty('opacity');}catch(_){}return;}if(v.readyState<2||v.videoWidth<16||v.videoHeight<16)return;if(!sync())return;var t0=performance.now(),vw=v.videoWidth,vh=v.videoHeight,hq=isHq(state.mode),mw=hq?1280:960,sc=Math.min(1.0,mw/vw),pw=Math.max(16,Math.round(vw*sc)),ph=Math.max(16,Math.round(vh*sc));ef(gl,pw,ph);try{gl.bindTexture(gl.TEXTURE_2D,state.vidTex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,v);}catch(e){asvg(v);return;}var px=1.0/pw,py=1.0/ph;if(hq){dp(gl,P.restore,state.vidTex,state.fboA,pw,ph,px,py,0,0,0,0);dp(gl,P.darken,state.texA,state.fboB,pw,ph,px,py,0.85,0,0,0);dp(gl,P.sobel,state.texB,state.fboA,pw,ph,px,py,0,0,0,0);dp(gl,P.upscale,state.texA,null,state.canvas.width,state.canvas.height,px,py,0,0.195,0.65,1.0);}else{dp(gl,P.darken,state.vidTex,state.fboA,pw,ph,px,py,0.58,0,0,0);dp(gl,P.sobel,state.texA,state.fboB,pw,ph,px,py,0,0,0,0);dp(gl,P.upscale,state.texB,null,state.canvas.width,state.canvas.height,px,py,0,0.16,0.45,1.0);}v.style.setProperty('opacity','0.001','important');var el=performance.now()-t0,now=Date.now();if(!state.painted||(now-state.lastSt)>4000){state.painted=true;state.lastSt=now;var es=state.gErr?(' ['+state.gErr.slice(0,55)+']'):'';notifyHost('active_webgl','WebGL • '+pLbl(state.mode)+' • '+vw+'x'+vh+' → '+state.canvas.width+'x'+state.canvas.height+es);}hslow(el);}"
        + "function rf(){if(state.backend==='webgpu')rfg();else if(state.backend==='webgl')rfgl();}"
        + "function sched(){if(!state.running||!state.video||state.mode==='off')return;var v=state.video;if(typeof v.requestVideoFrameCallback==='function'){state.rvfcId=v.requestVideoFrameCallback(function(){state.rvfcId=0;rf();sched();});}else{state.rafId=requestAnimationFrame(function(){state.rafId=0;if(v.currentTime!==state.lastVidTime||!state.painted){state.lastVidTime=v.currentTime;rf();}sched();});}}"
        + "function bind(v){if(typeof ResizeObserver==='function'){state.ro=new ResizeObserver(function(){sync();rf();});state.ro.observe(v);}if(!v.__wwA4kL){v.__wwA4kL=true;v.addEventListener('loadedmetadata',function(){trySeek(v);});v.addEventListener('loadeddata',function(){trySeek(v);if(state.video===v){sync();rf();}});v.addEventListener('canplay',function(){trySeek(v);if(state.video===v){sync();rf();}});v.addEventListener('play',function(){trySeek(v);if(state.video===v){sync();rf();}});v.addEventListener('playing',function(){trySeek(v);if(state.video===v){sync();rf();}});v.addEventListener('pause',function(){if(state.video===v)rf();});v.addEventListener('seeked',function(){if(state.video===v)rf();});v.addEventListener('ended',function(){try{window.top.postMessage({source:'wonderwatch_time',ended:true,currentTime:v.currentTime||0},'*');}catch(_){}});}if(!window.__wwA4kWL){window.__wwA4kWL=true;document.addEventListener('fullscreenchange',function(){setTimeout(function(){sync();rf();},90);});window.addEventListener('resize',function(){sync();rf();});}}"
        + "function mkc(v){var p=v.parentNode;if(!p)return null;var ref=gref(v);if(ref){try{if(getComputedStyle(ref).position==='static')ref.style.position='relative';}catch(_){}}var c=document.createElement('canvas');c.setAttribute('data-ww-anime4k','1');c.style.cssText='position:absolute!important;pointer-events:none!important;background:transparent!important;display:block!important;visibility:visible!important;opacity:1!important;margin:0!important;padding:0!important;border:0!important;max-width:none!important;max-height:none!important;';p.insertBefore(c,v.nextSibling);return c;}"
        + "function attGl(v){if(!v||state.mode==='off')return;td(true);state.video=v;var c=mkc(v);if(!c)return;var o={alpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:true,powerPreference:'high-performance'};var gl=c.getContext('webgl2',o)||c.getContext('webgl',o)||c.getContext('experimental-webgl',o);if(!gl){if(c.parentNode)c.parentNode.removeChild(c);asvg(v);return;}var P={restore:mp(gl,FS_RESTORE),darken:mp(gl,FS_DARKEN),sobel:mp(gl,FS_SOBEL),upscale:mp(gl,FS_UPSCALE)};if(!P.restore||!P.darken||!P.sobel||!P.upscale){if(c.parentNode)c.parentNode.removeChild(c);asvg(v);return;}var vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);state.canvas=c;state.gl=gl;state.progs=P;state.vbo=vb;state.vidTex=ct(gl,0,0);state.backend='webgl';state.running=true;state.painted=false;state.lastSt=0;c.addEventListener('webglcontextlost',function(e){e.preventDefault();state.mode='off';td(true);notifyHost('context_lost','WebGL context lost — Anime4K disabled safely');},false);bind(v);sync();rf();sched();}"
        + "async function att(v){if(!v||state.mode==='off')return;if(state.video===v&&(state.running||state.usingSvgFallback))return;var ms=++state.seq;state.gErr='';td(true);state.video=v;if(navigator.gpu){try{var lib=await loadLib();if(ms!==state.seq||state.mode==='off')return;if(!lib){if(!state.gErr)state.gErr='lib unavailable';}else{var ad=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});if(ms!==state.seq||state.mode==='off')return;if(!ad){state.gErr='no adapter';}else{var dev=await ad.requestDevice();if(ms!==state.seq||state.mode==='off'){try{dev.destroy();}catch(_){}return;}var c=mkc(v);if(c){var ctx=c.getContext('webgpu');if(ctx){var fmt=navigator.gpu.getPreferredCanvasFormat();ctx.configure({device:dev,format:fmt,alphaMode:'opaque'});var sm=dev.createShaderModule({code:WGSL_BLIT});var bp=dev.createRenderPipeline({layout:'auto',vertex:{module:sm,entryPoint:'vs'},fragment:{module:sm,entryPoint:'fs',targets:[{format:fmt}]},primitive:{topology:'triangle-strip'}});var smp=dev.createSampler({magFilter:'linear',minFilter:'linear'});state.canvas=c;state.gLib=lib;state.gDev=dev;state.gCtx=ctx;state.gBlit=bp;state.gSmp=smp;state.gVal=false;state.backend='webgpu';state.running=true;state.painted=false;state.lastSt=0;dev.lost.then(function(){if(state.gDev===dev&&state.running){state.mode='off';td(true);notifyHost('context_lost','WebGPU device lost — Anime4K disabled safely');}});bind(v);sync();rf();sched();return;}state.gErr='no webgpu ctx';if(c.parentNode)c.parentNode.removeChild(c);}try{dev.destroy();}catch(_){}}}}catch(e){state.gErr=e&&e.message?e.message:String(e);}}else{state.gErr='no navigator.gpu';}if(ms!==state.seq||state.mode==='off')return;attGl(v);}"
        + "function cv(r,o){if(!r||!r.querySelectorAll)return;var vs=r.querySelectorAll('video');for(var i=0;i<vs.length;i++)o.push(vs[i]);var al=r.querySelectorAll('*');for(var j=0;j<al.length;j++){if(al[j].shadowRoot)cv(al[j].shadowRoot,o);}}"
        + "function fbv(){var vs=[],b=null,ba=-1;cv(document,vs);for(var i=0;i<vs.length;i++){var r=vs[i].getBoundingClientRect(),a=r.width*r.height;if(a>ba){ba=a;b=vs[i];}}return b;}"
        + "function eo(){if(!state.mo&&document.documentElement){state.mo=new MutationObserver(function(){if(state.mode==='off')return;var v=fbv();if(v&&v!==state.video)att(v);});state.mo.observe(document.documentElement,{childList:true,subtree:true});}if(!state.pt){state.pt=setInterval(function(){var v=fbv();if(v){trySeek(v);if(!v.paused&&v.currentTime>1&&Math.abs(v.currentTime-state.lastRepT)>=2){state.lastRepT=v.currentTime;try{window.top.postMessage({source:'wonderwatch_time',currentTime:v.currentTime,duration:v.duration||0},'*');}catch(_){}}if(state.mode!=='off'){if(v!==state.video||(!state.running&&!state.usingSvgFallback))att(v);else if(state.running&&!state.painted&&v.readyState>=2)rf();}}if(state.mode!=='off')fwd(state.mode);if(state.pSeek>2&&!state.seekDoneFor)fwdMsg({source:'wonderwatch_seek',time:state.pSeek});},900);}}"
        + "eo();"
        + "window.__wwSeekVideo=function(s){var sec=Math.floor(Number(s)||0);if(sec<=2)return;state.pSeek=sec;state.seekDoneFor=null;fwdMsg({source:'wonderwatch_seek',time:sec});var v=fbv();if(v){bind(v);trySeek(v);}};"
        + "window.__wwSetAnime4kMode=function(m){var x=String(m||'off').toLowerCase();if(x==='fast')x='mode_a';else if(x==='hq')x='mode_aa';var n=(x==='mode_a'||x==='mode_b'||x==='mode_c'||x==='mode_aa'||x==='mode_bb'||x==='mode_ca')?x:'off';state.mode=n;fwd(n);if(n==='off'){state.seq++;td(true);state.video=null;notifyHost('off','Anime4K off');return;}eo();var v=fbv();if(v){if(state.usingSvgFallback)asvg(v);else if(state.video===v&&state.running){state.lastSt=0;sync();rf();}else att(v);}};"
        + "window.addEventListener('message',function(ev){try{var d=typeof ev.data==='string'?JSON.parse(ev.data):ev.data;if(!d)return;if(d.source==='wonderwatch_a4k'&&typeof d.mode==='string')window.__wwSetAnime4kMode(d.mode);else if(d.source==='wonderwatch_seek'&&typeof d.time==='number')window.__wwSeekVideo(d.time);}catch(_){}});"
        + "})();";
}
