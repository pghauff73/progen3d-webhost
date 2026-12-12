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
runTest('Lab assignments survive grammar edits, share layers and bound GPU storage', () => {
  const vm = require('vm');
  const html = read('assets/paper-studio/workshop.html');
  const lab = require('../../paper-studio/modules/materials.js');
  const scope = { PaperMaterials: lab };
  vm.runInNewContext([
    read('assets/paper-studio/material-renderer.js'),
    html.slice(html.indexOf('const textureCatalog='),html.indexOf('const studioBackdrops=')),
    html.slice(html.indexOf('function studioSurfaceSource('),html.indexOf('function studioNumericParameters('))
  ].join('\n'),scope);
  const source = 'Start -> I(Cube)\r\n# keep this line  \r\n';
  const apply = (text,index,rule) => scope.studioSurfaceSource(text,'rule:'+rule,{
    ...lab.presets[index],pattern:{id:lab.id(lab.presets[index]),mapping:'planar',repeat:3,angle:90}
  });
  let text = apply(apply(source,1,'Part0'),0,'Part0');
  assert(text.startsWith(source));
  assert.strictEqual(text.match(/@texture/g).length,1);
  const items = Array.from({length:13},(_,i)=>({rule:'Part'+i,material:'base'}));
  for(let i=1;i<13;i++)text=apply(text,i,'Part'+i);
  items.push({rule:'Part0',material:'base'});
  const result = scope.applySurfacePatterns({items},text);
  assert.strictEqual(result.textureDiagnostics.length,1);
  assert.strictEqual(items[0].pattern.id,lab.id(lab.presets[0]));
  assert.strictEqual(items[0].pattern.slot,items[13].pattern.slot);
  assert.strictEqual(items[0].pattern.repeat,3);
  assert.strictEqual(items[0].pattern.sn,1);
  assert.strictEqual(items[11].pattern.slot,43);
  assert.strictEqual(items[12].pattern,null);
});

runTest('Materials Lab recipes are bounded, repeatable and seamless on both axes', () => {
  const lab = require('../../paper-studio/modules/materials.js');
  assert.strictEqual(lab.presets.length, 20);
  for(const preset of lab.presets){
    const key = lab.id(preset);
    assert.deepStrictEqual(lab.parse(key), preset);
    const maps = lab.bake(key, 64);
    assert.strictEqual(maps.base.length, 64 * 64 * 4);
    assert.strictEqual(maps.normal.length, maps.base.length);
    assert.strictEqual(maps.height.length, 64 * 64);
    assert(new Set(maps.height).size > 5, preset.name);
    for(const [u,v] of [[.125,.375],[.74,.04],[0,0]]){
      const sample = lab.field(preset,u,v);
      for(const [du,dv] of [[1,0],[0,1]]){
        lab.field(preset,u+du,v+dv).forEach((x,i)=>{
          assert(Math.abs(sample[i]-x)<1e-9, preset.name);
        });
      }
    }
  }
  const p = lab.presets[0],key = lab.id(p);
  assert.deepStrictEqual(lab.bake(key,64), lab.bake(key,64));
  assert.notDeepStrictEqual(lab.bake(key,64).base,lab.bake(lab.id({...p,seed:321}),64).base);
  assert.throws(()=>lab.bake(key,16384));
  for(const patch of [{scale:0},{index:20},{seed:65536},{wear:101},{b:'zzzzzz'}]){
    assert.strictEqual(lab.parse(lab.id({...p,...patch})),null);
  }
});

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
