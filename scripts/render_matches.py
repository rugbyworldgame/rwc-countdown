"""Generate permanent match pages from data/matches.json; no network/dependencies."""
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
from html import escape
from urllib.parse import urlsplit,parse_qs
import json,re,sys,xml.etree.ElementTree as ET
ROOT=Path(__file__).resolve().parents[1]
BASE='https://rugby2027.ru'
e=lambda x:escape(str(x),quote=True)
def js(x):return json.dumps(x,ensure_ascii=False).replace('<','\\u003c')
def url(m):return '/match-center/'+m['id']+'/'
def teamname(m,t):return t['name'] if m.get('international') else '«'+t['name']+'»'
def name(m):return m.get("sessionTitle") or teamname(m,m["home"])+" — "+teamname(m,m["away"])
def date(m):return datetime.fromisoformat(m['start']).astimezone(ZoneInfo('Europe/Moscow'))
MONTHS='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split()
def shortdate(m):
 d=date(m);return f'{d.day} {MONTHS[d.month-1]}'
def time(m):return date(m).strftime('%H:%M')
def validate(data):
 assert data['version']==1
 ids=set()
 for m in data['matches']:
  assert re.fullmatch(r'\d{4}-\d{2}-\d{2}-[a-z0-9-]+',m['id']) and m['id'] not in ids,'Unique dated IDs required'
  ids.add(m['id'])
  assert m['status'] in ['scheduled','live','finished','postponed','cancelled']
  assert datetime.fromisoformat(m['start']).utcoffset() is not None
  if m.get('end'):
   end=datetime.fromisoformat(m['end'])
   assert end.utcoffset() is not None and end>date(m),'End must be after start and include a UTC offset'
  if m['video'] is None:
   assert 'watchUrl' not in m
  else:
   u=urlsplit(m['video']);q=parse_qs(u.query)
   assert u.scheme=='https' and u.hostname in ['vk.ru','vkvideo.ru'] and u.path=='/video_ext.php'
   assert all(q.get(k) for k in ['oid','id'])
   if 'watchUrl' in m:
    watch=urlsplit(m['watchUrl'])
    assert watch.scheme=='https' and watch.netloc=='vkvideo.ru'
    video_id=f"{q['oid'][0]}_{q['id'][0]}"
    assert watch.path in (f"/video{video_id}",f"/live{video_id}")
   else:
    assert q.get('hash')
  for t in ([] if m.get('sessionTitle') else [m['home'],m['away']]):
   assert t['name'] and re.fullmatch(r'#[0-9a-fA-F]{6}',t['color'])
   assert len(t['players']) in [0,23], 'Use full confirmed 23 or empty pending lineup'
   for p in t['players']:assert isinstance(p,str) or (p.get('name') and p.get('playerId'))
  for source in m['sources']:assert source['url'].startswith('https://')
 assert data['featured'] and len(set(data['featured']))==len(data['featured']) and set(data['featured'])<=ids

def selector(featured,current,collapsed_days):
 if len(featured)<2:return ''
 def card_status(m):
  state=m['status']
  label={'live':'В эфире','finished':('Сессия завершена' if m.get('sessionTitle') else 'Матч завершён')}.get(state,'')
  return f'<small class="card-status" data-state="{state}"'+('' if label else ' hidden')+f'>{label}</small>'
 days={}
 for m in featured:
  days.setdefault(date(m).date(),[]).append(m)
 groups=[]
 weekdays=('Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье')
 for day,matches in days.items():
  cards=[]
  for m in sorted(matches,key=lambda item: -item.get('selectorPriority',0)):
   selected=' aria-current="page"' if m['id']==current['id'] else ''
   session=m.get('sessionTitle')
   style=' class="session-card"' if m.get('wideCard') else ''
   subtitle=m['stage']+' · Оригинальный звук' if session else m['competition']
   cards.append(f'<a{style} href="{url(m)}"{selected}><small>{time(m)} МСК · {e(m.get('selectorSubtitle',subtitle))}</small><strong>{e(m.get('selectorTitle',name(m)))}</strong>{card_status(m)}</a>')
  links=''.join(cards)
  heading=f'{weekdays[day.weekday()]}, {shortdate(matches[0])}'
  grid=f'<div class="match-day-grid">{links}</div>'
  if len(days)==1:
   groups.append(f'<div><strong>{heading}</strong>{grid}</div>')
  else:
   active=any(m['status'] not in ('finished','cancelled') for m in matches)
   expanded=' open' if active and day.isoformat() not in collapsed_days else ''
   groups.append(f'<details{expanded} data-match-day="{day.isoformat()}"><summary>{heading} · {("Эфиров" if any(m.get("sessionTitle") for m in matches) else "Матчей")}: {len(matches)}</summary>{grid}</details>')
 return '<nav class="shell match-selector" aria-label="Выбор матча">'+''.join(groups)+'</nav>'

