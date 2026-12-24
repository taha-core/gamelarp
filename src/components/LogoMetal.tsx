import { LiquidMetal } from "@paper-design/shaders-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentRef } from "react";
import { WORDMARK, WORDMARK_BOX } from "@/data/wordmark";
import { currentTheme, lookOf, watchTheme } from "@/lib/theme";
import { gsap } from "@/motion/core";

/** The moment of the shader's own time the logo rests at, and how long one stripe takes to pass. */
const REST = 1100;
const PASS = 1000 / 0.3;

/**
 * The wordmark on a transparent square, for LiquidMetal's `image`. Square, because LiquidMetal works
 * out its relief at 512 pixels on the short side: a strip this wide would cost it six times as much.
 */
function drawMask(): string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 768;
  const pen = canvas.getContext("2d")!;
  const scale = canvas.width / WORDMARK_BOX.width;
  pen.setTransform(
    scale,
    0,
    0,
    scale,
    0,
    canvas.height / 2 - (WORDMARK_BOX.top + WORDMARK_BOX.height / 2) * scale,
  );
  pen.fill(new Path2D(WORDMARK));
  return canvas.toDataURL();
}

/** Silver that stands still. A light runs through it once at the start, and again when it is asked. */
export default function LogoMetal() {
  const [mask] = useState(drawMask);
  const { metal } = lookOf(useSyncExternalStore(watchTheme, currentTheme));
  const mount = useRef<ComponentRef<typeof LiquidMetal>>(null);

  useEffect(() => {
    const link = mount.current?.closest("a");
    if (!link) return;
    const time = { ms: REST };
    const sweep = (duration: number, delay = 0) =>
      gsap.fromTo(
        time,
        { ms: REST },
        {
          ms: REST + PASS, // back to the same picture
          duration,
          delay,
          ease: "sine.inOut",
          overwrite: true,
          onUpdate: () => mount.current?.paperShaderMount?.setFrame(time.ms),
        },
      );
    let running = sweep(2.6, 0.5);
    const again = () => {
      if (running.isActive()) return;
      running = sweep(0.9);
    };
    link.addEventListener("pointerenter", again);
    link.addEventListener("focus", again);
    return () => {
      running.kill();
      link.removeEventListener("pointerenter", again);
      link.removeEventListener("focus", again);
    };
  }, []);

  return (
    <LiquidMetal
      ref={mount}
      image={mask}
      // Time only moves when the light passes, so the logo costs nothing while it rests.
      speed={0}
      frame={REST}
      colorBack="#00000000"
      colorTint={metal ?? "#dbccff"}
      repetition={4}
      softness={0.45}
      shiftRed={metal ? 0 : 0.2}
      shiftBlue={metal ? 0 : 0.1}
      distortion={0}
      contour={0.3}
      angle={70}
      fit="cover"
      scale={1}
      minPixelRatio={2}
      maxPixelCount={400_000}
    />
  );
}
