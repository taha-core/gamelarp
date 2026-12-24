import { useFrame, useThree } from "@react-three/fiber";
import { ShaderGradientCanvas } from "@shadergradient/react";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  CustomBlending,
  LinearFilter,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  SrcAlphaFactor,
  Texture,
  Vector2,
  Vector3,
  Vector4,
  ZeroFactor,
  type BlendingDstFactor,
  type BlendingSrcFactor,
} from "three";
import { Gradient, channelsOf, recolour, usePace, useWarmUp } from "@/components/ShaderLight";
import { LEVELS } from "@/data/pain-levels";
import { gsap } from "@/motion/core";

/** Canvas pixels per screen pixel, best first. All of it is soft. */
const DENSITY = [0.7, 0.45];
/** tan(6deg), like --lean in pain.css. */
const LEAN = 0.105;
const SPECKS = 280;

/**
 * What is in the air of each level, in the order of `AIR`. A new level turns the old numbers into
 * its own, so one air becomes the other.
 */
const AIR = [
  "uMist", // pale and low
  "uSmoke", // dark clouds
  "uBeams", // light from above
  "uWaves", // lines of light that travel
  "uGlow", // from below
  "uHeat", // bends the scenery
  "uPulse", // lights up behind the fog, now and then
  "uSway", // the specks: how far they swing, how large and how flat they are,
  "uSize",
  "uFlat",
  "uFlicker",
  "uAmount",
  "windX", // and where they go, in panel heights a second
  "windY",
] as const;
const AIRS = [
  // Dust in the sun, on a gentle wind
  [0.5, 0, 0.75, 0, 0, 0, 0, 0.05, 9, 1, 0.35, 0.55, 0.016, 0.008],
  // Streaks and waves of light
  [0.2, 0, 0.1, 1, 0, 0, 0, 0.01, 52, 13, 0.2, 0.3, 0.11, -0.004],
  // Sparks in a beam of light
  [0.3, 0.12, 1, 0, 0.2, 0, 0, 0.08, 9, 1, 0.6, 0.6, 0.004, -0.028],
  // Embers over smoke and hot air
  [0, 0.5, 0, 0, 0.75, 1, 0, 0.07, 9, 0.8, 0.85, 0.7, 0.02, -0.13],
  // Fog, a few embers, and something behind it
  [0, 0.92, 0, 0, 0.42, 0, 1, 0.05, 9, 1, 1, 0.24, -0.012, -0.045],
];
/** Nine numbers for the gradient, three for the light, three for the glow, then the list above. */
const settingsOf = (level: number) => {
  const { palette, tone } = LEVELS[level - 1]!;
  const lights = [tone, palette[2]].flatMap((css) => gsap.utils.splitColor(css));
  return [...channelsOf(palette, "dark"), ...lights.map((v) => v / 255), ...AIRS[level - 1]!];
};

const VERTEX = /* glsl */ `
  varying vec2 at;
  void main() {
    at = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0); // straight onto the screen, whatever the camera does
  }
`;
/** Places are in screen pixels from the upper left corner of the row of panels. */
const PLACES = /* glsl */ `
  uniform vec2 uCanvas; // its size on the page
  uniform vec3 uRow;    // where the row starts in it, how tall it is, how far the panels lean
  uniform vec2 uOpen;   // the sides of the open panel at its foot
  uniform float uTime;
  float inside(vec2 p, float soft) {
    float x = p.x - uRow.z * (1.0 - p.y / uRow.y);
    return smoothstep(0.0, soft, x - uOpen.x) * smoothstep(0.0, soft, uOpen.y - x)
      * step(0.0, p.y) * step(p.y, uRow.y);
  }
`;
/** Keeps the gradient from being worked out where the panels cover it. */
const LID = /* glsl */ `
  ${PLACES}
  void main() {
    float top = 1.0 - uRow.x / uCanvas.y * 2.0;
    float foot = 1.0 - (uRow.x + uRow.y) / uCanvas.y * 2.0;
    gl_Position = vec4(position.x, position.y > 0.0 ? top : foot, -0.999, 1.0);
  }
`;
/** Around the panels the gradient is light that they give off: strongest next to the open one. */
const FALLOFF = /* glsl */ `
  ${PLACES}
  varying vec2 at;
  void main() {
    vec2 p = vec2(at.x * uCanvas.x, (1.0 - at.y) * uCanvas.y - uRow.x);
    float above = 1.0 - smoothstep(0.0, uRow.x, -p.y);
    float below = 1.0 - smoothstep(0.0, uCanvas.y - uRow.x - uRow.y, p.y - uRow.y);
    float off = (p.x - (uOpen.x + uOpen.y) * 0.5) / (uCanvas.x * 0.36);
    float lit = p.y < 0.0 ? above : p.y > uRow.y ? below : 0.0;
    gl_FragColor = vec4(0.0, 0.0, 0.0, lit * lit * (0.26 + 0.56 * exp(-off * off)));
  }
`;
const VOLUME = /* glsl */ `
  ${PLACES}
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
`;
const SPECK = /* glsl */ `
  ${PLACES}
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
`;
const SHINE = /* glsl */ `
  uniform vec3 uLight;
  uniform float uFlat;
  varying float bright;
  void main() {
    vec2 d = (gl_PointCoord - 0.5) * vec2(2.0, 2.0 * uFlat);
    float r = dot(d, d);
    float core = exp(-r * 16.0);
    gl_FragColor = vec4((mix(uLight, vec3(1.0), 0.5) * core + uLight * exp(-r * 4.0) * 0.45) * bright, 0.0);
  }
`;

