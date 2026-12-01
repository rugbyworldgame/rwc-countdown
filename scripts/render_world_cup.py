"""Render the tournament calendar, team fixtures and opening countdown in static HTML."""
import json
import re
import sys
from collections import Counter
from datetime import datetime
from html import escape
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
data = json.loads((ROOT / "data/world-cup-2027.json").read_text())
teams = data["teams"]
venues = data["venues"]
moscow = ZoneInfo("Europe/Moscow")


def local(match):
    zone = ZoneInfo(venues[match["venue"]]["zone"])
    return datetime.fromisoformat(match["local"]).replace(tzinfo=zone)


def date_label(dt):
    month = {10: "октября", 11: "ноября"}[dt.month]
    return f"{dt.day} {month}"


def venue_id(name):
    return name.lower().replace(" ", "-")


def replace_block(filename, key, content):
    path = ROOT / filename
    start, end = f"<!-- {key} -->", f"<!-- /{key} -->"
    before, rest = path.read_text().split(start)
    old, after = rest.split(end)
    if old != content:
        if "--check" in sys.argv:
            raise SystemExit(f"Regenerate {filename}")
        path.write_text(before + start + content + end + after)


def fixture(match, filters=False):
    kickoff = local(match)
    msk = kickoff.astimezone(moscow)
    venue = match["venue"]
    city = venues[venue]["city"]
    arena = f'<a href="/stadiums#{venue_id(venue)}">{escape(venue)}</a>'
    pair = " — ".join(map(escape, match["teams"]))
    attrs = ''
    if filters:
        attrs = (f' data-stage="{escape(match["stage"].split(" №")[0])}" data-venue="{escape(venue)}"'
                 f' data-teams="{escape("|".join(match["teams"]))}"')
    return (f'<article{attrs}><time datetime="{kickoff.isoformat()}">{date_label(msk)} · {msk:%H:%M} МСК</time>'
            f'<div><b>{pair}</b><br><small>{match["stage"]} · {city}, {arena} · '
            f'{kickoff:%H:%M} местное время</small></div></article>')


matches = sorted(data["matches"], key=lambda m: local(m).timestamp())
assert len(matches) == 52 and len(teams) == 24 and len(venues) == 8
group = [m for m in matches if m["stage"].startswith("Группа ")]
counts = Counter(team for match in group for team in match["teams"])
assert counts == {name: 3 for name in teams.values()} and len(group) == 36
assert len({tuple(m["teams"]) for m in matches}) == 52
sections = []
for title, rows in (("Групповой этап", group), ("Плей-офф", [m for m in matches if m not in group])):
    sections.append(f'<h2>{title}</h2><div class="fixture-list">' + '\n'.join(fixture(row, filters=True) for row in rows) + '</div>')
def select(label, field, values):
    options = ''.join(f'<option>{escape(value)}</option>' for value in values)
    return f'<label>{label} <select name="{field}"><option value="">Все</option>{options}</select></label>'


filters = (select("Группа или стадия", "stage", dict.fromkeys(m["stage"].split(" №")[0] for m in matches))
           + select("Сборная", "teams", sorted(teams.values()))
           + select("Арена", "venue", sorted(venues)))
sections.insert(0, '<form id="calendar-filters" hidden>' + filters
                + '<button type="reset">Сбросить</button><output aria-live="polite"></output></form>')
replace_block("schedule.html", "cup-calendar", '\n'.join(sections))
for slug, name in teams.items():
    rows = [m for m in group if name in m["teams"]]
    replace_block(slug + ".html", "cup-team", '\n'.join(map(fixture, rows)))
opening = local(matches[0])
replace_block("index.html", "cup-opening", f'<time id="opening-kickoff" datetime="{opening.isoformat()}">Перт · {date_label(opening)} 2027 · {opening.astimezone(moscow):%H:%M} МСК</time>')
