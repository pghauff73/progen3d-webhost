<?php
declare(strict_types=1);

// Only a verification key belongs on the webhost. Signing requires the private desk.
const PG_WEB_PUBLIC = '5c3gr9mr6v1Ei5kWQf7F_lZ_oiZisNKhXcB6Q062zGk';
const PG_WEB_DESK = 'https://progen3d-key-desk.pamela-hauff.chatgpt.site/';

function pg_encode(string $bytes): string
{
    return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '=');
}

function pg_decode(string $encoded): string
{
    $bytes = base64_decode(strtr($encoded, '-_', '+/'), true);
    if ($bytes === false || pg_encode($bytes) !== $encoded) {
        throw new DomainException('Invalid encoding. Paste the complete activation key.');
    }
    return $bytes;
}

function pg_address(string $email): string
{
    $email = strtolower(trim($email));
    if (strlen($email) > 254 || !preg_match('/\A[-a-z0-9._+]+@[a-z0-9.-]+\.[a-z]{2,}\z/', $email)) {
        throw new DomainException('Check your verified account email.');
    }
    return $email;
}

function pg_binding(string $nonce, string $email): string
{
    return pg_encode(hash('sha256', 'ProGen3D-Web|' . $nonce . '|' . pg_address($email), true));
}

function pg_application(string $email): string
{
    $nonce = pg_encode(random_bytes(16));
    return 'PGREQ1.' . $nonce . '.' . pg_binding($nonce, $email);
}

function pg_verify(string $token, string $email): array
{
    if (!function_exists('sodium_crypto_sign_verify_detached')) {
        throw new RuntimeException('PHP sodium is required.');
    }
    if (!preg_match('/\APGWEB1\.([\w-]{22})\.([\w-]{43})\.(\d{10})\.(0|\d{10})\.([0-9a-f-]{36})\.([\w-]{86})\z/', $token, $m)
        || !sodium_crypto_sign_verify_detached(pg_decode($m[6]), substr($token, 0, -87), pg_decode(PG_WEB_PUBLIC))) {
        throw new DomainException('Invalid signature. Paste the complete approved key.');
    }
    if (!hash_equals(pg_binding($m[1], $email), $m[2])) {
        throw new DomainException('This key does not match your email.');
    }
    if ((int) $m[3] > time() + 300) {
        throw new DomainException('This key is not valid yet.');
    }
    if ((int) $m[4] && (int) $m[4] <= time()) {
        throw new DomainException('This key has expired. Request a new one.');
    }
    return ['id' => substr($m[5], 0, 8), 'expires' => (int) $m[4]];
}

// A separate lock protects the cooldown and atomic record replacement.
function pg_activation_record(string $uid, callable $operation): array
{
    if ($uid === '') {
        throw new RuntimeException('Missing user ID.');
    }
    $dir = realpath(app_storage_dir());
    $root = realpath(APP_ROOT);
    $docRoot = realpath(($_SERVER["DOCUMENT_ROOT"] ?? "") ?: APP_ROOT);
    if (!$dir || !$root || !$docRoot || str_starts_with($dir . '/', $root . '/') || str_starts_with($dir . '/', $docRoot . '/')) {
        throw new RuntimeException('Activation storage must be outside the document root.');
    }
    $dir .= '/web-activations';
    if (!is_dir($dir) && !@mkdir($dir, 0700) && !is_dir($dir)) {
        throw new RuntimeException('Activation storage unavailable.');
    }
    $path = $dir . '/' . hash('sha256', $uid);
    $lock = fopen($path . '.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX)) {
        throw new RuntimeException('Activation record busy.');
    }
    try {
        $old = is_file($path) ? json_decode(file_get_contents($path), true, 8, JSON_THROW_ON_ERROR) : [];
        $new = $operation($old);
        if ($new !== $old) {
            $data = json_encode($new, JSON_THROW_ON_ERROR);
            $temp = tempnam($dir, 'pending');
            if (!$temp || file_put_contents($temp, $data) !== strlen($data) || !rename($temp, $path)) {
                if ($temp) @unlink($temp);
                throw new RuntimeException('Activation could not be saved.');
            }
        }
        return $new;
    } finally {
        fclose($lock);
    }
}

function pg_send_application(string $email): bool
{
    $email = pg_address($email);
    $code = pg_application($email);
    $body = "ProGen3D Web activation application\nVerified account: $email\nApplication code:\n$code\n\n"
        . "Open the owner desk to review this request:\n" . PG_WEB_DESK . '#' . $code;
    return send_app_email(ADMIN_NOTIFY_EMAIL, 'ProGen3D Web activation application', $body, $email);
}
