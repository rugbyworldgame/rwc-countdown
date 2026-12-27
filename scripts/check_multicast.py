"""Optional browser smoke test for the multicast beta.
Run from any directory: python scripts/check_multicast.py
Requires Python Playwright and its Chromium (or set CHROMIUM_PATH).
All VK frames and the SDK are mocked: no real stream traffic is generated.
"""
from datetime import datetime, timedelta, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
import json
import os
import re
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SDK = '''window.VK={VideoPlayer(frame){
 let muted=frame.src.includes('muted=1'), volume=muted?0:1;
 const p={on(event,cb){if(event==='inited')setTimeout(cb,40)},
 mute(){muted=true;frame.dataset.mockMuted='1'},
 unmute(){muted=false;frame.dataset.mockMuted='0'},
 setVolume(x){volume=x},getVolume(){return volume},isMuted(){return muted},play(){}};
 frame.dataset.mockMuted=muted?'1':'0';return p
}};'''

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def run(base, browser):
    raw = json.loads((ROOT / 'data/matches.json').read_text())
    now = datetime.now(timezone.utc)
    start = (now - timedelta(minutes=35)).isoformat()
    end = (now + timedelta(minutes=60)).isoformat()
    matches = [dict(m, start=start, end=end, status='scheduled')
               for m in raw['matches'] if m.get('video') and m.get('home')][:8]
    fixture = dict(matches=matches, featured=[m['id'] for m in matches])

    def setup(width, height, live=None, blocked=False):
        page = browser.new_page(viewport={'width': width, 'height': height})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.route(re.compile(r'^https?://(?!127\.0\.0\.1:)'), lambda r: r.abort())
        page.route('https://vk.ru/js/api/videoplayer.js', lambda r: r.abort() if blocked else
                   r.fulfill(status=200, content_type='application/javascript', body=SDK))
        page.route(re.compile(r'^https://(?:vkvideo\.ru|vk\.ru|vk\.com)/video_ext\.php\?'),
                   lambda r: r.fulfill(status=200, content_type='text/html; charset=utf-8',
                   body='<html style="background:#134a30;color:white"><body style="display:grid;place-items:center;height:90vh;font:18px system-ui">Тестовый видеопоток</body></html>'))
        if live is not None:
            page.route('**/data/matches.json', lambda r: r.fulfill(status=200,
                       content_type='application/json', body=json.dumps(live)))
        return page, errors

    def check_player_tools(page):
        # The host page offers only an internal match link. VK controls inside
        # the video embed belong to the provider and are outside this check.
        links = page.locator('#playerTools a')
        assert links.count() == 1
        assert links.inner_text() == 'Страница матча'
        target = links.get_attribute('href')
        assert target.startswith('/match-center/') and target.endswith('/#watch')
        assert target == page.locator('#ordinary').get_attribute('href')
        assert page.locator('a[href]').evaluate_all(
            "links => links.every(a => !/(^|[.])vk(video[.]ru|[.](ru|com))$/i.test(a.hostname))")
        assert page.locator('#retryPlayer').is_visible()

    def no_errors(page, errors):
        assert not errors, errors
        page.close()

    page, errors = setup(1440, 900)
    page.goto(base + '?demo=6')
    page.wait_for_selector('.tile')
    for n in range(1, 7):
        page.locator('#demoCount').select_option(str(n))
        page.wait_for_timeout(60)
        assert page.locator('.tile').count() == n
        assert page.locator('.state').all_inner_texts() == ['ЗАПИСЬ'] * n
        assert page.locator('.state.live, #status.on-air').count() == 0
        sizes = page.locator('.tile').evaluate_all('(es)=>es.map(e=>({w:e.getBoundingClientRect().width,y:e.getBoundingClientRect().y,x:e.getBoundingClientRect().x,b:e.getBoundingClientRect().bottom}))')
        assert max(s['w'] for s in sizes) - min(s['w'] for s in sizes) < 1, (n, sizes)
        if n == 5:
            # Three on top, two centred below.
            assert sizes[3]['x'] > sizes[0]['x'] and sizes[4]['x'] < sizes[2]['x']
        if n == 6:
            assert max(s['b'] for s in sizes) <= 900
    page.locator('.tile-info').first.click()
    page.wait_for_timeout(400)
    assert page.locator('iframe').count() == 6
    assert page.locator('iframe[data-mock-muted="0"]').count() == 1
    page.locator('.tile-info').nth(3).click()
    page.wait_for_timeout(500)
    assert page.locator('iframe').count() == 6
    assert page.locator('iframe[data-mock-muted="0"]').count() == 1
    assert page.locator('.tile.active iframe[data-mock-muted="0"]').count() == 1
    check_player_tools(page)
    page.locator('#audio').click()
    assert page.locator('iframe[data-mock-muted="0"]').count() == 0
    page.locator('.tile-info').nth(1).click()
    page.wait_for_timeout(120)
    assert page.locator('#audio').get_attribute('aria-pressed') == 'false'
    assert page.locator('iframe[data-mock-muted="0"]').count() == 0
    page.locator('#audio').click()
    page.wait_for_timeout(100)
    assert page.locator('iframe[data-mock-muted="0"]').count() == 1
    page.locator('#focusMode').click()
    page.wait_for_timeout(100)
    boxes = page.locator('.tile').evaluate_all('(es)=>es.map(e=>({a:e.classList.contains("active"),y:e.getBoundingClientRect().y,b:e.getBoundingClientRect().bottom}))')
    assert min(e['y'] for e in boxes if not e['a']) >= next(e['b'] for e in boxes if e['a'])
    page.locator('#eco').click()
    assert page.locator('iframe').count() == 1
    no_errors(page, errors)

    page, errors = setup(390, 844)
    page.goto(base + '?demo=6')
    page.wait_for_selector('.tile')
    assert page.locator('#tiles').get_attribute('data-layout') == 'focus'
    assert page.locator('#eco').get_attribute('aria-pressed') == 'true'
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.locator('.tile-info').first.click()
    page.wait_for_timeout(300)
    assert page.locator('iframe').count() == 1
    assert page.locator('.tile.active').evaluate('(e)=>Math.abs(e.getBoundingClientRect().width-e.parentElement.clientWidth)<2')
    check_player_tools(page)
    page.wait_for_timeout(1150)
    nav = page.locator('.rail-nav')
    assert '1–2 из 5' in nav.inner_text()
    x = page.locator('.tile.active').bounding_box()['x']
    for _ in range(3):
        nav.locator('button').last.click()
        page.wait_for_timeout(450)
    assert '4–5 из 5' in nav.inner_text(), nav.inner_text()
    assert abs(page.locator('.tile.active').bounding_box()['x']-x)<1
    assert nav.locator('button').last.is_disabled()
    nav.locator('button').first.click()
    page.locator('#demoCount').select_option('3')
    assert nav.is_hidden()
    for remaining in (2,1,0):
        page.locator('.tile.active .hide-match').click()
        assert page.locator('.tile').count() == remaining
    assert page.locator('iframe').count() == 0
    assert page.locator('#emptyTitle').inner_text() == 'Все матчи скрыты'
    page.locator('#hiddenToggle').click()
    page.locator('#restoreAll').click()
    assert page.locator('.tile').count() == 3
    no_errors(page, errors)

    page, errors = setup(1440, 900, fixture)
    page.goto(base)
    page.wait_for_selector('.tile')
    assert page.locator('.tile').count() == 6
    assert page.locator('.state.live').all_inner_texts() == ['В эфире'] * 6
    assert 'В эфире 8 трансляций' in page.locator('#status.on-air').inner_text()
    page.locator('.tile-info').first.click()
    old = page.locator('.tile.active .title').inner_text()
    page.locator('.tile.active .hide-match').click()
    assert old not in page.locator('.tile .title').all_inner_texts()
    page.reload()
    page.wait_for_selector('.tile')
    assert old not in page.locator('.tile .title').all_inner_texts()
    page.locator('#hiddenToggle').click()
    page.locator('#hiddenList button').first.click()
    assert old in page.locator('.tile .title').all_inner_texts()
    page.locator('.hide-match').first.click()
    page.locator('#hiddenToggle').click()
    page.locator('#restoreAll').click()
    assert page.locator('#hiddenToggle').is_hidden()
    picker = page.locator('#windowCount')
    assert picker.is_visible()
    page.locator('.tile-info').nth(4).click()
    name = page.locator('.active .title').inner_text()
    for n in range(1,7):
        picker.select_option(str(n))
        assert page.locator('.tile').count() == n
        assert page.locator('.active .title').inner_text() == name
    picker.select_option('0')
    assert page.locator('#other option').count() == 3
    page.locator('#other').select_option(index=1)
    assert page.locator('.tile').count() == 6
    assert page.locator('.tile.active').count() == 1
    # Schedule changes while page is open; no navigation or editing needed.
    fixture['featured'] = [m['id'] for m in matches[1:4]]
    page.evaluate("window.dispatchEvent(new Event('online'))")
    page.wait_for_function("document.querySelectorAll('.tile').length===3")
    fixture['featured'] = []
    page.evaluate("window.dispatchEvent(new Event('online'))")
    page.wait_for_function("document.querySelectorAll('.tile').length===0")
    assert page.locator('#empty').is_visible()
    no_errors(page, errors)

    # Scheduled end must not destroy an open frame, including a muted one.
    pair = [{**m, 'start': (now - timedelta(minutes=129)).isoformat()} for m in matches[:2]]
    for m in pair:
        m.pop('end', None)
    sample = dict(matches=pair, featured=[m['id'] for m in pair])
    page, errors = setup(1200, 850, sample)
    page.clock.install(time=now)
    page.goto(base + '?match=' + pair[1]['id'])
    button = page.locator('.active .placeholder button')
    button.focus()
    page.clock.fast_forward(16000)
    assert button.evaluate('e=>e===document.activeElement')
    button.click()
    page.wait_for_timeout(200)
    page.evaluate('window.originalFrames=Array.from(document.querySelectorAll("iframe"))')
    for delta in [60000, 640000]:
        page.clock.fast_forward(delta)
        page.wait_for_timeout(160)
        assert page.evaluate('originalFrames.length===2 && originalFrames.every(e=>e.isConnected)')
    check_player_tools(page)
    assert page.locator('.active .state').inner_text() == 'Окно продлено'
    assert page.locator('.state.live, #status.on-air').count() == 0
    assert page.locator('#ordinary').get_attribute('href') == '/match-center/' + pair[1]['id'] + '/#watch'
    assert page.locator('.sitebar .back').get_attribute('href') == page.locator('#ordinary').get_attribute('href')
    pair[1]['status'] = 'finished'
    page.evaluate("window.dispatchEvent(new Event('online'))")
    page.wait_for_function("document.querySelectorAll('iframe').length===1")
    assert page.locator('#ordinary').get_attribute('href') == '/match-center/' + pair[0]['id'] + '/#watch'
    no_errors(page, errors)

    page, errors = setup(1200, 850, blocked=True)
    page.goto(base + '?demo=6')
    page.wait_for_selector('.tile')
    page.locator('.tile-info').first.click()
    page.wait_for_timeout(250)
    assert page.locator('iframe').count() == 1
    page.locator('.tile-info').nth(2).click()
    assert page.locator('iframe').count() == 1
    assert 'Статус видео неизвестен' in page.locator('#playback').inner_text()
    check_player_tools(page)
    page.locator('#retryPlayer').click()
    check_player_tools(page)
    assert page.locator('iframe').count() == 1
    no_errors(page, errors)
    print('Multicast: 1–6 equal windows, centered five, desktop fit, mobile, eco, internal match link only, SDK fallback, one audible player, overflow selection and schedule updates PASS')


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=ROOT)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None, args=['--no-sandbox'])
                try:
                    run(f'http://127.0.0.1:{server.server_port}/multicast/', browser)
                finally:
                    browser.close()
        finally:
            server.shutdown()
