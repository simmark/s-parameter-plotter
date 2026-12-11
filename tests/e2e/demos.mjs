// © 2026 Simon Mark. Alle Rechte vorbehalten. Proprietäre Software – Kopieren, Verändern und Weitergeben nur mit schriftlicher Zustimmung (LICENSE.txt).
// TDR-Beispiele: „Microstrip 50 Ω“ und „Microstrip 100 Ω diff“ öffnen eine synthetische Messung als Sitzungsdatei, gehen in den
// Zeitbereich und zeigen das TDR mit vorgeladenen Einstellungen (Kaiser β 6, Längenachse εeff 3,3, Toleranzband, Gegenseite gespiegelt).
import { serve, launch, tempDir, Report } from './lib.mjs';

const report = new Report('TDR-Beispiele Microstrip');
const srv = await serve();
const { context, page, errors } = await launch(tempDir('spa-demo-'));
const segs = () => page.$$eval('.td-segments tbody tr', rows => rows.map(r => parseFloat(r.cells[4].textContent)));
try {
  page.setDefaultTimeout(60000);
  await page.goto(srv.url); await page.waitForSelector('#session-files', { state: 'attached' });
  await page.click('[data-action="demo-ms"][data-value="se"]');
  await page.waitForFunction(() => /Microstrip 50 Ohm SE/.test(document.getElementById('file-chip-name').textContent) && document.querySelector('#td-chart svg'));
  report.equal('50 Ω: Zeitbereich offen, TDR von P1, Längenachse, εeff 3,3, Kaiser', [await page.inputValue('#td-form select[name=row]'), await page.inputValue('#td-form select[name=mode]'), await page.inputValue('#td-form select[name=axis]'), await page.inputValue('#td-form input[name=eps]'), await page.inputValue('#td-form select[name=window]')], ['P1', 'tdr', 'length', '3.3', 'kaiser']);
  const legend = await page.textContent('#td-chart .mini-legend');
  report.check('50 Ω: S22 gespiegelt und Toleranzband 50 Ω ± 10 % in der Legende', /S22.*gespiegelt/.test(legend) && /Toleranz 50 Ω ± 10 %/.test(legend), legend);
  let z = await segs();
  report.check('50 Ω: Leitung ≈ 53 Ω, Launch kapazitiv (< 50 Ω) und Übergang induktiv (> 50 Ω) erkannt', z.some(v => Math.abs(v - 53.2) < 1) && z.some(v => v < 47) && z.some(v => v > 55), z.join(', '));
  report.check('Kurze Steckerabschnitte als „unter der Auflösung“ markiert (6 GHz)', Number(await page.getAttribute('.td-segments', 'data-short')) >= 2);
  await page.click('[data-action="demo-ms"][data-value="diff"]');
  await page.waitForFunction(() => /100 Ohm diff/.test(document.getElementById('file-chip-name').textContent) && document.querySelector('#td-form select[name=row]')?.value === 'D1');
  await page.waitForSelector('.td-segments');
  report.check('100 Ω diff: Mixed Mode, TDR Sdd11, Sdd22 gespiegelt', /Sdd11/.test(await page.textContent('#td-chart .mini-legend')) && /Sdd22.*gespiegelt/.test(await page.textContent('#td-chart .mini-legend')));
  z = await segs();
  report.check('100 Ω diff: Leitung ≈ 102 Ω', z.some(v => Math.abs(v - 101.6) < 1.5), z.join(', '));
  report.equal('Beide Beispiele liegen als Dateien in der Sitzung (zum Vergleichen)', await page.getAttribute('#session-files', 'data-count'), '2');
  report.equal('Keine JavaScript-Fehler', errors, []);
} catch (error) {
  report.check('Ablauf ohne Ausnahme', false, error.message.split('\n')[0]);
} finally {
  await context.close();
}
srv.close();
process.exit(report.done() ? 0 : 1);
