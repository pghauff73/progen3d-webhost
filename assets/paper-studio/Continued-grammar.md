# Paper Studio Web · PaperScript 5.0

Open Astra → **Script** or press **Alt Shift P**. Select a **5 ·** example. **Fold** provides an outline, **Source** returns to the original text, and selecting a leaf highlights its exact text. **Check** validates script structure. **Run script** executes workspace actions. For a model, Run compiles the geometry in a worker and opens a proposal to **replace the entire current grammar**. Save your existing draft first. Decline to keep it unchanged. Use **Stop all** or **Alt Shift S** to end running workspace scripts.

## The continued operator (.)

A dot continues the previous shape in a sequence. Only relevant changes in the immediately preceding shape are eligible. Earlier shapes, translations and scales cannot supply missing rotation values. Inside a rotation it continues the previous shape’s outgoing angle and axis in their corresponding argument positions.

~~~
Start -> PI(3)
Seed() -> [ T(2 0 0) I(Cube gold 1) ] R(390,2)
PI(n) n: R(. ,.) .
~~~

The positive integer n controls how many times the body runs. Each step applies the inherited rotation and then continues Seed, including its own outgoing rotation. The two inherited values here are 390 degrees and axis 2 (Z). They are taken from the last outgoing rotation. A scoped turn restored by closing brackets does not overwrite them. If there is no outgoing pair, supply an explicit rotation.

In Script, expand **The continued operator (.)** and choose **Export expanded .grammar** to save native rules for older ProGen3D readers. Keep the compact source for editing. Exported distances are calculated for the current definition at time zero. The target reader must support the underlying primitives, transforms and materials.

R(. 1) continues only the most recent outgoing angle from the shape and turns around Y (axis 1). R(45 .) uses 45 degrees with the shape’s outgoing axis. A translation after a rotation leaves the angle available. The preview shows the actual pair used.

## Continue a shape

Choose **5 · Joined gold cubes**, or paste this into PaperScript or the model grammar editor.

~~~
Start -> PI() : ....

PI()-> [
    DSX(2 0 1)
    I( Cube gold 1)
]
~~~

The name before the colon selects the shape. Each dot contributes one placement. Here four copies span X = −1 through 5. The compiler measures the deformed mesh, so each new cube advances 1.5 units. Changing dimensions recalculates the step on build.

A shape that leaves a translation or turn uses that outgoing frame. When brackets restore the frame, the next placement advances by the distance between the minimum and maximum mesh coordinates on local X. That aligns neighbouring bounds. Irregular profiles can still have gaps between their surfaces. Explicit calls retain their literal transformations.

### Compact continuation

After defining PI, write PI() 3:. to continue it three times. The result matches PI() : ... . You can also write Start -> PI() 3:. or PIx -> PI() 3:. . The count is a positive integer up to 512, subject to the same total expansion limits. The source stays compact.

### A group of groups

~~~
PIx-> PI() : ...
PIx() : ...

PI()-> [
    DSX(2 0 1)
    I( Cube gold 1)
]
~~~

The first PIx groups three PI shapes. The second PIx continues the first group three times, giving nine placements in one row. A named fold can refer to a base defined below it. The prior definition remains available to the next version of the same name.

### Rotating continuation

~~~
Theta(30deg)
PI() : [ T(2 0 0) S(.5 .5 .5) !I(Cube material(mintwhiteplastic) 1 1) ] R(2*theta)
PI() : ......
~~~

Each dot continues the preceding definition once, in order. The bracketed translation and scale are local. The turn outside the brackets carries through to the next call. Six placements start at 0°, 60°, 120°, 180°, 240° and 300°. Moving the turn inside the brackets restores the starting heading each time. A restored frame advances by the measured local X width.

Try replacing the last line with `PI2() : . R(4*theta) .`. Only the two dots place PI. The middle rotation adds to the first shape's outgoing rotation. R takes degrees and an optional axis index, default 2. Native A(angle axis) remains available.

