"""Rebuild the small suggestion dictionary after publishing season indexes."""
import json
import re
from pathlib import Path

archive = Path(__file__).resolve().parents[1] / 'library' / 'archive'
catalog = json.loads((archive / 'catalog.json').read_text())
hints = []
for key, tournament in catalog.items():
    entries = {}
    for year, meta in tournament['seasons'].items():
        rows = json.loads((archive / (meta['file'] + '.search.json')).read_text())
        for _, _, title, section, *_ in rows:
            stage = re.match(r'^(.+?),\s*\d+\s*тур\b', section)
            if stage:
                entries.setdefault(('этап', stage[1]), set()).add(year)
            pair = re.split(r'\s+[-–—]\s+', title.split(' (')[0].split('. ')[-1])
            if len(pair) == 2:
                for team in pair:
                    team = team.strip('. ')
                    if re.fullmatch(r'[А-ЯЁA-Z][А-Яа-яЁёA-Za-z -]*', team):
                        entries.setdefault(('команда', team), set()).add(year)
    for (kind, title), years in sorted(entries.items()):
        hints.append([kind, title, key, sorted(years, reverse=True)])
(archive / 'hints.json').write_text(json.dumps(hints, ensure_ascii=False, separators=(',', ':')))

