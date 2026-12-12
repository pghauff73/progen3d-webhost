<?php
require __DIR__ . '/includes/bootstrap.php';
$items = app_get_public_files();
$builtinRuleLibrary = firebase_builtin_rule_library_payload();
render_header('Gallery', 'gallery');
?>
<main class="site-shell page-shell">
  <section class="page-heading">
    <div>
      <span class="page-kicker">Published work</span>
      <h1>Gallery</h1>
      <p class="page-intro">Browse grammars that have been published from private workspaces and preview them directly in the live scene viewer below.</p>
    </div>
    <a class="btn btn-secondary" href="fitted.php">Fitted grammars</a>
    <?php if (current_user()): ?>
      <a class="btn btn-primary" href="editor.php">Create new piece</a>
    <?php else: ?>
      <a class="btn btn-primary" href="register.php">Join to publish</a>
    <?php endif; ?>
  </section>

  <?php if ($items): ?>
    <section class="panel gallery-live-panel">
      <div class="gallery-live-head">
        <div>
          <p class="gallery-live-kicker">Live scene viewer</p>
          <h2 id="galleryViewerTitle"><?= e($items[0]['title']) ?></h2>
          <p id="galleryViewerMeta" class="muted">By <?= e($items[0]['username']) ?> · Published <?= e(substr((string) ($items[0]['published_at'] ?: $items[0]['updated_at']), 0, 19)) ?> UTC</p>
        </div>
        <div class="hero-actions gallery-live-actions">
          <button id="galleryPrevBtn" class="gallery-nav-btn" type="button" aria-label="Previous gallery item" title="Previous published grammar">&#10094;</button>
          <button id="galleryNextBtn" class="gallery-nav-btn" type="button" aria-label="Next gallery item" title="Next published grammar">&#10095;</button>
          <a id="galleryOpenViewerLink" class="btn btn-secondary" href="view.php?id=<?= e(rawurlencode((string) $items[0]['id'])) ?>">Open full viewer</a>
          <?php if (current_user()): ?>
            <a id="galleryCopyLink" class="btn btn-primary" href="editor.php?copy=<?= e(rawurlencode((string) $items[0]['id'])) ?>">Copy into editor</a>
          <?php endif; ?>
        </div>
      </div>
      <div id="galleryViewerStage" class="gallery-live-frame-wrap gallery-viewer-stage">
        <iframe allowfullscreen id="galleryViewerFrame" class="gallery-viewer-frame" src="assets/paper-studio/workshop.html?site=preview&amp;v=087" title="Gallery scene viewer" loading="lazy"></iframe>
      </div>
    </section>
  <?php endif; ?>

  <section class="file-grid gallery-file-grid">
    <?php if (!$items): ?>
      <article class="panel empty-panel">
        <h2>No published works yet</h2>
        <p>When a user publishes a grammar from the editor or files page, it will appear here.</p>
      </article>
    <?php endif; ?>

    <?php foreach ($items as $index => $item): ?>
      <article class="panel file-card gallery-card<?= $index === 0 ? ' is-selected' : '' ?>" data-gallery-item data-file-id="<?= e((string) $item['id']) ?>" data-title="<?= e($item['title']) ?>" data-username="<?= e($item['username']) ?>" data-published="<?= e(substr((string) ($item['published_at'] ?: $item['updated_at']), 0, 19)) ?> UTC" data-content="<?= e($item['content']) ?>">
        <div class="file-card-head">
          <div>
            <h2><?= e($item['title']) ?></h2>
            <p class="muted">By <?= e($item['username']) ?> · Published <?= e(substr((string) ($item['published_at'] ?: $item['updated_at']), 0, 19)) ?> UTC</p>
          </div>
          <span class="status-pill published">Published</span>
        </div>
        <pre class="code-preview"><?= e(preview_excerpt($item['content'], 280)) ?></pre>
        <div class="file-actions">
          <button class="btn btn-secondary gallery-preview-btn" type="button">Preview here</button>
          <a class="btn btn-secondary" href="view.php?id=<?= e(rawurlencode((string) $item['id'])) ?>">Open full viewer</a>
          <?php if (current_user()): ?>
            <a class="btn btn-primary" href="editor.php?copy=<?= e(rawurlencode((string) $item['id'])) ?>">Copy into editor</a>
          <?php endif; ?>
        </div>
      </article>
    <?php endforeach; ?>
  </section>
