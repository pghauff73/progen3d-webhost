# ProGen3D Live Site

This package wraps the modular ProGen3D grammar editor in a small PHP site with:

- login and registration
- private grammar storage
- publish to gallery workflow
- live public gallery viewer
- documentation page
- grammar reference page
- copy-ready examples page

## Paper Studio Web 0.87

Build a model and open **Materials**. Choose a rule or material, select a finish
and tune both pigments, seed, structure, weathering, roughness, metalness and
relief. Use mesh UVs for animated models or world planar projection for static
parts. **Apply to grammar** updates the draft and rebuilds it. Save the file
to keep the recipe. A rule overrides a material. Every matching part changes.

The 20 presets generate repeating textures locally in a worker. PNG export
writes the selected view at 256, 512 or 1024 pixels square. Base color is sRGB.
Use normal, roughness, metalness, occlusion and height as data maps. The shaded
tile approximates lighting. Inspect the model under **Render** for final lighting.
Height supplies surface relief without moving vertices or changing STL geometry.

The two comment directives below describe a complete marble finish. The fields
after `lab1` encode preset index, seed, scale, weathering and two RGB hex colors.
The viewer regenerates its own maps without an image upload.

```text
Start -> I(Cube)
# @texture rule:Start lab1_2_818_3_30_4c515b_fffaf0 uv 1 0 0 0
# @surface rule:Start roughness 0.21 color 0.64902 0.64902 0.64902 opacity 1 metallic 0 relief 0.13
```

WebGL 2 uses two packed 256-pixel texture arrays with mipmaps. A scene accepts
12 distinct Lab textures, about 8 MiB for those GPU maps at capacity. Repeated
parts share layers. WebGL 1 uses the fallback surface color. Offline CPU previews
use a luminance approximation. Earlier viewers can ignore unfamiliar textures.

### Grammar editing

