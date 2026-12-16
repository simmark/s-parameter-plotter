// Signatur: Tab mit Fingerabdruck und Wave-Signature, Speichern als S-Bild/SBZ/Messpaket, Wiedereinlesen über den normalen Import,
// optischer Empfang aus Sendebildern. Synthetische Daten; die Kamera selbst ist nicht Teil des Tests (nur die Bildfolge).
import fs from 'node:fs';
import path from 'node:path';
import { serve, launch, tempDir, Report, touchstone, importResult, until } from './lib.mjs';

const report = new Report('Signatur');
const srv = await serve(), work = tempDir('spa-sig-files-');
const original = touchstone(4, 3, 120);
let one = await launch(tempDir('spa-sig-a-')), two = null, three = null, four = null, five = null;
const ready = page => page.waitForFunction(() => document.getElementById('status-bar').textContent.length > 0 && !document.querySelector('#status-bar .status-dot.warn'));
const count = (page, n) => page.waitForFunction(k => document.getElementById('session-files').dataset.count === String(k), n, { timeout: 90000 });
const download = async (page, kind) => {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#signatur-panel [data-action="sig-save"][data-value="' + kind + '"]')]);
  const file = path.join(work, dl.suggestedFilename()); await dl.saveAs(file); return file;
};
const inked = (page, id) => page.evaluate(i => { const c = document.getElementById(i), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 3; k < d.length; k += 4) if (d[k] > 0) n++; return n / (d.length / 4); }, id);
try {
  let { page, errors } = one;
  await page.goto(srv.url); await ready(page);
  await page.setInputFiles('#file-input', [{ name: 'test4.s4p', mimeType: 'text/plain', buffer: Buffer.from(original) }]);
  await count(page, 1);
  await page.click('.session-open[data-key="test4.s4p"]');
  await page.waitForFunction(() => document.getElementById('session-files').dataset.current === 'test4.s4p'); await ready(page);

  // ---------- Tab ----------
  await page.click('#tab-signatur');
  await page.waitForSelector('#sig-fp', { timeout: 30000 });
  await page.waitForSelector('#sig-wave');
  report.check('Tab „Signatur“ zeigt Fingerabdruck und Wave-Signature', await inked(page, 'sig-fp') > 0.5 && await inked(page, 'sig-wave') > 0.01, 'Fingerabdruck ' + (await inked(page, 'sig-fp')).toFixed(2) + ' · Welle ' + (await inked(page, 'sig-wave')).toFixed(3));
  report.check('Mixed Mode ist vorgewählt, Paare 1-3, 2-4', await page.evaluate(() => document.querySelector('[data-action="sig-domain"][data-value="mm"]').getAttribute('aria-pressed') === 'true' && document.getElementById('sig-pairs').value === '1-3, 2-4'));
  for (const view of ['spuren', 'matrix', 'z', 'stereo']) {
    await page.click('[data-action="sig-view"][data-value="' + view + '"]');
    await page.waitForFunction(v => document.querySelector('[data-action="sig-view"][data-value="' + v + '"]').getAttribute('aria-pressed') === 'true', view);
    report.check('Ansicht „' + view + '“ zeichnet', await inked(page, 'sig-wave') > 0.01);
  }
  await page.click('[data-action="sig-domain"][data-value="se"]');
  await page.waitForFunction(() => document.querySelector('[data-action="sig-domain"][data-value="se"]').getAttribute('aria-pressed') === 'true');
  report.check('Umschalten auf Single Ended ändert die Zeilen (S11 statt Sdd11 in der Auswahl)', await page.evaluate(() => /S11/.test(document.getElementById('sig-top').innerHTML) && !/Sdd/.test(document.getElementById('sig-top').innerHTML)));
  await page.click('[data-action="sig-domain"][data-value="mm"]');
  await page.waitForFunction(() => document.querySelector('[data-action="sig-domain"][data-value="mm"]').getAttribute('aria-pressed') === 'true');

  // ---------- Speichern ----------
  const png = await download(page, 'png'), sbz = await download(page, 'sbz'), zip = await download(page, 'zip'), wav = await download(page, 'stereo');
  report.check('S-Bild ist ein PNG, SBZ beginnt mit SBZ1, Klang ist RIFF/WAVE', fs.readFileSync(png).subarray(1, 4).toString() === 'PNG' && fs.readFileSync(sbz).subarray(0, 4).toString() === 'SBZ1' && fs.readFileSync(wav).subarray(0, 4).toString() === 'RIFF',
    [png, sbz, zip, wav].map(f => path.basename(f) + ' ' + fs.statSync(f).size + ' B').join(' · '));

  // ---------- Konverter aus dem Tab herunterladen ----------
  const [dlc] = await Promise.all([page.waitForEvent('download'), page.click('#signatur-panel [data-action="sig-converter"]')]);
  const convFile = path.join(work, dlc.suggestedFilename()); await dlc.saveAs(convFile);
  const html = fs.readFileSync(convFile, 'utf8');
  report.check('Konverter-Download: eine Datei, Kern eingesetzt, Sender und Empfänger enthalten', dlc.suggestedFilename() === 'SBILD-Konverter.html' && !html.includes('/*CORE*/') && html.includes('SBCore') && html.includes('id="sboGo"') && html.includes('id="rxGo"'), (html.length / 1024).toFixed(0) + ' kB');
  report.check('… und enthält keine Fremdadressen (kein http/https außer in Texten)', !/(src|href)\s*=\s*["']https?:/i.test(html));
  const cp = await one.context.newPage(); const cerr = [];
  cp.on('pageerror', e => cerr.push(String(e)));
  await cp.goto('file://' + convFile);
  report.check('Heruntergeladener Konverter startet und kann umwandeln', await cp.evaluate(async t => { await window.__conv.addFiles([new File([t], 'x.s4p')]); await window.__conv.convert(); return window.__conv.st.ins.length === 1 && window.__conv.st.outs.length >= 1; }, original) && !cerr.length, cerr.join(' | '));
  await cp.close();

  // ---------- Wiedereinlesen im selben Profil: das S-Bild trägt das Original, kommt byteidentisch und ist schon vorhanden ----------
  await page.evaluate(() => { document.getElementById('store-dialog').dataset.result = ''; });
  await page.setInputFiles('#file-input', [png]);
  await page.waitForFunction(() => { const r = document.getElementById('store-dialog').dataset.result; return r && JSON.parse(r).total >= 1; }, null, { timeout: 60000 });
  const again = await importResult(page);
  report.check('S-Bild mit Original: kommt byteidentisch zurück (als „bereits vorhanden“ erkannt)', again && again.identical === 1, JSON.stringify(again));
  report.equal('Sitzung hat weiter genau eine Datei', await page.evaluate(() => document.getElementById('session-files').dataset.count), '1');

  // ---------- Zweites Profil: nur SBZ importieren (ohne Original), Fehler messen ----------
  two = await launch(tempDir('spa-sig-b-'));
  const p2 = two.page;
  await p2.goto(srv.url); await ready(p2);
  await p2.click('#tab-signatur');
  await p2.waitForSelector('#sig-rx-go');
  report.check('Ohne offene Datei bietet der Tab trotzdem den Empfang an', await p2.isVisible('#sig-rx-go'));
  await p2.setInputFiles('#file-input', [sbz]);
  await count(p2, 1);
  const rebuilt = await p2.evaluate(async () => { const e = (await Store.entries('session'))[0]; return { name: e.name, text: await (await Store.fileOf(e)).text() }; });
  const stats = await p2.evaluate(([a, b]) => { const A = SBCore.parseTouchstone(a, 'x.s4p'), B = SBCore.parseTouchstone(b, 'x.s4p'); return SBCore.compare(A, B, -80); }, [original, rebuilt.text]);
  report.equal('SBZ: Dateiname bleibt', rebuilt.name, 'test4.s4p');
  report.check('SBZ: Kopfzeile nennt die Rekonstruktion', /Rekonstruiert aus SBZ/.test(rebuilt.text));
  report.check('SBZ: Rundlauffehler im S-Bereich unter −20 dB (relMax, synthetische Zufallsdaten)', stats.relMax < -20, 'relMax ' + stats.relMax.toFixed(1) + ' dB');

  // ---------- Messpaket: Original, S-Bild und SBZ derselben Messung ergeben genau eine Datei, und zwar das Original ----------
  three = await launch(tempDir('spa-sig-c-'));
  const p3 = three.page;
  await p3.goto(srv.url); await ready(p3);
  await p3.setInputFiles('#file-input', [zip]);
  await count(p3, 1);
  const pack = await p3.evaluate(async () => { const es = await Store.entries('session'); return { names: es.map(e => e.name), text: await (await Store.fileOf(es[0])).text() }; });
  report.check('Messpaket: aus Original, S-Bild und SBZ wird genau eine Datei', pack.names.length === 1 && pack.names[0] === 'test4.s4p', pack.names.join(', '));
  const BLOCK = /^! \[SPA-Port-Profile\][\s\S]*?! \[End SPA-Port-Profile\]\r?\n/m;
  report.check('… und es ist das Original: Messwerte Byte für Byte, dazu der Profilblock der Sitzung', pack.text.replace(BLOCK, '') === original && BLOCK.test(pack.text));

  // ---------- Empfang: Sendebilder in den Empfänger ----------
  const frames = await p2.evaluate(async text => {
    const data = new TextEncoder().encode(text), m = SBCore.parseTouchstone(text, 'frames4.s4p'), sbz = (await SBCore.encodeSbz([m], { q: 0.1 })).bytes;
    const st = SBCore.sbo.stream(sbz, 7), out = [], c = document.createElement('canvas');
    for (let s = 0; s < st.K + 3; s++) { st.draw(s, c, 8); out.push(c.toDataURL('image/png').split(',')[1]); }
    return { out, K: st.K, size: sbz.length, data: data.length };
  }, original.replace('synthetic test network 3', 'Empfangstest'));
  await p2.goto(srv.url); await ready(p2);
  await p2.click('#tab-signatur'); await p2.waitForSelector('#sig-rx-photos', { state: 'attached' });
  await p2.setInputFiles('#sig-rx-photos', frames.out.map((b64, i) => ({ name: 'folge_' + String(i).padStart(3, '0') + '.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') })));
  await p2.waitForFunction(() => /Prüfsumme stimmt|importiert|Fertig/.test(document.getElementById('sig-rx-state')?.textContent || ''), null, { timeout: 90000 });
  report.check('Empfang aus ' + frames.out.length + ' Sendebildern (K=' + frames.K + ', ' + frames.size + ' B) liest die Datei komplett', true);
  await until(p2, async () => (await Store.entries('session')).some(e => e.name === 'frames4.s4p'), undefined, 60000);
  const got = await p2.evaluate(async () => (await Store.entries('session')).map(e => e.name));
  report.check('Empfangene Datei ist in der Sitzung', got.includes('frames4.s4p'), got.join(', '));

  // ---------- Empfang der Originaldatei: Name und Portzahl müssen ankommen ----------
  const orig = await p2.evaluate(async text => {
    const data = new TextEncoder().encode(text), zip = await SBCore.sbo.packFile('orig4.s4p', data);
    const st = SBCore.sbo.stream(zip, 7), out = [], c = document.createElement('canvas');
    for (let s = 0; s < st.K + 3; s++) { st.draw(s, c, 8); out.push(c.toDataURL('image/png').split(',')[1]); }
    return { out, K: st.K, zip: zip.length, raw: data.length, oldName: SBCore.sbo.nameFor(data), zipName: SBCore.sbo.nameFor(zip) };
  }, original);
  report.check('Ältere Sender (Original ohne Namen): Portzahl wird am Inhalt erkannt (.s4p statt .s2p)', orig.oldName === 'Kamera-Empfang.s4p', orig.oldName);
  report.check('Original wird mit Namen als ZIP gesendet und ist kleiner (' + orig.zip + ' statt ' + orig.raw + ' B)', orig.zipName === 'Kamera-Empfang.zip' && orig.zip < orig.raw);
  await p2.goto(srv.url); await ready(p2);
  await p2.click('#tab-signatur'); await p2.waitForSelector('#sig-rx-photos', { state: 'attached' });
  await p2.setInputFiles('#sig-rx-photos', orig.out.map((b64, i) => ({ name: 'orig_' + String(i).padStart(3, '0') + '.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') })));
  await p2.waitForFunction(() => /Empfangen und importiert|abgelehnt|fehlgeschlagen/.test(document.getElementById('sig-rx-state')?.textContent || ''), null, { timeout: 90000 });
  const rxState = await p2.evaluate(() => document.getElementById('sig-rx-state').textContent);
  await until(p2, async () => (await Store.entries('session')).some(e => e.name === 'orig4.s4p'), undefined, 60000);
  const origText = await p2.evaluate(async () => { const e = (await Store.entries('session')).find(x => x.name === 'orig4.s4p'); return e ? await (await Store.fileOf(e)).text() : ''; });
  report.check('Originaldatei kommt mit ihrem Namen an, Byte für Byte gleich, Status „importiert“', origText === original && /Empfangen und importiert/.test(rxState), rxState);

  // ---------- Porteinstellungen reisen mit ----------
  // Profil 1: Portpaare setzen (die Datei bringt keine mit), dann SBZ mit Einstellungen speichern und ohne Einstellungen.
  await page.click('#tab-ports');
  await page.click('[data-action="pair-preset"][data-value="cross"]');
  await page.waitForFunction(() => document.querySelectorAll('[data-action="remove-pair"]').length === 2);
  await page.click('#tab-signatur'); await page.waitForSelector('#sig-profile');
  report.check('Schalter „Porteinstellungen mitgeben“ ist vorgewählt und nennt die zwei Portpaare', await page.evaluate(() => document.getElementById('sig-profile').checked && /2 Portpaare/.test(document.getElementById('sig-profile').closest('p').textContent)));
  const sbzOn = await download(page, 'sbz'); fs.renameSync(sbzOn, path.join(work, 'mit.sbz'));
  await page.click('#sig-profile');
  const sbzOff = await download(page, 'sbz'); fs.renameSync(sbzOff, path.join(work, 'ohne.sbz'));
  await page.click('#sig-profile');
  four = await launch(tempDir('spa-sig-d-'));
  await four.page.goto(srv.url); await ready(four.page);
  await four.page.setInputFiles('#file-input', [path.join(work, 'mit.sbz')]);
  await count(four.page, 1);
  const withProfile = await four.page.evaluate(async () => { const e = (await Store.entries('session'))[0]; return await (await Store.fileOf(e)).text(); });
  report.check('SBZ mit Einstellungen: Datei trägt den Profilblock mit zwei Portpaaren', BLOCK.test(withProfile) && (withProfile.match(/^! SPA pair /gm) || []).length === 2, (withProfile.match(/^! SPA .*$/gm) || []).join(' | '));
  await four.page.click('.session-open[data-key="test4.s4p"]');
  await four.page.waitForFunction(() => document.getElementById('session-files').dataset.current === 'test4.s4p'); await ready(four.page);
  await four.page.click('#tab-ports');
  report.check('Beim Öffnen gilt die Portzuordnung des Senders (zwei Paare 1-3 und 2-4, ohne Profil wären es keine)', await four.page.evaluate(() => document.querySelectorAll('[data-action="remove-pair"]').length) === 2);
  five = await launch(tempDir('spa-sig-e-'));
  await five.page.goto(srv.url); await ready(five.page);
  await five.page.setInputFiles('#file-input', [path.join(work, 'ohne.sbz')]);
  await count(five.page, 1);
  const noProfile = await five.page.evaluate(async () => { const e = (await Store.entries('session'))[0]; return await (await Store.fileOf(e)).text(); });
  report.check('SBZ ohne Einstellungen: kein Profilblock', !/SPA-Port-Profile/.test(noProfile));

  // ---------- Senden ----------
  await p2.setInputFiles('#file-input', [{ name: 'send4.s4p', mimeType: 'text/plain', buffer: Buffer.from(original) }]);
  await p2.waitForFunction(() => document.getElementById('session-files').dataset.current === 'send4.s4p', null, { timeout: 90000 });
  await p2.click('#tab-signatur'); await p2.waitForSelector('#sig-send-go');
  await p2.click('#sig-send-go');
  await p2.waitForFunction(() => /Rahmen \d+/.test(document.getElementById('sig-send-state').textContent) && document.getElementById('sig-send-canvas').width > 100);
  await p2.waitForTimeout(700);
  report.check('Senden läuft: Rahmen wechseln, Schätzung steht da', await p2.evaluate(() => { const n = Number(/Rahmen (\d+)/.exec(document.getElementById('sig-send-state').textContent)[1]); return n >= 2 && /Rechnung, nicht gemessen/.test(document.getElementById('sig-send-est').textContent); }));
  await p2.click('#sig-send-go');
  report.check('Senden lässt sich stoppen', /starten/.test(await p2.textContent('#sig-send-go')));
  // ---------- Inhalte: Größen, stark komprimiert senden und empfangen (glatte synthetische Messung) ----------
  const TWO_PI = 2 * Math.PI, num6 = v => Number(v.toPrecision(12)).toString(), fm = Array.from({ length: 401 }, (_, p) => 1e6 * 1000 ** (p / 400));
  const smoothTs = ['! glatt, synthetisch', '# Hz S RI R 50', ...fm.flatMap(f => { const w = TWO_PI * f, S = Array.from({ length: 16 }, () => [0, 0]);
    const set = (i, j, a, ph) => { S[i * 4 + j] = S[j * 4 + i] = [a * Math.cos(ph), a * Math.sin(ph)]; };
    set(0, 2, 0.9 * Math.exp(-f / 4e9), -w * 1.1e-9); set(1, 3, 0.9 * Math.exp(-f / 4e9), -w * 1.1e-9 - 1e-3); [0, 1, 2, 3].forEach(i => set(i, i, 0.03 + 0.06 * f / 1e9, -w * 3e-10 + 1)); set(0, 1, 2e-4 * f / 1e8, -w * 6e-10); set(2, 3, 2e-4 * f / 1e8, -w * 6e-10);
    return [0, 1, 2, 3].map(i => (i ? '  ' : num6(f) + ' ') + [0, 1, 2, 3].map(j => S[i * 4 + j].map(num6).join(' ')).join(' ')); })].join('\n') + '\n';
  await p2.setInputFiles('#file-input', [{ name: 'glatt4.s4p', mimeType: 'text/plain', buffer: Buffer.from(smoothTs) }]);
  await p2.waitForFunction(() => document.getElementById('session-files').dataset.current === 'glatt4.s4p', null, { timeout: 90000 });
  await p2.click('#tab-signatur'); await p2.waitForSelector('#sig-send-what');
  await p2.waitForFunction(() => [...document.querySelectorAll('#sig-send-what option')].every(o => /kB/.test(o.textContent)), null, { timeout: 60000 });
  const sizes = await p2.evaluate(() => Object.fromEntries([...document.querySelectorAll('#sig-send-what option')].map(o => [o.value, Number(/([\d.]+) kB/.exec(o.textContent)[1])])));
  report.check('Inhalte mit Größe: Original, komprimiert, stark komprimiert, SBZ (stark < komprimiert < Original)', sizes.max < sizes.compact && sizes.compact < sizes.orig && sizes.sbz > 0, JSON.stringify(sizes));
  await p2.selectOption('#sig-send-what', 'max'); await p2.click('#sig-send-go');
  await p2.waitForFunction(() => /Blöcken/.test(document.getElementById('sig-send-est').textContent), null, { timeout: 30000 });
  const kMax = await p2.evaluate(() => Number(/in (\d+) Blöcken/.exec(document.getElementById('sig-send-est').textContent)[1]));
  const sent = new Map();
  for (let t = 0; t < 200 && sent.size < kMax + 4; t++) { const f = await p2.evaluate(() => { const c = document.getElementById('sig-send-canvas'); return { seed: /Rahmen (\d+)/.exec(document.getElementById('sig-send-state').textContent)?.[1], png: c.toDataURL('image/png').split(',')[1] }; }); if (f.seed && !sent.has(f.seed)) sent.set(f.seed, f.png); await p2.waitForTimeout(80); }
  await p2.click('#sig-send-go');
  await five.page.click('#tab-signatur'); await five.page.waitForSelector('#sig-rx-photos', { state: 'attached' });
  await five.page.setInputFiles('#sig-rx-photos', [...sent.values()].map((b64, i) => ({ name: 'max_' + String(i).padStart(3, '0') + '.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') })));
  await five.page.waitForFunction(() => /Empfangen und importiert|abgelehnt|fehlgeschlagen/.test(document.getElementById('sig-rx-state')?.textContent || ''), null, { timeout: 90000 });
  const gotMax = await five.page.evaluate(async () => { const e = (await Store.entries('session')).find(x => x.name === 'glatt4.s4p'); return e ? await (await Store.fileOf(e)).text() : ''; });
  const devMax = await five.page.evaluate(({ a, b }) => { const read = t => { const r = SBCore.parseTouchstone(t, 'x.s4p'), s = []; for (let p = 0; p < r.f.length; p++) s.push(Float64Array.from({ length: 32 }, (_, e) => e % 2 ? r.im[p * 16 + (e >> 1)] : r.re[p * 16 + (e >> 1)])); return { n: 4, refs: [50, 50, 50, 50], freq: Float64Array.from(r.f), samples: s }; };
    const x = read(a), y = read(b); return { points: y.freq.length, c: Prep.compare(x, y, { tolDb: -40, floorDb: -60 }) }; }, { a: smoothTs, b: gotMax });
  report.check('Stark komprimiert (' + kMax + ' Blöcke) empfangen: Name, alle 401 Punkte zurückgerechnet, Abweichung ≤ 1 %, Herkunft im Kopf', devMax.points === 401 && devMax.c.ok && /Rekonstruiert aus kompakter Uebertragung/.test(gotMax) && /geglaettet/.test(gotMax), 'größter Fehler ' + devMax.c.worst.toFixed(2) + ' der 1-%-Grenze, ' + sizes.max + ' statt ' + sizes.orig + ' kB');

  // ---------- Kamera-Knopf neben „Dateien öffnen“ ----------
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { const c = document.createElement('canvas'); c.width = 320; c.height = 240; const g = c.getContext('2d'); setInterval(() => { g.fillStyle = '#' + Math.floor(Math.random() * 4096).toString(16).padStart(3, '0'); g.fillRect(0, 0, 320, 240); }, 100); return c.captureStream(10); }; });
  const tabBefore = await page.evaluate(() => document.querySelector('.tab[aria-selected="true"]')?.id);
  await page.click('#camera-open');
  await page.waitForFunction(() => { const o = document.getElementById('sig-cam'); return o && !o.hidden && document.getElementById('sig-cam-video').readyState >= 2; }, null, { timeout: 30000 });
  const pop = await page.evaluate(() => { const o = document.getElementById('sig-cam'), r = o.getBoundingClientRect(), top = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return { full: r.width >= innerWidth - 1 && r.height >= innerHeight - 1, front: o.contains(top), tab: document.querySelector('.tab[aria-selected="true"]')?.id }; });
  report.check('Kamera-Knopf öffnet die Kamera als Vollbild im Vordergrund, der Tab bleibt', pop.full && pop.front && pop.tab === tabBefore, JSON.stringify(pop));
  await page.click('.sig-cam-close');
  await page.waitForFunction(() => document.getElementById('sig-cam').hidden && !document.body.classList.contains('sig-cam-open'));
  await page.click('#camera-open'); await page.waitForFunction(() => !document.getElementById('sig-cam').hidden);
  await page.keyboard.press('Escape'); await page.waitForFunction(() => document.getElementById('sig-cam').hidden);
  report.check('Kamera-Fenster schließt mit × und mit Esc, Kamera aus', await page.evaluate(() => !document.getElementById('sig-cam-video').srcObject));

  // ---------- Fingerabdrücke nur der gewählten Dateien ----------
  report.check('Fingerabdruck-Galerie zeigt nur zum Vergleich gewählte Dateien (hier keine)', await p2.evaluate(() => !document.querySelector('.sig-thumb') && /zum Vergleich wählst/.test(document.getElementById('signatur-panel').textContent)));

  report.check('Keine Fehler im Browser', [one, two, three, four, five].every(x => !x || !x.errors.length), [one, two, three, four, five].flatMap(x => x ? x.errors : []).join(' | ').slice(0, 300));
} catch (error) {
  report.check('Test lief ohne Ausnahme', false, String(error.stack || error).slice(0, 600));
} finally {
  await one.context.close().catch(() => {}); await two?.context.close().catch(() => {}); await three?.context.close().catch(() => {}); await four?.context.close().catch(() => {}); await five?.context.close().catch(() => {}); await srv.close();
}
process.exit(report.done() ? 0 : 1);
