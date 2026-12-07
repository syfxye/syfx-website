<?php
require __DIR__ . '/lib.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') json_out(['ok' => false, 'error' => 'method'], 405);
if (!empty($_POST['website'])) json_out(['ok' => true]); // honeypot: silently accept bots
if (rate_limited('contact', 5, 3600)) json_out(['ok' => false, 'error' => 'محاولات كثيرة، حاول لاحقاً'], 429);

$name = clean($_POST['name'] ?? '', 80);
$contact = clean($_POST['contact'] ?? '', 120);
$message = clean($_POST['message'] ?? '', 2000);
if ($name === '' || $contact === '' || $message === '') json_out(['ok' => false, 'error' => 'بيانات ناقصة'], 422);

$msg = [
    'id' => bin2hex(random_bytes(6)),
    'date' => date('c'),
    'name' => $name,
    'contact' => $contact,
    'service' => clean($_POST['service'] ?? '', 120),
    'budget' => clean($_POST['budget'] ?? '', 60),
    'message' => $message,
    'read' => false,
];

$all = read_json(MESSAGES_FILE);
array_unshift($all, $msg);
$all = array_slice($all, 0, 1000);
if (!write_json(MESSAGES_FILE, $all)) json_out(['ok' => false, 'error' => 'storage'], 500);

// Email notification (works on Hostinger when the domain email is set up)
$content = read_json(CONTENT_FILE);
$to = $content['contact']['email'] ?? '';
if ($to && filter_var($to, FILTER_VALIDATE_EMAIL)) {
    $host = preg_replace('/[^a-z0-9.\-]/i', '', $_SERVER['HTTP_HOST'] ?? 'localhost');
    $body = "طلب جديد من موقع SYFX\n\nالاسم: {$msg['name']}\nالتواصل: {$msg['contact']}\nالخدمة: {$msg['service']}\nالميزانية: {$msg['budget']}\n\n{$msg['message']}\n";
    $headers = "From: SYFX Website <no-reply@{$host}>\r\nContent-Type: text/plain; charset=UTF-8";
    @mail($to, '=?UTF-8?B?' . base64_encode('طلب جديد من الموقع: ' . $msg['name']) . '?=', $body, $headers);
}

json_out(['ok' => true]);
