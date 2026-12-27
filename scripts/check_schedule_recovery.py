"""Offline Playwright regression for the public archive and the app schedule.

Requires Python Playwright with Chromium or CHROMIUM_PATH. The page sees local
assets, a simulated schedule and inert player frames. No VK requests leave it.
"""
import json
import mimetypes
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://schedule-test.invalid'


def run(browser):
    context = browser.new_context(viewport={'width': 360, 'height': 800},
                                  reduced_motion='reduce', service_workers='block')
    page = context.new_page()
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    now = datetime.now(timezone.utc)
    page.clock.install(time=now)
    source = json.loads((ROOT / 'data/matches.json').read_text())
    matches = [dict(m, status='scheduled', start=(now - timedelta(minutes=5)).isoformat())
               for m in source['matches'] if m.get('home') and m.get('video')][:3]
    for m in matches:
        m.pop('end', None)
    data = dict(matches=matches, featured=[m['id'] for m in matches])
    offline = False

    def respond(route):
        url = urlparse(route.request.url)
        if url.hostname in ('vkvideo.ru', 'vk.ru', 'vk.com'):
            return route.fulfill(body='<body>Mock VK</body>', content_type='text/html')
        if url.hostname not in ('schedule-test.invalid', 'rugby2027.ru'):
            return route.abort()
        if url.path == '/data/matches.json':
            if offline:
                return route.fulfill(status=503, body='Unavailable')
            return route.fulfill(json=data)
        f = ROOT / url.path.lstrip('/')
        if f.is_dir():
            f = f / 'index.html'
        if not f.is_file():
            return route.abort()
        return route.fulfill(path=f, content_type=mimetypes.guess_type(f.name)[0] or 'application/octet-stream')

    try:
        page.route('**/*', respond)
        page.goto(BASE + '/video/')
        heroes = page.locator('.hero')
        expect(heroes).to_have_count(3)
        expect(page.locator('.hero .on-air')).to_have_text(['В эфире'] * 3)
        expect(page.locator('a.row .on-air')).to_have_text(['В эфире'] * 3)
        heroes.nth(1).focus()
        page.clock.fast_forward(61000)
        expect(heroes.nth(1)).to_be_focused()
        offline = True
        page.clock.fast_forward(61000)
        warning = page.locator('.schedule-warning')
        expect(warning).to_be_visible()
        expect(heroes).to_have_count(3)
        expect(heroes.nth(1)).to_be_focused()
        page.reload()
        expect(warning).to_be_visible()
        expect(heroes).to_have_count(3)
        offline = False
        warning.locator('button').click()
        expect(warning).to_be_hidden()
        heroes.nth(1).click()
        expect(page.locator('a.multi-shortcut')).to_have_attribute(
            'href', 'https://rugby2027.ru/multicast/?match=' + matches[1]['id'])
        expect(page.locator('main p .on-air')).to_have_text('В эфире')
        page.evaluate('window.initialFrame=document.querySelector("iframe")')
        page.clock.fast_forward(150 * 60000)
        expect(page.locator('main p').first).to_contain_text('Матч завершён по расписанию')
        expect(page.locator('main .on-air')).to_have_count(0)
        assert page.evaluate('!!initialFrame && initialFrame===document.querySelector("iframe")')

        page.goto(BASE + '/match-center/archive/')
        if page.locator('#fixtures li').count() > 25:
            page.locator('#next').click()
            second = page.url
            assert 'page=2' in second
            page.locator('#fixtures li:visible a').first.click()
            expect(page.locator('#stream-title')).to_be_focused()
            page.locator('#match-archive a').click()
            expect(page).to_have_url(second)
            page.locator('#reset').click()
            expect(page).to_have_url(BASE + '/match-center/archive/')
        assert not errors, errors
        print('App focus, HTTP 503, retry, same iframe, selected match and archive return PASS')
    finally:
        context.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
        try:
            run(browser)
        finally:
            browser.close()
