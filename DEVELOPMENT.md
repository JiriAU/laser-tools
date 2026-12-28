# Working on Laser Tools

For people who change the code. How to use the app is in [README.md](README.md).

## Run it

Needs Node 22.12 or newer (built and tested on Node 26).

```
npm install
npm run dev        start the app with live reload
npm test           run the unit tests
npm run typecheck  check types
npm run smoke      build, start the app and check it end to end (in a profile of its own; your settings are not touched)
                   (on Linux without a screen: xvfb-run -a npm run smoke)
npm run dist       build the installer and portable exe into dist/
npm run release    publish what is in dist/ as a GitHub Release (see below)
npm run notices    write THIRD-PARTY-NOTICES.txt again, after adding, removing or updating a library
```

If `npm run dev` reports "Electron uninstall", the Electron runtime was not downloaded during install. Run `node node_modules/electron/install.js` once.

To check a packed build end to end: `node scripts/smoke-check.mjs "dist/win-unpacked/Laser Tools.exe"`.

To try an update for real: `node scripts/update-check.mjs`. It builds two throwaway versions under another name ("Laser Tools Update Test"), installs the older one for the current user into a temporary folder, lets it update itself from a small server on this computer, and uninstalls it again. The real app, its settings and GitHub are not involved. It takes several minutes.

## Releasing a version

Installed copies update themselves from the Releases of this repository. A version reaches them only when it is published there.

1. Write the notes for the version in `CHANGELOG.md`, under a heading `## <version>`. They are shown to users inside the app, so keep them short and about what changed for them.
2. Set the version in `package.json`, commit, and get the commit onto `main` on GitHub.
3. `npm run dist` builds the files and notes which commit they were built from.
4. `npm run release -- --dry-run` says what would be published, or lists what is in the way.
5. `npm run release` publishes: it uploads the installer, its `.blockmap`, `latest.yml` and the portable exe as a draft, checks the upload, and then makes the release public under the tag `v<version>`.

Things to know:

- `npm run dist` never uploads anything. It refuses to build while `THIRD-PARTY-NOTICES.txt` does not match the libraries installed: run `npm run notices` and commit the file. The installed app carries it next to `LICENSE.txt`.
- The installer is not code signed. The app trusts an update because it comes from this repository over HTTPS with the checksum in `latest.yml`.
- The portable exe cannot update itself; it offers the download page.
- Versions before 0.5.0 have no updater and must be replaced by hand once.
- Leave old releases on GitHub: the updater downloads only the parts of the installer that changed, and falls back to the whole file when the older release is gone.
- The app was called Engraving Tools until 0.6.0. The package name, the app id, the data folder, the storage keys and the `format` entry inside a project file keep the old name, so settings and projects carry on. The ending of a project file's name did change, after 0.9.0: see "Projects" below. From 0.7.1 the program file is `Laser Tools.exe` too (`build.win.executableName`); it was `Engraving Tools.exe` before, kept then so that shortcuts and taskbar pins of installed copies went on working. Nobody had a copy installed when it changed.
- The updater writes what it does to `update.log` in the app's data folder (`%APPDATA%\engraving-tools`).

## Speed

`node scripts/speed-check.mjs` (after `npx electron-vite build`; on Linux without a screen, `xvfb-run -a`) starts the built app in a profile of its own and reports how long the start takes, how long each tool takes to open, and how long the window cannot answer while settings are changed in each tool. `--profile` lists the functions that take the time of the start, and `--profile=Stars` (a name in the tool rail) those of opening that tool.

