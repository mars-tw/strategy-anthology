/* 舞台後端：同一份繪製清單，WebGL2 與 Canvas 2D 各做一套，才量得出差別。
 * 座標一律是畫布像素。紋理一律是一般（非預乘）透明度，add 0..1 代表往「加亮」混多少。 */
(function () {
  "use strict";
  // Reuse the perimeter of the same map in the non-playable margins of
  // wide phones. Only the board is projected and accepts game coordinates.
  function margins(q, width, height, draw) {
    if (q.x<=0 && q.y<=0 && q.x+q.w>=width && q.y+q.h>=height) return;
    function pieces(at, extent, end) {
      const spans=[[at,at+extent,0,1]];
      if (at>0) spans.push([0,at,Math.min(.09,at/extent),0]);
      const tail=at+extent;
      if (tail<end) spans.push([tail,end,1,1-Math.min(.09,(end-tail)/extent)]);
      return spans;
    }
    const xs=pieces(q.x,q.w,width),ys=pieces(q.y,q.h,height);
    for(const x of xs) for(const y of ys) {
      if(x===xs[0] && y===ys[0]) continue;
      draw(x[0],y[0],x[1],y[1],x[2],y[2],x[3],y[3]);
    }
  }
  const VS = `#version 300 es
in vec2 p; in vec2 t; in vec4 c; in vec2 m; uniform vec2 res; out vec2 uv; out vec4 col; out vec2 mm;
void main(){ uv=t; col=c; mm=m; gl_Position=vec4(p.x/res.x*2.-1., 1.-p.y/res.y*2., 0., 1.); }`;
  const FS_SPRITE = `#version 300 es
precision mediump float; in highp vec2 uv; in vec4 col; in vec2 mm; uniform sampler2D tx; out vec4 o;
void main(){ vec4 s=texture(tx,uv); vec3 r=s.rgb*col.rgb; r=mix(r,vec3(s.a),mm.y); o=vec4(r*col.a, s.a*col.a*(1.-mm.x)); }`;
  // 底圖：水和熔岩照流動圖推、樹葉輕晃、燈火明滅、放大招時整片壓暗
  const FS_PLATE = `#version 300 es
precision highp float; in vec2 uv; in vec4 col; in vec2 mm; uniform sampler2D tx, msk, flw; uniform float time, hasMask, hasFlow, amp; uniform vec2 px; uniform vec3 dim; uniform vec4 playable; uniform float fringe; out vec4 o;
void main(){ vec3 c; vec4 k=vec4(0.); vec2 u=uv;
  if(hasMask>.5){ k=texture(msk,uv); vec2 q=uv/px*.055; u+=vec2(sin(time*1.15+q.y*.7+q.x*.4), .35*sin(time*1.6+q.x))*px*1.6*k.g; }
  c=texture(tx,u).rgb;
  if(hasFlow>.5){ vec4 f=texture(flw,uv); if(f.b>.02){ vec2 d=(f.rg-.5)*2.*f.b*amp; float a=fract(time*.42), b=fract(time*.42+.5); vec3 m=mix(texture(tx,u-d*(a-.5)).rgb, texture(tx,u-d*(b-.5)).rgb, abs(2.*a-1.)); c=mix(c,m,smoothstep(.02,.2,f.b)); c+=c*k.r*.16*sin(time*1.7+uv.y*60.+uv.x*35.); } }
  c+=c*k.b*(.14+.16*sin(time*7.3+uv.x*90.)*sin(time*5.1+uv.y*70.)); // Reflected scenery starts at the exact brightness of the playable plate.
  vec2 d=max(playable.xy-gl_FragCoord.xy,gl_FragCoord.xy-playable.zw);
  float blend=smoothstep(0.,fringe,max(d.x,d.y));
  o=vec4(c*dim*mix(vec3(1.),col.rgb,blend),1.); }`;
  const FS_BRIGHT = `#version 300 es
precision mediump float; in highp vec2 uv; in vec4 col; in vec2 mm; uniform sampler2D tx; uniform highp vec2 px; out vec4 o;
void main(){ vec3 c=(texture(tx,uv+px*vec2(-1,-1)).rgb+texture(tx,uv+px*vec2(1,-1)).rgb+texture(tx,uv+px*vec2(-1,1)).rgb+texture(tx,uv+px*vec2(1,1)).rgb)*.25; float l=max(c.r,max(c.g,c.b)); o=vec4(c*smoothstep(.80,1.,l),1.); }`;
  const FS_BLUR = `#version 300 es
precision mediump float; in highp vec2 uv; in vec4 col; in vec2 mm; uniform sampler2D tx; uniform highp vec2 px; out vec4 o;
void main(){ vec3 c=texture(tx,uv).rgb*.227; c+=(texture(tx,uv+px*1.385).rgb+texture(tx,uv-px*1.385).rgb)*.316; c+=(texture(tx,uv+px*3.231).rgb+texture(tx,uv-px*3.231).rgb)*.0703; o=vec4(c,1.); }`;
  // 收尾：衝擊波扭曲、光暈、暗角、閃白
  const FS_POST = `#version 300 es
precision highp float; in vec2 uv; in vec4 col; in vec2 mm; uniform sampler2D tx, blm; uniform vec4 rip; uniform float asp, flash, sat, vig; uniform vec3 grade; out vec4 o;
void main(){ vec2 u=uv; if(rip.w>0.){ vec2 d=(uv-rip.xy)*vec2(asp,1.); float r=length(d), b=r-rip.z; float k=exp(-b*b*420.)*rip.w*smoothstep(.10,.34,rip.z); u-=normalize(d+1e-5)*k*.034/vec2(asp,1.); }
  vec3 c; if(rip.w>.25){ vec2 q=(u-rip.xy)*.006*rip.w; c=vec3(texture(tx,u+q).r, texture(tx,u).g, texture(tx,u-q).b); } else c=texture(tx,u).rgb;
  c+=texture(blm,u).rgb*.70; float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,sat)*grade; vec2 v=(uv-.5)*vec2(.92,1.); c*=1.-vig*smoothstep(.22,.78,dot(v,v)*2.); c=c/(1.+max(vec3(0.),c-.82)*.55); vec2 fd=(uv-vec2(rip.x,rip.y))*vec2(asp,1.); float fg=flash*(.30+.95*exp(-dot(fd,fd)*5.)); c=c*(1.+fg*1.1)+vec3(1.,.84,.58)*fg*fg*.85; o=vec4(c,1.); }`;

  const SHADERS = { spr: FS_SPRITE, plate: FS_PLATE, bright: FS_BRIGHT, blur: FS_BLUR, post: FS_POST }, GLOPT = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: false };
  const now = () => performance.now(), pause = () => new Promise(r => setTimeout(r, 4));
  // 在背景執行緒先試一次：取得 WebGL、編譯、真的畫一格。卡住的話只卡背景，主畫面還活著，才有機會改用 Canvas 2D。
  const PROBE = `onmessage=e=>{const o=e.data,T=performance.now(),d={};const say=s=>postMessage({step:s});try{say("context");const c=new OffscreenCanvas(16,16),g=c.getContext("webgl2",o.opt);d.context=Math.round(performance.now()-T);if(!g){postMessage({state:"unsupported",why:"背景執行緒拿不到 webgl2",d});return}
    const v=g.createShader(g.VERTEX_SHADER);g.shaderSource(v,o.VS);g.compileShader(v);g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,new Float32Array([-9,-9,0,0, 40,-9,1,0, -9,40,0,1]),g.STATIC_DRAW);g.enableVertexAttribArray(0);g.enableVertexAttribArray(1);g.vertexAttribPointer(0,2,g.FLOAT,false,16,0);g.vertexAttribPointer(1,2,g.FLOAT,false,16,8);const tx=g.createTexture();g.bindTexture(g.TEXTURE_2D,tx);g.texImage2D(g.TEXTURE_2D,0,g.RGBA,1,1,0,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array(4));g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);
    for(const n in o.S){say("compile "+n);const t=performance.now(),f=g.createShader(g.FRAGMENT_SHADER);g.shaderSource(f,o.S[n]);g.compileShader(f);const p=g.createProgram();g.attachShader(p,v);g.attachShader(p,f);["p","t","c","m"].forEach((a,i)=>g.bindAttribLocation(p,i,a));g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS)){postMessage({state:"failed",why:n+" "+(g.getShaderInfoLog(f)||g.getProgramInfoLog(p)||"連結失敗"),d});return}g.useProgram(p);g.uniform2f(g.getUniformLocation(p,"res"),16,16);say("draw "+n);g.drawArrays(g.TRIANGLES,0,3);g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array(4));d[n]=Math.round(performance.now()-t)}
    const x=g.getExtension("WEBGL_lose_context");x&&x.loseContext();postMessage({state:"ok",d})}catch(x){postMessage({state:"unsupported",why:String(x&&x.message||x),d})}};postMessage({step:"started"})`;

  class GL {
    // state：ok 可用、unsupported 背景試不了（直接在主執行緒試）、failed 著色器有錯、timeout 卡住
    static probe(limit) {
      return new Promise(res => {
        let w = null, url = "", last = "", over = false; const t0 = now(), done = r => { if (over) return; over = true; clearTimeout(k); try { w && w.terminate(); url && URL.revokeObjectURL(url); } catch (e) {} res(Object.assign({ ms: Math.round(now() - t0), last }, r)); };
        const k = setTimeout(() => done(last ? { state: "timeout" } : { state: "unsupported", why: "背景執行緒沒有啟動" }), limit);
        try { if (typeof OffscreenCanvas === "undefined" || typeof Worker === "undefined") return done({ state: "unsupported", why: "沒有 OffscreenCanvas" }); url = URL.createObjectURL(new Blob([PROBE], { type: "text/javascript" })); w = new Worker(url); w.onmessage = e => e.data.state ? done(e.data) : (last = e.data.step); w.onerror = e => done({ state: "unsupported", why: String(e.message || "worker error") }); w.postMessage({ VS, S: SHADERS, opt: GLOPT }); } catch (e) { done({ state: "unsupported", why: String(e.message || e) }); }
      });
    }
    static async create(canvas, limit, note) { const g = new GL(canvas, note); try { await g.build(limit, note); return g; } catch (e) { const x = g.gl.getExtension("WEBGL_lose_context"); x && x.loseContext(); throw e; } }
    constructor(canvas, note) {
      const t0 = now(); this.kind = "webgl"; this.cv = canvas; const gl = this.gl = canvas.getContext("webgl2", GLOPT); note && note("gl-context", now() - t0, { ok: !!gl });
      if (!gl) throw new Error("拿不到 webgl2"); this.P = {};
      this.max = 2400; this.F = 10; this.vb = new Float32Array(this.max * 4 * this.F); this.n = 0; this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.vb.byteLength, gl.DYNAMIC_DRAW);
      const ix = new Uint16Array(this.max * 6); for (let i = 0, v = 0; i < ix.length; i += 6, v += 4) { ix[i] = v; ix[i + 1] = v + 1; ix[i + 2] = v + 2; ix[i + 3] = v; ix[i + 4] = v + 2; ix[i + 5] = v + 3; }
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); const st = this.F * 4; [[0, 2, 0], [1, 2, 8], [2, 4, 16], [3, 2, 32]].forEach(([l, s, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, st, o); });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); this.post = true; this.stats = { calls: 0, quads: 0, px: 0 };
    }
    // 全部送出去編譯，一支一支等；每支之間讓出主執行緒，超過時限就放棄
    async build(limit, note) {
      const gl = this.gl, par = gl.getExtension("KHR_parallel_shader_compile"), t0 = now(), late = n => { if (now() - t0 > limit) throw new Error(`著色器 ${n} 超過 ${limit} 毫秒`); }, sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; }, v = sh(gl.VERTEX_SHADER, VS), L = [];
      const send = n => { const p = gl.createProgram(), f = sh(gl.FRAGMENT_SHADER, SHADERS[n]), q = { n, p, f, t: now() }; gl.attachShader(p, v); gl.attachShader(p, f); ["p", "t", "c", "m"].forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p); return q; };
      if (par) for (const n in SHADERS) L.push(send(n));
      for (const n in SHADERS) {
        const q = par ? L.shift() : send(n), t = now(); while (par && !gl.getProgramParameter(q.p, par.COMPLETION_STATUS_KHR)) { late(n); await pause(); }
        if (!gl.getProgramParameter(q.p, gl.LINK_STATUS)) throw new Error(`著色器 ${n}：${gl.getShaderInfoLog(v) || gl.getShaderInfoLog(q.f) || gl.getProgramInfoLog(q.p) || "連結失敗"}`);
        const u = {}, c = gl.getProgramParameter(q.p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < c; i++) { const a = gl.getActiveUniform(q.p, i); u[a.name] = gl.getUniformLocation(q.p, a.name); } this.P[n] = { p: q.p, u }; note && note("shader", now() - (par ? q.t : t), { name: n, parallel: !!par }); late(n); await pause();
      }
      // 每支先畫一格：手機的顯示晶片要到第一次真的畫才做完最後一步，放在載入時做，才不會第一次開火頓一下
      const tw = now(), f = this.fbo(4, 4), d = document.createElement("canvas"); d.width = d.height = 1; const T = this.tex(d); for (const n in this.P) { gl.bindFramebuffer(gl.FRAMEBUFFER, f.f); gl.viewport(0, 0, 4, 4); this.vw = this.vh = 4; this.cur = null; n === "spr" ? gl.enable(gl.BLEND) : gl.disable(gl.BLEND); this.use(this.P[n]); this.bind(1, T.t); this.bind(0, T.t); this.v(0, 0, 4, 0, 4, 4, 0, 4, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0); this.flush(); this.finish(); late("預熱 " + n); }
      gl.enable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f.f); gl.deleteTexture(f.t); gl.deleteTexture(T.t); this.cur = null; note && note("gl-warm", now() - tw); const e = gl.getError(); if (e) throw new Error("WebGL 錯誤碼 " + e);
    }
    tex(img, o = {}) { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !o.data); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); if (o.mip) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); const w = img.width, h = img.height; if (img.close) img.close(); return { t, w, h, img: null }; }
    fbo(w, h) { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR)); [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { f, t, w, h }; }
    resize(w, h) { const gl = this.gl; this.W = w; this.H = h; for (const k of ["scene", "b1", "b2"]) if (this[k]) { gl.deleteTexture(this[k].t); gl.deleteFramebuffer(this[k].f); } this.scene = this.fbo(w, h); const a = Math.max(2, w >> 2), b = Math.max(2, h >> 2); this.b1 = this.fbo(a, b); this.b2 = this.fbo(a, b); }
    use(P) { if (this.cur !== P) { this.flush(); this.gl.useProgram(P.p); this.cur = P; this.gl.uniform2f(P.u.res, this.vw, this.vh); } }
    bind(u, t) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); }
    begin() { const gl = this.gl; this.stats.calls = this.stats.quads = this.stats.px = 0; gl.bindFramebuffer(gl.FRAMEBUFFER, this.post ? this.scene.f : null); gl.viewport(0, 0, this.W, this.H); this.vw = this.W; this.vh = this.H; this.cur = null; this.tx = null; }
    v(x0, y0, x1, y1, x2, y2, x3, y3, u0, v0, u1, v1, r, g, b, a, add, fl) { const q = this.vb; let i = this.n * 40; q[i++] = x0; q[i++] = y0; q[i++] = u0; q[i++] = v0; q[i++] = r; q[i++] = g; q[i++] = b; q[i++] = a; q[i++] = add; q[i++] = fl; q[i++] = x1; q[i++] = y1; q[i++] = u1; q[i++] = v0; q[i++] = r; q[i++] = g; q[i++] = b; q[i++] = a; q[i++] = add; q[i++] = fl; q[i++] = x2; q[i++] = y2; q[i++] = u1; q[i++] = v1; q[i++] = r; q[i++] = g; q[i++] = b; q[i++] = a; q[i++] = add; q[i++] = fl; q[i++] = x3; q[i++] = y3; q[i++] = u0; q[i++] = v1; q[i++] = r; q[i++] = g; q[i++] = b; q[i++] = a; q[i++] = add; q[i++] = fl; if (++this.n >= this.max) this.flush(); }
    flush() { if (!this.n) return; const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.vb.subarray(0, this.n * 40)); gl.drawElements(gl.TRIANGLES, this.n * 6, gl.UNSIGNED_SHORT, 0); this.stats.calls++; this.stats.quads += this.n; this.n = 0; }
    area(x0, y0, x1, y1, x2, y2, x3, y3) { const c = (v, m) => v < 0 ? 0 : v > m ? m : v, W = this.W, H = this.H; const l = c(Math.min(x0, x1, x2, x3), W), r = c(Math.max(x0, x1, x2, x3), W), t = c(Math.min(y0, y1, y2, y3), H), b = c(Math.max(y0, y1, y2, y3), H), bb = (r - l) * (b - t), full = Math.abs((x2 - x0) * (y3 - y1) - (x3 - x1) * (y2 - y0)) / 2; this.stats.px += Math.min(bb, full); }
    free(T) { if (T && T.t) this.gl.deleteTexture(T.t); }
    plate(T, q, o) { const gl = this.gl, P = this.P.plate; this.use(P); this.bind(0, T.base.t); gl.uniform1i(P.u.tx, 0); if (T.mask) { this.bind(1, T.mask.t); gl.uniform1i(P.u.msk, 1); } if (T.flow) { this.bind(2, T.flow.t); gl.uniform1i(P.u.flw, 2); } gl.uniform1f(P.u.hasMask, T.mask ? 1 : 0); gl.uniform1f(P.u.hasFlow, T.flow ? 1 : 0); gl.uniform1f(P.u.amp, o.amp); gl.uniform1f(P.u.time, o.time % 1000); gl.uniform2f(P.u.px, 1 / T.w, 1 / T.h); gl.uniform3f(P.u.dim, ...o.dim);
      gl.uniform4f(P.u.playable,q.x,this.H-q.y-q.h,q.x+q.w,this.H-q.y);
      gl.uniform1f(P.u.fringe,Math.max(1,Math.min(q.w,q.h)*.16));
      gl.disable(gl.BLEND); margins(q,this.W,this.H,(l,t,r,b,u,v,x,y)=>this.v(l,t,r,t,r,b,l,b,u,v,x,y,.60,.60,.70,1,0,0)); this.v(q.x, q.y, q.x + q.w, q.y, q.x + q.w, q.y + q.h, q.x, q.y + q.h, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0); this.flush(); gl.enable(gl.BLEND); this.tx = null; }
    quad(T, f, x0, y0, x1, y1, x2, y2, x3, y3, r, g, b, a, add, fl, flip) { this.use(this.P.spr); if (this.tx !== T) { this.flush(); this.bind(0, T.t); this.gl.uniform1i(this.P.spr.u.tx, 0); this.tx = T; } let u0 = f[0] / T.w, u1 = (f[0] + f[2]) / T.w; const v0 = f[1] / T.h, v1 = (f[1] + f[3]) / T.h; if (flip) { const t = u0; u0 = u1; u1 = t; } this.area(x0, y0, x1, y1, x2, y2, x3, y3); this.v(x0, y0, x1, y1, x2, y2, x3, y3, u0, v0, u1, v1, r, g, b, a, add, fl); }
    full(P, dst, set) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null); this.vw = dst ? dst.w : this.W; this.vh = dst ? dst.h : this.H; gl.viewport(0, 0, this.vw, this.vh); this.cur = null; this.use(P); set(P.u); this.v(0, 0, this.vw, 0, this.vw, this.vh, 0, this.vh, 0, 1, 1, 0, 1, 1, 1, 1, 0, 0); this.stats.px += this.vw * this.vh; this.flush(); }
    end(o) { this.flush(); if (!this.post) return; const gl = this.gl; gl.disable(gl.BLEND); this.full(this.P.bright, this.b1, u => { this.bind(0, this.scene.t); gl.uniform1i(u.tx, 0); gl.uniform2f(u.px, 1 / this.W, 1 / this.H); }); for (let i = 0; i < 2; i++) { const s = 1 + i * 1.6; this.full(this.P.blur, this.b2, u => { this.bind(0, this.b1.t); gl.uniform1i(u.tx, 0); gl.uniform2f(u.px, s / this.b1.w, 0); }); this.full(this.P.blur, this.b1, u => { this.bind(0, this.b2.t); gl.uniform1i(u.tx, 0); gl.uniform2f(u.px, 0, s / this.b1.h); }); }
      this.full(this.P.post, null, u => { this.bind(0, this.scene.t); this.bind(1, this.b1.t); gl.uniform1i(u.tx, 0); gl.uniform1i(u.blm, 1); gl.uniform4f(u.rip, ...o.ripple); gl.uniform1f(u.asp, this.W / this.H); gl.uniform1f(u.flash, o.flash); gl.uniform1f(u.sat, o.sat); gl.uniform1f(u.vig, o.vig); gl.uniform3f(u.grade, ...o.grade); }); gl.enable(gl.BLEND); }
    finish() { const b = new Uint8Array(4); this.gl.readPixels(0, 0, 1, 1, this.gl.RGBA, this.gl.UNSIGNED_BYTE, b); }
  }

  /* Canvas 2D：同樣的清單。做不到的（法線打光、水流、光暈、扭曲、染色）就省略或用替代畫法。 */
  class C2D {
    constructor(canvas) { this.kind = "canvas2d"; this.cv = canvas; this.g = canvas.getContext("2d", { alpha: false }); this.stats = { calls: 0, quads: 0, px: 0 }; this.lightTex = null; }
    tex(img) { return { img, w: img.width, h: img.height }; }
    resize(w, h) { this.W = w; this.H = h; }
    begin() { const g = this.g; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'medium'; this.stats.calls = this.stats.quads = this.stats.px = 0; this.op = "source-over"; }
    mode(m) { if (this.op !== m) { this.g.globalCompositeOperation = m; this.op = m; } }
    plate(T, q, o) { const g = this.g; g.setTransform(1, 0, 0, 1, 0, 0); this.mode("source-over"); g.globalAlpha = 1;
      margins(q,this.W,this.H,(l,t,r,b,u,v,x,y)=>{
        const img=T.base.img;
        g.save();
        g.translate(u>x?r:l,v>y?b:t);
        g.scale(u>x?-1:1,v>y?-1:1);
        g.drawImage(img,Math.min(u,x)*img.width,Math.min(v,y)*img.height,
          Math.max(1,Math.abs(x-u)*img.width),Math.max(1,Math.abs(y-v)*img.height),0,0,r-l+1,b-t+1);
        // Coordinates are reflected here. Fade away from the seam, including corner tiles.
        const span=Math.max(1,Math.min(q.w,q.h)*.16);
        const shade=(x0,y0,x1,y1)=>{
          const gradient=g.createLinearGradient(x0,y0,x1,y1);
          gradient.addColorStop(0,"rgba(8,7,25,0)");
          gradient.addColorStop(.5,"rgba(8,7,25,.18)");
          gradient.addColorStop(1,"rgba(8,7,25,.36)");
          g.fillStyle=gradient;
          g.fillRect(0,0,r-l,b-t);
        };
        if(u>x) u===1?shade(r-l,0,r-l-span,0):shade(0,0,span,0);
        if(v>y) v===1?shade(0,b-t,0,b-t-span):shade(0,0,0,span);
        g.restore();
        this.stats.calls++;
      });
      g.drawImage(T.base.img, q.x, q.y, q.w, q.h); this.stats.calls++; this.stats.px += this.W * this.H; const d = 1 - Math.min(...o.dim); if (d > .01) { g.globalAlpha = d; g.fillStyle = "#060410"; g.fillRect(0, 0, this.W, this.H); g.globalAlpha = 1; this.stats.px += this.W * this.H; } }
    quad(T, f, x0, y0, x1, y1, x2, y2, x3, y3, r, g_, b, a, add, fl, flip) { if (a < .004 || f[2] < 1 || f[3] < 1) return; const g = this.g; this.mode(add > .5 ? "lighter" : "source-over"); g.globalAlpha = Math.min(1, a); const w = f[2], h = f[3]; if (flip) g.setTransform((x0 - x1) / w, (y0 - y1) / w, (x3 - x0) / h, (y3 - y0) / h, x1, y1); else g.setTransform((x1 - x0) / w, (y1 - y0) / w, (x3 - x0) / h, (y3 - y0) / h, x0, y0); let im = T.img; if (r + g_ + b < 2.4 && !T.noTint || (r !== g_ || g_ !== b) && add > .5) im = this.tint(T, f, r, g_, b); if (im === T.img) { const k = T.k || 1; g.drawImage(im, f[0] * k, f[1] * k, w * k, h * k, 0, 0, w, h); } else g.drawImage(im, 0, 0, w, h); this.stats.calls++; this.stats.quads++; this.stats.px += Math.min(this.W * this.H, Math.abs((x1 - x0) * (y3 - y0) - (x3 - x0) * (y1 - y0))); }
    tint(T, f, r, g_, b) { const q = v => Math.min(8, Math.round(Math.min(1, v) * 8)), k = f[0] + "," + f[1] + "," + q(r) + q(g_) + q(b); T.tc = T.tc || new Map(); let c = T.tc.get(k); if (!c) { if (T.tc.size > 260) T.tc.clear(); c = document.createElement("canvas"); c.width = f[2]; c.height = f[3]; const g = c.getContext("2d"), z = T.k || 1, dr = () => g.drawImage(T.img, f[0] * z, f[1] * z, f[2] * z, f[3] * z, 0, 0, f[2], f[3]); dr(); g.globalCompositeOperation = "source-in"; g.fillStyle = `rgb(${q(r) * 31.8 | 0},${q(g_) * 31.8 | 0},${q(b) * 31.8 | 0})`; if (r + g_ + b > .1) { g.globalCompositeOperation = "multiply"; g.fillRect(0, 0, f[2], f[3]); g.globalCompositeOperation = "destination-in"; dr(); } else g.fillRect(0, 0, f[2], f[3]); T.tc.set(k, c); } return c; }
    end(o) { const g = this.g; g.setTransform(1, 0, 0, 1, 0, 0); if (!this.vg || this.vg.w !== this.W) { const q = g.createRadialGradient(this.W / 2, this.H / 2, Math.min(this.W, this.H) * .42, this.W / 2, this.H / 2, Math.hypot(this.W, this.H) * .56); q.addColorStop(0, "rgba(4,2,14,0)"); q.addColorStop(1, "rgba(4,2,14,.62)"); this.vg = { q, w: this.W }; } this.mode("source-over"); g.globalAlpha = 1; g.fillStyle = this.vg.q; g.fillRect(0, 0, this.W, this.H); if (o.flash > .01) { g.globalAlpha = o.flash; g.fillStyle = "#fff4e0"; g.fillRect(0, 0, this.W, this.H); g.globalAlpha = 1; } }
    finish() { this.g.getImageData(0, 0, 1, 1); }
  }
  window.TDStageBackends = { GL, C2D };
})();
