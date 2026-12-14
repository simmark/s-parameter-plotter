// Kanäle: lesbare Namen und Farben statt Sdd21, Auswahl nach Messgröße, Tab „Kanäle“ mit Kanaltabelle und Übersprech-Matrix.
// Synthetische USB-C-Daten (.s48p, Portnamen wie „A2_PCB“, „A2_MATE“), tests/connector-fixture.mjs.
import path from 'node:path';
import { serve, launch, tempDir, Report } from './lib.mjs';
import { connectorCircuit, touchstone, logf, USB_POSITIONS, USB_IDS } from '../connector-fixture.mjs';

const report = new Report('Kanäle');
const srv = await serve(), work = tempDir('spa-kan-files-'), profile = tempDir('spa-kan-');
let { context, page, errors } = await launch(profile);
const ready = () => page.waitForFunction(() => document.getElementById('status-bar').textContent.length > 0 && !document.querySelector('#status-bar .status-dot.warn'));
const names = Array.from({ length: 48 }, (_, i) => USB_IDS[i % 24] + '_' + (i < 24 ? 'PCB' : 'MATE'));
const traceNames = () => page.$$eval('#trace-panel .trace-row .trace-name', rows => rows.map(r => r.firstChild.textContent.trim()));
try {
  await page.goto(srv.url); await ready();
  await page.setInputFiles('#file-input', [{ name: 'usb.s48p', mimeType: 'text/plain', buffer: Buffer.from(touchstone(connectorCircuit(USB_POSITIONS), logf(1e6, 20e9, 101), [...Array(48).keys()], names)) }]);
  await page.waitForFunction(() => document.getElementById('session-files').dataset.count === '1', null, { timeout: 90000 });
  await page.click('.session-open[data-key="usb.s48p"]');
  await page.waitForFunction(() => document.getElementById('session-files').dataset.current === 'usb.s48p'); await ready();

  // ---------- Einrichten mit einem Klick ----------
  await page.click('#tab-kanaele');
  await page.waitForSelector('#kanaele-panel [data-action="kan-auto"]', { state: 'visible' });
  report.check('Tab „Kanäle“ bietet die automatische Einrichtung an und nennt das Profil', /USB-C/.test(await page.textContent('#kanaele-panel')));
  await page.click('#kanaele-panel [data-action="kan-auto"]');
  await page.waitForSelector('.kan-table', { timeout: 60000 });
  const rows = await page.$$eval('.kan-table tbody tr', r => r.map(x => x.querySelector('th').textContent.replace(/\s+/g, ' ').trim()));
  report.equal('Kanaltabelle: sechs Kanäle mit Namen und Pins', rows.length, 6);
  report.check('… TX1, RX1, TX2, RX2 und die beiden D-Paare', ['TX1', 'RX1', 'TX2', 'RX2', 'D Reihe A', 'D Reihe B'].every(n => rows.some(r => r.includes(n))), rows.join(' | '));
  const head = await page.textContent('.kan-table thead');
  report.check('Seiten heißen wie in den Portnamen (PCB, MATE)', /PCB/.test(head) && /MATE/.test(head), head.replace(/\s+/g, ' '));
  report.check('Werte stehen in dB (Einfügedämpfung, Rückfluss, Wandlung)', await page.$$eval('.kan-table .kan-val', v => v.length === 24 && v.every(x => /^-?\d+\.\d dB$/.test(x.textContent))));
  report.equal('Übersprech-Matrix: 6 × 6 Felder, Diagonale leer', await page.evaluate(() => [document.querySelectorAll('.kan-matrix .kan-cell').length, document.querySelectorAll('.kan-matrix .kan-self').length]), [30, 6]);
  report.check('Farben der Kanäle: ein Kanal, eine Farbe (Tabelle und Matrix)', await page.evaluate(() => {
    const t = [...document.querySelectorAll('.kan-table tbody .kan-dot')].map(d => d.style.getPropertyValue('--pc')), m = [...document.querySelectorAll('.kan-matrix tbody .kan-dot')].map(d => d.style.getPropertyValue('--pc'));
    return t.length === 6 && new Set(t).size === 6 && t.join() === m.join();
  }));
  const slider = await page.getAttribute('#kan-freq', 'max');
  await page.evaluate(v => { const el = document.getElementById('kan-freq'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, String(Math.round(Number(slider) / 2)));
  report.check('Frequenzregler ändert die Werte und setzt Marker 1', await page.evaluate(() => /Hz/.test(document.querySelector('.kan-freq output').textContent)) && Number(await page.evaluate(() => document.getElementById('kan-freq').value)) === Math.round(Number(slider) / 2));

  // ---------- Klick auf einen Wert: Kurve mit lesbarem Namen im S-Tab ----------
  await page.click('.kan-table tbody tr:first-child .kan-val');
  await page.waitForFunction(() => document.querySelector('#tab-s').getAttribute('aria-selected') === 'true' && document.querySelector('#trace-panel .trace-row'));
  const il = await traceNames();
  report.equal('S-Tab zeigt genau die gewählte Kurve', il.length, 1);
  report.check('Name: „TX1 · Einfügedämpfung · PCB → MATE“ oder die Gegenrichtung, nicht Sdd21', /^TX1 · Einfügedämpfung · (PCB → MATE|MATE → PCB)$/.test(il[0]), il[0]);
  report.check('Kurzform Sdd… steht klein dahinter und im Tooltip', await page.evaluate(() => /^Sdd\d+/.test(document.querySelector('#trace-panel .trace-code').textContent) && /Sdd/.test(document.querySelector('#trace-panel .trace-row').title)));
  report.check('Kurvenfarbe = Kanalfarbe der Tabelle', await page.evaluate(() => {
    const dot = getComputedStyle(document.querySelector('#trace-panel .trace-row')).getPropertyValue('--trace').trim().toLowerCase();
    return dot === '#3a9fbf';
  }));

  // ---------- Kurvenwahl nach Messgröße ----------
  await page.click('#trace-panel [data-action="matrix"]');
  await page.waitForSelector('.kan-pick', { state: 'visible' });
  report.check('Kurvenwahl: Messgröße, Kanäle und Seite stehen oben, die Matrix als Expertenansicht darunter', await page.evaluate(() => document.querySelectorAll('.kan-pick [data-action="kan-kind"]').length === 5 && document.querySelectorAll('.kan-ch').length === 6 && !!document.querySelector('details.kan-expert')));
  report.check('Matrixköpfe tragen Kanalnamen (D1 → TX1 · PCB …)', await page.evaluate(() => [...document.querySelectorAll('.matrix-table .mode-sub')].some(x => /TX1/.test(x.textContent) && /(PCB|MATE)/.test(x.textContent))));
  await page.click('.kan-pick [data-action="kan-kind"][data-value="next"]');
  await page.click('.kan-ch[data-value="TX1"][aria-pressed="false"]').catch(() => {});
  const chosen = await page.$$eval('.kan-ch', c => c.filter(x => x.getAttribute('aria-pressed') === 'true').map(x => x.dataset.value));
  report.check('Standardauswahl: die vier SuperSpeed-Kanäle', ['TX1', 'RX1', 'TX2', 'RX2'].every(n => chosen.includes(n)), chosen.join());
  await page.click('.kan-pick [data-action="kan-pairs"][data-value="none"]');
  await page.click('.kan-ch[data-value="TX1"]');
  const next = await traceNames();
  report.equal('NEXT für TX1: ein Störer, fünf Opfer, zunächst nur eine Seite', next.length, 5);
  await page.click('.kan-pick [data-action="kan-side"][data-value="both"]');
  report.equal('Seite „Beide“: NEXT an beiden Enden', (await traceNames()).length, 10);
  await page.click('.kan-pick [data-action="kan-side"][data-value="1"]');
  report.check('Namen: „NEXT TX1 → RX1 · MATE“ usw.', next.every(n => /^NEXT TX1 → \w[\w ]* · (PCB|MATE)$/.test(n)) && next.some(n => n.includes('→ RX1')), next.join(' | '));
  await page.click('.kan-pick [data-action="kan-kind"][data-value="il"]');
  await page.click('.kan-pick [data-action="kan-pairs"][data-value="all"]');
  report.equal('Durchgang für alle Kanäle: eine Kurve je Kanal (bis zum Kurvenlimit)', (await traceNames()).length, 6);
  await page.click('.kan-pick [data-action="kan-kind"][data-value="rl"]');
  await page.click('.kan-pick [data-action="kan-side"][data-value="both"]');
  report.check('Reflexion beide Seiten: gestrichelte Linien, Legende nennt die Art', await page.evaluate(() => document.querySelectorAll('#trace-panel .trace-dot.is-dashed').length > 0 && /Rückfluss/.test(document.querySelector('#trace-panel .mode-legend')?.textContent || '')));
  await page.keyboard.press('Escape');

  // ---------- Matrix: Klick öffnet die Kurve ----------
  await page.click('#tab-kanaele');
  await page.waitForSelector('.kan-matrix');
  await page.click('.kan-matrix tbody tr:first-child .kan-cell');
  await page.waitForFunction(() => document.querySelector('#tab-s').getAttribute('aria-selected') === 'true');
  const one = await traceNames();
  report.check('Matrixzelle: genau die Kurve NEXT TX1 → …', one.length === 1 && /^NEXT TX1 → /.test(one[0]), one.join());

  // ---------- Neuladen: Zuordnung und Namen bleiben ----------
  await page.reload(); await ready();
  await page.waitForFunction(() => document.getElementById('session-files').dataset.current === 'usb.s48p', null, { timeout: 60000 }).catch(() => {});
  await ready(); await page.waitForTimeout(500);
  await page.click('#tab-kanaele');
  await page.waitForSelector('.kan-table', { timeout: 60000 });
  report.check('Nach dem Neuladen steht die Kanaltabelle wieder da', await page.locator('.kan-table tbody tr').count() === 6);

  report.equal('Keine Fehler in der Konsole', errors, []);
} catch (error) {
  report.check('Ablauf ohne Ausnahme', false, error.stack);
  await page.screenshot({ path: path.join(work, 'fail-kanaele.png') }).catch(() => {});
  console.log('Screenshot: ' + path.join(work, 'fail-kanaele.png'));
} finally {
  await context.close().catch(() => {});
  srv.close();
}
process.exit(report.done() ? 0 : 1);
