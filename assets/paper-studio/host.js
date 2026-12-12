// Same-origin host for Paper Studio 0.82. Keep only the most recent pending load.
class PaperStudioHost {
  constructor(frame, input) {
    this.frame = frame;
    this.version = 0;
    this.textures = new Map();
    this.textureAlpha = {};
    const attach = () => {
      if (this.viewer && this.viewer === frame.contentWindow.siteStudio) return;
      this.viewer = frame.contentWindow.siteStudio;
      if (!this.viewer) return;
      this.invalidate();
      if (input) {
        this.viewer.onEdit = text => {
          if (input.value === text) return;
          this.version++;
          this.document = { name: this.document?.name, text, seed: 73 };
          this.syncing = true;
          input.value = text;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          this.syncing = false;
        };
      }
      if (this.document) this.viewer.open(this.document);
    };
    frame.addEventListener('load', attach);
    attach();
  }

  setTexture(slot, image) {
    if (image.w === 2 && image.h === 2 && !image.data.some(Boolean)) this.textures.delete(slot);
    else this.textures.set(slot, image);
  }

  invalidate() {
    this.viewer?.setTextures(this.textures, this.textureAlpha);
  }

  show(name, text, scene, seed = 73, effective = text) {
    this.version++;
    const items = scene?.getAll().map(item => ({
      vertices: Array.from(item.flat), material: String(item.texIndex || "jade"), type: item.type
    }));
    this.document = { name, text, items, seed, effective };
    this.viewer?.open(this.document);
  }

  compilePublished(text) {
    return new Promise(resolve => {
      const url = new URL('site-grammar-worker.js', this.frame.src);
      const worker = new Worker(url);
      const finish = items => {
        clearTimeout(timeout);
        worker.terminate();
        resolve(items?.length ? { getAll: () => items } : null);
      };
      const timeout = setTimeout(() => finish(null), 5000);
      worker.onmessage = event => finish(event.data);
      worker.onerror = () => finish(null);
      worker.postMessage(text);
    });
  }

  async published(item) {
    const version = ++this.version;
    this.viewer?.cover('Loading model…');
    const text = item.content || '';
    let prepared;
    try {
      prepared = await window.PG3DBuiltinRules?.augmentGrammar(text);
    } catch (error) {
      console.warn('Could not load built-in rules', error);
    }
    if (version !== this.version) return;
    const effective = prepared?.effectiveText || text;
    const scene = await this.compilePublished(effective).catch(() => null);
    if (version === this.version) this.show(item.title, text, scene, 73, effective);
  }
}
