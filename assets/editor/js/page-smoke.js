#!/usr/bin/env node
'use strict';

const assert = require('assert');
const path = require('path');
const { spawnSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..', '..', '..');

// Render the real PHP templates without a Firebase project or live account.
const fs = require('fs');
const os = require('os');
const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'paper-studio-pages-'));
process.on('exit', () => fs.rmSync(fixture, { recursive: true, force: true }));
fs.mkdirSync(path.join(fixture, 'includes'));
fs.writeFileSync(path.join(fixture, 'includes/bootstrap.php'), `<?php
function render_header(...$args) {}
function render_footer() {}
function e($value) { return htmlspecialchars((string)$value); }
function preview_excerpt($value, $limit) { return substr($value, 0, $limit); }
function require_login() {}
function is_admin() { return false; }
function current_user() { return ['username' => 'Studio tester']; }
function csrf_token() { return 'test'; }
function app_file_backend_label() { return 'fixture'; }
function firebase_credit_summary() { return []; }
function firebase_builtin_rule_library_payload() { return []; }
function site_example_by_slug() { return null; }
function app_get_public_files() {
    $file = ['username'=>'Tester', 'content'=>'Start -> I(Cube) # </script><test>',
             'published_at'=>'2026-12-12', 'updated_at'=>'2026-12-12'];
    return [['id'=>'4','title'=>'Spiral']+$file, ['id'=>'5','title'=>'Simple Column']+$file];
}
function app_find_public_file($id) { return app_get_public_files()[0]; }
`);

function renderPage(name) {
  fs.copyFileSync(path.join(rootDir, name), path.join(fixture, name));
  const result = spawnSync('php', ['-r', `$_GET['id']='4'; include "${name}";`],
    { cwd: fixture, encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.strictEqual(result.status, 0, result.stderr || result.stdout);
  assert.ok(!result.stdout.includes('</script><test>'), 'Escape published source in inline scripts');
  return result.stdout;
}

function runTest(name, fn) {
  fn();
  console.log(`PASS ${name}`);
}

const galleryHtml = renderPage('gallery.php');
const publicViewHtml = renderPage('view.php');
const editorHtml = renderPage('editor.php');

runTest('gallery page renders live viewer with seeded published entries', () => {
  assert.ok(galleryHtml.includes('id="galleryViewerFrame"'));
  assert.ok(galleryHtml.includes('assets/paper-studio/workshop.html?site=preview'));
  assert.ok(galleryHtml.includes('const galleryPublishedItems ='));
  assert.ok(galleryHtml.includes('"title":"Spiral"'));
  assert.ok(galleryHtml.includes('"title":"Simple Column"'));
  assert.ok(galleryHtml.includes("new PaperStudioHost(frame)"));
  assert.ok(galleryHtml.includes(".published("));
});

runTest('public viewer page renders selected published grammar with embedded runtime hooks', () => {
  assert.ok(publicViewHtml.includes('id="publicViewerFrame"'));
  assert.ok(publicViewHtml.includes('Published grammar'));
  assert.ok(publicViewHtml.includes('const publishedGrammarContent ='));
  assert.ok(publicViewHtml.includes('Spiral'));
  assert.ok(publicViewHtml.includes("new PaperStudioHost(frame)"));
  assert.ok(publicViewHtml.includes(".published("));
});

runTest('authenticated editor page renders integrated runtime and file actions', () => {
  assert.ok(editorHtml.includes('id="editorSourceInput"'));
  assert.ok(editorHtml.includes('id="editorRunBtn"'));
  assert.ok(editorHtml.includes('id="saveGrammarBtn"'));
  assert.ok(editorHtml.includes('id="publishGrammarBtn"'));
  assert.ok(editorHtml.includes('assets/editor/js/app/editor-integrated-enhancements.js'));
  assert.ok(editorHtml.includes("const csrfToken ="));
  assert.ok(editorHtml.includes("window.addEventListener('load', initIntegratedEditorPage, { once: true });"));
});

console.log('All page smoke tests passed.');
