#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..', '..', '..');

function read(relativePath) {
  return fs.readFileSync(path.join(rootDir, relativePath), 'utf8');
}

function runTest(name, fn) {
  fn();
  console.log(`PASS ${name}`);
}

const editorPhp = read('editor.php');
const galleryPhp = read('gallery.php');
const viewPhp = read('view.php');
runTest('HDR cubemaps retain linear radiance and reject truncated panoramas', () => {
  const vm = require('vm');
  let result;
  const scope = { self: {}, postMessage(message) { result = message; } };
  vm.runInNewContext(read('assets/paper-studio/modules/environment-worker.js'), scope);
  const file = Buffer.concat([
    Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 4 +X 8\n'),
    Buffer.from(Array(4).fill([2,2,0,8,136,224,136,64,136,128,136,129]).flat())
  ]);
  scope.self.onmessage({data: {file}});
  assert(!result.error, result.error);
  assert.strictEqual(result.levels.length, 6);
  [...result.levels, result.diffuse].forEach((faces, level) => {
    const size = level === 6 ? 16 : 128 >> level;
    assert.strictEqual(faces.length, 6);
    for (const face of faces) {
      assert.strictEqual(face.length, size * size * 4);
      assert.deepStrictEqual(Array.from(face.slice(0, 4)), [1.75, 0.5, 1, 1]);
    }
  });
  scope.self.onmessage({data: {file: file.subarray(0, -1)}});
  assert.match(result.error, /Incomplete HDR/);
});


runTest('site and standalone tools share the Paper Studio theme', () => {
  const header = read('includes/bootstrap.php');
  for (const page of [header, read('assets/editor/editor-modular.html'),
    read('assets/designer/designer.html'), read('assets/designer/testoverlap.html')]) {
    assert.ok(page.includes('paper.css'));
  }
  for (const id of ['siteMenu', 'projectToggle', 'toolsToggle']) {
    assert.ok(header.includes('id="' + id + '"'));
  }
  assert.ok(read('index.php').includes('id="studioCover"'));
  for (const file of ['native-kinetic-assembly', 'ribbon-house', 'study-orchid-shadehouse', 'cedar-lantern-house']) {
    assert.ok(fs.existsSync(path.join(rootDir, 'assets/paper-studio/modules/covers', file + '.webp')));
  }
});

runTest('all scene pages use Paper Studio with the correct access mode', () => {
  const previews = [galleryPhp, viewPhp, read('assets/designer/designer.html'), read('assets/designer/testoverlap.html')];
  for (const page of [...previews, editorPhp, read('assets/editor/editor-modular.html')]) {
    const mode = previews.includes(page) ? 'preview' : 'editor';
    assert.ok(page.includes('paper-studio/workshop.html?site=' + mode));
    assert.ok(page.includes('paper-studio/host.js'));
    assert.doesNotMatch(page, /<canvas|editor-modular\.html|core\/renderer\.js/);
  }
  for (const page of [galleryPhp, viewPhp]) {
    assert.match(page, /\.published\(/);
    assert.ok(page.includes('JSON_HEX_TAG'));
  }
});

runTest('Paper Studio owns editing and the public reader stays read-only', () => {
  for (const page of [editorPhp, read('assets/editor/editor-modular.html')]) {
    assert.match(page, /id="editorSourceInput" hidden inert/);
    assert.doesNotMatch(page, /smart-editor-v0|editorHighlightLayer|ui-layout-target.js/);
  }
  const workspace = read('assets/paper-studio/workspace.js');
  assert.match(workspace, /e.ctrlKey.*Enter/);
  assert.match(workspace, /setPointerCapture/);
  assert.match(read('assets/paper-studio/embed.js'), /source.readOnly = true/);
  assert.match(viewPhp, /openGrammar/);
});

console.log('All regression smoke tests passed.');
