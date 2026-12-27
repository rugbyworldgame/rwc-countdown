"""Offline Playwright tests for library search, with a synthetic season index.

Run from any directory with Python Playwright and its Chromium, or set
CHROMIUM_PATH. All requests are intercepted. No external API or player is used.
"""
from collections import Counter
import json
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://library-test.invalid'
CATALOG = json.loads((ROOT / 'library/archive/catalog.json').read_text(encoding='utf-8'))
TOTAL = sum(len(t['seasons']) for t in CATALOG.values())


def check(browser, path):
    context = browser.new_context(viewport={'width': 320, 'height': 720}, service_workers='block')
    page = context.new_page()
    errors, requests, blocked = [], [], []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def respond(route):
        url = urlparse(route.request.url)
        if url.hostname not in ('library-test.invalid', 'rugby2027.ru'):
            return route.abort()
        if url.path.endswith('.search.json'):
            requests.append(url.path)
            index = requests.index(url.path) + 1
            if index == 8:
                attempt = requests.count(url.path)
                if attempt == 1:
                    return route.fulfill(status=503, body='Unavailable')
                if attempt == 2:
                    return route.fulfill(json={'unexpected': True})
            if index == 9:
                # The first six seasons must already be visible to the reader.
                blocked.append(route)
                return
            rows = []
            if index in (1, 8, 13):
                rows = [['r1', str(n), f'Тулуза {index}/{n}'] for n in range(1, 19)]
                rows.append(rows[0])  # duplicates must not inflate counts
            return route.fulfill(json=rows)
        file = ROOT / url.path.lstrip('/')
        if file.is_dir():
            file = file / 'index.html'
        if not file.is_file():
            return route.abort()
        return route.fulfill(path=file, content_type=mimetypes.guess_type(str(file))[0] or 'application/octet-stream')

    try:
        page.route('**/*', respond)
        page.goto(BASE + path, wait_until='domcontentloaded')
        rows = page.locator('.library-results a')
        retry = page.get_by_role('button', name='Догрузить недостающие сезоны')
        rows.first.wait_for()
        assert rows.count() == 18
        page.wait_for_function('document.body.innerText.includes("6 из ")')
        for _ in range(100):
            if blocked:
                break
            page.wait_for_timeout(20)
        assert blocked, 'Second batch not started'
        blocked[0].fulfill(json=[])
        retry.wait_for()
        assert len(requests) == TOTAL and rows.count() == 36
        assert f'Загружено сезонов: {TOTAL-1} из {TOTAL}' in page.locator('main').inner_text()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        retry.click()
        expect(retry).to_be_enabled()
        assert len(requests) == TOTAL+1 and rows.count() == 36
        retry.click()
        retry.wait_for(state='hidden')
        assert Counter(requests)[requests[7]] == 3 and len(requests) == TOTAL+2
        assert rows.count() == 50
        page.get_by_role('button', name='Показать ещё').click()
        assert len(set(rows.all_inner_texts())) == 54
        assert 'Найдено записей: 54' in page.locator('main').inner_text()
        assert not errors, errors
        print(f'{path} PASS: {TOTAL} indexes, partial results, selective retries, deduplication and pagination')
    finally:
        context.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None)
        try:
            for path in ('/library/?q=Тулуза', '/video/#library?q=Тулуза'):
                check(browser, path)
        finally:
            browser.close()
