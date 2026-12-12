<?php
require __DIR__ . '/includes/bootstrap.php';
$user = current_user();
render_header('Home', 'home');
?>
<main class="site-shell studio-home">
  <section class="hero-main studio-intro">
    <div class="studio-welcome">
      <span class="studio-version">Paper Studio 0.87</span>
      <h1>Build 3D models<br>with <em>grammar.</em></h1>
      <p>Write a rule, inspect the geometry and watch it move. Save your designs privately or share them in the gallery.</p>
      <div class="hero-actions">
        <a class="btn btn-primary" href="<?= $user ? 'editor.php' : 'register.php' ?>"><?= $user ? 'Open editor' : 'Create account' ?> <img src="assets/studio-arrow.svg" width="12" height="12" alt=""></a>
        <a class="btn btn-secondary" href="gallery.php">Browse gallery</a>
      </div>
    </div>
    <figure class="studio-showcase" aria-label="Model previews">
      <img id="studioCover" src="assets/paper-studio/modules/covers/native-kinetic-assembly.webp" alt="Kinetic assembly" width="320" height="320">
      <figcaption>
        <button type="button" data-step="-1" aria-label="Previous model">‹</button>
        <strong aria-live="polite" id="studioCaption">Kinetic assembly</strong>
        <button type="button" data-step="1" aria-label="Next model">›</button>
      </figcaption>
    </figure>
  </section>

  <section aria-labelledby="workspace">
    <h2 id="workspace">Workspace</h2>
    <div class="launchpad-grid">
      <a class="route-card" href="editor.php">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 7 9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10"/></svg>
        <strong>Editor</strong>
        <p>Write rules, adjust materials and simulate motion.</p>
      </a>
      <a class="route-card" href="files.php">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 18V6q0-2 2-2h6l3 3h7q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z M2 10h20"/></svg>
        <strong>My files</strong>
        <p>Reopen a draft or manage published models.</p>
      </a>
      <a class="route-card" href="gallery.php">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z"/></svg>
        <strong>Gallery</strong>
        <p>Explore shared models and copy their grammars.</p>
      </a>
    </div>
  </section>
  <section aria-labelledby="learn">
    <h2 id="learn">Learn Paper Studio</h2>
    <div class="knowledge-grid">
      <a class="panel" href="docs.php"><strong>Documentation</strong><p>Follow a model from its first rule to publication.</p></a>
      <a class="panel" href="reference.php"><strong>Grammar reference</strong><p>Look up operators, parameters and transforms.</p></a>
      <a class="panel" href="fitted.php"><strong>Fitted grammars</strong><p>Download furniture, lighting and jewellery models for ProGen3D Desktop.</p></a>
      <a class="panel" href="examples.php"><strong>Examples</strong><p>Try a working grammar and change one rule at a time.</p></a>
    </div>
  </section>
</main>
<?php render_footer(); ?>
