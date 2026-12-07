<?php
// Shared helpers for SYFX (no database needed — JSON files)
declare(strict_types=1);
if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === 'lib.php') { http_response_code(404); exit; }

const ROOT = __DIR__ . '/..';
const CONTENT_FILE = ROOT . '/data/content.json';
const PRIV = ROOT . '/private';
const MESSAGES_FILE = PRIV . '/messages.json';
const AUTH_FILE = PRIV . '/auth.json';
const UPLOAD_DIR = ROOT . '/uploads';

function json_out($data, int $code = 200): void {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function read_json(string $file, $default = []) {
    if (!is_file($file)) return $default;
    $raw = file_get_contents($file);
    $d = json_decode($raw ?: '', true);
    return is_array($d) ? $d : $default;
}

function write_json(string $file, $data): bool {
    if (!is_dir(dirname($file))) mkdir(dirname($file), 0755, true);
    $tmp = $file . '.tmp';
    $ok = file_put_contents($tmp, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES), LOCK_EX);
    return $ok !== false && rename($tmp, $file);
}

function client_ip(): string { return $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'; }

/** Simple file-based rate limit: max $max hits per $window seconds per IP+bucket */
function rate_limited(string $bucket, int $max, int $window): bool {
    $f = PRIV . '/ratelimit.json';
    $all = read_json($f);
    $key = $bucket . ':' . hash('sha256', client_ip());
    $now = time();
    $hits = array_values(array_filter($all[$key] ?? [], fn($t) => $t > $now - $window));
    if (count($hits) >= $max) return true;
    $hits[] = $now;
    $all[$key] = $hits;
    foreach ($all as $k => $v) { if (!$v || max($v) < $now - 86400) unset($all[$k]); }
    write_json($f, $all);
    return false;
}

function clean(string $s, int $max): string {
    $s = trim(strip_tags($s));
    return function_exists('mb_substr') ? mb_substr($s, 0, $max) : substr($s, 0, $max);
}