def timing(m):
 cfg=dict(hasVideo=bool(m.get('video')),start=m['start'],status=m['status'],session=bool(m.get('sessionTitle')))
 if m.get('end'):
  cfg['end']=m['end']
 elif cfg['session'] and m.get('scheduleBlocks'):
  cfg['lastGameTime']=m['scheduleBlocks'][-1]['games'][-1]['time']
 return cfg

def render(m,featured,allmatches,template,entry=False,collapsed_days=()):
 stage=m.get('stage') or str(m['round'])+'-й тур'
 canonical=BASE+('/match-center/' if entry else url(m))
 title='Матч-центр — трансляции регби | Rugby 2027' if entry else f'{name(m)} · {shortdate(m)} {date(m).year} | Rugby 2027'
 desc='Матч-центр Rugby 2027: трансляции регби, расписание эфиров, составы команд и судьи. Время по Москве.' if entry else f'{name(m)}: {m["competition"]}, {stage}. {shortdate(m)} {date(m).year}, {time(m)} МСК. Трансляция, составы и судейская бригада.'
 crumbs=[('Главная',BASE+'/'),('Матч-центр',BASE+'/match-center/')]
 if not entry:crumbs.append((name(m),canonical))
 schema=[{'@context':'https://schema.org','@type':'BreadcrumbList','itemListElement':[{'@type':'ListItem','position':i,'name':n,'item':u} for i,(n,u) in enumerate(crumbs,1)]}]
 schema.append({'@context':'https://schema.org','@type':'SportsEvent','@id':BASE+url(m)+'#event','name':name(m),'sport':'Регби','startDate':m['start'],'url':BASE+url(m),'location':{'@type':'Place','name':m['venue'],'address':{'@type':'PostalAddress','addressLocality':m['city'],'addressCountry':m['country']}}})
 if not m.get('sessionTitle'):
  for side in ('home','away'):
   schema[-1][side+'Team']={'@type':'SportsTeam','name':m[side]['name']}
 else:
  schema[-1]['sport']=m.get('sessionSport','Регби-7')
  if not entry:desc=m['intro']
 metadata=f'<meta name="description" content="{e(desc)}"><link rel="canonical" href="{canonical}">'
 for k,v in {'type':'website','locale':'ru_RU','site_name':'Rugby 2027','title':title,'description':desc,'url':canonical}.items():metadata+=f'<meta property="og:{k}" content="{e(v)}">'
 metadata+=''.join('<script type="application/ld+json" data-seo>'+js(x)+'</script>' for x in schema)
 def badge(t):return f'<span aria-hidden="true" style="background:{t["color"]};color:#fff">{e(t["badge"])}</span>'
 initial_label={'finished':('Сессия завершена' if m.get('sessionTitle') else 'Матч завершён'),'cancelled':'Матч отменён','postponed':'Матч перенесён','live':'В эфире'}.get(m['status'],f'Начало · {time(m)} МСК')
 if m.get('sessionTitle'):
  scoreboard=f'<section class="match-scoreboard"><div class="shell"><div class="match-competition">{e(m["competition"])} · {e(stage)}</div><p>{shortdate(m)} · {time(m)} МСК · {e(m["venue"])}</p></div></section>'
 else:
  home,away=m['home'],m['away']
  scoreboard=f'''<section class="match-scoreboard"><div class="shell"><a class="match-back" href="/">← На главную</a>
 <div class="match-competition">{e(m['competition'])} · {e(m['season'])} · {stage}</div>
 <div class="match-teams" aria-label="{e(name(m))}"><div class="match-team">{badge(home)}<strong>{e(teamname(m,home))}</strong></div><div class="match-versus"><b>VS</b><small>{shortdate(m)} · {time(m)} МСК</small></div><div class="match-team">{badge(away)}<strong>{e(teamname(m,away))}</strong></div></div>
 <div class="match-venue">Стадион «{e(m['venue'])}» · {e(m['city'])}</div>
 <div class="match-countdown-wrap" id="matchCountdown" data-state="{e(m['status'])}"><span class="live-dot" aria-hidden="true"></span><span id="countdownLabel">{e(initial_label)}</span><div class="match-countdown" id="countdownValues" hidden>'''+''.join(f'<b><strong id="match{k}">—</strong><small>{v}</small></b>' for k,v in [('Days','дн.'),('Hours','ч.'),('Minutes','мин.'),('Seconds','сек.')])+'''</div></div></div></section>'''
 lineup_jump='<a class="lineup-jump" href="#lineups-title">К составам команд ↓</a>' if any(m.get(side,{}).get('players') for side in ('home','away')) else ''
 stream=f'''<div class="stream-heading"><div><span class="match-kicker">Трансляция матча</span><h1 id="stream-title">{e(name(m))}</h1>{lineup_jump}</div><span class="stream-time" data-state="{e(m['status'])}">{e(initial_label)}</span></div>'''
 if m['video']:
  stream+=f'''<div class="responsive-video"><iframe src="{e(m['video'])}" title="Трансляция матча {e(name(m))}" width="1280" height="720" allow="autoplay; encrypted-media; fullscreen; picture-in-picture; screen-wake-lock" allowfullscreen></iframe></div>'''
 else:
  stream+='<p class="stream-help stream-pending">Плеер появится здесь перед трансляцией.</p>'
 stream_after='''<p class="stream-help">Если эфир не запустился автоматически, нажмите кнопку воспроизведения в центре окна.</p>''' if m['video'] else ''
 stream_after+=f'''<p class="stream-help"><a id="shareMatch" href="{url(m)}">Постоянная ссылка на матч</a> <span id="shareStatus" role="status"></span></p>'''
 if m.get('recordingNotice'):
  stream+=f'<p class="stream-help">{e(m["recordingNotice"])}</p>'
 if m.get('watchUrl'):
  stream+=f'<p class="stream-help"><a href="{e(m["watchUrl"])}">Открыть трансляцию в VK Видео</a></p>'
 players=json.loads((ROOT/'assets/players/players.json').read_text())['players']
 aliases={n.lower().replace('ё','е'):p['id'] for p in players for n in [p['name'],*p.get('aliases',[])]}
 def li(p):
  n=p if isinstance(p,str) else p['name'];pid=p.get('playerId') if isinstance(p,dict) else aliases.get(n.replace(' (капитан)','').lower().replace('ё','е'))
  return '<li'+(f' data-player-id="{e(pid)}"' if pid else '')+'>'+e(n)+'</li>'
 def roster(t):
  h=f'<article class="lineup-card"><header>{badge(t)}<div><small>Заявка команды</small><h3>{e(teamname(m,t))}</h3></div></header>'
  if t['players']:h+='<h4>Стартовый XV</h4><ol>'+''.join(map(li,t['players'][:15]))+'</ol><h4>Запасные</h4><ol start="16">'+''.join(map(li,t['players'][15:]))+'</ol>'
  else:h+='<p>Подтверждённый состав пока не добавлен.</p>'
  return h+'</article>'
 def facts(items):return '<dl class="match-facts">'+''.join('<div><dt>'+e(k)+'</dt><dd>'+e(v or 'Пока не подтверждено')+'</dd></div>' for k,v in items)+'</dl>'
 if m.get('sessionTitle'):
  stream=stream.replace('Трансляция матча','Трансляция тура' if m.get('sessionSport')=='Регби' else 'Трансляция этапа')
  stream_after=stream_after.replace('на этот матч','на этот эфир')
  if m.get('scheduleBlocks'):
   metadata += '<link rel="stylesheet" href="/assets/css/session-schedule.css?v=1">'
   stream_after += '<section class="session-schedule" aria-labelledby="schedule-title"><h2 id="schedule-title">Расписание матчей</h2><p>Время московское (МСК)</p>'
   for block in m['scheduleBlocks']:
    stream_after += f'<h3>{e(block["label"])}</h3>'
    from itertools import groupby
    for category, games in groupby(block['games'], key=lambda game: game['category']):
     stream_after += f'<table><caption>{e(category)}</caption><tbody>'
     for game in games:
      stream_after += f'<tr><td><time>{e(game["time"])}</time></td> <td>{e(game["teams"])}</td></tr>'
     stream_after += '</tbody></table>'
   stream_after += '</section>'
  content=f'<section class="section shell match-content"><article class="match-intro"><h2>{e(m["introTitle"])}</h2><p>{e(m["intro"])}</p><a href="{e(m["sources"][0]["url"])}">Расписание организатора</a></article></section>'
 else:
  content=f'''<section class="section shell match-content"><article class="match-intro"><span class="match-kicker">Почему стоит смотреть</span><h2>{e(m['introTitle'])}</h2><p>{e(m['intro'])}</p><p class="stream-help"><a href="/participants">Участники Кубка мира 2027</a>.</p></article>
 <section class="match-info" aria-labelledby="info-title"><div class="match-section-heading"><span>Всё в одном месте</span><h2 id="info-title">Основная информация</h2></div>'''+facts([('Дата',shortdate(m)+f' {date(m).year} года'),('Начало',time(m)+' МСК'),('Турнир',m['competition']),('Сезон и тур',f'{m["season"]} · {stage}'),('Главный арбитр',m['officials'].get('referee')),('Стадион',f'«{m["venue"]}», {m["city"]}')])+'''</section><section class="lineups" aria-labelledby="lineups-title"><div class="match-section-heading"><span>Заявки команд</span><h2 id="lineups-title">Составы</h2></div><div class="lineup-grid">'''+roster(home)+roster(away)+'''</div></section><section class="match-info" aria-labelledby="officials-title"><div class="match-section-heading"><span>Назначения на матч</span><h2 id="officials-title">Судейская бригада</h2></div>'''+facts([(k,m['officials'].get(v)) for k,v in [('Главный арбитр','referee'),('Боковые судьи','assistants'),('Видеорефери','tmo'),('Четвёртый судья','fourth'),('Пятый судья','fifth')] if v not in ('fourth','fifth') or m['officials'].get(v)])+'<p class="stream-help">Источники: '+' · '.join(f'<a href="{e(x["url"])}" target="_blank" rel="noopener">{e(x["label"])}</a>' for x in m['sources'])+'</p></section></section>'
 archive_jump='<div class="shell archive-shortcut"><a href="/match-center/archive/">Архив матчей</a></div>'
 archive_html='<div id="match-archive" class="shell match-archive"><a href="/match-center/archive/">Архив матчей</a></div>'
 config=[dict(id=x['id'],url=url(x),**timing(x)) for x in featured]
 # Classic head script selects once, before any iframe is parsed. No mid-view changes.
 entry_script='<script>if(window.RugbyMatchSelection){const m=RugbyMatchSelection.choose('+js(config)+',Date.now());if(m)location.replace(m.url+(["#project-support","#watch"].includes(location.hash)?location.hash:""));}</script>' if entry and len(featured)>1 else ''
 values=dict(title=e(title),metadata=metadata,entry_script=entry_script,selector=archive_jump+selector(featured,m,collapsed_days),scoreboard=scoreboard,stream=stream,stream_after=stream_after,content=content,archive=archive_html,timer_config='<script id="match-config" type="application/json">'+js(dict(id=m['id'],**timing(m),fixtures=config))+'</script>')
 return re.sub(r'\{\{([a-z_]+)\}\}',lambda x:values[x[1]],template)

