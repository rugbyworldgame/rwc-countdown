<?php
declare(strict_types=1);

// Настройки сезона. year — строка, в том числе 2022/23 или 2020NZ.
$year = ''; // Автоматически по датам, либо явное обозначение.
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

$seven = ($argv[1] ?? '') === '--7';
if ($seven) {
    $infoRU = 'Регби-7';
    $infoEN = 'Rugby Sevens';
    $prefix = ''; // Например, ЧЕ по регби-7
    array_splice($argv, 1, 1);
    $argc--;
}

function seasonLabel(array $years): string {
    if (!$years) throw new RuntimeException('Нет дат. Задайте $year вручную.');
    $first = min($years);
    $last = max($years);
    if ($first === $last) return (string)$first;
    return $first . ($last === $first + 1 ? '/' : '-') . substr((string)$last, -2);
}

function splitDate(string $title, int $line): array {
    if (preg_match('/(?<!\d)(?<!\d\.)(\d{1,2})\.(\d{1,2})\.(\d{4})\.?$/u', $title, $m)
        && checkdate((int)$m[2], (int)$m[1], (int)$m[3])) {
        if (str_ends_with(substr($title,0,-strlen($m[0])),'.')) fwrite(STDERR,"Строка $line: нет пробела перед датой\n");
        return [rtrim(substr($title, 0, -strlen($m[0])), ". \t"),
            sprintf('%02d.%02d.%04d', $m[1], $m[2], $m[3])];
    }
    fwrite(STDERR, "Строка $line: проверьте дату — $title\n");
    return [$title, null];
}

function sevens(string $title): array {
    $round = 1;
    $tour = '1 тур';
    if (preg_match('/^(?:([^.,]+),\s*)?(\d+)\s*тур\.\s*(.+)$/iu', $title, $m)) {
        $round = (int)$m[2];
        $tour = ($m[1] !== '' ? trim($m[1]).', ' : '')."$round тур";
        $title = $m[3];
    }
    $gender = 'Без категории';
    $category = 4;
    foreach (['мужчины','женщины','юноши','девушки'] as $i => $word) {
        if (preg_match('/\b'.$word.'\b/iu', $title)) {
            $gender = $word;
            $category = $i;
            break;
        }
    }
    $teams = preg_replace('/^(\d+\.)+\s*/u', '', $title);
    $stage = '/^(?:(?:четверть|полу)?финал|матч(?:и)?\s+за\s+\d+(?:\s*[-–—]\s*\d+)?\s+мест[оа])\s*\.\s*/iu';
    $teams = preg_replace($stage, '', $teams, 1, $playoff);
    $phase = $playoff ? 'Плей-офф' : 'Групповой этап';
    $id = "r$round-$category-$playoff";
    return [$id, "$tour · $gender · $phase", $title, $round*10+$category*2+$playoff, $teams];
}

function auditTitle(string $text, int $line): void {
    $text = preg_replace('/^[^,]+,(?=\s*\d+\s*тур)/iu', '', $text);
    $text = preg_replace('/\d+\.\d+|\d+\s*[-–—]\s*\d+|регби-7/iu', ' ', $text);
    if (preg_match('/\.(?=\S)|(?<=\S)[–—-]|[–—-](?=\S)/u', $text)) {
        fwrite(STDERR, "Строка $line: проверьте пробелы\n");
    }
}

function countWords(string $teams, int $line, array &$words): void {
    static $lower = null;
    $lower ??= array_combine(
        preg_split('//u','АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ',-1,PREG_SPLIT_NO_EMPTY),
        preg_split('//u','абвгдеёжзийклмнопрстуфхцчшщъыьэюя',-1,PREG_SPLIT_NO_EMPTY)
    );
    $teams = preg_replace('/\([^)]*\)|\b(?:мужчины|женщины|юноши|девушки)\b/iu', '', $teams);
    preg_match_all('/\p{L}+(?:-\p{L}+)*/u', $teams, $matches);
    foreach ($matches[0] as $word) {
        $key = strtolower(strtr($word,$lower));
        if (count($words[$key] ?? []) < 3) $words[$key][] = $line;
    }
}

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
    $years = $words = $numbers = $groups = $seen = $order = [];
    $duplicates = $matchCount = 0;
    while (($line = fgets($input)) !== false) {
        $lineNo++;
        if ($lineNo === 1) $line = preg_replace('/^\xEF\xBB\xBF/', '', $line);
        $line = trim($line);
        if ($line === '') continue;
        [$title, $url] = parseVideo($line);
        if (preg_match('/_\d{1,8}$/', $url)) fwrite(STDERR, "Строка $lineNo: короткий ID $url\n");
        [$title, $date] = splitDate($title, $lineNo);
        auditTitle($title, $lineNo);
        if ($date) $years[(int)substr($date,-4)] = (int)substr($date,-4);
        if ($prefix !== '') {
            $title = preg_replace('/^'.preg_quote($prefix, '/').'\s*\.\s*/iu', '', $title);
        }
        if ($seven) {
            [$id, $label, $name, $rank, $teams] = sevens($title);
        } else {
            [$id, $label, $name, $rank] = sectionFor($title, $flat, $stages);
            $teams = $name;
        }
        if (isset($groups[$id]) && $groups[$id]['name'] !== $label) {
            throw new RuntimeException("Разные названия тура $id");
        }
        $name = trim($name);
        if ($name === '') throw new RuntimeException('Пустое название');
        $key = $date.'|'.preg_replace('/\s+/u', ' ', $name);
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
        $groups[$id]['data'][] = ['num'=>$numbers[$id][$key], 'name'=>$name, 'link'=>$url, 'date'=>$date];
        countWords($teams, $lineNo, $words);
    }
    if (!feof($input)) throw new RuntimeException('Ошибка чтения');
    if (!$groups) throw new RuntimeException('Нет записей');
    $lineNo = 0;
    if ($year === '') $year = seasonLabel($years);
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
    fwrite(STDERR, "Сезон $year. Редкие слова (номера строк):\n");
    foreach ($words as $word => $lines) {
        if (count($lines) <= 2) fwrite(STDERR, $word.' — '.implode(', ', $lines)."\n");
    }
} catch (Throwable $error) {
    fwrite(STDERR, ($lineNo ? "Строка $lineNo. " : '').$error->getMessage()."\n");
    exit(1);
}
