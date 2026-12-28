# Whiteboards

A whiteboard is a page you draw on: shapes, sticky notes, text, connectors, pen strokes, mind maps, notes, pictures and
frames you can present as slides. This chapter covers making a board, the tools, styling and arranging what is on it,
moving around, presenting, and getting a board out as a picture, a PDF or a JSON Canvas file. Ordinary pages and the
block editor are described in [pages.md](pages.md).

## Whiteboards and pages

A whiteboard is not a separate kind of document. Every page has two modes, **Page** and **Edgeless**. In Page mode you
see the page's text; in Edgeless mode you see its board. Because a board is part of a page, it is stored, synced, backed
up, moved to the Trash and restored with that page.

Whiteboards have a switch in Settings → Choose how Trellis works → Features, called **Whiteboards**. It is on by default. While it is off, the
Whiteboards list, the "New whiteboard" command and the Page / Edgeless switch on pages are hidden. Your boards are kept,
and they still sync and back up.

### Make a board

- Open **Whiteboards** in the sidebar (in the More group) and choose **New whiteboard**.
- Or open the command palette and run **New whiteboard**.
- Or open any page and choose **Edgeless** in the page's tool row ("Open this page as a whiteboard").

The Whiteboards list shows every page that is in Edgeless mode, newest change first, with its number of elements. The
command palette also has **Whiteboards**, which opens this list.

### Switch a page between Page and Edgeless

The top-left corner of a board holds the board title and a **Page** / **Edgeless** switch. A page in Page mode has an
**Edgeless** button in its tool row.

- The first time you switch a page that already has text to Edgeless, its text is put on the board as a note. That note
  shows the page's own text, so an edit on the board and an edit in Page mode change the same text.
- Notes you write on the board itself appear in Page mode under the page text, in a section called "Notes from the
  whiteboard". You can edit them there, and the board shows the same text. See "Notes order" below.
- The board title is the page title. Type in the title field to rename it.

Good to know:

- A locked page cannot be switched, and its board is read-only (see "Read-only boards").
- A board holds at most 2,000 elements. Trellis tells you when a board is full.

## The board at a glance

| Part | Where | What it holds |
|---|---|---|
| Title and mode switch | top left | The board title, **Page** and **Edgeless** |
| Top bar | top right | Undo, Redo, board theme, grid, Frame navigator, Add a page to the board, Present, Export, Templates, Page order, Embed a web page, Minimap, and Share when publishing is on |
| Tool bar | on the board | The drawing tools; a second row shows the current tool's options |
| Zoom bar | on the board | Zoom out, the zoom percentage (click for 100%), Zoom in, Zoom to fit |
| Inspector | appears when something is selected | Colours, stroke, font, arrange buttons, Duplicate, Delete, More actions |
| Minimap | a corner of the board | Every element as a small box and the part you are looking at |

Right-click the board (or use **More actions** in the inspector) for the context menu. What it offers depends on the
selection.

The board theme button cycles through three choices: the board follows the app's theme, is always light, or is always
dark. The choice belongs to the board and syncs with it.

## Tools

Pick a tool in the tool bar or press its key while the board has the focus. After you draw one shape, note, sticky note,
frame, text, connector or mind map, the tool goes back to **Select**. The pen, highlighter and eraser stay selected.

| Tool | Key | What it does |
|---|---|---|
| Select | V | Click to select, drag to move, drag on empty space to select with a rectangle |
| Lasso | L | Draw a loop; elements whose centre is inside are selected |
| Hand | H | Drag to move around the board |
| Shape | S | Drag to draw a shape, or click for one of a standard size |
| Connector | C | Drag from one element to another to join them with a line |
| Pen | P | Draw freehand |
| Highlighter | Shift+P | Draw a wide, see-through stroke |
| Eraser | E | Drag over elements to delete them |
| Note | N | A card of rich text, written with the page editor |
| Text | T | Click and type plain text |
| Sticky note | (none) | A coloured square with text |
| Mind map | M | Click to place a mind map with a central topic and two topics |
| Frame | F | Drag to draw a named area |
| Image | (none) | Opens a file picker and puts the pictures on the board |