/** The four materials share one set of numbers, which is why they are not written as JSX: that copies them. */
function makeLooks() {
  const uniforms = {
    uCanvas: { value: new Vector2(1, 1) },
    uRow: { value: new Vector3(0, 1, 0) },
    uOpen: { value: new Vector2(-1, -1) },
    uTime: { value: 0 },
    uDrift: { value: new Vector2() },
    uDense: { value: 1 },
    uLight: { value: new Vector3() },
    uWarm: { value: new Vector3() },
    uArt: { value: new Vector4(0, 0, 1, 1) },
    uScenery: { value: new Texture() },
    uReady: { value: 0 },
  };
  const air: Record<string, { value: number }> = {};
  for (const name of AIR) air[name] = { value: 0 };
  const all = { ...uniforms, ...air };
  const look = (
    vertexShader: string,
    fragmentShader: string,
    blendSrc: BlendingSrcFactor,
    blendDst: BlendingDstFactor,
  ) =>
    new ShaderMaterial({
      uniforms: all,
      vertexShader,
      fragmentShader,
      blending: CustomBlending,
      blendSrc,
      blendDst,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    });
  return {
    uniforms: { ...uniforms, air },
    lid: new ShaderMaterial({
      uniforms: all,
      vertexShader: LID,
      fragmentShader: "void main() { gl_FragColor = vec4(0.0); }",
      colorWrite: false,
    }),
    falloff: look(VERTEX, FALLOFF, ZeroFactor, SrcAlphaFactor),
    volume: look(VERTEX, VOLUME, OneFactor, OneMinusSrcAlphaFactor),
    specks: look(SPECK, SHINE, OneFactor, OneFactor),
  };
}

interface AirProps {
  level: number;
  /** Called when the machine can't keep up. A picture that stands still would be in the wrong panel. */
  onTooSlow: () => void;
}

/** The transition of the panels in pain.css (0.6 s, --out), as a pace: the light stays in step with it. */
const PACE = 11.6;
/** The space between two panels, --gap in pain.css. */
const GAP = 6;

/** The light on its way from one panel to the next, which needs every frame. */
const travelling = { now: false };
const busy = () => travelling.now;

