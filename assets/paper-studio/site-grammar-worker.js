// Public sources are untrusted. Keep site grammar expansion off the UI thread.
importScripts('../editor/js/core/helpers.js', '../editor/js/core/scene.js',
  '../editor/js/core/grammar.js');

self.onmessage = ({ data }) => {
  try {
    const grammar = new Grammar(data, { seed: 73 });
    self.__PG3D_ACTIVE_GRAMMAR__ = grammar;
    const scene = new Scene();
    prepare(grammar.visualTokens, scene);
    self.postMessage(scene.getAll().map(({ flat, texIndex, type }) => ({ flat, texIndex, type })));
  } catch {
    // Native grammar and assembly directives are handled by Studio itself.
    self.postMessage(null);
  }
};