Work that can take more than a frame (about 16 ms) on a large design or photo belongs in the background worker: add a job to `background/jobs.ts` and get its answer in the tool with `useBackground` from `background/client.ts`, which keeps the last answer on show while the next is made and only works on the newest request. Pass large parts that do not change between requests (a photo, a font's file, the colours of a design) through `keep()`, so they are sent to the worker once. Artwork can be thousands of shapes. Code that holds every shape against all the others, or builds a region up by joining one shape at a time to everything so far, takes minutes on such artwork: ask only about what is near (`BoxIndex`, `overlapBox`, `subtractNear`, `uniteNear`, `joinsOf` in `core/shape`), and take many shapes in one step where the answer is the same.

## Code layout

```
src/main, src/preload      Electron shell: window, file dialogs, project files, recent list, presets and data files, updates
src/shared                 the bridge between the two, as types; what the app fetches over the internet and from where (map.ts); the update states and texts
src/renderer/src/core      calculations, no interface code
  geometry/                tumbler profile, machine model, the four mappings, pattern layouts, keep-out zones,
                           size sets (sizeSet.ts: one design moved to another tumbler)
  bezier/                  curve warping and the seam clipper
  qr/                      QR codes: encoding and merged vector outlines
  kerf/                    the kerf test piece
  shape/                   growing, shrinking and joining shapes (the only code that uses Clipper), boxes in a grid for finding the shapes near a place, curve fitting, cut outlines, inlays, stencils, artwork on a keep-out zone
  text/                    fonts and text as outlines (the only code that uses fontkit), straight and arc lines, lists of names, added fonts
  monogram/                circle, interlocking and split monograms, and frames for them
  tags/                    signs, tags and patches: shapes, the list, one tag, sheets, saved designs
  stands/                  bases, feet and easels for flat signs, with slots for the kerf
  box/                     boxes, drawers and lanterns: finger-jointed panels (joints.ts), lids, drawers, lantern walls, parts on sheets
  dividers/                slotted divider grids for a room inside a crate, box or drawer, tabs and wall slots
  hinge/                   living hinges: staggered cuts for a bend, test strips, hinges kept as bending well
  frame/                   picture frames in layers: window, rebate layers, back with a keyhole, turn buttons
  gears/                   involute gears and racks, centre distances, meshing turns, the plate for a train
  sliceform/               slice forms: STL reading, cutting meshes and solids by a plane (mesh.ts), slots, numbers, sheets
  split/                   big signs split into pieces that fit the bed: jigsaw, dovetail and straight joins, backing board, art and marks per piece
  dieline/                 card boxes flat: tuck-end, pillow and gift boxes, cut outlines and score lines, logo space
  namepuzzle/              name puzzles: letters from a font set touching or apart, loose parts joined, board, pocket, finger notches, knobs
  streetmap/               street maps: OpenStreetMap data read from Overpass (osm.ts), a sample town, streets grown by kind and clipped to a shape, the sea worked out from the lines of coast (sea.ts), and the sheets of a stack with the water cut out
  nest/                    sheet nesting: parts read from drawings (cut lines even-odd), true-shape packing on a grid with free runs per row
  topo/                    topographic maps: terrain tiles (terrain.ts: tiles to fetch, terrarium heights, sampling), contours by marching squares, layers, sample hills
  ornament/                cross-slot ornaments: built-in shapes, half slots to the middle, hanger tab, narrow-wall check, pieces crossed for 3D
  crate/                   stackable crates: finger joints, stacking tabs and pockets, hand holes, slats, a lid; parts packed onto sheets
  puzzle/                  jigsaw cut lines, and a frame or tray for the puzzle
  soundwave/               a recording as loudness per slice, waveforms as bars, an outline or a ring, and the file with text and a QR code
  jig/                     pocket grids for batches of flat items
  materials.ts             measured materials: thickness and kerf
  svg/                     reading, flattening, warping and writing SVG
  raster/                  image warping, photos as greys, tone and sharpening, dots, cropping, and writing PNG
  lineart/                 a photo as vector marks: halftone dots, hatch, crosshatch, a spiral, stipple
  preflight/               the artwork check: duplicates, overlaps, open fills, thin parts, coarse pictures, lines; its quick fix (fix.ts), which repairs a drawing in its own coordinates and leaves the shapes with nothing wrong as the same objects; and the check and the fix of artwork on a tumbler from plain data, as the background worker runs them
  patterns/                patterns for a sheet whose two side edges meet: the eight kinds, and the sheet as shapes or as lines
  genart/                  single generated pieces: mandalas, spirograph curves, mazes, Celtic knots, and the outputs they share
  layered/                 a design split into stacked sheets: frames, alignment holes, spacers, hidden numbers
  starmap/                 the sky for a place and moment: the star list, clock times and time zones, the towns the app knows, the chart
  places/                  places found by an address or a name: a Photon server's answer read, latitude and longitude as text, the likely time zone;
                           the places maps were made of before, and settings from the time the map tools offered a list of towns;
                           the sums of a map made of tiles (tiles.ts), for the map a spot is fine tuned on
  proof/                   proof pictures: where the camera stands, sheets of views, the timing of a clip
  video/                   writing MP4 and WebM files around encoded video
src/renderer/src/tools     one folder per tool
  tapered-tumbler/panels/  one file per section of the side panels
  tapered-tumbler/preview/ the flat and 3D previews; stage.ts is the 3D tumbler apart from the window, shared with proof.ts
  tapered-tumbler/project* what a project file holds for this tool (its own code: it came first)
  <tool>/project.ts        what a project file holds for every other tool (see "Projects" below)
  photo-prep/              photos cropped, adjusted and turned into dots or into line art
  pattern-maker/           seamless patterns for a tumbler or a flat sheet
  generated-art/           mandalas, spirographs, mazes and knots
  cut-outline/             a cut line and hanging hole around artwork
  sheet-nesting/           parts from SVG files packed onto sheets, turned to fit
  inlay-maker/             pocket and plugs for an inlay, adjusted for kerf
  layered-art/             layered art and its 3D stack (Stack3D: sheets on one another, with engraving painted on a face where a sheet has marks)
  stencil-maker/           stencils with bridges for the islands
  monogram-maker/          monograms from initials or a name
  tag-maker/               signs, tags and patches from a list
  stand-maker/             slotted bases, feet and easels for signs
  box-maker/               boxes with lids, drawers and lanterns, in 3D (uses the crate maker's 3D view)
  divider-maker/           divider grids, the room typed in or read from the crate and box makers' settings
  hinge-maker/             living hinges, with the kept hinges (kept.ts, hinges.json)
  frame-maker/             picture frames, front engraving, and a stand handed to the stand maker
  gear-maker/              gear trains, a rack and a plate, meshing picture with a turn slider
  slice-form/              slice forms from shapes made in the tool or STL files, sliced in the background
  sign-splitter/           big signs split into pieces, each piece saved as its own file
  dieline-maker/           packaging dielines, with a logo fitted into the logo space
  name-puzzle/             name puzzles: board, letters and base as three files
  street-map/              street maps, fetched through the main process (map:fetch, cached in userData/map-cache), one sheet or a stack, in 3D (layered art's Stack3D)
  topo-map/                topographic maps, heights fetched through the main process, the stack in 3D (layered art's Stack3D)
  ornament-maker/          cross-slot ornaments from built-in shapes or artwork, in 3D (the crate maker's Crate3D)
  crate-maker/             stackable crates, and the crates in 3D
  puzzle-maker/            jigsaw puzzles over a picture
  sound-wave/              sound wave art: reading and playing a recording, picking the part to use
  star-map/                star maps
  jig-layout/              jigs for batches of flat items
  kerf-gauge/              the kerf test and fit gauge
src/renderer/src/background the background worker: drawings that take a while (star map, pattern, inlay, layered art, stencil) and the tumbler's artwork check and its quick fix are worked out there, off the window's thread
src/renderer/src/ui        shared controls, the menu, the dialog, the side panel and the flat preview
src/renderer/src/app       menu bar, projects, settings window, updates window, panel layout, the tool list, and what tools share (units, materials, fonts, the search for a place)
tests/                     unit tests for everything under core, for project files (every tool's, in toolProject.test.ts) and for updates
scripts/                   the smoke check, the speed check, the release command, the update trial, and scripts that make the app icon, the test font, the star map's star list and the third-party notices
```

To add a tool, create a folder under `src/renderer/src/tools/` and add an entry to `src/renderer/src/app/toolRegistry.ts`, with its component as `toolPart(() => import('../tools/…'), 'NameOfTool')`: a tool's code is then read only when the tool is first opened (or in the background, once the window is quiet after the start), so that each tool added does not slow down the start. Do not import a tool's component, or code only it uses, from `app/` directly, or that code is read at the start again. Lay its settings out with `ToolPanel` and `PanelSection` from `app/Panels.tsx`. Give the entry a `project`, as `lazyProject(() => import('../tools/…/project'), 'nameOfProject')`, which lets the File menu save and open its work (see "Projects" below), and a `settings` component for its part of the Settings window.

### Projects

A project file ends in `.ltproj` (`PROJECT_EXTENSION` in `src/shared/api.ts`). Until 0.9.0 it ended in `.etproj`, from the app's first name: those endings are listed in `OLD_PROJECT_EXTENSIONS`, the Open dialog offers them too, and Save writes such a file back under the name it has. Only a file that is new (Save as, a first save) gets today's ending, through `newProjectName`. What is inside the file did not change with the ending: it still says `"format": "engraving-tools-project"`, so every version reads the files of every other.

Every tool has a project of its own, and `app/project.ts` keeps one open project for each: its file name, where it is, and whether it has changes. The File menu's New, Save and Save as work on the tool on screen. Open reads the file first, finds the tool it names (`tool` in the file), asks about that tool's unsaved work, and shows the tool. Closing asks about every tool whose project has a file and changes. A tool's project code is loaded like its component, when it is first wanted (`lazyProject`), and its project is followed for changes from the first time the tool is shown.

A tool describes its project in `tools/<tool>/project.ts` with `settingsProject` from `app/toolProject.ts`:

- `store` and `blank`: the tool's settings store and the settings it starts with. A project holds every key of `blank` except those named in `view` (which tab is up, an exploded view), which stay with the app.
- `choices`: for every setting that is one of a few words, the words it may be, as an object. The compiler refuses the file when a word is missing or one too many, so a setting added to a store cannot be forgotten here. A file is read with `conform`: whatever is missing or of the wrong kind is taken from `blank`, so a file from another version or one edited by hand never leaves a tool with a setting it cannot work with. `special` is for a setting `conform` cannot know how to read (a list that starts empty, words inside a nested setting).
- `pieces`: what belongs to the job besides the settings, each under a name of its own in the file. A file opened in the tool is a `filePiece` (or a `drawingPiece` from `app/drawing.ts` for an SVG drawing): the project carries the file's bytes as they were opened, and opening the project reads them again with the same function the tool's Open button uses. So the tool's session store keeps a `source` next to what it read from it, and the reading lives in a function of its own that both call. Keep it that way: what a tool makes of a file may change from version to version, the file does not. Something that is not a file gets a `ProjectPiece` written by hand (the heights of a topographic map, the list of parts to nest, bridges moved by hand).
- `toFile`: for a setting that points at something outside the project. `withMaterial` (`app/projectMaterial.ts`) writes a saved material's thickness and kerf next to its id.
- `fromFile`: for a file written by a version of the app that kept something in another way; it changes the saved settings before they are read. The map tools read a town of their former list with it (`withoutPlaceList`); their stores do the same in `merge` for the settings the app keeps, with the store's version left at 1.
- `fonts`: for a tool that sets text, `fontSettings` from `app/projectFont.ts`. The font picker takes a font by itself where none is chosen, and that must not count as a change to the project.

A project must not change by itself after it was opened: a component that tidies a setting when it is shown makes a project that was just opened look changed. The smoke check opens and saves a project in every tool and reports that.

`tests/toolProject.test.ts` loads every tool's project and checks that it starts untouched, comes back from its own file the same, and refuses a damaged file without changing anything. A new tool is covered by it as soon as it is in the registry; add a case of its own when it has a piece.

### Undo and redo

`app/history.ts` keeps, for every tool, the states its project went through. A tool does not report its changes: `app/project.ts` watches each project as it does for the dot that marks unsaved changes, and tells the history whenever the project's key has changed. So anything a project holds can be undone, and a setting added to a tool is covered without a line of code. What a project does not hold (the view, the app's settings) is not touched by undo.

