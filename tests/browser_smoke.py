"""Optional Chromium acceptance tests. No network or desktop session required."""
from pathlib import Path
from urllib.parse import urlparse
import io
import os
import wave

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
FILES = {'index.html', 'style.css', 'mark.svg', 'app.js', 'studio.js', 'score.js', 'audio.js', 'stage.js'}
NAMES = ['Afterglow', 'Looking Glass', 'Low Orbit', 'Paper Kites']
problems = []


def launch(browser, width=1440, height=900, touch=False, single=False, web=False, storage=True):
    page = browser.new_page(viewport={'width': width, 'height': height},
                            has_touch=touch, reduced_motion='reduce' if touch else 'no-preference')
    page.set_default_timeout(4500)
    page.on('pageerror', lambda exc: problems.append(str(exc)))
    page.on('console', lambda event: problems.append(event.text) if event.type == 'error' else None)

    def local(route):
        # Simulate a static HTTPS host. Never contact the public internet.
        url = urlparse(route.request.url)
        path = url.path.lstrip('/') or 'index.html'
        if web and url.netloc == 'chimefall.test' and path in FILES:
            route.fulfill(path=ROOT / path)
        elif url.scheme == 'file' and not web:
            route.continue_()
        else:
            problems.append('Unexpected network request: ' + route.request.url)
            route.abort()

    page.route('**/*', local)
    if not web:
        page.context.set_offline(True)
    if not storage:
        page.add_init_script("""Object.defineProperty(window,'localStorage',{
          get(){ throw new DOMException('disabled','SecurityError'); }
        })""")
    entry = ROOT / ('dist/Chimefall.html' if single else 'index.html')
    page.goto('https://chimefall.test/' if web else entry.as_uri())
    expect(page.locator('#sceneName')).to_have_text('Afterglow')
    expect(page.locator('#board')).to_have_attribute(
        'aria-label', 'Afterglow: 7 strings, 3 drops and 52 impacts in four bars.')
    page.wait_for_function("document.querySelector('#seek').hasAttribute('aria-valuetext')")
    return page


def width_check(page):
    overflow = page.evaluate("""() => Array.from(document.querySelectorAll(
      'body, .mast, nav, .tools, main, footer, #inspector, #modal, #modalBody'
    )).filter(el=>el.clientWidth && el.scrollWidth > el.clientWidth + 1)
    .map(el=>[el.id || el.className || el.tagName,el.clientWidth,el.scrollWidth])""")
    assert not overflow, (page.viewport_size, overflow)
    collisions = page.evaluate("""() => [
       ['.brand','.scene-controls'],['.scene-controls','nav'],['.brand','nav'],
       ['#tools','.secondary'],['.secondary','#tune']
    ].filter(pair=>{
      const [a,b]=pair.map(s=>document.querySelector(s).getBoundingClientRect());
      return a.width && b.width && a.right>b.left && a.left<b.right
        && a.bottom>b.top && a.top<b.bottom;
    })""")
    assert not collisions, (page.viewport_size, collisions)


def download(page, selector, extension):
    with page.expect_download() as action:
        page.click('#' + selector)
    asset = action.value
    assert asset.suggested_filename.endswith(extension)
    return asset.path().read_bytes()


def stored(page):
    return page.evaluate("""() => ChimeScore.decode(
        localStorage.getItem('chimefall.scene.v1').split('.')[0])""")


def board(page, x, y):
    rect = page.locator('#board').bounding_box()
    return rect['x'] + rect['width'] * x, rect['y'] + rect['height'] * y


def drag(page, a, b, cancel=False):
    page.mouse.move(*board(page, *a))
    page.mouse.down()
    page.mouse.move(*board(page, *b), steps=5)
    if cancel:
        page.keyboard.press('Escape')
    page.mouse.up()


def play(page):
    page.click('#play')
    expect(page.locator('#play')).to_have_accessible_name('Pause')
    page.wait_for_function("Number(document.querySelector('#seek').value)>15")
    page.click('#play')
    expect(page.locator('#play')).to_have_accessible_name('Play')
    page.click('#restart')
    expect(page.locator('#seek')).to_have_value('0')