### Shapes

The Shape tool's second row offers **Rectangle**, **Rounded**, **Ellipse**, **Triangle** and **Diamond**. Hold Shift
while dragging for equal width and height. Double-click a shape, or select it and press Enter, to type text inside it.

### Text and sticky notes

- With the **Text** tool, click where the text should start and type. Double-clicking empty space with the Select tool
  does the same. A text element left empty is removed.
- The **Sticky note** tool's second row offers eight colours. Click for a standard sticky note or drag for another size.
- In text, sticky notes and shapes, Enter starts a new line. Press Ctrl+Enter or Esc to finish. In a connector label,
  a frame title and a mind map topic, Enter finishes.
- Text on the board is plain text, up to 10,000 characters per element. For headings, lists and links, use a note.

### Notes and pages on the board

A **Note** is a card that holds formatted text. Double-click it to write with the same editor that pages use (see
[pages.md](pages.md)); press Esc to finish. A note grows with its text and holds up to 50,000 characters of Markdown.

**Add a page to the board** (top bar) lists your other pages, with a **Find a page** field. For each page you choose:

- **As card**: a small card with the page's icon, title, first lines and an **Open** button. Double-clicking the card
  also opens the page.
- **As note**: a note that shows and edits that page's text on the board.

If the page is deleted later, the card or note says so.

When the slip box is on, the top bar also has **Add slip-box notes**. See [slip-box.md](slip-box.md).

### Pen, highlighter and eraser

The pen's second row offers six colours and three widths (2, 4 and 8); the highlighter's offers five colours and three
widths (10, 20 and 40). Each drag makes one stroke. The eraser deletes every unlocked element it passes over, and the
whole drag is one undo step. Frames and groups are not erased.

### Connectors

With the **Connector** tool, drag from one element to another. While you hover over an element, four dots show where a
line can attach: the middle of each side. Drop on a dot to fix the line to that side, or anywhere else on the element to
let the line choose the nearest side as things move. An end dropped on empty space stays a free point.

- The second row sets the line shape for new connectors: **Straight**, **Elbow** or **Curved**.
- A connected line follows its elements when you move them. If an element is deleted, the line's end stays where it
  was.
- Select a connector and drag one of its ends to attach it somewhere else.
- Double-click a connector to give it a label.
- With a connector selected, the inspector sets **Line shape**, **Start arrowhead** and **End arrowhead** (None, Arrow,
  Triangle, Circle, Diamond).

### Quick connect

Select one shape, sticky note, note or text element and four small arrows appear around it.

- Click an arrow to add a copy of the element on that side, already joined to it by a connector. The copy is empty and
  selected, ready for the next step.
- Drag from an arrow to another element to draw a connector to it.
- The arrows are for mouse and pen. With touch, dragging pans the board as usual.

### Frames

A frame is a named area. Moving a frame moves everything whose centre lies inside it. Frames are also the slides of a
presentation and the pages of a PDF export.

- Press F and drag to draw one, or select elements and choose **Put in a new frame** in the context menu.
- Select a frame by its title or its border; its inside stays free for the elements in it.
- Double-click the title to rename the frame.
- The **Frame navigator** (top bar) lists the frames in presentation order. Click a frame to go to it, use **Move up**
  and **Move down** to change the order, and **Present from here** to start a presentation at that frame.

### Mind maps

Press M and click to place a mind map: a "Central topic" with two topics. Select a topic and use the keyboard to build
the map.

| Key | On a selected mind map topic |
|---|---|
| Tab | Add a child topic |
| Enter | Add a sibling topic (on the central topic: a child) |
| F2 | Edit the text |
| Ctrl+. | Collapse or expand the branch |
| Arrow keys | Move to the parent, a child or the next topic |
| Delete | Remove the topic and everything under it |

- Drag a topic onto another topic of the same map to move it there.
- Click the small circle beside a topic to collapse or expand its branch; a collapsed branch shows how many topics it
  hides.