- A project gives its state with `snapshot()` and takes one back with `restore()`. `settingsProject` copies the settings, which are small, and asks each piece for what it holds. A piece answers with `kept(store)`: everything in its session store that is no function, by reference. That is why a file comes back without being read again, and it relies on those stores holding only what was opened and what was set for it, replaced and never changed in place. A store that also held something passing, such as a flag that a file is being read, would have that put back with the rest: keep such things out of it, or write the piece's `snapshot` and `restore` by hand. `filePiece` and `drawingPiece` take the store as `session`.
- The tumbler's project has its own (`tools/tapered-tumbler/project.ts`): the loaded files go back through `putBack`, which reads the pixels of their pictures again when those went with the files, so its `restore` may be a promise.
- A step is not a store update. Changes within 60 ms of each other are one step, whatever they change (opening artwork also fits the logo to it). The same values changed again within 700 ms are one step too: typing, dragging, a held arrow key. "The same values" is told from the keys, which are JSON: the parts that differ between the state before the step and the new one. A project whose key is not JSON gets a step for every change.
- A setting that a tool changes by itself would be a step nobody made, and undo could never get past it: taken back, the tool would make it again. The one case is a font picker that takes a font where none is chosen. Such a project says with `same` that the two keys stand for the same project (`fontSettings` in `app/projectFont.ts`), and the history asks it. Do not add another setting that sets itself from an effect.
- Ctrl+Z belongs to a field of text while one has the keyboard (`typesText` in `app/Shell.tsx`). A number field is none: it keeps what is typed to itself until it is left, so it is left first, and the number it then takes is the step that is undone.
- `tests/history.test.ts` covers the steps; `tests/toolProject.test.ts` takes every tool's project, changes it and puts it back.

