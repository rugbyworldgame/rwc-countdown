"""Contract tests for generated match pages, missing data and single-match mode."""
import json,re,copy
from render_matches import ROOT,outputs,render,validate
from html.parser import HTMLParser
from urllib.parse import urlsplit
class Page(HTMLParser):
 def __init__(self,text):super().__init__();self.tags=[];self.feed(text)
 def handle_starttag(self,t,attrs):self.tags.append((t,dict(attrs)))
data=json.loads((ROOT/'data/matches.json').read_text());validate(data)
for match in data['matches']:
 names=[p if isinstance(p,str) else p['name'] for side in ('home','away') if side in match for p in match[side]['players']]
 names=[re.sub(r' \((?:капитан|сокапитан|captain|c)\)$','',n,flags=re.I) for n in names]
 assert not (any(re.search(r'[А-Яа-яЁё]',n) for n in names) and any(re.search(r'[A-Za-z]',n) for n in names)),match['id']+' mixes lineup scripts'
for path,text in outputs(data).items():
 if path.suffix!='.html':continue
 p=Page(text)
 if path==ROOT/'match-center/archive/index.html':
  links=[a['href'] for t,a in p.tags if t=='a' and a.get('href','').startswith('/match-center/2026-')]
  assert links==['/match-center/'+m['id']+'/' for m in sorted(data['matches'],key=lambda m:m['start'],reverse=True) if m['id'] not in data['featured']]
  assert not any(t=='iframe' for t,a in p.tags)
  continue
 wide_links={a['href'] for t,a in p.tags if t=='a' and a.get('class')=='session-card'}
 assert wide_links=={'/match-center/'+m['id']+'/' for m in data['matches'] if m.get('wideCard') and m['id'] in data['featured']}
 frames=[a for t,a in p.tags if t=='iframe']
 ids=[a['id'] for t,a in p.tags if 'id' in a];assert len(ids)==len(set(ids))
 assert len([1 for t,a in p.tags if t=='h1'])==1
 assert text.count('/assets/js/analytics.js?')==1
 assert not any('refLinkId=' in a.get('href','') for t,a in p.tags if t=='a')
 assert '2202 2068 8814 8090' in text
 event=next(json.loads(x) for x in re.findall(r'<script type="application/ld\+json" data-seo>(.*?)</script>',text) if json.loads(x)['@type']=='SportsEvent')
 match=next(m for m in data['matches'] if event['url'].endswith('/'+m['id']+'/'))
 assert [frame['src'] for frame in frames]==([match['video']] if match['video'] else [])
 assert ('class="stream-help stream-pending"' in text)==(match['video'] is None)
 assert event['startDate']==match['start'] 
 if match.get('sessionTitle'):
  assert 'homeTeam' not in event and 'awayTeam' not in event and event['sport']==match.get('sessionSport','Регби-7')
  assert 'class="lineups"' not in text
 else:
  assert all(event[k+'Team']['name']==match[k]['name'] for k in ('home','away'))
 lists=re.findall(r'<ol(?: start="16")?>(.*?)</ol>',text,re.S)
 expected=[size for team in [match[k] for k in ('home','away') if k in match] if team['players'] for size in [15,8]]
 assert [len(re.findall('<li',x)) for x in lists]==expected
 assert text.count('Подтверждённый состав пока не добавлен.')==sum(not team['players'] for team in [match[k] for k in ('home','away') if k in match])
 for t,a in p.tags:
  if t=='a' and a.get('href','').startswith('/match-center/2026-'):
   assert (ROOT/urlsplit(a['href']).path.lstrip('/')/'index.html').exists()
 if match['status']=='finished':
  label='Сессия завершена' if match.get('sessionTitle') else 'Матч завершён'
  assert f'<span class="stream-time" data-state="finished">{label}</span>' in text
  if not match.get('sessionTitle'):assert 'data-state="finished"' in text
 assert text.count('id="project-support"')==1
 assert text.index('</iframe>' if frames else 'stream-pending') < text.index('id="project-support"') < text.index('id="copySupportCard"')
 assert text.index('/assets/support/sber-qr.png') < text.index('class="session-schedule"') if match.get('scheduleBlocks') else True
 assert '{{' not in text
m=copy.deepcopy(next(m for m in reversed(data['matches']) if not m.get('sessionTitle') and m['video']));template=(ROOT/'scripts/templates/match.html').read_text()
single=render(m,[m],[m],template,True)
assert 'aria-label="Выбор матча"' not in single and 'location.replace' not in single
m['home']['players']=[];m['officials']={}
empty=render(m,[m],[m],template)
assert 'Подтверждённый состав пока не добавлен' in empty and 'Пока не подтверждено' in empty
assert len(re.findall('<iframe ',empty))==1
print('Match contracts: isolated players, event, video, links; one/many/pending modes PASS')
