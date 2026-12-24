import { useFrame, useThree } from "@react-three/fiber";
import { ShaderGradientCanvas } from "@shadergradient/react";
import { useEffect, useMemo, useRef } from "react";
import { AdditiveBlending, Color, type Group, type ShaderMaterial } from "three";
import {
  Gradient,
  channelsOf,
  recolour,
  usePace,
  useWarmUp,
  type Tone,
} from "@/components/ShaderLight";
import type { Palette } from "@/data/palettes";
import { ribbon } from "@/motion/backdrop";
import { gsap } from "@/motion/core";
import { finePointer } from "@/motion/prefs";

/** Canvas pixels per screen pixel, best first. The picture is all slow slopes, so few are enough. */
const DENSITY = [0.6, 0.4];
/** The ribbon gets every frame while it travels. */
const busy = () => travelling.now;

/** Colours, pace and quality of the gradient, from inside its own canvas. */
function Rig({ palette, tone }: { palette: Palette; tone: Tone }) {
  const { gl, scene } = useThree();
  const depth = useRef<Group>(null);
  const colors = useRef<number[]>(null);
  colors.current ??= channelsOf(palette, tone);
  const drawn = useRef(0);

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

  useWarmUp();
  usePace(DENSITY, busy);

  useFrame((_, delta) => {
    if (!recolour(gl, scene, colors.current!)) return; // the shader is built by the first frame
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
