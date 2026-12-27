import { AudioLines, Baby, Boxes, Cog, Contrast, CupSoda, Flower, Globe, Grid3x3, Hexagon, Layers, LayoutGrid, LocateFixed, Map as MapIcon, Mountain, Package, PackageOpen, Presentation, Proportions, Puzzle, Ruler, Scissors, Shapes, Sparkles, Spline, SprayCan, SquaresSubtract, SquareUser, Stamp, Tags, TreePine } from 'lucide-react'
import { type ToolDefinition, type ToolGroup, lazyProject, toolPart } from './tool'

export type { ToolDefinition, ToolGroup } from './tool'

/** The groups of the tool bar, in their order. */
export const TOOL_GROUPS: ToolGroup[] = [
  { id: 'tumbler', name: 'Tumbler' },
  { id: 'artwork', name: 'Artwork' },
  { id: 'cut', name: 'Cut and build' },
  { id: 'workshop', name: 'Workshop' }
]

/**
 * Every tool in the app, group by group in the order of the tool bar. To add one, create a folder
 * under tools/ and add an entry here; the tool bar, the menus and the Settings window pick it up.
 */
export const TOOLS: ToolDefinition[] = [
  {
    id: 'tapered-tumbler',
    group: 'tumbler',
    name: 'Tapered tumbler',
    short: 'Tumbler',
    description: 'Correct artwork for engraving on tapered tumblers with a rotary.',
    icon: CupSoda,
    component: toolPart(() => import('../tools/tapered-tumbler/TaperedTumblerTool'), 'TaperedTumblerTool'),
    project: lazyProject(() => import('../tools/tapered-tumbler/project'), 'tumblerProject'),
    settings: toolPart(() => import('../tools/tapered-tumbler/AppSettings'), 'TumblerAppSettings')
  },
  {
    id: 'pattern-maker',
    group: 'tumbler',
    name: 'Pattern maker',
    short: 'Pattern',
    description: 'Honeycomb, scales, waves and other patterns that go right round a tumbler without a visible seam.',
    icon: Hexagon,
    component: toolPart(() => import('../tools/pattern-maker/PatternMakerTool'), 'PatternMakerTool'),
    project: lazyProject(() => import('../tools/pattern-maker/project'), 'patternProject')
  },
  {
    id: 'photo-prep',
    group: 'artwork',
    name: 'Photo prep',
    short: 'Photo',
    description: 'Crop a photo, set its tone and turn it into dots, or into line art of dots, lines or a spiral, for the tumbler or for flat work.',
    icon: Contrast,
    component: toolPart(() => import('../tools/photo-prep/PhotoPrepTool'), 'PhotoPrepTool'),
    project: lazyProject(() => import('../tools/photo-prep/project'), 'photoProject')
  },
  {
    id: 'generated-art',
    group: 'artwork',
    name: 'Generated art',
    short: 'Art',
    description: 'Mandalas, spirograph curves, mazes and Celtic knots from a few settings, as single pieces to engrave, score or cut.',
    icon: Flower,
    component: toolPart(() => import('../tools/generated-art/GeneratedArtTool'), 'GeneratedArtTool'),
    project: lazyProject(() => import('../tools/generated-art/project'), 'generatedArtProject')
  },
  {
    id: 'monogram-maker',
    group: 'artwork',
    name: 'Monogram maker',
    short: 'Monogram',
    description: 'Initials shaped into a circle, interlocking letters, or a large letter split by a name, with a ring or wreath around.',
    icon: Stamp,
    component: toolPart(() => import('../tools/monogram-maker/MonogramMakerTool'), 'MonogramMakerTool'),
    project: lazyProject(() => import('../tools/monogram-maker/project'), 'monogramProject')
  },
  {
    id: 'sound-wave',
    group: 'artwork',
    name: 'Sound wave art',
    short: 'Wave',
    description: 'A recording as a waveform to engrave or cut: bars, an outline or a ring, with a line of text and a QR code that plays it.',
    icon: AudioLines,
    component: toolPart(() => import('../tools/sound-wave/SoundWaveTool'), 'SoundWaveTool'),
    project: lazyProject(() => import('../tools/sound-wave/project'), 'soundWaveProject')
  },
  {
    id: 'star-map',
    group: 'artwork',
    name: 'Star map',
    short: 'Stars',
    description: 'The night sky over a place at a date and time, as a round chart with constellation lines and lines of text, to engrave.',
    icon: Sparkles,
    component: toolPart(() => import('../tools/star-map/StarMapTool'), 'StarMapTool'),
    project: lazyProject(() => import('../tools/star-map/project'), 'starMapProject')
  },
  {
    id: 'street-map',
    group: 'artwork',
    name: 'Street map',
    short: 'Streets',
    description: 'The streets of a place from OpenStreetMap, main roads wider, in a circle, heart or an outline of your own, for coasters, frames and tumblers.',
    icon: MapIcon,
    component: toolPart(() => import('../tools/street-map/StreetMapTool'), 'StreetMapTool'),
    project: lazyProject(() => import('../tools/street-map/project'), 'streetMapProject')
  },
  {
    id: 'cut-outline',
    group: 'cut',
    name: 'Cut outline',
    short: 'Outline',
    description: 'A cut line a set distance around any artwork, with a hole or tab to hang it from.',
    icon: Scissors,
    component: toolPart(() => import('../tools/cut-outline/CutOutlineTool'), 'CutOutlineTool'),
    project: lazyProject(() => import('../tools/cut-outline/project'), 'cutOutlineProject')
  },
  {
    id: 'sheet-nesting',
    group: 'cut',
    name: 'Sheet nesting',
    short: 'Nesting',
    description: 'Cut parts of any shape from SVG files packed onto as few sheets as possible, turned to fit, each with its engraving.',
    icon: Shapes,
    component: toolPart(() => import('../tools/sheet-nesting/SheetNestingTool'), 'SheetNestingTool'),
    project: lazyProject(() => import('../tools/sheet-nesting/project'), 'nestProject')
  },
  {
    id: 'inlay-maker',
    group: 'cut',
    name: 'Inlay maker',
    short: 'Inlay',
    description: 'A pocket in the base and a plug for every colour of a design, each drawn for its kerf so they press together.',
    icon: SquaresSubtract,
    component: toolPart(() => import('../tools/inlay-maker/InlayMakerTool'), 'InlayMakerTool'),
    project: lazyProject(() => import('../tools/inlay-maker/project'), 'inlayProject')
  },
  {
    id: 'layered-art',
    group: 'cut',
    name: 'Layered art',
    short: 'Layers',
    description: 'A design split into sheets, one a colour, that are cut and stacked, with a shared frame or alignment holes and a 3D view of the stack.',
    icon: Layers,
    component: toolPart(() => import('../tools/layered-art/LayeredArtTool'), 'LayeredArtTool'),
    project: lazyProject(() => import('../tools/layered-art/project'), 'layeredProject')
  },
  {
    id: 'stencil-maker',
    group: 'cut',
    name: 'Stencil bridges',
    short: 'Stencil',
    description: 'A stencil of lettering or artwork, with bridges that keep the middles of letters from falling out.',
    icon: SprayCan,
    component: toolPart(() => import('../tools/stencil-maker/StencilMakerTool'), 'StencilMakerTool'),
    project: lazyProject(() => import('../tools/stencil-maker/project'), 'stencilProject')
  },
  {
    id: 'tag-maker',
    group: 'cut',
    name: 'Signs, tags and patches',
    short: 'Tags',
    description: 'Shapes with text, a border and holes, made one at a time or in bulk from a list, laid out on a sheet.',
    icon: Tags,
    component: toolPart(() => import('../tools/tag-maker/TagMakerTool'), 'TagMakerTool'),
    project: lazyProject(() => import('../tools/tag-maker/project'), 'tagProject')
  },
  {
    id: 'stand-maker',
    group: 'cut',
    name: 'Slot and stand maker',
    short: 'Stand',
    description: 'A slotted base, feet or an easel for a sign, with slots drawn for the thickness and kerf of the material.',
    icon: Presentation,
    component: toolPart(() => import('../tools/stand-maker/StandMakerTool'), 'StandMakerTool'),
    project: lazyProject(() => import('../tools/stand-maker/project'), 'standProject')
  },
  {
    id: 'crate-maker',
    group: 'cut',
    name: 'Crate maker',
    short: 'Crate',
    description: 'A stackable crate with finger joints, hand holes and slats if you like, its parts laid out on sheets to cut.',
    icon: Boxes,
    component: toolPart(() => import('../tools/crate-maker/CrateMakerTool'), 'CrateMakerTool'),
    project: lazyProject(() => import('../tools/crate-maker/project'), 'crateProject')
  },
  {
    id: 'box-maker',
    group: 'cut',
    name: 'Box and drawer maker',
    short: 'Box',
    description: 'Closed boxes with a lift-off or sliding lid, a carcass with drawers that slide, and lanterns with a pattern cut through the walls.',
    icon: Package,
    component: toolPart(() => import('../tools/box-maker/BoxMakerTool'), 'BoxMakerTool'),
    project: lazyProject(() => import('../tools/box-maker/project'), 'boxProject')
  },
  {
    id: 'divider-maker',
    group: 'cut',
    name: 'Divider maker',
    short: 'Dividers',
    description: 'A grid of dividers that slot into each other crosswise, sized to the inside of a crate, box or drawer.',
    icon: Grid3x3,
    component: toolPart(() => import('../tools/divider-maker/DividerMakerTool'), 'DividerMakerTool'),
    project: lazyProject(() => import('../tools/divider-maker/project'), 'dividerProject')
  },
  {
    id: 'hinge-maker',
    group: 'cut',
    name: 'Living hinge maker',
    short: 'Hinge',
    description: 'Cuts that let plywood or MDF bend, worked out for a radius and an angle, with test strips and the hinges that bent well kept.',
    icon: Spline,
    component: toolPart(() => import('../tools/hinge-maker/HingeMakerTool'), 'HingeMakerTool'),
    project: lazyProject(() => import('../tools/hinge-maker/project'), 'hingeProject')
  },
  {
    id: 'frame-maker',
    group: 'cut',
    name: 'Picture frame maker',
    short: 'Frame',
    description: 'A frame of stacked layers with a rebate for the glass, the photo and the back, sized to the photo, with a keyhole to hang it.',
    icon: SquareUser,
    component: toolPart(() => import('../tools/frame-maker/FrameMakerTool'), 'FrameMakerTool'),
    project: lazyProject(() => import('../tools/frame-maker/project'), 'frameProject')
  },
  {
    id: 'gear-maker',
    group: 'cut',
    name: 'Gear maker',
    short: 'Gears',
    description: 'Involute gears and racks that mesh, with holes for dowels and a plate that holds a train of gears at the right distances.',
    icon: Cog,
    component: toolPart(() => import('../tools/gear-maker/GearMakerTool'), 'GearMakerTool'),
    project: lazyProject(() => import('../tools/gear-maker/project'), 'gearProject')
  },
  {
    id: 'slice-form',
    group: 'cut',
    name: 'Slice form',
    short: 'Slices',
    description: 'A 3D shape, made in the tool or read from an STL file, cut into numbered flat slices that slot together crosswise.',
    icon: Globe,
    component: toolPart(() => import('../tools/slice-form/SliceFormTool'), 'SliceFormTool'),
    project: lazyProject(() => import('../tools/slice-form/project'), 'sliceFormProject')
  },
  {
    id: 'sign-splitter',
    group: 'cut',
    name: 'Big sign splitter',
    short: 'Big sign',
    description: 'A design larger than the bed split into pieces with jigsaw, dovetail or straight joins, one file a piece with its part of the artwork.',
    icon: Proportions,
    component: toolPart(() => import('../tools/sign-splitter/SignSplitterTool'), 'SignSplitterTool'),
    project: lazyProject(() => import('../tools/sign-splitter/project'), 'splitterProject')
  },
  {
    id: 'dieline-maker',
    group: 'cut',
    name: 'Packaging dielines',
    short: 'Dielines',
    description: 'Tuck-end, pillow and gift boxes for card, sized to what goes in, with cut and score lines and a space for a logo.',
    icon: PackageOpen,
    component: toolPart(() => import('../tools/dieline-maker/DielineMakerTool'), 'DielineMakerTool'),
    project: lazyProject(() => import('../tools/dieline-maker/project'), 'dielineProject')
  },
  {
    id: 'name-puzzle',
    group: 'cut',
    name: 'Name puzzle',
    short: 'Name puzzle',
    description: "A child's name as letter pieces that drop into a board, with a base underneath and finger notches or knobs.",
    icon: Baby,
    component: toolPart(() => import('../tools/name-puzzle/NamePuzzleTool'), 'NamePuzzleTool'),
    project: lazyProject(() => import('../tools/name-puzzle/project'), 'namePuzzleProject')
  },
  {
    id: 'topo-map',
    group: 'cut',
    name: 'Topographic map',
    short: 'Topo map',
    description: 'The landscape of a place as contour layers to cut and stack, from open elevation data, with the stack in 3D before cutting.',
    icon: Mountain,
    component: toolPart(() => import('../tools/topo-map/TopoMapTool'), 'TopoMapTool'),
    project: lazyProject(() => import('../tools/topo-map/project'), 'topoProject')
  },
  {
    id: 'ornament-maker',
    group: 'cut',
    name: 'Cross-slot ornaments',
    short: 'Ornament',
    description: 'A shape cut twice with half slots that slide together at right angles into a 3D tree, star, bauble or your own artwork.',
    icon: TreePine,
    component: toolPart(() => import('../tools/ornament-maker/OrnamentMakerTool'), 'OrnamentMakerTool'),
    project: lazyProject(() => import('../tools/ornament-maker/project'), 'ornamentProject')
  },
  {
    id: 'puzzle-maker',
    group: 'cut',
    name: 'Puzzle maker',
    short: 'Puzzle',
    description: 'Jigsaw cut lines over a picture, for a size and a number of pieces, with a frame or tray as a second file.',
    icon: Puzzle,
    component: toolPart(() => import('../tools/puzzle-maker/PuzzleMakerTool'), 'PuzzleMakerTool'),
    project: lazyProject(() => import('../tools/puzzle-maker/project'), 'puzzleProject')
  },
  {
    id: 'photo-placement',
    group: 'workshop',
    name: 'Photo placement',
    short: 'Place',
    description: 'Place artwork on an item of any shape from a phone photo of it, straightened and set to true size by a marker.',
    icon: LocateFixed,
    component: toolPart(() => import('../tools/photo-placement/PhotoPlacementTool'), 'PhotoPlacementTool'),
    project: lazyProject(() => import('../tools/photo-placement/project'), 'placementProject')
  },
  {
    id: 'jig-layout',
    group: 'workshop',
    name: 'Jig layout',
    short: 'Jig',
    description: 'A jig with a pocket for each flat item, and a template that marks where the artwork goes.',
    icon: LayoutGrid,
    component: toolPart(() => import('../tools/jig-layout/JigLayoutTool'), 'JigLayoutTool'),
    project: lazyProject(() => import('../tools/jig-layout/project'), 'jigProject')
  },
  {
    id: 'kerf-gauge',
    group: 'workshop',
    name: 'Kerf test and fit gauge',
    short: 'Kerf',
    description: 'Measure how much the laser burns away in a material, and save it for tools that cut joints.',
    icon: Ruler,
    component: toolPart(() => import('../tools/kerf-gauge/KerfGaugeTool'), 'KerfGaugeTool'),
    project: lazyProject(() => import('../tools/kerf-gauge/project'), 'gaugeProject')
  }
]