- With a topic selected, the inspector has **Mind map layout** (Right, Left, Balanced, Radial), **Mind map style**
  (Classic, Colourful, Outline, Bold) and **Outline**, which copies the map as a bulleted list.
- **Mind map from an outline** in the context menu opens a box where you type one item per line and indent to nest. The
  first line is the centre.
- Pasting a bulleted or numbered list onto the board also builds a mind map.

Topics are placed by the layout; you move the whole map by dragging its central topic.

### Pictures

Use the **Image** tool, drop picture files on the board, or paste a picture. PNG, JPEG, GIF and WebP files are accepted;
SVG files are refused. Up to 12 pictures are added at a time. Large pictures are scaled down to 2,048 pixels on their
longest side. A picture is stored as an attachment of the page, so it syncs with it; a picture that has not reached this
device yet shows "Image not on this device yet".

### Web embeds

**Embed a web page** (top bar) takes a link from a provider that pages can embed, such as YouTube, Vimeo, Loom, Figma,
Spotify, CodePen or a map. Pasting such a link onto the board does the same. The card loads nothing until you click its
**Load** button; from then on that provider sees your network address. An address from any other site is refused.

### Templates

**Templates** (top bar) inserts a ready-made group of elements at the centre of the view. Four are built in:

| Template | What you get |
|---|---|
| Kanban board | Three columns of cards |
| Flowchart | Start, steps, a decision and connectors |
| Mind map | A topic with four ideas |
| Retrospective | Went well, to improve, actions |

To make your own, select elements and choose **Save as template** in the context menu, then give it a name. Your
templates are listed under **Your templates** in the same dialog, where each can be deleted. You can keep up to 30
templates of up to 300 elements each. They are stored with your settings, so they are available on every board.

## Selecting, moving and editing

- Click an element to select it. Shift+click (or Ctrl+click) adds it to the selection or takes it out.
- Drag on empty space to select with a rectangle. A frame is selected only when it is wholly inside.
- Drag a selection to move it. Hold Shift to keep the move horizontal or vertical. Red guide lines appear when an edge
  or centre lines up with another element, and the selection snaps to them; hold Alt to move without snapping.
- Drag a handle to resize. Hold Shift to keep the proportions; pictures always keep theirs. Text elements resize by
  width only.
- Drag the round handle above a selection to rotate it. Hold Shift to turn in steps of 15 degrees. Frames, connectors,
  page cards and mind maps do not rotate.
- Double-click an element, or select it and press Enter, to edit its text.
- Copy, cut and paste use the system clipboard, so elements can be pasted into another board. Pasting plain text makes
  a text element.
- **Duplicate** places a copy slightly offset from the original.
- Deleting shows a message with Undo.

## The inspector and styles

Select one or more elements and the inspector shows the settings those kinds of element have.

| Setting | Choices | Applies to |
|---|---|---|
| Fill colour | The palette, or None | Shapes, sticky notes, frames |
| Stroke colour | The palette, or None | Shapes, connectors, pen strokes |
| Text colour | The palette | Shapes, text, sticky notes, connectors, mind maps |
| Stroke width | 1, 2, 3, 4, 6, 8, 12 or 16 px | Shapes, connectors, pen strokes |
| Stroke style | Solid, Dashed, Dotted, No stroke | Shapes, connectors, pen strokes |
| Font size | 12 to 96 | Shapes, text, sticky notes, connectors |
| Font | Sans, Serif, Mono, Hand | Shapes, text, sticky notes, connectors |
| Text alignment | Left, Centre, Right | Shapes, text, sticky notes, connectors |

The palette is Black, White, Grey, Red, Orange, Yellow, Green, Teal, Blue, Purple, Pink and Brown. The colours adapt to
the board's light or dark theme.

A style you set is remembered on this device as the starting style for the next element of that kind.

## Arranging

These are in the inspector and in the context menu.