Use the rule list or **Ctrl+G** to jump. **Edit** includes indentation, selection
wrapping, **Ctrl+/** to toggle comments, **Ctrl+Shift+D** to duplicate lines and
**Ctrl+Space** to complete a rule or insert a snippet. **Check pairs** locates
unmatched brackets and quotes. Build the model to check grammar semantics.
**Ctrl+H** opens case-sensitive literal replacement. Replace all includes
comments and material recipes. Undo restores the previous draft.

### Rendering and workspace

Open **Render** to set exposure, rotate the environment, adjust reflections or
move the key light. WebGL 2 uses filtered HDR environment cubemaps for reflections
and directional shadow maps for moving geometry. Reflections show the environment,
without other scene objects. HDR scenes are tone mapped for SDR display. Devices
with limited graphics support fall back to simpler rendering.

Choose a built-in environment or load a local 2:1 Radiance RGBE panorama
(`-Y +X`, up to 8192 × 4096). The panorama stays in the browser.
Open **Grammar** to read public source or edit your own file. Drag the bottom
edge to adjust height or the side divider on wide screens to adjust width.
You can also focus a divider and use the arrow keys.

Open **{ } → Linux library** in the editor for 352 Linux sources. Use **Engineering**
for energy graphs, solid checks, SI calculations and simulation traces.
See [the 0.85 guide](docs/PAPER_STUDIO_085.md) for examples, coverage and build instructions.

The integrated editor, modular editor, gallery, public viewer, designer and overlap utility
embed `assets/paper-studio/workshop.html`. The original viewport comes from
[Paper Studio 0.82](https://github.com/pghauff73/ProGen3d-Paper-Studio/tree/b022c94160489a8952e78e521bc6fb4ac2068378/assets).
Keep the bundled notices and serve the entire directory, including the JavaScript workers,
WebAssembly files and examples. Use the same origin as the PHP pages and serve
`.wasm` as `application/wasm`.

- `host.js` passes site documents and compiled cube geometry into the viewer.
- `embed.js` connects Studio edits to the site buffer. Save and Publish remain site actions.
  Embedded views skip Studio's standalone draft storage. The Studio gallery is local to
  the browser and the site gallery contains published files.
- Public and designer previews allow inspection and display read-only source.
  `site-grammar-worker.js` expands published site grammars separately from the UI thread.
- When updating Studio, retain the site hooks in `workshop.html`, including the texture
  atlas shader, and rerun the viewer checks below.

## Run locally

```bash
php -S localhost:8000
```

Open:

```text
http://localhost:8000
```

## Checks

Run the active editor/runtime guardrails from the project root:

```bash
npm run test:syntax
npm run test:grammar
npm run test:regressions
npm run test:pages
npm run test:buildings
```

What they cover:

- `test:syntax` checks the active editor and grammar runtime JavaScript files with `node --check`
- `test:grammar` runs the grammar smoke suite for tokenizer, parser, grouped transforms, matrix ordering, and `Start` entry handling

## Manual QA

After the CLI checks pass, run this browser-side editor checklist:

1. Open `editor.php` and load a small grammar with `Start`, one nested rule call, and two grouped blocks.
2. Run the grammar and confirm the scene viewer renders visible geometry instead of a blank canvas.
3. Toggle `Wrap`, `Auto Orbit`, and `Debug`, then confirm the button labels and debug state update correctly.
4. Edit the grammar and confirm the line gutter stays aligned with the source text while scrolling.
5. Use comments containing `:` and grouped blocks containing rule calls, then confirm the editor does not show false parser warnings.
6. Save the draft, refresh `files.php`, and confirm the draft appears in My Files.
7. Publish the draft, refresh `gallery.php`, and confirm the published item appears with a working viewer.

## Package notes

This streamlined package removes unused development-only artifacts and orphaned editor modules while keeping the active PHP site, editor, viewer, gallery, authentication flow, documentation pages, and published-grammar preview workflow intact.

## Storage

This build now uses Firebase only at runtime:

- Firestore is the canonical store for user profiles and file metadata.
- Cloud Storage stores grammar source content.
- Legacy `users.json` and `files.json` are offline migration inputs only.
- Runtime storage such as `mail-debug.log` lives under `APP_STORAGE_DIR` or `/var/progen3d-storage` by default.

Make sure PHP can write to the runtime storage directory and that Firebase Admin credentials are configured.

## Sessions and CSRF

This site uses PHP sessions and CSRF tokens for login, registration, authenticated form posts, and authenticated API requests.

- Keep cookies enabled in your browser while testing.
- Use one host consistently, for example `http://localhost:8000`.
- Do not switch between `localhost` and `127.0.0.1` during the same session, because they use different session cookies and can trigger CSRF token mismatches.
- Ensure the runtime storage directory remains writable.


## Main pages

- `index.php` — front page
- `docs.php` — workflow documentation
- `reference.php` — operator and syntax reference
- `examples.php` — examples to copy or open in editor
- `editor.php` — authenticated grammar editor page
- `files.php` — authenticated file management
- `gallery.php` — public gallery with live scene viewer
- `view.php` — public read-only viewer for a published grammar

## Notes

- The editor under `assets/editor/` remains the working modular editor bundle.
- The gallery and public viewer both reuse the same live scene renderer in read-only mode.
- The live app is Firebase-backed. Legacy JSON data is kept only for migration tooling.

## Web activation

Verified users open **Account → Web activation** to email an application to
the existing admin notification address. Configure PHP mail and APP_MAIL_FROM
on the server. Successful submission means the transport accepted the message.
Use PHP 8 with sodium and set APP_STORAGE_DIR to writable private storage
outside both the checkout and the served document root.

The administrator opens **Admin → Private Key Desk**, signs in as the desk
owner, reviews the sender and PGREQ1 code, then generates the approved key.
Review and send the reply from your email app. The desk is the only signer.
Its private key must never be copied to PHP, JavaScript or the repository.
The Web account and hosted hub accept the same PGWEB1 signature for that
email address. Each keeps its own activation state. Keys remain valid until
expiry even if removed locally. No existing editor or export is paywalled.

Run `php tests/web-activation.php` for isolated verification with simulated
mail and an ephemeral key pair. The test never sends mail.
