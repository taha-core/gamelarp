# The logo, the background, the glass and the air

Five WebGL effects, each with one job. The page is complete without them: they load after it, in their own
files, and only where they can run.

| Effect                | Made with                                                                       | Code                                                             | Without it                         |
| --------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------- |
| Silver wordmark       | `LiquidMetal`, `@paper-design/shaders-react`                                    | `LiquidLogo.tsx`, `LogoMetal.tsx`, outline in `data/wordmark.ts` | the same outline as an SVG         |
| Background and ribbon | `@shadergradient/react` in one React Three Fiber scene                          | `Backdrop.tsx`, `BackdropScene.tsx`, `motion/backdrop.ts`        | a CSS gradient in the same colours |
| Lens in the hero dock | `@ybouane/liquidglass`                                                          | `DockGlass` in `FeaturedStage.tsx`, `motion/glass.ts`            | a ring drawn with CSS              |
| Air of Pick your pain | `@shadergradient/react` and three small shaders, in one React Three Fiber scene | `home/PainAir.tsx`, `ShaderLight.tsx`                            | a CSS gradient for each level      |
| Handle of the meter   | `@ybouane/liquidglass`                                                          | `home/PainMeter.tsx`, `motion/glass.ts`                          | a ring drawn with CSS              |

They stay off when motion is off (the footer switch or the system setting), without WebGL 2 or a graphics chip,
and on computers with fewer than four processor cores. `lib/webgl.ts` decides, and starts them one after the
other so the page doesn't freeze.

## Colours

`data/palettes.ts` has three colours for each featured game: the moving one, the light and the ground. Every
other game gets its colours from the dominant colour the catalog already knows, so no picture is analysed in
the browser. A new featured game works without an entry; add one if its colours don't suit the art.

## Pick your pain

The five levels on the home page share one canvas. It lies between the scenery of the panels and their figures,
follows the open panel and lights what is around it. `data/pain-levels.ts` has the name, the line and the colours
of each level, and `AIRS` in `PainAir.tsx` what is in its air: dust, streaks of light, sparks, embers and hot air,
or fog. Another level turns the old numbers into its own, so one air becomes the other.

- `PACE`, `GAP` and `LEAN` in `PainAir.tsx` repeat the transition, the gap and the lean of the panels in
  `styles/pain.css`. Change them together, or the light runs ahead of the panel.
- `lib/pain-row.ts` works out how wide the panels are and how the handle sticks to a level.
- A panel is always as large as an open one and is only cut to size, with transforms. Setting its width would
  make the browser lay out and draw all five again in every frame.
- The G over the panels (`home/PainMark.tsx`) is the letter from the logo in five slabs, one for each level. Up
  and down picks a slab, sideways pulls the stack apart, and a click locks the level, as it does on a panel.
  `stackUp` and `slabAt` in `lib/pain-row.ts` belong together: a slab stays where it is until the pointer gets to
  it, so what is pointed at is always what lights up. The drawing is fixed (`data/pain-mark.json`). It comes from
  a figure made with [Hairline](https://github.com/lucasmarkes/hairline) by Lucas Marques, whose code isn't part
  of the site.
- Phones and windows below 1000 pixels get one card at a time, which the browser scrolls, with a few flecks in
  plain CSS instead of the canvas. Only the open card and the two beside it load their art.
- Everything stands still while the section is off screen. On a machine that can't keep up the canvas gets fewer
  pixels. If it is still late while nothing else moves, it is taken away and the CSS light stays.

## Things to know before changing them

- ShaderGradient overshoots its third colour, so the darkest one has to be last. `channelsOf` sees to that.
- LiquidGlass only samples again when told: call `moved()` whenever the lens moves. Its root holds the covers
  and the lens, never the page. `destroy()` keeps the WebGL context, so `breakUp()` gives it back.
- The logo hands its outline to LiquidMetal as a `blob:` image. That is why the server's Content Security
  Policy allows `blob:` for pictures.
- LiquidGlass runs `patch-package` when it is installed but doesn't bring it, so `.npmrc` switches install scripts
  off. Without that file `npm ci` fails, and with it the Docker build.
- `node e2e/run.mjs <address> effects` checks that they start, show the right cover and colours, clean up after
  themselves and can be done without. `pain` goes through Pick your pain with a pointer, a keyboard and a finger.