| Action | How | Shortcut |
|---|---|---|
| Align left, centre, right, top, middle, bottom | **Align and distribute**, with two or more elements selected | |
| Distribute horizontally or vertically | **Align and distribute**, with three or more elements selected | |
| Bring to front / Send to back | **Layer order** | Ctrl+] / Ctrl+[ |
| Bring forward / Send backward | **Layer order** | ] / [ |
| Group / Ungroup | Inspector or context menu, with two or more elements selected | Ctrl+G / Ctrl+Shift+G |
| Lock / Unlock | Inspector or context menu | Ctrl+Shift+L |
| Put in a new frame | Context menu | |

- Clicking an element of a group selects the whole group. Click the same element again to select just that one.
- A locked element cannot be moved, edited, restyled, erased or deleted until you unlock it.
- Frames always draw behind other elements, so layer order does not apply to them.
- **Grid and snapping to it** (top bar) shows a stronger dot grid and makes moves snap to it. The choice is kept per
  board on this device.

## Zoom and navigation

| To do this | Use |
|---|---|
| Move around | The Hand tool, Space and drag, the middle mouse button, the mouse wheel or two fingers on a trackpad |
| Scroll sideways | Shift and the mouse wheel |
| Zoom in or out | Ctrl and the mouse wheel, a pinch, the zoom bar, or Ctrl+= and Ctrl+- |
| Zoom to 100% | Click the percentage in the zoom bar, or Ctrl+0 |
| Zoom to fit the whole board | **Zoom to fit**, or Shift+1 |
| Zoom to the selection | Shift+2 |
| Jump somewhere | Click or drag in the minimap |

Zoom runs from 10% to 6,400%. Very small text is hidden when you zoom far out. The **Minimap** button in the top bar
shows or hides the minimap. Each board's position and zoom are remembered on this device.

### Links to a place on a board

- Select one element and choose **Copy link to element** in the context menu. Paste the link into a page; it becomes a
  chip that opens the board with that element selected and in view.
- In a page, the slash menu has **Link to whiteboard frame**, which lists the frames of all your boards.
- In a page, the slash menu also has **Frame picture**: a live picture of a frame that is redrawn when the board
  changes. Click the picture to open the board at that frame.

## Keyboard shortcuts

These work while the board has the focus and you are not typing in a field. On a Mac, use Cmd where Ctrl is shown.

| Key | Action |
|---|---|
| V, L, H, S, C, P, Shift+P, E, N, T, M, F | Choose a tool (see "Tools") |
| Esc | Cancel the current drag, then go back to Select, then clear the selection |
| Enter | Edit the selected element's text |
| Tab / Shift+Tab | Select the next or previous element |
| Arrow keys | Move the selection by 1; with Shift by 10 |
| Alt+arrow keys | Resize the selection by 1; with Shift by 10 |
| Delete or Backspace | Delete the selection |
| Ctrl+A | Select everything |
| Ctrl+C, Ctrl+X, Ctrl+V | Copy, cut, paste |
| Ctrl+D | Duplicate |
| Ctrl+Z | Undo |
| Ctrl+Shift+Z or Ctrl+Y | Redo |
| Ctrl+G / Ctrl+Shift+G | Group / Ungroup |
| Ctrl+Shift+L | Lock or unlock |
| ] / [ | Bring forward / Send backward |
| Ctrl+] / Ctrl+[ | Bring to front / Send to back |
| Ctrl+= / Ctrl+- / Ctrl+0 | Zoom in / Zoom out / Zoom to 100% |
| Shift+1 / Shift+2 | Zoom to fit / Zoom to the selection |
| Space (hold) | Drag to move around |
| F5 or Alt+P | Present |

After a keyboard move or resize, a screen reader hears the new position or size. More about keyboard and screen reader
use is in [settings-and-accessibility.md](settings-and-accessibility.md).

## Undo and redo

Use the **Undo** and **Redo** buttons in the top bar or the shortcuts above. Each gesture (a move, a resize, a drawn
stroke, a style change, an erase) is one step. The board keeps up to 200 steps while it is open; the list starts again
when you leave the board. Undo on a board only undoes board changes.

## Presenting frames

**Present frames as slides** (top bar, F5, Alt+P, or the command palette while a board is open) shows the board's frames
one at a time, full screen where the browser allows it. The slides follow the order in the Frame navigator. A board
without frames cannot be presented: add a frame first.

| Key | Action |
|---|---|
| Right, Down, Page Down, Space, Enter, or a click | Next slide |
| Left, Up, Page Up, Backspace | Previous slide |
| Home / End | First / last slide |
| L | Laser pointer on or off |
| Esc | Exit |

The bar at the bottom shows the frame's title, the slide number, **Previous slide**, **Next slide**, **Laser pointer**
and **Exit**. The laser pointer draws a red trail that fades; nothing is saved. While it is on, a click does not move to
the next slide. When you exit, the board shows the frame you stopped at.

## Notes order

A board's own notes are read in Page mode in **page order**.

- **Page order** (top bar) shows a number on every note, so you can see the order on the board.
- Select a note and choose **Earlier in page order** or **Later in page order** in the context menu to move it. Notes
  you have not ordered follow from top to bottom.
- **Hide in Page mode** / **Show in Page mode** (context menu of a note) leaves a note out of Page mode or puts it back.
- **Split note…** (context menu of a note) lists the note's blocks; the new note starts with the block you pick and is
  placed below the first. A note that shows a page cannot be split here.
- Right-click empty space and choose **Add the notes to the page in page order** to copy the text of the board's own
  notes to the end of the page text.

## Export and import

**Export** in the top bar saves a file named after the board.

| Menu item | Result |
|---|---|
| Board as PNG | A picture of the whole board at twice the screen size |
| Board as SVG | A vector picture of the whole board |
| Board as PDF (a page per frame) | One page per frame, in frame order, with the frame titles; a board without frames becomes one page |
| Board as JSON Canvas | A `.canvas` file other tools can open |
| Selected frame as PNG, SVG or PDF | Shown when a frame is selected |
| Selection as PNG or SVG | Shown when something is selected; "Selection as PNG" is also in the context menu |

Good to know:

- In exported pictures a note appears as plain text on a card.
- PDF pages are pictures of the frames, so text in them cannot be selected.
- JSON Canvas has no form for pen strokes, pictures, groups and connectors with a free end. They are left out, and
  Trellis tells you how many. A mind map becomes one text item holding its outline, and a frame becomes a group.

To bring a JSON Canvas file in, open **Pages**, choose **Import** and pick the `.canvas` file. It becomes a new
whiteboard. Text items become notes, groups become frames, lines become connectors, and a file item becomes a card of
the page with the same name when there is one. Items that cannot be read are left out and counted. Other ways to
export and import are in [import-export.md](import-export.md).

## Sharing a board

- When the Publishing feature is on in Settings → Choose how Trellis works → Features, the top bar has **Share**, which opens "Share and
  publish…" for the board. The board is published as a picture. See [sharing.md](sharing.md).
- A board on a page in a shared space is edited by every member. Each element syncs on its own: changes to different
  elements are all kept, and when two people change the same element at the same time, the later change wins for that
  whole element. While members have the board open you see their pointers with their names and an outline around what
  they have selected. See [sharing.md](sharing.md) and [sync-and-devices.md](sync-and-devices.md).

## AI on a board

These need AI to be switched on and set up (see [ai.md](ai.md)). They are in the board's context menu.

- **Ask AI: summarise** adds a sticky note with a short summary of the selected elements' text.
- **Ask AI: expand this idea** adds sub-topics under the selected mind map topic.
- **Turn stickies into a list** makes a note with a bulleted list from two or more selected sticky notes and copies the
  list to the clipboard.
- **Generate image…** and, with one picture selected, **Restyle with AI…** appear when your AI provider can make
  pictures.
- In a page, the slash menu has **Slides on a whiteboard (AI)** while the Page AI tools feature is on.

## Read-only boards

The board of a locked page, or of a page in the Trash, is read-only. You can move around, zoom, select, use the Select,
Lasso and Hand tools, copy, export and present. Drawing tools, editing, styling, arranging and the buttons that add
things are switched off or hidden. Unlock or restore the page to edit again (see [pages.md](pages.md)).
