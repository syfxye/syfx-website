<?php
require __DIR__ . '/../api/lib.php';

session_name('syfx_admin');
session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'httponly' => true, 'samesite' => 'Strict', 'secure' => !empty($_SERVER['HTTPS'])]);
session_start();

$action = $_GET['action'] ?? '';
$auth = read_json(AUTH_FILE, null);
$logged = !empty($_SESSION['uid']) && $auth && ($_SESSION['uid'] === ($auth['uid'] ?? ''));

function need_post(): void { if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_out(['ok' => false, 'error' => 'method'], 405); }
function body(): array { $d = json_decode(file_get_contents('php://input') ?: '', true); return is_array($d) ? $d : $_POST; }
function csrf_check(): void {
    $t = $_SERVER['HTTP_X_CSRF'] ?? '';
    if (!$t || !hash_equals($_SESSION['csrf'] ?? '', $t)) json_out(['ok' => false, 'error' => 'انتهت الجلسة، أعد تسجيل الدخول'], 403);
}
function strong_enough(string $p): bool { return strlen($p) >= 10; }

switch ($action) {
    case 'status':
        if ($logged && empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(16));
        json_out(['ok' => true, 'setup' => $auth !== null, 'logged' => $logged, 'user' => $logged ? $auth['user'] : null, 'csrf' => $logged ? $_SESSION['csrf'] : null]);

    case 'setup': // first run only: create the admin account
        need_post();
        if ($auth !== null) json_out(['ok' => false, 'error' => 'تم الإعداد مسبقاً'], 403);
        $b = body();
        $user = clean($b['user'] ?? '', 40);
        $pass = (string)($b['pass'] ?? '');
        if ($user === '' || !strong_enough($pass)) json_out(['ok' => false, 'error' => 'اسم المستخدم مطلوب وكلمة المرور 10 أحرف على الأقل'], 422);
        $auth = ['user' => $user, 'hash' => password_hash($pass, PASSWORD_DEFAULT), 'uid' => bin2hex(random_bytes(12))];
        if (!write_json(AUTH_FILE, $auth)) json_out(['ok' => false, 'error' => 'تعذّر الحفظ: تحقق من صلاحيات مجلد private'], 500);
        session_regenerate_id(true);
        $_SESSION['uid'] = $auth['uid']; $_SESSION['csrf'] = bin2hex(random_bytes(16));
        json_out(['ok' => true]);

    case 'login':
        need_post();
        if (rate_limited('login', 8, 900)) json_out(['ok' => false, 'error' => 'محاولات كثيرة، انتظر 15 دقيقة'], 429);
        $b = body();
        if (!$auth || !hash_equals($auth['user'], (string)($b['user'] ?? '')) || !password_verify((string)($b['pass'] ?? ''), $auth['hash'])) {
            usleep(400000);
            json_out(['ok' => false, 'error' => 'بيانات الدخول غير صحيحة'], 401);
        }
        session_regenerate_id(true);
        $_SESSION['uid'] = $auth['uid']; $_SESSION['csrf'] = bin2hex(random_bytes(16));
        json_out(['ok' => true]);

    case 'logout':
        $_SESSION = []; session_destroy();
        json_out(['ok' => true]);
}

// ---- everything below requires login ----
if (!$logged) json_out(['ok' => false, 'error' => 'غير مصرح'], 401);

