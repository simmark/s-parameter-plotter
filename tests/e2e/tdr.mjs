// © 2026 Simon Mark. Alle Rechte vorbehalten. Proprietäre Software – Kopieren, Verändern und Weitergeben nur mit schriftlicher Zustimmung (LICENSE.txt).
// TDR im Browser (Pro 0.4): synthetische, verlustarme Leitungen (Kaskade aus ABCD-Abschnitten) mit bekannten Impedanzstufen.
// Schnellwahl, Abschnittserkennung (Connector 92 Ω, Leitung 47/53 Ω), Vergleich zweier Messdateien, andere Seite gespiegelt,
// differentielles TDR (Sdd11 100 Ω, Connector 92 Ω), Zoom und Marker im Diagramm, Achsen von Hand, Speicherung je Datei, CSV.
import { serve, launch, tempDir, Report, until } from './lib.mjs';

const report = new Report('TDR und Vergleich');
const srv = await serve();
const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], add = (a, b) => [a[0] + b[0], a[1] + b[1]];
// sections [Z, delay]; S-parameters of the cascade in 50 Ω
function sparams(sections, f) {
  let A = [1, 0], B = [0, 0], C = [0, 0], D = [1, 0];
  for (const [Z, td] of sections) {
    const th = 2 * Math.PI * f * td, ch = [Math.cos(th), 0], sh = [0, Math.sin(th)];
    [A, B, C, D] = [add(mul(A, ch), mul(B, [sh[0] / Z, sh[1] / Z])), add(mul(A, [sh[0] * Z, sh[1] * Z]), mul(B, ch)), add(mul(C, ch), mul(D, [sh[0] / Z, sh[1] / Z])), add(mul(C, [sh[0] * Z, sh[1] * Z]), mul(D, ch))];
  }
  const z0 = 50, den = add(add(A, [B[0] / z0, B[1] / z0]), add([C[0] * z0, C[1] * z0], D)), m = den[0] ** 2 + den[1] ** 2;
  const dv = x => [(x[0] * den[0] + x[1] * den[1]) / m, (x[1] * den[0] - x[0] * den[1]) / m];
  return { S11: dv(add(add(A, [B[0] / z0, B[1] / z0]), [-C[0] * z0 - D[0], -C[1] * z0 - D[1]])), S22: dv(add(add(D, [B[0] / z0, B[1] / z0]), [-C[0] * z0 - A[0], -C[1] * z0 - A[1]])), S21: dv([2, 0]) };
}
const freqs = Array.from({ length: 1600 }, (_, k) => 10e6 + k * 12.5e6);
const two = secs => ['# Hz S RI R 50', ...freqs.map(f => { const s = sparams(secs, f); return f + ' ' + [s.S11, s.S21, s.S21, s.S22].flat().map(v => v.toPrecision(12)).join(' '); })].join('\n') + '\n';
// 4-port pair of two uncoupled conductors: ports 1,2 = side A (P, N), 3,4 = side B → Zdiff = 2·Zse
const four = secs => ['# Hz S RI R 50', ...freqs.map(f => { const s = sparams(secs, f), Z = [0, 0], M = [[s.S11, Z, s.S21, Z], [Z, s.S11, Z, s.S21], [s.S21, Z, s.S22, Z], [Z, s.S21, Z, s.S22]];
  return f + ' ' + M.flat().flat().map(v => v.toPrecision(12)).join(' '); })].join('\n') + '\n';
const conn = [92, 60e-12];
const files = [
  { name: 'Stripline_A.s2p', mimeType: 'text/plain', buffer: Buffer.from(two([[50, 60e-12], conn, [47, 600e-12], [50, 60e-12]])) },
  { name: 'Stripline_B.s2p', mimeType: 'text/plain', buffer: Buffer.from(two([[50, 60e-12], conn, [53, 600e-12], [50, 60e-12]])) },
  { name: 'Paar.s4p', mimeType: 'text/plain', buffer: Buffer.from(four([[50, 60e-12], [46, 60e-12], [50, 600e-12], [50, 60e-12]])) },
];

