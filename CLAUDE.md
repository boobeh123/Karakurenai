# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Karakurenai is a static three.js page: anime-style (Madhouse / *Chihayafuru*-inspired) scenes built around poems from the Hyakunin Isshu. Each poem is a sequence of its own, and they play one after another:

- **No. 17**, 「ちはやぶる … からくれなゐに 水くくるとは」, by Claude Opus 5.5.
- **No. 77**, 「瀬をはやみ … われても末に あはむとぞ思ふ」, by Claude Opus 5.6.

The plan is one new poem for each new model. An earlier model's sequence stays as that model made it, apart from bug fixes.

It is deployed on Netlify (https://karakurenai.netlify.app/) from the GitHub repo boobeh123/Karakurenai, so a push to `main` is a production deploy.

Netlify's free plan adds a "Powered by Netlify" badge to the bottom right corner of the live site. It sits on top of everything, it can't be hidden, and it never appears locally. Keep that corner empty: the badge covers the last 190 × 60 px, and `.siteFooter` stops short of it.

Vite builds the site. three.js comes from npm and is pinned to an exact version in `package.json`, because three makes breaking changes between 0.x releases. Google Fonts and normalize.css still load from CDNs. Netlify runs `npm run build` and publishes `dist/`, as configured in `netlify.toml`. There is no linter or test suite.

## Commands

```
npm install        # once
npm run dev        # dev server with reload on save: http://localhost:5173
npm run build      # production build into dist/
npm run preview    # serve dist/ to check the production build: http://localhost:4173
```

Windows PowerShell 5.1 swallows the `--` in `npm run preview -- --port 1234`, so npm receives the flags instead of Vite. To pass flags to Vite, call it directly, e.g. `npx vite preview --port 1234`.

Vite warns that the bundle is over 500 kB. That's expected, because three.js makes up most of it.

## Architecture

**Entry and dependencies.**
- **Entry:** `index.html` loads `public/js/main.js` as `type="module"`, and Vite bundles everything from there.
- **Imports:** modules use `import * as THREE from 'three'`. Official add-ons come from the same package, e.g. `import { SVGLoader } from 'three/addons/loaders/SVGLoader.js'`.
- **`publicDir: false`:** `vite.config.js` sets this because `public/` holds the site's JS and CSS source. By default Vite would copy that folder as unprocessed static files, which would break the imports. Keep source files under `public/`.
- **Post-processing:** it is hand-written in `postPass.js` rather than built on `EffectComposer`, and it does exactly what the scene needs.

**Poems (`poemList.js`).** Each poem is one module that exports a `create…` function. `poemList.js` lists them in playing order, loads the card font once, and builds the insert drawings they share. A poem returns:
- `number`, `syllable` (the cue drawn over the scene), and `description` (the canvas's `aria-label`).
- `loopSeconds` and `stillFrameTime` (where reduced motion opens).
- `getFrame`, `getCues` and `sceneTimes`, all from `createSequence()` in `director.js`.
- `scenes`: every three.js scene it uses, so their shaders can be built ahead of time.
- `getView({ frame, time, camera, pointScale })`: moves the right world to this frame and returns what the post pass should draw.
- `getActionPoint()`: where speed lines radiate from.

To add a poem:
1. Add its lower verse to `poems.js`, and its upper verse to `READING_LINES` if a reading card shows it. Verify both against a published text first.
2. Give its card a fixed place in `RESERVED_SLOTS` in `karutaHall.js`, so it waits on the board during the other matches.
3. Write its module and list it in `poemList.js`. Its `MATCH` says which drawings of the reader and the hand to use, and its insert drawings go in the `INSERTS` table in `celArt.js`.
4. In `index.html`, add a `poemCard`, a `poemButton` and a `creditPoem`, each with its `data-poem` number.

**Frame loop (`main.js`).**
- **Clock:** `renderer.setAnimationLoop` drives the frames. `poemTime` advances by frame deltas capped at 0.1 s, and stops while the scene is paused or the tab is hidden. When a poem's loop ends, the next poem starts.
- **Each frame:** `main.js` asks the poem for its frame, applies the camera, gets the view, and hands the frame's `fx` values to the post pass, the syllable and poem overlays, and the soundscape.
- **Start-up:** some graphics drivers only finish a shader when it first draws, which stutters at the first cut to each world. `postPass.prepare()` therefore starts building the shaders early, and `postPass.rehearse()` draws each of a poem's worlds once, into a 16-pixel corner, while the screen is still blank paper. A paused page skips the rehearsal.
- **Links:** `#77` in the address opens that poem. The poem buttons update it.
- **Reduced motion:** with `prefers-reduced-motion`, the page starts paused at the poem's `stillFrameTime`, with the poem showing.
- **Lost GPU context:** three.js rebuilds its resources, and `handleContextRestored()` redraws a paused scene, which has no next frame of its own.
- **Dev settings:** on the dev server only, `?t=8` opens any poem paused at 8 seconds, and `?quality=2` holds one of the `QUALITY_LEVELS`. They go before the hash: `/?t=24.9#77`. Production builds strip them via `import.meta.env.DEV`.

**Sequence tools (`director.js`).** Timing and camera helpers, plus `createSequence({ shots, cues, getFx })`.
- **Pure function of time:** `getFrame(time, { reducedMotion, aspect })` returns the camera pose, the world's name, and a flat `fx` object.
- **Shots:** each moves between two poses (`from`, `to`). `follow(time)` carries both poses along with something that moves. `aside` aims the camera that many centimetres left on wide screens, so the poem fits beside the subject.
- **Insert shots:** these have an `insert` (a drawing's name plus zoom and pan) instead of poses. The 3D camera holds still meanwhile.
- **On twos:** drawn motion (card flight, skid, dust, rings, sparkles) is computed from `drawnTime`, which is stepped to 12 fps. The camera and the smear and impact frames run on ones.
- **Cues:** `getCues(previousTime, time)` returns the cues crossed since the last frame, so each fires once.
- **Framing:** `fitFieldOfView()` widens the vertical FOV on portrait screens, up to 2.2×, so the subject isn't cropped. Shots are composed for 16:9.

**No. 17 (`chihayaburu.js`), 24 seconds.**
- **Hall, 0 to 11 s:** hall, breath (insert), eyes (insert), syllable, and sweep. Positions are relative to the hero card's rest position and the reader's position.
- **River, 11 to 24 s:** landing, river, and rise. Positions follow the floating card through `river.getCardPositionAfter()`.
- **Timing:** the `RIVER` constants set when the card falls, lands, ripples, dyes the water, and when the poem shows. `SWEEP` holds the moments of the take.

**No. 77 (`seWoHayami.js`), 30.5 seconds.** The same match, later: No. 17's place on the board is empty.
- **Hall, 0 to 10.4 s:** gap, breath (insert), listen (insert), syllable, eyes (insert), and take. The card is 一字決まり, decided by its first syllable, so everything turns on 「せ」: the ear catches its "s" first, then the board answers and the eyes lock on the card.
- **The take:** `TAKE` holds its moments. The hand waits, lifts, strikes and follows through along `sweepPath`, and meets the card at `CONTACT_ALONG` of the way. It is drawn longer in mid-strike (`HAND_SMEAR`), which replaces No. 17's smear ribbon.
- **Rapids, 10.4 to 30.5 s:** plunge, split, apart, meet, and rise. The camera follows the point midway between the two cards, then `getGlide()` brings it to a stop. `meet` and `rise` share the pose `overTheCards`, so they join without a cut.
- **The two cards:** the reader's card carries the upper verse and the player's card the lower. When they touch, right to left, the poem is whole.
- **Timing:** the `RAPIDS` constants set when the cards part, start to meet, and touch.

**Render pipeline (`postPass.js`).** `render(time, view)` draws a `view`: `{ scene, camera, ink, creases?, shadowState?, inkColor?, impactColors? }`.
1. The scene into a HalfFloat color target.
2. If `ink` is set, the scene again with `scene.overrideMaterial = MeshNormalMaterial` into a target with a depth texture. Insert drawings carry their own lines and skip this.
3. If `fx.glow` is set, a glow: bright areas are picked out at a quarter of the size and blurred twice.
4. A full-screen composite shader. It draws ink lines where the Laplacian of 1/depth spikes (silhouettes) or normals change (creases). It then applies the glow (screen blending), the impact frame (a two-tone picture with crimson lines), speed lines, a vignette, the fade to paper, and film grain, and converts to sRGB through `#include <colorspace_fragment>`.

Things to know when adding to the scene:
- **`FX_LAYER`:** effects (light beams, dust, sound rings, the smear, sparkles) must call `mesh.layers.set(FX_LAYER)`. That keeps them out of the normal pass, so they don't get ink outlines. Character cutouts must *not* go on it. Anything missing from the normal pass is invisible to the edge detector, so the floor's lines get inked straight through the character.
- **`PAINTED_BLENDING` (`paint.js`):** opaque-looking effects, such as foam and trees, would still show the outlines of whatever is behind them. This blending lowers the picture's alpha where the paint lands, and the composite reads that as "no ink here". Use it together with `FX_LAYER`.
- **Shadows:** the shadow map is redrawn only when `view.shadowState` changes. A scene with shadows must return a value that changes whenever a shadow caster moves (see `getShadowState()` in `karutaHall.js`). Forget it, and shadows freeze.
- **Depth texture:** flat drawings must not bind `tDepth`. After a resize, three.js gives the depth texture its new size only when it next draws to its target. Read before that, it stays at the old size and the ink lines disappear.
- **Dotted ink:** a face thinner than a pixel, such as a card's side seen from high up, gets a crease line broken into dots. A view with `creases: false` inks silhouettes only; No. 77's syllable shot uses it.
- **Stray ink:** the edge detector inks any hairline crack or edge-on face. Boxes that merely touch, or coplanar seams, show up as dotted lines. Overlap the geometry slightly, or put a matching surface just behind it. The window wall's side pieces and the tatami underlay in `karutaHall.js` both do this.

**Automatic quality (`frameBudget.js`).** When the median frame over about a second takes longer than 36 ms, `main.js` steps down one of the `QUALITY_LEVELS`: first antialiasing goes, then the picture is drawn smaller. It never steps back up. On a Raspberry Pi 5 at 1080p it settles at level 2. Insert drawings always keep their antialiasing.

**World (`karutaHall.js`).** `createKarutaHall({ maxAnisotropy, match })` builds one hall for each poem.
- **`match`:** the hero card, the cards already taken, the sun and light colours, the drawings of the `reader` and the `hand` (each poem has its own), the hand's `sweepPath`, and the card's `flight` (`turn` is how far it rotates about each axis along the way, in radians).
- **Scale:** world units are centimetres, and real card and tatami sizes are used (a card is 5.2 × 7.3).
- **Layout:** the window and its lattice are in the back wall (−z, behind the opponent). The player's side and the usual camera position are at +z, looking into the light.
- **Sun and beams:** `match.sunDirection` drives both the directional light and the light-beam shader. The beam shader traces each point back to the lattice plane to cut the shafts into bands, so the window, lattice, and sun must stay consistent. Dust motes are also placed along rays from the window.
- **Board lighting:** `WINDOW.bottom` (48) is chosen so the lattice's horizontal-bar shadows fall just outside the board's rows in No. 17's light. At 40, a bar shadow lay across the hero card's row.
- **Cards:** cards come from `TERRITORY_ROWS`, a mid-match layout with 12 cards per side. The deal is seeded, so it is the same for every poem. `update()` resets the hero card and its skidding neighbours to their rest transforms whenever `fx.flight` and `fx.skid` are 0, so each loop starts clean.
- **Interface:** it returns `{ scene, heroCard, heroRestPosition, takenPosition, readerPosition, update({ time, drawnTime, fx, pointScale, cameraPosition }) }`. `update()` returns the shadow state. `pointScale` converts centimetres to pixels for the point-sprite effects, and `cameraPosition` turns the character cutouts to face the camera.

**River (`tatsutaRiver.js`), No. 17.**
- **Its own scene:** it has its own lights, sky and background. The units are centimetres, the water surface is y = 0, and the current (`FLOW`) runs toward +x.
- **Water:** one `ShaderMaterial`. It has three flat tones that lighten toward the far bank, and white glints made of noise stretched along the current. It also has two ripple rings from the landing point, and the crimson dye. The dye is an ellipse around the card, stretched downstream with a noisy edge, and filled with tie-dye streaks of crimson and deep red. It is gated on its radius, so there is no stain before the landing.
- **Leaves:** a single `InstancedMesh` of seven-lobed maple leaves, some falling and some floating. Every instance's matrix is recomputed each frame from `drawnTime`, so they move on twos.
- **The card:** it shares the hall hero card's geometry and face texture. It tumbles in on twos and lands face up (the tumble counts are whole turns), then floats downstream. `getCardPositionAfter(seconds)` gives its position, and the shots use it.
- **Far bank:** a low toon bank with maples. Each crown is a cluster of small faceted icosahedron clumps, which reads as painted foliage, where single big spheres read as balloons.

**Rapids (`dividedRapids.js`), No. 77.** The current runs toward +z, the water surface is y = 0, and the boulder sits at the origin.
- **Stream (`streamFlow.js`):** ideal flow around the boulder. Its streamlines part at the rock and always meet again behind it, which is the poem. `getStreamlineX(lane, z)` gives a path, and `getTravelTime(z)` and `getDistance(seconds)` convert between place and time as the rapids slow into the pool. `streamFlowChunk` holds the same equations for shaders. The water, the cards and the leaves all use them, so they always agree. Change the JS and the GLSL together.
- **`fx.travel`:** seconds along the current, zero at the boulder's middle. It positions the cards and the leaves, and scrolls the water.
- **Water:** noise sampled in the stream's own coordinates, so foam stretches where the water is fast and bends around the rock by itself. The crimson strands follow the streamlines nearest the middle, the ones that divide. The pool mirrors the trees and the sky when seen at a low angle.
- **Rocks:** a ball cut by planes (`createRockGeometry()`), painted in flat tones by `createRockMaterial()` in `paint.js`.
- **Backdrop (`valley.js`):** the sky, ridges and trees are painted on canvas, soft behind the crisp stream, the way anime backgrounds are.
- **No lights:** every material is unlit or its own shader, so there are no shadows to redraw.

**Characters (`celArt.js`, `public/art/*.svg`).**
- **Whose drawing:** names ending in `77` are No. 77's, and so is `playerEar.svg`. The others are No. 17's.
- **SVG source:** the characters are SVG drawings, imported as strings with Vite's `?raw` suffix and turned into flat, unlit shapes by three's `SVGLoader`, one per fill and per stroke. The opaque shapes of a layer are then merged into one mesh with the colours in its vertices, so a detailed drawing costs no more to draw than a simple one. SVGLoader handles only fills, strokes, transforms and opacity. Draw without gradients, clip paths, `<use>`, or `<text>`: the iris uses flat cel bands, and the eye lids simply cover what shouldn't show.
- **Layering:** each shape sits `Z_STEP` in front of the one before, and opaque shapes write depth. So a drawing layers in document order, and a cutout hides what's behind it like a solid object. `<g data-layer="front">` jumps forward by `FRONT_Z`, which lets the reading card's textured plane sit between the art's back and front.
- **Swappable drawings:** `<g data-layer="name">` groups are drawings that take turns. `showLayers()` shows the ones it is given and hides the rest, and each insert's `getLayers` picks them from the frame's `fx`. No. 77's eyes combine a set of lids, a gaze and a set of brows for each drawing (`EYES_77`).
- **In the hall:** `createCutout()` places a drawing in the room. SVG y runs down, so the art is flipped, and an anchor point in SVG units lands on the cutout's origin. `karutaHall.js` turns each cutout around the vertical axis every frame to face the camera. The reader is life-size, about 90 cm kneeling, and casts a shadow. No. 17's hand is drawn at about 10 cm instead of life size, because the sweep camera sits a hand's length from the cards. No. 77's is close to life size, casts a shadow, and has a sleeve long enough to run out of the frame on any screen.
- **`layerGap`:** how far apart a cutout's shapes sit, in centimetres. Too small, and the depth buffer can't tell them apart from across the room. Too large, and the edge detector inks the gaps when the camera is close.
- **Inserts:** the `INSERTS` table lists the full-screen 2D cuts, and `createInsertShots()` gives each its own scene and orthographic camera. Each is drawn on a 1600 × 900 sheet with a `focus` band, and may hold a reading card. Wider screens crop the sheet's top and bottom. Narrow screens crop the sides down to the focus band, then show space above and below, so insert art must bleed past the sheet's top and bottom (both breath drawings bleed about 500 units) or end on the scene background colour.

**Materials and text (`materials.js`, `poems.js`).**
- **Materials:** the hall's and the river's materials go through `createToonMaterial`, which shares one 3-step gradient map. The lavender hemisphere light provides the tinted shadows.
- **Card faces:** each card face is a canvas texture in the Yuji Syuku font, drawn only after `loadCardFont()` has loaded the required kana subsets. It waits at most 6 seconds, because a stalled download never settles, and then uses a fallback serif. Faces are cached, so both halls share them.
- **Poem data:** `poems.js` holds real lower verses in historical kana, *with* dakuten. `getTorifudaText()` strips spaces and dakuten (via NFD normalization), the way traditional cards are printed.
- **Accuracy:** poem text must be accurate. Verify any verse before adding it. All 25 lower verses match the historical-kana readings in Japanese Wikisource's 小倉百人一首, which also marks each poem's deciding syllables.

**Sound (`soundscape.js`).**
- **No files:** all audio is synthesized with the Web Audio API.
- **Lifecycle:** the `AudioContext` is created lazily inside the Sound button's click handler, because of autoplay rules and iOS. Sound plays only when `setEnabled(true)` (the user's toggle) and `setRunning(true)` are both set. `setRunning` follows `isPlaying && !document.hidden`. Otherwise the context is suspended, which freezes the audio clock so scheduled music stays in step with the paused scene. The button then says "paused".
- **Koto:** plucks are Karplus-Strong strings, pre-rendered for each scale note. The fractional-delay allpass in `renderPluck` keeps them in tune; without it they drift sharp by up to a third of a semitone.
- **Melody:** a lookahead scheduler composes phrases in the miyako-bushi scale on D, ending on D or A, with rests between phrases.
- **Music bus:** music (plucks and drone) runs through its own dry and reverb buses, so `setMusicDucked()` can fade it out before the first syllable while the room air and higurashi cicadas continue. It is safe to call every frame; only a change starts a fade.
- **Rest and re-entry:** the koto composes no new phrases while ducked. When the music returns, a phrase starts about 0.3 s later with a sararin sweep into D5. Without this, the short unducked window at the start of each loop often held no audible notes; one measured loop had none.
- **Cues:** `playCue(name)` plays the one-shot effects: `breath`, `consonant` (the "s" of 「せ」, before its vowel), `bell` (a rin with inharmonic partials), `slap`, `whoosh`, `splash`, `crash` (the current on the boulder), `part` and `approach` (the two koto lines), and `chime`. It is ignored unless sound is on and running.
- **Two voices:** in No. 77, two koto lines leave one note as the stream divides, and find it again (D5) as the cards touch. They pan apart with the interval between them. `APPROACH_SECONDS` in `seWoHayami.js` must match the length of `TWO_VOICES.approach`.
- **Water:** `setWater(name)` fades between the `WATER_BEDS`, `river` and `rapids`, or to silence with `null`. `setWaterSpread()` moves the rapids' two voices apart, left and right, while the stream is divided. Both are safe to call every frame.
- **Silences:** the music is ducked from the breath to the cut to the river in No. 17 (4.4–11 s), and from the breath until the cards have touched in No. 77 (3.5–23 s).

## Accessibility constraints

- The Pause/Play button must stop all motion, and sound with it.
- Under reduced motion, impact flashes, speed lines, and camera shake are disabled, in each poem's `getFx`. Any new flash or shake must follow the same rule.
- Keep full-screen flashes to one per poem (the impact frame), well under 3 per second. Transitions between worlds are hard cuts or slow fades.
- The poems, romaji, translations, and attributions are real DOM text in `index.html` (`.poemCard`, with the Japanese set vertically via `writing-mode`). They only fade in visually, and screen readers can reach them at any time.
- Focus rings pair crimson with cream (`--focusOutline`, `--focusRing`), so one of the two shows on any scene.
- State is never shown by colour alone: the poem now playing also stands higher than the others.

## Roadmap

Built:
- **Version 1, No. 17 (Opus 5.5):** the karuta hall and soundscape, the match with its characters, and the Tatsuta River.
- **Version 2, No. 77 (Opus 5.6):** the match at dusk, with its own drawings of the reader and the player, and the divided rapids. Poems now have one module each, with buttons and links to pick one. The renderer gained a glow, automatic quality, and shadows that redraw only when needed.

Next: a poem by the next model.

## Visual verification

Point checks at `npm run dev` or `npm run preview`.

- **Screenshots:** headless Edge (`msedge --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader --screenshot=...`) renders the scene. On a Raspberry Pi, use `chromium` with `--use-angle=gles` to draw on its real GPU. For an exact moment, screenshot the dev server with `?t=<seconds>`; the page opens paused there, so the capture can't drift. The minimum window width crops narrow `--window-size` captures.
- **Motion, audio, and phone layouts:** drive the browser over the DevTools protocol instead. Launch it with `--remote-debugging-port`, then use `Emulation.setDeviceMetricsOverride` with `mobile: true`, and `Runtime.evaluate` with `userGesture: true` for clicks.
- **After a deploy:** click the poem buttons on the live site with real mouse events (`Input.dispatchMouseEvent`). `element.click()` works even when something covers the element, so it misses anything hidden under Netlify's badge.
- **An earlier poem must not change:** capture the same `?t=` moments before and after, and compare the pixels. Replace `Math.random` with a seeded version first (`Page.addScriptToEvaluateOnNewDocument`), because the card paper's fibres and the camera shake use it.
- **Resizing:** change the window size during an insert shot too, then check that the next 3D shot still has its ink lines and the console has no WebGL errors.
- **Timing under software rendering:** SwiftShader renders slower than 60 fps, and the 0.1 s frame cap then makes the scene clock run slower than wall time. Real-time probes therefore show cues later than their scene times. Check order and counts there, not absolute times.
