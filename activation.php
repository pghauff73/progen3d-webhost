<?php
require __DIR__ . '/includes/bootstrap.php';
require __DIR__ . '/includes/web_activation.php';
require_login();
header('Cache-Control: private, no-store');
$user = current_user();
$uid = (string) $user['uid'];
$email = (string) $user['email'];
$verified = !empty($user['email_verified']);
$post = $_SERVER['REQUEST_METHOD'] === 'POST';
if ($post) verify_csrf();
$active = null;
$message = '';
try {
    if (!$verified) throw new DomainException('Verify your account email before requesting or entering a key.');
    $record = pg_activation_record($uid, function (array $record) use ($post, $email) {
        if (!$post) return $record;
        $action = $_POST['action'] ?? '';
        if ($action === 'apply') {
            if (time() < ($record['retry'] ?? 0)) {
                throw new DomainException('Please wait before sending another request.');
            }
            $sent = pg_send_application($email);
            $record['retry'] = time() + ($sent ? 3600 : 60);
            flash_set($sent ? 'success' : 'error', $sent
                ? 'Application accepted by the mail service. Look for an email after administrator review.'
                : 'The mail service did not accept your request. Try again later.');
        } elseif ($action === 'activate') {
            $key = $_POST['key'] ?? '';
            if (!is_string($key) || strlen($key) > 600) throw new DomainException('Check the key length.');
            $key = preg_replace('/\s+/', '', $key);
            pg_verify($key, $email);
            $record['key'] = $key;
            flash_set('success', 'ProGen3D Web activated for this account.');
        } elseif ($action === 'remove') {
            unset($record['key']);
            flash_set('success', 'Activation removed from your account.');
        } else {
            throw new DomainException('Unknown activation action.');
        }
        return $record;
    });
    if (!$post && isset($record['key'])) $active = pg_verify($record['key'], $email);
} catch (DomainException $error) {
    $message = $error->getMessage();
} catch (Throwable $error) {
    $message = 'Activation is temporarily unavailable. Contact the site administrator.';
}
if ($post) {
    if ($message !== '') flash_set('error', $message);
    app_redirect('activation.php', 303);
}
render_header('Web activation', 'account');
?>
<main class="site-shell page-shell">
  <section class="page-heading"><div><span class="page-kicker">Paper Studio</span>
    <h1>Web activation</h1><p class="page-intro">Activation confirms your approved status. Existing tools remain available.</p>
  </div><a class="btn btn-secondary" href="account.php">Account</a></section>
  <section class="panel">
    <h2><?= $active ? 'Activated · ' . e($active['id']) : 'Web activation request' ?></h2>
    <p><?= e($email) ?></p>
    <?php if ($message): ?><p role="alert"><?= e($message) ?></p><?php endif; ?>
    <?php if ($active): ?>
      <p><?= $active['expires'] ? 'Expires ' . e(gmdate('Y-m-d H:i', $active['expires'])) . ' UTC' : 'No expiry' ?></p>
      <form method="post"><input type="hidden" name="csrf_token" value="<?= e(csrf_token()) ?>">
        <button class="btn btn-secondary" name="action" value="remove">Remove account activation</button></form>
    <?php elseif ($verified): ?>
      <p>Send your verified address and application code to the administrator. You will receive a key by email if approved.</p>
      <form method="post"><input type="hidden" name="csrf_token" value="<?= e(csrf_token()) ?>">
        <button class="btn btn-primary" name="action" value="apply">Email application</button></form>
    <?php endif; ?>
  </section>
  <?php if ($verified): ?>
  <section class="panel">
    <h2>Enter an approved key</h2>
    <form method="post" class="stack-actions"><input type="hidden" name="csrf_token" value="<?= e(csrf_token()) ?>">
      <label for="key">Key issued for your verified email</label>
      <textarea class="text-input" id="key" name="key" maxlength="600" rows="5" required autocomplete="off" spellcheck="false" placeholder="PGWEB1.…"></textarea>
      <button class="btn btn-primary" name="action" value="activate">Verify and activate</button>
    </form>
  </section>
  <?php endif; ?>
</main>
<?php render_footer(); ?>
