// © 2026 Simon Mark. Alle Rechte vorbehalten.
// Aufbereiten: Tab mit Rauschschätzung, Glätten im Mixed Mode (gegen bekannte Wahrheit), Messpunkte reduzieren, Ergebnisse als neue
// Sitzungsdateien mit Herkunft, Original unverändert, 320 px ohne Überlauf, keine Fehler in der Konsole. Nur synthetische Daten.
import { serve, launch, tempDir, Report, until } from './lib.mjs';

const report = new Report('Aufbereiten');
const srv = await serve();
const TAU = 2 * Math.PI, m = 401, num = v => Number(v.toPrecision(12)).toString();
let seed = 5;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gauss = () => { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * rnd()); };
// Wahrheit wie im Kern-Test: Leitungen 1→3, 2→4, leicht ungleich (Modenumwandlung steigt mit √f), Paare 1-2 und 3-4.
function truthAt(f) {
  const w = TAU * f, c = (a, ph) => [a * Math.cos(ph), a * Math.sin(ph)], S = Array.from({ length: 16 }, () => [0, 0]);
  const thru = c(0.92 * Math.exp(-f / 4e9), -w * 1.2e-9), thru2 = c(0.92 * Math.exp(-f / 4e9) * (1 + 1e-4 * Math.sqrt(f / 1e6)), -w * 1.2e-9 - 2e-4);
  const refl = c(0.03 + 0.05 * f / 1e9, -w * 0.4e-9 + 1), xt = c(3e-5 * (f / 1e6) ** 0.8, -w * 0.7e-9 + 2);
  const set = (i, j, v) => { S[i * 4 + j] = v; S[j * 4 + i] = v; };
  set(0, 2, thru); set(1, 3, thru2); set(0, 0, refl); set(1, 1, refl); set(2, 2, refl); set(3, 3, refl); set(0, 1, xt); set(2, 3, xt); set(0, 3, xt); set(1, 2, xt);
  return S;
}
const freq = Array.from({ length: m }, (_, p) => 1e6 * 1000 ** (p / (m - 1))), sig = 10 ** (-80 / 20) / Math.SQRT2;
const truth = freq.map(truthAt), noisy = truth.map(S => S.map(([a, b]) => [a + sig * gauss(), b + sig * gauss()]));
const file = ['! synthetisch: zwei Leitungen, Rauschen -80 dB', '# Hz S RI R 50', ...freq.flatMap((f, p) => [0, 1, 2, 3].map(i =>
  (i ? '  ' : num(f) + ' ') + [0, 1, 2, 3].map(j => noisy[p][i * 4 + j].map(num).join(' ')).join(' ')))].join('\n') + '\n';

