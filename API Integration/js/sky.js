/* The living sky: one WebGL shader driven by the reported weather.
   Without WebGL the page keeps the CSS gradient of the same colours. */
(function (App) {
  const VERTEX = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const FRAGMENT = `
precision highp float;
uniform vec2 uRes,uSunPos,uMoonPos;
uniform vec3 uTop,uMid,uLow,uLit,uShade;
uniform float uTime,uDrift,uCover,uRain,uSnow,uFog,uSun,uNight,uFlash,uFlashX,uSlant,uPhase,uHemi,uQuiet;

float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return v;}
vec3 gradient(float y){return mix(mix(uLow,uMid,smoothstep(0.,.48,y)),uTop,smoothstep(.42,1.,y));}

void main(){
  vec2 uv=gl_FragCoord.xy/uRes;
  float asp=uRes.x/uRes.y;
  vec2 p=vec2(uv.x*asp,uv.y);
  vec3 col=gradient(uv.y);

  if(uNight>.01){
    vec2 g=p*46.;vec2 id=floor(g);float h=hash(id);
    vec2 o=vec2(hash(id+3.1),hash(id+8.7))*.7+.15;
    float s=smoothstep(.09,.0,length(fract(g)-o))*step(.86,h);
    s*=.45+.55*sin(uTime*(.5+h)+h*60.)*.6;
    col+=vec3(.85,.9,1.)*max(s,0.)*uNight*smoothstep(.25,.8,uv.y);
    vec2 m=(p-vec2(uMoonPos.x*asp,uMoonPos.y))/.052;
    float r=length(m);
    float c=cos(6.28318*uPhase),w=sqrt(max(0.,1.-m.y*m.y)),x=m.x*uHemi;
    float lit=uPhase<.5?smoothstep(-.06,.06,x-c*w):smoothstep(-.06,.06,-x-c*w);
    float disc=smoothstep(1.,.96,r);
    float glow=(1.-abs(2.*uPhase-1.))*.8+.2;
    col+=vec3(.42,.5,.75)*exp(-r*.55)*.5*uNight*glow;
    vec3 face=vec3(.95,.94,.88)*(.82+.18*noise(m*2.6+4.));
    col=mix(col,mix(col*1.12,face,lit),disc*uNight);
  }

  if(uSun>.01){
    vec2 d=p-vec2(uSunPos.x*asp,uSunPos.y);
    float r=length(d),a=atan(d.y,d.x);
    float rays=noise(vec2(a*5.+uTime*.05,uTime*.08))*noise(vec2(a*11.-uTime*.07,3.));
    col=mix(col,vec3(1.,.87,.6),clamp(exp(-r*1.7)*.95*uSun,0.,1.));
    col=mix(col,vec3(1.,.95,.78),clamp(rays*exp(-r*1.1)*1.5*uSun*smoothstep(.05,.2,r),0.,1.));
    col=mix(col,vec3(1.,.985,.92),smoothstep(.082,.06,r)*uSun);
  }

  vec2 q=vec2(p.x*1.35-uDrift,uv.y*2.7);
  float n=fbm(q+.35*fbm(q*1.7+uTime*.012));
  float th=mix(.62,.14,uCover);
  float dens=smoothstep(th,th+.26,n)*smoothstep(-.1,.42,uv.y);
  float side=fbm(q+vec2(.09,.13));
  float light=clamp(.55+(n-side)*4.6,0.,1.);
  vec3 cloud=mix(uShade,uLit,light);
  float near=exp(-abs(uv.x-uFlashX)*3.2);
  cloud+=vec3(.55,.6,.8)*uFlash*near*.6;
  col+=vec3(.3,.33,.45)*uFlash*near*.35;
  float jag=uFlashX+(noise(vec2(uv.y*9.,uFlashX*90.))-.5)*.12+(noise(vec2(uv.y*34.,uFlashX*50.))-.5)*.03;
  float bolt=smoothstep(.0035,.0,abs(uv.x-jag))*step(.34,uv.y)*smoothstep(.95,.7,uv.y);
  col=mix(col,cloud,dens*.94);
  col+=vec3(.8,.85,1.)*bolt*uFlash;

  if(uFog>.01){
    float f=fbm(vec2(p.x*.9-uDrift*.7,uv.y*2.2+uTime*.01));
    col=mix(col,uLit,uFog*smoothstep(.25,.75,f)*.55);
  }

  if(uRain>.01){
    float rain=0.;
    for(int i=0;i<3;i++){
      float k=float(i),sc=34.+k*26.;
      float x=(p.x+uv.y*uSlant)*sc,column=floor(x);
      float h=hash(vec2(column,k*7.));
      float y=uv.y*(2.1+k*.7)+uTime*(1.9+h*.9)+h*20.;
      float drop=hash(vec2(column,floor(y)+k*31.));
      float tail=smoothstep(.0,.08,fract(y))*smoothstep(.34,.08,fract(y));
      rain+=smoothstep(.5,.38,abs(fract(x)-.5)*2.4)*tail*step(1.-uRain*.7,drop)*(.34-k*.08);
    }
    col+=vec3(.7,.8,.92)*rain*.46;
    // beads resting on the glass, each bending the sky behind it
    vec2 g=p*vec2(15.,13.);vec2 id=floor(g);float h=hash(id+19.);
    vec2 o=vec2(hash(id+1.3),hash(id+5.9))*.56+.22;
    vec2 d=(fract(g)-o)*vec2(1.15,1.);
    float size=(.05+.13*h*h),life=fract(uTime*.035*(1.+h)+h*9.);
    float bead=smoothstep(size,size*.72,length(d))*step(1.-uRain*.6,h)*smoothstep(1.,.75,life)*smoothstep(0.,.05,life);
    vec3 bent=gradient(clamp(uv.y-d.y*4.5,0.,1.))*1.3+vec3(.14,.17,.2)*smoothstep(-.2,.9,-d.y/size);
    col=mix(col,bent,bead*.8);
  }

  if(uSnow>.01){
    float snow=0.;
    for(int i=0;i<4;i++){
      float k=float(i),sc=7.+k*5.;
      vec2 g=vec2(p.x+uv.y*uSlant*.8+sin(uTime*.3+uv.y*3.+k*2.)*.025,uv.y+uTime*(.085-k*.012))*sc;
      vec2 id=floor(g);float h=hash(id+k*17.);
      vec2 o=vec2(hash(id+2.),hash(id+6.))*.6+.2;
      snow+=smoothstep(.085+h*.05,.0,length(fract(g)-o))*step(1.-uSnow*.75,h)*(1.-k*.16);
    }
    col=mix(col,vec3(1.),clamp(snow,0.,1.)*mix(.88,.4,uQuiet));
  }

  gl_FragColor=vec4(col+(hash(gl_FragCoord.xy)-.5)/200.,1.);
}`;

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const COLOURS = { top: "uTop", mid: "uMid", low: "uLow", lit: "uLit", shade: "uShade" };
  const NUMBERS = { cover: "uCover", rain: "uRain", snow: "uSnow", fog: "uFog", sun: "uSun", night: "uNight", slant: "uSlant", phase: "uPhase", hemisphere: "uHemi", quiet: "uQuiet" };
  const POINTS = { sunPos: "uSunPos", moonPos: "uMoonPos" };

  function createSky(canvas) {
    const root = document.documentElement;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let gl = null, uniforms = {}, current = null, target = null;
    let frame = 0, last = 0, clock = 40, drift = 0, scale = 1, slowFrames = 0;
    let flash = 0, flashX = 0.7, nextFlash = 3;

    function build() {
      gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
      if (!gl) return false;
      const program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl = null; return false; }
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const at = gl.getAttribLocation(program, "p");
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
      uniforms = {};
      for (const name of [...Object.values(COLOURS), ...Object.values(NUMBERS), ...Object.values(POINTS), "uRes", "uTime", "uDrift", "uFlash", "uFlashX"]) {
        uniforms[name] = gl.getUniformLocation(program, name);
      }
      return true;
    }

    function resize() {
      const fit = Math.min(1, 1280 / Math.max(innerWidth, innerHeight)) * scale;
      canvas.width = Math.max(1, Math.round(innerWidth * fit));
      canvas.height = Math.max(1, Math.round(innerHeight * fit));
      if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
    }

    function ease(amount) {
      for (const key of [...Object.keys(COLOURS), ...Object.keys(POINTS)]) {
        current[key] = current[key].map((v, i) => v + (target[key][i] - v) * amount);
      }
      for (const key of [...Object.keys(NUMBERS), "drift"]) current[key] += (target[key] - current[key]) * amount;
    }

    function draw() {
      for (const [key, name] of Object.entries(COLOURS)) gl.uniform3fv(uniforms[name], current[key]);
      for (const [key, name] of Object.entries(NUMBERS)) gl.uniform1f(uniforms[name], current[key]);
      for (const [key, name] of Object.entries(POINTS)) gl.uniform2fv(uniforms[name], current[key]);
      gl.uniform2f(uniforms.uRes, canvas.width, canvas.height);
      gl.uniform1f(uniforms.uTime, clock);
      gl.uniform1f(uniforms.uDrift, drift);
      gl.uniform1f(uniforms.uFlash, flash);
      gl.uniform1f(uniforms.uFlashX, flashX);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function lightning(dt) {
      flash = Math.max(0, flash - dt * 2.2);
      if (!target.storm) return;
      nextFlash -= dt;
      if (nextFlash > 0) return;
      flash = 0.65 + Math.random() * 0.35;
      flashX = 0.55 + Math.random() * 0.4;
      nextFlash = 5 + Math.random() * 7; // rare enough to stay comfortable
    }

    function tick(now) {
      frame = requestAnimationFrame(tick);
      const elapsed = now - last;
      if (elapsed < 30) return;
      last = now;
      // A machine that cannot keep up gets a smaller canvas instead of a stutter.
      slowFrames = elapsed > 55 && elapsed < 1000 ? slowFrames + 1 : 0;
      if (slowFrames > 12 && scale > 0.3) { scale *= 0.7; slowFrames = 0; resize(); }
      const dt = Math.min(elapsed / 1000, 0.1);
      clock += dt;
      ease(1 - Math.exp(-dt * 2.6));
      drift += dt * current.drift;
      lightning(dt);
      draw();
    }

    function run() {
      cancelAnimationFrame(frame);
      if (!gl || !target) return;
      if (still.matches) { flash = 0; ease(1); draw(); return; }
      if (!document.hidden) { last = performance.now(); frame = requestAnimationFrame(tick); }
    }

    /* scene comes from App.skyFor, extra carries sun, moon and wind */
    function show(scene, extra) {
      root.dataset.tone = scene.tone;
      root.dataset.sky = scene.name;
      for (const key of ["top", "mid", "low"]) root.style.setProperty(`--sky-${key}`, scene[key]);
      const themeColour = document.querySelector('meta[name="theme-color"]');
      if (themeColour) themeColour.content = scene.top;
      // White text sits on dark skies, so white flakes are softened there.
      const next = { ...scene, ...extra, quiet: scene.tone === "dark" ? 1 : 0 };
      for (const key of Object.keys(COLOURS)) next[key] = rgb(scene[key]);
      target = next;
      if (!current) current = { ...next };
      if (gl) canvas.classList.add("on");
      run();
    }

    if (build()) {
      resize();
      addEventListener("resize", () => { resize(); if (still.matches) run(); });
      document.addEventListener("visibilitychange", run);
      still.addEventListener("change", run);
      canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); cancelAnimationFrame(frame); canvas.classList.remove("on"); });
      canvas.addEventListener("webglcontextrestored", () => { if (build()) { resize(); canvas.classList.add("on"); run(); } });
    }
    return { show };
  }

  App.createSky = createSky;
})((window.WeatherApp = window.WeatherApp || {}));
