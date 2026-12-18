"""Run from the repo root with Python Playwright after exporting for http://127.0.0.1:3101."""
import functools
import http.server
import os
import shutil
import subprocess
import threading
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


site = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory='web/out'))
threading.Thread(target=site.serve_forever, daemon=True).start()
env = dict(os.environ, DATA_MODE='fixtures')
env.pop('TABLE_NAME', None)
runner = """import {server} from './scripts/api-server.ts';
server.listen(0, '127.0.0.1', () => console.log(server.address().port))"""
api = subprocess.Popen([shutil.which('node'), '--import', 'tsx', '--input-type=module', '-e', runner],
                       stdout=subprocess.PIPE, env=env)
try:
    api_port = int(api.stdout.readline())
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge' if os.name == 'nt' else None)
        page = browser.new_page(viewport={'width': 390, 'height': 844})
        page.set_default_timeout(6000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        scenario = 'fixture'

        def local(route):
            url = urlsplit(route.request.url)
            if url.hostname != '127.0.0.1' or url.port not in (3100, 3101):
                return route.abort()
            port = api_port if url.port == 3101 else site.server_port
            response = route.fetch(url=url._replace(netloc=f'127.0.0.1:{port}').geturl())
            if url.port == 3101 and route.request.method == 'GET' and scenario != 'fixture':
                data = response.json()
                if url.path == '/air/stations':
                    if scenario == 'live':
                        data.update(dataMode='live', source='unavailable', stations=[])
                    elif url.query:
                        data['stations'][0]['pollutants'] = []
                    else:
                        data['stations'] = []
                elif url.path.startswith('/watches/'):
                    data['alternatives'] = None
                    data['watch'].pop('fixtureHistory', None)
                return route.fulfill(response=response, json=data)
            route.fulfill(response=response)

        page.route('**/*', local)

        def go(path):
            page.goto('http://127.0.0.1:3100' + path, wait_until='networkidle')
            assert page.evaluate('document.documentElement.scrollWidth') <= 390, path
            assert not errors, errors

        def see(text):
            page.get_by_text(text, exact=True).first.wait_for()

        go('/')
        assert page.locator('a[href="/air/"]').count()
        go('/air/')
        rows = page.locator('main li')
        assert rows.count() == 6
        assert rows.filter(has_text='Synthetic').count() == 6
        stale = rows.filter(has_text='Stale')
        assert stale.count() == 2
        assert stale.first.evaluate("e=>getComputedStyle(e).filter.includes('grayscale') && getComputedStyle(e).opacity < 1")
        station = rows.first.locator('a').get_attribute('href')
        go(station)
        assert page.locator('tbody tr').count() == 6
        see('Dominant pollutant \u00b7 PM2.5')
        go('/air/station/?id=unknown')
        see('Station not found.')
        print('Station list, stale styling, pollutant table and unknown station passed', flush=True)

        def save(kind, target):
            go(f'/watch/{kind}/new/')
            page.get_by_role('button', name=f'Save {kind} watch', exact=True).click()
            return page.locator(f'a[href^="/watch/{target}/?id="]').first.get_attribute('href')

        saved = save('connection', 'saved')
        go(saved)
        choices = page.get_by_text('View synthetic alternatives').get_attribute('href')
        go(choices)
        see('Recommended')
        see('Cancelled')
        assert page.locator('article').count() == 3
        assert page.locator('article').first.get_by_text('60 min later than the saved schedule').is_visible()
        wake = save('departure', 'wake')
        go(wake)
        see('Synthetic fixture history')
        assert page.locator('[aria-label="Wake re-check history"] li').count() == 3
        go(wake.replace('/wake/', '/alternatives/'))
        see('Connection watch not found.')
        go('/watch/alternatives/')
        see('Connection watch not found.')
        go('/watch/wake/')
        see('No watch ID was provided.')
        print('Saved alternatives, wake history, wrong kind and missing IDs passed', flush=True)

        scenario = 'empty'
        for path, text in [('/air/', 'No stations available.'), (station, 'No pollutant data.'),
                           (choices, 'No alternatives available.'), (wake, 'No re-checks stored for this card.')]:
            go(path)
            see(text)
        scenario = 'live'
        for path in ['/air/', station]:
            go(path)
            see('Station-level data is unavailable.')
            assert page.locator('a[href="/air/window/"]').count()
        assert not errors, errors
        print('Empty states and live abstention passed at 390 px with no page or console errors')
        browser.close()
finally:
    api.terminate()
    api.wait()
    site.shutdown()
    site.server_close()
