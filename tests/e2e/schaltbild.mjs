// © 2026 Simon Mark. Alle Rechte vorbehalten. Proprietäre Software – Kopieren, Verändern und Weitergeben nur mit schriftlicher Zustimmung (LICENSE.txt).
// Tab „Schaltbild“: SPICE-Bibliothek öffnen, Ersatzschaltbild mit dem Netlist-Kern des SPICE Netlist Viewers zeichnen,
// Netz hervorheben, Anordnung umschalten, Bauteilliste, SVG- und Netzlisten-Export, großes Vector-Fit-artiges Modell, Englisch.
// Dazu: netlist-core.js ist bytegleich mit dem Viewer (Prüfsumme wie in docs/uebernommen.md).
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { serve, launch, tempDir, Report, until } from './lib.mjs';

const report = new Report('Schaltbild (SPICE Netlist Viewer)');
const core = fs.readFileSync(fileURLToPath(new URL('../../src/js/uebernommen/netlist-core.js', import.meta.url)));
const doc = fs.readFileSync(fileURLToPath(new URL('../../docs/uebernommen.md', import.meta.url)), 'utf8');
const sha = crypto.createHash('sha256').update(core).digest('hex');
report.check('netlist-core.js bytegleich mit dem Viewer (SHA-256 wie in docs/uebernommen.md)', doc.includes(sha), sha.slice(0, 16));

const cmc = `* synthetic common mode choke
.subckt CMC_TEST 1 2 3 4
L1 1 a 10u
R1 a 3 0.05
L2 2 b 10u
R2 b 4 0.05
K1 L1 L2 0.995
C1 1 3 2p
C2 2 4 2p
Cg 1 2 1p
.ends
`;
let vf = '.subckt VF_BIG p1 p2\n';
for (let i = 0; i < 300; i++) vf += `R${i} p1 n${i} ${10 + i}\nL${i} n${i} m${i} ${(1e-9 * (i + 1)).toExponential(3)}\nC${i} m${i} p2 ${(1e-12 * (i + 1)).toExponential(3)}\nRp${i} m${i} p2 1k\n`;
vf += '.ends\n';
const srv = await serve();
let { context, page, errors } = await launch(tempDir('spa-sch-'));
const ready = () => page.waitForFunction(() => document.getElementById('status-bar').textContent.length > 0 && !document.querySelector('#status-bar .status-dot.warn'), null, { timeout: 120000 });
try {
  page.setDefaultTimeout(60000);
  await page.goto(srv.url); await ready();
  await page.click('#tab-schematic'); await page.waitForSelector('#schematic-panel [data-action="open-file"]');
  report.check('Ohne SPICE-Eintrag: Hinweis mit „SPICE-Datei öffnen“', true);
  await page.setInputFiles('#file-input', [{ name: 'cmc.lib', mimeType: 'text/plain', buffer: Buffer.from(cmc) }, { name: 'vf.lib', mimeType: 'text/plain', buffer: Buffer.from(vf) }]);
  await until(page, () => document.getElementById('session-files').dataset.count === '2', undefined, 60000);
  await page.click('#session-files [data-action="session-open"]:has-text("CMC_TEST")'); await ready();
  await page.click('#tab-schematic'); await page.waitForSelector('#sch-canvas svg', { timeout: 30000 });
  const facts = await page.textContent('#schematic-panel .cn-facts');
  report.check('CMC: 7 Bauteile, 1 Kopplung, Pins 1–4', /7 · /.test(facts) && /Kopplungen\s*1/.test(facts) && /Pins\s*1, 2, 3, 4/.test(facts), facts.replace(/\s+/g, ' '));
  report.check('Schaltbild mit Leitungen und Symbolen gezeichnet', (await page.$$eval('#sch-canvas svg .w', l => l.length)) > 5);
  await page.click('#schematic-panel details.sch-details summary');
  report.equal('Bauteilliste mit 7 Zeilen', await page.$$eval('#schematic-panel .sch-details tbody tr', r => r.length), 7);
  await page.click('#schematic-panel [data-action="sch-net-pick"][data-value="1"]');
  report.check('Netz „1“ hervorgehoben', (await page.$$eval('#sch-canvas .w.net', l => l.length)) >= 1);
  await page.selectOption('#sch-arrange', 'general'); await page.waitForSelector('#sch-canvas svg');
  report.equal('Anordnung umschalten: Allgemein', await page.inputValue('#sch-arrange'), 'general');
  const [svg] = await Promise.all([page.waitForEvent('download'), page.click('[data-action="sch-svg"]')]);
  report.check('SVG-Export', /CMC_TEST\.svg$/.test(svg.suggestedFilename()), svg.suggestedFilename());
  const [net] = await Promise.all([page.waitForEvent('download'), page.click('[data-action="sch-net"]')]);
  const text = fs.readFileSync(await net.path(), 'utf8');
  report.check('Netzliste (aufgelöst) mit K1 und .subckt', /K1/.test(text) && /\.subckt/i.test(text), text.split('\n').slice(0, 2).join(' / '));
  // big model: computed in the worker, drawn without error
  const t0 = Date.now();
  await page.click('#session-files [data-action="session-open"]:has-text("VF_BIG")'); await ready();
  await page.click('#tab-schematic'); await page.waitForFunction(() => /VF_BIG/.test(document.querySelector('#schematic-panel .cn-facts')?.textContent || ''), null, { timeout: 60000 });
  report.check('Vector-Fit-artiges Modell, 1200 Bauteile: gerechnet und gezeichnet', /1200 · /.test(await page.textContent('#schematic-panel .cn-facts')), (Date.now() - t0) + ' ms');
  report.equal('Keine JavaScript-Fehler', errors, []);
  await context.close();
  ({ context, page, errors } = await launch(tempDir('spa-sch-en-'), { lang: 'en-US' }));
  page.setDefaultTimeout(60000);
  await page.goto(srv.url); await ready();
  await page.setInputFiles('#file-input', [{ name: 'cmc.lib', mimeType: 'text/plain', buffer: Buffer.from(cmc) }]);
  await until(page, () => document.getElementById('session-files').dataset.count === '1', undefined, 60000); await ready();
  await page.click('#tab-schematic'); await page.waitForSelector('#sch-canvas svg');
  const en = await page.textContent('#schematic-panel .config-head');
  report.check('Englisch: Überschrift und Erklärung', /Schematic/.test(en) && /Equivalent circuit/.test(en), en.replace(/\s+/g, ' ').slice(0, 100));
  report.equal('Keine JavaScript-Fehler (Englisch)', errors, []);
} catch (error) {
  report.check('Ablauf ohne Ausnahme', false, error.message.split('\n')[0]);
} finally {
  await context.close();
}
srv.close();
process.exit(report.done() ? 0 : 1);