Begin each Name() : body or Name() -> body on a new line. Bodies can span multiple lines. An explicit Start -> Name() : .... selects the entry point. Otherwise the last resolved definition is the entry point. Earlier names can be called explicitly with empty parentheses. In a redefinition, dots bind to the previous version of that name. A new name with bare dots uses the preceding shape. Use # for comments. The model compiler keeps one native rule per definition. Limits are 64 definitions, 512 written references and 4,096 expanded visits through these named calls. Native geometry limits also apply.

### Linear continuation

~~~
Pi() -> Dx(0.001 1 1) I ( Cube material(mintwhiteplastic) 1 1 )
Line() : ......
~~~

PaperScript 5 shorthand Dx(width height depth) followed by this cube instance sizes it locally and advances along X by one width. Six placements cover 0 to 0.006 model units. The preview shows the native scale and translations. Use a bracketed native scale alone for a stationary instance.

## What folding preserves

Repeated calls stay independent. A folded camera sequence still visits every pose. Say("yes yes yes") keeps the exact words. NOT³($dirty) leaves one negation and NOT²($dirty) leaves none. These reductions are restricted to Boolean expressions. **Repeated calls in model grammar** locates simple matching outer calls on one line with an intervening call. This is a source navigation aid. It does not evaluate arbitrary grammar or remove operations.

~~~
Drive = SpurGear(
  Module(2.5mm)
  Teeth(12)
  Tooth(0deg)
  Tooth(30deg)
  Tooth(60deg silverbrushedmetal)
  Tooth(120deg)
)
~~~

Explicit Tooth entries are independent placements. Teeth sets nominal pitch count. Here only four teeth are drawn. Remove all Tooth entries to request a complete uniform radial distribution. This changes the design. The schematic uses a ring and rectangular teeth for visual studies. It does not calculate involute profiles, contact, strength or manufacturing tolerances.

## Workspace programs

~~~
Tools = Group(grammar, parameters)
Open(Tools)
Workspace(Gap(12px) Margin(12px) Auto(true)
  Panel(viewer Priority(100) Grow(1))
  Panel(grammar Priority(80))
  Panel(parameters Priority(40) Fallback(grammar))
)
On(build)(
  Evaluate(geometry)
  If(NOT³($dirty))(Say("Build complete"))
)
~~~

~~~
half = $width / 2
Sequence(
  Move(grammar, $half, 90, 400ms, smooth)
  Wait(500ms)
  Together(
    Camera(-35, 15, 1, 1s, smooth)
    Fade(grammar, 85%, 500ms)
  )
)
~~~

Separate arguments with commas, especially before negative values. Use double quotes for speech and strings with spaces. Use $name to read a variable. Named groups work with Open, Close, Dock, Fade, Move and Resize. A named Sequence defines a procedure for Call(name). For event bodies use On(event)(steps), Once(event)(steps), After(delay)(steps), Every(interval,count)(steps) or Debounce(event,delay)(steps). Use Timeline(Key(0ms,0,10,1) Key(2s,45,15,1.2) false smooth) for camera keys. Workspace programs and model definitions run separately. Older formats remain available below.

## Compatible PaperScript 4 commands

In Studio open Astra → Script or press **Alt Shift P**. Use **Check**, then **Run script**. Stop all timers, motions and handlers with **Stop all** or **Alt Shift S**. Loading saved scripts never starts them. Existing line commands and PaperScript 3 JSON programs still run.

## An event-driven workspace

This complete example checks builds, schedules a cue, waits for a pause in editing and responds to two spoken phrases.

~~~json
[
  ["on","cue:intro",[["say","Ready to explore"]]],
  ["after","750ms",[["emit","cue:intro"]]],
  ["once","build",[["evaluate","geometry"]]],
  ["debounce","edit","2s",[["say","Ready to rebuild?"]]],
  ["throttle","material","4s",[["say","Check the grain direction"]]],
  ["every","10s",3,[["evaluate","layout"]]],
  ["on","voice:studio lights",[["open","render"]]],
  ["on","voice:studio materials",[["open","lab"]]]
]
~~~

