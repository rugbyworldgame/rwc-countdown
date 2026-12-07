<?php
declare(strict_types=1);

// Настройки сезона. year — строка, в том числе 2022/23 или 2020NZ.
$year = '2007';
$infoRU = 'Провинциальный чемпионат Новой Зеландии';
$infoEN = 'Air NZ Cup';
$prefix = 'Эйр НЗ Кап'; // Пустая строка, если в начале нет названия турнира.
$flat = false; // true — единый список без туров.
$stages = [
    'Групповой этап' => 'group',
    'Первый круг' => 'first',
    'Второй круг' => 'second',
    'Плей-офф' => 'playoff',
    'Четвертьфинал' => 'quarterfinal',
    'Полуфинал' => 'semifinal',
    'Матч за 3 место' => 'bronze',
    'Финал' => 'final',
];

function sectionFor(string $title, bool $flat, array $stages): array {
    if ($flat) return ['all', '', $title, 0];
    if (preg_match('/^(?:([0-9]+)\s*тур|тур\s*([0-9]+))\s*\.\s*(.+)$/iu', $title, $m)) {
        $round = (int)($m[1] !== '' ? $m[1] : $m[2]);
        return [(string)$round, "$round тур", $m[3], $round];
    }
    $position = 0;
    foreach ($stages as $label => $id) {
        if (preg_match('/^'.preg_quote($label, '/').'\s*\.\s*(.+)$/iu', $title, $m)) {
            return [$id, $label, $m[1], 1000000 + $position];
        }
        $position++;
    }
    throw new RuntimeException('Неизвестный раздел. Проверьте $prefix, $stages или $flat.');
}

function parseVideo(string $line): array {
    $pattern = '~^(.+?)\s+[—–-]\s+https?://(?:vksport\.)?(?:vkvideo\.ru|vk\.com|vk\.ru)/?video(-?\d+_\d+)/?(?:[?#]\S*)?$~iu';
    if (!preg_match($pattern, $line, $m)) {
        throw new RuntimeException('Ожидается название — ссылка VK');
    }
    return [trim($m[1]), 'https://vkvideo.ru/video'.$m[2]];
}

$lineNo = 0;
try {
    if ($argc < 2 || $argc > 3) throw new RuntimeException('php import.php input.txt [output.json]');
    $input = fopen($argv[1], 'rb');
    if (!$input) throw new RuntimeException('Не удалось открыть файл');
    $groups = $seen = $order = [];
    $duplicates = $matchCount = 0;
    while (($line = fgets($input)) !== false) {
        $lineNo++;
        if ($lineNo === 1) $line = preg_replace('/^\xEF\xBB\xBF/', '', $line);
        $line = trim($line);
        if ($line === '') continue;
        [$title, $url] = parseVideo($line);
        if ($prefix !== '') {
            $title = preg_replace('/^'.preg_quote($prefix, '/').'\s*\.\s*/iu', '', $title);
        }
        [$id, $label, $name, $rank] = sectionFor($title, $flat, $stages);
        $name = trim($name);
        if ($name === '') throw new RuntimeException('Пустое название');
        $key = preg_replace('/\s+/u', ' ', $name);
        if (isset($seen[$url])) {
            if ($seen[$url] !== [$id, $key]) throw new RuntimeException("Разные названия для $url");
            $duplicates++;
            continue;
        }
        $seen[$url] = [$id, $key];
        $groups[$id] ??= ['id'=>(string)$id, 'name'=>$label, 'data'=>[]];
        $order[$id] = $rank;
        if (!isset($numbers[$id][$key])) {
            $numbers[$id][$key] = (string)(count($numbers[$id] ?? []) + 1);
            $matchCount++;
        }
        $groups[$id]['data'][] = ['num'=>$numbers[$id][$key], 'name'=>$name, 'link'=>$url];
    }
    if (!feof($input)) throw new RuntimeException('Ошибка чтения');
    if (!$groups) throw new RuntimeException('Нет записей');
    $lineNo = 0;
    asort($order, SORT_NUMERIC);
    $weeks = [];
    foreach ($order as $id => $rank) $weeks[] = $groups[$id];
    $json = json_encode(['seasons'=>compact('year','weeks','infoRU','infoEN')],
        JSON_THROW_ON_ERROR | JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)."\n";
    if (isset($argv[2])) {
        $output = @fopen($argv[2], 'xb');
        if (!$output) throw new RuntimeException('Невозможно создать файл. Выберите новое имя.');
        if (fwrite($output, $json) !== strlen($json) || !fflush($output)) {
            fclose($output);
            unlink($argv[2]);
            throw new RuntimeException('Ошибка записи');
        }
        fclose($output);
    } else {
        echo $json;
    }
    fprintf(STDERR, "Разделов: %d, матчей: %d, видео: %d, пропущено дублей: %d\n",
        count($weeks), $matchCount, count($seen), $duplicates);
} catch (Throwable $error) {
    fwrite(STDERR, ($lineNo ? "Строка $lineNo. " : '').$error->getMessage()."\n");
    exit(1);
}
