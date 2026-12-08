"""Run python build.py after adding data/<tournament>/<season>.json."""
import json, re, shutil, tempfile
from pathlib import Path
from datetime import datetime
from urllib.parse import urlsplit, parse_qs, urlencode

ROOT = Path(__file__).resolve().parent

def player(link):
    url = urlsplit(link)
    if url.scheme != 'https' or url.hostname not in ('vk.ru','vk.com','vkvideo.ru','vksport.vkvideo.ru','www.vk.com','m.vk.com'):
        raise ValueError(link)
    args = parse_qs(url.query)
    video = re.fullmatch(r'/video(-?\d+)_(\d+)/?',url.path)
    if video:
        owner, number = video.groups()
    elif url.path == '/video_ext.php':
        owner, number = args['oid'][0], args['id'][0]
        if not re.fullmatch('-?[0-9]+',owner) or not number.isdigit():
            raise ValueError(link)
    else:
        raise ValueError(link)
    key = f'{owner}_{number}'
    params = dict(oid=owner,id=number)
    for k in ('hash','hd'):
        if k in args:
            params[k] = args[k][0]
    return key, 'https://vk.ru/video_ext.php?' + urlencode(params)

def extract_date(text):
    for token in re.findall(r'\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b',text):
        try:
            return datetime.strptime(re.sub('[-/]','.',token),'%d.%m.%Y').date().isoformat()
        except ValueError:
            continue

def field(row,key):
    value = row[key]
    if type(value) not in (str,int) or not str(value).strip():
        raise ValueError(f'Invalid {key}')
    return str(value).strip()

def write(path,value):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':')),encoding='utf8')

def build(source,out):
    seen, catalog = {}, {}
    for path in sorted(source.glob('*/*.json')):
        tournament = path.parent.name
        season = json.loads(path.read_text(encoding='utf-8-sig'))['seasons']
        year = field(season,'year')
        title = field(season,'infoRU')
        english = field(season,'infoEN')
        group = catalog.setdefault(tournament,dict(title=title,en=english,seasons={}))
        if year in group['seasons'] or (title,english)!=(group['title'],group['en']):
            raise ValueError(f'Conflicting season or tournament: {path}')
        sections = {}
        index = []
        for week in season['weeks']:
            wid = field(week,'id')
            label = week.get('name','')
            if wid in sections or not isinstance(label,str):
                raise ValueError(f'Invalid section {wid}')
            matches = {}
            for item in week['data']:
                num = field(item,'num')
                name = field(item,'name')
                key,embed = player(field(item,'link'))
                if key in seen:
                    raise ValueError(f'Duplicate VK video {key}: {seen[key]}, {path}')
                seen[key] = path
                match = matches.setdefault(num,dict(num=num,versions=[]))
                date = extract_date(name)
                if item.get('date'):
                    date = datetime.strptime(item['date'], '%d.%m.%Y').date().isoformat()
                    name += '. ' + item['date']
                if date and match.get('date',date)!=date:
                    raise ValueError(f'Conflicting dates {path} {wid} {num}')
                if date:
                    match['date'] = date
                match['versions'].append(dict(name=name,src=embed,vk='https://vkvideo.ru/video'+key))
                match.setdefault('terms',[]).extend([name,item.get('aliases','')])
            if not matches:
                raise ValueError(f'Empty section {path}')
            sections[wid]=dict(id=wid,name=label,matches=list(matches.values()))
            for m in matches.values():
                index.append([wid,m['num'],m['versions'][0]['name'],label,' '.join(m.pop('terms')[1:])])
        if not sections:
            raise ValueError(path)
        stem = f'{tournament}/{path.stem}'
        group['seasons'][year]=dict(file=stem,count=len(index))
        write(out/(stem+'.json'),list(sections.values()))
        write(out/(stem+'.search.json'),index)
    if not catalog:
        raise ValueError('Empty catalog')
    write(out/'catalog.json',catalog)
    return len(seen)

if __name__=='__main__':
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        target=Path(tmp)/'dist'
        count=build(ROOT/'data',target/'archive')
        for file in ('index.html','app.js','style.css'):
            shutil.copy(ROOT/file,target)
        if (ROOT/'dist').exists():
            shutil.rmtree(ROOT/'dist')
        target.rename(ROOT/'dist')
        print(count,'videos')