Use **Start director** in Astra and accept the proposal for a ready-made program. **Hands-free** requires a supported browser and microphone permission. Try “studio arrange”, “studio review”, “studio lights” or “studio materials”. Say “stop” to stop listening. Stop scripts separately. Speech recognition may use a browser provider. Recognition cannot approve an edit. All event actions use registered Studio controls. Scripts cannot start the microphone, publish a gallery item, manage credentials or edit grammar from a handler.

| Instruction | Behaviour |
|---|---|
| after, delay, commands | Schedule once without blocking later commands |
| every, interval, count, commands | Run 1–120 times, with at least 500 ms between scheduled starts and no concurrent copies |
| on, event, commands | Handle matching events while running |
| once, event, commands | Remove the binding on its first match |
| debounce, event, delay, commands | Wait until events quiet down |
| throttle, event, interval, commands | Ignore repeated events during the cooldown |
| when, name, expression, commands | Run on first true sample and each later false-to-true transition. Example [["when","compact",["<","$width",800],[["say","Compact view"]]]] |
| emit, cue:name | Fire a custom cue immediately |

Time accepts milliseconds, seconds and frames at 60 fps. Maximum delay is 60 seconds. Use up to 16 top-level timers and one binding per event. Hidden pages defer timer work. New programs replace the current program. Running handlers skip overlapping invocations. Event storms stop execution.

Built-in events include ready, load, edit, build, error, selection, play, pause, change, resize, material, listening, speech, open, close, move and collision. Qualify panel events with names such as move:grammar or collision:grammar:parameters. Custom cues use lowercase names. Voice bindings start with voice:studio and a short lowercase phrase.

## Memory and workspace

The editor retains the latest 24 local snapshots including proposed Astra scripts. Open **History and panel appearance** to restore one or enable private account sync. Cloud snapshots are separate from local history and named grammar drafts. Fetch displays the private list without executing scripts. Avoid typing secrets into scripts.

Right-drag the top of a panel to float it. Drag the bottom right corner to resize. Arrange offers touch and keyboard controls. Change glass opacity in the editor. Developer and account dialogs remain outside scripted control.

## Materials and gallery

Search the Materials Lab using a family or finish. Example programs use exact names such as [["open","lab"],["set","labPreset","Denim · Indigo"]]. This previews a surface. Apply to grammar remains a separate action. Each finish uses procedural maps, with colour, seed, wear, rotation and repeat controls.

Owners and administrators can open Developer mode → Edit public gallery. Select Edit item to change its title, category or description. To replace the reviewed model, first open the item, edit and build it in Studio, then enable the replacement checkbox and confirm publication. The cover comes from that successful build. The original release and its rating remain available. Restore original removes the current public override. Verify your passkey again if your five-minute window has expired.

Open **Script** in Astra or press **Alt Shift P**. Choose **Negotiated editing**, then **Check** and **Run script**. Use **Stop all** or **Alt Shift S** to remove handlers and cancel playback. **Reset** also docks floating panels. A new v3 program replaces the previous session's handlers, except for playback controls. Saved scripts never start automatically.

## Writing JSON for ChatGPT

Ask for a JSON array of command arrays without markdown fences. Each array starts with a verb. Use double quotes, JSON numbers and Booleans, and exact panel and setting names from **Commands and live settings**. Do not mix v2 text and JSON in one program. Astra can send this array as the script field of its response. No JavaScript, HTML, arbitrary URLs or direct storage access are part of this language.

```json
[
  ["open","grammar"],
  ["layout",{"gap":12,"margin":12,"auto":true,"ms":350,
    "panels":{"viewer":{"min":420,"grow":1,"priority":100},
      "grammar":{"min":320,"prefer":440,"side":"right","priority":80},
      "parameters":{"priority":40,"fallback":"grammar"}}}],
  ["on","build",[["evaluate","geometry"],["say","Build complete"]]],
  ["on","error",[["say","Check the build diagnostics"]]]
]
```

