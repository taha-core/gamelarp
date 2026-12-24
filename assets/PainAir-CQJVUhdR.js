import{i as e,t}from"./react-COMFa4n5.js";import{t as n}from"./jsx-runtime-NdI66nBG.js";import{t as r}from"./gsap-B5xcUAcO.js";import{a as i,c as a,d as o,f as s,h as c,i as l,m as u,n as d,o as f,p,r as m,s as h,t as g,u as _}from"./ShaderLight-C9w0ibNB.js";import{r as v}from"./pain-levels-BPeLz_-n.js";var y=e(t(),1),b=n(),x=[.7,.45],S=.105,C=280,w=[`uMist`,`uSmoke`,`uBeams`,`uWaves`,`uGlow`,`uHeat`,`uPulse`,`uSway`,`uSize`,`uFlat`,`uFlicker`,`uAmount`,`windX`,`windY`],T=[[.5,0,.75,0,0,0,0,.05,9,1,.35,.55,.016,.008],[.2,0,.1,1,0,0,0,.01,52,13,.2,.3,.11,-.004],[.3,.12,1,0,.2,0,0,.08,9,1,.6,.6,.004,-.028],[0,.5,0,0,.75,1,0,.07,9,.8,.85,.7,.02,-.13],[0,.92,0,0,.42,0,1,.05,9,1,1,.24,-.012,-.045]],E=e=>{let{palette:t,tone:n}=v[e-1],i=[n,t[2]].flatMap(e=>r.utils.splitColor(e));return[...d(t,`dark`),...i.map(e=>e/255),...T[e-1]]},D=`
  varying vec2 at;
  void main() {
    at = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0); // straight onto the screen, whatever the camera does
  }
`,O=`
  uniform vec2 uCanvas; // its size on the page
  uniform vec3 uRow;    // where the row starts in it, how tall it is, how far the panels lean
  uniform vec2 uOpen;   // the sides of the open panel at its foot
  uniform float uTime;
  float inside(vec2 p, float soft) {
    float x = p.x - uRow.z * (1.0 - p.y / uRow.y);
    return smoothstep(0.0, soft, x - uOpen.x) * smoothstep(0.0, soft, uOpen.y - x)
      * step(0.0, p.y) * step(p.y, uRow.y);
  }
`,k=`
  ${O}
  void main() {
    float top = 1.0 - uRow.x / uCanvas.y * 2.0;
    float foot = 1.0 - (uRow.x + uRow.y) / uCanvas.y * 2.0;
    gl_Position = vec4(position.x, position.y > 0.0 ? top : foot, -0.999, 1.0);
  }
`,A=`
  ${O}
  varying vec2 at;
  void main() {
    vec2 p = vec2(at.x * uCanvas.x, (1.0 - at.y) * uCanvas.y - uRow.x);
    float above = 1.0 - smoothstep(0.0, uRow.x, -p.y);
    float below = 1.0 - smoothstep(0.0, uCanvas.y - uRow.x - uRow.y, p.y - uRow.y);
    float off = (p.x - (uOpen.x + uOpen.y) * 0.5) / (uCanvas.x * 0.36);
    float lit = p.y < 0.0 ? above : p.y > uRow.y ? below : 0.0;
    gl_FragColor = vec4(0.0, 0.0, 0.0, lit * lit * (0.26 + 0.56 * exp(-off * off)));
  }
`,j=`
  ${O}
  varying vec2 at;
  uniform vec3 uLight, uWarm;
  uniform float uMist, uSmoke, uBeams, uWaves, uGlow, uHeat, uPulse, uReady;
  uniform vec4 uArt; // the scenery: its corner and its size
  uniform sampler2D uScenery;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
      mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float clouds(vec2 p) {
    float sum = 0.0, part = 0.5;
    for (int i = 0; i < 4; i++) {
      sum += part * noise(p);
      p = p * 2.03 + 17.0;
      part *= 0.5;
    }
    return sum;
  }
  void main() {
    vec2 p = vec2(at.x * uCanvas.x, (1.0 - at.y) * uCanvas.y - uRow.x);
    float shown = inside(p, 2.0);
    if (shown == 0.0) discard;
    vec2 q = p / uRow.y; // the height of a panel is 1
    float low = smoothstep(0.2, 1.0, q.y);

    float bend = clouds(q * 1.6 - vec2(uTime * 0.03, uTime * -0.02));
    float cloud = clouds(q * vec2(1.9, 2.7) + vec2(bend * 1.5 - uTime * 0.05, uTime * 0.06));
    cloud = smoothstep(0.3, 0.72, cloud);

    vec2 ray = q - vec2(mix(uOpen.x, uOpen.y, 0.66) / uRow.y, -0.42);
    float side = ray.x / ray.y;
    float beams = noise(vec2(side * 6.0 + uTime * 0.07, uTime * 0.05)) * 0.62
      + noise(vec2(side * 15.0 - uTime * 0.11, 3.0)) * 0.38;
    beams = smoothstep(0.36, 0.86, beams) * exp(-side * side * 2.4)
      * (1.0 - smoothstep(0.1, 1.05, q.y)) * (0.65 + 0.6 * cloud);

    float waves = 0.0;
    for (int i = 0; i < 3; i++) {
      float n = float(i);
      float line = 0.3 + n * 0.12 + sin(q.x * (2.4 + n * 0.6) - uTime * (0.45 + n * 0.14) + n * 2.0) * 0.08;
      float off = abs(q.y - line);
      float rush = pow(0.5 + 0.5 * sin(q.x * 3.1 - uTime * (1.4 + n * 0.3) + n * 1.9), 3.0);
      waves += exp(-off * off * 24000.0) * (0.2 + 0.8 * rush) + exp(-off * 16.0) * 0.16 * (0.4 + rush);
    }

    // Slow enough to be a change of light and never a flash.
    float beat = pow(max(0.0, sin(uTime * 0.8) * sin(uTime * 0.33 + 1.0)), 8.0) * uPulse;
    float behind = exp(-dot(ray * vec2(1.5, 1.1), ray * vec2(1.5, 1.1)));

    vec3 light = uLight * (beams * uBeams * 0.6 + waves * uWaves * 0.6 + cloud * low * uMist * 0.34
        + beat * behind * (0.35 + 0.65 * cloud) * 0.9)
      + uWarm * low * low * uGlow * (0.3 + 0.6 * cloud);
    float dark = cloud * mix(0.4, 1.0, low) * uSmoke;

    vec4 air = vec4(light, dark);
    float hot = uHeat * uReady * smoothstep(0.24, 0.5, q.y);
    if (hot > 0.01) {
      vec2 up = vec2(q.x, q.y + uTime * 0.32);
      vec2 shake = vec2(noise(up * vec2(17.0, 9.0)), noise(up * vec2(15.0, 8.0) + 40.0)) - 0.5;
      vec3 art = texture2D(uScenery, (p + shake * 13.0 * hot - uArt.xy) / uArt.zw).rgb;
      air = vec4(light + art * hot * (1.0 - dark), dark + hot * (1.0 - dark));
    }
    gl_FragColor = air * shown;
  }
`,M=`
  ${O}
  attribute vec4 seed;
  uniform vec2 uDrift;
  uniform float uSway, uSize, uFlicker, uAmount, uDense;
  varying float bright;
  void main() {
    vec2 q = fract(seed.xy + uDrift * (0.5 + seed.z) / vec2(uCanvas.x / uRow.y, 1.0));
    vec2 p = vec2(q.x * uCanvas.x, q.y * uRow.y);
    p.x += sin(uTime * (0.35 + seed.z * 0.5) + seed.x * 40.0) * uSway * uRow.y;
    float ends = smoothstep(0.0, 0.16, q.y) * smoothstep(1.0, 0.86, q.y);
    float blink = 0.55 + 0.45 * sin(uTime * (1.6 + seed.z * 4.0) + seed.y * 50.0);
    bright = inside(p, 40.0) * ends * mix(1.0, blink, uFlicker) * smoothstep(uAmount, uAmount - 0.1, seed.w);
    gl_PointSize = uSize * (0.4 + 0.9 * fract(seed.z * 7.0)) * uDense;
    gl_Position = vec4(p.x / uCanvas.x * 2.0 - 1.0, 1.0 - (p.y + uRow.x) / uCanvas.y * 2.0, 0.0, 1.0);
  }
`,N=`
  uniform vec3 uLight;
  uniform float uFlat;
  varying float bright;
  void main() {
    vec2 d = (gl_PointCoord - 0.5) * vec2(2.0, 2.0 * uFlat);
    float r = dot(d, d);
    float core = exp(-r * 16.0);
    gl_FragColor = vec4((mix(uLight, vec3(1.0), 0.5) * core + uLight * exp(-r * 4.0) * 0.45) * bright, 0.0);
  }
`;function P(){let e={uCanvas:{value:new p(1,1)},uRow:{value:new u(0,1,0)},uOpen:{value:new p(-1,-1)},uTime:{value:0},uDrift:{value:new p},uDense:{value:1},uLight:{value:new u},uWarm:{value:new u},uArt:{value:new c(0,0,1,1)},uScenery:{value:new s},uReady:{value:0}},t={};for(let e of w)t[e]={value:0};let n={...e,...t},r=(e,t,r,i)=>new o({uniforms:n,vertexShader:e,fragmentShader:t,blending:5,blendSrc:r,blendDst:i,depthTest:!1,depthWrite:!1,transparent:!0});return{uniforms:{...e,air:t},lid:new o({uniforms:n,vertexShader:k,fragmentShader:`void main() { gl_FragColor = vec4(0.0); }`,colorWrite:!1}),falloff:r(D,A,200,204),volume:r(D,j,201,205),specks:r(M,N,201,201)}}var F=6,I={now:!1},L=()=>I.now;function R({level:e,onTooSlow:t}){let{gl:n,scene:o,size:c}=a(),u=(0,y.useRef)(null);u.current??=E(e);let d=(0,y.useRef)(0),f=(0,y.useRef)(null),{uniforms:p,...v}=(0,y.useMemo)(P,[]),T=(0,y.useMemo)(()=>Float32Array.from({length:C*4},()=>Math.random()),[]),D=(0,y.useMemo)(()=>new Float32Array(C*3),[]);(0,y.useEffect)(()=>()=>{p.uScenery.value.dispose(),Object.values(v).forEach(e=>e.dispose())},[]),i(),l(x,L,t),(0,y.useLayoutEffect)(()=>{let e=n.domElement.getBoundingClientRect(),t=n.domElement.closest(`.hurt-row`).getBoundingClientRect();p.uCanvas.value.set(e.width,e.height),p.uRow.value.set(t.top-e.top,t.height,t.height*S)},[n,c,p]),(0,y.useEffect)(()=>{let t=r.to(u.current,{endArray:E(e),duration:.75,ease:`power2.inOut`,overwrite:!0});return()=>void t.kill()},[e]);function O(e){!e.complete||!e.naturalWidth||(f.current=e,p.uReady.value=0,fetch(e.currentSrc).then(e=>e.blob()).then(e=>createImageBitmap(e,{resizeWidth:800})).then(t=>{if(f.current!==e)return t.close();let n=new s(t);n.flipY=!1,n.generateMipmaps=!1,n.minFilter=_,n.needsUpdate=!0,p.uScenery.value.dispose(),p.uScenery.value=n,p.uReady.value=.001},()=>{}))}return h((e,t)=>{let r=n.domElement.closest(`.hurt-row`)?.querySelector(`.hurt-backs > [data-open]`);if(!r)return;let i=p,a=Math.min(t,.05),s=u.current;m(n,o,s),i.uLight.value.fromArray(s,9),i.uWarm.value.fromArray(s,12),w.forEach((e,t)=>i.air[e].value=s[15+t]),i.uTime.value+=a,i.uDrift.value.x+=i.air.windX.value*a,i.uDrift.value.y+=i.air.windY.value*a,i.uDense.value=n.getPixelRatio();let c=i.uRow.value.z,l=i.uCanvas.value.x+c,h=Number(r.style.getPropertyValue(`--from`))*l-c,g=h+Number(r.style.getPropertyValue(`--share`))*l-F,_=i.uOpen.value,v=_.x===-1?1:1-Math.exp(-11.6*a);if(I.now=Math.abs(h-_.x)+Math.abs(g-_.y)>1,_.x+=(h-_.x)*v,_.y+=(g-_.y)*v,i.air.uHeat.value>.01){let e=r.querySelector(`.hurt-art.on img`);if(e&&e!==f.current&&O(e),e&&i.uReady.value>0){let t=n.domElement.getBoundingClientRect(),r=e.getBoundingClientRect(),o=e.naturalWidth/e.naturalHeight,s=Math.max(r.width,r.height*o),c=Number(getComputedStyle(e).getPropertyValue(`--at`))||.5;i.uArt.value.set(r.left-t.left+(r.width-s)*c,r.top-t.top-i.uRow.value.x+(r.height-s/o)/2,s,s/o),i.uReady.value+=(1-i.uReady.value)*(1-Math.exp(-2.5*a))}}else f.current=null;++d.current===3&&n.domElement.closest(`.hurt-air`)?.setAttribute(`data-drawn`,``)}),(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)(`mesh`,{frustumCulled:!1,renderOrder:-1,material:v.lid,children:(0,b.jsx)(`planeGeometry`,{args:[2,2]})}),(0,b.jsx)(g,{}),(0,b.jsx)(`mesh`,{frustumCulled:!1,renderOrder:1,material:v.falloff,children:(0,b.jsx)(`planeGeometry`,{args:[2,2]})}),(0,b.jsx)(`mesh`,{frustumCulled:!1,renderOrder:2,material:v.volume,children:(0,b.jsx)(`planeGeometry`,{args:[2,2]})}),(0,b.jsx)(`points`,{frustumCulled:!1,renderOrder:3,material:v.specks,children:(0,b.jsxs)(`bufferGeometry`,{children:[(0,b.jsx)(`bufferAttribute`,{attach:`attributes-position`,args:[D,3]}),(0,b.jsx)(`bufferAttribute`,{attach:`attributes-seed`,args:[T,4]})]})})]})}function z({level:e,onTooSlow:t}){return(0,b.jsx)(`div`,{className:`hurt-air`,"aria-hidden":`true`,children:(0,b.jsx)(f,{pixelDensity:x[0],pointerEvents:`none`,lazyLoad:!1,powerPreference:`low-power`,children:(0,b.jsx)(R,{level:e,onTooSlow:t})})})}export{z as default};