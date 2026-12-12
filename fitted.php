<?php
require __DIR__ . '/includes/bootstrap.php';
$models = json_decode(file_get_contents(__DIR__ . '/assets/fitted/catalogue.json'), true, 512, JSON_THROW_ON_ERROR);
$groups = ['All' => count($models)] + array_count_values(array_column($models, 'category'));
$selected = $_GET['category'] ?? 'All';
if (!is_string($selected) || !isset($groups[$selected])) {
    $selected = 'All';
}
render_header('Fitted grammars', 'examples', ['extra_head' => '<link rel="stylesheet" href="assets/fitted.css">']);
?>
<main class="site-shell page-shell fits">
  <section class="page-heading">
    <div>
      <span class="page-kicker">PixelField / ScreenArray</span>
      <h1>Fitted grammars</h1>
      <p class="page-intro">Explore <?= count($models) ?> models fitted to <?= array_sum(array_column($models, 'views')) ?> reference views. Open a .p3d file in ProGen3D Desktop and edit the three scale factors in Start to change width, height and depth.</p>
    </div>
    <a class="btn btn-primary" href="assets/fitted/progen3d-fits.zip" download>Download all <?= count($models) ?> (.zip)</a>
  </section>
  <nav class="fit-groups" aria-label="Filter fitted grammars">
    <?php foreach ($groups as $group => $count): ?>
      <a class="btn <?= $selected === $group ? 'btn-primary' : 'btn-secondary' ?>" <?= $selected === $group ? 'aria-current="page"' : '' ?> href="fitted.php?category=<?= rawurlencode($group) ?>"><?= e($group) ?> (<?= $count ?>)</a>
    <?php endforeach; ?>
  </nav>
  <details class="fit-guide">
    <summary>How to read the fit scores</summary>
    <p>Each score measures the overlap between the model silhouette and the reference mask after centring and scaling. ScreenArray divides their intersection by their union and averages over the fitted views. Scores below 60% are marked as rough fits.</p>
    <p>Depth, hidden parts and physical dimensions remain estimates. Colours are illustrative. The ZIP includes camera and parameter files for each model.</p>
  </details>
  <section class="fit-cards" aria-label="Grammar downloads">
    <?php foreach ($models as $model):
        if ($selected !== 'All' && $selected !== $model['category']) continue;
        $path = 'assets/fitted/' . rawurlencode($model['id']);
    ?>
      <article class="panel fit-card" id="<?= e($model['id']) ?>">
        <img src="<?= $path ?>.webp" alt="<?= e($model['title']) ?> model" loading="lazy">
        <span class="page-kicker"><?= e($model['category']) ?></span>
        <h2><?= e($model['title']) ?></h2>
        <p><?= number_format($model['iou'] * 100, 1) ?>% overlap · <?= $model['views'] ?> <?= $model['views'] === 1 ? 'view' : 'views' ?>
          <?php if ($model['iou'] < 0.6): ?><strong>Rough fit</strong><?php endif; ?>
        </p>
        <div class="fit-actions">
          <a class="btn btn-secondary" download href="<?= $path ?>.p3d" aria-label="Download <?= e($model['title']) ?> grammar">Download .p3d</a>
          <?php if ($model['source']): ?><a href="<?= e($model['source']) ?>">Reference</a><?php endif; ?>
        </div>
      </article>
    <?php endforeach; ?>
  </section>
</main>
<?php render_footer(); ?>
