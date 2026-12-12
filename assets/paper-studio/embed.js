// Runs in workshop.html after Studio initialization. Site files belong to the
// parent page and must never restore or overwrite the standalone app's draft.
(() => {
  if (!siteMode) return;
  const editable = siteMode === 'editor';
  const message = document.createElement('div');
  message.className = 'site-message';
  message.setAttribute('role', 'status');
  document.body.append(message);
  function cover(text, failed = false) {
    message.classList.toggle('site-empty', failed || (editable && text.startsWith('Enter a grammar')));
    message.textContent = text;
    message.hidden = !text;
  }
  cover('Waiting for a model…');
  document.body.classList.add('site-studio');
  $('grammarName').readOnly = true;
  if (document.fullscreenEnabled) {
    const expand = document.createElement('button');
    expand.className = 'studio-icon-button';
    expand.title = 'Full screen';
    expand.setAttribute('aria-label', expand.title);
    expand.textContent = '⛶';
    expand.onclick = () => document.fullscreenElement
      ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    document.addEventListener('fullscreenchange', () => {
      expand.title = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
      expand.setAttribute('aria-label', expand.title);
    });
    $('studioSaved').after(expand);
  }
  // Move the live controls so settings, events and HDR fallback status stay in sync.
  const render = document.createElement('button');
  render.type = 'button';
  render.id = 'siteRender';
  render.textContent = 'Render';
  render.setAttribute('aria-haspopup', 'dialog');
  render.setAttribute('aria-controls', 'renderSheet');
  $('studioSaved').after(render);
  const sheet = document.createElement('dialog');
  sheet.id = 'renderSheet';
  sheet.className = 'studio-settings';
  sheet.setAttribute('aria-labelledby', 'renderTitle');
  sheet.innerHTML = `<div class="studio-panel-head"><h2 id="renderTitle">Render</h2>
    <button type="button" autofocus>Done</button></div>`;
  $('studioSettings').after(sheet);
  const settings = $('studioRenderSettings');
  const status = $('hdrStatus');
  const marker = document.createComment('Render settings');
  settings.before(marker);
  render.onclick = () => {
    sheet.append(status, settings);
    sheet.showModal();
    studioUI.wave('render-open', 'camera', 'renderTitle');
  };
  sheet.querySelector('button').onclick = () => sheet.close();
  sheet.addEventListener('close', () => {
    marker.after(settings, status);
    render.focus({preventScroll: true});
    studioUI.wave('render-close', 'command', render, {inward: true});
  });
  if (!editable) {
    document.body.classList.add('site-preview');
    source.readOnly = true;
    // The same highlighted code pane is a selection-only reader in previews.
    for (const type of ['click','keydown','keyup','beforeinput','dblclick'])
      source.addEventListener(type, e=>e.stopImmediatePropagation(), true);
    $('studioEditorHost').querySelector('h2').textContent = 'Grammar · read only';
    $('studioRevealSource').addEventListener('click', event=>{
      event.stopImmediatePropagation();
      studioUI.setTab('grammar');
    },true);
  }

  let current;
  let atlas;
  let opacity = {};
  // One texture unit for all twenty account slots, including WebGL 1 devices.
  const tile = 256;
  const slots = new Map();
  const gpu = new WeakMap();
  window.siteStudio = {
    setTextures(images, alpha) {
      opacity = { ...alpha };
      slots.clear();
      atlas = null;
      if (!images.size) return;
      atlas = document.createElement('canvas');
      atlas.width = tile * 5;
      atlas.height = tile * 4;
      const ctx = atlas.getContext('2d');
      for (const [name, image] of images) {
        const index = Number(name.slice('usertexture'.length)) - 1;
        if (!Number.isInteger(index) || index < 0 || index >= 20) continue;
        const part = document.createElement('canvas');
        part.width = image.w;
        part.height = image.h;
        part.getContext('2d').putImageData(new ImageData(
          new Uint8ClampedArray(image.data), image.w, image.h), 0, 0);
        ctx.drawImage(part, index % 5 * tile, Math.floor(index / 5) * tile, tile, tile);
        slots.set(name, index);
      }
    },
    mapTextures(items) {
      for (const item of items) {
        const name = item.material.toLowerCase();
        if (!slots.has(name) || item.pattern?.slot >= 32) continue;
        item.alpha = opacity[name];
        item.sitePattern = { id: 'site', slot: 7 + slots.get(name), mapping: 'uv',
          repeat: 1, cs: 1, sn: 0, offsetU: 0, offsetV: 0 };
      }
    },
    bindAtlas(gl) {
      if (!atlas) return;
      let entry = gpu.get(gl);
      if (!entry || !gl.isTexture(entry.texture)) {
        entry = { texture: gl.createTexture() };
        gpu.set(gl, entry);
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, entry.texture);
      if (entry.atlas === atlas) return;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      entry.atlas = atlas;
    },
    exportSTL() {
      if (!activeModel || exportBtn.disabled || !current?.text || !message.hidden) return false;
      const lines = ['solid scene'];
      for (const item of activeModel.items) {
        eachTriangle(item, (a, b, c) => {
          const points = [a, b, c].map(index => xyz(item, index));
          lines.push('facet normal ' + normal(...points).join(' '), 'outer loop');
          for (const point of points) lines.push('vertex ' + point.join(' '));
          lines.push('endloop', 'endfacet');
        });
      }
      lines.push('endsolid scene');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'model/stl' }));
      link.download = 'scene.stl';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      return true;
    },
    rename(name) {
      $('grammarName').value = name || 'Untitled grammar';
    },
    setDraft(text) {
      if (!editable || source.value===text) return;
      source.value=text;
      source.dispatchEvent(new Event('input',{bubbles:true}));
    },
    openGrammar() {
      studioUI.setTab('grammar');
      editor.refresh();
      $('studioEditorHost').scrollIntoView({block:'nearest'});
    },
    open(doc) {
      const writing=editable && (!current ? innerWidth>=760 : $('studioShell').dataset.tab==='grammar');
      studioUI.setTab(writing?'grammar':'model');
      current = doc;
      cover(doc.text.trim() ? 'Building model…' : 'Enter a grammar to preview a model.');
      if (!doc.text.trim()) {
        stopBuild();
        source.value = '';
        editor.refresh();
        studioUI.setTab('grammar');
        return;
      }
      loadText(doc.name || 'Untitled grammar', doc.text, null, String(doc.seed));
    },
    changed() {
      if (!current || current.text === source.value) return;
      if (message.classList.contains('site-empty')) cover('');
      // Surface-only edits must preserve the host compiler's exact geometry.
      const geometrySource=text=>text.replace(/^[ \t]*#[ \t]*@(?:texture|surface)\b[^\n]*(?:\n|$)/gmi,'').trimEnd();
      current = current.items && geometrySource(current.text)===geometrySource(source.value)
        ? {...current,text:source.value} : { text: source.value };
      if (editable) this.onEdit?.(source.value, this.importing);
    },
    cover,
    hasGeometry(text) {
      return current?.text === text && current.items?.length > 0;
    },
    effective(text) {
      return current?.text === text ? current.effective ?? text : text;
    },
    // The website compiler also handles legacy global deformations and
    // designer join repairs. Preserve these exact vertices in Studio.
    geometry(text, data) {
      const items = current?.text === text && current.items;
      if (!items?.length) return data;
      if (data.ok && data.items.length === items.length) {
        data.items.forEach((part, index) => Object.assign(part, items[index]));
        data.clearance = null;
        return data;
      }
      const root = { key: 'site', rule: 'Start', line: 1, sourceId: -1, first: 0, end: items.length, parentKey: null };
      return {
        ok: true, groups: [root], sourceMap: [], rules: 1,
        items: items.map((item, i) => ({
          ...item, key: 'site.' + i, sourceId: -1, ownerKey: root.key,
          emissionSite: String(i), rule: root.rule
        }))
      };
    }
  };
})();
