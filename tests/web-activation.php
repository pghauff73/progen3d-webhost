<?php
declare(strict_types=1);
if (PHP_SAPI !== "cli") { http_response_code(404); exit; }
define('APP_ROOT', dirname(__DIR__));
define('ADMIN_NOTIFY_EMAIL', 'admin@example.org');
$storage = sys_get_temp_dir() . '/pg-test-' . bin2hex(random_bytes(10));
mkdir($storage, 0700);
function app_storage_dir(): string { global $storage; return $storage; }
function send_app_email($to, $subject, $body, $reply): bool {
    global $mail;
    $mail = compact('to','subject','body','reply');
    return true;
}
function check($pass): void { if (!$pass) throw new RuntimeException('Check failed'); }
function reject(callable $test): void {
    try { $test(); } catch (DomainException $error) { return; }
    throw new RuntimeException('Expected rejection');
}
// Substitute an ephemeral public key in an isolated, temporary test copy.
$pair = sodium_crypto_sign_keypair();
$public = sodium_bin2base64(sodium_crypto_sign_publickey($pair), SODIUM_BASE64_VARIANT_URLSAFE_NO_PADDING);
$module = file_get_contents(APP_ROOT . '/includes/web_activation.php');
file_put_contents($storage . '/test.php', preg_replace("/const PG_WEB_PUBLIC = '[^']+';/", "const PG_WEB_PUBLIC = '$public';", $module));
require $storage . '/test.php';
try {
    $email = 'user+sample@example.org';
    check(pg_send_application($email));
    check($mail['to'] === ADMIN_NOTIFY_EMAIL && $mail['reply'] === $email);
    check(preg_match('/PGREQ1\.[\w-]{22}\.[\w-]{43}/', $mail['body'], $matches));
    check(str_contains($mail['body'], PG_WEB_DESK . '#' . $matches[0]));
    $base = str_replace('PGREQ1.', 'PGWEB1.', $matches[0]);
    $issue = function(int $expires) use ($base,$pair) {
        $body = $base . '.' . time() . '.' . $expires . '.a3d23146-586a-43ab-8513-552aa9727985';
        return $body . '.' . pg_encode(sodium_crypto_sign_detached($body,sodium_crypto_sign_secretkey($pair)));
    };
    $key = $issue(0);
    check(pg_verify($key, $email)['expires'] === 0);
    reject(fn()=>pg_verify($key, 'other@example.org'));
    reject(fn()=>pg_verify($issue(time()-1), $email));
    reject(fn()=>pg_verify(str_replace('.0.', '.1234567890.', $key), $email));
    reject(fn()=>pg_send_application("test@example.org\r\nCc: x@example.org"));
    pg_activation_record('test', fn($old)=>['key'=>$key]);
    check(pg_activation_record('test',fn($old)=>$old)['key']===$key);
    check(pg_activation_record('different',fn($old)=>$old)===[]);
    pg_activation_record('test',fn($old)=>[]);
    check(pg_activation_record('test',fn($old)=>$old)===[]);
    echo "PASS simulated mail, signatures, expiry, tampering and account isolation\n";
} finally {
    foreach (glob($storage.'/web-activations/*') as $path) unlink($path);
    if (is_dir($storage.'/web-activations')) rmdir($storage.'/web-activations');
    unlink($storage.'/test.php');
    rmdir($storage);
}