def desktop(browser):
    page = launch(browser)
    width_check(page)
    play(page)
    page.locator('#board').focus()
    page.keyboard.press('Space')
    expect(page.locator('#play')).to_have_accessible_name('Pause')
    page.keyboard.press('Space')
    page.keyboard.press('r')
    page.keyboard.press('m')
    expect(page.locator('#volume')).to_have_value('0')
    page.click('#mute')
    expect(page.locator('#volume')).to_have_value('78')
    page.locator('#seek').press('End')
    expect(page.locator('#bar')).to_have_text('4.4')
    page.locator('#seek').press('Home')
    expect(page.locator('#bar')).to_have_text('1.1')
    page.click('#traces')
    expect(page.locator('#traces')).to_have_attribute('aria-pressed', 'false')
    page.click('#traces')

    page.click('#scene')
    expect(page.get_by_role('dialog')).to_have_accessible_name('Choose a scene')
    expect(page.locator('.option')).to_have_count(4)
    page.locator('.option').nth(2).click()
    for name in ['Low Orbit', 'Paper Kites', 'Afterglow', 'Looking Glass']:
        expect(page.locator('#sceneName')).to_have_text(name)
        play(page)
        page.click('#next')
    page.click('#prev')
    page.click('#undo')
    page.click('#reset')
    expect(page.locator('#sceneName')).to_have_text('Low Orbit')
    page.click('#next')
    page.click('#next')
    page.click('#play')
    page.click('[data-voice="1"]')
    page.select_option('#scale', '2')
    page.locator('#gravity').press('ArrowRight')
    page.locator('#tempo').press('ArrowLeft')
    expect(page.locator('#play')).to_have_accessible_name('Pause')
    page.click('#play')
    changed = stored(page)
    assert (changed['voice'], changed['scale'], changed['gravity'], changed['bpm']) == (1, 2, 101, 83)
    page.reload()
    expect(page.locator('#tempoText')).to_have_text('83 BPM')
    page.click('#reset')
    expect(page.locator('#tempoText')).to_have_text('84 BPM')

    page.click('#clear')
    page.click('#play')
    expect(page.locator('#toast')).to_have_text('Draw a string first.')
    page.click('#export')
    expect(page.locator('#waveFile')).to_be_disabled()
    expect(page.locator('#midiFile')).to_be_disabled()
    page.keyboard.press('Escape')
    drag(page, (.25, .65), (.75, .65), cancel=True)
    assert not stored(page)['strings']
    drag(page, (.25, .65), (.75, .65))
    line = stored(page)['strings'][0]
    page.click('#more')
    assert stored(page)['strings'][0][4] == line[4] + 1
    page.click('#focusObject')
    page.keyboard.press('ArrowLeft')
    page.keyboard.press('Shift+ArrowDown')
    moved = stored(page)['strings'][0]
    assert moved[:4] == [line[0]-10, line[1], line[2]-10, line[3]+10]
    page.keyboard.press('b')
    page.mouse.click(*board(page, .50, .18))
    original = stored(page)['sources'][0]
    page.click('#less')
    page.locator('#offset').press('ArrowRight')
    assert stored(page)['sources'][0][2:] == [2, 1]
    page.click('[data-tool="move"]')
    drag(page, (.50, .18), (.40, .18))
    assert stored(page)['sources'][0][0] < original[0]
    play(page)
    page.click('[data-tool="erase"]')
    page.mouse.click(*board(page, .40, .18))
    assert not stored(page)['sources']
    page.keyboard.press('Control+z')
    assert len(stored(page)['sources']) == 1
    page.keyboard.press('Control+Shift+z')
    assert not stored(page)['sources']
    page.click('#undo')
    page.click('#insertString')
    page.click('#insertSource')
    assert len(stored(page)['strings']) == len(stored(page)['sources']) == 2
    page.select_option('#object', 's1')
    page.click('#remove')
    assert len(stored(page)['strings']) == 1
    page.click('#reset')
    expect(page.locator('#object option')).to_have_count(11)
    page.close()
    print('PASS  offline playback, transport, scenes, live edits, history, mouse and keyboard')