def archive_page(matches,template):
 title='Архив матчей — трансляции регби | Rugby 2027'
 desc='Сохранённые матчи по регби: поиск по сборной или клубу, выбор турнира и сезона.'
 canonical=BASE+'/match-center/archive/'
 meta=f'<meta name="description" content="{desc}"><link rel="canonical" href="{canonical}">'
 for key,val in dict(title=title,description=desc,url=canonical,type='website',locale='ru_RU').items():
  meta+=f'<meta property="og:{key}" content="{e(val)}">'
 meta+='<script type="application/ld+json">'+js({'@context':'https://schema.org','@type':'BreadcrumbList','itemListElement':[{'@type':'ListItem','position':i,'name':n,'item':u} for i,(n,u) in enumerate([('Главная',BASE+'/'),('Матч-центр',BASE+'/match-center/'),('Архив матчей',canonical)],1)]})+'</script>'
 def options(k):return ''.join(f'<option>{e(v)}</option>' for v in sorted({m[k] for m in matches}))
 rows=''.join(f'<li data-comp="{e(m["competition"])}" data-season="{e(m["season"])}"><a href="{url(m)}">{e(name(m))}</a><small>{shortdate(m)} {date(m).year} · {time(m)} МСК · {e(m["competition"])} · {e(m["season"])}</small></li>' for m in sorted(matches,key=date,reverse=True))
 body=(ROOT/'scripts/templates/archive.fragment.html').read_text().replace('{{rows}}',rows).replace('{{competitions}}',options('competition')).replace('{{seasons}}',options('season'))
 page=re.sub(r'(<main id="main-content">).*?</main>',lambda m:m[1]+body+'</main>',template,flags=re.S)
 page=page.replace('href="#project-support"','href="/#project-support"').replace('{{title}}',title).replace('{{metadata}}',meta+'<link rel="stylesheet" href="/assets/css/archive.css">')
 page=re.sub(r'<script src="/assets/js/match-selection[^<]+</script>{{entry_script}}','',page)
 return re.sub(r'{{timer_config}}<script[^>]*></script>','<script src="/assets/js/archive.js?v=20261227-audit" defer></script>',page)