The engine checks syntax and registered targets in all branches before starting. Live values, hardware availability and dynamic expressions can still fail at runtime. Check the step number shown in the editor. Completed actions remain in effect if a later step fails. Grammar changes use the reviewed v2 REPLACE path. Use the editor's Undo for grammar.

## Layout and events

* `["layout"]` arranges visible panels and watches for changes. Header, project and dock space is reserved. The orbit control and floating avatar remain overlays. Add a reserve array for other fixed panels. Left, center and right columns use minimum width (min), minimum height (height), preferred width (prefer), grow weight and priority. Narrow screens use a switcher for lower priority panels. A fallback panel name selects a shared slot. Collapse and dock use the same accessible strip. Set auto to false for a single arrangement.
* `["preview",{"gap":8}]` reports the plan for currently visible panels. It does not simulate preceding open commands. Use `["explain"]` for current intersections and the last plan. `["undo"]` restores the previous layout geometry. These commands do not rewind settings, editor changes or which tools are open.
* `["on","open:parameters",[["layout"]]]` registers one handler. The **Event scripts** menu inserts examples. Supported events are ready, resize, load, edit, build, error, selection, play, pause, open, close, move, collision and change. Open, close and move can specify one panel. Collision can specify two, as in `collision:grammar:parameters`. Change watches registered settings. Build indicates an accepted model. Load fires on a published grammar load. Switching documents stops scripts without a load handler.
* Panel and playback changes are sampled about every 220 ms while the page is visible. Overlap tests use screen rectangles and approximate stacking order. A busy handler cannot reenter itself. More than 24 handler starts in two seconds stop the program. Events last in the current session. Register them again after reload.
* `["open","render"]`, `["close","render"]`, `["dock","grammar"]`, `["set","exposureEV",1]`, `["say","Inspect the surface"]` and `["optimize","lighting"]` use Studio's registered actions. Material optimisation uses material. For a precise fixed rectangle, use a separate v2 FLOAT script.

## Expressions and timing

```json
[
  ["define","desk",[["layout",{"gap":10}]]],
  ["let","half",["/","$width",2]],
  ["if",["and",[">=","$half",420],["not","$dirty"]],[["call","desk"]],[["say","Compact view"]]],
  ["for","angle",0,90,15,[["camera","$angle",18,1,400,"inout"],["wait","100ms"]]]
]
```

Expressions use prefix arrays. Binary operators include +, -, *, /, %, min, max, and, or, ==, !=, <, <=, > and >=. Unary operators include not, sin, cos, sqrt, round and abs. Define procedures before use. Use `["repeat",3,[["wait",100]]]` or `["while","$simulation.running",[["wait",500]]]`. Break and continue take no arguments. Limits include eight block levels, 160 source commands, 256 iterations per loop, 1,024 executed steps per program, 256 per handler and time checks between steps at five minutes or two minutes per handler.

Live values include $width, $height, $parts, $dirty, $simulation.running, $layout.overlaps, $layout.freeWidth (viewer width) and panel properties such as $grammar.left, $assistant.right, $viewer.width, $parameters.visible and $parameters.occluded. Use `["evaluate","render"]` before reading $render.brightness, $render.shadows, $render.highlights or $render.spread. Performance samples browser animation callbacks, not GPU frame times. Other measures include $performance.fps, $materials.count, $geometry.triangles, $geometry.parts, $grammar.issues and $simulation.time. Evaluation also supports scene, grammar, layout, baseline and compare. These diagnostics do not certify engineering validity.

## Animation

```json
[
  ["parallel",[
    ["move","grammar",780,100,600,"out"],
    ["resize","grammar",420,540,600,"out"],
    ["fade","parameters",0.7,300]
  ]],
  ["wait","0.5s"],
  ["timeline",[[0,-35,15,1],[4000,0,20,1.5],[8000,45,25,1.2]],false,"spline"]
]
```