let one = await launch(tempDir('spa-prep-a-')), small = null;
const ready = page => page.waitForFunction(() => document.getElementById('status-bar').textContent.length > 0 && !document.querySelector('#status-bar .status-dot.warn'));
const count = (page, n) => page.waitForFunction(k => document.getElementById('session-files').dataset.count === String(k), n, { timeout: 90000 });
const textOf = (page, name) => page.evaluate(async n => { const e = (await Store.entries('session')).find(x => x.name === n); return e ? await (await Store.fileOf(e)).text() : ''; }, name);
try {
  const { page, errors } = one;
  await page.goto(srv.url); await ready(page);
  await page.setInputFiles('#file-input', [{ name: 'leitung.s4p', mimeType: 'text/plain', buffer: Buffer.from(file) }]);
  await count(page, 1);
  await page.click('.session-open[data-key="leitung.s4p"]');
  await page.waitForFunction(() => document.getElementById('session-files').dataset.current === 'leitung.s4p'); await ready(page);

  await page.click('#tab-aufbereitung'); await page.waitForSelector('#prep-domain', { timeout: 30000 });
  const head = await page.evaluate(() => document.getElementById('aufbereitung-panel').textContent);
  const est = Number((/Median über alle Kurven\): ([−\-\d,]+) dB/.exec(head) || [])[1]?.replace('−', '-').replace(',', '.'));
  report.check('Rauschschätzung im Tab nahe der Wahrheit (−80 dB ± 3 dB)', Math.abs(est + 80) <= 3, String(est));
  report.check('Ohne Portpaare gibt es nur Single Ended und einen Hinweis', await page.evaluate(() => document.querySelectorAll('#prep-domain option').length === 1) && /Portpaare gesetzt/.test(head));

  // Portpaare 1-2, 3-4 setzen, dann Mixed Mode
  await page.click('#tab-ports'); await page.click('[data-action="pair-preset"][data-value="adjacent"]');
  await page.waitForFunction(() => document.querySelectorAll('[data-action="remove-pair"]').length === 2);
  await page.click('#tab-aufbereitung'); await page.waitForFunction(() => document.querySelectorAll('#prep-domain option').length === 2);
  await page.selectOption('#prep-domain', 'mm');
  await page.click('[data-action="prep-smooth"]'); await page.waitForSelector('#prep-smooth-sum', { timeout: 60000 });
  const sum = await page.evaluate(() => document.getElementById('prep-smooth-sum').textContent);
  report.check('Mixed Mode: Glätten ändert Werte und nennt die Zahl', /Geändert: \d+ von 6416 Werten/.test(sum), sum);
  report.check('Vorschau zeichnet', await page.evaluate(() => { const c = document.getElementById('prep-plot'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) k++; return k > 500; }));
  await page.click('[data-action="prep-smooth-save"]'); await count(page, 2);
  const smoothed = await textOf(page, 'leitung_geglaettet.s4p');
  report.check('Neue Datei „leitung_geglaettet.s4p“ mit Herkunft (SHA-256) und Prüfstatus', /Quelle: leitung\.s4p \(SHA-256 [0-9a-f]{64}\)/.test(smoothed) && /Pruefstatus: UNVERIFIED/.test(smoothed) && /Mixed Mode \(Paare 1-2, 3-4\)/.test(smoothed));
  report.check('Original unverändert', await textOf(page, 'leitung.s4p') === file);
  // gegen die Wahrheit: Modenumwandlung Sc1d1 in 1–30 MHz
  const gain = await page.evaluate(({ smoothed, file, truth, freq }) => {
    const read = (t, n) => { const r = SBCore.parseTouchstone(t, n), k = r.f.length, s = []; for (let p = 0; p < k; p++) { const a = new Float64Array(32); for (let e = 0; e < 16; e++) { a[2 * e] = r.re[p * 16 + e]; a[2 * e + 1] = r.im[p * 16 + e]; } s.push(a); } return { n: 4, refs: [50, 50, 50, 50], freq: Float64Array.from(r.f), samples: s }; };
    const T = { n: 4, refs: [50, 50, 50, 50], freq: Float64Array.from(freq), samples: truth.map(S => Float64Array.from(S.flat())) };
    const pairs = [[0, 1], [2, 3]], mm = x => Prep.toMixed(x, pairs).net, tt = mm(T);
    const err = x => { const y = mm(x); let e = 0, k = 0; for (let p = 0; p < freq.length; p++) if (freq[p] < 3e7) { e += (y.samples[p][16] - tt.samples[p][16]) ** 2 + (y.samples[p][17] - tt.samples[p][17]) ** 2; k++; } return 10 * Math.log10(e / k); };
    return { before: err(read(file, 'a.s4p')), after: err(read(smoothed, 'b.s4p')) };
  }, { smoothed, file, truth, freq });
  report.check('Geglättete Datei: Modenumwandlung näher an der Wahrheit (mindestens 6 dB)', gain.after <= gain.before - 6, gain.before.toFixed(1) + ' → ' + gain.after.toFixed(1) + ' dB');

  // Reduzieren (auf der geglätteten Datei, die jetzt offen ist)
  await page.click('.session-open[data-key="leitung_geglaettet.s4p"]');
  await page.waitForFunction(() => document.getElementById('session-files').dataset.current === 'leitung_geglaettet.s4p'); await ready(page);
  await page.click('#tab-aufbereitung'); await page.waitForSelector('#prep-tol');
  await page.click('[data-action="prep-reduce"]'); await page.waitForSelector('#prep-reduce-sum', { timeout: 60000 });
  const rsum = await page.evaluate(() => document.getElementById('prep-reduce-sum').textContent);
  const kept = Number((/401 → (\d+) Punkte/.exec(rsum) || [])[1]);
  report.check('Reduzieren: weniger Punkte und Prüfung an allen 401 Originalpunkten bestanden', kept > 1 && kept < 401 && /Prüfung an allen 401 Originalpunkten bestanden/.test(rsum), rsum);
  await page.click('[data-action="prep-reduce-save"]'); await count(page, 3);
  const red = await textOf(page, 'leitung_geglaettet_reduziert.s4p');
  const pts = await page.evaluate(t => SBCore.parseTouchstone(t, 'x.s4p').f.length, red);
  report.check('Neue Datei „…_reduziert.s4p“ hat die angezeigte Punktzahl und nennt die Prüfung', pts === kept && /Geprueft an allen 401 Originalpunkten/.test(red), pts + ' Punkte');

  // Handy 320 px
  small = await launch(tempDir('spa-prep-b-'), { mobile: true });
  const p2 = small.page; await p2.setViewportSize({ width: 320, height: 720 });
  await p2.goto(srv.url); await ready(p2);
  await p2.setInputFiles('#file-input', [{ name: 'leitung.s4p', mimeType: 'text/plain', buffer: Buffer.from(file) }]);
  await count(p2, 1); await until(p2, () => !!document.getElementById('session-files').dataset.current);
  await p2.evaluate(() => document.getElementById('tab-aufbereitung').click()); await p2.waitForSelector('#prep-domain', { timeout: 30000 });
  await p2.evaluate(() => document.querySelector('[data-action="prep-smooth"]').click()); await p2.waitForSelector('#prep-smooth-sum', { timeout: 60000 });
  const over = await p2.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  report.check('320 px: kein waagerechtes Überlaufen im Tab', over <= 1, String(over));

  report.check('Keine Fehler in der Konsole', !errors.length && !small.errors.length, [...errors, ...small.errors].join(' | ').slice(0, 300));
} catch (error) {
  report.check('Test lief ohne Ausnahme', false, String(error?.message || error).slice(0, 300));
} finally {
  await one.context.close().catch(() => {}); await small?.context.close().catch(() => {}); await srv.close();
}
process.exit(report.done() ? 0 : 1);