def exchange(browser):
    page = launch(browser)
    page.click('#share')
    page.click('#rename')
    page.fill('#newName', '<bad>')
    page.click('#saveName')
    expect(page.locator('#nameError')).not_to_be_empty()
    page.fill('#newName', 'Morning Window')
    page.locator('#newName').press('Enter')
    code = page.input_value('#shareCode')
    saved = download(page, 'saveScore', '.chime')
    assert saved.decode() == code
    page.click('#openScore')
    page.fill('#pasteCode', 'not-a-valid-code')
    page.click('#loadCode')
    expect(page.locator('#importError')).not_to_be_empty()
    page.set_input_files('#scoreFile', {'name': 'long.chime', 'mimeType': 'text/plain', 'buffer': b'1'*4097})
    expect(page.locator('#importError')).to_contain_text('too large')
    page.click('#close')
    page.click('#next')
    page.click('#share')
    page.click('#openScore')
    page.set_input_files('#scoreFile', {'name': 'saved.chime', 'mimeType': 'text/plain', 'buffer': saved})
    expect(page.locator('#sceneName')).to_have_text('Morning Window')
    page.click('#next')
    page.click('#share')
    page.click('#openScore')
    page.fill('#pasteCode', 'https://chimefall.test/#score=' + code)
    page.click('#loadCode')
    expect(page.locator('#sceneName')).to_have_text('Morning Window')
    page.click('#clear')
    page.reload()
    page.click('#reset')
    expect(page.locator('#sceneName')).to_have_text('Morning Window')
    page.click('#export')
    data = download(page, 'waveFile', '.wav')
    with wave.open(io.BytesIO(data), 'rb') as wav:
        assert (wav.getnchannels(), wav.getframerate(), wav.getsampwidth()) == (2, 32000, 2)
        assert wav.getnframes() == round(16*60/84*32000)
        assert any(wav.readframes(32000))
    midi = download(page, 'midiFile', '.mid')
    assert midi[:4] == b'MThd' and midi[-3:] == bytes([255, 47, 0])
    assert download(page, 'dataFile', '.chime') == saved
    page.close()

    page = launch(browser, web=True)
    page.click('#share')
    assert page.input_value('#shareCode').startswith('https://chimefall.test/#score=')
    page.click('#close')
    page.goto('https://chimefall.test/#score=' + code)
    expect(page.locator('#sceneName')).to_have_text('Morning Window')
    page.locator('#tempo').press('ArrowRight')
    assert '#' not in page.url
    page.reload()
    expect(page.locator('#tempoText')).to_have_text('85 BPM')
    page.close()
    print('PASS  renaming, import validation, actual WAV/MIDI/score downloads, simulated HTTPS link round trip')