function Air({ level, onTooSlow }: AirProps) {
  const { gl, scene, size } = useThree();
  const now = useRef<number[]>(null);
  now.current ??= settingsOf(level);
  const drawn = useRef(0);
  const picture = useRef<HTMLImageElement>(null);

  const { uniforms, ...looks } = useMemo(makeLooks, []);
  const seeds = useMemo(() => Float32Array.from({ length: SPECKS * 4 }, () => Math.random()), []);
  const nowhere = useMemo(() => new Float32Array(SPECKS * 3), []);
  useEffect(
    () => () => {
      uniforms.uScenery.value.dispose();
      Object.values(looks).forEach((look) => look.dispose());
    },
    // They are made once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useWarmUp();
  usePace(DENSITY, busy, onTooSlow);
  // Where the row is in the canvas. Measured for each size, because in every frame that is slow.
  useLayoutEffect(() => {
    const canvas = gl.domElement.getBoundingClientRect();
    const row = gl.domElement.closest(".hurt-row")!.getBoundingClientRect();
    uniforms.uCanvas.value.set(canvas.width, canvas.height);
    uniforms.uRow.value.set(row.top - canvas.top, row.height, row.height * LEAN);
  }, [gl, size, uniforms]);
  useEffect(() => {
    // Tweened in place, so the next level takes over from wherever this one has got.
    const tween = gsap.to(now.current, {
      endArray: settingsOf(level),
      duration: 0.75,
      ease: "power2.inOut",
      overwrite: true,
    });
    return () => void tween.kill();
  }, [level]);

  /** The scenery of the open panel once more, for the hot air to bend. */
  function borrow(img: HTMLImageElement) {
    if (!img.complete || !img.naturalWidth) return;
    picture.current = img;
    uniforms.uReady.value = 0;
    // From the file and not from the image, which would be decoded again while the page waits.
    const copy = fetch(img.currentSrc)
      .then((file) => file.blob())
      .then((file) => createImageBitmap(file, { resizeWidth: 800 }));
    copy.then(
      (bitmap) => {
        if (picture.current !== img) return bitmap.close();
        const next = new Texture(bitmap as unknown as HTMLImageElement);
        next.flipY = false;
        next.generateMipmaps = false;
        next.minFilter = LinearFilter;
        next.needsUpdate = true;
        uniforms.uScenery.value.dispose();
        uniforms.uScenery.value = next;
        uniforms.uReady.value = 0.001;
      },
      () => {}, // the air stays cool
    );
  }

  useFrame((_, delta) => {
    const slot = gl.domElement
      .closest(".hurt-row")
      ?.querySelector<HTMLElement>(".hurt-backs > [data-open]");
    if (!slot) return;
    const u = uniforms;
    const dt = Math.min(delta, 0.05); // after a pause the first step would be as long as the pause
    const n = now.current!;
    recolour(gl, scene, n);
    u.uLight.value.fromArray(n, 9);
    u.uWarm.value.fromArray(n, 12);
    AIR.forEach((name, i) => (u.air[name]!.value = n[15 + i]!));
    u.uTime.value += dt;
    // Added up and not worked out from the time, or a change of wind would throw everything about.
    u.uDrift.value.x += u.air["windX"]!.value * dt;
    u.uDrift.value.y += u.air["windY"]!.value * dt;
    u.uDense.value = gl.getPixelRatio();

    // The sides of the open panel, as pain.css works them out.
    const lean = u.uRow.value.z;
    const all = u.uCanvas.value.x + lean;
    const from = Number(slot.style.getPropertyValue("--from")) * all - lean;
    const to = from + Number(slot.style.getPropertyValue("--share")) * all - GAP;
    const open = u.uOpen.value;
    const step = open.x === -1 ? 1 : 1 - Math.exp(-PACE * dt);
    travelling.now = Math.abs(from - open.x) + Math.abs(to - open.y) > 1;
    open.x += (from - open.x) * step;
    open.y += (to - open.y) * step;

    if (u.air["uHeat"]!.value > 0.01) {
      const art = slot.querySelector<HTMLImageElement>(".hurt-art.on img");
      if (art && art !== picture.current) borrow(art);
      if (art && u.uReady.value > 0) {
        const canvas = gl.domElement.getBoundingClientRect();
        const shown = art.getBoundingClientRect(); // object-fit: cover, so the picture is larger
        const ratio = art.naturalWidth / art.naturalHeight;
        const wide = Math.max(shown.width, shown.height * ratio);
        const at = Number(getComputedStyle(art).getPropertyValue("--at")) || 0.5;
        u.uArt.value.set(
          shown.left - canvas.left + (shown.width - wide) * at,
          shown.top - canvas.top - u.uRow.value.x + (shown.height - wide / ratio) / 2,
          wide,
          wide / ratio,
        );
        u.uReady.value += (1 - u.uReady.value) * (1 - Math.exp(-2.5 * dt));
      }
    } else picture.current = null;

    if (++drawn.current === 3) gl.domElement.closest(".hurt-air")?.setAttribute("data-drawn", "");
  });

  return (
    <>
      <mesh frustumCulled={false} renderOrder={-1} material={looks.lid}>
        <planeGeometry args={[2, 2]} />
      </mesh>
      <Gradient />
      <mesh frustumCulled={false} renderOrder={1} material={looks.falloff}>
        <planeGeometry args={[2, 2]} />
      </mesh>
      <mesh frustumCulled={false} renderOrder={2} material={looks.volume}>
        <planeGeometry args={[2, 2]} />
      </mesh>
      <points frustumCulled={false} renderOrder={3} material={looks.specks}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[nowhere, 3]} />
          <bufferAttribute attach="attributes-seed" args={[seeds, 4]} />
        </bufferGeometry>
      </points>
    </>
  );
}

/**
 * The air of Pick your pain: the only canvas for all five panels. It lies between their scenery and
 * their figures and reaches past them, so the open panel lights what is around it. Without WebGL,
 * or on a machine that is too slow, the coloured light in pain.css is what remains.
 */
export default function PainAir({ level, onTooSlow }: AirProps) {
  return (
    <div className="hurt-air" aria-hidden="true">
      <ShaderGradientCanvas
        pixelDensity={DENSITY[0]!}
        pointerEvents="none"
        // It pauses itself off screen (usePace). Taking it down would mean building it again.
        lazyLoad={false}
        powerPreference="low-power"
      >
        <Air level={level} onTooSlow={onTooSlow} />
      </ShaderGradientCanvas>
    </div>
  );
}
