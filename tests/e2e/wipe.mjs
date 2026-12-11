// © 2026 Simon Mark. Alle Rechte vorbehalten. Proprietäre Software – Kopieren, Verändern und Weitergeben nur mit schriftlicher Zustimmung (LICENSE.txt).
// „Alle Daten löschen“ (Speicher & Sicherung): Sitzung, Bibliothek und Einstellungen der App sind danach weg, Schlüssel anderer
// Apps auf demselben Ursprung bleiben; Abbrechen löscht nichts. Dazu: Suchfeld behält Cursor und Reihenfolge der Buchstaben.
import { serve, launch, tempDir, Report, until } from './lib.mjs';

const report = new Report('Alle Daten löschen · Suchfeld');
const srv = await serve();
const { context, page, errors } = await launch(tempDir('spa-wipe-'));
const s1p = name => ({ name, mimeType: 'text/plain', buffer: Buffer.from('# Hz S RI R 50\n1e6 0.1 0\n2e6 0.2 0\n') });
try {
  await page.goto(srv.url);
  await page.waitForSelector('#session-files', { state: 'attached' });
  await page.setInputFiles('#file-input', Array.from({ length: 10 }, (_, i) => s1p('datei' + i + '.s1p')));
  await until(page, () => document.getElementById('session-files').dataset.count === '10', undefined, 60000);
  await page.click('#session-filter'); await page.keyboard.type('abc', { delay: 60 });
  report.equal('Suchfeld: getippter Text bleibt in der richtigen Reihenfolge', await page.inputValue('#session-filter'), 'abc');
  await page.fill('#session-filter', '');
  await page.evaluate(() => { localStorage.setItem('fremde-app', 'bleibt'); localStorage.setItem('spa-theme', 'dark'); });
  await page.waitForTimeout(800);
  await page.click('#storage-button'); await page.waitForSelector('[data-action="storage-wipe-ask"]');
  await page.click('[data-action="storage-wipe-ask"]'); await page.click('[data-action="storage-wipe-cancel"]');
  report.check('Abbrechen: nichts gelöscht', (await page.evaluate(async () => (await Store.diagnose()).sessionFiles)) === 10);
  await page.click('[data-action="storage-wipe-ask"]');
  await Promise.all([page.waitForNavigation({ timeout: 20000 }), page.click('[data-action="storage-wipe"]')]);
  await page.waitForSelector('#session-files', { state: 'attached' }); await page.waitForTimeout(1200);
  const after = await page.evaluate(async () => ({ keys: Object.keys(localStorage), files: (await Store.diagnose()).files, count: document.getElementById('session-files').dataset.count || '0', theme: document.documentElement.dataset.theme }));
  report.equal('Nach dem Löschen: keine Dateien mehr gespeichert', after.files, 0);
  report.check('Nach dem Löschen: Sitzung leer', after.count === '0' || after.count === '', after.count);
  report.check('Einstellungen der App weg (Design wieder hell), Schlüssel anderer Apps bleiben', after.theme === 'light' && after.keys.includes('fremde-app') && !after.keys.some(k => k.startsWith('spa-') && k !== 'spa-wipe'), after.keys.join(', '));
  report.equal('Keine JavaScript-Fehler', errors, []);
} catch (error) {
  report.check('Ablauf ohne Ausnahme', false, error.message.split('\n')[0]);
} finally {
  await context.close();
}
srv.close();
process.exit(report.done() ? 0 : 1);
