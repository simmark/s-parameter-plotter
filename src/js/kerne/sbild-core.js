/*! SIMONLATION Signatur-Kern 0.1 – ohne Abhängigkeiten, nur Browser-APIs (CompressionStream, Canvas optional).
 *  Enthält: Touchstone lesen/schreiben, Mixed-Mode, S-Bild (PNG, v2 mehrere Messungen), SBZ (kompakt), ZIP,
 *  Fingerabdruck, Klang (WAV) und den optischen Rahmen (SBO) als Sender. */
(function (root) {
'use strict';
var SB = {version: '0.1'};
var te = new TextEncoder(), td = new TextDecoder('utf-8');
function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
/* ---------- Bytes, CRC, Deflate ---------- */
var CRCT = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRCT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function concat(list) { var len = 0, i; for (i = 0; i < list.length; i++) len += list[i].length; var o = new Uint8Array(len), p = 0; for (i = 0; i < list.length; i++) { o.set(list[i], p); p += list[i].length; } return o; }
async function pipe(u8, stream) { var w = stream.writable.getWriter(); w.write(u8); w.close(); return new Uint8Array(await new Response(stream.readable).arrayBuffer()); }
function deflate(u8, fmt) { return pipe(u8, new CompressionStream(fmt || 'deflate')); }
function inflate(u8, fmt) { return pipe(u8, new DecompressionStream(fmt || 'deflate')); }
function u32be(n) { return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }
function b64enc(u8) { var s = '', i; for (i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }
function b64dec(s) { var r = atob(s), u = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) u[i] = r.charCodeAt(i); return u; }
async function sha256hex(u8) { if (!(root.crypto && root.crypto.subtle)) return null; var d = new Uint8Array(await root.crypto.subtle.digest('SHA-256', u8)), s = ''; for (var i = 0; i < d.length; i++) s += ('0' + d[i].toString(16)).slice(-2); return s; }
SB.util = {sha256: sha256hex, crc32: crc32, concat: concat, deflate: deflate, inflate: inflate, b64enc: b64enc, b64dec: b64dec};

/* ---------- Messung (Datenmodell) ----------
 * {name, N, z0, f:Float64Array(n), re,im:Float64Array(n*N*N) (Index pt*N*N+i*N+j),
 *  header:[Kommentarzeilen vor den Daten], optLine, unit, fmt, noise:Text, dc:{re[],im[]}|null, trailer:[], bytes, crc} */
var UNITS = {HZ: 1, KHZ: 1e3, MHZ: 1e6, GHZ: 1e9};
SB.parseTouchstone = function (text, name) {
  var lines = text.replace(/^﻿/, '').split(/\r?\n/), header = [], trailer = [], opt = null, optLine = '', i, nums = [], noiseLines = [], N = 0;
  var m = /\.s(\d+)p$/i.exec(name || ''); if (m) N = parseInt(m[1], 10);
  if (/\[Version\]|\[Number of Ports\]/i.test(text)) throw new Error('Touchstone 2.0 (Schlüsselwörter in eckigen Klammern) wird noch nicht gelesen.');
  var dataLines = [], seenData = false;
  for (i = 0; i < lines.length; i++) {
    var raw = lines[i], t = raw.trim();
    if (!t) continue;
    if (t[0] === '!') { (seenData ? trailer : header).push(raw); continue; }
    if (t[0] === '#') { if (!opt) { optLine = raw; opt = t; } continue; }
    seenData = true; dataLines.push(t.split('!')[0].trim());
  }
  var unit = 'GHZ', fmt = 'MA', z0 = 50, parts;
  if (opt) {
    parts = opt.slice(1).trim().split(/\s+/);
    for (i = 0; i < parts.length; i++) {
      var u = parts[i].toUpperCase();
      if (UNITS[u]) unit = u; else if (u === 'S') { } else if (u === 'RI' || u === 'MA' || u === 'DB') fmt = u;
      else if (u === 'R') z0 = parseFloat(parts[++i]);
      else if (u === 'Y' || u === 'Z' || u === 'G' || u === 'H') throw new Error('Nur S-Parameter werden gelesen (Optionszeile nennt ' + u + ').');
    }
  } else optLine = '# GHz S MA R 50';
  var rows = dataLines.map(function (l) { return l.split(/\s+/).map(parseFloat); });
  var flat = [];
  if (N === 2 || !N) {
    // 2-Port: Zeile mit 9 Zahlen ist ein Datensatz, Zeile mit 5 Zahlen gehört zu den Rauschdaten
    var is2 = rows.every(function (r) { return r.length === 9 || r.length === 5; }) && rows.some(function (r) { return r.length === 9; });
    if (is2) {
      N = 2;
      rows.forEach(function (r, k) { if (r.length === 9 && !noiseLines.length) flat.push.apply(flat, r); else noiseLines.push(dataLines[k]); });
    }
  }
  if (!flat.length) { rows.forEach(function (r) { flat.push.apply(flat, r); }); }
  if (!N) {
    // Port-Zahl aus der Zahl der Werte: 1+2*N*N pro Satz; über die Zeilen mit Frequenz (erste Spalte) bestimmen
    var first = rows[0].length;
    if (first === 3) N = 1; else if (first === 9) N = 2;
    else {
      var cnt = 0; for (i = 1; i < rows.length; i++) { if (rows[i].length > 1 && rows[i][0] > rows[0][0] && false) break; }
      for (var nn = 3; nn < 33; nn++) if (flat.length % (1 + 2 * nn * nn) === 0 && flat.length / (1 + 2 * nn * nn) >= 3) { N = nn; break; }
    }
  }
  if (!N) throw new Error('Portzahl nicht erkennbar. Endung .sNp erwartet.');
  var rec = 1 + 2 * N * N;
  if (flat.length % rec !== 0) throw new Error('Datenmenge passt nicht zu ' + N + ' Ports (' + flat.length + ' Zahlen, ' + rec + ' je Frequenz).');
  var nAll = flat.length / rec, NN = N * N, sc = UNITS[unit], recs = [], dc = null, k, p;
  var f = new Float64Array(nAll), re = new Float64Array(nAll * NN), im = new Float64Array(nAll * NN);
  for (k = 0; k < nAll; k++) {
    f[k] = flat[k * rec] * sc;
    for (p = 0; p < NN; p++) {
      var a = flat[k * rec + 1 + 2 * p], b = flat[k * rec + 2 + 2 * p], r0, i0;
      if (fmt === 'RI') { r0 = a; i0 = b; }
      else { var mg = fmt === 'DB' ? Math.pow(10, a / 20) : a, ph = b * Math.PI / 180; r0 = mg * Math.cos(ph); i0 = mg * Math.sin(ph); }
      var pp = p; if (N === 2) pp = [0, 2, 1, 3][p];   // Touchstone-2-Port-Reihenfolge S11 S21 S12 S22
      re[k * NN + pp] = r0; im[k * NN + pp] = i0;
    }
  }
  // Satz mit f<=0 (Gleichstrom-Platzhalter) abtrennen
  var keep = []; for (k = 0; k < nAll; k++) if (f[k] > 0) keep.push(k);
  if (keep.length !== nAll) {
    dc = {f: [], re: [], im: []};
    for (k = 0; k < nAll; k++) if (!(f[k] > 0)) { dc.f.push(f[k]); dc.re.push(Array.prototype.slice.call(re, k * NN, (k + 1) * NN)); dc.im.push(Array.prototype.slice.call(im, k * NN, (k + 1) * NN)); }
  }
  var n = keep.length, f2 = new Float64Array(n), re2 = new Float64Array(n * NN), im2 = new Float64Array(n * NN);
  for (k = 0; k < n; k++) { f2[k] = f[keep[k]]; re2.set(re.subarray(keep[k] * NN, (keep[k] + 1) * NN), k * NN); im2.set(im.subarray(keep[k] * NN, (keep[k] + 1) * NN), k * NN); }
  for (k = 1; k < n; k++) if (!(f2[k] > f2[k - 1])) throw new Error('Frequenzen nicht aufsteigend bei Punkt ' + (k + 1) + '.');
  return {name: name || 'Messung', N: N, z0: z0, f: f2, re: re2, im: im2, header: header, optLine: optLine, unit: unit, fmt: fmt,
          noise: noiseLines.join('\n'), dc: dc, trailer: trailer};
};
SB.toTouchstone = function (m, opts) {
  opts = opts || {}; var N = m.N, NN = N * N, n = m.f.length, unit = opts.unit || m.unit || 'HZ', fmt = opts.fmt || m.fmt || 'RI', sc = UNITS[unit], out = [], k, i, j;
  (opts.header || m.header || []).forEach(function (l) { out.push(l); });
  out.push('# ' + (unit === 'HZ' ? 'Hz' : unit === 'KHZ' ? 'kHz' : unit === 'MHZ' ? 'MHz' : 'GHz') + ' S ' + fmt + ' R ' + m.z0);
  function nf(x) { return (+x.toPrecision(9)).toString(); }
  function pair(re, im) {
    if (fmt === 'RI') return nf(re) + ' ' + nf(im);
    var mg = Math.hypot(re, im), ph = Math.atan2(im, re) * 180 / Math.PI;
    return fmt === 'DB' ? nf(20 * Math.log10(Math.max(mg, 1e-12))) + ' ' + nf(ph) : nf(mg) + ' ' + nf(ph);
  }
  function rec(f, r, c) {
    var ff = nf(f / sc);
    if (N === 1) { out.push(ff + ' ' + pair(r[0], c[0])); return; }
    if (N === 2) { out.push(ff + ' ' + [pair(r[0], c[0]), pair(r[2], c[2]), pair(r[1], c[1]), pair(r[3], c[3])].join(' ')); return; }
    for (i = 0; i < N; i++) {
      var pr = []; for (j = 0; j < N; j++) pr.push(pair(r[i * N + j], c[i * N + j]));
      for (var q = 0; q < pr.length; q += 4) out.push((i === 0 && q === 0 ? ff + ' ' : '  ') + pr.slice(q, q + 4).join(' '));
    }
  }
  if (m.dc) for (k = 0; k < m.dc.f.length; k++) rec(m.dc.f[k], m.dc.re[k], m.dc.im[k]);
  for (k = 0; k < n; k++) rec(m.f[k], m.re.subarray(k * NN, (k + 1) * NN), m.im.subarray(k * NN, (k + 1) * NN));
  if (m.noise) { out.push('! Rauschdaten'); out.push(m.noise); }
  (m.trailer || []).forEach(function (l) { out.push(l); });
  return out.join('\n') + '\n';
};
/* ---------- Mixed-Mode ---------- */
SB.defaultPairs = function (N) { return N === 4 ? [[0, 2], [1, 3]] : N === 6 ? [[0, 2], [5, 3]] : N >= 8 ? [[0, 2], [1, 3], [4, 6], [5, 7]] : []; };
SB.mmSetup = function (N, pairs) {
  var used = {}, singles = [], i; pairs.forEach(function (q) { used[q[0]] = 1; used[q[1]] = 1; });
  for (i = 0; i < N; i++) if (!used[i]) singles.push(i);
  var K = pairs.length, r = Math.SQRT1_2, M = [], types = [], idx = [];
  for (i = 0; i < N; i++) M.push(new Array(N).fill(0));
  pairs.forEach(function (q, kk) { M[kk][q[0]] = r; M[kk][q[1]] = -r; types[kk] = 'd'; idx[kk] = kk + 1; M[K + kk][q[0]] = r; M[K + kk][q[1]] = r; types[K + kk] = 'c'; idx[K + kk] = kk + 1; });
  singles.forEach(function (s, m) { M[2 * K + m][s] = 1; types[2 * K + m] = 's'; idx[2 * K + m] = m + 1; });
  return {M: M, types: types, idx: idx, K: K};
};
SB.paramNames = function (N, domain, pairs) {
  var out = [], i, j;
  if (domain === 'mm') { var s = SB.mmSetup(N, pairs); for (i = 0; i < N; i++) for (j = 0; j < N; j++) out.push('S' + s.types[i] + s.types[j] + s.idx[i] + s.idx[j]); }
  else for (i = 0; i < N; i++) for (j = 0; j < N; j++) out.push('S' + (i + 1) + (j + 1));
  return out;
};
function mmApply(re, im, N, n, M, inverse) { // X = M S M^T, bei inverse S = M^T X M
  var NN = N * N, ore = new Float64Array(n * NN), oim = new Float64Array(n * NN), Tr = new Float64Array(NN), Ti = new Float64Array(NN), x, i, j, k, a, b;
  for (x = 0; x < n; x++) {
    var o = x * NN;
    for (i = 0; i < N; i++) for (j = 0; j < N; j++) { a = 0; b = 0; for (k = 0; k < N; k++) { var m1 = inverse ? M[k][i] : M[i][k]; if (m1) { a += m1 * re[o + k * N + j]; b += m1 * im[o + k * N + j]; } } Tr[i * N + j] = a; Ti[i * N + j] = b; }
    for (i = 0; i < N; i++) for (j = 0; j < N; j++) { a = 0; b = 0; for (k = 0; k < N; k++) { var m2 = inverse ? M[k][j] : M[j][k]; if (m2) { a += Tr[i * N + k] * m2; b += Ti[i * N + k] * m2; } } ore[o + i * N + j] = a; oim[o + i * N + j] = b; }
  }
  return {re: ore, im: oim};
}
SB.toMixedMode = function (m, pairs) { return mmApply(m.re, m.im, m.N, m.f.length, SB.mmSetup(m.N, pairs).M, false); };
SB.fromMixedMode = function (re, im, N, n, pairs) { return mmApply(re, im, N, n, SB.mmSetup(N, pairs).M, true); };
SB.sameGrid = function (a, b) {
  if (a.N !== b.N || a.f.length !== b.f.length) return false;
  for (var k = 0; k < a.f.length; k++) if (Math.abs(a.f[k] / b.f[k] - 1) > 1e-7) return false;
  return true;
};
SB.compare = function (a, b, floorDb) { // Fehler im S-Bereich, nur Werte über dem Boden
  floorDb = floorDb == null ? -80 : floorDb; var eDb = [], ePh = [], eRel = [], k;
  for (k = 0; k < a.re.length; k++) {
    var ma = Math.hypot(a.re[k], a.im[k]), db = 20 * Math.log10(Math.max(ma, 1e-12)); if (db <= floorDb) continue;
    var br = b.re[k], bi = b.im[k]; eDb.push(Math.abs(20 * Math.log10(Math.max(Math.hypot(br, bi), 1e-12)) - db));
    ePh.push(Math.abs(Math.atan2(a.re[k] * bi - a.im[k] * br, a.re[k] * br + a.im[k] * bi)) * 180 / Math.PI);
    eRel.push(20 * Math.log10(Math.max(Math.hypot(br - a.re[k], bi - a.im[k]) / ma, 1e-15)));
  }
  function med(v) { var s = v.slice().sort(function (x, y) { return x - y; }); return s.length ? s[s.length >> 1] : NaN; }
  function mx(v) { var o = -1e9; for (var i = 0; i < v.length; i++) if (v[i] > o) o = v[i]; return o; }
  return {n: eDb.length, dbMed: med(eDb), dbMax: mx(eDb), phMed: med(ePh), phMax: mx(ePh), relMed: med(eRel), relMax: mx(eRel)};
};
SB.compareIn = function (a, b, domain, pairs, floorDb) { // Fehler in der gespeicherten Domäne (Mixed-Mode oder Single-Ended)
  if (domain !== 'mm') return SB.compare(a, b, floorDb);
  var A = SB.toMixedMode(a, pairs), B = SB.toMixedMode(b, pairs); return SB.compare({re: A.re, im: A.im}, {re: B.re, im: B.im}, floorDb);
};
SB.gridOf = function (f) {
  var n = f.length, r = Math.pow(f[n - 1] / f[0], 1 / (n - 1)), ok = true, k;
  for (k = 0; k < n; k++) if (Math.abs(f[0] * Math.pow(r, k) / f[k] - 1) > 1e-6) { ok = false; break; }
  if (ok) return {kind: 'log', f0: f[0], f1: f[n - 1]};
  ok = true; for (k = 0; k < n; k++) if (Math.abs((f[0] + (f[n - 1] - f[0]) * k / (n - 1)) / f[k] - 1) > 1e-6) { ok = false; break; }
  if (ok) return {kind: 'lin', f0: f[0], f1: f[n - 1]};
  var f32 = new Float32Array(n); for (k = 0; k < n; k++) f32[k] = f[k];
  return {kind: 'list', b64: b64enc(new Uint8Array(f32.buffer))};
};
SB.gridDecode = function (g, n) {
  var f = new Float64Array(n), k;
  if (g.kind === 'log') for (k = 0; k < n; k++) f[k] = g.f0 * Math.pow(g.f1 / g.f0, k / (n - 1));
  else if (g.kind === 'lin') for (k = 0; k < n; k++) f[k] = g.f0 + (g.f1 - g.f0) * k / (n - 1);
  else { var u = b64dec(g.b64), f32 = new Float32Array(u.buffer, u.byteOffset, n); for (k = 0; k < n; k++) f[k] = f32[k]; }
  return f;
};
/* Zeilen einer oder mehrerer Messungen (gleiche Ports und Frequenzen) als dB und Phase je Zeile p = k*N*N + i*N+j */
function rowsOf(list, domain, pairs) {
  var N = list[0].N, n = list[0].f.length, NN = N * N, rows = [];
  list.forEach(function (m) {
    var X = domain === 'mm' ? SB.toMixedMode(m, pairs) : {re: m.re, im: m.im};
    for (var p = 0; p < NN; p++) { var r = new Float64Array(n), c = new Float64Array(n); for (var x = 0; x < n; x++) { r[x] = X.re[x * NN + p]; c[x] = X.im[x * NN + p]; } rows.push({re: r, im: c}); }
  });
  return rows;
}
function fromRows(rows, k0, N, n, domain, pairs) { // k0 = Index der Messung
  var NN = N * N, re = new Float64Array(n * NN), im = new Float64Array(n * NN), p, x;
  for (p = 0; p < NN; p++) { var r = rows[k0 * NN + p]; for (x = 0; x < n; x++) { re[x * NN + p] = r.re[x]; im[x * NN + p] = r.im[x]; } }
  return domain === 'mm' ? SB.fromMixedMode(re, im, N, n, pairs) : {re: re, im: im};
}
SB._int = {rowsOf: rowsOf, fromRows: fromRows, clamp: clamp, te: te, td: td, u32be: u32be};

/* ---------- PNG-Bausteine ---------- */
function chunk(type, data) { var len = data.length, o = new Uint8Array(12 + len); o.set(u32be(len), 0); for (var i = 0; i < 4; i++) o[4 + i] = type.charCodeAt(i); o.set(data, 8); o.set(u32be(crc32(o.subarray(4, 8 + len))), 8 + len); return o; }
function filterRows(raw, w, h, bpp) {
  var stride = w * bpp, out = new Uint8Array((stride + 1) * h), zero = new Uint8Array(stride);
  for (var y = 0; y < h; y++) {
    var cur = raw.subarray(y * stride, (y + 1) * stride), prev = y ? raw.subarray((y - 1) * stride, y * stride) : zero, s0 = 0, s1 = 0, s2 = 0, i, v;
    for (i = 0; i < stride; i++) { s0 += Math.abs((cur[i] << 24) >> 24); v = (cur[i] - (i >= bpp ? cur[i - bpp] : 0)) & 255; s1 += Math.abs((v << 24) >> 24); v = (cur[i] - prev[i]) & 255; s2 += Math.abs((v << 24) >> 24); }
    var ft = s0 <= s1 && s0 <= s2 ? 0 : (s1 <= s2 ? 1 : 2), o = y * (stride + 1); out[o] = ft;
    for (i = 0; i < stride; i++) { var a = i >= bpp ? cur[i - bpp] : 0; out[o + 1 + i] = ft === 0 ? cur[i] : ft === 1 ? (cur[i] - a) & 255 : (cur[i] - prev[i]) & 255; }
  }
  return out;
}
function unfilter(data, w, h, bpp) {
  var stride = w * bpp, out = new Uint8Array(stride * h), pos = 0;
  for (var y = 0; y < h; y++) {
    var ft = data[pos++];
    for (var x = 0; x < stride; x++) {
      var rw = data[pos++], a = x >= bpp ? out[y * stride + x - bpp] : 0, b = y ? out[(y - 1) * stride + x] : 0, c = (x >= bpp && y) ? out[(y - 1) * stride + x - bpp] : 0, v;
      if (ft === 0) v = rw; else if (ft === 1) v = rw + a; else if (ft === 2) v = rw + b; else if (ft === 3) v = rw + ((a + b) >> 1);
      else { var pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v = rw + (pa <= pb && pa <= pc ? a : (pb <= pc ? b : c)); }
      out[y * stride + x] = v & 255;
    }
  }
  return out;
}
function asciiJson(o) { return JSON.stringify(o).replace(/[\u0080-￿]/g, function (c) { return '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4); }); }
function itemMeta(m, k, NN) { return {name: m.name, rowStart: k * NN, z0: m.z0, header: m.header || [], optLine: m.optLine || '', unit: m.unit || 'HZ', fmt: m.fmt || 'RI', noise: m.noise || '', dc: m.dc || null, trailer: m.trailer || [], bytes: m.bytes || 0, crc: m.crc || 0}; }
function itemFrom(it, N, f, z0) { return {name: it.name, N: N, z0: it.z0 != null ? it.z0 : z0, f: f, header: it.header || [], optLine: it.optLine || '', unit: it.unit || 'HZ', fmt: it.fmt || 'RI', noise: it.noise || '', dc: it.dc || null, trailer: it.trailer || [], bytes: it.bytes || 0, crc: it.crc || 0}; }
function prep(list, o) {
  if (!list.length) throw new Error('Keine Messung.');
  var N = list[0].N, i; for (i = 1; i < list.length; i++) if (!SB.sameGrid(list[0], list[i])) throw new Error('Messungen haben unterschiedliche Ports oder Frequenzpunkte und gehören in getrennte Bilder.');
  var pairs = o.pairs || SB.defaultPairs(N), domain = o.domain || (pairs.length ? 'mm' : 'se'); if (domain === 'mm' && !pairs.length) domain = 'se';
  return {N: N, n: list[0].f.length, NN: N * N, domain: domain, pairs: domain === 'mm' ? pairs : null};
}
/* ---------- S-Bild: PNG, Version 2 (mehrere Messungen übereinander) ---------- */
SB.encodePng = async function (list, o) {
  o = o || {}; var P = prep(list, o), bits = o.bits === 8 ? 8 : 16, rows = rowsOf(list, P.domain, P.pairs), H = rows.length, W = P.n, bpp = 3 * bits / 8, q = bits === 16 ? 65535 : 255, p, x, minDb = 0, maxDb = -999;
  var dbs = rows.map(function (r) { var d = new Float64Array(W); for (var x2 = 0; x2 < W; x2++) { d[x2] = 20 * Math.log10(Math.max(Math.hypot(r.re[x2], r.im[x2]), 1e-12)); if (d[x2] < minDb) minDb = d[x2]; if (d[x2] > maxDb) maxDb = d[x2]; } return d; });
  var dbmin = Math.max(-140, Math.min(-40, Math.floor(minDb / 10) * 10)), dbmax = Math.max(6, Math.ceil(maxDb)), raw = new Uint8Array(W * H * bpp);
  for (p = 0; p < H; p++) for (x = 0; x < W; x++) {
    var vals = [clamp((dbs[p][x] - dbmin) / (dbmax - dbmin), 0, 1), (Math.atan2(rows[p].im[x], rows[p].re[x]) + Math.PI) / (2 * Math.PI), H > 1 ? p / (H - 1) : 0], off = (p * W + x) * bpp;
    for (var c = 0; c < 3; c++) { var iv = Math.round(vals[c] * q); if (bits === 16) { raw[off + c * 2] = iv >> 8; raw[off + c * 2 + 1] = iv & 255; } else raw[off + c] = iv; }
  }
  var first = list[0], grid = SB.gridOf(first.f);
  var meta = {fmt: 'SBILD', v: 2, ports: P.N, pts: W, z0: first.z0, bits: bits, dbmin: dbmin, dbmax: dbmax, order: 'rowmajor', domain: P.domain, pairs: P.pairs || undefined,
    rows: P.domain === 'mm' ? 'mixed-mode X(i,j), p=i*N+j, order d1..dK c1..cK s1..' : 'S(i,j) i=row j=col, p=i*N+j', chan: 'R=mag dB, G=phase, B=row index', grid: grid,
    name: (first.name || '').replace(/[^\x20-\x7e]/g, '_'), files: list.length};
  var md = {v: 2, app: 'SIMONLATION Signatur-Kern ' + SB.version, created: new Date().toISOString(), domain: P.domain, pairs: P.pairs, items: list.map(function (m, k) { return itemMeta(m, k, P.NN); }), series: o.series || null, settings: o.settings || null};
  var tx = te.encode('SBILD'), js = te.encode(asciiJson(meta)), txt = new Uint8Array(tx.length + 1 + js.length); txt.set(tx, 0); txt.set(js, tx.length + 1);
  var ihdr = new Uint8Array(13); ihdr.set(u32be(W), 0); ihdr.set(u32be(H), 4); ihdr[8] = bits; ihdr[9] = 2;
  var idat = await deflate(filterRows(raw, W, H, bpp));
  var parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('tEXt', txt), chunk('sbMd', await deflate(te.encode(JSON.stringify(md))))];
  if (o.embedOriginal) for (var k = 0; k < list.length; k++) if (list[k].origBytes) parts.push(chunk('sbOr', concat([new Uint8Array([k >> 8, k & 255]), await deflate(list[k].origBytes)])));
  parts.push(chunk('IDAT', idat), chunk('IEND', new Uint8Array(0)));
  return {bytes: concat(parts), w: W, h: H, meta: meta, md: md};
};
SB.decodePng = async function (buf) {
  var u = buf instanceof Uint8Array ? buf : new Uint8Array(buf), sig = [137, 80, 78, 71, 13, 10, 26, 10], i;
  for (i = 0; i < 8; i++) if (u[i] !== sig[i]) throw new Error('Keine PNG-Datei.');
  var pos = 8, W = 0, H = 0, bits = 0, ct = 0, il = 0, idats = [], meta = null, md = null, origs = {}, dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
  while (pos + 12 <= u.length) {
    var len = dv.getUint32(pos), type = String.fromCharCode(u[pos + 4], u[pos + 5], u[pos + 6], u[pos + 7]), d = u.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { W = dv.getUint32(pos + 8); H = dv.getUint32(pos + 12); bits = u[pos + 16]; ct = u[pos + 17]; il = u[pos + 20]; }
    else if (type === 'tEXt') { var z = d.indexOf(0); if (td.decode(d.subarray(0, z)) === 'SBILD') meta = JSON.parse(td.decode(d.subarray(z + 1))); }
    else if (type === 'sbMd') md = JSON.parse(td.decode(await inflate(d)));
    else if (type === 'sbOr') origs[(d[0] << 8) | d[1]] = d.slice(2);
    else if (type === 'IDAT') idats.push(d);
    pos += 12 + len;
  }
  if (!meta || meta.fmt !== 'SBILD') throw new Error('PNG ist kein S-Bild (SBILD-Metadaten fehlen).');
  if (il !== 0) throw new Error('Interlaced PNG wird nicht unterstützt.');
  var spp = ct === 2 ? 3 : ct === 6 ? 4 : 0; if (!spp || (bits !== 8 && bits !== 16)) throw new Error('PNG-Format nicht unterstützt (erwartet RGB mit 8 oder 16 Bit).');
  var px = unfilter(await inflate(concat(idats)), W, H, spp * bits / 8), N = meta.ports, n = meta.pts, NN = N * N, M = meta.files || 1;
  if (W !== n || H !== M * NN) throw new Error('Bildgröße passt nicht zu den Metadaten.');
  var bpp = spp * bits / 8, q = bits === 16 ? 65535 : 255, rows = [], p, x;
  function val(o, c) { return bits === 16 ? ((px[o + c * 2] << 8) | px[o + c * 2 + 1]) : px[o + c]; }
  for (p = 0; p < H; p++) {
    var r = new Float64Array(n), c2 = new Float64Array(n);
    for (x = 0; x < n; x++) { var o2 = (p * W + x) * bpp, db = meta.dbmin + val(o2, 0) / q * (meta.dbmax - meta.dbmin), mag = Math.pow(10, db / 20), ph = val(o2, 1) / q * 2 * Math.PI - Math.PI; r[x] = mag * Math.cos(ph); c2[x] = mag * Math.sin(ph); }
    rows.push({re: r, im: c2});
  }
  var f = SB.gridDecode(meta.grid, n), pairs = meta.domain === 'mm' ? meta.pairs : null, items = [];
  for (var k = 0; k < M; k++) {
    var S = fromRows(rows, k, N, n, meta.domain, pairs), it = md && md.items && md.items[k] ? md.items[k] : {name: meta.name};
    var m = itemFrom(it, N, f, meta.z0); m.re = S.re; m.im = S.im; m.fromImage = 'png'; m.bits = bits; m.domain = meta.domain; if (origs[k]) m.origDeflated = origs[k]; if (md && md.settings) m.settings = md.settings; items.push(m);
  }
  return {items: items, meta: meta, md: md};
};
/* ---------- SBZ: kompakte Binärform ---------- */
function zz(k) { return k >= 0 ? k * 2 : -k * 2 - 1; }
function pushVar(arr, v) { while (v >= 128) { arr.push((v & 127) | 128); v = Math.floor(v / 128); } arr.push(v); }
SB.encodeSbz = async function (list, o) {
  o = o || {}; var P = prep(list, o), q = o.q || 0.1, floorDb = o.floorDb == null ? -80 : o.floorDb, qd = q, qp = q * 0.11513, rows = rowsOf(list, P.domain, P.pairs), n = P.n, A = [], B = [];
  rows.forEach(function (r) {
    var db = new Float64Array(n), ph = new Float64Array(n), lo = new Uint8Array(n), x, off = 0, prev = 0, last = 0;
    for (x = 0; x < n; x++) { var d = 20 * Math.log10(Math.max(Math.hypot(r.re[x], r.im[x]), 1e-12)); lo[x] = d < floorDb ? 1 : 0; db[x] = Math.max(d, floorDb); }
    for (x = 0; x < n; x++) { var a = Math.atan2(r.im[x], r.re[x]); if (x) { var dd = a + off - prev; if (dd > Math.PI) off -= 2 * Math.PI; else if (dd < -Math.PI) off += 2 * Math.PI; } ph[x] = a + off; prev = ph[x]; }
    for (x = 0; x < n; x++) { if (lo[x]) ph[x] = last; else last = ph[x]; }
    var pd = 0, pp = 0;
    for (x = 0; x < n; x++) {
      var kd = Math.round((db[x] - pd) / qd), kp = Math.round((ph[x] - pp) / qp); pd += kd * qd; pp += kp * qp; pushVar(A, zz(kd)); pushVar(B, zz(kp));
    }
  });
  var raw = new Uint8Array(A.length + B.length); raw.set(A, 0); raw.set(B, A.length);
  var first = list[0], md = {fmt: 'SBZ', v: 1, app: 'SIMONLATION Signatur-Kern ' + SB.version, created: new Date().toISOString(), ports: P.N, pts: n, z0: first.z0, grid: SB.gridOf(first.f), domain: P.domain, pairs: P.pairs, q: q, floorDb: floorDb, aLen: A.length,
    items: list.map(function (m, k) { return itemMeta(m, k, P.NN); }), series: o.series || null, settings: o.settings || null};
  var mz = await deflate(te.encode(JSON.stringify(md))), dz = await deflate(raw);
  return {bytes: concat([te.encode('SBZ1'), new Uint8Array(u32be(mz.length)), mz, new Uint8Array(u32be(dz.length)), dz]), md: md, rawBytes: raw.length};
};
SB.decodeSbz = async function (buf) {
  var u = buf instanceof Uint8Array ? buf : new Uint8Array(buf); if (td.decode(u.subarray(0, 4)) !== 'SBZ1') throw new Error('Keine SBZ-Datei.');
  var dv = new DataView(u.buffer, u.byteOffset, u.byteLength), ml = dv.getUint32(4), md = JSON.parse(td.decode(await inflate(u.subarray(8, 8 + ml)))), dl = dv.getUint32(8 + ml), raw = await inflate(u.subarray(12 + ml, 12 + ml + dl));
  var N = md.ports, n = md.pts, NN = N * N, M = md.items.length, qd = md.q, qp = md.q * 0.11513, pa = 0, pb = md.aLen, rows = [], p, x;
  function rd(which) { var v = 0, mul = 1, b; for (;;) { b = raw[which === 0 ? pa++ : pb++]; v += (b & 127) * mul; if (b < 128) break; mul *= 128; } return v; }
  function un(z) { return z % 2 === 0 ? z / 2 : -(z + 1) / 2; }
  for (p = 0; p < M * NN; p++) {
    var r = new Float64Array(n), c = new Float64Array(n), pd = 0, pp = 0;
    for (x = 0; x < n; x++) { pd += un(rd(0)) * qd; pp += un(rd(1)) * qp; var mag = Math.pow(10, pd / 20); r[x] = mag * Math.cos(pp); c[x] = mag * Math.sin(pp); }
    rows.push({re: r, im: c});
  }
  var f = SB.gridDecode(md.grid, n), items = [];
  for (var k = 0; k < M; k++) { var S = fromRows(rows, k, N, n, md.domain, md.domain === 'mm' ? md.pairs : null), m = itemFrom(md.items[k], N, f, md.z0); m.re = S.re; m.im = S.im; m.fromImage = 'sbz'; m.domain = md.domain; if (md.settings) m.settings = md.settings; items.push(m); }
  return {items: items, meta: md, md: md};
};
/* ---------- ZIP (speichern und lesen; ohne ZIP64) ---------- */
function dosTime(d) { return {t: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), d: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()}; }
SB.zipWrite = async function (files, o) {
  o = o || {}; var parts = [], cd = [], off = 0, dt = dosTime(new Date());
  function le16(n) { return [n & 255, (n >> 8) & 255]; } function le32(n) { return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]; }
  for (var i = 0; i < files.length; i++) {
    var f = files[i], nm = te.encode(f.name), data = f.data, crc = crc32(data), method = 0, comp = data;
    if (o.compress && data.length > 64) { var z = await deflate(data, 'deflate-raw'); if (z.length < data.length) { comp = z; method = 8; } }
    var lh = new Uint8Array([0x50, 0x4b, 3, 4].concat([20, 0], le16(0x0800), le16(method), le16(dt.t), le16(dt.d), le32(crc), le32(comp.length), le32(data.length), le16(nm.length), le16(0)));
    parts.push(lh, nm, comp);
    cd.push(concat([new Uint8Array([0x50, 0x4b, 1, 2].concat([20, 0, 20, 0], le16(0x0800), le16(method), le16(dt.t), le16(dt.d), le32(crc), le32(comp.length), le32(data.length), le16(nm.length), le16(0), le16(0), le16(0), le16(0), le32(0), le32(off))), nm]));
    off += lh.length + nm.length + comp.length;
  }
  var cdb = concat(cd);
  parts.push(cdb, new Uint8Array([0x50, 0x4b, 5, 6].concat(le16(0), le16(0), le16(files.length), le16(files.length), le32(cdb.length), le32(off), le16(0))));
  return concat(parts);
};
SB.zipRead = async function (buf) {
  var u = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(u.buffer, u.byteOffset, u.byteLength), e = -1, i;
  for (i = u.length - 22; i >= Math.max(0, u.length - 65600); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('ZIP-Verzeichnis nicht gefunden.');
  var cnt = dv.getUint16(e + 10, true), cdOff = dv.getUint32(e + 16, true), pos = cdOff, out = [];
  if (cdOff === 0xFFFFFFFF || cnt === 0xFFFF) throw new Error('ZIP64 wird nicht unterstützt.');
  for (i = 0; i < cnt; i++) {
    if (dv.getUint32(pos, true) !== 0x02014b50) throw new Error('ZIP beschädigt.');
    var flags = dv.getUint16(pos + 8, true), method = dv.getUint16(pos + 10, true), cs = dv.getUint32(pos + 20, true), us = dv.getUint32(pos + 24, true), nl = dv.getUint16(pos + 28, true), xl = dv.getUint16(pos + 30, true), cl = dv.getUint16(pos + 32, true), lo = dv.getUint32(pos + 42, true);
    var nb = u.subarray(pos + 46, pos + 46 + nl), name = (flags & 0x0800) ? td.decode(nb) : new TextDecoder('latin1').decode(nb);
    pos += 46 + nl + xl + cl;
    if (name.slice(-1) === '/' || /^__MACOSX\//.test(name)) continue;
    var lnl = dv.getUint16(lo + 26, true), lxl = dv.getUint16(lo + 28, true), ds = lo + 30 + lnl + lxl, comp = u.subarray(ds, ds + cs), data;
    if (method === 0) data = comp.slice(); else if (method === 8) data = await inflate(comp, 'deflate-raw'); else throw new Error('ZIP-Methode ' + method + ' wird nicht unterstützt (' + name + ').');
    if (data.length !== us) throw new Error('ZIP: Größe stimmt nicht (' + name + ').');
    out.push({name: name, data: data});
  }
  return out;
};
/* ---------- Alles lesen: erkennt Text, PNG, SBZ, ZIP, WAV ---------- */
SB.readAny = async function (name, u8, depth) {
  depth = depth || 0; var out = [], warn = [], base = name.replace(/^.*[\\/]/, '');
  if (u8[0] === 137 && u8[1] === 80 && u8[2] === 78 && u8[3] === 71) {
    var r = await SB.decodePng(u8); r.items.forEach(function (m) { out.push({path: name, meas: m, via: 'S-Bild'}); }); return {list: out, warn: warn};
  }
  if (td.decode(u8.subarray(0, 4)) === 'SBZ1') { var z = await SB.decodeSbz(u8); z.items.forEach(function (m) { out.push({path: name, meas: m, via: 'SBZ'}); }); return {list: out, warn: warn}; }
  if (u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 3 && u8[3] === 4) {
    if (depth > 2) throw new Error('ZIP zu tief verschachtelt.');
    var files = await SB.zipRead(u8);
    for (var i = 0; i < files.length; i++) {
      var f = files[i], ext = (/\.([A-Za-z0-9]+)$/.exec(f.name) || [])[1]; ext = ext ? ext.toLowerCase() : '';
      if (!/^(s\d+p|png|sbz|zip|wav)$/.test(ext)) { if (!/\.(json|txt|csv|md)$/i.test(f.name)) warn.push('übersprungen: ' + f.name); continue; }
      try { var sub = await SB.readAny(name + '/' + f.name, f.data, depth + 1); sub.list.forEach(function (x) { out.push(x); }); sub.warn.forEach(function (w) { warn.push(w); }); }
      catch (e) { warn.push(f.name + ': ' + e.message); }
    }
    return {list: out, warn: warn};
  }
  if (u8[0] === 82 && u8[1] === 73 && u8[2] === 70 && u8[3] === 70) { var w = await SB.fromWav(u8); w.items.forEach(function (m) { out.push({path: name, meas: m, via: 'Klang'}); }); return {list: out, warn: warn}; }
  var m2 = SB.parseTouchstone(td.decode(u8), base); m2.origBytes = u8; m2.bytes = u8.length; m2.crc = crc32(u8); out.push({path: name, meas: m2, via: 'Touchstone'});
  return {list: out, warn: warn};
};

/* ---------- Fingerabdruck: ein Farbstreifen je Parameter ---------- */
function oklch(L, C, h) {
  var a = C * Math.cos(h), b = C * Math.sin(h), l_ = L + 0.3963377774 * a + 0.2158037573 * b, m_ = L - 0.1055613458 * a - 0.0638541728 * b, s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  var l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_, rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
  return rgb.map(function (v) { v = clamp(v, 0, 1); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); });
}
var FPL = null;
function fpLUT() {
  if (FPL) return FPL; FPL = [];
  for (var hd = 0; hd < 360; hd++) { var row = []; for (var t = 0; t < 64; t++) { var x = t / 63; row.push(oklch(0.22 + 0.66 * Math.pow(x, 0.9), 0.13 * Math.min(1, x * 4), (38 + hd) * Math.PI / 180)); } FPL.push(row); }
  return FPL;
}
SB.fingerprint = function (m, o) {
  o = o || {}; var N = m.N, pairs = o.pairs || SB.defaultPairs(N), domain = o.domain || (pairs.length ? 'mm' : 'se'); if (domain === 'mm' && !pairs.length) domain = 'se';
  var rows = rowsOf([m], domain, domain === 'mm' ? pairs : null), W = o.width || 480, sh = o.strip || 6, gap = 1, H = rows.length * (sh + gap) - gap, data = new Uint8ClampedArray(W * H * 4), n = m.f.length, L = fpLUT(), floorDb = o.floorDb == null ? -80 : o.floorDb;
  for (var p = 0; p < rows.length; p++) for (var x = 0; x < W; x++) {
    var k = Math.min(n - 1, Math.floor(x * n / W)), db = 20 * Math.log10(Math.max(Math.hypot(rows[p].re[k], rows[p].im[k]), 1e-12)), t = clamp((db - floorDb) / -floorDb, 0, 1), ph = Math.atan2(rows[p].im[k], rows[p].re[k]) * 180 / Math.PI, hd = ((Math.round(ph) % 360) + 360) % 360, c = L[hd][Math.round(t * 63)];
    for (var y = 0; y < sh; y++) { var off = ((p * (sh + gap) + y) * W + x) * 4; data[off] = c[0]; data[off + 1] = c[1]; data[off + 2] = c[2]; data[off + 3] = 255; }
  }
  for (var q = 0; q < rows.length - 1; q++) for (var xx = 0; xx < W; xx++) { var o2 = ((q * (sh + gap) + sh) * W + xx) * 4; data[o2 + 3] = 0; }
  return {w: W, h: H, data: data, names: SB.paramNames(N, domain, domain === 'mm' ? pairs : null), strip: sh, gap: gap};
};
/* ---------- Klang: Messung als Töne (WAV, 16 Bit) ---------- */
var SND = {fa0: 300, fa1: 12000, floorDb: -80};
function unwrapPh(c) { var n = c.re.length, u = new Float64Array(n), prev = 0, off = 0; for (var i = 0; i < n; i++) { var p = Math.atan2(c.im[i], c.re[i]); if (i) { var d = p + off - prev; if (d > Math.PI) off -= 2 * Math.PI; else if (d < -Math.PI) off += 2 * Math.PI; } u[i] = p + off; prev = u[i]; } return u; }
function interpCh(f, c, fq) {
  var u = unwrapPh(c), n = f.length, db = new Float64Array(n), k, outDb = [], outPh = [], i = 0;
  for (k = 0; k < n; k++) db[k] = 20 * Math.log10(Math.max(Math.hypot(c.re[k], c.im[k]), 1e-12));
  for (var q = 0; q < fq.length; q++) { var x = fq[q]; while (i < n - 2 && f[i + 1] < x) i++; var w = clamp((Math.log(x) - Math.log(f[i])) / (Math.log(f[i + 1]) - Math.log(f[i])), 0, 1); outDb.push(db[i] + (db[i + 1] - db[i]) * w); outPh.push(u[i] + (u[i + 1] - u[i]) * w); }
  return {db: outDb, ph: outPh};
}
function toneGrid(f0, f1, K, T) { var src = [], tone = []; for (var k = 0; k < K; k++) { var r = k / (K - 1); src.push(f0 * Math.pow(f1 / f0, r)); tone.push(Math.round(SND.fa0 * Math.pow(SND.fa1 / SND.fa0, r) * T) / T); } return {src: src, tone: tone}; }
function wavWrite(ch, fs, meta) {
  var nch = ch.length, N = ch[0].length, mb = te.encode(JSON.stringify(meta)), pad = mb.length & 1, dataLen = N * nch * 2, total = 12 + 24 + 8 + mb.length + pad + 8 + dataLen, buf = new ArrayBuffer(total), dv = new DataView(buf), o = 0;
  function s4(s) { for (var i = 0; i < 4; i++) dv.setUint8(o++, s.charCodeAt(i)); }
  s4('RIFF'); dv.setUint32(o, total - 8, true); o += 4; s4('WAVE'); s4('fmt '); dv.setUint32(o, 16, true); o += 4; dv.setUint16(o, 1, true); o += 2; dv.setUint16(o, nch, true); o += 2; dv.setUint32(o, fs, true); o += 4; dv.setUint32(o, fs * nch * 2, true); o += 4; dv.setUint16(o, nch * 2, true); o += 2; dv.setUint16(o, 16, true); o += 2;
  s4('SBMD'); dv.setUint32(o, mb.length, true); o += 4; new Uint8Array(buf, o, mb.length).set(mb); o += mb.length + pad; s4('data'); dv.setUint32(o, dataLen, true); o += 4;
  for (var n = 0; n < N; n++) for (var c = 0; c < nch; c++) { dv.setInt16(o, ch[c][n], true); o += 2; }
  return new Uint8Array(buf);
}
function wavRead(u8) {
  var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), o = 12, fmt = null, meta = null, data = null;
  function s4(p) { return String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]); }
  if (s4(0) !== 'RIFF' || s4(8) !== 'WAVE') throw new Error('Keine WAV-Datei.');
  while (o + 8 <= u8.length) { var id = s4(o), len = dv.getUint32(o + 4, true), b = o + 8; if (id === 'fmt ') fmt = {tag: dv.getUint16(b, true), nch: dv.getUint16(b + 2, true), fs: dv.getUint32(b + 4, true), bits: dv.getUint16(b + 14, true)}; else if (id === 'SBMD') meta = JSON.parse(td.decode(u8.subarray(b, b + len))); else if (id === 'data') data = {b: b, len: Math.min(len, u8.length - b)}; o = b + len + (len & 1); }
  if (!fmt || !data) throw new Error('WAV unvollständig.'); if (fmt.bits !== 16 || fmt.tag !== 1) throw new Error('Nur 16-Bit-PCM wird gelesen.');
  var nch = fmt.nch, N = Math.floor(data.len / (2 * nch)), ch = [], c, n, p; for (c = 0; c < nch; c++) ch.push(new Float64Array(N));
  for (n = 0, p = data.b; n < N; n++) for (c = 0; c < nch; c++, p += 2) ch[c][n] = dv.getInt16(p, true) / 32768;
  return {fmt: fmt, meta: meta, ch: ch, N: N};
}
function analyse(ch, fs, tones, gain) {
  return ch.map(function (x) { var amp = [], ph = [], N = x.length; tones.forEach(function (ft) { var w = 2 * Math.PI * ft / fs, cs = Math.cos(w), sn = Math.sin(w), re = 1, im = 0, sr = 0, si = 0; for (var n = 0; n < N; n++) { sr += x[n] * re; si -= x[n] * im; var t1 = re * cs - im * sn; im = re * sn + im * cs; re = t1; } amp.push(2 * Math.hypot(sr, si) / N / gain); ph.push(Math.atan2(si, sr)); }); return {amp: amp, ph: ph}; });
}
SB.toWav = function (m, o) {
  o = o || {}; var N = m.N, pairs = o.pairs || SB.defaultPairs(N), domain = o.domain || (pairs.length ? 'mm' : 'se'); if (domain === 'mm' && !pairs.length) domain = 'se';
  var names = SB.paramNames(N, domain, domain === 'mm' ? pairs : null), rows = rowsOf([m], domain, domain === 'mm' ? pairs : null), mode = o.mode === 'matrix' ? 'matrix' : 'stereo', K = o.K || 100, T = mode === 'matrix' ? 1 : 2, fs = 32000, sel;
  if (mode === 'matrix') sel = names.map(function (_, i) { return i; });
  else sel = (o.names || [domain === 'mm' ? 'Sdd21' : 'S21', domain === 'mm' ? 'Scc21' : 'S12']).map(function (nm) { var i = names.indexOf(nm); if (i < 0) throw new Error('Kanal ' + nm + ' gibt es nicht.'); return i; });
  var f0 = m.f[0], f1 = m.f[m.f.length - 1], grid = toneGrid(f0, f1, K, T), Ns = Math.round(T * fs), floor = Math.pow(10, SND.floorDb / 20), sig = [], peak = 0;
  sel.forEach(function (ri) {
    var it = interpCh(m.f, rows[ri], grid.src), x = new Float64Array(Ns);
    for (var k = 0; k < K; k++) { var w = 2 * Math.PI * grid.tone[k] / fs, cs = Math.cos(w), sn = Math.sin(w), re = Math.cos(it.ph[k]), im = Math.sin(it.ph[k]), A = Math.max(Math.pow(10, it.db[k] / 20), floor); for (var n = 0; n < Ns; n++) { x[n] += A * re; var t1 = re * cs - im * sn; im = re * sn + im * cs; re = t1; } }
    for (var n2 = 0; n2 < Ns; n2++) { var a = Math.abs(x[n2]); if (a > peak) peak = a; } sig.push(x);
  });
  var g = 0.9 / peak, pcm = sig.map(function (x) { var out = new Int16Array(x.length); for (var n = 0; n < x.length; n++) out[n] = clamp(Math.round(x[n] * g * 32767), -32768, 32767); return out; });
  var meta = {fmt: 'SBWAV', v: 2, ports: N, z0: m.z0, K: K, T: T, fs: fs, gain: g, fa0: SND.fa0, fa1: SND.fa1, floorDb: SND.floorDb, f0: f0, f1: f1, tones: grid.tone, names: sel.map(function (i) { return names[i]; }), domain: mode === 'matrix' ? domain : 'free', pairs: domain === 'mm' ? pairs : null, item: itemMeta(m, 0, N * N), settings: o.settings || undefined};
  return {bytes: wavWrite(pcm, fs, meta), pcm: pcm, fs: fs, meta: meta, mode: mode};
};
SB.fromWav = async function (u8) {
  var w = wavRead(u8), meta = w.meta; if (!meta || meta.fmt !== 'SBWAV') throw new Error('Diese WAV stammt nicht von der Signatur-Funktion (SBWAV-Block fehlt).');
  var N = meta.ports, NN = N * N; if (meta.domain === 'free' || w.ch.length !== NN) throw new Error('Diese WAV enthält nur ' + w.ch.length + ' Kanäle und lässt sich nicht als Messung laden. Nur Matrix-WAV mit allen ' + NN + ' Kanälen geht.');
  var an = analyse(w.ch, w.fmt.fs, meta.tones, meta.gain), K = meta.K, f = new Float64Array(toneGrid(meta.f0, meta.f1, K, meta.T).src), rows = an.map(function (a) { var r = new Float64Array(K), c = new Float64Array(K); for (var k = 0; k < K; k++) { r[k] = a.amp[k] * Math.cos(a.ph[k]); c[k] = a.amp[k] * Math.sin(a.ph[k]); } return {re: r, im: c}; });
  var S = fromRows(rows, 0, N, K, meta.domain, meta.domain === 'mm' ? meta.pairs : null), m = itemFrom(meta.item || {name: 'Klang'}, N, f, meta.z0); m.re = S.re; m.im = S.im; m.fromImage = 'wav'; m.domain = meta.domain; if (meta.settings) m.settings = meta.settings;
  return {items: [m], meta: meta};
};
/* ---------- SBO: optischer Rahmen (Sender) ---------- */
var MK = 8, SR_NSYM = 32, SR_HSYM = 16, HLEN = 12;
var MARKERS = {"0": "000000010110001010000110000100000000", "1": "000000000000011110010010010100000000", "2": "000000000110000110000100011010000000", "3": "000000010010010010001000001100000000", "4": "000000001010001000010010011100000000", "5": "000000001110010010011000011010000000", "6": "000000010010011100000100011100000000", "7": "000000011000001000011110000100000000", "8": "000000011110011100011010010100000000", "9": "000000011000011110001010001100000000", "10": "000000011110010010010010000010000000", "11": "000000000010000010010100001110000000", "12": "000000000000011100010110001110000000", "13": "000000000100010100000000011110000000"};
var GF_EXP = new Uint8Array(512), GF_LOG = new Uint8Array(256);
(function () { var x = 1; for (var i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]; })();
function gfmul(a, b) { return a && b ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0; }
var RSG = {};
function rsGen(nsym) { if (RSG[nsym]) return RSG[nsym]; var g = [1]; for (var i = 0; i < nsym; i++) { var r = GF_EXP[i], ng = new Array(g.length + 1).fill(0); for (var j = 0; j < g.length; j++) { ng[j] ^= g[j]; ng[j + 1] ^= gfmul(g[j], r); } g = ng; } RSG[nsym] = g; return g; }
function rsEncode(msg, nsym) { var g = rsGen(nsym), out = new Uint8Array(msg.length + nsym); out.set(msg); for (var i = 0; i < msg.length; i++) { var c = out[i]; if (c) for (var j = 1; j < g.length; j++) out[i + j] ^= gfmul(g[j], c); } out.set(msg); return out; }
// Modus: [Raster, Stufen je Farbe, Paritätssymbole je 255-Byte-Block]. Modus 0–5 mit 32 (bis 16 Fehler je Block); 6–8 mit 64 (bis 32), etwas weniger Nutzlast.
var MODES = {0: [96, 4], 1: [64, 4], 2: [96, 3], 3: [64, 3], 4: [96, 6], 5: [48, 2], 6: [64, 4, 64], 7: [64, 3, 64], 8: [48, 2, 64], 9: [128, 3, 64], 13: [256, 3, 64]};
function layout(G) {
  var res = [], pil = [], data = [], r, c; for (r = 0; r < G; r++) res.push(new Uint8Array(G));
  [[0, 0], [0, G - MK], [G - MK, 0], [G - MK, G - MK]].forEach(function (q) { for (r = 0; r < MK; r++) for (c = 0; c < MK; c++) res[q[0] + r][q[1] + c] = 1; });
  var pr = []; for (r = 0; r < 6; r++) pr.push(r); for (r = G - 6; r < G; r++) pr.push(r);
  pr.forEach(function (rr) { for (c = MK; c < G - MK; c++) { pil.push([rr, c]); res[rr][c] = 2; } });
  for (r = 0; r < G; r++) for (c = 0; c < G; c++) if (!res[r][c]) data.push([r, c]);
  return {pil: pil, data: data};
}
function grouping(L) { var best = null; for (var g = 1; g <= 8; g++) { var nb = Math.floor(g * Math.log2(L)); if (Math.pow(L, g) < Math.pow(2, nb)) nb--; var r = nb / g; if (!best || r > best[0] + 1e-9) best = [r, g, nb]; } return {g: best[1], nb: best[2]}; }
function sboFormat(mode) {
  var G = MODES[mode][0], L = MODES[mode][1], lay = layout(G), gr = grouping(L), f = {mode: mode, G: G, L: L, nsym: MODES[mode][2] || SR_NSYM, pil: lay.pil, data: lay.data, g: gr.g, nb: gr.nb};
  f.ndig = f.data.length * 3; f.groups = Math.floor(f.ndig / f.g); f.nbytes = Math.floor(f.groups * f.nb / 8); f.ncw = Math.floor((f.nbytes - (HLEN + SR_HSYM)) / 255); f.B = f.ncw * (255 - f.nsym);
  f.levels = []; for (var i = 0; i < L; i++) f.levels.push(Math.round(255 * i / (L - 1)));
  f.cols = []; f.levels.forEach(function (a) { f.levels.forEach(function (b) { f.levels.forEach(function (c) { f.cols.push([a, b, c]); }); }); });
  f.bitsPerCell = 3 * f.nb / f.g; return f;
}
function bytesToDigits(f, bs) {
  var dig = new Uint8Array(f.ndig), pos = 0;
  function bit(i) { var by = i >> 3; return by < bs.length ? (bs[by] >> (7 - (i & 7))) & 1 : 0; }
  for (var k = 0; k < f.groups; k++) { var x = 0; for (var b = 0; b < f.nb; b++) x = x * 2 + bit(k * f.nb + b); for (var j = 0; j < f.g; j++) { dig[k * f.g + j] = x % f.L; x = Math.floor(x / f.L); } }
  return dig;
}
function packFrame(f, hdr, payload) {
  var inter = new Uint8Array(f.ncw * 255), i, j;
  for (i = 0; i < f.ncw; i++) { var cw = rsEncode(payload.subarray(i * (255 - f.nsym), (i + 1) * (255 - f.nsym)), f.nsym); for (j = 0; j < 255; j++) inter[j * f.ncw + i] = cw[j]; }
  var out = new Uint8Array(f.nbytes); out.set(rsEncode(hdr, SR_HSYM), 0); out.set(inter, HLEN + SR_HSYM); return out;
}
function renderRGBA(f, digits, px) {
  var G = f.G, W = G * px, img = new Uint8ClampedArray(W * W * 4), lv = f.levels;
  function cell(r, c, R, Gc, B) { for (var y = 0; y < px; y++) { var o = ((r * px + y) * W + c * px) * 4; for (var x = 0; x < px; x++, o += 4) { img[o] = R; img[o + 1] = Gc; img[o + 2] = B; img[o + 3] = 255; } } }
  var i; for (i = 0; i < f.data.length; i++) cell(f.data[i][0], f.data[i][1], lv[digits[3 * i]], lv[digits[3 * i + 1]], lv[digits[3 * i + 2]]);
  for (i = 0; i < f.pil.length; i++) { var cc = f.cols[i % f.cols.length]; cell(f.pil[i][0], f.pil[i][1], cc[0], cc[1], cc[2]); }
  var ids = [f.mode, 10, 11, 12], corners = [[0, 0], [0, G - MK], [G - MK, 0], [G - MK, G - MK]];
  corners.forEach(function (q, k) { var bits = MARKERS[ids[k]], r, c; for (r = 0; r < MK; r++) for (c = 0; c < MK; c++) cell(q[0] + r, q[1] + c, 255, 255, 255);
    for (r = 0; r < 6; r++) for (c = 0; c < 6; c++) { var v = bits[r * 6 + c] === '1' ? 255 : 0; cell(q[0] + 1 + r, q[1] + 1 + c, v, v, v); } });
  return {w: W, h: W, data: img};
}
function mulberry32(a) { return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function ltMask(seed, K) {
  var m = new Uint8Array(K); if (seed < K) { m[seed] = 1; return m; }
  var r = mulberry32((seed ^ 0x9E3779B9) >>> 0), any = false; while (!any) for (var i = 0; i < K; i++) if (r() < 0.5) { m[i] = 1; any = true; }
  return m;
}
SB.sbo = {
  MODES: MODES, format: sboFormat,
  stream: function (data, mode) {
    var f = sboFormat(mode), K = Math.ceil(data.length / f.B), blocks = [], i; var pad = new Uint8Array(K * f.B); pad.set(data); for (i = 0; i < K; i++) blocks.push(pad.subarray(i * f.B, (i + 1) * f.B));
    var fcrc = crc32(data), flen = data.length;
    function packet(seed) {
      var m = ltMask(seed, K), p = new Uint8Array(f.B), j, k; for (k = 0; k < K; k++) if (m[k]) for (j = 0; j < f.B; j++) p[j] ^= blocks[k][j];
      var hdr = new Uint8Array(12), dv = new DataView(hdr.buffer); dv.setUint16(0, seed, true); dv.setUint16(2, K, true); dv.setUint32(4, flen, true); dv.setUint32(8, fcrc, true);
      return {hdr: hdr, payload: p};
    }
    return {fmt: f, K: K, B: f.B, flen: flen, fcrc: fcrc, packet: packet,
      rgba: function (seed, px) { var pk = packet(seed); return renderRGBA(f, bytesToDigits(f, packFrame(f, pk.hdr, pk.payload)), px || 10); },
      draw: function (seed, canvas, px) { var r = this.rgba(seed, px || 10); canvas.width = r.w; canvas.height = r.h; canvas.getContext('2d').putImageData(new ImageData(r.data, r.w, r.h), 0, 0); }};
  },
  estimate: function (bytes, mode, fps, lossPct) { var f = sboFormat(mode), K = Math.ceil(bytes / f.B), frames = K + Math.ceil(K * (lossPct || 0.1)) + 1; return {K: K, frames: frames, seconds: frames / (fps || 15), payloadPerFrame: f.B}; }
};
SB._int.crc = crc32;
// Originaldatei für den optischen Strom: als ZIP mit Dateinamen und Deflate (Touchstone-Text schrumpft etwa auf ein Drittel).
SB.sbo.packFile = function (name, data) { return SB.zipWrite([{name: String(name || 'Messung.s2p').replace(/^.*[\\/]/, ''), data: data}], {compress: true}); };
// Portzahl einer Touchstone-1-Datei ohne Endung: N = 1 … 32 ausprobieren, die erste lesbare Fassung gilt.
SB.guessPorts = function (text) {
  var m = /\[Number of Ports\]\s+(\d+)/i.exec(text); if (m) return parseInt(m[1], 10);
  for (var n = 1; n <= 32; n++) { try { var r = SB.parseTouchstone(text, 'x.s' + n + 'p'); if (r && r.f && r.f.length > 1) return n; } catch (e) { /* nächste Portzahl */ } }
  return 0;
};
// Dateiname für empfangene Bytes nach Inhalt (ältere Sender schicken das Original ohne Namen).
SB.sbo.nameFor = function (b, stem) {
  stem = stem || 'Kamera-Empfang';
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4) return stem + '.zip';
  if (b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71) return stem + '.sbild.png';
  if (td.decode(b.subarray(0, 4)) === 'SBZ1') return stem + '.sbz';
  var n = SB.guessPorts(td.decode(b)); return n ? stem + '.s' + n + 'p' : stem + '.bin';
};
/* ---------- SBO: Empfänger (Kamerabild → Rahmen → Datei) ---------- */
function gfpow(a, n) { return GF_EXP[(GF_LOG[a] * n) % 255]; }
function gfinv(a) { return GF_EXP[255 - GF_LOG[a]]; }
// Reed-Solomon-Decoder (fcr 0, Erzeuger 2, wie reedsolo): Syndrome, Berlekamp-Massey, Chien-Suche, Fehlerwerte per Gauß über GF(256).
function rsDecode(cw, nsym) {
  var n = cw.length, S = new Array(nsym), i, j, k, any = false;
  for (i = 0; i < nsym; i++) { var s = 0, x = GF_EXP[i]; for (j = 0; j < n; j++) s = gfmul(s, x) ^ cw[j]; S[i] = s; if (s) any = true; }
  var out = new Uint8Array(cw); if (!any) return out.subarray(0, n - nsym);
  var C = [1], B = [1], L = 0, m = 1, b = 1;
  for (var q = 0; q < nsym; q++) {
    var d = S[q]; for (i = 1; i <= L && i < C.length; i++) d ^= gfmul(C[i], S[q - i]);
    if (!d) { m++; continue; }
    var T = C.slice(), f = gfmul(d, gfinv(b)), need = B.length + m; while (C.length < need) C.push(0);
    for (i = 0; i < B.length; i++) C[i + m] ^= gfmul(f, B[i]);
    if (2 * L <= q) { L = q + 1 - L; B = T; b = d; m = 1; } else m++;
  }
  if (L * 2 > nsym) return null;
  var pos = [];                              // Position j (Potenz von hinten gezählt): Λ(α^-j) = 0
  for (j = 0; j < n; j++) { var xi = GF_EXP[(255 - (j % 255)) % 255], v = 0, xp = 1; for (i = 0; i < C.length; i++) { v ^= gfmul(C[i], xp); xp = gfmul(xp, xi); } if (!v) pos.push(j); }
  if (pos.length !== L) return null;
  var A = []; for (i = 0; i < L; i++) { var row = []; for (k = 0; k < L; k++) row.push(gfpow(GF_EXP[pos[k] % 255], i)); row.push(S[i]); A.push(row); }
  for (i = 0; i < L; i++) {
    var p = i; while (p < L && !A[p][i]) p++; if (p === L) return null; var tmp = A[i]; A[i] = A[p]; A[p] = tmp;
    var iv = gfinv(A[i][i]); for (k = i; k <= L; k++) A[i][k] = gfmul(A[i][k], iv);
    for (j = 0; j < L; j++) if (j !== i && A[j][i]) { var fac = A[j][i]; for (k = i; k <= L; k++) A[j][k] ^= gfmul(fac, A[i][k]); }
  }
  for (k = 0; k < L; k++) out[n - 1 - pos[k]] ^= A[k][L];
  for (i = 0; i < nsym; i++) { var s2 = 0, x2 = GF_EXP[i]; for (j = 0; j < n; j++) s2 = gfmul(s2, x2) ^ out[j]; if (s2) return null; }
  return out.subarray(0, n - nsym);
}
function digitsToBytes(f, dig) {
  var out = new Uint8Array(f.nbytes), bitpos = 0, k, j, b;
  for (k = 0; k < f.groups; k++) {
    var x = 0; for (j = f.g - 1; j >= 0; j--) x = x * f.L + dig[k * f.g + j];
    for (b = f.nb - 1; b >= 0; b--, bitpos++) { var by = bitpos >> 3; if (by >= out.length) break; if (Math.floor(x / Math.pow(2, b)) % 2) out[by] |= 128 >> (bitpos & 7); }
  }
  return out;
}
function unpackFrame(f, raw) {
  var hdr = rsDecode(raw.subarray(0, HLEN + SR_HSYM), SR_HSYM); if (!hdr) return null;
  var inter = raw.subarray(HLEN + SR_HSYM), out = new Uint8Array(f.ncw * (255 - f.nsym)), i, j;
  for (i = 0; i < f.ncw; i++) { var cw = new Uint8Array(255); for (j = 0; j < 255; j++) cw[j] = inter[j * f.ncw + i]; var d = rsDecode(cw, f.nsym); if (!d) return null; out.set(d, i * (255 - f.nsym)); }
  var dv = new DataView(hdr.buffer, hdr.byteOffset, 12);
  return {seed: dv.getUint16(0, true), K: dv.getUint16(2, true), flen: dv.getUint32(4, true), fcrc: dv.getUint32(8, true), payload: out};
}
/* --- Bildverarbeitung --- */
function solveLinear(A, n) {              // Gauß mit Spaltenpivot, A: n Zeilen × (n+1) Spalten
  var i, j, k; for (i = 0; i < n; i++) {
    var p = i; for (j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
    if (Math.abs(A[p][i]) < 1e-12) return null; var t = A[i]; A[i] = A[p]; A[p] = t;
    for (j = i + 1; j < n; j++) { var f = A[j][i] / A[i][i]; for (k = i; k <= n; k++) A[j][k] -= f * A[i][k]; }
  }
  var x = new Array(n); for (i = n - 1; i >= 0; i--) { var s = A[i][n]; for (j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
  return x;
}
function homography(src, dst) {          // Kleinste Quadrate, normiert; Rückgabe 3×3 (9 Werte) src → dst
  var n = src.length, i, j;
  function norm(P) { var cx = 0, cy = 0; P.forEach(function (p) { cx += p[0]; cy += p[1]; }); cx /= P.length; cy /= P.length; var d = 0; P.forEach(function (p) { d += Math.hypot(p[0] - cx, p[1] - cy); }); d /= P.length; var s = d > 0 ? Math.SQRT2 / d : 1; return {cx: cx, cy: cy, s: s}; }
  var ns = norm(src), nd = norm(dst), AtA = [], r, c;
  for (r = 0; r < 8; r++) AtA.push(new Array(9).fill(0));
  for (i = 0; i < n; i++) {
    var x = (src[i][0] - ns.cx) * ns.s, y = (src[i][1] - ns.cy) * ns.s, u = (dst[i][0] - nd.cx) * nd.s, v = (dst[i][1] - nd.cy) * nd.s;
    var rows = [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]];
    rows.forEach(function (w) { for (r = 0; r < 8; r++) { for (c = 0; c < 8; c++) AtA[r][c] += w[r] * w[c]; AtA[r][8] += w[r] * w[8]; } });
  }
  var h = solveLinear(AtA, 8); if (!h) return null; h.push(1);
  // Entnormieren: H = Td⁻¹ · Hn · Ts
  var Hn = h, Ts = [ns.s, 0, -ns.s * ns.cx, 0, ns.s, -ns.s * ns.cy, 0, 0, 1], Tdi = [1 / nd.s, 0, nd.cx, 0, 1 / nd.s, nd.cy, 0, 0, 1];
  function mul(a, b) { var o = new Array(9).fill(0); for (var i2 = 0; i2 < 3; i2++) for (var j2 = 0; j2 < 3; j2++) for (var k2 = 0; k2 < 3; k2++) o[i2 * 3 + j2] += a[i2 * 3 + k2] * b[k2 * 3 + j2]; return o; }
  return mul(Tdi, mul(Hn, Ts));
}
function hmap(H, x, y) { var w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w]; }
function rot90(bits) { var o = new Array(36); for (var r = 0; r < 6; r++) for (var c = 0; c < 6; c++) o[r * 6 + c] = bits[(5 - c) * 6 + r]; return o; }
var MK_REF = null;
function markerRef() {
  if (MK_REF) return MK_REF; MK_REF = [];
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].forEach(function (id) { var b = []; for (var i = 0; i < 36; i++) b.push(MARKERS[id][i] === '1' ? 1 : 0); for (var k = 0; k < 4; k++) { MK_REF.push({id: id, rot: k, bits: b.slice()}); b = rot90(b); } });
  return MK_REF;
}
function toGray(rgba, w, h, step) {          // verkleinert um ganzzahligen Faktor (Mittelwert), Grau = Rec.601
  var gw = Math.floor(w / step), gh = Math.floor(h / step), g = new Float32Array(gw * gh), x, y, a, b;
  for (y = 0; y < gh; y++) for (x = 0; x < gw; x++) { var s = 0; for (b = 0; b < step; b++) { var o = ((y * step + b) * w + x * step) * 4; for (a = 0; a < step; a++, o += 4) s += 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]; } g[y * gw + x] = s / (step * step); }
  return {g: g, w: gw, h: gh};
}
function refineQuad(P, o, root, lab, find, w, h) {
  var cx = 0, cy = 0, q, x, y; for (q = 0; q < 4; q++) { cx += P[q][0]; cy += P[q][1]; } cx /= 4; cy /= 4;
  var pts = [[], [], [], []], side = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) + Math.hypot(P[2][0] - P[1][0], P[2][1] - P[1][1]);
  for (y = o.y0; y <= o.y1; y++) for (x = o.x0; x <= o.x1; x++) {
    var i = y * w + x; if (!lab[i] || find(lab[i]) !== root) continue;
    if (!(x === 0 || y === 0 || x === w - 1 || y === h - 1 || !lab[i - 1] || !lab[i + 1] || !lab[i - w] || !lab[i + w])) continue;
    var best = -1, bd = 1e9;
    for (q = 0; q < 4; q++) { var a = P[q], b = P[(q + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, t = ((x - a[0]) * dx + (y - a[1]) * dy) / l2; if (t < 0.2 || t > 0.8) continue; var d = Math.abs((x - a[0]) * dy - (y - a[1]) * dx) / Math.sqrt(l2); if (d < bd) { bd = d; best = q; } }
    if (best >= 0 && bd < 0.04 * side) pts[best].push([x, y]);
  }
  var L = [];
  for (q = 0; q < 4; q++) {
    var n = pts[q].length; if (n < 6) return P;
    var mx = 0, my = 0, k; for (k = 0; k < n; k++) { mx += pts[q][k][0]; my += pts[q][k][1]; } mx /= n; my /= n;
    var sxx = 0, syy = 0, sxy = 0; for (k = 0; k < n; k++) { var ux = pts[q][k][0] - mx, uy = pts[q][k][1] - my; sxx += ux * ux; syy += uy * uy; sxy += ux * uy; }
    var th = 0.5 * Math.atan2(2 * sxy, sxx - syy), dxv = Math.cos(th), dyv = Math.sin(th), nx = -dyv, ny = dxv;
    if ((mx - cx) * nx + (my - cy) * ny < 0) { nx = -nx; ny = -ny; }
    L.push({x: mx + 0.5 * nx, y: my + 0.5 * ny, dx: dxv, dy: dyv});
  }
  var out = [];
  for (q = 0; q < 4; q++) {                 // Ecke q = Schnitt von Seite q-1 und Seite q
    var A = L[(q + 3) % 4], B = L[q], det = A.dx * (-B.dy) - A.dy * (-B.dx); if (Math.abs(det) < 1e-6) return P;
    var rx = B.x - A.x, ry = B.y - A.y, s = (rx * (-B.dy) - ry * (-B.dx)) / det; out.push([A.x + s * A.dx, A.y + s * A.dy]);
  }
  return out;
}
function findQuads(G, rad, C) {
  var w = G.w, h = G.h, g = G.g, i, x, y, I = new Float64Array((w + 1) * (h + 1));
  for (y = 0; y < h; y++) { var rs = 0; for (x = 0; x < w; x++) { rs += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + rs; } }
  var dark = new Uint8Array(w * h);
  for (y = 0; y < h; y++) { var y0 = Math.max(0, y - rad), y1 = Math.min(h, y + rad + 1); for (x = 0; x < w; x++) { var x0 = Math.max(0, x - rad), x1 = Math.min(w, x + rad + 1), area = (x1 - x0) * (y1 - y0), s = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]; if (g[y * w + x] < s / area - C) dark[y * w + x] = 1; } }
  var lab = new Int32Array(w * h), par = [0], nl = 0;
  function find(a) { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; }
  for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
    i = y * w + x; if (!dark[i]) continue;
    var a = x > 0 ? lab[i - 1] : 0, b = y > 0 ? lab[i - w] : 0;
    if (!a && !b) { nl++; par.push(nl); lab[i] = nl; } else if (a && b) { var ra = find(a), rb = find(b); if (ra !== rb) par[Math.max(ra, rb)] = Math.min(ra, rb); lab[i] = Math.min(ra, rb); } else lab[i] = a || b;
  }
  var st = {};
  for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
    i = y * w + x; if (!lab[i]) continue; var r = find(lab[i]), o = st[r];
    if (!o) o = st[r] = {n: 0, x0: x, x1: x, y0: y, y1: y, sMin: 1e9, sMax: -1e9, dMin: 1e9, dMax: -1e9, p: [0, 0, 0, 0]};
    o.n++; if (x < o.x0) o.x0 = x; if (x > o.x1) o.x1 = x; if (y < o.y0) o.y0 = y; if (y > o.y1) o.y1 = y;
    var s2 = x + y, d2 = x - y; if (s2 < o.sMin) { o.sMin = s2; o.p[0] = [x, y]; } if (s2 > o.sMax) { o.sMax = s2; o.p[2] = [x, y]; } if (d2 > o.dMax) { o.dMax = d2; o.p[1] = [x, y]; } if (d2 < o.dMin) { o.dMin = d2; o.p[3] = [x, y]; }
  }
  var out = [], lim = Math.min(w, h) * 0.5;
  Object.keys(st).forEach(function (k) {
    var o = st[k], bw = o.x1 - o.x0 + 1, bh = o.y1 - o.y0 + 1; if (bw < 9 || bh < 9 || bw > lim || bh > lim || o.n < 40) return;
    var P = o.p, ar = 0; for (var q = 0; q < 4; q++) { var p1 = P[q], p2 = P[(q + 1) % 4]; ar += p1[0] * p2[1] - p2[0] * p1[1]; } ar = Math.abs(ar) / 2;
    if (!ar || o.n / ar < 0.5 || o.n / ar > 1.08) return;
    var e = []; for (var q2 = 0; q2 < 4; q2++) e.push(Math.hypot(P[q2][0] - P[(q2 + 1) % 4][0], P[q2][1] - P[(q2 + 1) % 4][1])); if (Math.max.apply(null, e) > 1.7 * Math.min.apply(null, e)) return;
    out.push(refineQuad(P, o, +k, lab, find, w, h));
  });
  return out;
}
function readMarker(G, quad, step) {         // sechs mal sechs Module abtasten, Bits gegen die vier Drehungen der erlaubten Marker prüfen
  var H = homography([[0, 0], [6, 0], [6, 6], [0, 6]], quad), v = [], r, c, d, lo = 1e9, hi = -1e9;
  function px(x, y) { var xi = Math.round(x), yi = Math.round(y); if (xi < 0 || yi < 0 || xi >= G.w || yi >= G.h) return 128; return G.g[yi * G.w + xi]; }
  if (!H) return null;
  for (r = 0; r < 6; r++) for (c = 0; c < 6; c++) { var s = 0; for (d = 0; d < 5; d++) { var o = d === 0 ? [0, 0] : [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]][d - 1], p = hmap(H, c + 0.5 + o[0], r + 0.5 + o[1]); s += px(p[0], p[1]); } s /= 5; v.push(s); if (s < lo) lo = s; if (s > hi) hi = s; }
  if (hi - lo < 40) return null;
  var thr = (lo + hi) / 2, bits = v.map(function (x) { return x > thr ? 1 : 0; }), best = null, second = 99;
  markerRef().forEach(function (m) { var dd = 0; for (var i = 0; i < 36; i++) if (m.bits[i] !== bits[i]) dd++; if (!best || dd < best.d) { if (best) second = Math.min(second, best.d); best = {d: dd, id: m.id, rot: m.rot}; } else second = Math.min(second, dd); });
  if (!best || best.d > 2 || best.d >= second) return null;
  var corners = []; for (var j = 0; j < 4; j++) corners.push(quad[(j + best.rot) % 4]);   // Ecke 0 = oben links im Marker selbst
  return {id: best.id, corners: corners};
}
var DBG = {rad: null, sx: 0, sy: 0};
function sampleCells(rgba, w, h, Hc, f, rad) {    // Zellmittel (3×3 Stützpunkte im inneren Bereich der Zelle)
  var cells = new Float32Array(f.G * f.G * 3), r, c, a, b, RAD = rad, SX = DBG.sx, SY = DBG.sy;
  for (r = 0; r < f.G; r++) for (c = 0; c < f.G; c++) {
    var sr = 0, sg = 0, sb = 0, n = 0;
    for (b = -1; b <= 1; b++) for (a = -1; a <= 1; a++) {
      var p = hmap(Hc, c + 0.5 + SX + a * RAD, r + 0.5 + SY + b * RAD), x = p[0], y = p[1]; if (x < 0 || y < 0 || x > w - 1.001 || y > h - 1.001) continue;
      var x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, o = (y0 * w + x0) * 4, o2 = o + w * 4;
      for (var ch = 0; ch < 3; ch++) { var v = (rgba[o + ch] * (1 - fx) + rgba[o + 4 + ch] * fx) * (1 - fy) + (rgba[o2 + ch] * (1 - fx) + rgba[o2 + 4 + ch] * fx) * fy; if (ch === 0) sr += v; else if (ch === 1) sg += v; else sb += v; }
      n++;
    }
    if (!n) return null; var q = (r * f.G + c) * 3; cells[q] = sr / n; cells[q + 1] = sg / n; cells[q + 2] = sb / n;
  }
  return cells;
}
function decodeImage(rgba, w, h) {
  var step = Math.max(1, Math.ceil(Math.max(w, h) / 1280)), Gy = toGray(rgba, w, h, step), found = null, tries = [[10, 8], [20, 8], [40, 8], [5, 8]], ti;
  for (ti = 0; ti < tries.length && !found; ti++) {
    var quads = findQuads(Gy, Math.max(3, Math.round(tries[ti][0] / (step > 1 ? 1 : 1))), tries[ti][1]), ids = {};
    quads.forEach(function (q) { var m = readMarker(Gy, q); if (m && !ids[m.id]) ids[m.id] = m.corners; });
    var mode = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 13].filter(function (k) { return ids[k]; })[0];
    if (mode !== undefined && ids[10] && ids[11] && ids[12]) found = {mode: mode, ids: ids};
  }
  if (!found) return {ok: false, why: 'marker'};
  var f = sboFormat(found.mode), G = f.G, org = [[0, 0], [0, G - MK], [G - MK, 0], [G - MK, G - MK]], idl = [found.mode, 10, 11, 12], src = [], dst = [], k, j;
  for (k = 0; k < 4; k++) {
    var r0 = org[k][0], c0 = org[k][1], can = [[c0 + 1, r0 + 1], [c0 + 7, r0 + 1], [c0 + 7, r0 + 7], [c0 + 1, r0 + 7]];
    for (j = 0; j < 4; j++) { src.push(can[j]); dst.push([found.ids[idl[k]][j][0] * step + (step - 1) / 2, found.ids[idl[k]][j][1] * step + (step - 1) / 2]); }
  }
  var Hc = homography(src, dst); if (!Hc) return {ok: false, why: 'marker'};
  var p0 = hmap(Hc, G / 2, G / 2), px1 = hmap(Hc, G / 2 + 1, G / 2), py1 = hmap(Hc, G / 2, G / 2 + 1), cellpx = (Math.hypot(px1[0] - p0[0], px1[1] - p0[1]) + Math.hypot(py1[0] - p0[0], py1[1] - p0[1])) / 2;
  var rad = DBG.rad !== null ? DBG.rad : Math.min(0.12, Math.max(0, 0.5 * (0.5 - 4 / cellpx)));
  var cells = sampleCells(rgba, w, h, Hc, f, rad); if (!cells) return {ok: false, why: 'rand'};
  var ncol = f.cols.length, cent = new Float64Array(ncol * 3), cnt = new Float64Array(ncol), i, q;
  for (i = 0; i < f.pil.length; i++) { q = (f.pil[i][0] * G + f.pil[i][1]) * 3; var ci = i % ncol; cent[ci * 3] += cells[q]; cent[ci * 3 + 1] += cells[q + 1]; cent[ci * 3 + 2] += cells[q + 2]; cnt[ci]++; }
  for (i = 0; i < ncol; i++) if (cnt[i]) { cent[i * 3] /= cnt[i]; cent[i * 3 + 1] /= cnt[i]; cent[i * 3 + 2] /= cnt[i]; } else return {ok: false, why: 'pilot'};
  var dig = new Uint8Array(f.ndig), L = f.L;
  for (i = 0; i < f.data.length; i++) {
    q = (f.data[i][0] * G + f.data[i][1]) * 3; var br = cells[q], bg = cells[q + 1], bb = cells[q + 2], best = 1e18, bi = 0;
    for (var cc = 0; cc < ncol; cc++) { var dr = br - cent[cc * 3], dg = bg - cent[cc * 3 + 1], db = bb - cent[cc * 3 + 2], dd = dr * dr + dg * dg + db * db; if (dd < best) { best = dd; bi = cc; } }
    dig[3 * i] = Math.floor(bi / (L * L)); dig[3 * i + 1] = Math.floor(bi / L) % L; dig[3 * i + 2] = bi % L;
  }
  var fr = unpackFrame(f, digitsToBytes(f, dig)); if (!fr) return {ok: false, why: 'rs', mode: found.mode, dig: dig, cent: cent};
  fr.ok = true; fr.mode = found.mode; return fr;
}
function Collector() { this.reset(); }
Collector.prototype.reset = function () { this.K = null; this.piv = {}; this.seen = {}; this.flen = 0; this.fcrc = 0; this.rank = 0; };
Collector.prototype.add = function (fr) {
  if (this.K !== null && (fr.K !== this.K || fr.flen !== this.flen || fr.fcrc !== this.fcrc)) this.reset();
  if (this.K === null) { this.K = fr.K; this.flen = fr.flen; this.fcrc = fr.fcrc; }
  if (this.seen[fr.seed]) return false; this.seen[fr.seed] = 1;
  var m = ltMask(fr.seed, this.K), p = new Uint8Array(fr.payload), i, j;
  for (;;) {
    var hb = -1; for (i = this.K - 1; i >= 0; i--) if (m[i]) { hb = i; break; }
    if (hb < 0) return false;
    var pv = this.piv[hb]; if (!pv) { this.piv[hb] = {m: m, p: p}; this.rank++; return true; }
    for (i = 0; i <= hb; i++) m[i] ^= pv.m[i]; for (j = 0; j < p.length; j++) p[j] ^= pv.p[j];
  }
};
Collector.prototype.done = function () { return this.K !== null && this.rank === this.K; };
Collector.prototype.result = function () {
  if (!this.done()) return null; var sol = [], K = this.K, hb, i, j, out = new Uint8Array(K * this.piv[0].p.length), B = this.piv[0].p.length;
  for (hb = 0; hb < K; hb++) { var pv = this.piv[hb], p = new Uint8Array(pv.p); for (i = 0; i < hb; i++) if (pv.m[i]) for (j = 0; j < B; j++) p[j] ^= sol[i][j]; sol[hb] = p; out.set(p, hb * B); }
  var data = out.subarray(0, this.flen); return crc32(data) === this.fcrc ? new Uint8Array(data) : null;
};
SB.sbo.decodeImage = decodeImage; SB.sbo.Collector = Collector; SB.sbo.rsDecode = rsDecode;
SB.sbo.receiver = function () {
  var col = new Collector(), tot = 0, good = 0;
  return {
    feed: function (rgba, w, h) { tot++; var r = decodeImage(rgba, w, h); if (r.ok) { good++; col.add(r); } return {ok: !!r.ok, why: r.why || '', seed: r.seed, mode: r.mode, K: col.K, rank: col.rank, done: col.done(), frames: tot, read: good, flen: col.flen}; },
    done: function () { return col.done(); }, result: function () { return col.result(); }, reset: function () { col.reset(); tot = 0; good = 0; },
    status: function () { return {K: col.K, rank: col.rank, flen: col.flen, frames: tot, read: good, done: col.done()}; }
  };
};
SB._int.sbo = {dbg: DBG, format: sboFormat, bytesToDigits: bytesToDigits, packFrame: packFrame, digitsToBytes: digitsToBytes, unpackFrame: unpackFrame, toGray: toGray, findQuads: findQuads, readMarker: readMarker, homography: homography};

root.SBCore = SB;
if (typeof module !== 'undefined' && module.exports) module.exports = SB;
})(typeof window !== 'undefined' ? window : globalThis);
