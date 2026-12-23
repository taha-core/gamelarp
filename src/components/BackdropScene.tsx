import { useFrame, useThree } from "@react-three/fiber";
import { ShaderGradient, ShaderGradientCanvas } from "@shadergradient/react";
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  Color,
  SRGBColorSpace,
  type Group,
  type IUniform,
  type Mesh,
  type ShaderMaterial,
} from "three";
import type { Palette } from "@/data/palettes";
import { ribbon } from "@/motion/backdrop";
import { gsap } from "@/motion/core";
import { finePointer } from "@/motion/prefs";

/** Canvas pixels per screen pixel, best first. The picture is all slow slopes, so few are enough. */
const DENSITY = [0.6, 0.4];
/** Slow drift doesn't need more; the ribbon gets every frame while it travels. */
const FRAME = 1 / 30;
const CHANNELS = ["uC1r", "uC1g", "uC1b", "uC2r", "uC2g", "uC2b", "uC3r", "uC3g", "uC3b"];

type Tone = "light" | "dark";

/**
 * The palette as ShaderGradient keeps it: nine numbers. Pale versions for a light page. Its shader
 * runs past its third colour, into the opposite of it, so that has to be the darkest of the three.
 */
function channelsOf(palette: Palette, tone: Tone): number[] {
  const [ground, moving, light] = palette.map((css) => new Color(css)) as [Color, Color, Color];
  // Turned down on a dark page, which should be coloured and not lit.
  const dim = tone === "dark" ? 0.36 : 1; // in linear light, so about 0.6 to the eye
  return [moving.multiplyScalar(dim), light.multiplyScalar(dim), ground].flatMap((color) => {
    const { r, g, b } = color.getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);
    // The pale ones a little over the top, for what the light in the scene takes off again.
    return [r, g, b].map((v) => (tone === "light" ? (v + (1 - v) * 0.82) * 1.16 : v));
  });
}

/** Its props never change: every change would build a new material. The Rig recolours the one it has. */
const Gradient = memo(function Gradient() {
  return (
    <ShaderGradient
      control="props"
      type="waterPlane"
      animate="on"
      color1="#6a35b8"
      color2="#3f62c4"
      color3="#1c1552"
      uSpeed={0.12}
      uStrength={1.7}
      uDensity={1.1}
      uFrequency={5.5}
      uAmplitude={0}
      positionX={0}
      positionY={0}
      positionZ={0}
      rotationX={0}
      rotationY={0}
      rotationZ={225}
      cAzimuthAngle={180}
      cPolarAngle={95}
      cDistance={2.6}
      cameraZoom={1}
      // The other kind of light downloads its pictures from somebody else's server.
      lightType="3d"
      brightness={1.1}
      reflection={0.1}
      grain="off"
      enableTransition={false}
    />
  );
});

/** Colours, pace and quality of the gradient, from inside its own canvas. */
function Rig({ palette, tone }: { palette: Palette; tone: Tone }) {
  const { gl, scene, camera, setDpr, setFrameloop, invalidate } = useThree();
  const depth = useRef<Group>(null);
  const colors = useRef<number[]>(null);
  colors.current ??= channelsOf(palette, tone);
  const drawn = useRef(0);

  // Drawing something for the first time would hold up the page until its shader is compiled, so
  // that is left to the graphics driver first, with nothing in the scene to draw.
  useLayoutEffect(() => {
    const meshes: Mesh[] = [];
    scene.traverse((object) => {
      if ((object as Mesh).isMesh) meshes.push(object as Mesh);
    });
    const show = (visible: boolean) => meshes.forEach((mesh) => (mesh.visible = visible));
    show(false);
    void gl.compileAsync(scene, camera).then(() => show(true));
    return () => show(true);
  }, [gl, scene, camera]);

  useEffect(() => {
    // GSAP tweens the array in place; a new palette takes over from wherever the last one had got.
    const tween = gsap.to(colors.current, {
      endArray: channelsOf(palette, tone),
      duration: 1,
      ease: "power2.inOut",
      overwrite: true,
    });
    return () => void tween.kill();
  }, [palette, tone]);

  useEffect(() => {
    setFrameloop("demand");
    let seen = true;
    const watcher = new IntersectionObserver(([entry]) => (seen = entry?.isIntersecting ?? true));
    watcher.observe(gl.domElement);
    let last = 0;
    let before = performance.now();
    const started = before;
    let late = 0;
    let counted = 0;
    let step = 0;
    const tick = (time: number) => {
      const now = performance.now();
      const took = now - before;
      before = now;
      if (!seen || document.hidden || step > DENSITY.length) return;
      // While the page is loading everything is late, so that says nothing about this.
      if (now - started > 4000 && took < 250) {
        counted++;
        if (took > 26) late++;
        if (counted === 120) {
          // Slower twice over: fewer pixels first, then the last picture stays where it is.
          if (late > 40) {
            step++;
            const density = DENSITY[step];
            if (density) setDpr(density);
            else step = DENSITY.length + 1;
          }
          counted = late = 0;
        }
      }
      if (time - last < FRAME && !travelling.now) return;
      last = time;
      invalidate();
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      watcher.disconnect();
    };
  }, [gl, setDpr, setFrameloop, invalidate]);

  useFrame((state, delta) => {
    const mesh = scene.getObjectByName("shadergradient-mesh") as Mesh | undefined;
    if (!mesh?.visible) return;
    const uniforms = (
      state.gl.properties.get(mesh.material) as { uniforms?: Record<string, IUniform<number>> }
    ).uniforms;
    if (!uniforms) return; // the shader is built by the first frame
    CHANNELS.forEach((name, i) => {
      const channel = uniforms[name];
      if (channel) channel.value = colors.current![i]!;
    });
    // The scene comes a step closer while the page moves on to another game.
    if (depth.current) {
      const target = travelling.now ? 0.18 : 0;
      depth.current.position.z +=
        (target - depth.current.position.z) * (1 - Math.exp(-3 * Math.min(delta, 0.05)));
    }
    if (++drawn.current === 3) gl.domElement.closest(".backdrop")?.setAttribute("data-moving", "");
  });

  return (
    <group ref={depth}>
      <Gradient />
    </group>
  );
}

