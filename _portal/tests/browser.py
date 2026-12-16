"""Run against a fresh npm run dev. Only fictional data, no external requests."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = 'http://127.0.0.1:4173/nalinisnerds/'
screens = os.getenv('SCREENS')
errors = []
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    def login(name):
        page = browser.new_page(viewport={'width':1440,'height':1000})
        page.set_default_timeout(4500)
        page.on('pageerror',lambda exc: errors.append(str(exc)))
        page.on('dialog',lambda dialog:dialog.accept())
        page.goto(root)
        page.click('.portal-entry')
        page.click('[data-action="demo:'+name+'"]')
        page.wait_for_selector('nav',state='attached')
        page.evaluate('document.fonts.ready')
        return page
    def act(a):
        t.click('[data-action="'+a+'"]')
    def submit():
        t.locator('dialog button.primary:not([type])').click()
        t.wait_for_timeout(250)
        if t.is_visible('dialog [role=alert]') and t.inner_text('dialog [role=alert]'):
            raise ValueError(t.inner_text('dialog [role=alert]'))
    def fill(name,value):
        t.fill('dialog [name="'+name+'"]',value)
    def navigate(name):
        if t.viewport_size['width']<=840:
            t.select_option('[name=mobilePage]',name)
        else:
            act('nav:'+name)
        t.wait_for_selector('[aria-current=page][data-action="nav:'+name+'"]',state='attached')
    for name in ['nalini','jamie','sky']:
        t=login(name)
        for width in [1440,390,320]:
            t.set_viewport_size({'width':width,'height':990})
            if screens and width!=320:
                t.screenshot(path=str(Path(screens)/(name+str(width)+'.png')),full_page=True)
            for key in t.locator('nav button').evaluate_all('els=>els.map(b=>b.dataset.action.split(":")[1])'):
                navigate(key)
                assert t.evaluate('document.documentElement.scrollWidth<=innerWidth'),(name,width,key)
            navigate('home')
        print('Navigation and layout passed',name,flush=True)
        t.close()
    t=login('nalini')
    act('add')
    fill('name','Example')
    fill('subjects','English, Chemistry')
    fill('parent','Demo guardian')
    fill('guardian','fictional@example.test')
    submit()
    t.wait_for_selector('#previews article')
    assert 'No appointment yet' in t.inner_text('#previews')
    submit()
    t.wait_for_selector('dialog',state='hidden')
    navigate('students')
    assert 'Example' in t.inner_text('#page')
    navigate('hours')
    act('rule')
    fill('start','08:00')
    fill('end','10:00')
    submit()
    t.wait_for_selector('text=08:00 – 10:00')
    navigate('notes')
    act('note')
    fill('body','Private rehearsal')
    submit()
    t.wait_for_selector('text=Private rehearsal')
    navigate('library')
    act('resource')
    fill('title','Example guide')
    fill('subject','English')
    fill('url','https://example.org/')
    submit()
    t.wait_for_selector('text=Example guide')
    t.close()
    t=login('sky')
    navigate('feedback')
    act('writeFeedback')
    fill('body','Test feedback')
    submit()
    t.wait_for_selector('text=Test feedback')
    t.close()
    t=login('jamie')
    navigate('book')
    act('week:7')
    t.locator('#slots button').first.click()
    fill('subject','Example subject')
    submit()
    t.wait_for_selector('text=Example subject')
    assert 'Pending' in t.inner_text('#page')
    assert 'Private rehearsal' not in t.inner_text('main')
    t.close()
    t=login('nalini')
    navigate('requests')
    t.locator('article').filter(has_text='Example subject').get_by_text('Review').click()
    fill('details','Virtual instructions')
    submit()
    t.wait_for_selector('dialog',state='hidden')
    t.close()
    t=login('jamie')
    navigate('sessions')
    assert 'Confirmed' in t.locator('article').filter(has_text='Example subject').inner_text()
    assert not errors,errors
    print('Onboarding, availability, note, resource, feedback, booking, approval passed')