switch ($action) {
    case 'get':
        json_out(['ok' => true, 'content' => read_json(CONTENT_FILE)]);

    case 'save':
        need_post(); csrf_check();
        $raw = file_get_contents('php://input') ?: '';
        if (strlen($raw) > 2_000_000) json_out(['ok' => false, 'error' => 'المحتوى كبير جداً'], 413);
        $d = json_decode($raw, true);
        if (!is_array($d) || !isset($d['site'], $d['contact'])) json_out(['ok' => false, 'error' => 'بيانات غير صالحة'], 422);
        // backup previous version (keep last 20)
        $bk = PRIV . '/backups';
        if (!is_dir($bk)) mkdir($bk, 0755, true);
        if (is_file(CONTENT_FILE)) copy(CONTENT_FILE, $bk . '/content-' . date('Ymd-His') . '.json');
        $files = glob($bk . '/content-*.json') ?: [];
        sort($files);
        foreach (array_slice($files, 0, max(0, count($files) - 20)) as $old) @unlink($old);
        if (!write_json(CONTENT_FILE, $d)) json_out(['ok' => false, 'error' => 'تعذّر الحفظ: تحقق من صلاحيات مجلد data'], 500);
        json_out(['ok' => true]);

    case 'upload':
        need_post(); csrf_check();
        $f = $_FILES['file'] ?? null;
        if (!$f || $f['error'] !== UPLOAD_ERR_OK) json_out(['ok' => false, 'error' => 'فشل الرفع'], 400);
        if ($f['size'] > 5 * 1024 * 1024) json_out(['ok' => false, 'error' => 'الحد الأقصى 5MB'], 413);
        $info = @getimagesize($f['tmp_name']);
        $types = [IMAGETYPE_JPEG => 'jpg', IMAGETYPE_PNG => 'png', IMAGETYPE_WEBP => 'webp', IMAGETYPE_GIF => 'gif'];
        if (!$info || !isset($types[$info[2]])) json_out(['ok' => false, 'error' => 'الصيغ المسموحة: JPG, PNG, WEBP, GIF'], 415);
        $dir = UPLOAD_DIR . '/' . date('Y-m');
        if (!is_dir($dir)) mkdir($dir, 0755, true);
        $name = bin2hex(random_bytes(8)) . '.' . $types[$info[2]];
        if (!move_uploaded_file($f['tmp_name'], "$dir/$name")) json_out(['ok' => false, 'error' => 'تعذّر حفظ الملف'], 500);
        json_out(['ok' => true, 'url' => 'uploads/' . date('Y-m') . '/' . $name]);

    case 'messages':
        json_out(['ok' => true, 'messages' => read_json(MESSAGES_FILE)]);

    case 'message':
        need_post(); csrf_check();
        $b = body(); $id = (string)($b['id'] ?? ''); $op = $b['op'] ?? '';
        $all = read_json(MESSAGES_FILE);
        if ($op === 'delete') $all = array_values(array_filter($all, fn($m) => $m['id'] !== $id));
        else foreach ($all as &$m) if ($m['id'] === $id) $m['read'] = ($op === 'read');
        unset($m);
        write_json(MESSAGES_FILE, $all);
        json_out(['ok' => true]);

    case 'password':
        need_post(); csrf_check();
        $b = body();
        if (!password_verify((string)($b['old'] ?? ''), $auth['hash'])) json_out(['ok' => false, 'error' => 'كلمة المرور الحالية غير صحيحة'], 401);
        if (!strong_enough((string)($b['new'] ?? ''))) json_out(['ok' => false, 'error' => 'كلمة المرور الجديدة 10 أحرف على الأقل'], 422);
        $auth['hash'] = password_hash((string)$b['new'], PASSWORD_DEFAULT);
        $auth['uid'] = bin2hex(random_bytes(12)); // log out other sessions
        write_json(AUTH_FILE, $auth);
        $_SESSION['uid'] = $auth['uid'];
        json_out(['ok' => true]);

    case 'backups':
        $files = array_map('basename', glob(PRIV . '/backups/content-*.json') ?: []);
        rsort($files);
        json_out(['ok' => true, 'backups' => $files]);

    case 'restore':
        need_post(); csrf_check();
        $n = basename((string)(body()['file'] ?? ''));
        $p = PRIV . '/backups/' . $n;
        if (!preg_match('/^content-[\d-]+\.json$/', $n) || !is_file($p)) json_out(['ok' => false, 'error' => 'نسخة غير موجودة'], 404);
        copy($p, CONTENT_FILE);
        json_out(['ok' => true]);
}

json_out(['ok' => false, 'error' => 'unknown action'], 400);