Time accepts milliseconds, seconds with s and frames with f at 60 fps. Parallel joins its tracks before the next step. Move, resize, fade and camera accept linear, in, out, inout, spring, bounce, smooth or a four-number cubic Bézier array in [0,1]. Move can replace duration with `{"speed":600,"acceleration":1200,"deceleration":900,"jerk":3000}` for a bounded quintic path in CSS pixels and seconds. Reduced motion skips transitions and starts timelines paused.

Camera keys contain time, yaw and pitch in degrees, and zoom relative to the starting view. Use 2–48 increasing keys up to one minute. The loop flag precedes linear, smooth or spline interpolation. Use **Camera keyframes** to edit rows, or issue `["pause"]`, `["resume"]`, `["reverse"]`, `["seek",2000]`, `["speed",1.5]` or `["stop"]`.

## Drafts and roles

Viewers can inspect public models. Signed-in users with a current Web trial or activation can use **Drafts** in the project bar. Administrators retain activation and diagnostic permissions. Each administrator needs an individual signed-in account for private cloud storage. No role can browse another user's drafts through this interface.

Use **Save new** to create a named draft, then **Save revision** or turn on autosave for that draft. The last three revisions include source, seed, time, grammar mode and script text. Opening an earlier version does not change saved history until you save again. The limit is 30 drafts and 12 MB per account including history. Concurrent changes require refreshing and comparing before saving again. Deleting a draft removes its revisions.

Browser recovery, templates and preferences are scoped to the account. Older unscoped browser data is not imported automatically. **Drafts → Account memory** lets you explicitly save, restore or clear a cloud copy of preferences, templates, positions and saved notes. Reload after restoring. Clear local notes separately in Astra. Sharing with the AI remains a session choice. Do not enter passwords, activation codes or API secrets into scripts or drafts.

## PaperScript 2 compatibility


## Working with the editor

Open an editable session and choose **Script** in the assistant or grammar editor. The keyboard shortcut is **Alt Shift P**. Choose a preset and use **Check**, then **Run script**. Ctrl Enter or Command Enter also runs the draft. The assistant accepts single commands prefixed with `/script`. The script editor itself takes commands without that prefix.

**Arrange** displays purple handles on visible surfaces. Drag a name to move a window or its arrow to resize. Use arrow keys for 10 px increments or Shift and an arrow key for 1 px. Double-click a handle to dock a surface. Select **Done** or press Escape. **Capture layout** writes positions into the editor. Copy that text to keep a reusable layout. **Reset** restores default positions without changing grammar or lighting. Floating rectangles and explicitly saved templates persist in local browser storage. The script draft and last assistant script live in memory.

**Screen map** visualises panel rectangles. **Grammar navigator** indexes definitions, jumps to a rule and flags lexical issues. The existing Studio compiler remains the authority on whether a grammar builds.

## Voice, memory and evaluation in 2.1

Open the assistant in an editable session and press **Hands-free**. Allow microphone access when prompted. Studio listens, sends your question, speaks its answer and resumes listening. Use **Options → Turn pause** to choose a quick, natural or relaxed pause. Say “repeat” or “stop” while listening. Tap Talk to interrupt playback. Conversation ends on a pending proposal, repeated silence, a hidden page or microphone failure. Review grammar edits with the Yes and No controls. Speech recognition depends on browser support and may use a network service.

**Options → Soft chimes while thinking** enables quiet tones for longer requests. Reply motion can rise, pop, fade or be turned off. Reduced-motion preferences are respected.

Under **Memory**, save up to 12 notes of 240 characters each. For example, say “Remember that I prefer warm light.” Use “What do you remember?” for a local text review. Notes are saved in the current browser for a signed-in site account. Without one they last for the current page. Avoid secrets or sensitive material. Notes are sent to the connected model only when sharing is enabled. Forget individual notes or use **Forget all notes**. Clear chat discards the recent six-turn context separately. Removing notes cannot retract previous requests.