### The quick fix of the artwork check

`core/preflight/fix.ts` repairs what the check finds, with the check's own functions (`findDuplicates`, `backgroundAmong`, `overlapPlaces`, `thinPlaces` in `preflight.ts`), so that the two cannot come to disagree about what is wrong. The rules it keeps:

- A shape with nothing wrong stays the same object in the repaired drawing, and the drawing stays in its own coordinates: the fix measures through the matrix the artwork is placed with and writes back through its inverse. Only what was repaired is redrawn.
- A repaired shape is written as curves fitted with `regionToCurves(region, tolerance, true)`. The third argument is the exact fit, for geometry that is checked again afterwards: the ordinary fit may bend a long side by a few hundredths of a millimetre, which is nothing for a cut line and enough to make a widened hairline thin again. Later passes of the widening look at each shape as the curves it will be written as (`settle`), for the same reason.
- Thin parts are widened in up to three passes, never into a shape of another colour, and shapes of one colour that a widening reaches are joined. After the fix the check must find nothing the fix repairs: `tests/artworkFix.test.ts` holds it to that, and a second fix of a fixed drawing must give the drawing back unchanged.
- It runs in the background worker (job `artworkFix`, `fixOnTumbler` in `onTumbler.ts`), from the same plain data as the check.

The tumbler's artwork store keeps the drawing as it was opened next to the repaired one (`repair` on a loaded file), and the file's bytes are never changed. A project saves those bytes with the repaired drawing beside them as an SVG (`fixed` on an artwork entry, written with `serializeDoc`): this is the one place where a project holds something made from a file, because the fix depends on the tumbler and the laser's line at the time it was pressed and must not change by itself when the project is opened.