let { context, page, errors } = await launch(tempDir('spa-tdr-'));
const ready = () => page.waitForFunction(() => document.getElementById('status-bar').textContent.length > 0 && !document.querySelector('#status-bar .status-dot.warn'));
const segs = () => page.$$eval('.td-segments tbody tr', rows => rows.map(r => parseFloat(r.cells[4].textContent)));
const near = (list, v, tol) => list.some(x => Math.abs(x - v) <= tol);
try {
  await page.goto(srv.url); await ready();
  await page.setInputFiles('#file-input', files);
  await until(page, () => document.getElementById('session-files').dataset.count === '3', undefined, 60000);
  await page.click('#session-files [data-action="session-open"]:has-text("Stripline_A")'); await ready();
  await until(page, () => document.getElementById('session-files').dataset.current === 'Stripline_A.s2p');
  await page.click('#tab-time'); await page.waitForSelector('#td-form');
  report.check('Portbasis-Umschalter im Zeitbereich sichtbar', await page.isVisible('#basis-control .basis-segment'));
  await page.click('[data-action="td-quick"][data-value="P1"]'); await page.waitForSelector('#td-chart svg');
  report.equal('Schnellwahl P1: TDR · Impedanz von S11', [await page.inputValue('#td-form select[name=row]'), await page.inputValue('#td-form select[name=mode]')], ['P1', 'tdr']);
  let z = await segs();
  report.check('Abschnitte: Zuleitung 50 Ω, Leitung 47 Ω, Abschluss 50 Ω', near(z, 50, 1.5) && near(z, 47, 1.2), z.join(', '));
  report.check('Abschnitte: Connector 92 Ω erkannt (bandbegrenzt, ± 6 Ω)', near(z, 92, 6), z.join(', '));
  await page.selectOption('#td-file-form select[name=spec]', { label: 'Stripline_B.s2p' }); await page.click('#td-file-form button[type=submit]');
  await page.waitForFunction(() => document.querySelectorAll('.td-curves tbody tr').length === 2 && !document.querySelector('#time-panel .inline-notice.neutral'), null, { timeout: 60000 });
  const legend = await page.$$eval('#td-chart .mini-legend li', l => l.map(x => x.textContent));
  report.check('Messung B überlagert (Legende mit Dateiname)', legend.some(x => /Stripline_B · S11/.test(x)), legend.join(' | '));
  // markers by clicking into the chart: M1 inside the line section → values of both files differ by ≈ 6 Ω
  await page.fill('#td-form input[name=m1]', '0.6'); await page.click('#td-form button[type=submit]'); await ready();
  const row = await page.$$eval('.td-marker-table tbody tr', trs => trs.map(tr => [...tr.cells].map(c => parseFloat(c.textContent))));
  report.check('Marker bei 0,6 ns: A ≈ 47 Ω, B ≈ 53 Ω', Math.abs(row[0][1] - 47) < 1.5 && Math.abs(row[1][1] - 53) < 1.5, JSON.stringify(row));
  await page.click('[data-action="td-both"]'); await ready();
  const curves = await page.$$eval('.td-curves tbody tr', r => r.map(x => x.textContent));
  report.check('Andere Seite gespiegelt hinzugefügt (S22, Spiegelpunkt = Hin- und Rücklaufzeit)', curves.some(x => /S22.*T = 1\.\d+ ns/.test(x)), curves.join(' | '));
  // the mirrored S22 lies on S11 inside the line (same physical place)
  const row2 = await page.$$eval('.td-marker-table tbody tr', trs => trs.map(tr => [...tr.cells].map(c => parseFloat(c.textContent))));
  report.check('Gespiegeltes S22 trifft S11 im Leitungsabschnitt (± 1,5 Ω)', Math.abs(row2[2][1] - row2[0][1]) < 1.5, JSON.stringify(row2));
  // shift of a curve
  await page.fill('[data-td-curve^="f:"] input[data-td-tr="dt"]', '100'); await page.press('[data-td-curve^="f:"] input[data-td-tr="dt"]', 'Enter'); await page.waitForTimeout(300);
  report.check('Verschiebung +100 ps steht in der Legende', /\+100\.0 ps/.test(await page.textContent('#td-chart .mini-legend')));
  // zoom with the wheel writes the axes; set axes by hand; automatic
  await page.locator('#td-chart svg').scrollIntoViewIfNeeded();
  const box = await page.locator('#td-chart svg').boundingBox();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5); await page.mouse.wheel(0, -400); await page.waitForTimeout(500);
  report.check('Mausrad zoomt X und schreibt die Achsenfelder', (await page.inputValue('#td-axes-form input[name=x0]')) !== '');
  await page.fill('#td-axes-form input[name=y0]', '40'); await page.fill('#td-axes-form input[name=y1]', '60'); await page.click('#td-axes-form button[type=submit]'); await ready();
  const ticks = await page.$$eval('#td-chart text.axis', t => t.map(x => x.textContent));
  report.check('Y-Achse von Hand 40 … 60 Ω', ticks.includes('40') && ticks.includes('60') && !ticks.includes('90'), ticks.join(' '));
  await page.click('#td-chart svg', { position: { x: box.width * 0.6, y: box.height * 0.5 } }); await page.waitForTimeout(700);
  report.check('Klick ins Diagramm setzt Marker 2', (await page.inputValue('#td-form input[name=m2]')) !== '');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-action="td-csv"]')]);
  report.check('CSV der gezeigten Kurven', /Zeitbereich\.csv$/.test(download.suggestedFilename()), download.suggestedFilename());
  // window: Kaiser β, resolution of the window (20 GHz span: β 0 → 0,46/span = 23 ps, β 13 → 1,47/span = 74 ps), range 1/Δf = 80 ns
  await page.selectOption('#td-form select[name=window]', 'kaiser'); await page.click('#td-form button[type=submit]'); await ready();
  await page.fill('#td-form input[name=beta]', '0'); await page.click('#td-form button[type=submit]'); await ready();
  let res = await page.textContent('[data-td="resolution"]');
  report.check('Kaiser β 0: Anstieg ≈ 23 ps, Überschwingen ≈ 8 %', /10–90 % 2[23]\.\d ps/.test(res) && /(Überschwingen|overshoot) [89]\.\d %/.test(res), res);
  report.check('Messbereich ohne Aliasing 1/Δf = 80 ns', /80\.000 ns/.test(await page.textContent('[data-td="range"]')), await page.textContent('[data-td="range"]'));
  await page.fill('#td-form input[name=beta]', '13'); await page.click('#td-form button[type=submit]'); await ready();
  res = await page.textContent('[data-td="resolution"]');
  report.check('Kaiser β 13: Anstieg ≈ 74 ps', /10–90 % 7[34]\.\d ps/.test(res), res);
  report.check('Connector (60 ps) bei β 13 als „unter der Auflösung“ markiert', Number(await page.getAttribute('.td-segments', 'data-short')) >= 1);
  await page.selectOption('#td-form select[name=window]', 'hann'); await page.click('#td-form button[type=submit]'); await ready();
  // velocity factor: S21 of Stripline_A (780 ps in total) with VF 0,5 → 0,5 · c · 780 ps ≈ 116,9 mm; the length axis switches on
  await page.selectOption('#td-form select[name=row]', 'P2'); await page.selectOption('#td-form select[name=mode]', 'step'); await page.click('#td-form button[type=submit]'); await ready();
  await page.fill('#td-form input[name=vf]', '0,5'); await page.click('#td-form button[type=submit]'); await ready();
  const facts = await page.textContent('#time-panel .cn-facts');
  report.check('Verkürzungsfaktor 0,5: εeff = 4, Längenachse an, Länge aus der Laufzeit ≈ 117 mm', (await page.inputValue('#td-form input[name=eps]')) === '4' && (await page.inputValue('#td-form select[name=axis]')) === 'length' && /≈ 11[67]\.\d mm/.test(facts), facts.replace(/\s+/g, ' ').slice(0, 220));
  report.check('Achse in mm beschriftet', /Länge \[mm\]/.test(await page.textContent('#td-chart svg')));
  await page.selectOption('#td-form select[name=row]', 'P1'); await page.click('#td-form button[type=submit]'); await ready();
  await page.selectOption('#td-form select[name=mode]', 'tdr'); await page.selectOption('#td-form select[name=axis]', 'time');
  await page.fill('#td-form input[name=vf]', ''); await page.click('#td-form button[type=submit]'); await ready();
  report.equal('VF geleert: εeff wieder leer', await page.inputValue('#td-form input[name=eps]'), '');
  // differential TDR
  await page.click('#session-files [data-action="session-open"]:has-text("Paar")'); await ready();
  await page.click('#tab-ports'); await page.click('button[data-action="pair-preset"][data-value="adjacent"]'); await ready();
  await page.click('#tab-time'); await page.waitForSelector('#td-form');
  await page.click('#basis-control button[data-value="mm"]'); await ready();
  const quick = await page.$$eval('[data-action="td-quick"]', b => b.map(x => x.textContent));
  report.check('Schnellwahl differentiell: D1 · 100 Ω und D2 · 100 Ω', quick.includes('D1 · 100 Ω') && quick.includes('D2 · 100 Ω'), quick.join(', '));
  await page.click('[data-action="td-quick"][data-value="D1"]'); await ready();
  z = await segs();
  report.check('Sdd11: 100 Ω Leitung und Connector ≈ 92 Ω differentiell', near(z, 100, 1.5) && near(z, 92, 6), z.join(', '));
  // per file: reload keeps curves, shift and axes of Stripline_A
  await page.click('#session-files [data-action="session-open"]:has-text("Stripline_A")'); await ready();
  await page.reload(); await ready();
  await page.click('#session-files [data-action="session-open"]:has-text("Stripline_A")').catch(() => {}); await ready();
  await page.click('#tab-time'); await page.waitForSelector('#td-chart svg');
  await page.waitForFunction(() => document.querySelectorAll('.td-curves tbody tr').length === 3, null, { timeout: 60000 });
  report.check('Neuladen: drei Kurven, Verschiebung und Achsen bleiben bei der Datei', (await page.inputValue('#td-axes-form input[name=y0]')) === '40' && (await page.inputValue('[data-td-curve^="f:"] input[data-td-tr="dt"]')) === '100');
  report.equal('Keine JavaScript-Fehler', errors, []);
} catch (error) {
  report.check('Ablauf ohne Ausnahme', false, error.message.split('\n')[0]);
} finally {
  await context.close();
}
srv.close();
process.exit(report.done() ? 0 : 1);
