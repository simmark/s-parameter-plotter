// Aufbereitung von S-Parameter-Messungen: Rauschen schätzen, nahe der Messgrenze glätten, Messpunkte reduzieren und als kompaktes
// Format (je Kurve eigene Stützpunkte) speichern und zurückrechnen. Reine Funktionen ohne DOM, in Node testbar.
// Netz: { freq: Float64Array|Array (Hz, streng steigend), n, refs: [Ohm], samples: [ Float64Array(2·n·n) je Frequenz, RI, Zeile·n+Spalte ] }.
// Kurve: { re: Float64Array, im: Float64Array } über alle Frequenzen.
// Grundsatz: Nichts wird still erfunden. Jede Reduktion prüft den Fehler an ALLEN Originalpunkten, jede Glättung gibt die
// verbleibende Rauschschätzung mit aus. Urheber: Simon Mark · SIMONLATION (info.simonlation@gmail.com), alle Rechte vorbehalten.
const Prep = (() => {
  const VERSION = '0.1.0';
  const TAU = 2 * Math.PI;
  const dbOf = m => 20 * Math.log10(Math.max(m, 1e-15));
  const linOf = db => Math.pow(10, db / 20);

  /* ---------- Netz ↔ Kurven ---------- */
  function trace(net, i, j) {
    const m = net.freq.length, re = new Float64Array(m), im = new Float64Array(m), k = 2 * (i * net.n + j);
    for (let p = 0; p < m; p++) { const s = net.samples[p]; re[p] = s[k]; im[p] = s[k + 1]; }
    return { re, im };
  }
  function traces(net) {
    const out = [];
    for (let i = 0; i < net.n; i++) for (let j = 0; j < net.n; j++) out.push({ i, j, name: 'S' + (i + 1) + (net.n > 9 ? ',' : '') + (j + 1), ...trace(net, i, j) });
    return out;
  }
  function fromTraces(base, list) {
    const m = base.freq.length, n = base.n, samples = [];
    for (let p = 0; p < m; p++) samples.push(new Float64Array(2 * n * n));
    for (const t of list) { const k = 2 * (t.i * n + t.j); for (let p = 0; p < m; p++) { samples[p][k] = t.re[p]; samples[p][k + 1] = t.im[p]; } }
    return { ...base, samples };
  }

  /* ---------- Mixed-Mode (orthonormal, Bezug 2R / R/2 wie üblich) ---------- */
  // pairs: [[p, q], …] 0-basiert. Reihenfolge der Moden: d1…dK, c1…cK, danach die Einzelports.
  function modeMatrix(n, pairs) {
    const used = new Set(pairs.flat()), rows = [], r = Math.SQRT1_2;
    for (const [p, q] of pairs) { const v = new Float64Array(n); v[p] = r; v[q] = -r; rows.push(v); }
    for (const [p, q] of pairs) { const v = new Float64Array(n); v[p] = r; v[q] = r; rows.push(v); }
    for (let s = 0; s < n; s++) if (!used.has(s)) { const v = new Float64Array(n); v[s] = 1; rows.push(v); }
    const names = [...pairs.map((_, k) => 'd' + (k + 1)), ...pairs.map((_, k) => 'c' + (k + 1)), ...[...Array(n).keys()].filter(s => !used.has(s)).map(s => 's' + (s + 1))];
    return { rows, names };
  }
  // B = A · S · Aᵀ je Frequenz (A reell). Mit A = M: Single-Ended → Mixed-Mode; mit A = Mᵀ zurück.
  function congruence(net, A) {
    const n = net.n, out = [];
    for (const s of net.samples) {
      const t = new Float64Array(2 * n * n), o = new Float64Array(2 * n * n);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { let a = 0, b = 0; for (let k = 0; k < n; k++) { const w = A[i][k]; if (w) { a += w * s[2 * (k * n + j)]; b += w * s[2 * (k * n + j) + 1]; } } t[2 * (i * n + j)] = a; t[2 * (i * n + j) + 1] = b; }
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { let a = 0, b = 0; for (let k = 0; k < n; k++) { const w = A[j][k]; if (w) { a += t[2 * (i * n + k)] * w; b += t[2 * (i * n + k) + 1] * w; } } o[2 * (i * n + j)] = a; o[2 * (i * n + j) + 1] = b; }
      out.push(o);
    }
    return { ...net, samples: out };
  }
  function toMixed(net, pairs) { const M = modeMatrix(net.n, pairs); return { net: congruence(net, M.rows), names: M.names, M: M.rows }; }
  function fromMixed(net, pairs) { const M = modeMatrix(net.n, pairs).rows, n = net.n, T = []; for (let i = 0; i < n; i++) { T.push(new Float64Array(n)); for (let k = 0; k < n; k++) T[i][k] = M[k][i]; } return congruence(net, T); }

  /* ---------- Hilfen ---------- */
  function unwrap(re, im) {
    const m = re.length, ph = new Float64Array(m); let off = 0, prev = 0;
    for (let p = 0; p < m; p++) { const a = Math.atan2(im[p], re[p]); if (p) { const d = a + off - prev; if (d > Math.PI) off -= TAU; else if (d < -Math.PI) off += TAU; } ph[p] = a + off; prev = ph[p]; }
    return ph;
  }
  function axisOf(freq, kind) {
    const m = freq.length, x = new Float64Array(m);
    const log = kind === 'log' || (kind !== 'lin' && freq[0] > 0 && freq[m - 1] / freq[0] >= 50);
    for (let p = 0; p < m; p++) x[p] = log ? Math.log(freq[p]) : freq[p];
    return { x, kind: log ? 'log' : 'lin' };
  }
  function gridOf(freq) {
    const m = freq.length; if (m < 3) return { kind: 'list' };
    const d0 = freq[1] - freq[0], r0 = freq[1] / freq[0]; let lin = true, log = freq[0] > 0;
    for (let p = 2; p < m; p++) { if (Math.abs(freq[p] - freq[p - 1] - d0) > 1e-9 * Math.abs(freq[p]) + 1e-6) lin = false; if (log && Math.abs(freq[p] / freq[p - 1] / r0 - 1) > 1e-9) log = false; }
    return lin ? { kind: 'lin', f0: freq[0], f1: freq[m - 1], count: m } : log ? { kind: 'log', f0: freq[0], f1: freq[m - 1], count: m } : { kind: 'list' };
  }
  function gridValues(g, list) {
    if (g.kind === 'list') return Float64Array.from(list);
    const v = new Float64Array(g.count);
    for (let p = 0; p < g.count; p++) { const t = g.count === 1 ? 0 : p / (g.count - 1); v[p] = g.kind === 'lin' ? g.f0 + (g.f1 - g.f0) * t : g.f0 * Math.pow(g.f1 / g.f0, t); }
    v[g.count - 1] = g.f1; return v;
  }

  /* ---------- Rauschen ---------- */
  // Lokale komplexe Ausgleichsparabel (gewichtete kleinste Quadrate, Tricube) um Punkt p mit Halbbreite h; Werte vorher um die
  // Laufzeit τ entdreht, damit die Parabel nicht die Phasendrehung nachbilden muss. Gibt Wert und Hebelwirkung h_pp zurück.
  function localFit(x, re, im, p, h) {
    const m = x.length, a = Math.max(0, p - h), b = Math.min(m - 1, p + h), span = Math.max(Math.abs(x[b] - x[p]), Math.abs(x[p] - x[a])) * 1.0001 || 1;
    let S0 = 0, S1 = 0, S2 = 0, S3 = 0, S4 = 0, R0 = 0, R1 = 0, R2 = 0, I0 = 0, I1 = 0, I2 = 0;
    for (let k = a; k <= b; k++) {
      const u = (x[k] - x[p]) / span, w0 = 1 - Math.pow(Math.abs(u), 3), w = w0 * w0 * w0, u2 = u * u;
      S0 += w; S1 += w * u; S2 += w * u2; S3 += w * u2 * u; S4 += w * u2 * u2;
      R0 += w * re[k]; R1 += w * u * re[k]; R2 += w * u2 * re[k]; I0 += w * im[k]; I1 += w * u * im[k]; I2 += w * u2 * im[k];
    }
    const n2 = b - a + 1;
    if (n2 < 4) return { re: R0 / S0, im: I0 / S0, lev: 1 / Math.max(1, n2) };
    // Lösung des 3×3-Systems für den Achsenabschnitt (Cramer), Hebel = erstes Element von (XᵀWX)⁻¹ · w_p.
    const det = S0 * (S2 * S4 - S3 * S3) - S1 * (S1 * S4 - S3 * S2) + S2 * (S1 * S3 - S2 * S2);
    if (Math.abs(det) < 1e-300) return { re: R0 / S0, im: I0 / S0, lev: 1 / n2 };
    const c0 = (S2 * S4 - S3 * S3) / det, c1 = -(S1 * S4 - S2 * S3) / det, c2 = (S1 * S3 - S2 * S2) / det;
    return { re: c0 * R0 + c1 * R1 + c2 * R2, im: c0 * I0 + c1 * I1 + c2 * I2, lev: c0 };
  }
  // Laufzeit τ aus der entfalteten Phase der stärkeren Hälfte der Punkte (lineare Regression über f).
  function delayOf(freq, re, im) {
    const m = freq.length, ph = unwrap(re, im), mags = Array.from(re, (r, p) => Math.hypot(r, im[p])), cut = [...mags].sort((a, b) => a - b)[Math.floor(m / 2)];
    let s = 0, sf = 0, sp = 0, sff = 0, sfp = 0;
    for (let p = 0; p < m; p++) if (mags[p] >= cut) { s++; sf += freq[p]; sp += ph[p]; sff += freq[p] * freq[p]; sfp += freq[p] * ph[p]; }
    const d = s * sff - sf * sf; return d > 0 ? -(s * sfp - sf * sp) / d / TAU : 0;
  }
  function rotate(freq, re, im, tau) {
    const m = freq.length, r = new Float64Array(m), i = new Float64Array(m);
    for (let p = 0; p < m; p++) { const a = TAU * freq[p] * tau, c = Math.cos(a), s = Math.sin(a); r[p] = re[p] * c - im[p] * s; i[p] = re[p] * s + im[p] * c; }
    return { re: r, im: i };
  }
  function runningMedian(v, h) {
    const m = v.length, out = new Float64Array(m);
    for (let p = 0; p < m; p++) { const a = Math.max(0, p - h), b = Math.min(m - 1, p + h), w = Array.prototype.slice.call(v, a, b + 1).sort((x, y) => x - y); out[p] = w[w.length >> 1]; }
    return out;
  }
  // Rauschamplitude σ(f) (Effektivwert des komplexen Rauschens) aus den Resten einer kurzen lokalen Parabel.
  // Annahmen: Rauschen von Punkt zu Punkt unabhängig, wahre Kurve über ±3 Punkte glatt. Schätzung, keine Messung.
  function noise(freq, t, o = {}) {
    const m = freq.length, x = axisOf(freq, 'lin').x, tau = delayOf(freq, t.re, t.im), r = rotate(freq, t.re, t.im, tau), h = o.half || 3;
    const res = new Float64Array(m), smooth = new Float64Array(m); let lev = 0;
    for (let p = 0; p < m; p++) { const f = localFit(x, r.re, r.im, p, h); res[p] = Math.hypot(r.re[p] - f.re, r.im[p] - f.im); smooth[p] = Math.hypot(f.re, f.im); lev += f.lev; }
    lev /= m;
    const corr = 1.2 / Math.sqrt(Math.max(0.2, 1 - lev));           // Median der Rayleigh-Verteilung → Effektivwert, Hebel korrigiert
    const sig = runningMedian(res, o.span || 15).map(v => v * corr);
    return { sigma: sig, level: smooth, tau };
  }

  /* ---------- Glätten nahe der Messgrenze ---------- */
  // Je Punkt so viele Nachbarn mitteln, dass der Rauschabstand das Ziel erreicht: N ≈ (Ziel / SNR)², begrenzt auf maxN.
  // Wo der Rauschabstand schon reicht, bleibt der Messwert unverändert. Mittelung im Komplexen (nach Entdrehen um τ):
  // wie eine kleinere ZF-Bandbreite, solange sich die wahre Kurve über das Fenster kaum ändert (lokale Parabel).
  function smoothTrace(freq, t, o = {}) {
    const m = freq.length, target = linOf(o.targetDb ?? 30), maxN = o.maxN ?? 33, minSnr = linOf(o.keepAboveDb ?? 40);
    const nz = noise(freq, t), x = axisOf(freq, 'lin').x, r = rotate(freq, t.re, t.im, nz.tau);
    const re = new Float64Array(m), im = new Float64Array(m), sigmaAfter = new Float64Array(m), win = new Uint16Array(m);
    let changed = 0;
    for (let p = 0; p < m; p++) {
      const snr = nz.level[p] / Math.max(nz.sigma[p], 1e-18);
      let N = snr >= minSnr ? 1 : Math.min(maxN, Math.max(1, Math.ceil((target / Math.max(snr, 1e-3)) ** 2)));
      if (N < 5) N = 1;
      if (N === 1) { re[p] = r.re[p]; im[p] = r.im[p]; sigmaAfter[p] = nz.sigma[p]; win[p] = 1; continue; }
      const h = N >> 1, f = localFit(x, r.re, r.im, p, h);
      re[p] = f.re; im[p] = f.im; sigmaAfter[p] = nz.sigma[p] * Math.sqrt(Math.max(f.lev, 1e-6)); win[p] = 2 * h + 1; changed++;
    }
    const back = rotate(freq, re, im, -nz.tau);
    for (let p = 0; p < m; p++) if (win[p] === 1) { back.re[p] = t.re[p]; back.im[p] = t.im[p]; }   // unverändert heißt bitgleich
    return { re: back.re, im: back.im, sigma: nz.sigma, sigmaAfter, window: win, changed, tau: nz.tau };
  }
  // Ganzes Netz glätten, wahlweise im Mixed-Mode-Bereich (pairs) und zurück nach Single-Ended.
  function smooth(net, o = {}) {
    const mm = o.pairs && o.pairs.length ? toMixed(net, o.pairs) : null, work = mm ? mm.net : net;
    const list = traces(work), report = [], out = [];
    for (const t of list) {
      if (o.only && !o.only(t)) { out.push(t); continue; }
      const s = smoothTrace(net.freq, t, o);
      out.push({ ...t, re: s.re, im: s.im });
      let nf = Infinity; for (const v of s.sigma) nf = Math.min(nf, v);
      const name = mm ? 'S' + mm.names[t.i] + mm.names[t.j] : t.name;
      report.push({ name, i: t.i, j: t.j, changed: s.changed, floorDb: dbOf(median(s.sigma)), floorMinDb: dbOf(nf), maxWindow: Math.max(...s.window), gainDb: s.changed ? dbOf(median(Array.from(s.sigma).filter((_, p) => s.window[p] > 1)) / Math.max(1e-18, median(Array.from(s.sigmaAfter).filter((_, p) => s.window[p] > 1)))) : 0 });
    }
    let result = fromTraces(work, out);
    if (mm) result = fromMixed(result, o.pairs);
    return { net: result, report, domain: mm ? 'mm' : 'se' };
  }
  function median(a) { const s = Array.from(a).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; }

  /* ---------- Interpolation (PCHIP, Fritsch-Carlson) über dB und entfaltete Phase ---------- */
  const SLOPE = { kind: 'pchip' };
  function slopes(xk, yk) {
    if (SLOPE.kind === 'fd') return slopesFd(xk, yk);
    const k = xk.length, d = new Float64Array(k), del = new Float64Array(Math.max(0, k - 1));
    for (let i = 0; i < k - 1; i++) del[i] = (yk[i + 1] - yk[i]) / (xk[i + 1] - xk[i]);
    if (k === 2) { d[0] = d[1] = del[0]; return d; }
    for (let i = 1; i < k - 1; i++) {
      if (del[i - 1] * del[i] <= 0) { d[i] = 0; continue; }
      const h0 = xk[i] - xk[i - 1], h1 = xk[i + 1] - xk[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
      d[i] = (w1 + w2) / (w1 / del[i - 1] + w2 / del[i]);
    }
    const end = (h0, h1, d0, d1) => { let v = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1); if (v * d0 <= 0) v = 0; else if (d0 * d1 <= 0 && Math.abs(v) > Math.abs(3 * d0)) v = 3 * d0; return v; };
    d[0] = end(xk[1] - xk[0], xk[2] - xk[1], del[0], del[1]);
    d[k - 1] = end(xk[k - 1] - xk[k - 2], xk[k - 2] - xk[k - 3], del[k - 2], del[k - 3]);
    return d;
  }
  // Kubische Hermite-Steigungen aus drei Punkten (nicht monoton begrenzt): genauer bei glatten Kurven mit kleiner Welligkeit.
  function slopesFd(xk, yk) {
    const k = xk.length, d = new Float64Array(k);
    if (k === 2) { d[0] = d[1] = (yk[1] - yk[0]) / (xk[1] - xk[0]); return d; }
    for (let i = 1; i < k - 1; i++) { const h0 = xk[i] - xk[i - 1], h1 = xk[i + 1] - xk[i], d0 = (yk[i] - yk[i - 1]) / h0, d1 = (yk[i + 1] - yk[i]) / h1; d[i] = (h1 * d0 + h0 * d1) / (h0 + h1); }
    const h0 = xk[1] - xk[0], h1 = xk[2] - xk[1], e0 = (yk[1] - yk[0]) / h0, e1 = (yk[2] - yk[1]) / h1; d[0] = e0 - h0 * (e1 - e0) / (h0 + h1);
    const g0 = xk[k - 1] - xk[k - 2], g1 = xk[k - 2] - xk[k - 3], f0 = (yk[k - 1] - yk[k - 2]) / g0, f1 = (yk[k - 2] - yk[k - 3]) / g1; d[k - 1] = f0 + g0 * (f0 - f1) / (g0 + g1);
    return d;
  }
  function evalInto(x, idx, yk, out) {           // Stützstellen idx (Indizes in x), Werte yk → out an allen x
    const xk = Float64Array.from(idx, i => x[i]), d = slopes(xk, yk), k = idx.length;
    for (let s = 0; s < k - 1; s++) {
      const a = idx[s], b = idx[s + 1], h = xk[s + 1] - xk[s];
      for (let p = a; p <= b; p++) {
        const t = (x[p] - xk[s]) / h, t2 = t * t, t3 = t2 * t;
        out[p] = (2 * t3 - 3 * t2 + 1) * yk[s] + (t3 - 2 * t2 + t) * h * d[s] + (-2 * t3 + 3 * t2) * yk[s + 1] + (t3 - t2) * h * d[s + 1];
      }
    }
    if (k === 1) out.fill(yk[0]);
    return out;
  }

  /* ---------- Punkte reduzieren ---------- */
  // Zulässiger Fehler je Punkt: max(tol · |S|, Boden). Boden = 10^(floorDb/20): Abweichungen unter dieser Amplitude gelten als
  // unter der Messgrenze. Quantisierung (qDb, qDeg) wird mitgerechnet, die Prüfung läuft immer über alle Originalpunkte.
  function quant(v, q) { return q > 0 ? Math.round(v / q) * q : v; }
  // Phase ohne die reine Laufzeit: φ_r = φ + 2π·f·τ. Sonst bräuchte eine flache Durchgangskurve viele Stützstellen, weil sich die
  // Phase bei hohen Frequenzen schnell dreht. τ wird je Kurve mitgespeichert und beim Zurückrechnen wieder abgezogen.
  function prepTrace(t, freq) {
    const m = t.re.length, db = new Float64Array(m), mag = new Float64Array(m), tau = freq && DELAY.on ? delayOf(freq, t.re, t.im) : 0;
    const ph = freq ? unwrap(rotate(freq, t.re, t.im, tau).re, rotate(freq, t.re, t.im, tau).im) : unwrap(t.re, t.im);
    for (let p = 0; p < m; p++) { mag[p] = Math.hypot(t.re[p], t.im[p]); db[p] = dbOf(mag[p]); }
    return { db, ph, mag, re: t.re, im: t.im, tau, freq };
  }
  const DELAY = { on: false };
  const phaseAt = (P, p, phr) => P.freq ? phr - TAU * P.freq[p] * P.tau : phr;
  function errorOf(P, idx, x, o, outRe, outIm) {
    const m = x.length, db = new Float64Array(m), ph = new Float64Array(m);
    evalInto(x, idx, Float64Array.from(idx, i => quant(P.db[i], o.qDb)), db);
    evalInto(x, idx, Float64Array.from(idx, i => quant(P.ph[i] * 180 / Math.PI, o.qDeg) * Math.PI / 180), ph);
    const err = new Float64Array(m);
    for (let p = 0; p < m; p++) {
      const a = linOf(db[p]), q = phaseAt(P, p, ph[p]), re = a * Math.cos(q), im = a * Math.sin(q);
      if (outRe) { outRe[p] = re; outIm[p] = im; }
      err[p] = Math.hypot(re - P.re[p], im - P.im[p]) / Math.max(o.tol * P.mag[p], o.floor);
    }
    return err;                                     // ≤ 1 heißt: innerhalb der Grenze
  }
  // Stützstellen gemeinsam für mehrere Kurven (Ps) wählen: Ränder plus Startraster, dann je Intervall den schlechtesten Punkt
  // einfügen, bis überall err ≤ 1.
  function knotsFor(Ps, x, o) {
    const m = x.length, start = Math.max(2, Math.min(m, o.start || 9)), set = new Set();
    for (let s = 0; s < start; s++) set.add(Math.round(s * (m - 1) / (start - 1)));
    let idx = [...set].sort((a, b) => a - b);
    for (let pass = 0; pass < 200; pass++) {
      const worst = new Float64Array(m);
      for (const P of Ps) { const e = errorOf(P, idx, x, o); for (let p = 0; p < m; p++) if (e[p] > worst[p]) worst[p] = e[p]; }
      const add = [];
      for (let s = 0; s < idx.length - 1; s++) {
        let best = -1, bv = 1; for (let p = idx[s] + 1; p < idx[s + 1]; p++) if (worst[p] > bv) { bv = worst[p]; best = p; }
        // Phase darf zwischen zwei Stützstellen um höchstens 0,8·π laufen, sonst entfaltet ein Leser der reduzierten Daten anders.
        if (best < 0 && idx[s + 1] - idx[s] > 1) for (const P of Ps) if (Math.abs(P.ph[idx[s + 1]] - P.ph[idx[s]]) > 0.8 * Math.PI) { best = (idx[s] + idx[s + 1]) >> 1; break; }
        if (best >= 0) add.push(best);
      }
      if (!add.length) return idx;
      idx = [...new Set([...idx, ...add])].sort((a, b) => a - b);
    }
    return Array.from({ length: m }, (_, p) => p);  // Notfall: alle Punkte
  }
  function options(o = {}) {
    const tol = o.tol ?? linOf(o.tolDb ?? -46), floor = linOf(o.floorDb ?? -100);
    return { tol, floor, qDb: o.qDb ?? tol * 20 / Math.LN10 / 4, qDeg: o.qDeg ?? tol * 180 / Math.PI / 4, start: o.start, axis: o.axis };
  }
  // Gemeinsames Raster: eine Frequenzliste für alle Kurven → normale Touchstone-Datei mit weniger Punkten.
  function reduceCommon(net, o = {}) {
    const opt = options(o), ax = axisOf(net.freq, o.axis), list = traces(net), Ps = list.map(t => prepTrace(t, net.freq));
    const idx = knotsFor(Ps, ax.x, { ...opt, qDb: 0, qDeg: 0 });    // Touchstone behält die Originalwerte an den Stützstellen
    const samples = idx.map(p => Float64Array.from(net.samples[p]));
    const back = expandSamples(net.freq, idx, samples, net.n, ax.kind);
    const check = compare(net, { ...net, samples: back }, opt);
    return { net: { ...net, freq: Float64Array.from(idx, p => net.freq[p]), samples }, idx, axis: ax.kind, check, options: opt };
  }
  // Touchstone-Punkte (Original-RI an den Stützstellen) auf das volle Raster zurückrechnen, je Element PCHIP über dB/Phase.
  function expandSamples(freqAll, idx, samples, n, axisKind) {
    const x = axisOf(freqAll, axisKind).x, m = freqAll.length, out = []; for (let p = 0; p < m; p++) out.push(new Float64Array(2 * n * n));
    const sub = { re: null, im: null }, db = new Float64Array(m), ph = new Float64Array(m);
    for (let e = 0; e < n * n; e++) {
      sub.re = Float64Array.from(samples, s => s[2 * e]); sub.im = Float64Array.from(samples, s => s[2 * e + 1]);
      const fk = Float64Array.from(idx, i => freqAll[i]), P = prepTrace(sub, fk); evalInto(x, idx, P.db, db); evalInto(x, idx, P.ph, ph);
      for (let p = 0; p < m; p++) { const a = linOf(db[p]), q = ph[p] - TAU * freqAll[p] * P.tau; out[p][2 * e] = a * Math.cos(q); out[p][2 * e + 1] = a * Math.sin(q); }
    }
    return out;
  }
  // Je Kurve eigene Stützstellen (kompakt). Ergebnis ist das Format simonlation.sparam-compact/1 (JSON), siehe docs/aufbereitung.md.
  // Mit o.pairs werden die Mixed-Mode-Kurven gespeichert (je Kurve eigene Stützpunkte, Grenze gilt im Mixed-Mode-Bereich);
  // expand() liefert dann Mixed Mode, expandSE() rechnet zurück nach Single Ended.
  function compact(net, o = {}) {
    const mm = o.pairs && o.pairs.length ? toMixed(net, o.pairs) : null; if (mm) { net = { ...mm.net, name: net.name }; o = { ...o, domain: 'mm' }; }
    const opt = options(o), ax = axisOf(net.freq, o.axis), grid = gridOf(net.freq), list = traces(net), out = [];
    for (const t of list) {
      const P = prepTrace(t, net.freq), idx = knotsFor([P], ax.x, opt), err = errorOf(P, idx, ax.x, opt);
      let worst = 0; for (const v of err) worst = Math.max(worst, v);
      const k0 = idx.map((v, s) => s ? v - idx[s - 1] : v);
      out.push({ i: t.i, j: t.j, name: mm ? 'S' + mm.names[t.i] + mm.names[t.j] : t.name, tau: Number(P.tau.toPrecision(10)), k: k0, db: idx.map(p => Math.round(P.db[p] / opt.qDb)), deg: idx.map(p => Math.round(P.ph[p] * 180 / Math.PI / opt.qDeg)), worst: Number(worst.toFixed(3)) });
    }
    return {
      schema: 'simonlation.sparam-compact/1', tool: 'SIMONLATION Aufbereitung ' + VERSION, created: o.created || new Date().toISOString(),
      name: net.name || '', ports: net.n, refs: Array.from(net.refs || Array(net.n).fill(50)), domain: o.domain || 'se', pairs: o.pairs || null,
      grid: grid.kind === 'list' ? { kind: 'list', f: Array.from(net.freq) } : grid,
      interp: { kind: 'pchip-db-phase', axis: ax.kind }, tol: opt.tol, floorDb: dbOf(opt.floor), qDb: opt.qDb, qDeg: opt.qDeg,
      source: o.source || null, traces: out
    };
  }
  function expand(c) {
    const freq = gridValues(c.grid, c.grid.f), n = c.ports, m = freq.length, x = axisOf(freq, c.interp.axis).x, samples = [];
    for (let p = 0; p < m; p++) samples.push(new Float64Array(2 * n * n));
    const db = new Float64Array(m), ph = new Float64Array(m);
    for (const t of c.traces) {
      const idx = []; let acc = 0; for (const d of t.k) { acc += d; idx.push(acc); }
      evalInto(x, idx, Float64Array.from(t.db, v => v * c.qDb), db);
      evalInto(x, idx, Float64Array.from(t.deg, v => v * c.qDeg * Math.PI / 180), ph);
      const e = 2 * (t.i * n + t.j), tau = t.tau || 0;
      for (let p = 0; p < m; p++) { const a = linOf(db[p]), q = ph[p] - TAU * freq[p] * tau; samples[p][e] = a * Math.cos(q); samples[p][e + 1] = a * Math.sin(q); }
    }
    return { name: c.name, n, refs: c.refs, freq, samples, domain: c.domain, pairs: c.pairs };
  }
  function expandSE(c) { const net = expand(c); return c.domain === 'mm' && c.pairs ? { ...fromMixed(net, c.pairs), domain: 'se' } : net; }
  // Vergleich zweier Netze gleicher Frequenzen: Vektorfehler je Element, relativ zu max(tol·|S|, Boden) und in dB.
  function compare(a, b, o = {}) {
    const opt = o.tol !== undefined && o.floor !== undefined ? o : options(o), n = a.n, m = a.freq.length, per = [];
    let worst = 0, worstRelDb = -Infinity;
    for (let e = 0; e < n * n; e++) {
      let w = 0, wdb = -Infinity, at = 0;
      for (let p = 0; p < m; p++) {
        const r = a.samples[p][2 * e], i = a.samples[p][2 * e + 1], d = Math.hypot(b.samples[p][2 * e] - r, b.samples[p][2 * e + 1] - i), mag = Math.hypot(r, i);
        const v = d / Math.max(opt.tol * mag, opt.floor); if (v > w) { w = v; at = a.freq[p]; }
        if (mag > opt.floor) wdb = Math.max(wdb, dbOf(d / mag));
      }
      per.push({ i: Math.floor(e / n), j: e % n, worst: w, at, relDb: wdb }); worst = Math.max(worst, w); worstRelDb = Math.max(worstRelDb, wdb);
    }
    return { ok: worst <= 1 + 1e-9, worst, worstRelDb, per };
  }

  /* ---------- Touchstone 1.1 schreiben (RI) ---------- */
  function toTouchstone(net, comments = []) {
    const n = net.n, refs = net.refs || Array(n).fill(50), z = refs[0];
    if (refs.some(r => Math.abs(r - z) > 1e-9)) throw new Error('Unterschiedliche Bezugsimpedanzen je Port: bitte im Analyzer als Touchstone 2 exportieren.');
    const ascii = s => String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, ' ');
    const num = v => Number(v.toPrecision(12)).toString(), lines = comments.map(c => '! ' + ascii(c));
    lines.push('# Hz S RI R ' + num(z));
    for (let p = 0; p < net.freq.length; p++) {
      const s = net.samples[p], vals = [];
      if (n === 2) { for (const e of [0, 2, 1, 3]) vals.push(num(s[2 * e]), num(s[2 * e + 1])); lines.push(num(net.freq[p]) + ' ' + vals.join(' ')); continue; }
      for (let i = 0; i < n; i++) {
        const row = []; for (let j = 0; j < n; j++) row.push(num(s[2 * (i * n + j)]), num(s[2 * (i * n + j) + 1]));
        for (let c = 0; c < row.length; c += 8) lines.push((i === 0 && c === 0 ? num(net.freq[p]) + ' ' : '  ') + row.slice(c, c + 8).join(' '));
      }
    }
    return lines.join('\n') + '\n';
  }

  /* ---------- Mehrere Messungen desselben Prüflings mitteln (komplex) ---------- */
  function average(nets) {
    const a = nets[0], n = a.n, m = a.freq.length, k = nets.length;
    for (const b of nets) if (b.n !== n || b.freq.length !== m || b.freq.some((f, p) => Math.abs(f - a.freq[p]) > 1e-6 * Math.max(1, f))) throw new Error('Mitteln geht nur bei gleicher Portzahl und gleichem Frequenzraster.');
    const samples = [], spread = [];
    for (let p = 0; p < m; p++) {
      const s = new Float64Array(2 * n * n), v = new Float64Array(n * n);
      for (const b of nets) for (let e = 0; e < 2 * n * n; e++) s[e] += b.samples[p][e] / k;
      if (k > 1) for (const b of nets) for (let e = 0; e < n * n; e++) v[e] += (Math.hypot(b.samples[p][2 * e] - s[2 * e], b.samples[p][2 * e + 1] - s[2 * e + 1]) ** 2) / (k - 1);
      samples.push(s); spread.push(v.map(Math.sqrt));
    }
    return { net: { ...a, samples }, spread, count: k };
  }

  return { VERSION, SLOPE, DELAY, trace, traces, fromTraces, modeMatrix, toMixed, fromMixed, unwrap, axisOf, gridOf, gridValues, noise, smoothTrace, smooth,
    slopes, evalInto, reduceCommon, expandSamples, compact, expand, expandSE, compare, toTouchstone, average, dbOf, linOf };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Prep;
