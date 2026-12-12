<?php
require __DIR__ . '/includes/bootstrap.php';
$id = trim((string) ($_GET['id'] ?? ''));
$builtinRuleLibrary = firebase_builtin_rule_library_payload();
$item = app_find_public_file($id);
if (!$item) {
    http_response_code(404);
    render_header('Not found', 'gallery');
    echo '<main class="site-shell page-shell"><section class="panel"><h1>Published item not found</h1><p>The requested gallery entry does not exist or is no longer public.</p></section></main>';
    render_footer();
    exit;
}
render_header($item['title'], 'gallery');
?>
<main class="viewer-page">
  <section class="site-shell viewer-meta-bar">
    <div>
      <span class="page-kicker">Public viewer</span>
      <h1><?= e($item['title']) ?></h1>
      <p class="page-intro">Published by <?= e($item['username']) ?> · Updated <?= e(substr($item['updated_at'], 0, 19)) ?> UTC</p>
    </div>
    <div class="hero-actions">
      <a class="btn btn-secondary" href="gallery.php">Back to gallery</a>
      <?php if (current_user()): ?>
        <a class="btn btn-primary" href="editor.php?copy=<?= e(rawurlencode((string) $item['id'])) ?>">Copy into my editor</a>
      <?php endif; ?>
    </div>
  </section>

  <section class="viewer-frame-wrap viewer-stage-card">
    <iframe allowfullscreen id="publicViewerFrame" class="editor-frame" src="assets/paper-studio/workshop.html?site=preview&amp;v=086" title="Published grammar viewer"></iframe>
  </section>
  <section class="site-shell viewer-copy-panel">
    <article class="panel">
      <h2>Published grammar</h2>
      <p class="muted">Read the highlighted source next to the model in Paper Studio.</p>
      <div class="copy-group">
        <button type="button" class="btn btn-secondary btn-sm" id="readStudioSource">Read grammar</button>
        <button type="button" class="btn btn-secondary btn-sm" data-copy-target="#published-grammar-code">Copy grammar</button>
        <span hidden id="published-grammar-code"><?= e($item['content']) ?></span>
        <?php if (current_user()): ?>
          <a class="btn btn-primary btn-sm" href="editor.php?copy=<?= e(rawurlencode((string) $item['id'])) ?>">Copy into editor</a>
        <?php endif; ?>
      </div>
    </article>
    <article class="panel">
      <h2>Viewer notes</h2>
      <div class="data-points">
        <div class="data-point">Paper Studio 0.86 · Read-only preview</div>
        <div class="data-point">Drag to orbit, zoom to inspect details, or open Tools for camera controls.</div>
        <div class="data-point">Use the gallery to jump between published grammars without leaving the live viewer workflow.</div>
      </div>
    </article>
  </section>


</main>
<link rel="stylesheet" href="assets/paper-studio/host.css?v=086">
<script src="assets/paper-studio/host.js?v=086"></script>
<script>
window.PG3DBuiltinRuleLibrary = <?= json_encode($builtinRuleLibrary, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?>;
const publishedGrammarContent = <?= json_encode($item['content'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?>;
window.addEventListener('DOMContentLoaded', () => {
  const frame = document.getElementById('publicViewerFrame');
  const studio = new PaperStudioHost(frame);
  document.getElementById('readStudioSource').onclick = () => {
    studio.viewer?.openGrammar();
    frame.scrollIntoView({block:'center'});
  };
  studio.published({
    title: <?= json_encode($item['title'], JSON_HEX_TAG) ?>, content: publishedGrammarContent
  });
});
</script>
<?php render_footer(); ?>
