"""Reconcile sevens stages and rebuild team facets from the published catalog."""
import json
import re
from collections import defaultdict, Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'library/archive'
AGE = re.compile(r'\bU\s*(17|18|19|20|21)\b', re.I)
KNOCKOUT = re.compile(r'\b(?:(?:четверть|полу)?финал\w*|(?:матч\w*\s+)?за\s+\d+(?:\s*[-–—]\s*\d+)?(?:-е)?\s+мест\w*|плей[- ]офф)\b', re.I)
GROUP = re.compile('групповой этап', re.I)

def load(key):
    return json.loads((ROOT / (key + '.json')).read_text())

def save(key, data):
    path = ROOT / (key + '.json')
    if path.exists() and json.loads(path.read_text()) == data:
        return
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))

def team_pair(title):
    title = re.sub(r'(?:\.\s*)?(?:\d{1,2}\.)?\d{1,2}\.\d{4}\.?$', '', title)
    title = re.sub(r'\s*\([^()]*\)', '', title).strip(' .')
    title = re.sub(r'\s*\[[^]]+\]', '', title)
    title = re.sub(r'матч за \d+(?:[-–]\d+)? мест[ао]\s+', '', title, flags=re.I)
    pair = re.split(r'\s+[-–—]\s+', title.split('. ')[-1])
    return [s.strip(' .') for s in pair] if len(pair) == 2 else []

def build():
    catalog = load('catalog')
    categories = json.loads(Path(__file__).with_name('library-facets.json').read_text())
    profiles = defaultdict(set)
    moved = Counter()
    for key, tour in catalog.items():
        age = AGE.search(tour['title'])
        facets = tour.setdefault('facets', {})
        facets.setdefault('discipline','Регби-7' if 'регби-7' in tour['title'].lower() or key=='Madrid7s' else 'Регби')
        facets.setdefault('kind','Клубные' if key in {'SR','NPC','Currie','PREM'} else 'Международные')
        facets.setdefault('age','U'+age[1] if age else 'Юниоры' if key=='YouthOlympic' else 'Взрослые')
        facets.setdefault('region','Северное' if key.startswith('RE') or key in {'PREM','Madrid7s','AutumnNationsCup'} else 'Южное' if key in {'SR','NPC','Currie','Rugby_Greatest_Rivalry'} else 'Оба полушария')
        facets.update(categories.get(key, {}))
        for year, meta in tour['seasons'].items():
            file = meta['file']
            weeks, rows = load(file), load(file+'.search')
            index = {(str(r[0]),str(r[1])):r for r in rows}
            existing = {w['name']:w for w in weeks}
            for w, original in [(week, list(week['matches'])) for week in weeks]:
                for match in original:
                    num = str(match['num'])
                    row = index[(w['id'],num)]
                    title = row[2]
                    if facets['discipline']=='Регби-7' and GROUP.search(w['name']) and KNOCKOUT.search(title):
                        label = GROUP.sub('Плей-офф',w['name'])
                        dest = existing.get(label)
                        if dest is None:
                            dest = {'name':label,'id':w['id']+'-playoff','matches':[]}
                            existing[label]=dest
                            weeks.insert(weeks.index(w)+1,dest)
                        w['matches'].remove(match)
                        match['origin']=[w['id'],num]
                        match['num']='p-'+w['id']+'-'+num
                        dest['matches'].append(match)
                        row[0], row[1], row[3] = dest['id'],match['num'],label
                        moved[key]+=1
                    teams=team_pair(title)
                    if len(teams)!=2:continue
                    context=(title+' '+row[3]).lower()
                    sex='Женщины' if re.search('женщ|девуш|женск',context+' '+tour['title'].lower()) else 'Мужчины'
                    data=[]
                    for team in teams:
                        specific=AGE.search(team)
                        team_age='U'+specific[1] if specific else facets['age']
                        name=AGE.sub('',team).strip(' .-')
                        data.append([name,team_age])
                        profiles[name].add((facets['discipline'],sex,team_age,key))
                    # Extra search fields identify the exact two teams and their ages.
                    row[5:]=[data,sex]
            save(file,[w for w in weeks if w['matches']])
            save(file+'.search',rows)
    save('catalog',catalog)
    save('profiles',{team:sorted(values) for team,values in sorted(profiles.items()) if team})
    print('Moved to playoffs:',dict(moved))
if __name__=='__main__':
    build()