def outputs(data):
 validate(data)
 matches=sorted(data['matches'],key=lambda m:date(m));byid={m['id']:m for m in matches}
 featured=sorted([byid[x] for x in data['featured']],key=lambda m:date(m))
 template=(ROOT/'scripts/templates/match.html').read_text()
 collapsed_days=data.get('collapsedDays', ())
 result={ROOT/url(m).lstrip('/')/'index.html':render(m,featured,matches,template,collapsed_days=collapsed_days) for m in matches}
 # Optional editorial entry choice; direct match pages and chronological buttons stay unchanged.
 default_id=data.get('defaultMatch')
 default=next((m for m in featured if m['id']==default_id),featured[0])
 entry_page=render(default,featured,matches,template,True,collapsed_days)
 result[ROOT/'match-center/index.html']=entry_page
 result[ROOT/"match-center/archive/index.html"]=archive_page([m for m in matches if m["id"] not in data["featured"]],template)
 urls=[n.text for n in ET.parse(ROOT/'sitemap.xml').iter() if n.tag.endswith('loc')]
 urls=sorted(set(urls+[BASE+'/match-center/',BASE+'/match-center/archive/']+[BASE+url(m) for m in matches]))
 result[ROOT/'sitemap.xml']='<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+''.join('  <url><loc>'+u+'</loc></url>\n' for u in urls)+'</urlset>\n'
 return result

def main():
 data=json.loads((ROOT/'data/matches.json').read_text());result=outputs(data)
 today=datetime.now(ZoneInfo('Europe/Moscow')).date()
 for match in data['matches']:
  if match['id'] in data['featured'] and match['status']=='scheduled' and date(match).date()<today:
   print('Сверить итог по источнику:',match['id'])
 for p,s in result.items():
  if '--check' in sys.argv:
   assert p.exists() and p.read_text()==s, f'Regenerate: {p.relative_to(ROOT)}'
  else:p.parent.mkdir(parents=True,exist_ok=True);p.write_text(s)
 print(f'Match centre: {len(data["matches"])} permanent fixtures; {len(data["featured"])} featured')
if __name__=='__main__':main()
