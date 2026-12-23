# The logo, the background and the glass lens

Three WebGL effects, each with one job. The page is complete without them: they load after it, in their own
files, and only where they can run.

| Effect                | Made with                                              | Code                                                             | Without it                         |
| --------------------- | ------------------------------------------------------ | ---------------------------------------------------------------- | ---------------------------------- |
| Silver wordmark       | `LiquidMetal`, `@paper-design/shaders-react`           | `LiquidLogo.tsx`, `LogoMetal.tsx`, outline in `data/wordmark.ts` | the same outline as an SVG         |
| Background and ribbon | `@shadergradient/react` in one React Three Fiber scene | `Backdrop.tsx`, `BackdropScene.tsx`, `motion/backdrop.ts`        | a CSS gradient in the same colours |
| Lens in the hero dock | `@ybouane/liquidglass`                                 | `DockGlass` in `FeaturedStage.tsx`, `motion/glass.ts`            | a ring drawn with CSS              |

They stay off when motion is off (the footer switch or the system setting), without WebGL 2 or a graphics chip,
and on computers with fewer than four processor cores. `lib/webgl.ts` decides, and starts them one after the
other so the page doesn't freeze.

## Colours

`data/palettes.ts` has three colours for each featured game: the moving one, the light and the ground. Every
other game gets its colours from the dominant colour the catalog already knows, so no picture is analysed in
the browser. A new featured game works without an entry; add one if its colours don't suit the art.

## Things to know before changing them

- ShaderGradient overshoots its third colour, so the darkest one has to be last. `channelsOf` sees to that.
- LiquidGlass only samples again when told: call `moved()` whenever the lens moves. Its root holds the covers
  and the lens, never the page. `destroy()` keeps the WebGL context, so `breakUp()` gives it back.
- The logo hands its outline to LiquidMetal as a `blob:` image. That is why the server's Content Security
  Policy allows `blob:` for pictures.
- LiquidGlass runs `patch-package` when it is installed but doesn't bring it, so `.npmrc` switches install scripts
  off. Without that file `npm ci` fails, and with it the Docker build.
- `node e2e/run.mjs <address> effects` checks that they start, show the right cover and colours, clean up after
  themselves and can be done without.