Under **Evaluate & compare**, use **Save baseline**, edit and rebuild, then **Compare baseline**. The measurements are model counts, lexical issues, build messages and window positions. They do not establish physical performance or engineering safety. A baseline is kept in memory until you load another published document or reload. Local render reviews also supply brightness and clipping measurements to the next AI request without sharing the image. Use **Suggest next step** to get a recommendation based on your workspace.

Run evaluation commands individually. Use `EVALUATE scene`, `EVALUATE grammar`, `EVALUATE layout`, `EVALUATE baseline` or `EVALUATE compare`. Use `BUBBLE pop 260` to change reply motion, or add quoted text to show a caption. Durations are 0–1500 milliseconds, with up to 200 characters per caption. Captions are visual only.

```text
OPEN model
AT 0 CAMERA -35 15 1
AT 0 BUBBLE rise 300 "Overview"
AT 3500 CAMERA 5 20 1.3
AT 3500 BUBBLE pop 250 "Inspect the detail"
AT 7000 CAMERA 50 20 1
```

## New in PaperScript 2

### Responsive workspaces

In **Workspace templates**, describe your layout and choose **Design with AI**. This sends the description and screen layout to the connected model. Review the returned draft with **Check** and **Run script**. **Save layout** stores up to 30 named templates in this browser. Layouts can use variables, conditions and functions, but cannot contain grammar patches or setting changes. Use **Responsive desk** without a network connection.

```text
LET panelWidth 380
FUNC wide
OPEN grammar
FLOAT grammar 18 90 $panelWidth 440 250
END
IF $width >= 850
CALL wide
ELSE
OPEN grammar
DOCK grammar
END
```

LET binds a JSON string, boolean or finite number once per run. Use $name as a complete argument outside quoted strings. Built-ins $width and $height are viewport dimensions in CSS pixels, $parts is the current part count, and $dirty reports unbuilt changes. IF supports ==, != and numeric comparisons <, >, <=, >=. ELSE is optional. FUNC defines a zero-argument procedure for CALL. Recursion is disabled. A run accepts 192 source statements, eight nesting levels and up to 48 expanded commands. Only the selected branches are checked against current controls.

### Timeline

Select **Camera sweep**, run it and use the scrubber to inspect or replay the animation.

```text
OPEN model
AT 0 CAMERA -40 12 1
AT 1800 CAMERA 0 20 1.2
AT 2000 SET exposureEV 1
AT 4000 CAMERA 55 10 1
AT 4000 SET exposureEV 0
```

AT specifies an absolute time in milliseconds, ordered from 0 through 60000. CAMERA uses yaw and pitch in degrees and zoom relative to the starting view. The focal point stays fixed. Pitch ranges from −83 to 83 degrees and zoom from 0.2 to 5. Camera poses interpolate smoothly. Timed SET changes occur at the timestamp. Run grammar edits separately. Pause retains the current view. Stop releases the timeline. Reduced-motion mode waits for Play.

### Smart grammar editor

While typing, select a completion or press Tab for the first match. Escape dismisses suggestions. Ctrl Space still opens manual completion. In the grammar editor choose **Edit → Compile & repair**. A separate worker checks a copy of the document. Simple delimiter and near-match name repairs are compiled before review. When no candidate passes, use the compiler diagnostic. Successful compilation does not guarantee the intended design. Choose Yes to rebuild with the change or No to leave the source alone.

### Image review and optimisation

In **Assistant → Options**, choose an image-capable model and enable **Send 3D canvas with next AI question**. Ask about the model. Only the rendered canvas is captured, as a JPEG up to 768 pixels on its longest edge. The image is sent with the normal context and any separately enabled excerpts. No desktop screenshot is taken. The image switch clears after capture. Image questions can incur API charges. Suggested changes from an image require review.

