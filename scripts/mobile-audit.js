// Mobile audit (CP-04): playwright-cli run-code --filename=scripts/mobile-audit.js with `npm run dev -- -p 3100` and the local QA accounts.
async page => {
  const base = 'http://localhost:3100';
  const group = '00000000-0000-4000-8000-00000000f001';
  const login = async (email) => {
    await page.context().clearCookies();
    await page.goto(base + '/login');
    await page.getByRole('textbox', { name: 'Email' }).fill(email);
    await page.locator('input[type=password]').fill('QaPass-12345');
    await page.locator('input[type=password]').press('Enter');
    await page.waitForURL(/\/(teacher|student)/, { timeout: 20000 });
  };
  const measure = () => {
    const out = { scroll: document.documentElement.scrollWidth - window.innerWidth, small: [], fonts: [] };
    const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    for (const el of document.querySelectorAll('a[href],button,summary,[role=tab],select,input[type=radio],input[type=checkbox],input[type=file]')) {
      if (!visible(el)) continue;
      const target = (el.matches('input[type=radio],input[type=checkbox]') && el.closest('label')) || el;
      const r = target.getBoundingClientRect();
      if (r.height < 43.5 || r.width < 43.5) out.small.push(`${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''}"${(el.innerText || el.getAttribute('aria-label') || el.name || '').trim().slice(0, 24)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    for (const el of document.querySelectorAll('input:not([type=radio]):not([type=checkbox]):not([type=hidden]),textarea,select')) {
      if (!visible(el)) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs < 16) out.fonts.push(`${el.tagName.toLowerCase()}[${el.name}] ${fs}px`);
    }
    const wide = [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 3).map(e => e.tagName.toLowerCase() + '.' + (typeof e.className === 'string' ? e.className.split(' ')[0] : ''));
    out.wide = wide;
    return out;
  };
  const pages = {
    anon: ['/', '/login', '/register', '/join/abcd1234'],
    'qa-teacher@example.test': ['/teacher', `/teacher/groups/${group}`, '/teacher/tests', '/teacher/escalations', '/teacher/ai'],
    'qa-student@example.test': ['/student', '/student/tutor', '/student/practice', '/student/tests'],
  };
  const report = [];
  for (const [who, paths] of Object.entries(pages)) {
    if (who !== 'anon') await login(who); else await page.context().clearCookies();
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of paths) {
        await page.goto(base + path);
        await page.waitForLoadState('networkidle').catch(() => {});
        const m = await page.evaluate(measure);
        report.push(`${width} ${path}: scroll+${m.scroll}${m.wide.length ? ' wide=' + m.wide.join(',') : ''} | small(${m.small.length}): ${[...new Set(m.small)].slice(0, 8).join('; ')} | fonts(${m.fonts.length}): ${[...new Set(m.fonts)].slice(0, 4).join('; ')}`);
      }
    }
  }
  return report.join('\n');
}
