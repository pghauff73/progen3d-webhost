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

runTest('integrated editor page keeps loading layout-target runtime helpers', () => {
  assert.ok(
    editorPhp.includes('assets/editor/js/app/editor-integrated-enhancements.js'),
    'editor.php must load the integrated editor enhancements for line gutter and Ctrl+Enter support'
  );
  assert.ok(
    !editorPhp.includes('assets/editor/js/app/ui-layout-target.js'),
    'editor.php should not depend on the full layout-target runtime module'
  );
});

console.log('All regression smoke tests passed.');
