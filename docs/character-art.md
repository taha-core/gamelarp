# Character art

The six featured games have a scene of two pictures: a **background** without the character and the
**character** cut out of the game's own art, which stands in front of the title. The scene is on the
home page and at the top of the game's page, and the character rises out of the game's card in the
library. If either picture doesn't load, the page shows the banner instead.

The full-size masters are in `art/<slug>/`: `character.png` (transparent) and `backdrop.jpg`. The site
never loads them. It loads the WebP copies in `backend/src/main/resources/public/images/<slug>/`.

## Where the pictures come from

The banners, covers and screenshots in the project were left as they are. They are 1920 × 620 and
1600 × 900, so the originals of the same pictures were taken from each game's public Steam store page
and the characters were cut out of those: a mask from a segmentation model, then corrected by hand. The art belongs to the games' publishers.

| Game                        | Character                                                                                            | Background                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Elden Ring                  | The plumed fighter in `screenshot-03`, from the [3840 × 2160 original][er7]                          | The upper right of `screenshot-01`, from the [3840 × 2160 original][er1]; the rider is outside it         |
| Hollow Knight: Silksong     | Hornet in `hero`, from the [3840 × 1240 original][ss]; the tips of her horns are drawn after `cover` | `screenshot-01`, from the [2560 × 1440 original][ss1]; the small Hornet and the game's meters painted out |
| Baldur's Gate 3             | Astarion in `hero`, from the [3840 × 1240 original][bg]                                              | `screenshot-03`, from the [3840 × 2160 original][bg3]; four small figures painted out                     |
| Red Dead Redemption 2       | Arthur Morgan in `hero`, from the [3840 × 1240 original][rd]                                         | The same picture with Arthur painted out, so the sun and the sky behind him are filled in                 |
| Dragon Ball: Sparking! Zero | Goku in `screenshot-05`, from the [3840 × 2160 original][db5]                                        | Part of a [3840 × 2160 store screenshot][db7] that isn't among the project's own; nobody is in it         |
| Stray                       | The cat in `hero`, from the [3840 × 1240 original][st]                                               | `screenshot-01`, from the [3840 × 2160 original][st1]; the small cat painted out                          |

[er7]: https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1245620/ss_3c41384a24d86dddd58a8f61db77f9dc0bfda8b5.jpg
[er1]: https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1245620/ss_943bf6fe62352757d9070c1d33e50b92fe8539f1.jpg
[ss]: https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1030300/library_hero_2x.jpg
[ss1]: https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1030300/26950369fe4b03c2268620eb9815c8a246aa0b06/ss_26950369fe4b03c2268620eb9815c8a246aa0b06.jpg
[bg]: https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1086940/library_hero_2x.jpg
[bg3]: https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1086940/ss_cf936d31061b58e98e0c646aee00e6030c410cda.jpg
[rd]: https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1174180/library_hero_2x.jpg
[db5]: https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1790600/ss_72cb10fb8f0c7554e932257450b19189534a846d.jpg
[db7]: https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1790600/ss_119e7890b990201c6ca61280a76851dc0ced05f9.jpg
[st]: https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1332010/7ae44e45f5a81726a84c71a69cf8ab0fc5102c84/library_hero_2x.jpg
[st1]: https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1332010/ss_88e209a90c2039fa76bca6fa08c641365be38d50.jpg

## Changing or adding one

1. Put `character.png` and `backdrop.jpg` in `art/<slug>/`.
2. Run `node scripts/make-art.mjs` (needs ffmpeg). It leaves the masters as they are, cuts the empty
   margins off the character, writes the WebP copies and lists the game in `src/data/cutouts.json`.
   It says so if a picture can't be used, and leaves that game out.
3. Give the game an entry in `src/data/posters.ts`, or check the one it has.
4. Look at it on the home page, the game's page and its library card, wide and on a phone, in both
   themes. Then build the site.

To take a scene away, delete the game's folder in `art/` and run the script once more.

- Use art you made or have permission to use, of the character from that exact game.
- The character is a PNG with real transparency, 1400 pixels tall or more. One whose upper corners
  aren't transparent is turned down: it still has a background, or a checkerboard that is part of the
  picture. The script can't see a thin light or dark line around the figure, so check the edges.
- The background doesn't show the character as well, and is landscape, 2560 pixels wide or more.
- Head or weapon to the left reads best, because the title is there.

A part that should trail behind, such as a cape, goes into its own file on the **same canvas**:
`character-cape.png`. Then name it in the game's entry, with the point it hangs from:
`layers: [{ file: "cape", hangs: "48% 14%" }]`. A single flat picture is only moved as a whole, never
bent.

## The figures of the most reviewed games

The games with the most reviews on Steam, beside the six above, have a figure too. They are listed in
`src/data/figures.json`, and each has its files in the game's own picture folder:

| File          | What it is                                           | Where it shows                          |
| ------------- | ---------------------------------------------------- | --------------------------------------- |
| `figure.webp` | The figure by itself, transparent                    | Library cards, the row on the home page |
| `front.webp`  | The figure where it stands in the banner, 1920 × 620 | The top of the game's page              |
| `behind.webp` | The banner without it, the gap painted in            | The top of the game's page              |

They come from the banner on the game's Steam page, or from the cover when nobody is in the banner; those
have `figure.webp` only and keep their banner as it is. A model cut them out and another one painted the
gaps, both on this computer, and each was looked at. Games whose art shows no figure were passed over for
the next one in the order of reviews. `CAST` in `src/data/figures.ts` is the row on the home page.

To take one away, delete its entry in `figures.json` and its files.

## The panels of Pick your pain

Five games for each pain level stand in its panel on the home page. `PICKED` in `src/data/pain-levels.ts` lists
them, the first one opens the panel, and each has its files in the game's own picture folder:

| File                                            | What it is                                       |
| ----------------------------------------------- | ------------------------------------------------ |
| `panel-960.webp`, `panel-1600.webp`             | Half of the banner, without the figure           |
| `panel-front-960.webp`, `panel-front-1600.webp` | The figure alone, transparent, in the same place |

They were made the same way as the figures above, from the banner on the game's Steam page. The games of `SMALL`
have no larger banner, so they only have the first size. What each panel may show follows from the pain level a
game has at that moment: one that is archived or gets another level leaves the panel, and when fewer than three
are left, banners of other games of the level fill it.

To put in another game, add its two layers and an entry with `at`, the place of the figure from 0 (left) to 1.
The figure has to stand in the upper half of the picture, because the words cover the lower one. `npm test` finds
a missing file, a game on the wrong level and one that is shown twice.

## Where it stands

Each entry in `src/data/posters.ts` has its own position:

| Setting                              | What it does                                                                                                                                       |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backdrop.wide`, `backdrop.narrow`   | The part of the background that stays in the picture on a wide and on a tall screen                                                                |
| `character.wide`, `character.narrow` | `height` in percent of the screen, `right` of the content's width, `bottom` from the lower edge of the scene (wide) or the top of the title (tall) |
| `character.fade`                     | How much of the figure sinks into the page at its lower edge                                                                                       |
| `character.title`                    | The title's share of the width on a wide screen, so the figure comes over its last letter only                                                     |
| `character.face`                     | The part of the figure that a library card is centred on                                                                                           |

The other settings are the accent colour, the effect (`embers`, `silk`, `arc`, `dust`, `burst`,
`rain`) and, for the banner that stands in when a picture is missing, where its subject is and where
it should go.
