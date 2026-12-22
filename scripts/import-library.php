<?php
declare(strict_types=1);
// php scripts/import-library.php input.txt > season.json
// Настройки для списка с постоянным названием турнира или без номера тура.
$tournamentPrefix = '';
$defaultRound = '1 тур';
$defaultSex = 'мужчины';
$discipline = 'auto'; // auto, 7 или 15; можно также передать --7 или --15.

function report(string $text): void { fwrite(STDERR, $text . PHP_EOL); }
if (empty($argv[1]) || !is_readable($argv[1])) {
    report('Запуск: php import-library.php список.txt [--7|--15] > season.json');
    exit(1);
}
$lines = file($argv[1], FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
if ($lines === false) exit(1);
$sevens = in_array('--7', $argv, true) || ($discipline === '7');
if (!$sevens && !in_array('--15', $argv, true) && $discipline === 'auto') {
    $sevens = (bool) preg_match('/регби[- ]7|\((мужчины|женщины|юноши|девушки)\)/ui', implode("\n", $lines));
}
$weeks = $ids = $seen = $years = $words = [];
$errors = 0;
foreach ($lines as $offset => $raw) {
    $line = trim(str_replace("\xEF\xBB\xBF", '', $raw));
    if ($line === '') continue;
    $lineNo = $offset + 1;
    if (!preg_match('~^(.*?)\s+[-—–]\s+https?://(?:vkvideo\.ru|vk\.ru|vk\.com)/?video(-?\d+)_(\d+)(?:[?#]\S*)?$~uiD', $line, $entry)
        || !preg_match('/(?:^|[.\s])((?:\d{1,2}\.)?\d{1,2}\.\d{4})\.?$/u', $entry[1], $date, PREG_OFFSET_CAPTURE)) {
        report("Строка $lineNo: проверьте дату и ссылку VK."); ++$errors; continue;
    }
    $when = $date[1][0];
    $parts = array_map('intval', explode('.', $when));
    $year = end($parts);
    if (!checkdate($parts[count($parts)-2], count($parts) === 3 ? $parts[0] : 1, $year)) {
        report("Строка $lineNo: неверная дата $when."); ++$errors; continue;
    }
    $title = rtrim(substr($entry[1], 0, $date[1][1]), " .\t");
    if ($tournamentPrefix !== '' && strpos($title, $tournamentPrefix) === 0)
        $title = ltrim(substr($title, strlen($tournamentPrefix)), " .\t");
    $round = $defaultRound;
    if (preg_match('/^((?:[^.]+?,\s*)?\d+\s+тур)\.\s*/ui', $title, $tour)) {
        $round = $tour[1]; $title = substr($title, strlen($tour[0]));
    }
    $stageRe = '/\b(?:(?:четверть|полу)?финал\w*|1\/\d+\s+финала|(?:матч\w*\s+)?за\s+\d+(?:\s*[-–—]\s*\d+)?(?:-е)?\s+мест\w*|плей[- ]офф)\b/ui';
    $playoff = preg_match($stageRe, $title, $stage);
    preg_match('/\((мужчины|женщины|юноши|девушки)\)/ui', $title, $gender);
    if ($sevens) {
        $group = $round . ' · ' . ($gender[1] ?? $defaultSex) . ' · ' . ($playoff ? 'Плей-офф' : 'Групповой этап');
    } else {
        preg_match('/\b\d+\s+тур\b/ui', $title, $roundInTitle);
        $group = $stage[0] ?? $roundInTitle[0] ?? $round;
    }
    $pair = preg_replace([$stageRe, '/\([^)]*\)/u'], '', $title);
    $pair = trim(preg_replace('/^.*\.\s*/u', '', $pair));
    if (!preg_match('/\s[-–—]\s/u', $pair) && preg_match('/[-–—]/u', $pair))
        report("Строка $lineNo: проверьте пробелы между командами — $pair");
    if (preg_match('/\.(?![\s\d]|$)/u', $title)) report("Строка $lineNo: после точки нужен пробел.");
    preg_match_all('/\p{L}+(?:[-’\x27]\p{L}+)*/u', $pair, $tokens);
    foreach ($tokens[0] as $word) $words[$word] = ($words[$word] ?? 0) + 1;
    $key = $entry[2].'_'.$entry[3];
    if (isset($seen[$key])) {report("Строка $lineNo: повтор ссылки $key.");continue;}
    $seen[$key] = true; $years[$year] = true;
    if (!isset($weeks[$group])) $weeks[$group] = ['id'=>(string)(count($weeks)+1),'name'=>$group,'data'=>[]];
    $identity = $group."\t".$pair."\t".$when;
    if (!isset($ids[$identity])) $ids[$identity] = (string)(count($weeks[$group]['data'])+1);
    $weeks[$group]['data'][] = ['num'=>$ids[$identity],'name'=>$title,'link'=>'https://vkvideo.ru/video'.$key,'date'=>$when];
}
if ($errors || !$years) { report('Исправьте список и повторите импорт.'); exit(1); }
$years = array_keys($years); sort($years);
$first = $years[0]; $last = end($years);
$season = $first === $last ? (string)$first : $first . ($last === $first+1 ? '/' : '-') . substr((string)$last,-2);
echo json_encode(['seasons'=>['year'=>$season,'weeks'=>array_values($weeks)]], JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR), PHP_EOL;
$rare = array_filter($words, static fn($n) => $n <= 2); ksort($rare);
report('Слова, встретившиеся до двух раз: '.implode(', ',array_map(static fn($k,$n)=>"$k ($n)",array_keys($rare),$rare)));