</main>
<?php if ($items): ?>
<link rel="stylesheet" href="assets/paper-studio/host.css?v=087">
<script src="assets/paper-studio/host.js?v=087"></script>
<script>
window.PG3DBuiltinRuleLibrary = <?= json_encode($builtinRuleLibrary, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?>;
const galleryPublishedItems = <?= json_encode(array_map(function ($item) {
    return [
        'id' => (string) $item['id'],
        'backend' => (string) ($item['backend'] ?? ''),
        'title' => (string) $item['title'],
        'username' => (string) $item['username'],
        'published' => substr((string) ($item['published_at'] ?: $item['updated_at']), 0, 19) . ' UTC',
        'content' => (string) $item['content'],
    ];
}, $items), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?>;

window.addEventListener('DOMContentLoaded', () => {
  const frame = document.getElementById('galleryViewerFrame');
  const stage = document.getElementById('galleryViewerStage');
  const titleEl = document.getElementById('galleryViewerTitle');
  const metaEl = document.getElementById('galleryViewerMeta');
  const openLink = document.getElementById('galleryOpenViewerLink');
  const copyLink = document.getElementById('galleryCopyLink');
  const prevButtons = Array.from(document.querySelectorAll('#galleryPrevBtn'));
  const nextButtons = Array.from(document.querySelectorAll('#galleryNextBtn'));
  const cards = Array.from(document.querySelectorAll('[data-gallery-item]'));
  let currentIndex = 0;
  let autoAdvanceTimer = null;
  let isTransitioning = false;
  let autoAdvancePaused = false;
  const studio = new PaperStudioHost(frame);
  const AUTO_ADVANCE_MS = 4000;
  const FADE_MS = 260;

  function setSelectedCard(id) {
    cards.forEach((card) => {
      card.classList.toggle('is-selected', String(card.dataset.fileId || '') === String(id || ''));
    });
  }

  function updateButtonState() {
    const disabled = galleryPublishedItems.length <= 1 || isTransitioning;
    [...prevButtons, ...nextButtons].forEach((button) => {
      button.disabled = disabled;
      button.setAttribute('aria-disabled', disabled ? 'true' : 'false');
    });
  }

  function writeItemIntoViewer(item) {
    studio.published(item);
    titleEl.textContent = item.title || 'Untitled grammar';
    metaEl.textContent = 'By ' + (item.username || 'unknown') + ' · Published ' + (item.published || '');
    openLink.href = 'view.php?id=' + encodeURIComponent(item.id);
    if (copyLink) copyLink.href = 'editor.php?copy=' + encodeURIComponent(item.id);
    setSelectedCard(item.id);
    currentIndex = Math.max(0, galleryPublishedItems.findIndex((entry) => String(entry.id || '') === String(item.id || '')));
  }

  function transitionToItem(item, options = {}) {
    if (!item || isTransitioning) return;
    const animate = options.animate !== false;
    isTransitioning = animate;
    updateButtonState();
    const finalize = () => {
      writeItemIntoViewer(item);
      stage.classList.add('is-visible');
      stage.classList.remove('is-fading');
      window.setTimeout(() => {
        isTransitioning = false;
        updateButtonState();
      }, animate ? FADE_MS : 0);
    };
    if (!animate) {
      finalize();
      return;
    }
    stage.classList.remove('is-visible');
    stage.classList.add('is-fading');
    window.setTimeout(finalize, FADE_MS);
  }

  function getItemByIndex(index) {
    const total = galleryPublishedItems.length;
    if (!total) return null;
    const normalized = ((index % total) + total) % total;
    return galleryPublishedItems[normalized] || null;
  }

  function queueByOffset(offset, options = {}) {
    const targetItem = getItemByIndex(currentIndex + offset);
    if (!targetItem) return;
    transitionToItem(targetItem, options);
  }

  function resetAutoAdvance() {
    if (autoAdvanceTimer) window.clearInterval(autoAdvanceTimer);
    if (autoAdvancePaused || galleryPublishedItems.length <= 1) {
      autoAdvanceTimer = null;
      return;
    }
    autoAdvanceTimer = window.setInterval(() => {
      if (!document.hidden && !autoAdvancePaused) queueByOffset(1, { animate: true });
    }, AUTO_ADVANCE_MS);
  }


  function pauseAdvance() {
    autoAdvancePaused = true;
    stage.classList.add('is-hovered');
    if (autoAdvanceTimer) {
      window.clearInterval(autoAdvanceTimer);
      autoAdvanceTimer = null;
    }
  }
  stage.addEventListener('mouseenter', pauseAdvance);
  frame.addEventListener('load', () => {
    frame.contentDocument.addEventListener('pointerdown', pauseAdvance);
    frame.contentDocument.addEventListener('keydown', pauseAdvance);
  });

  stage.addEventListener('mouseleave', () => {
    autoAdvancePaused = false;
    stage.classList.remove('is-hovered');
    resetAutoAdvance();
  });

  stage.classList.add('is-visible');
  transitionToItem(galleryPublishedItems[0], { animate: false });
  resetAutoAdvance();

  cards.forEach((card) => {
    const item = galleryPublishedItems.find((entry) => String(entry.id || '') === String(card.dataset.fileId || ''));
    const previewBtn = card.querySelector('.gallery-preview-btn');
    const activate = () => {
      if (!item) return;
      transitionToItem(item, { animate: true });
      frame.scrollIntoView({ behavior: 'smooth', block: 'start' });
      resetAutoAdvance();
    };
    card.addEventListener('click', (event) => {
      if (event.target.closest('a, button')) return;
      activate();
    });
    previewBtn?.addEventListener('click', activate);
  });

  prevButtons.forEach((button) => {
    button.addEventListener('click', () => {
      queueByOffset(-1, { animate: true });
      resetAutoAdvance();
    });
  });

  nextButtons.forEach((button) => {
    button.addEventListener('click', () => {
      queueByOffset(1, { animate: true });
      resetAutoAdvance();
    });
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (autoAdvanceTimer) {
        window.clearInterval(autoAdvanceTimer);
        autoAdvanceTimer = null;
      }
    } else {
      resetAutoAdvance();
    }
  });

  updateButtonState();
});
</script>
<?php endif; ?>
<?php render_footer(); ?>