def recovery(browser):
    for single in (False, True):
        page = launch(browser, single=single)
        page.click('#share')
        page.click('#rename')
        page.fill('#newName', 'Morning Window')
        page.click('#saveName')
        page.click('#close')
        page.locator('#tempo').press('ArrowRight')
        page.click('#insertString')
        draft = stored(page)
        page.click('#next')
        page.reload()
        expect(page.locator('#undo')).to_be_disabled()
        expect(page.locator('#sceneName')).to_have_text('Looking Glass')
        page.click('#share')
        code = page.evaluate('ChimeScore.encode(ChimeScore.preset(1))')
        assert page.input_value('#shareCode') == code
        assert download(page, 'saveScore', '.chime').decode() == code
        page.click('#close')
        page.click('#scene')
        page.get_by_role('button', name='Recent drafts (1)').press('Enter')
        expect(page.locator('#drafts')).to_have_attribute('aria-pressed', 'true')
        expect(page.locator('#sceneList strong')).to_have_text('Morning Window')
        page.locator('#sceneList .option').press('Enter')
        assert stored(page) == draft
        play(page)
        page.click('#reset')
        expect(page.locator('#tempoText')).to_have_text('84 BPM')
        page.reload()
        page.click('#scene')
        page.click('#drafts')
        expect(page.locator('#sceneList strong')).to_have_text('Morning Window')
        page.click('#clearDrafts')
        page.click('#cancelClear')
        expect(page.locator('#sceneList strong')).to_have_text('Morning Window')
        page.click('#clearDrafts')
        page.click('#confirmClear')
        page.reload()
        expect(page.locator('#sceneName')).to_have_text('Afterglow')
        page.click('#scene')
        expect(page.locator('#drafts')).to_have_count(0)
        expect(page.locator('#sceneList .option')).to_have_count(4)
        page.close()

    # A fresh document at a shared URL must not silently replace local work.
    page = launch(browser, web=True)
    page.click('#insertString')
    draft = stored(page)
    before = page.evaluate("localStorage.getItem('chimefall.scene.v1')")
    page.goto('https://chimefall.test/index.html#score=' + code)
    expect(page.locator('#sceneName')).to_have_text('Looking Glass')
    assert page.evaluate("localStorage.getItem('chimefall.scene.v1')") == before
    page.locator('#tempo').press('ArrowRight')
    page.reload()
    page.click('#scene')
    page.click('#drafts')
    page.locator('#sceneList .option').click()
    assert stored(page) == draft
    page.close()

    page = launch(browser, 320, 568, touch=True, storage=False)
    page.tap('#share')
    page.tap('#rename')
    page.fill('#newName', 'W' * 30)
    page.tap('#saveName')
    page.tap('#close')
    page.tap('#clear')
    page.tap('#scene')
    page.tap('#drafts')
    width_check(page)
    expect(page.locator('#sceneHint')).to_contain_text('Drafts stay in this tab only')
    page.locator('#sceneList .option').tap()
    expect(page.locator('#board')).to_have_attribute(
        'aria-label', 'W' * 30 + ': 7 strings, 3 drops and 52 impacts in four bars.')
    page.close()
    # A stale tab may still edit and export, but must not clobber a newer session.
    context = browser.new_context(offline=True)
    old, new = context.new_page(), context.new_page()
    for tab in (old, new):
        tab.on('pageerror', lambda exc: problems.append(str(exc)))
        tab.set_default_timeout(4500)
        tab.goto((ROOT / 'index.html').as_uri())
    new.click('#insertString')
    new.click('#next')
    autosave = "localStorage.getItem('chimefall.scene.v1')"
    before = new.evaluate(autosave)
    old.click('#insertSource')
    expect(old.locator('#toast')).to_contain_text('Another tab')
    assert old.evaluate(autosave) == before
    old.click('#share')
    exported = download(old, 'saveScore', '.chime').decode()
    assert old.evaluate('code => ChimeScore.decode(code).sources.length', exported) == 4
    old.reload()
    old.click('#scene')
    old.click('#drafts')
    expect(old.locator('#sceneList .option')).to_have_count(1)
    context.close()
    print('PASS  keyboard and touch recovery, reset, private exports, shared links, clearing and competing tabs')


def layouts(browser):
    sizes = [(320,568), (358,740), (390,844), (490,760), (491,740), (568,320), (626,640), (667,375),
             (768,1024), (800,400), (826,640), (1024,768), (1041,680), (1280,720), (1366,768)]
    title = 'W' * 30
    for width, height in sizes:
        touch = width <= 825
        page = launch(browser, width, height, touch=touch)
        width_check(page)
        page.click('#share')
        page.click('#rename')
        page.fill('#newName', title)
        page.click('#saveName')
        width_check(page)
        page.click('#close')
        width_check(page)
        page.click('#guide')
        width_check(page)
        page.keyboard.press('Escape')
        if touch:
            page.tap('#clear')
            page.tap('[data-tool="drop"]')
            page.touchscreen.tap(*board(page, .5, .1))
            assert len(stored(page)['sources']) == 1
            page.tap('#tune')
            expect(page.locator('#inspector')).to_be_visible()
            width_check(page)
            page.tap('#more')
            assert stored(page)['sources'][0][2] == 8
            page.tap('#closeTune')
            page.tap('#tune')
            page.locator('#offset').focus()
            page.keyboard.press('Escape')
            expect(page.locator('#inspector')).not_to_be_visible()
            page.tap('#undo')
        page.close()
    print('PASS ', len(sizes), 'responsive layouts, touch editing, reduced motion and long titles')


if __name__ == '__main__':
    with sync_playwright() as automation:
        browser = automation.chromium.launch(executable_path=os.environ.get('CHROME_BIN'), headless=True)
        print('Chromium', browser.version)
        desktop(browser)
        exchange(browser)
        recovery(browser)
        layouts(browser)
        page = launch(browser, single=True, storage=False)
        play(page)
        page.click('#next')
        expect(page.locator('#toast')).to_contain_text('Local saving is unavailable')
        page.close()
        print('PASS  single-file build, offline with storage disabled')
        browser.close()
        assert not problems, problems
        print('PASS  no unexpected requests, console errors or uncaught exceptions')
