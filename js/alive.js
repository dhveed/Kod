// Brings one still picture to life. It studies the picture first (where the light is, what is soft like sky, smoke or fire, what sits
// close), then redraws it with moving depth, flowing soft parts, breathing light, light shafts, mist and sparks in the picture's own colors.
// Without WebGL the plain picture stays, drifting slowly with CSS.
(function (G) {
  const VS = 'attribute vec2 a;varying vec2 s;void main(){s=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}';
  const FS = `precision highp float;
varying vec2 s;uniform sampler2D pic,map;uniform vec2 fit,off,sun;uniform float t,asp,view,amt;uniform vec3 hot,cool;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 h3(vec2 p){return vec3(h1(p),h1(p+17.3),h1(p+41.7));}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return ns(p)*.55+ns(p*2.1+7.)*.3+ns(p*4.3+19.)*.15;}
float spark(vec2 p,float k,float v,float z){p.y+=t*v;p.x+=sin(p.y*3.+z)*.05;p*=k;vec2 c=floor(p);vec3 r=h3(c+z);if(r.z<.62)return 0.;
 vec2 o=(r.xy-.5)*.6+.12*vec2(sin(t*.9+r.x*6.3),cos(t*.7+r.y*6.3));float d=length(fract(p)-.5-o),q=.018+.03*r.y;
 return(smoothstep(q,0.,d)+.22*smoothstep(q*4.5,0.,d))*(.35+.65*pow(.5+.5*sin(t*(1.+2.*r.x)+r.z*40.),2.));}
void main(){
 float z=1.075+.03*sin(t*.13);vec2 mid=off+fit*.5,slack=fit*(.5-.5/z);
 vec2 uv=mid+(s-.5)*fit/z+slack*.45*vec2(sin(t*.17),cos(t*.121));
 float near=texture2D(map,uv).b;uv+=(near-.5)*slack*.9*vec2(sin(t*.41),.5*cos(t*.33));
 vec4 m=texture2D(map,uv);float w=m.g*amt;
 vec2 q=vec2(uv.x*asp,uv.y);
 vec2 dir=vec2((fbm(q*3.+t*.02)-.5)*1.6,-(.45+.75*ns(q*2.5+9.)))/vec2(asp,1.);
 uv+=w*.004*vec2(sin(q.y*26.+t*1.3),cos(q.x*22.+t*1.1));
 float a=fract(t*.11),b=fract(a+.5);
 vec3 c=mix(texture2D(pic,uv-dir*w*.06*(a-.5),-.6).rgb,texture2D(pic,uv-dir*w*.06*(b-.5),-.6).rgb,abs(1.-2.*a));
 float l=dot(c,vec3(.299,.587,.114)),hi=max(c.r,max(c.g,c.b)),sat=hi>0.?(hi-min(c.r,min(c.g,c.b)))/hi:0.;
 float wave=fbm(q*1.7+vec2(t*.07,-t*.05));
 c=max(mix(vec3(l),c,1.+(.3+.5*(wave-.3))*(1.15-sat)),0.);
 c=mix(c,c*c*(3.-2.*c),.22);
 c*=.95+.16*wave;
 float beat=.45+.35*ns(q*3.+vec2(0.,t*.55))+.2*sin(t*1.1+q.x*3.);
 vec3 add=texture2D(pic,uv,5.).rgb*m.r*beat*.42;
 vec2 st=(sun-uv)/12.,p=uv+st*h1(gl_FragCoord.xy*.013);float acc=0.;for(int i=0;i<12;i++){acc+=texture2D(map,p).r*(1.-float(i)/16.);p+=st;}
 vec2 to=(uv-sun)*vec2(asp,1.);float far=length(to);vec2 u=to/max(far,.001);
 float shaft=ns(u*4.5+vec2(3.+t*.09,t*.13))*ns(u*9.+vec2(40.-t*.07,t*.1+5.));
 add+=hot*acc/12.*shaft*1.1*smoothstep(1.3,.15,far)*smoothstep(0.,.2,far);
 vec2 v=vec2(s.x*view,s.y);
 add+=mix(cool,hot,.35)*fbm(v*vec2(2.2,4.5)+vec2(t*.05,t*.015))*smoothstep(.4,1.,s.y)*.2;
 float e=spark(v,6.,.035,1.)+spark(v+3.7,10.,.055,8.)*.8;
 add+=mix(hot,vec3(1.),.25)*e*(.75+.25*s.y);
 gl_FragColor=vec4(1.-(1.-min(c,1.))*(1.-clamp(add,0.,1.)),1.);
}`;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), step = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
  // Box blur, run twice for a smooth result.
  function blur(a, w, h, r) { for (let n = 0; n < 2; n++) for (const [len, rows, dx, dy] of [[w, h, 1, w], [h, w, w, 1]]) { const line = new Float32Array(len); for (let y = 0; y < rows; y++) { for (let x = 0; x < len; x++) line[x] = a[y * dy + x * dx]; let sum = 0; const at = i => line[clamp(i, 0, len - 1)]; for (let i = -r; i <= r; i++) sum += at(i); for (let x = 0; x < len; x++) { a[y * dy + x * dx] = sum / (2 * r + 1); sum += at(x + r + 1) - at(x - r); } } } return a; }
  // Each point takes the strongest value near it.
  function widen(a, w, h, r) { const o = new Float32Array(a.length); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) m = Math.max(m, a[j * w + i]); o[y * w + x] = m; } return o; }
  // What is in the picture: a small map (red: light, green: what may flow, blue: how near), the light's place and two colors.
  function study(im) {
    const k = 128 / Math.max(im.naturalWidth, im.naturalHeight), w = Math.max(8, Math.round(im.naturalWidth * k)), h = Math.max(8, Math.round(im.naturalHeight * k)), c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, n = w * h, lum = new Float32Array(n), hi = new Float32Array(n), sat = new Float32Array(n), skin = new Float32Array(n);
    for (let i = 0; i < n; i++) { const [r, g, b] = [d[i * 4] / 255, d[i * 4 + 1] / 255, d[i * 4 + 2] / 255], mx = Math.max(r, g, b), mn = Math.min(r, g, b); lum[i] = r * .299 + g * .587 + b * .114; hi[i] = mx; sat[i] = mx ? (mx - mn) / mx : 0; skin[i] = r > g && g > b * .95 && sat[i] > .12 && sat[i] < .62 && mx > .35 ? 1 : 0; }
    const ord = Array.from(hi).sort((a, b) => a - b), lo = Math.max(.3, ord[Math.floor(n * .62)]), top = Math.max(lo + .12, ord[Math.floor(n * .97)]);
    const glow = new Float32Array(n), edge = new Float32Array(n); const bin = Array.from({ length: 12 }, () => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const X = i % w, Y = i / w | 0; edge[i] = Math.abs(lum[Y * w + Math.min(w - 1, X + 1)] - lum[Y * w + Math.max(0, X - 1)]) + Math.abs(lum[Math.min(h - 1, Y + 1) * w + X] - lum[Math.max(0, Y - 1) * w + X]);
      glow[i] = step(lo, top, hi[i]) * (.45 + .55 * sat[i]);
      const [r, gr, b] = [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]], mx = Math.max(r, gr, b), df = mx - Math.min(r, gr, b); if (df > 20) { const H = mx === r ? ((gr - b) / df + 6) % 6 : mx === gr ? (b - r) / df + 2 : (r - gr) / df + 4, q = bin[Math.floor(H * 2) % 12], t = df / 255 * hi[i]; q[0] += r * t; q[1] += gr * t; q[2] += b * t; q[3] += t; }
    }
    // Skin and hard outlines hold still, so a face or a blade never bends.
    blur(glow, w, h, 2); blur(skin, w, h, 2); const busy = blur(Float32Array.from(edge), w, h, 16), firm = blur(widen(edge, w, h, 3), w, h, 2); const most = Math.max(.02, ...busy), out = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { const y = (i / w | 0) / h, soft = 1 - step(.03, .13, firm[i]); out[i * 4] = 255 * clamp(glow[i]); out[i * 4 + 1] = 255 * soft * (.3 + .7 * clamp(glow[i] * 1.4)) * (1 - .85 * skin[i]); out[i * 4 + 2] = 255 * clamp(.6 * y + .4 * busy[i] / most); out[i * 4 + 3] = 255; }
    // The light shafts start from the brightest patch, leaning toward the top.
    const lamp = blur(Float32Array.from(lum, (v, i) => v ** 4), w, h, 4); let sun = 0; for (let i = 0; i < n; i++) if (lamp[i] * (1.2 - .35 * (i / w | 0) / h) > lamp[sun] * (1.2 - .35 * (sun / w | 0) / h)) sun = i;
    const tone = q => { if (!q || !q[3]) return [1, .82, .6]; const v = q.slice(0, 3).map(a => a / q[3]), m = Math.max(...v); return v.map(a => .15 + .85 * a / m); }, by = [...bin].sort((a, b) => b[3] - a[3]), warm = [0, 1, 2, 11].map(i => bin[i]).sort((a, b) => b[3] - a[3])[0], total = bin.reduce((a, q) => a + q[3], 0) || 1;
    const hot = warm[3] / total > .12 ? warm : by[0]; return { w, h, out, sun: [(sun % w + .5) / w, ((sun / w | 0) + .5) / h], hot: tone(hot), cool: tone(by.find(q => q !== hot && q[3] / total > .08) || hot) };
  }
  const calm = G.matchMedia ? G.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false }, all = [];
  // host holds an <img>; the moving version is drawn on a canvas laid over it. ask() tells where the picture is placed, 0 to 1.
  function Live(host, { ask = () => .5, amt = 1 } = {}) {
    const im = host.querySelector('img'); let cv = null, gl = null, at = {}, info = null, scale = 1, slow = 0, dead = false, drawn = false, old = [], seen = '';
    const off = () => { host.classList.remove('lit'); drawn = false; seen = ''; };
    function build() {
      cv = document.createElement('canvas'); const o = { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' }; gl = cv.getContext('webgl2', o) || cv.getContext('webgl', o); if (!gl) return false;
      const sh = (k, src) => { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); return s; }, p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { api.error = gl.getProgramInfoLog(p) || 'link'; return false; }
      gl.useProgram(p); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const a = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      at = {}; for (const n of ['pic', 'map', 'fit', 'off', 'sun', 't', 'asp', 'view', 'amt', 'hot', 'cool']) at[n] = gl.getUniformLocation(p, n);
      cv.addEventListener('webglcontextlost', e => { e.preventDefault(); off(); gl = null; }); cv.addEventListener('webglcontextrestored', () => { cv.remove(); cv = null; if (info) start(); });
      host.insertBefore(cv, im.nextSibling); return true;
    }
    function start() {
      try {
        if (!gl && !build()) throw Error(api.error || 'no webgl'); info = study(im); const tex = (unit, f, mips) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); f(); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); if (mips) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); };
        for (const t of old) gl.deleteTexture(t); old = []; const two = !!G.WebGL2RenderingContext && gl instanceof G.WebGL2RenderingContext;
        tex(0, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im), two); old.push(gl.getParameter(gl.TEXTURE_BINDING_2D));
        tex(1, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, info.w, info.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, info.out)); old.push(gl.getParameter(gl.TEXTURE_BINDING_2D));
        gl.uniform1i(at.pic, 0); gl.uniform1i(at.map, 1); gl.uniform2fv(at.sun, info.sun); gl.uniform3fv(at.hot, info.hot); gl.uniform3fv(at.cool, info.cool); gl.uniform1f(at.amt, amt); dead = false;
      } catch (e) { dead = true; api.error = String(e.message || e); off(); }
    }
    function frame(t) {
      if (dead || !info || !gl) return false; const W = host.clientWidth, H = host.clientHeight; if (!W || !H) return false;
      // About a million points is plenty for a painting in motion, and it keeps a phone cool.
      const k = Math.min(G.devicePixelRatio || 1, 2, Math.sqrt(1.1e6 / (W * H))) * scale, w = Math.round(W * k), h = Math.round(H * k); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
      const A = im.naturalWidth / im.naturalHeight, V = W / H, fit = A > V ? [V / A, 1] : [1, A / V], p = clamp(ask());
      gl.uniform2fv(at.fit, fit); gl.uniform2f(at.off, (1 - fit[0]) * p, (1 - fit[1]) * p); gl.uniform1f(at.asp, A); gl.uniform1f(at.view, V); gl.uniform1f(at.t, t); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!drawn) { drawn = true; host.classList.add('lit'); } return true;
    }
    // Has the screen turned or the picture been moved since it was last drawn?
    const stale = () => { const k = [host.clientWidth, host.clientHeight, ask()].join(); if (k === seen) return false; seen = k; return true; };
    const api = { error: '', frame, stale, canvas: () => cv, info: () => info, on: () => !!info && !dead,
      set(url) { return new Promise(ok => { off(); info = null; if (!url) { im.removeAttribute('src'); return ok(false); } im.onload = () => { host.style.setProperty('--shape', im.naturalWidth / im.naturalHeight); start(); ok(true); }; im.onerror = () => ok(false); im.src = url; }); },
      // A phone that can't keep up gets a smaller drawing instead of a jerky one.
      pace(ms) { slow = slow * .9 + ms * .1; if (slow > 45 && scale > .5) { scale *= .8; slow = 33; } } };
    all.push(api); return api;
  }
  let last = 0, clock = 0;
  function loop(now) {
    requestAnimationFrame(loop); if (document.hidden || G.__still) return; if (now - last < 31) return; const gap = now - last; last = now; const go = !calm.matches; if (go) clock += Math.min(.1, gap / 1000);
    // With reduced motion it is redrawn only when the screen turns or the picture is moved.
    for (const a of all) if (go || a.stale()) { if (a.frame(go ? clock + 8 : 8) && go && gap < 400) a.pace(gap); }
  }
  requestAnimationFrame(loop); G.Alive = { Live, all, study };
})(globalThis);
