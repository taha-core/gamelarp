import{i as e,t}from"./react-COMFa4n5.js";import{t as n}from"./jsx-runtime-NdI66nBG.js";import{t as r}from"./prefs-CMK6lFch.js";import{t as i}from"./gsap-B5xcUAcO.js";import{n as a}from"./backdrop-D5lzKQGC.js";import{a as o,c as s,i as c,l,n as u,o as d,r as f,s as p,t as m}from"./ShaderLight-C9w0ibNB.js";var h=e(t(),1),g=n(),_=[.6,.4],v=()=>b.now;function y({palette:e,tone:t}){let{gl:n,scene:r}=s(),a=(0,h.useRef)(null),l=(0,h.useRef)(null);l.current??=u(e,t);let d=(0,h.useRef)(0);return(0,h.useEffect)(()=>{let n=i.to(l.current,{endArray:u(e,t),duration:1,ease:`power2.inOut`,overwrite:!0});return()=>void n.kill()},[e,t]),o(),c(_,v),p((e,t)=>{if(f(n,r,l.current)){if(a.current){let e=b.now?.18:0;a.current.position.z+=(e-a.current.position.z)*(1-Math.exp(-3*Math.min(t,.05)))}++d.current===3&&n.domElement.closest(`.backdrop`)?.setAttribute(`data-moving`,``)}}),(0,g.jsx)(`group`,{ref:a,children:(0,g.jsx)(m,{})})}var b={now:!1},x=`
  varying vec2 at;
  void main() {
    at = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0); // straight onto the screen, whatever the camera does
  }
`,S=`
  uniform float uX, uEdge, uTall, uWide, uTime, uGlow, uRush;
  uniform vec3 uColor;
  varying vec2 at;
  void main() {
    float bend = sin(at.x * 5.0 + uTime * 0.35) * 5.0 + sin(at.x * 11.0 - uTime * 0.2) * 2.0;
    float away = (at.y - uEdge) * uTall - bend;           // screen pixels from the line
    float along = (at.x - uX) * uWide / mix(260.0, 420.0, uRush);
    float reach = exp(-along * along);
    float line = exp(-away * away / 5.0) * 0.8;
    float halo = exp(-abs(away) / 30.0) * 0.34;
    gl_FragColor = vec4(uColor, (line + halo) * reach * uGlow);
  }
`;function C({color:e,lit:t}){let n=(0,h.useRef)(null),i=(0,h.useRef)(0),o=(0,h.useMemo)(()=>({uX:{value:a.x},uEdge:{value:0},uTall:{value:1},uWide:{value:1},uTime:{value:0},uGlow:{value:0},uRush:{value:0},uColor:{value:new l(`#ffffff`)}}),[]);(0,h.useEffect)(()=>{if(!r||!t)return;let e=e=>{i.current=e.clientX/window.innerWidth-.5};return window.addEventListener(`pointermove`,e,{passive:!0}),()=>window.removeEventListener(`pointermove`,e)},[t]);let s=(0,h.useMemo)(()=>new l(e).lerp(new l(`#ffffff`),.45),[e]);return p(({clock:e,size:r},o)=>{let c=n.current?.uniforms;if(!c)return;let l=Math.min(o,.05),u=e=>1-Math.exp(-e*l),d=a.x+i.current*.03-c.uX.value;c.uX.value+=d*u(8),b.now=t&&Math.abs(d)>.004,c.uRush.value+=(+!!b.now-c.uRush.value)*u(6),c.uGlow.value+=(+!!t-c.uGlow.value)*u(4),c.uColor.value.lerp(s,u(5)),c.uTime.value=e.elapsedTime,c.uTall.value=r.height,c.uWide.value=r.width,c.uEdge.value=1-(a.under-10)/r.height}),(0,g.jsxs)(`mesh`,{frustumCulled:!1,renderOrder:10,children:[(0,g.jsx)(`planeGeometry`,{args:[2,2]}),(0,g.jsx)(`shaderMaterial`,{ref:n,uniforms:o,vertexShader:x,fragmentShader:S,blending:2,depthTest:!1,depthWrite:!1,transparent:!0})]})}function w({palette:e,tone:t,lit:n}){return(0,g.jsxs)(d,{pixelDensity:_[0],pointerEvents:`none`,lazyLoad:!1,powerPreference:`low-power`,children:[(0,g.jsx)(y,{palette:e,tone:t}),(0,g.jsx)(C,{color:e[2],lit:n})]})}export{w as default};