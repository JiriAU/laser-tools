# Laser Tools

A desktop app with helper tools for laser engraving and cutting. The first tool corrects artwork for tapered tumblers on a rotary, and can repeat a job for every name in a list. The others prepare photos, make patterns and generated art, cut outlines, inlays, layered art, stencils, monograms, signs and tags, stands, stackable crates, puzzles, sound wave art and star maps, lay out jigs, and measure the kerf of a material.

## Get the app

The app is for Windows. Download it from the [latest release](https://github.com/JiriAU/laser-tools/releases/latest):

- **Laser-Tools-Setup-…exe** installs the app. This is the one to pick: it keeps itself up to date.
- **Laser-Tools-…-portable.exe** runs without installing, for example from a USB stick. It cannot update itself.

Windows may say it does not know the app ("Windows protected your PC"), because the installer is not signed. Choose **More info**, then **Run anyway**.

## Updates

The installed app looks for a newer version when it starts. When there is one, a small marker appears at the top right. Click it to see what changed, then choose **Download** and, when that is done, **Restart now**. Nothing is downloaded or installed until you say so, and your settings and projects stay as they are.

- **Help > Check for updates** looks straight away.
- The check at start can be switched off under **File > Settings**.
- What changed in each version is listed in [What is new](CHANGELOG.md).
- Before version 0.6.0 the app was called Engraving Tools. Updating from an older version keeps your settings, projects and shortcuts.

## The window

Along the top is the menu bar, with the name of the project that is open in the tool on screen in the middle. A dot in front of the name means it has changes that are not saved.

- **File**: New project (Ctrl+N), Open project (Ctrl+O), the projects opened or saved last, Save project (Ctrl+S), Save project as (Ctrl+Shift+S), Settings (Ctrl+,) and Exit.
- **Edit**: Undo (Ctrl+Z) and Redo (Ctrl+Y, or Ctrl+Shift+Z). The two arrows beside the menus do the same. See "Undo and redo" below.
- **View**: show or hide the left panel (Ctrl+1) and the right panel (Ctrl+2), Open a tool (Ctrl+K), every tool by group, and Reset panel layout.
- **Help**: Check for updates, and About, with the version.

### The tool bar

The tools are down the left, in groups: Tumbler, Artwork, Maps, Cut and build, and Workshop. Click a group's heading to fold it away; it stays folded the next time. When the bar holds more than fits, it fades at the end that has more, with an arrow to scroll by.

- **Ctrl+K** opens a tool by typing: a few letters of its name or of what it does, then Enter.
- **Right-click a tool** to pin it to the top of the bar, or to hide it from the bar.
- **File > Settings** lists every tool, to show or hide it and to pin it, and puts the bar back as it was. A hidden tool is still in the View menu and found with Ctrl+K.

### Projects

A project is one job in one tool, saved as a single `.ltproj` file. Every tool has projects of its own. New, Save and Save as in the File menu work on the tool that is on screen, and the name in the menu bar is that tool's project.

A project holds what you set in the tool and the files you opened in it, as they were: the artwork, a photo, a recording, a 3D model, the parts to nest, the streets or heights that were fetched for a map. So it opens on its own, even when the original file has moved or there is no internet. The file is readable JSON.

- **Open project works from any tool.** The file says which tool it belongs to, and the app shows that tool.
- **Projects from before still open.** Until version 0.9.0 a project file ended in `.etproj`, from when the app was called Engraving Tools. Such a file opens as it always did, and Save writes it back where it is, under the name it has. Save as gives it the new ending.
- **Each tool keeps its own project open.** Going to another tool closes nothing: come back and the project is as you left it.
- **Asked before work is lost.** Opening or starting a project asks first when that tool's work has changes. Closing the window asks about every tool whose project has a file and changes that are not in it yet. Work that was never saved to a file is not asked about when closing: as before, the app remembers each tool's settings for the next start, but not the files that were opened in it.
- **What stays with the app.** The settings in File > Settings, which view or tab was showing, and the lists the tools share: saved materials, added fonts, saved tag designs and tumbler presets. A project names the material and the font it uses. For a material it also keeps the thickness and kerf, so the job cuts the same where the material is no longer in the list. A font has to be installed on the computer the project is opened on, or added again; the tool says so when it is not found.
- **Tools that work from another tool.** A pattern made "for the tumbler" follows the tumbler set in the tumbler tool. Its project notes which tumbler that was and tells you when it is opened with another one set. Dividers made for the crate or the box of those tools are saved with the size that room had, as if it was typed in.

### Undo and redo

Undo takes back the last change to the project of the tool on screen, and Redo makes it again: a setting, a file that was opened or taken away, a part added to the nesting list, a bridge placed by hand, the streets that were fetched for a map, the quick fix of the artwork check. Whatever a project holds can be undone; what stays with the app (File > Settings, the panels, which view is showing, the saved materials and designs) is not part of it.

- **Each tool has its own steps**, a hundred at most. Undo in one tool changes nothing in another, and the steps are still there when you come back to a tool.
- **One step is one change as you made it.** A text that is typed, a value that is dragged or stepped with the arrow keys is one step, not one for every letter. What follows by itself from a change, such as the height of a logo that keeps the shape of the artwork you opened, goes back with it.
- **A file comes back as it was opened**, with what was set for it, even when the file on disk has changed or gone since.
- **While you type in a field of text**, Ctrl+Z is the field's own and takes back what was typed there. In a number field it undoes in the project: a number you have typed and not yet confirmed is taken first, and that is the step that goes back.
- **New project and Open project start again**: there is no way back into the project that was open before, which is why they ask first when it has changes. The steps are not saved with a project and do not outlast the app.

### Settings

Settings belong to the app, not to a project: opening, saving or starting a project leaves them as they are. They are the units, whether sizes are diameters or circumferences, the drawing program, the image resolution, which way the rim points, the mirror setting, the rotary's support span and the smallest line the laser draws. The ones needed while working are in the panels as well; Settings has them all in one place, with a button to restore the defaults. At the end, Updates has the switch for checking when the app starts and a button to check now.

### Panels

The settings of a tool are in two panels beside the preview. Each one can be:

- made wider or narrower by dragging its inner edge;
- hidden with the button at that end of the bar above the preview, with Ctrl+1 or Ctrl+2, from the View menu, by double-clicking its edge, or by dragging the edge most of the way to the side of the window;
- pulled back by clicking the narrow strip it leaves, or by dragging that strip out.

Every section of a panel folds away with a click on its heading. The app remembers the panel widths, which panels are hidden and which sections are folded.

## Tapered tumbler tool

A rotary turns a canvas distance into rotation using one fixed diameter. On a tapered tumbler the real diameter changes along the length, so uncorrected artwork comes out narrower toward the small end. The tool pre-distorts the artwork so it engraves true.

The preview is in the middle. The left panel holds what is set up, the right panel the files that go in and come out.

Left panel:

- **Tumbler**: enter rim diameter, base diameter and height, or build the shape from sections (for example a straight body with a tapered base). Save shapes you reuse as presets.
- **Keep-out zones** (folded away at first): the parts of the tumbler that artwork must stay out of, such as a handle. See "Keep-out zones" below.
- **Design**: pick one of three modes.
  - **Logo**: a graphic at a given size and distance from the rim. Its shape is kept exact.
  - **Pattern wrap**: one shape or several, repeated over the tumbler. Every copy is corrected on its own, so it keeps its true size and shape wherever it sits. See below.
  - **Continuous wrap**: one drawing all the way round that joins seamlessly at the back. Shapes stay correct; their size follows the diameter.
- **Rotary**: chuck or roller, and the tilt. For a chuck the app shows the diameter to type into xTool Studio: the largest diameter of the tumbler, which the saved file is made for.
  On rollers, "Check it with a test band" saves a band to engrave on masking tape: one or two lines a little longer than one turn, each with a ruler at its start and a pointer at its end. The number the pointer lands on gives the real diameter. A square and a circle on the band show any stretch.

Right panel:

- **Artwork**: open an SVG, PNG or JPG. It is fitted to the artwork size given under Design. Convert text to outlines first. A pattern takes any number of files, one shape each.
  "Make a QR code" makes the artwork instead: a link, some text or Wi-Fi details as a QR code, placed like a logo. Touching squares are merged into single shapes. By default the background is engraved and the squares stay coated, which suits dark coatings that engrave light. The panel warns when the squares get too small to engrave cleanly or the code reaches too far round the tumbler to scan. What the code says is not kept in the settings; a project saved with a code holds the finished code as its artwork.
- **Names in bulk** (folded away at first): the same job once per name from a list. See "Names in bulk" below.
- **Other tumbler sizes** (under Export): the same job once per saved tumbler. See "Other tumbler sizes" below.
- **Design template** (folded away at first): save a blank file at the artwork size, with guides, to draw in. For a pattern it is the size of one shape.
- **Artwork check** (folded away at first): looks through the artwork for what will not engrave the way it looks. Its heading shows how many warnings there are. See "Artwork check" below.
- **Export**: save the distorted SVG or PNG. "At the laser" lists what to set on the machine and the size the file should have after importing; if the size differs, the import scale is wrong.
  When the artwork holds a photo, "Photos" chooses between keeping its greys and saving it as dots. The dots are made when the file is saved, after the photo is warped, on the pixels of the file. See "Photo prep" below.
- **Proof picture** (folded away at first): the tumbler as the preview shows it, saved as a picture, a sheet of four views or a short clip. See "Proof picture" below.

A dimension that cannot be right is reported in the section it was entered in, in that section's heading, and in the preview.

### Pattern wrap

The pattern is set up under Design and its shapes are opened under Artwork.

- **Wrap**: how far around the tumbler the pattern goes, centred on the front. 360° is a full wrap; 180° covers the front half, spaced like the front of a full wrap with twice the shapes.
- **Layouts**: Grid, Brick (every other row moved sideways), Half-drop (every other column moved down), Scatter (random but evenly spread) and Spiral.
- **Narrower rows** (Grid, Brick): keep the same number of shapes in every row, or keep the spacing and use fewer shapes where the tumbler is narrower.
- **Spacing**: with "Keep shapes apart" on, no two shapes come closer than the minimum gap. A layout then holds no more shapes than fit with that gap, and a shape gets less of its random changes where they would bring it too close to a neighbour. The room is counted by each shape's bounding box, so for shapes meant to interlock, switch it off. Scatter always keeps the gap.
- **Randomness**: sliders for position, rotation, size and a share of shapes left out; type a number for an exact value. The seed fixes the result: the same seed always gives the same pattern, and Reshuffle picks another.
- **Several shapes**: each file has its own size next to the others, and the shapes take turns in order, by row or at random.
- **The back seam**: a shape that crosses it is cut in two, and the halves meet once the tumbler has turned. "Leave a gap" drops those shapes, which is safer on a roller rotary. Grid and Brick put the seam in a gap whenever the shapes are narrow enough.

The file for the laser is always as wide as the part of the tumbler the pattern covers (one turn for a full wrap) and one band tall. With "Keep shapes apart" off, the Design section warns when shapes overlap, since those areas would be engraved twice.

Without artwork the app shows a test grid, or for a pattern a test shape. Engrave that first: it settles the rim direction and mirror setting for your machine, and its squares and circles show whether the correction is right.

The envelope frame, under "Distort it in Illustrator instead" at the end of Export, is the distorted outline for Illustrator's Object > Envelope Distort > Make with Top Object, for when you would rather distort there.

The 3D preview draws the tumbler with a wall a few millimetres thick. That is for looks only; the calculation uses the outside surface. The tumbler colour and the graphics colour above the preview are for looks too: set them to your coating and to what the engraving leaves behind. They are saved with the project. Images keep their own colours.

### Keep-out zones

A handle, a maker's logo plate, a weld seam: parts of the tumbler nothing should be engraved on. Each is a zone under "Keep-out zones" in the left panel. "Handle", "Logo plate" and "Weld seam" add one with sizes to start from.

- **Where it is**: the middle of the zone in degrees from the front (to the right is positive, 180° is the back), its width measured around the tumbler, how far below the rim it starts and how far down it runs. The width is a length, so on a tapered tumbler the zone takes up more of the turn where the tumbler is narrower.
- **In the previews**: zones are marked in red on the tumbler, and in the picture of the laser file where they lie in it. They are never in the saved file, and never in a proof picture.
- **Pattern wrap**: a shape whose place is in a zone is left out, and the Design section says how many were. A shape that the random settings would push into a zone gets less of them. With "Keep shapes apart" on, and always for Scatter, the shapes keep the minimum gap from a zone too; Scatter still finds room for the number asked for where it can.
- **Logo and Continuous wrap**: nothing is cut away. The app warns when the artwork runs into a zone, and names it. A picture counts by its whole frame.
- **A handle and the turn**: something that sticks out stops the tumbler turning all the way on the rotary. Give the turn the handle allows, and the app warns when the design needs more. The turn a design needs is its width in the file; for a pattern, from its first shape to its last.
- **Saved with the tumbler**: zones are part of the tumbler, so a preset saves them, and so does the project.

Zones are rectangles on the surface. A zone of another shape is covered by a rectangle around it, or by two.

### Names in bulk

Personalised cups are the same job repeated with one word changed. Under Names in bulk, in the right panel, switch on "Add a name from a list" and type, paste or load the names, one per line. Every name is set in the font you pick, placed on the artwork area, and distorted like any other artwork. Export then saves one file per name into a folder you choose, each file named after its name. Every file has the same size and the same tumbler and rotary settings.

- **Artwork behind the name**: whatever is open under Artwork (a frame, a logo) is in every file, with the name on top. With no artwork, the files hold the name only.
- **Fonts**: the fonts installed on the computer are listed, and "Add a font file" takes a .ttf, .otf, .ttc, .woff or .woff2 file. Added fonts are kept in `fonts.json` in the app's user data folder, so a job opens again later without the file. Kerning, ligatures and the joining forms of script fonts are applied.
- **Welded letters**: the outlines of a name are merged into one clean shape. In script fonts each letter runs into the next, and without this some laser software leaves the overlaps unengraved.
- **Size**: the letter height is the height of a capital letter on the tumbler. Names wider than the widest allowed are either shrunk to fit or keep their height and run wider; the section says which names are affected and how small the smallest letters get.
- **Second line**: a line under every name (a date, a title), or one for a single name, written after a `|` or a tab on that name's line. Two spreadsheet columns paste in that way. A .csv file loads the same way: first column the name, second column its second line.
- **Position**: the name sits in the middle of the artwork area; "Move right" and "Move down" shift it.
- **Checks**: the preview shows any name from the list, with a shortcut to the longest. The section warns about letters the font has no shape for, and names that reach outside the artwork area.

The list and the font choice are saved with the project; the outlines are made again from them. Text is straight for now, not on an arc. Names go on a logo or a continuous wrap, not on a pattern wrap.

### Other tumbler sizes

The same design for a whole range of cups (say a 20, 30 and 40 oz) in one go. Save each tumbler under Tumbler first (the save button beside "Saved tumblers"). Then, under Export, tick the tumblers in "Other tumbler sizes", choose how the design changes size, and save: you choose a folder, and every tumbler gets its own file, corrected for its own taper and named after it (`badge 30 oz.svg`).

- **Same size**: the design is the same number of millimetres on every cup, at the same distance from the rim.
- **Same share of the height**: the design and its distance from the rim grow and shrink with the height of the cup, so it sits the same way on each.
- **Same share of the way round**: the design covers the same part of the way round on every cup, and keeps its place on it.

A logo, a continuous wrap and a pattern wrap all work; with names in bulk, the name in the preview is used. A cup the design does not fit is left out and the section says why. The rotary diameter and tilt to type in differ from cup to cup and are written in each file's description.

### Artwork check

A drawing program and a laser read a drawing differently. The check goes through the artwork that is open, at the size it is engraved, and lists what will not come out the way it looks. Each finding says why it matters and what to do in the drawing program. Nothing is changed in the artwork unless you press Quick fix, and nothing stops you saving: the Export section only says how many warnings there are.

- **The same shape twice**: a shape that lies exactly on another, filled on filled or line on line. It looks like one and burns twice.
- **Filled shapes that overlap**: a laser engraves every filled shape, whatever its colour and whatever lies on top, so the crossing burns twice, or in some laser programs not at all. A white shape drawn on a black one to make a hole is found this way. Each crossing is marked.
- **A filled rectangle behind everything**: many programs save a white page with the drawing. The laser would engrave all of it.
- **Filled shapes that are not closed**: the gap between the two ends is marked.
- **Parts thinner than the laser's line**: measured on the tumbler. A logo and the shapes of a pattern keep their size, but a continuous wrap is smaller toward the narrow end, and a pattern's shapes can be made smaller by its random size. A neck between two wider parts, a long thin tongue and a shape too small on its own count; the point of a sharp corner does not, as every corner thins to nothing. In a continuous wrap the two side edges of the artwork meet on the tumbler, so a part that the seam cuts is measured whole.
- **Pictures with too few pixels**: a picture under 150 pixels to the inch at its engraved size, or under half the image resolution of the file if that is lower.
- **Lines**: a note, not a warning. A laser follows a line once along its middle, as a thin scored line; the width it is drawn at is not engraved. For a line of that width, turn it into an outline in the drawing program first.
- **In the preview**: the warnings are marked in the flat preview, on the artwork and where it lands in the laser file. A place too small to see has a ring around it. Click a finding to see only its places.
- **After a change**: the check is worked out in the background, so the window never waits for it. Artwork of thousands of shapes takes a second or more to look through: until then the list is greyed and says it is checking again, and the marks come back in the preview when it is done.
- **Quick fix**: one press repairs what can be repaired without asking you anything. Extra copies of a shape and the rectangle behind the design are taken out. Open filled shapes are closed. Filled shapes that lie on each other are parted the way the drawing looks: every shape keeps what is seen of it, shapes of one colour become one shape, and a white shape, which a laser cannot engrave as white, cuts its place out of what lies under it and goes. Thin parts are widened to a little over the laser's line, at the size they have on the tumbler. Lines are left as they are drawn, and a picture with too few pixels needs a better picture. Shapes with nothing wrong are not touched. Artwork of a thousand shapes takes a second or two, worked out in the background.
- **Undo the fix, Try again**: the file you opened is never changed, on disk or in the app: "Undo the fix" brings the artwork back as it was opened. When something is found again later, after the tumbler or the size of the design has changed, "Try again" repairs that too. A project saves the file as it was opened with the repaired drawing beside it, so the fix can still be undone after the project is opened again.
- **The laser's line**: "Smallest line the laser draws" is the width of the laser's spot, 0.1 mm to begin with. xTool gives 0.08 by 0.06 mm for the S1's 20 W module and 0.08 by 0.10 mm for the 40 W. It is a setting of the app, also in the Settings window.

What the reader had to skip or change when it opened the file (live text, masks, gradients) is listed here too, under "From reading the file".

How a laser program treats overlaps and lines is described as laser programs do in general. It was not checked against xTool Studio with a file. Look at the preview after a quick fix: colours that lay on each other as shades of one picture are engraved as separate shapes side by side, as they would have been without it.

### Proof picture

A picture of the tumbler with the design on it, to send to a customer before engraving or to use in a listing. It is drawn from the same model as the "On tumbler" preview, in the colours chosen there, at the size asked for; the size of the window plays no part.

- **Picture**: a PNG from where you turned the tumbler to in the preview, up to 4000 pixels on its longer side, square, upright, wide or tall. The whole tumbler is brought in with a little room around it. Switch that off to keep the zoom of the preview, for a close look at one part.
- **Four views**: front, right, back and left side by side on one sheet, seen from the height the preview is looked at from. A customer's name and a note can stand under them, with the sizes of the tumbler and the design and the flat design itself.
- **Clip**: the tumbler turning once, in 4 to 12 seconds, as an MP4 (plays anywhere) or a WebM. Every frame is drawn in its turn and given its time in the clip, so the turn is even on a slow computer too, and the last frame leads back into the first, so the clip can loop.
- **Background**: white, dark, a colour of your own, or see-through, to put the tumbler on a photo or a coloured page. A clip cannot be see-through.

The preview keeps the place it is looked at from when you go to the flat view and back. The picture is a drawing of the tumbler, not a photo: it has no lid, no table and no shadows.

## Photo prep

A coating is either burned away or left, with nothing in between, so a photo is engraved as dots: many where it is dark, few where it is light. This tool crops a photo, sets its tone and turns it into dots, for the tumbler tool or as a PNG for flat work. It can also draw the photo as line art: dots, lines or a spiral as shapes in an SVG.

- **Crop and size**: the Crop view shows the whole photo with a frame around the part that is kept. Drag the frame to move it and its handles to change it, or hold it to a shape such as a square. Give the width the photo is engraved at; the height follows.
- **Lines per cm**: the photo gets one row of pixels for each engraved line. The same number has to be set in the laser program, or it scales the picture and the dots smear into greys.
- **Tone**: black point, white point, brightness, contrast and sharpening, and "Auto levels", which stretches the photo's own darkest and lightest greys to black and white. Sharpening is done at the engraved size, so its edges are a line or two wide.
- **Negative**: on a dark coating the engraved dots are the light ones, so the light parts of the photo are engraved. Switch it off for materials the laser darkens.
- **Dots**: Floyd–Steinberg, Jarvis, Stucki and Atkinson pass what a dot could not show on to the pixels beside it, each a little differently. Ordered draws a regular woven pattern. Halftone draws round dots in rows, as in a newspaper, at a spacing and angle you choose; fine halftones are laid on the pixels exactly, so no bands appear. "Greys, no dots" keeps the greys for a material that takes them.
- **The preview**: Result shows the photo as it will burn, in the colours set for the tumbler preview or in black on white. A large photo is shown whole by averaging its dots, so its tones are true. Close up shows every dot.
- **Use on the tumbler**: the adjusted photo, still as greys, becomes the artwork of the tumbler tool, along with the choice of dots and the lines per cm. The tumbler tool warps it first and makes the dots when it saves, because dots that are warped afterwards smear.
- **Save a PNG for flat work**: black and white pixels only, written exactly as they were made, with the size in millimetres stored in the file.

In xTool Studio, set the same lines per cm, choose the bitmap mode Grayscale, and do not scale or turn the picture. Studio has no setting that leaves a picture alone (its bitmap modes are Grayscale and six kinds of dots of its own); in Grayscale a black pixel gets full power and a white one none, which is what a picture of dots needs. Whether it then burns the dots one for one has not been checked on the machine yet: engrave a small piece first.

### Line art

The same photo, with the same crop and tone, drawn as marks instead of pixels: choose "Line art" under "Dots or lines". The marks are shapes in an SVG, so they stay sharp at any size and the tumbler tool warps them as it does any drawing. Every mark is a filled shape, since a laser engraves filled shapes; a line whose thickness changes is one closed outline.

- **Halftone dots**: round dots in rows, small where little is engraved and large where much is. The area of a dot follows the photo. Set the spacing, the angle of the rows and how much of the spacing the largest dot takes.
- **Hatch lines**: lines side by side that swell where much is engraved and stop where nothing is.
- **Crosshatch**: lines in one direction for the light greys, a second direction across them for darker ones, then a third and a fourth. Where lines cross they are joined into one shape, so nothing is engraved twice.
- **Spiral**: one line that winds outwards from the middle and swells where much is engraved. It fills the circle that fits in the picture and is never broken; "Go on into the corners" fills the whole picture, with the outer turns cut by its edge.
- **Stipple**: dots of one size, close together where much is engraved and far apart where little is, spread evenly without lining up. "Pattern number" scatters them another way.
- **The laser's line**: no mark is thinner than a tenth over "Smallest line the laser draws" (in Settings, 0.1 mm to begin with). Dots that would be smaller are left out and lines stop, so the lightest parts stay clear; only the spiral stays whole, at that thinnest width.
- **How much there is**: the tool counts the marks and the curves in the file, and says what share of the area is engraved. More than 30,000 dots are not made: halftone asks for a wider spacing, and stipple makes 30,000 and says the dark parts come out too light. A file with tens of thousands of curves is slow to warp and may be slow to open in a laser program.
- **Use on the tumbler**: the line art becomes the artwork of the tumbler tool as a logo of the size it was made for, so its marks keep their thickness. Made smaller there, the thinnest marks get thinner than the laser draws, and the artwork check says so.
- **Save as SVG**: at the size the photo is engraved at. Scaling it in another program changes how thick its marks are.

How xTool Studio copes with a file of many thousands of small shapes has not been tried: open one of each kind there before relying on it.

## Pattern maker

Patterns that go right round a tumbler without a visible seam. Each is made for one sheet, a rectangle as wide as one turn of the tumbler, and what leaves the sheet at its right edge carries on at its left edge, so the two ends meet on the tumbler.

- **The patterns**: Honeycomb, Scales, Waves, Chevrons, Contour lines (as on a map), Cells (irregular, like cracked mud or a giraffe's coat), Dots and Guilloche (the woven bands on banknotes and watch dials).
- **Size of the sheet**: "For the tumbler" takes one turn of the tumbler set in the tumbler tool, as wide and as high as a Continuous wrap of it, and follows when the tumbler or its margins change. "Typed in" is any size, for flat work or another program.
- **A whole number fits round**: the size of a cell, scale, wave or zigzag is rounded so that a whole number fits once round, and the tool says how many and how wide each came out. Contour lines, cells and dots have no repeat; they are made on the rolled-up sheet, so they have no seam either.
- **Keep it even down the tumbler**: a wrap is engraved smaller toward the narrow end of a tapered tumbler. With this on, the pattern is drawn larger there by as much, so its lines come out the same thickness, and its dots and rows the same size, all the way down. Honeycomb, scales and cells must still fit round, so their cells get smaller and only their lines are kept even.
- **Sizes**: the size of the shapes, the thickness of the lines, and what each pattern has of its own: the distance between rows, the height of a wave, the lines in a band, round corners. "Variety" makes waves, cells, dots and guilloche less regular. "Pattern number" picks which of the endless irregular patterns is drawn: the same number gives the same pattern again, and "Another one" rolls a new one.
- **Whole cells only**: honeycomb and cells leave out the cells that the top or bottom edge would cut, so the pattern ends in whole cells with an edge of its own. Switched off, the pattern runs to the edges and is cut straight there.
- **Fade**: lines get thinner, or dots smaller, toward the top or the bottom, down to nothing at 100 %.
- **The other way round**: a switch engraves the cells and leaves the walls, or engraves what lies between the lines or around the dots.
- **Shapes to engrave or lines to score**: as shapes, lines have their thickness and are filled, and crossings are joined into one area so nothing burns twice. As lines to score, each line is drawn once along its middle in blue, as thin as the beam, which is much faster; walls between cells are drawn once, not once for each cell.
- **Show the join in the middle**: moves the pattern half a turn in the preview, so the place where the edges meet is in front of you. Nothing in the file changes.
- **Use on the tumbler**: the pattern becomes the artwork of the tumbler tool, as a Continuous wrap stretched to fill one turn exactly.
- **Save as SVG**: at the size of the sheet in millimetres. In another program, place it at exactly that size.

Where the top or bottom edge cuts a line at a flat angle, the long thin point it would leave is taken off, and so is the sliver of a line that only just reaches over the edge; neither could be engraved as drawn. A pattern of more than 20,000 shapes is refused.

On the tumbler the two edges of the sheet meet when the artwork is stretched to the artboard of a Continuous wrap, as "Use on the tumbler" sets it. How well the ends meet on the machine depends on the rotary and on the diameters typed in: the seam test band shows it, and "Seam adjustment" in the tumbler tool adds or removes a little rotation. That has not been tried on a tumbler yet.

## Generated art

Single pieces made from rules and a few settings: mandalas, spirograph curves, mazes and Celtic knots. It sits beside the pattern maker, which makes repeats that wrap round a tumbler; this tool makes one piece at a time. It shares the shape code with the other tools and the repeatable random numbers with the pattern maker.

- **Mandala**: rings of shapes round a centre, from the middle out. Each ring has a shape (petal, leaf, drop, dot, diamond, a thin circle, or a motif of your own from an SVG file, opened or dropped on the picture, with its top pointing out), a number of copies, where it starts and how long it is as shares of the way out, a width, a lean, copies set between those of the ring before, and mirrored pairs. A disc in the middle and a ring round the outside are optional. "Make it" builds the rings from a number, and the same number always gives the same mandala; "Another" tries the next number. Every ring can be changed afterwards.
- **Spirograph**: the line of a pen in a toothed wheel rolling round inside (or outside) a toothed ring. Set the teeth of each, how far out the pen hole is, and copies turned to fall between the loops. The tool says how many times the pen goes round and how many loops it draws before the line meets itself.
- **Maze**: square (in at the top left, out at the bottom right) or round (in from the outside, to the middle), with exactly one way through, dug at random from a seed. The same seed gives the same maze. The way through can be shown as a green guide that is not lasered, for an answer sheet.
- **Knot**: Celtic knotwork as a panel or bent round into a ring. Bands cross on the slant and turn back at the edges, going over and under in turn; where a band goes under, it stops short of the one on top by the gap. The tool says how many separate bands the knot has and how many crossings. For a ring it says how many cells round keep the cells square.
- **Output**: engraved (filled shapes in black), outlined (only the edges, as black lines of a thickness), scored (thin blue lines: edges, or the middle lines of a spirograph or a maze) or cut out (red lines). A mandala that is cut out has to join up; the tool counts the pieces and warns. A maze that is cut out becomes a board with its paths cut away: with one way through there are no loops, so no wall stands loose and the board stays in one piece. Glue it on a second board for a ball maze.

## Cut outline

Open artwork (an SVG) and get a cut line a set distance around it, with a place to hang it from. This is the basis of keyrings, ornaments, earrings and badges. One design at a time.

- **Distance**: the gap between the artwork and the cut line. The line follows fills, and strokes at their drawn width.
- **Smoothing**: bridges gaps and fills inside corners narrower than about twice the value, so the piece has no fragile slots. At 0 the line follows every detail.
- **Openings inside the line**: leave the piece solid, or cut out the gaps inside it, such as the middle of an O.
- **Hanging**: a tab with a hole, a hole only, or nothing. The tab is a round ear that merges into the outline as one shape; its hole just touches the old edge, so it takes no material from around the artwork. A hole only sits inside the outline, and the tool warns when it runs into the artwork. Position is in degrees clockwise from the top.
- **Thin parts**: parts of the piece narrower than a width you set are marked in the preview, because they may not survive cutting.

The saved file holds the artwork as it was, in its own colours, and the cut line in red. xTool Studio puts each colour of an imported file on its own layer, so set the red layer to cut. If the artwork itself uses that red, the tool says so.

Pictures inside the SVG are outlined as their whole rectangle. To follow the shape of a picture, trace it to outlines first.

The cut line is worked out on straight-sided shapes with the Clipper library (curves are cut into pieces within 0.02 mm), then turned back into smooth curves within another 0.02 mm, so the file has a few clean curves rather than thousands of tiny lines.

## Sheet nesting

Cut parts of any shape packed onto as few sheets as possible, one file a sheet. Add SVG files of parts (or try the sample parts), give each part a count, and set the sheet. Every part keeps what is drawn on it (engraving, scoring) as it is moved and turned, in its own colours, so the layers in xTool Studio stay as they were.

- **Parts**: closed lines in a cut colour (red, orange or purple) are the edges of the material, and a cut-out hole is a hole; everything else in the file is laid on top. A drawing with no cut lines is taken as solid. With "Each separate piece in a file is a part" on, a file that holds several parts (a sheet saved earlier, say) is split up, each piece taking what is drawn on it.
- **Sheet**: width and height (an xTool S1's 498 × 319 mm to start), a margin along the edges and the gap between parts.
- **Turns**: never (to keep the grain of wood or a pattern the same way), half way round, by quarters (to start), by eighths, or every 15°. Finer turns pack tighter and take longer.
- **Holes**: small parts go inside the holes cut out of large ones, unless that is switched off.
- The tool says how many sheets it takes, how much of them the parts use, and how full the last sheet is.

The packing works on the true shapes, not their boxes: an L takes the corner of another. Each part, at each turn, is laid on a fine grid (about 0.4 mm on a 498 × 319 sheet), grown by half the gap so that the gap is never less than asked; parts go on largest first, each at the first place from the top where it fits, at the turn that leaves it highest up, on the first sheet with room.

## Inlay maker

Open a design (an SVG) and get the files for a wood inlay: a pocket in the base, and a plug for every colour of the design, each drawn for the kerf of the material it is cut from, so that the cut parts press together.

- **Colours**: every colour of the design is a material of its own. A colour is taken as it is seen from above, so a shape drawn on top of another takes its place out of the one below. A plain rectangle behind everything is taken as the board and left to the base; any colour can be left to the base the same way. Up to 12 colours.
- **Kerf**: pick a material measured with the kerf tool for the base and for each colour, or type a kerf in. The laser's line runs half a kerf outside a plug and half a kerf inside the pocket, so both come out at the size of the design.
- **Corners**: the beam is round, so it cannot cut a sharp inside corner, and a sharp corner on one part would meet a round one on the other. Every corner is rounded to at least half the widest kerf, on both parts. A larger radius can be asked for. Detail finer than that is smoothed away or closed up, and the tool says in which colour.
- **Fit**: 0 makes the parts size for size. A little more makes them tighter for a press fit; less than 0 leaves a gap for glue.
- **Pocket**: cut right through the base, with base and plugs of the same thickness, or engraved to a depth, with the plugs glued in. How deep an engraving goes can only be found by trial.
- **Plugs turned over**: a cut is a little wider at the top than at the bottom. Plugs cut turned over and put in face down slope the same way as the pocket. It is off to begin with; try it on scrap.
- **Piece numbers**: the pieces are numbered through the whole design. The numbers are green guides, or scored onto the plugs. A piece too small for a number gets none.
- **Checks**: plugs and strips of base narrower than a width you set are marked on the finished piece. Pieces of the base that come loose when the pocket is cut, like the middle of an O, are counted so that they are kept and glued back in.

"Save" writes one file for the base and one for each colour into a folder. All are on the same page, so a piece sits where its pocket is; move the pieces closer together in xTool Studio to save material. In every file red is cut. The base's file also holds a green map of where each piece goes, which is not lasered: set the green layer to be ignored.

## Layered art

Open a design (an SVG) and split it into sheets that are cut one a layer and stacked, for shadow boxes and layered mandalas. A 3D view shows the stack, lit from the top left so that every sheet throws a shadow on the one behind; turn it by dragging. Two samples show the two ways of lining up: a mountain scene in a frame, and a flower on pins.

- **Layers**: every colour of the design is a layer, taken as it is seen from above. What is drawn first is at the back. Colours can be put together in one layer, moved to another, or left out. Up to 12 layers. A picture is not split into bands: trace it into colours first.
- **Under the parts in front**: solid (the default) gives every sheet the area of the sheets in front of it as well, so every part sits on material and the stack is glued flat. Open makes a sheet only its own colours and the frame, for a box with spacers where the parts hang on the frame.
- **Lining up**: a frame that every sheet shares (a rectangle round the design, or a circle just wide enough for it), holes through every sheet for pins or dowels, or by eye. Parts of the design that reach the edge of a rectangular frame are joined to it. The back sheet can fill the whole frame. Spacers are frames without a design, cut from the same material and put between the layers for depth. Holes go where every sheet has material, as far apart as there is room, with 1.5 mm of material round each; the tool says when there is room for fewer than asked, or for none.
- **Numbers**: every sheet's number is scored where the next sheet (or spacer) covers it, so it does not show. The front sheet's would show, so it is a green guide that is not lasered. Numbers can also all be guides, or left out.
- **Checks**: every sheet should be one piece. The tool counts the pieces that are not held by the frame (or, without a frame, that are loose) and says which layers they are in. Parts narrower than a width you set are marked in orange in the view from the front.
- **Material**: pick a measured material, or type the thickness in. It sets the 3D view and the depth of the stack. Kerf is not allowed for: a tenth of a millimetre does not show in a stack.

"Save" writes one file a layer, and one for a spacer with how many to cut, into a folder. All are on the same page, so the sheets lie on top of each other in xTool Studio. Red is cut and blue is scored.

## Stencil bridges

Type lettering or open artwork (an SVG) and get a stencil: everything drawn is cut out of the sheet. A part of the sheet that the cut goes all the way around, such as the middle of an O, an A or a B, would fall out. The tool finds these islands and holds each with bridges, thin strips left standing across the cut.

- **Lettering**: one line or several, in any font on the computer or a font file you add. Ordinary fonts work; they do not have to be stencil fonts.
- **Artwork**: fills are cut out, and lines at the width they are drawn. An island inside an island, as in a target, is held through its own ring.
- **Automatic bridges**: each island gets one, two or three bridges, where the cut around it is narrowest and spread round it so that it cannot twist. Where several places are as narrow, the bridge is upright and in the middle, as in stencil lettering. A tiny island gets one.
- **By hand**: in the picture, click a cut-out to put a bridge straight across it there, drag a bridge to move it, and click a bridge to take it away. A bridge can also stiffen a long cut that has no island. The bridges then stay as they are until the lettering or artwork changes, and follow it when only its size changes. "Place them automatically again" starts over.
- **Width**: one width for all bridges, as a rule at least the thickness of the material. With a material measured by the kerf tool, the strips are drawn wider by its kerf so that they come out at the width asked for.
- **Sheet**: an edge with rounded corners a set distance around the design, to cut the stencil out by, or none.
- **Checks**: an island that is not held is marked in red and the save section says so. Islands that hang by a single bridge are counted. Narrow necks and long narrow tongues of material between cut-outs are marked in orange; the points of sharp corners are not, as every one thins to nothing.

The saved file holds red cut lines only. It serves as well as a mask for paint, sandblasting or etching cream.

## Monogram maker

Type initials or a name and get a monogram as artwork to engrave, in one of three styles, with a frame around it if you like.

- **Circle**: one to four letters stretched to fill a circle: evenly from left to right, and up and down so that the top and bottom of every letter lie on the circle. By custom the surname goes in the middle of three, and the middle letter can be made wider. Any font works; bold capitals bend best, thin and script fonts least well.
- **Interlocking**: two to four letters, each laid over part of the one before and standing a step lower or higher. Where letters cross they are woven (they take turns to pass over each other, with a clear line beside the one on top), stacked (each in front of the one before) or joined into one shape.
- **Split**: a large letter cut in two with a name across the gap, between two lines or without. The name can have a font of its own and sit above or below the middle.
- **Frame**: a ring, a double ring, a ring of dots or a wreath, drawn to fit around the monogram, or a frame of your own from an SVG file, which keeps its colours.
- **Fonts**: the app brings none of its own. It uses the fonts on the computer and font files you add, as the other lettering tools do. For things you sell, check that the font's licence allows it.

The saved file holds filled black shapes, with the letters as outlines, so the font is not needed to open it. It can be opened as artwork in the other tools.

## Signs, tags and patches

A shape with text, a border and holes, made once or filled from a list: name tags, pet tags, numbered labels, signs and patches. The left panel holds the design, the right panel the list, the sheet and the save button. The preview shows one tag or a whole sheet.

- **Shape**: rectangle, rounded rectangle, circle, oval, shield, bone, or your own outline from an SVG file. "Cut the tags out of a sheet" draws the edge and the holes in red for cutting; switched off, the edge is a green guide for blanks that are already cut.
- **Border and holes**: a scored line or an engraved band a set distance in from the edge. Holes at the top, at both top corners, at the sides or in all four corners. Text keeps clear of them.
- **Text**: up to three lines in a font you pick. `{name}`, `{second}` and `{number}` in a line are filled from the list. A line runs straight, or round the top or the bottom of the tag for round tags. A line that is too long for where it sits is shrunk to fit, and the check says how small the smallest letters get.
- **QR code and logo**: a code on every tag, with the same placeholders in what it holds, so every item can link to its own page. A logo from an SVG file. Each has a size and a place, and the text keeps to the room that is left.
- **List**: one tag per line, with a second line and a number after a `|` or a tab, as pasted from spreadsheet columns. A .csv file can have its columns mapped to the three fields. Without a list, "How many" makes that many tags alike with only the number counting up.
- **Sheet**: a sheet of material of any size, or the whole bed. The tags are laid out in rows with a gap; more than fit become more sheets, one file each.
- **Saved designs**: keep a design under a name and start from it later. Designs are kept in `tag-templates.json` in the app's user data folder; the list is not part of a design.

Files use black for engraving, blue for a scored border and red for cutting, so xTool Studio puts each on a layer of its own.

## Slot and stand maker

A stand for a flat sign, plaque or photo, drawn for the sign you measured: give its width, height and thickness, and the thickness and kerf of what the stand is cut from. A slot is drawn narrower than the sign by the kerf, so that it comes out as wide as the sign is thick. Fit makes every slot a little looser or tighter.

- **Base**: a flat base with a slot down the middle, for a sign that stands upright. The whole foot of the sign goes in, or only a tongue, which lets the base be shorter than the sign; the sign is then saved as a blank with its tongue. Two or three bases glued on top of each other make the slot deeper.
- **Feet**: two feet that the sign drops into crosswise. The slots can lean back by up to 30°, and sit where the weight of the sign comes down over the middle of the foot.
- **Easel**: two sides joined by a bar with half-lap joints, so nothing is glued. The sign stands on a shelf behind a lip and leans against the back rests, by 5° to 35°. A toe reaches forward far enough that it takes a tilt of 20° to tip the sign over the front.
- **Bought base**: for a base that was bought, such as a lit one for acrylic. Give the length, width and depth of its slot, and the sign is drawn as a blank with a tongue that fits it, shorter than the slot by the play you ask for. A slot that is too narrow or much too wide for the sign is pointed out.
- **From the side**: a picture of the stand with the sign in it, and where the weight of the sign comes down. The check says how far the stand can be tilted forward and backward before it falls, and warns under 15°.
- **Material**: a material measured with the kerf tool brings its thickness and kerf; otherwise type them in.

The saved files hold red cut lines only: the parts of the stand side by side in one file, and the sign with its tongue in a second one, to put the artwork on.

## Crate maker

A stackable crate cut from sheet material: two sides, two ends and a base, joined by finger joints along every edge. Give its length, width and height, measured inside or outside, and the thickness and kerf of the material.

- **Stacking**: tabs on top of the walls go up into pockets under the crate above, so a stack cannot slide apart. The walls stand on each other and carry the weight; the tabs stop just short of the floor above. A lid for the top crate has notches for the tabs. Without tabs, a plate glued under the lid keeps it in place.
- **Joints**: the fingers come out about as wide as you ask, evened out along each edge. Every part is drawn larger by half the kerf, so it comes out at its size, and Fit makes all the joints a little looser or tighter. A material measured with the kerf tool brings its thickness and kerf.
- **Hand holes**: in the ends or in all four walls, as wide and high as you ask, and as far below the top edge. Under about 75 × 25 mm the tool says they are tight for a hand.
- **Slats**: the two sides, or all four walls, as boards with gaps between them. The top board is made higher where it has to hold a hand hole.
- **Sheets**: the parts of as many crates as you need are laid out on sheets the size of the laser bed (an xTool S1, or a size you type), turned where that fits more on a sheet. Each sheet is saved as a file of its own, with red lines to cut.
- **3D**: one crate, crates stacked, or the panels pulled apart to show how they go together. Drag to turn it.

The tool warns when the base is more than 100 times wider than the material is thick, as it can then bow under a heavy load.

To put a crate together, lay the base down, push the two sides onto it from the front and the back, then the ends from the left and the right. Glue the joints; the tabs stay dry.

## Box and drawer maker

Boxes, sets of drawers and lanterns cut from sheet material, joined by finger joints along every edge. Give the length, width and height, measured inside or outside, and the thickness and kerf of the material. Each kind keeps its own size, so switching between them does not lose one.

- **Box**: a base and four walls, open as a tray or with a lid. A lift-off lid is a plate with a smaller one glued under it, which drops inside the walls. A sliding lid runs in grooves made of strips glued inside the walls, a rail under it and a lip over it; the front wall is lower so the lid slides out over it, and the lid has a finger hole to pull it.
- **Drawers**: a carcass open at the front, with up to 8 drawers that slide in one above the other. Play sets the room round each drawer (about 1 mm slides well), and each drawer front has a finger hole. The tool says when the drawers would come out too low for their finger holes.
- **Lantern**: four walls with a pattern cut through them (honeycomb, cells, scales or round holes), a solid frame round each pattern, and a base with a hole for a tea light. The top is open or has a round vent. Small bits of pattern that would fall out are left out, and the tool warns when the bars are thin or there is less than 60 mm above the flame.
- **Joints**: the fingers come out about as wide as you ask, evened out along each edge. Every part is drawn larger by half the kerf, so it comes out at its size, and Fit makes all the joints a little looser or tighter. A material measured with the kerf tool brings its thickness and kerf.
- **Sheets**: the parts of as many as you need are laid out on sheets the size of the laser bed (an xTool S1, or a size you type). Each sheet is saved as a file of its own, with red lines to cut.
- **3D**: the box put together, or its parts pulled apart to show how they go together; drawers slide out to the front. Drag to turn it.

## Divider maker

A grid of dividers that slot into each other crosswise, an egg-crate grid, to sort a crate, a box or a drawer into compartments.

- **The room**: type in the inside of something already made, or take it from the crate set up in the crate maker, or from the box or the drawers set up in the box maker. Taken from there, it follows any change made in that tool.
- **Compartments**: how many along the length and how many across, all equal, or a width for each compartment, the last taking what is left. The view from above shows every compartment with its width.
- **Height**: the dividers stay lower than the room by as much as you ask (3 mm to start with), so that a lid still closes.
- **Slots**: long dividers have their slots open at the top and cross dividers at the bottom, each a little past the middle, so the two meet and both stand on the floor. Every slot is drawn for the kerf, so it comes out as wide as the material; Fit makes them looser or tighter.
- **Ends**: loose, standing inside the walls with a little play, or with a tab on each end that goes through a slot in the wall. The wall slots are saved in a file of their own: each wall's inside in green, to line up with the wall, and the slots in red.
- **Sheets**: the dividers of as many sets as you need are laid out on sheets the size of the laser bed. The 3D view shows the grid put together, or the cross dividers lifted to show how it goes together.

## Living hinge maker

Rows of cuts that let plywood or MDF bend, worked out for the radius and the angle it has to bend round.

- **The bend**: give the inside radius and the angle. The part that bends is made as long as the arc along the middle of the material, (radius + half the thickness) × the angle in radians, and a picture shows the bend from the side.
- **The panel**: how wide it is across the bend, and how long the flat parts before and after the bend are. The saved file is the whole panel: the hinge cuts in red, to cut first, and the outline in purple, to cut last, so the panel stays put while the cuts are made.
- **Cuts**: staggered straight cuts, every other row shifted half a step. The row spacing, the cut length and the bridge left between two cuts decide how tight it bends. The tool says how far each row has to turn, and warns of strips that burn through, tight bends, and bridges that twist off.
- **Test strips**: five strips with the rows closer and wider apart than the ones chosen, told apart by one to five small holes at one end, to find what bends in your material.
- **Keep what bent well**: keep the cuts that worked with the material and the tightest radius they bent round. Kept hinges for the thickness in use are listed under the cuts, and one click puts them back. They are kept in a file of their own (hinges.json), as the measured materials are.

## Picture frame maker

A frame built from stacked sheets, sized to the photo: a front with a window, layers behind it with a rebate for the glass, the photo and the back, and turn buttons that hold the back in.

- **The photo**: pick a print size (4 × 6, 5 × 7 and 8 × 10 inches, A5, A4, square, Instax mini) or type one in, standing up or on its side.
- **The frame**: square corners, rounded corners, or oval (round for a square photo), as wide round the window as you ask. The window is smaller than the photo by the overlap on each side, to hide its edge; the rebate is larger by the play, to take the glass and the back.
- **Depth**: give the thickness of the glass or acrylic (0 for none) and of the photo, and the tool makes as many rebate layers as it takes to hold them and the back, which is cut from the same material.
- **Hanging**: a keyhole slot in the back for a nail or a screw, or nothing. For a frame that stands, "Make a stand for it" opens the stand maker with the frame's size and thickness filled in.
- **The front**: one or two lines scored round the window, and text engraved in the bottom of the frame in a font of your choice.
- **Files**: the front is a file of its own, with its engraving; the rebate layers, the back and the turn buttons are laid out on sheets the size of the laser bed. The 3D view shows the frame put together or its layers pulled apart.

## Gear maker

Gears with true involute teeth that mesh, and racks, with holes for dowels or bearings, drawn for the kerf.

- **Teeth**: the module sets the size of the teeth (the pitch diameter over the number of teeth; gears that mesh share it), with a pressure angle of 20° as usual or up to 30° for stronger teeth. Backlash leaves play between the teeth of two gears, so wood gears turn freely.
- **A train**: one gear, or up to six that mesh one after the other in a row, each with its own number of teeth. The tool gives each gear's pitch and outside diameter, the distance between the centres, m × (z1 + z2) / 2, and the ratio from the first gear to the last, and warns when a gear has so few teeth that it may catch.
- **Plate**: a plate with holes for the dowels at the right distances, the holes a little smaller than the gears' so the dowels sit tight in the plate and the gears turn on them.
- **Rack**: a straight rack that meshes with the first gear, as many teeth long as you ask.
- **Meshing**: the picture shows the gears in their places with the plate behind; the Turn slider turns them, to see them mesh. Every part is drawn larger by half the kerf, so the teeth come out at their size.

## Slice form

A 3D shape cut into flat slices in two directions that slot into each other crosswise, into a model that looks solid.

- **The shape**: a sphere, an egg, a heart or a ring made in the tool, or a model read from an STL file (as 3D printing sites and programs save), standing up or lying on its back. Give its largest size.
- **Slices**: how many across the model (the A slices) and how many from front to back (the b slices). Where two cross, the A slice has a slot from the top down to the middle and the b slice one from the bottom up, so the b slices go on from above. Slots are drawn for the kerf, and Fit makes them looser or tighter.
- **Numbers**: each slice is numbered with scored figures (A1 is the leftmost, b1 the frontmost), so the model can be put together.
- **Checks**: the tool warns when a slice falls into separate pieces (glue each into its place), when slices are very narrow, and when a model's surface has holes.
- **Sheets and 3D**: the slices are laid out on sheets the size of the laser bed, and the 3D view shows the model put together or with the b slices lifted. Slicing is done in the background, so a large model does not hold up the window.

## Big sign splitter

A sign larger than the laser bed, split into pieces that each fit the bed and join back into the whole sign.

- **The design**: open an SVG (its artwork and any pictures in it), and give the width it should have on the sign.
- **Board**: a rectangle round the design (with room round it and rounded corners if wanted), or the design's own outline.
- **Joins**: jigsaw knobs, dovetails, or straight joins. Straight joins hold best with a backing board: its joins are set off by half a piece from the front's, so the backing bridges every join. Columns and rows can be given, or left at as few as fit the bed. Joins are drawn for the kerf, and Fit makes them looser or tighter.
- **Pieces**: each piece is saved as its own file, "sign piece 01 of 04.svg" and so on, with the artwork and pictures cut to that piece (engrave), its outline (cut), and scored marks across the joins to line the pieces up. Pieces are not turned in the files. The preview numbers the pieces as the files do.

## Packaging dielines

Card boxes drawn flat, sized to what goes in, with red lines to cut and blue lines to score for the folds.

- **Tuck end**: four walls glued at a tab, a lid at each end whose tuck slides in over two dust flaps, and a thumb notch to open the top. Reverse tuck puts the top lid on the back and the bottom lid on the front (the usual box); straight tuck puts both on the back. The tuck's length can be given, or left to fit the box.
- **Pillow**: two curved walls whose ends fold in along curved scores, closed without glue but for the one tab. Give its width, length and depth in the middle; the depth is about what it comes out at, as card bends its own way.
- **Gift box**: a tray and a lid that fits over it with a little room, each with corner tabs glued inside the short walls. It keeps its own size.
- **Card**: sizes are inside sizes, and each fold takes up about the card's thickness, so the walls are drawn larger by it.
- **Logo**: a space on the front (on the lid of a gift box) is shown in green. Open an SVG logo and it is fitted into the space and saved to engrave with the box.
- **Check and save**: each piece is checked against the bed, and saved as a file of its own: "tuck box.svg", "pillow box.svg", or "gift box base.svg" and "gift box lid.svg".

## Name puzzle

A child's name as chunky letter pieces that drop into a board, with a base glued underneath.

- **The name**: type it and choose a font from the computer (a bold, rounded one lasts best), and the height of the capitals. The letters touch, running a little into each other so the name reads as one shape (where two overlap, the later letter is whole), or stand apart with board between.
- **Loose parts**: a part of a letter that stands on its own, such as the dot of an i, is joined to the letter by a bar, or left out.
- **Board**: a rectangle round the name, or a shape that follows it. Finger notches in the board under each letter, or a knob's place marked on each letter, let small hands lift the letters out.
- **Fit**: the pocket and the letters are drawn for the kerf, with room round each letter so it goes back in easily.
- **Checks**: the tool warns about letters thinner than 4 mm in places, letters cut in two by their neighbour, and a board that does not fit the bed.
- **Files**: "Emma board.svg" (the pocket cut first, the outline last), "Emma letters.svg" and "Emma base.svg" (with the letters engraved to match them to, if wanted). Glue the board on the base with the middles of letters such as O and A in their places.

## Cross-slot ornaments

A shape cut twice, each with a half slot down its middle, that slot together at right angles into a 3D ornament.

- **Shape**: a tree, a star, a bauble or a heart, or artwork of your own from an SVG file (cut on its outline or a set distance round it, and engraved on both pieces if wanted), at the height you give.
- **Slots**: the first piece is slotted from the top down to the middle of the shape, the second from the bottom up to it. The slots are as wide as the material plus the fit, drawn for the kerf. The tool warns where the shape is too narrow beside a slot, and says whether the ornament stands on its own or should hang.
- **Hanger**: a round tab with a hole on top of the second piece, to hang it by.
- **3D**: the two pieces crossed, as they go together.
- **Save**: one file with the pair, or several pairs across the bed.

## Puzzle maker

Jigsaw cut lines for a puzzle of any size and number of pieces, over a picture or on their own, with a frame or tray as a second file.

- **Picture**: a photo (JPG, PNG and the like) or a drawing from an SVG file is engraved first, and the pieces are cut through it. A photo fills the puzzle and runs a millimetre over its edge; a drawing is fitted inside. One button gives the puzzle the shape of the picture. Without a picture the file holds the cut lines only, for a board that already has its picture.
- **Pieces**: ask for a number of pieces, and columns and rows are chosen so that the pieces are as near to square as the puzzle allows, or set columns and rows yourself.
- **Style**: classic knobs, chunky knobs that are larger and rounder for a few big pieces, or waves without knobs for pieces that lie side by side. Knobs are sized by the shorter side of a piece, and differ a little from edge to edge in where they sit, how they lean and which way they point. Variety sets how much.
- **Cut number**: all the differences come from this one number, so the same number gives the same puzzle again. "Another cut" picks a new one.
- **Every line once**: an edge two pieces share is drawn once, as part of a long line that runs across the whole puzzle, so nothing is cut twice.
- **Order of cutting**: lines across in red, lines down in orange and the edge in purple, each on a layer of its own. Cut in that order, no piece is free before its last cut, so none shifts. xTool Studio plans the order inside a layer itself and does not follow the order of a file, so choose to process by layer there and put the three layers in that order. Switched off, every line is red.
- **Kerf**: every piece comes out smaller by the kerf, which cannot be drawn away when a line is cut once. The tool warns when pieces are under 12 mm or the necks of the knobs come out thinner than 1.5 mm.
- **Frame or tray**: a frame around the puzzle, or a frame and the board to glue under it, in a second file. The opening is drawn for the kerf, so the puzzle has the room around it that you ask for.

## Sound wave art

A recording as a waveform to engrave or cut out: a voice message, a song, a baby's first word. Open a sound file, pick the part to use, and the tool draws how loud it is, slice by slice, as vector shapes.

- **Recording**: MP3, WAV, M4A, OGG or FLAC, opened or dropped on the window. The app reads it with the sound support that is built into it, so nothing is sent anywhere. Files over 80 MB or recordings over 20 minutes are refused: cut the part you want with a sound editor first. "Try a made-up sample" draws a few made-up words to try the tool with.
- **Part to use**: drag across the strip of the whole recording to mark a part, drag either end of the mark to move it, or type the times. Play plays the marked part.
- **Bars**: a row of bars, each the loudest moment of its slice of the sound. Set the number of bars, the size, how much of its room each bar takes (the rest is the gap) and round or square ends. Bars grow up and down from a middle line, or up from a base line.
- **Outline**: one smooth shape through the same points, mirrored or standing on a base line. The curve never swings past its points, so it cannot cross the middle line.
- **Ring**: bars standing round a circle, outward or both ways from a circle halfway. The first bar is at the top and the sound runs clockwise.
- **Quiet parts**: speech is mostly quiet with a few loud moments, and would draw as a few tall bars in a row of stubs. This raises the quiet parts toward the loud ones. Silence is still drawn as tall as "Shortest", so it shows.
- **Engraved or cut out**: engraved, every bar is a filled black shape. Cut out, the waveform becomes one red cut line; loose bars would fall out, so a strip (a band for a ring) joins them into one piece. The tool warns when bars or gaps are thinner than the laser's smallest line for engraving, or, for cutting, when bars are under 1 mm, gaps under 0.5 mm or the strip under 1.5 mm. Those three are starting figures for 3 mm wood and acrylic, not measured.
- **Text and QR code**: a line of text under the waveform in a font you pick, and a QR code beside it, under it, or in the middle of a ring (made smaller when it does not fit). Put the recording online first and paste its link; the code only points to it. Try the code with a phone before engraving.

The saved SVG holds black shapes to engrave and, when cut out, one red line. Text and code stay engraved, so they can be moved apart from a cut piece in xTool Studio.

## Finding a place for a map

The three map tools (Topographic map, Star map and Street map) each start with a search box. Type an address, a town or a landmark and press Search or Enter: the likeliest place is taken straight away, and the others that were found are listed under it to pick instead. A latitude and longitude pasted from a map site, such as -33.8568, 151.2153, is taken as it is, without asking anybody. Under the search are the name, the latitude and the longitude of the place, which can be typed or corrected by hand. The tools offer no list of towns.

- Search sends what you typed to the Photon search server that komoot runs on OpenStreetMap data, and only when Search or Enter is pressed, never while typing. Its operators allow occasional searches and do not promise that it is there; when it cannot be reached, give a latitude and longitude or pick a place used before.
- **Used before**: a place a map was made of is kept, and the three tools share the list, so a place a street map was made of can be picked for a star map. A place goes on the list when the streets or the heights are fetched for it, or when a star map of it is saved, not when it is only found. The newest twelve are kept, the cross beside the list takes the place shown off it, and the list belongs to the app, not to a project.
- Each answer is kept on the computer for a month, so the same search is not sent twice.
- **Fine tune on a map**: when a place was found, typed as a latitude and longitude or picked from those used before, a map of it comes up under the search, with a mark in the middle for the spot. Drag the map until the mark is exactly where the middle of your map should be; the latitude and longitude follow when you let go. The two buttons zoom, and so does the mouse wheel once the map was clicked; the arrow keys move it, and a double click puts the mark where you clicked. Zooming never moves the spot. Edit > Undo takes a move back.
  - The orange line on it is what the tool will make: the outline of the street map at the area you set, or the land the topographic map shows. Change the area or the shape and the line follows.
  - **Larger** opens the same map in a window of its own, with room to look round.
  - **Hide the map** puts it away, and it then stays away when places are found, until "Fine tune on a map" asks for it again.
  - The map is the standard map of OpenStreetMap, fetched from its tile server over the internet while the map is shown, and only then: the app shows no map before a place was found or the map was asked for. The pictures are kept on the computer for a month. It says "© OpenStreetMap contributors" in its corner. Without the internet the map stays empty and says so; the latitude and longitude can still be typed.
- For an address typed with its house number, the address itself is listed first, before the shops and offices the server knows at it.
- A place that was found has a name, which can be changed. It goes into the names and titles of the files, and on the star map into the line for the place.
- The star map also needs the time zone of the place. A country with one time zone gives it; elsewhere the zone of the nearest town the app knows is taken, and the tool asks you to check it.

## Topographic map

The landscape of a place as contour layers to cut and stack: each layer is the land above a height, the lowest a full base.

- **The place**: search for an address or a name, pick a place used before or give a latitude and longitude (see above), and how much land the map shows across. "Fetch the heights" fetches elevation tiles over the internet from Terrain Tiles on AWS, open data gathered from SRTM, GMTED2010 and national surveys; the tiles are kept on the computer. "Try sample hills" works offline.
- **Size and layers**: a rectangle or a circle, its size, and the number of layers (the base included). The layers are spread evenly between the area's lowest and highest ground, or between heights you give. Smoothing calms small bumps, and islands and lakes smaller than a set area are left out.
- **What it says**: the heights, the metres each layer stands for, the scale, and how many times steeper the stack is than the land at that scale (each layer's height is the material thickness, so thick sheets and many layers make steep hills).
- **Files**: one SVG a layer, "topo layer 01 of 10.svg" up, with the outline of the layer above scored on it to glue by, and the layer's number scored where the next layer hides it. The 3D view shows the stack before cutting.
- **Credit**: the elevation sources ask for credit (such as "data courtesy of the U.S. Geological Survey"); every file carries it.

## Star map

The night sky over a place at a moment, as a round chart to engrave: the night of a wedding, a birth, a first meeting.

- **When and where**: search for an address or a name, pick a place used before, or type a latitude, a longitude and a time zone (see above). A new chart starts at a town in the computer's own time zone. The date and time are on the clocks of the place; summer time comes from the computer's own time-zone tables. Nothing is looked up online unless you search for a place.
- **Stars**: every star down to the faintest magnitude set (5 at first; 6.5, all the eye sees on a dark night, at most), as dots sized by brightness between the smallest and the largest size. A star whose dot would touch the ring is left out.
- **Projection**: "True shapes" keeps every constellation its own shape and draws those near the horizon larger. "Even heights" keeps the distance from the middle in step with the height in the sky, so the edge is not enlarged, but shapes there are drawn wider along the edge than they are.
- **Lines and names**: constellation lines stop a little short of each star. Constellation names and the names of the brightest stars (brighter than magnitude 1.5) go where they fit, and lines and stars make room round them. N, E, S and W go round the edge: as on any chart of the sky seen from below, east is on the left.
- **Text**: a title, the place and the date and time under the chart, in a font you pick.
- **The stars or the sky**: "The stars" engraves the stars, lines and lettering on bare material. "The sky" engraves everything else and leaves the stars, lines and lettering bare, for a black sky.
- **Cut out**: a circle round the chart (the tool warns that text under it would be cut off) or a rectangle with round corners round the chart and its text.

The sky is worked out in the app: sidereal time and the slow turn of the sky over the years (precession) by the methods in Jean Meeus's *Astronomical Algorithms*. Checked against PyEphem, an astronomy library, for 300 stars at five places between 1850 and 2100, every star was within half a minute of arc of where PyEphem puts it: about a hundredth of a millimetre on a 200 mm chart. The chart leaves out the moon and the planets, the bending of light near the horizon, and the stars' own slow drift, which shows only centuries from now.

Star data: the HYG database v4.0 by David Nash (astronexus.com), CC BY-SA 4.0, and constellation lines from ConstellationLines by Marc van der Sluys (doi:10.5281/zenodo.10401591), CC BY 4.0. `src/renderer/src/core/starmap/sky.json` is a shortened copy of the two (stars to magnitude 6.5, three numbers a star), under CC BY-SA 4.0 as HYG asks. `node scripts/make-star-data.mjs hygdata_v40.csv.gz ConstellationLines.csv` makes it again from the downloaded files. The tool and every saved file give the credit.

## Street map

The streets of a place from OpenStreetMap, main roads wider than side streets, in a circle, a rectangle, a heart or an outline of your own, for coasters, frames and tumblers.

- **The place**: search for an address or a name, pick a place used before or give a latitude and longitude (see above), and how far the map reaches on the ground. "Fetch the streets" asks OpenStreetMap's public Overpass server over the internet, and only when the button is pressed. Each answer is kept on the computer for a month, so the same place is not fetched twice. Without the internet, try the sample town, or open map data saved from Overpass (JSON with geometry).
- **Shape and size**: circle, rectangle, heart, or a closed outline from an SVG file, its width, a border ring engraved round the edge, and whether to cut the shape out.
- **Streets**: a line width for each kind of street, from motorways down to paths (0 leaves a kind out), rivers and railways; the sea, lakes and wide rivers, and parks and woods, as filled areas in greys of their own, so they can be engraved lighter. Either the streets are engraved, or they stand and the ground round them is engraved.
- **Sheets**: one sheet with everything engraved on it, or a stack. A stack is a whole sheet underneath, in the colour the water is to have, and on it the land with the streets, with the sea, lakes and rivers cut out of it so that the sheet below shows through. A third sheet for the parks can lie between the two; the parks are then cut out of the land as well, and that sheet shows through them. Where a street crosses water, or a park that is cut out, the sheet stays under it as a bridge of the width you give (0 cuts streets away with what they cross; streets in tunnels are never bridges). Islands, ponds and parks smaller than the smallest piece are left out. With a border, the ring round the edge holds the land together; what still comes loose is glued on its place, which is scored on the sheet below.
- **From above or in 3D**: the picture shows the map flat, or as it will lie on the table: the sheets of a stack on one another, or the single sheet, with the engraving on the face. Drag to turn it, scroll to come closer. The thickness of the sheets is asked for this picture only.
- **Save**: one SVG file, or hand it to the tumbler tool as a design. A stack is saved as one file a sheet, numbered from the one underneath up: holes in red to cut first, outlines in purple to cut last, and in blue the scored lines that show where the next sheet lies. Drawing a large map is done in the background.
- **The sea**: OpenStreetMap draws the coast as lines, not the sea as an area; the app works the sea out from them. Map data fetched with an earlier version of the app has no coast in it, so fetch a place by the sea again.
- **Licence**: OpenStreetMap data is under the Open Database Licence. Every file says "© OpenStreetMap contributors"; when selling maps, say it where they are shown too.

## Jig layout

For flat items made in batches, such as coasters, tags and keyrings. Give the bed size and the item (a circle, a rectangle or a drawn SVG outline), and the tool fits a grid of pockets on the bed. The bed defaults to the xTool S1's working area: 498 × 319 mm with the 40 W module, 498 × 330 mm with the 20 W module (from xTool's S1 user guide).

It saves three files, each the size of the bed:

- **Jig and positions in one file**: red pockets to cut, green outlines that mark where each item lies. Cut the pockets, then place the designs on the green outlines in xTool Studio and set the green layer to be ignored. xTool Studio puts each colour on its own layer.
- **The jig only**: the pockets, with their numbers scored between them.
- **The artwork template**: the bed with every position marked, for drawing the artwork in a drawing program.

Pockets are drawn larger than the item by the clearance. Pick the jig's material, measured with the kerf tool, and they are also drawn smaller by its kerf so they come out the intended size. That holds for a drawn outline too: draw the item itself, and the pocket is grown around it.

## Kerf test and fit gauge

A laser burns away a thin strip of material, the kerf, so a cut slot comes out wider than it was drawn. This tool measures the kerf for a material so that other cutting tools can draw joints that fit.

1. Enter the material and its measured thickness, and save the test piece. It is a plate with a row of slots along the top (X) and another down the side (Y), each slot a little narrower than the one before, and a loose tab. Red lines are cut; blue numbers are scored.
2. Cut it, push the tab edge-on into the slots, and pick the slot that fits snugly in each row. The app shows the kerf across and along the sheet, which can differ when the beam is not round.
3. Save it. Materials are kept in `materials.json` in the app's user data folder, next to the tumbler presets.

## Licence

Laser Tools is free software under the [GNU General Public License, version 3](LICENSE). You may use it, also for paid work, change it and share it. A changed version that is shared must stay under the same licence, with its source. The star data has licences of its own, listed under Star map, and the licences of the libraries the app is built on come with it in THIRD-PARTY-NOTICES.txt.

## For developers

How to run the app from the source code, how the code is laid out and how a version is released: see [DEVELOPMENT.md](DEVELOPMENT.md).