/** Whether the ribbon is on its way to another thumbnail. */
const travelling = { now: false };

const VERTEX = /* glsl */ `
  varying vec2 at;
  void main() {
    at = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0); // straight onto the screen, whatever the camera does
  }
`;
const FRAGMENT = /* glsl */ `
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
`;

/** A thin light on the lower edge of the opening scene that follows the chosen thumbnail. */
function Ribbon({ color, lit }: { color: string; lit: boolean }) {
  const material = useRef<ShaderMaterial>(null);
  const pointer = useRef(0);
  const uniforms = useMemo(
    () => ({
      uX: { value: ribbon.x },
      uEdge: { value: 0 },
      uTall: { value: 1 },
      uWide: { value: 1 },
      uTime: { value: 0 },
      uGlow: { value: 0 },
      uRush: { value: 0 },
      uColor: { value: new Color("#ffffff") },
    }),
    [],
  );

  useEffect(() => {
    if (!finePointer || !lit) return;
    const onMove = (e: PointerEvent) => {
      pointer.current = e.clientX / window.innerWidth - 0.5;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [lit]);

  const goal = useMemo(() => new Color(color).lerp(new Color("#ffffff"), 0.45), [color]);
  useFrame(({ clock, size }, delta) => {
    const u = material.current?.uniforms as typeof uniforms | undefined;
    if (!u) return;
    // After a pause the first step would be as long as the pause.
    const dt = Math.min(delta, 0.05);
    const ease = (speed: number) => 1 - Math.exp(-speed * dt);
    const off = ribbon.x + pointer.current * 0.03 - u.uX.value;
    u.uX.value += off * ease(8);
    travelling.now = lit && Math.abs(off) > 0.004;
    u.uRush.value += ((travelling.now ? 1 : 0) - u.uRush.value) * ease(6);
    u.uGlow.value += ((lit ? 1 : 0) - u.uGlow.value) * ease(4);
    u.uColor.value.lerp(goal, ease(5));
    u.uTime.value = clock.elapsedTime;
    u.uTall.value = size.height;
    u.uWide.value = size.width;
    u.uEdge.value = 1 - (ribbon.under - 10) / size.height;
  });

  return (
    <mesh frustumCulled={false} renderOrder={10}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={material}
        uniforms={uniforms}
        vertexShader={VERTEX}
        fragmentShader={FRAGMENT}
        blending={AdditiveBlending}
        depthTest={false}
        depthWrite={false}
        transparent
      />
    </mesh>
  );
}

/** ShaderGradient's canvas with two things of ours in it. Everything here loads after the page. */
export default function BackdropScene({
  palette,
  tone,
  lit,
}: {
  palette: Palette;
  tone: Tone;
  /** The home page, whose opening scene has the ribbon. */
  lit: boolean;
}) {
  return (
    <ShaderGradientCanvas
      pixelDensity={DENSITY[0]!}
      pointerEvents="none"
      // The Rig pauses it off screen. Taking it down would mean building it again on the way up.
      lazyLoad={false}
      powerPreference="low-power"
    >
      <Rig palette={palette} tone={tone} />
      <Ribbon color={palette[2]} lit={lit} />
    </ShaderGradientCanvas>
  );
}
