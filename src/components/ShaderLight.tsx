import { ShaderGradient } from "@shadergradient/react";
import { useThree } from "@react-three/fiber";
import { memo, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import {
  Color,
  SRGBColorSpace,
  ShaderChunk,
  type IUniform,
  type Mesh,
  type Object3D,
  type WebGLRenderer,
} from "three";
import type { Palette } from "@/data/palettes";
import { gsap } from "@/motion/core";

/* What the two moving backgrounds share: behind the page (BackdropScene) and in Pick your pain (PainAir). */

const CHANNELS = ["uC1r", "uC1g", "uC1b", "uC2r", "uC2g", "uC2b", "uC3r", "uC3g", "uC3b"];

export type Tone = "light" | "dark";

// ShaderGradient asks for parts of a shader that three no longer has. Its own canvas does the same.
Object.assign(ShaderChunk, {
  uv2_pars_vertex: "",
  uv2_vertex: "",
  uv2_pars_fragment: "",
  encodings_fragment: "",
});

/**
 * The palette as ShaderGradient keeps it: nine numbers. Pale versions for a light page. Its shader
 * runs past its third colour, into the opposite of it, so that has to be the darkest of the three.
 */
export function channelsOf(palette: Palette, tone: Tone): number[] {
  const [ground, moving, light] = palette.map((css) => new Color(css)) as [Color, Color, Color];
  // Turned down on a dark page, which should be coloured and not lit.
  const dim = tone === "dark" ? 0.36 : 1; // in linear light, so about 0.6 to the eye
  return [moving.multiplyScalar(dim), light.multiplyScalar(dim), ground].flatMap((color) => {
    const { r, g, b } = color.getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);
    // The pale ones a little over the top, for what the light in the scene takes off again.
    return [r, g, b].map((v) => (tone === "light" ? (v + (1 - v) * 0.82) * 1.16 : v));
  });
}

/** Its props never change: every change would build a new material. `recolour` works on the one it has. */
export const Gradient = memo(function Gradient() {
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

/** Puts the nine numbers into the gradient in `scene`. False until its shader has been built. */
export function recolour(gl: WebGLRenderer, scene: Object3D, channels: number[]): boolean {
  const mesh = scene.getObjectByName("shadergradient-mesh") as Mesh | undefined;
  if (!mesh?.visible) return false;
  const { uniforms } = gl.properties.get(mesh.material) as {
    uniforms?: Record<string, IUniform<number>>;
  };
  if (!uniforms) return false;
  CHANNELS.forEach((name, i) => {
    const channel = uniforms[name];
    if (channel) channel.value = channels[i]!;
  });
  return true;
}

/**
 * Drawing something for the first time would hold up the page until its shader is compiled, so
 * that is left to the graphics driver first, with nothing in the scene to draw.
 */
export function useWarmUp() {
  const { gl, scene, camera } = useThree();
  useLayoutEffect(() => {
    const parts: Object3D[] = [];
    scene.traverse((object) => {
      if ("material" in object) parts.push(object);
    });
    const show = (visible: boolean) => parts.forEach((part) => (part.visible = visible));
    show(false);
    // As gl.compileAsync() does. That one can't be called off: when somebody leaves the page
    // meanwhile, it goes on asking for materials that are gone, and fails.
    const waiting = gl.compile(scene, camera);
    let timer = 0;
    const check = () => {
      waiting.forEach((material) => {
        const { currentProgram } = gl.properties.get(material) as {
          currentProgram: { isReady: () => boolean };
        };
        if (currentProgram.isReady()) waiting.delete(material);
      });
      if (waiting.size) timer = window.setTimeout(check, 10);
      else show(true);
    };
    check();
    return () => {
      window.clearTimeout(timer);
      show(true);
    };
  }, [gl, scene, camera]);
}

/** Slow drift doesn't need more pictures than this. */
const FRAME = 1 / 30;
/** Canvas pixels, at most: a window on a 4K screen would have three times those of a laptop. */
const MOST = 1_000_000;

/**
 * Draws 30 pictures a second, or as many as the screen shows while `busy`, and none off screen or
 * in a hidden tab. On a machine that can't keep up it goes down the list of `densities` (canvas
 * pixels per screen pixel). After the last one it stops: the last picture stays where it is, unless
 * `giveUp` takes the canvas away. None of the three may change.
 */
export function usePace(densities: readonly number[], busy: () => boolean, giveUp?: () => void) {
  const { gl, size, setFrameloop, invalidate } = useThree();
  const step = useRef(0);
  // Told to the renderer itself: Fiber goes back to the density it knows whenever the canvas gets
  // new properties, and that is with every level and every slide.
  const fit = useCallback(() => {
    const density = densities[step.current];
    if (density) gl.setPixelRatio(Math.min(density, Math.sqrt(MOST / (size.width * size.height))));
  }, [gl, size, densities]);
  useLayoutEffect(fit, [fit]);
  useEffect(() => {
    setFrameloop("demand");
    let seen = true;
    const watcher = new IntersectionObserver(([entry]) => (seen = entry?.isIntersecting ?? true));
    watcher.observe(gl.domElement);
    let last = 0;
    let before = performance.now();
    const started = before;
    let moved = 0;
    let late = 0;
    let counted = 0;
    const tick = (time: number) => {
      const now = performance.now();
      const took = now - before;
      before = now;
      if (!seen || document.hidden || step.current === densities.length) return;
      if (busy()) moved = now;
      const lowest = step.current === densities.length - 1;
      // While the page is loading everything is late, so that says nothing about this. While
      // something travels, and just after, it is worth a lower density but not the end.
      if (now - started > 4000 && took < 250 && (!lowest || now - moved > 1500)) {
        counted++;
        if (took > 26) late++;
        if (counted === 120) {
          if (late > 40) {
            step.current++;
            if (step.current < densities.length) fit();
            else giveUp?.();
            last = 0; // a canvas is empty after a new size
          }
          counted = late = 0;
        }
      }
      if (time - last < FRAME && !busy()) return;
      last = time;
      invalidate();
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      watcher.disconnect();
    };
  }, [gl, setFrameloop, invalidate, fit, densities, busy, giveUp]);
}