### The map to fine tune a place on

The three map tools share `app/PlaceSearch.tsx`, and with it the map of the place (`app/PlaceMap.tsx`): the standard tiles of OpenStreetMap under a mark that stays in the middle. Dragging the map moves the spot; the tool's latitude and longitude are set once, when the map is let go, so a drag is one step of undo. A tool hands the search `onMove` to get the map, and `area`, the outlines of what it will draw in metres east and north of the spot (`outlineOnGround` for the street map, `groundBox` and `groundCircle` in `core/places/tiles.ts`). They are laid on the map with the same degrees-per-metre the tools fetch with, so the line lies where the map will.

The tiles come through the main process like all map data (`fetchMap`, request kind `tile`, the address in `src/shared/map.ts`). What the tile usage policy of the OpenStreetMap Foundation (operations.osmfoundation.org/policies/tiles) asks, and where it is kept:

- The app names itself when it asks (the User-Agent in `fetchMap`), and sends no Referer.
- The credit is on the map, in its corner, always (`data-map-credit`).
- A tile is kept on disk for a month (`map-cache/tiles`, cleared of older ones once a run) and in memory while the app runs (`app/mapTiles.ts`), so the same tile is not asked for twice.
- Only what is on screen is fetched, six tiles at a time, and a tile that left the view before its turn is not fetched at all. Nothing is fetched ahead, and there must never be a way to download an area.
- The map is shown only after the user found or picked a place, or asked for it (`app/placeMapStore.ts`): the app starts with it hidden every time, and "Hide the map" keeps it hidden.
- A tile the server did not give is not asked for again for twenty seconds, so dragging the map does not hammer a server that is down or that turns the app away.

The policy also recommends that the address of the tiles can be changed without an update of the app. It cannot: the address is the one constant `TILE_URL`. When the map is ever served from somewhere else, that is the place.

`tests/placeMap.test.ts` covers the sums and the request; the smoke check drags and zooms the map on tiles it puts into the cache itself, so it asks nobody.