Use **Optimise lighting** on a built, stationary model to test key intensity, fill, light direction and exposure locally. The comparison favours midtone visibility, fewer clipped pixels and tonal separation. **Restore previous view** reverses it. In **Materials Lab**, **Optimise surface** uses generated normal slopes and roughness variation to tune relief and roughness. Review the preview and use **Restore** or **Apply to grammar**. These measurements are visual heuristics.

Run either `OPTIMIZE lighting` or `OPTIMIZE material` alone in the script editor. Neither command uploads an image.

## Example for a desktop viewport

```text
RESET
OPEN grammar
FLOAT grammar 740 90 440 540 260
FLOAT viewer 16 90 700 540 260
SET exposureEV 1
LINE 1
```

Use the Write grammar preset for positions computed from the current window. Scripts run from top to bottom. The Studio workspace still switches tabs and some related inspectors are mutually exclusive. Moving a hidden panel stores its position until the panel becomes visible.

## Command reference

| Command | Meaning |
| --- | --- |
| OPEN grammar | Activate a workspace, panel or tool. |
| CLOSE render | Dismiss a tool or inspector. |
| FLOAT grammar 30 90 420 460 240 | Specify left, top, width, height in CSS pixels from the viewport origin, followed by duration in milliseconds from 0 to 1500. Reduced motion disables interpolation. |
| DOCK grammar | Return a named window to its default layout. |
| RESET | Remove all floating positions. |
| SET exposureEV 1 | Change a setting. Select from **Commands and live settings** to insert its current value. Strings use double quotes. |
| LINE 7 | Reveal a one-based line. |
| FIND "Start" | Select the first exact occurrence. |
| REPLACE ["I(Cube)","I(Sphere)"] | Propose a unique literal substitution. Use a real token from the open document. |

A script expands to at most 48 commands and 20,000 characters. Write one command per line. Whole lines beginning with # are comments. Use JSON strings, booleans and numbers. Encode newlines inside strings as `\n`. Commands are case sensitive.

Window names include header, project, viewer, dock, orbit, avatar, assistant, script, grammar, parameters, model, simulate, materials, camera, inspect, layers, settings, render, tools, lab and gallery. OPEN selects a workspace or tool. Fixed interface elements such as header and dock accept FLOAT and DOCK.

## AI contract

The assistant receives a structured screen description including viewport, visible rectangles, stacking order, floating state, tab, panel, responsive preset programs, command syntax and registered settings. The map describes geometry and does not transmit screenshots. Use the two sharing controls in assistant options to send the current PaperScript draft or grammar excerpt. A grammar excerpt may be truncated. Its selection offsets and basic diagnostics travel with it.

A model response uses a JSON object such as
```json
{"reply":"Move the camera inspector to the left?","script":"OPEN camera\nFLOAT camera 16 92 340 460 240","suggest":true}
```

Suggestions wait for approval. Direct actions can run automatically when enabled. Grammar edits always wait for Yes. Each replacement must be unique in the original and disjoint from the other replacements. Accepted edits share one source update, undo history and rebuild. A stale document invalidates the proposal. Parsing and value checks occur before execution. Hardware and currently disabled controls can still block a later action after earlier settings have changed. Reset restores geometry only.

The AI operates through registered PaperScript commands. It cannot execute arbitrary JavaScript, change credentials, modify account or licence settings, or toggle sharing and approval permissions.

## Implementation and verification plan

1. Bind the existing Studio panels and settings to a common command interpreter. Validate IDs, value types, limits and supported operations.
2. Expose the same commands through the script editor, layout handles and assistant. Include the current geometry and presets on each request.
3. Connect grammar navigation, diagnostics and reviewed multi-edit patches to the existing compiler and undo history.
4. Exercise automated tests for hidden grammar, stale edits, declined suggestions, account isolation, protected controls, model responses and gallery regressions.
5. Verify an authenticated session on a phone and a desktop. Test keyboard movement, reduced motion, viewport rotation, visual overlap and a real model response before treating those paths as verified.
