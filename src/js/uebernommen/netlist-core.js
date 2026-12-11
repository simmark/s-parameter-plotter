/* SIMONLATION Netlist-Kern 0.3.0 – SPICE lesen, auflösen, Schaltbild setzen, AC rechnen. Ohne DOM, ohne Netz. */
var Netlist = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc2) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc2 = __getOwnPropDesc(from, key)) || desc2.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/core/index.js
  var index_exports = {};
  __export(index_exports, {
    Library: () => Library,
    MODEL_SCHEMA: () => MODEL_SCHEMA,
    MSG_PROTO: () => MSG_PROTO,
    THEMES: () => THEMES,
    VERSION: () => VERSION,
    acSweep: () => acSweep,
    decodeBytes: () => decodeBytes,
    extrema: () => extrema,
    flatNetlist: () => flatNetlist,
    flatten: () => flatten,
    formatEng: () => formatEng,
    layoutCircuit: () => layoutCircuit,
    logFreq: () => logFreq,
    mixedMode: () => mixedMode,
    parseAsy: () => parseAsy,
    parseNetlist: () => parseNetlist,
    parseSpiceNumber: () => parseSpiceNumber,
    parseTouchstone: () => parseTouchstone,
    readModelJSON: () => readModelJSON,
    readZip: () => readZip,
    renderSVG: () => renderSVG,
    schematicCSS: () => schematicCSS,
    sha256: () => sha256,
    shortName: () => shortName,
    toModelJSON: () => toModelJSON,
    tokenizeLine: () => tokenizeLine,
    variantsCSV: () => variantsCSV,
    writeTouchstone: () => writeTouchstone,
    writeZip: () => writeZip,
    yToS: () => yToS,
    zcm: () => zcm,
    zdm: () => zdm
  });

  // src/core/parse.js
  var TITLE_EXT = /\.(cir|net|sp|spi|spice|ckt)$/i;
  function decodeBytes(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (u8[0] === 255 && u8[1] === 254) return new TextDecoder("utf-16le").decode(u8.subarray(2));
    if (u8[0] === 254 && u8[1] === 255) return new TextDecoder("utf-16be").decode(u8.subarray(2));
    if (u8.length > 8 && u8[1] === 0 && u8[3] === 0 && u8[0] !== 0) return new TextDecoder("utf-16le").decode(u8);
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(u8).replace(/^﻿/, "");
    } catch {
      return new TextDecoder("windows-1252").decode(u8);
    }
  }
  function tokenizeLine(text) {
    const out = [];
    let cur = "";
    let depthB = 0, depthP = 0, quote = null;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quote) {
        cur += c;
        if (c === quote) quote = null;
        continue;
      }
      if (c === '"' || c === "'" && depthB === 0) {
        quote = c;
        cur += c;
        continue;
      }
      if (c === "{") depthB++;
      if (c === "}") depthB = Math.max(0, depthB - 1);
      if (c === "(") depthP++;
      if (c === ")") depthP = Math.max(0, depthP - 1);
      if (/[\s,]/.test(c) && depthB === 0 && depthP === 0) {
        if (c === "," && cur === "") continue;
        if (cur) {
          out.push(cur);
          cur = "";
        }
        continue;
      }
      cur += c;
    }
    if (cur) out.push(cur);
    const merged = [];
    for (let i = 0; i < out.length; i++) {
      let t = out[i];
      if (t === "=" && merged.length && i + 1 < out.length) {
        merged[merged.length - 1] += "=" + out[++i];
        continue;
      }
      if (t.endsWith("=") && t.length > 1 && i + 1 < out.length && !/^params:?$/i.test(t)) {
        merged.push(t + out[++i]);
        continue;
      }
      if (t.startsWith("=") && t.length > 1 && merged.length) {
        merged[merged.length - 1] += t;
        continue;
      }
      merged.push(t);
    }
    const res = [];
    for (const t of merged) {
      const m = /^(params:?)(.+)$/i.exec(t);
      if (m && !/=/.test(m[1])) {
        res.push(m[1]);
        res.push(m[2]);
      } else res.push(t);
    }
    return res;
  }
  var isKV = (t) => /^[^={}()]+=/.test(t);
  var splitKV = (t) => {
    const i = t.indexOf("=");
    return [t.slice(0, i).trim(), t.slice(i + 1).trim()];
  };
  function logicalLines(text, fileName = "") {
    const raw = text.replace(/\r\n?/g, "\n").split("\n");
    const lines = [];
    const titleFile = TITLE_EXT.test(fileName);
    for (let i = 0; i < raw.length; i++) {
      let s = raw[i];
      const lineNo = i + 1;
      if (i === 0 && titleFile && s.trim() && !/^\s*[.*]/.test(s)) {
        lines.push({ kind: "title", text: s.trim(), line: lineNo, end: lineNo });
        continue;
      }
      const tr = s.trim();
      if (!tr) continue;
      if (tr.startsWith("*")) {
        lines.push({ kind: "comment", text: tr.replace(/^\*+\s?/, ""), raw: tr, line: lineNo, end: lineNo });
        continue;
      }
      let code = s;
      const semi = indexOutside(code, ";");
      if (semi >= 0) code = code.slice(0, semi);
      const dollar = code.search(/\s\$\s|\s\$$/);
      if (dollar >= 0) code = code.slice(0, dollar);
      code = code.trim();
      if (!code) continue;
      if (code.startsWith("+")) {
        const prev = findLastCode(lines);
        if (prev) {
          prev.text += " " + code.slice(1).trim();
          prev.end = lineNo;
          continue;
        }
        code = code.slice(1).trim();
      }
      lines.push({ kind: "code", text: code, line: lineNo, end: lineNo });
    }
    return lines;
  }
  function findLastCode(lines) {
    for (let j = lines.length - 1; j >= 0; j--) {
      if (lines[j].kind === "code") return lines[j];
      if (lines[j].kind !== "comment") return null;
    }
    return null;
  }
  function indexOutside(s, ch) {
    let d = 0, q = null;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) {
        if (c === q) q = null;
        continue;
      }
      if (c === '"') {
        q = c;
        continue;
      }
      if (c === "{") d++;
      else if (c === "}") d--;
      else if (c === ch && d <= 0) return i;
    }
    return -1;
  }
  function readParams(tokens, from = 0) {
    const params = [];
    for (let i = from; i < tokens.length; i++) {
      const t = tokens[i];
      if (/^params:?$/i.test(t)) continue;
      if (isKV(t)) {
        const [k, v] = splitKV(t);
        params.push({ name: k, expr: v });
      }
    }
    return params;
  }
  var TYPE_NODES = { R: 2, L: 2, C: 2, D: 2, V: 2, I: 2, B: 2, E: 4, G: 4, F: 2, H: 2, T: 4, O: 4, S: 4, W: 2, Q: 3, J: 3, M: 4, Z: 3, U: 3 };
  function parseElement(tokens, ln) {
    const name = tokens[0];
    const type = name[0].toUpperCase();
    const el = { type, name, nodes: [], value: null, params: [], extra: [], line: ln.line, end: ln.end, text: ln.text };
    if (type === "X") {
      let i = 1;
      let stop = tokens.length;
      for (let j = 1; j < tokens.length; j++) {
        if (/^params:?$/i.test(tokens[j]) || isKV(tokens[j])) {
          stop = j;
          break;
        }
      }
      const pos = tokens.slice(1, stop);
      el.subckt = pos.length ? pos[pos.length - 1] : null;
      el.nodes = pos.slice(0, -1);
      el.params = readParams(tokens, stop);
      void i;
      return el;
    }
    if (type === "K") {
      const rest2 = tokens.slice(1);
      el.value = rest2.length > 2 ? rest2[rest2.length - 1] : null;
      el.inductors = rest2.slice(0, -1);
      return el;
    }
    const n = TYPE_NODES[type] ?? 2;
    if (type === "E" || type === "G") {
      const t3 = tokens[3] || "";
      if (isKV(t3) || /^(poly|table|laplace|value)/i.test(t3)) {
        el.nodes = tokens.slice(1, 3);
        el.value = tokens.slice(3).join(" ");
        return el;
      }
      el.nodes = tokens.slice(1, 3);
      el.control = tokens.slice(3, 5);
      el.value = tokens[5] ?? null;
      el.extra = tokens.slice(6).map((t) => ({ text: t }));
      return el;
    }
    if (type === "F" || type === "H") {
      el.nodes = tokens.slice(1, 3);
      el.controlSource = tokens[3] ?? null;
      el.value = tokens[4] ?? null;
      return el;
    }
    if (type === "T" || type === "O") {
      el.nodes = tokens.slice(1, 5);
      const rest2 = tokens.slice(5);
      el.params = rest2.filter(isKV).map((t) => {
        const [k, v] = splitKV(t);
        return { name: k, expr: v };
      });
      el.extra = rest2.filter((t) => !isKV(t)).map((t) => ({ text: t }));
      el.model = type === "O" ? rest2.find((t) => !isKV(t)) ?? null : null;
      return el;
    }
    if (type === "Q" || type === "J" || type === "M" || type === "Z" || type === "U" || type === "S" || type === "W") {
      const rest2 = tokens.slice(1).filter((t) => !isKV(t));
      let cnt = n;
      if (type === "Q" && rest2.length >= 5) cnt = 4;
      if (type === "S") cnt = 4;
      if (type === "W") cnt = 2;
      el.nodes = rest2.slice(0, cnt);
      el.model = rest2[cnt] ?? null;
      el.params = tokens.filter(isKV).map((t) => {
        const [k, v] = splitKV(t);
        return { name: k, expr: v };
      });
      return el;
    }
    el.nodes = tokens.slice(1, 3);
    const rest = tokens.slice(3);
    if (type === "V" || type === "I") {
      el.value = rest.join(" ") || null;
      return el;
    }
    if (type === "B") {
      el.value = rest.join(" ");
      return el;
    }
    if (type === "D") {
      el.model = rest[0] ?? null;
      el.params = rest.slice(1).filter(isKV).map((t) => {
        const [k, v] = splitKV(t);
        return { name: k, expr: v };
      });
      return el;
    }
    let valIdx = rest.findIndex((t) => !isKV(t));
    if (valIdx >= 0) el.value = rest[valIdx];
    for (let i = 0; i < rest.length; i++) {
      if (i === valIdx) continue;
      const t = rest[i];
      if (isKV(t)) {
        const [k, v] = splitKV(t);
        if (el.value === null && new RegExp("^(" + type + "|value)$", "i").test(k)) el.value = v;
        else el.params.push({ name: k, expr: v });
      } else el.extra.push({ text: t });
    }
    return el;
  }
  var HEADER_KEY = /^([A-Za-zÄÖÜäöüß][\w ./()-]{1,40}?)\s*[:=]\s+(.+)$/;
  function parseNetlist(text, fileName = "") {
    const lines = logicalLines(text, fileName);
    const res = {
      fileName,
      title: null,
      header: [],
      headerText: [],
      subckts: [],
      top: { elements: [], params: [] },
      models: [],
      includes: [],
      directives: [],
      warnings: [],
      lineCount: text.split(/\r\n?|\n/).length
    };
    let cur = null;
    const stack = [];
    let pendingComments = [];
    let headerDone = false;
    for (const ln of lines) {
      if (ln.kind === "title") {
        res.title = ln.text;
        continue;
      }
      if (ln.kind === "comment") {
        if (!headerDone && !cur) {
          res.headerText.push(ln.text);
          const m = HEADER_KEY.exec(ln.text);
          if (m && !/^\*+$/.test(ln.text)) res.header.push({ key: m[1].trim(), value: m[2].trim() });
          continue;
        }
        pendingComments.push(ln);
        continue;
      }
      headerDone = true;
      const tokens = tokenizeLine(ln.text);
      if (!tokens.length) continue;
      const head = tokens[0];
      if (head.startsWith(".")) {
        const cmd = head.toLowerCase();
        if (cmd === ".subckt" || cmd === ".macro") {
          const sub = {
            name: tokens[1],
            pins: [],
            params: [],
            elements: [],
            line: ln.line,
            end: ln.end,
            endLine: null,
            comments: pendingComments.map((c) => c.text).filter((t) => !/^\*+$/.test(t) && t.trim()),
            file: fileName,
            parent: cur ? cur.name : null,
            localModels: []
          };
          let i = 2;
          for (; i < tokens.length; i++) {
            const t = tokens[i];
            if (/^params:?$/i.test(t) || isKV(t) || /^optional:?$/i.test(t)) break;
            sub.pins.push(t);
          }
          sub.params = readParams(tokens, i);
          if (cur) stack.push(cur);
          cur = sub;
          res.subckts.push(sub);
        } else if (cmd === ".ends" || cmd === ".eom") {
          if (cur) {
            cur.endLine = ln.end;
            cur = stack.pop() || null;
          } else res.warnings.push({ line: ln.line, text: ".ends ohne .subckt" });
        } else if (cmd === ".param" || cmd === ".params") {
          const p = readParams(tokens, 1).map((x) => ({ ...x, line: ln.line }));
          (cur ? cur.params : res.top.params).push(...p);
        } else if (cmd === ".model") {
          const m = { name: tokens[1], type: tokens[2] ? tokens[2].replace(/\(.*$/, "") : "", text: ln.text, line: ln.line };
          (cur ? cur.localModels : res.models).push(m);
        } else if (cmd === ".include" || cmd === ".inc" || cmd === ".lib") {
          if (tokens.length >= 2) res.includes.push({ cmd, file: tokens[1].replace(/^["']|["']$/g, ""), section: tokens[2] || null, line: ln.line });
        } else if (cmd === ".end") {
          res.directives.push({ text: ln.text, line: ln.line });
          break;
        } else {
          res.directives.push({ text: ln.text, line: ln.line });
        }
        pendingComments = [];
        continue;
      }
      pendingComments = [];
      if (!/^[a-z][\w$#.\[\]<>+-]*$/i.test(head) || tokens.length < 3) {
        res.warnings.push({ line: ln.line, text: "Zeile nicht erkannt: " + ln.text.slice(0, 60) });
        continue;
      }
      let el;
      try {
        el = parseElement(tokens, ln);
      } catch (e) {
        res.warnings.push({ line: ln.line, text: "Element nicht lesbar: " + e.message });
        continue;
      }
      (cur ? cur.elements : res.top.elements).push(el);
    }
    if (cur) res.warnings.push({ line: cur.line, text: "Unterschaltung „" + cur.name + "“ ohne .ends" });
    return res;
  }

  // src/core/asy.js
  function parseAsy(text, fileName = "") {
    const sym = { fileName, type: null, lines: [], circles: [], rects: [], arcs: [], texts: [], pins: [], attrs: {}, windows: [] };
    let pin = null;
    for (const rawLine of text.replace(/\r\n?/g, "\n").split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;
      const parts = line.split(/\s+/);
      const cmd = parts[0].toUpperCase();
      const nums = (from, n) => parts.slice(from, from + n).map(Number);
      switch (cmd) {
        case "SYMBOLTYPE":
          sym.type = parts[1];
          break;
        case "LINE": {
          const [x1, y1, x2, y2] = nums(2, 4);
          sym.lines.push({ x1, y1, x2, y2 });
          break;
        }
        case "CIRCLE": {
          const [x1, y1, x2, y2] = nums(2, 4);
          sym.circles.push({ x1, y1, x2, y2 });
          break;
        }
        case "RECTANGLE": {
          const [x1, y1, x2, y2] = nums(2, 4);
          sym.rects.push({ x1, y1, x2, y2 });
          break;
        }
        case "ARC": {
          const [x1, y1, x2, y2, x3, y3, x4, y4] = nums(2, 8);
          sym.arcs.push({ x1, y1, x2, y2, x3, y3, x4, y4 });
          break;
        }
        case "TEXT": {
          const [x, y] = nums(1, 2);
          sym.texts.push({ x, y, align: parts[3], size: Number(parts[4]), text: parts.slice(5).join(" ").replace(/^;/, "") });
          break;
        }
        case "WINDOW":
          sym.windows.push({ id: Number(parts[1]), x: Number(parts[2]), y: Number(parts[3]), align: parts[4] });
          break;
        case "SYMATTR":
          sym.attrs[parts[1]] = parts.slice(2).join(" ");
          break;
        case "PIN":
          pin = { x: Number(parts[1]), y: Number(parts[2]), just: parts[3], offset: Number(parts[4]), name: null, order: null };
          sym.pins.push(pin);
          break;
        case "PINATTR":
          if (pin) {
            if (parts[1] === "PinName") pin.name = parts.slice(2).join(" ");
            if (parts[1] === "SpiceOrder") pin.order = Number(parts[2]);
          }
          break;
      }
    }
    sym.pins.forEach((p, i) => {
      if (p.order === null || Number.isNaN(p.order)) p.order = i + 1;
    });
    sym.pins.sort((a, b) => a.order - b.order);
    const xs = sym.pins.map((p) => p.x);
    const cx = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
    for (const p of sym.pins) p.side = p.x < cx - 1 ? "left" : p.x > cx + 1 ? "right" : p.y < 0 ? "top" : "bottom";
    sym.modelFile = sym.attrs.ModelFile || null;
    sym.spiceModel = sym.attrs.SpiceModel || sym.attrs.Value || null;
    sym.description = (sym.attrs.Description || "").replace(/\\n/g, "\n");
    return sym;
  }

  // src/core/number.js
  var SUFFIX = [
    ["meg", 1e6],
    ["mil", 254e-7],
    ["t", 1e12],
    ["g", 1e9],
    ["k", 1e3],
    ["m", 1e-3],
    ["u", 1e-6],
    ["µ", 1e-6],
    ["μ", 1e-6],
    ["n", 1e-9],
    ["p", 1e-12],
    ["f", 1e-15],
    ["a", 1e-18]
  ];
  var NUM_RE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-zµμ]*)$/i;
  function parseSpiceNumber(text) {
    if (typeof text !== "string") return null;
    const t = text.trim();
    const m = NUM_RE.exec(t);
    if (!m) return null;
    let v = Number(m[1]);
    if (!Number.isFinite(v)) return null;
    const rest = m[2].toLowerCase();
    if (rest) {
      for (const [s, f2] of SUFFIX) {
        if (rest.startsWith(s)) {
          v *= f2;
          break;
        }
      }
    }
    return v;
  }
  var PREFIX = [
    [1e12, "T"],
    [1e9, "G"],
    [1e6, "M"],
    [1e3, "k"],
    [1, ""],
    [1e-3, "m"],
    [1e-6, "µ"],
    [1e-9, "n"],
    [1e-12, "p"],
    [1e-15, "f"],
    [1e-18, "a"]
  ];
  function formatEng(value, unit = "", digits = 4) {
    if (value === null || value === void 0 || Number.isNaN(value)) return "?";
    if (!Number.isFinite(value)) return (value > 0 ? "∞" : "−∞") + (unit ? " " + unit : "");
    if (value === 0) return "0" + (unit ? " " + unit : "");
    const a = Math.abs(value);
    let scale = 1, p = "";
    if (a >= 1e15 || a < 1e-18) {
      const s2 = value.toExponential(digits - 1).replace(/\.?0+e/, "e");
      return s2.replace("-", "−") + (unit ? " " + unit : "");
    }
    for (const [f2, sym] of PREFIX) {
      if (a >= f2 * 0.99995) {
        scale = f2;
        p = sym;
        break;
      }
    }
    let m = value / scale;
    let s = Number(m.toPrecision(digits));
    if (Math.abs(s) >= 1e3 && scale < 1e12) {
      const idx = PREFIX.findIndex(([f3]) => f3 === scale);
      const [f2, sym2] = PREFIX[idx - 1];
      s = Number((value / f2).toPrecision(digits));
      p = sym2;
    }
    let str = String(s);
    if (/e/.test(str)) str = s.toFixed(Math.max(0, digits - 1));
    str = str.replace("-", "−");
    return p + unit ? str + " " + p + unit : str;
  }
  var UNIT = { R: "Ω", L: "H", C: "F", V: "V", I: "A", K: "" };

  // src/core/expr.js
  var FUNCS = {
    sqrt: Math.sqrt,
    exp: Math.exp,
    ln: Math.log,
    log: Math.log,
    log10: Math.log10,
    abs: Math.abs,
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    asin: Math.asin,
    acos: Math.acos,
    atan: Math.atan,
    atan2: Math.atan2,
    sinh: Math.sinh,
    cosh: Math.cosh,
    tanh: Math.tanh,
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    int: Math.trunc,
    min: Math.min,
    max: Math.max,
    pow: Math.pow,
    pwr: (a, b) => Math.sign(a) * Math.pow(Math.abs(a), b),
    sgn: Math.sign,
    sign: Math.sign,
    u: (x) => x > 0 ? 1 : 0,
    if: (c, a, b) => c ? a : b,
    limit: (x, a, b) => Math.min(Math.max(x, Math.min(a, b)), Math.max(a, b))
  };
  var CONSTS = { pi: Math.PI };
  function tokenize(src) {
    const toks = [];
    let i = 0;
    const s = src;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) {
        i++;
        continue;
      }
      const num2 = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?[a-zµμ]*/i.exec(s.slice(i));
      if (num2 && /[\d.]/.test(c)) {
        const v = parseSpiceNumber(num2[0]);
        if (v === null) throw new Error("Zahl unlesbar: " + num2[0]);
        toks.push({ t: "num", v });
        i += num2[0].length;
        continue;
      }
      const id = /^[a-z_µ][\w.$µ]*/i.exec(s.slice(i));
      if (id) {
        toks.push({ t: "id", v: id[0] });
        i += id[0].length;
        continue;
      }
      const two = s.slice(i, i + 2);
      if (["**", "<=", ">=", "==", "!=", "&&", "||"].includes(two)) {
        toks.push({ t: "op", v: two });
        i += 2;
        continue;
      }
      if ("+-*/^(),<>?:!%".includes(c)) {
        toks.push({ t: "op", v: c });
        i++;
        continue;
      }
      throw new Error("Unerwartetes Zeichen „" + c + "“");
    }
    return toks;
  }
  var BIN = {
    "||": [1, (a, b) => a || b ? 1 : 0],
    "&&": [2, (a, b) => a && b ? 1 : 0],
    "==": [3, (a, b) => a === b ? 1 : 0],
    "!=": [3, (a, b) => a !== b ? 1 : 0],
    "<": [4, (a, b) => a < b ? 1 : 0],
    ">": [4, (a, b) => a > b ? 1 : 0],
    "<=": [4, (a, b) => a <= b ? 1 : 0],
    ">=": [4, (a, b) => a >= b ? 1 : 0],
    "+": [5, (a, b) => a + b],
    "-": [5, (a, b) => a - b],
    "*": [6, (a, b) => a * b],
    "/": [6, (a, b) => a / b],
    "%": [6, (a, b) => a % b],
    "**": [8, Math.pow],
    "^": [8, Math.pow]
  };
  function parseExpr(src) {
    const toks = tokenize(src);
    let p = 0;
    const peek = () => toks[p];
    const eat = (v) => {
      const t = toks[p];
      if (!t || v && t.v !== v) throw new Error("Erwartet „" + v + "“");
      p++;
      return t;
    };
    function primary() {
      const t = peek();
      if (!t) throw new Error("Ausdruck endet unerwartet");
      if (t.t === "num") {
        p++;
        return { k: "num", v: t.v };
      }
      if (t.t === "id") {
        p++;
        if (peek() && peek().v === "(") {
          p++;
          const args = [];
          if (peek() && peek().v !== ")") {
            args.push(ternary());
            while (peek() && peek().v === ",") {
              p++;
              args.push(ternary());
            }
          }
          eat(")");
          return { k: "call", f: t.v.toLowerCase(), args };
        }
        return { k: "id", v: t.v.toLowerCase(), raw: t.v };
      }
      if (t.v === "(") {
        p++;
        const e2 = ternary();
        eat(")");
        return e2;
      }
      if (t.v === "-" || t.v === "+" || t.v === "!") {
        p++;
        return { k: "un", op: t.v, a: unary() };
      }
      throw new Error("Unerwartet „" + t.v + "“");
    }
    function unary() {
      return primary();
    }
    function binary(minPrec) {
      let left = unary();
      for (; ; ) {
        const t = peek();
        if (!t || t.t !== "op" || !BIN[t.v]) break;
        const [prec] = BIN[t.v];
        if (prec < minPrec) break;
        p++;
        const right = binary(t.v === "**" || t.v === "^" ? prec : prec + 1);
        left = { k: "bin", op: t.v, a: left, b: right };
      }
      return left;
    }
    function ternary() {
      const c = binary(1);
      if (peek() && peek().v === "?") {
        p++;
        const a = ternary();
        eat(":");
        const b = ternary();
        return { k: "tern", c, a, b };
      }
      return c;
    }
    const e = ternary();
    if (p < toks.length) throw new Error("Überzählig: „" + toks[p].v + "“");
    return e;
  }
  function exprIdents(ast, out = /* @__PURE__ */ new Set()) {
    if (!ast) return out;
    switch (ast.k) {
      case "id":
        if (!(ast.v in CONSTS)) out.add(ast.v);
        break;
      case "un":
        exprIdents(ast.a, out);
        break;
      case "bin":
        exprIdents(ast.a, out);
        exprIdents(ast.b, out);
        break;
      case "tern":
        exprIdents(ast.c, out);
        exprIdents(ast.a, out);
        exprIdents(ast.b, out);
        break;
      case "call":
        ast.args.forEach((a) => exprIdents(a, out));
        break;
    }
    return out;
  }
  function evalAst(ast, lookup) {
    switch (ast.k) {
      case "num":
        return ast.v;
      case "id": {
        const v = lookup(ast.v);
        if (v !== void 0 && v !== null) return v;
        if (ast.v in CONSTS) return CONSTS[ast.v];
        const err = new Error("Parameter „" + ast.raw + "“ nicht definiert");
        err.missing = ast.raw;
        throw err;
      }
      case "un": {
        const a = evalAst(ast.a, lookup);
        return ast.op === "-" ? -a : ast.op === "!" ? a ? 0 : 1 : a;
      }
      case "bin":
        return BIN[ast.op][1](evalAst(ast.a, lookup), evalAst(ast.b, lookup));
      case "tern":
        return evalAst(ast.c, lookup) ? evalAst(ast.a, lookup) : evalAst(ast.b, lookup);
      case "call": {
        const f2 = FUNCS[ast.f];
        if (!f2) throw new Error("Funktion „" + ast.f + "“ unbekannt");
        return f2(...ast.args.map((a) => evalAst(a, lookup)));
      }
    }
    throw new Error("Unbekannter Knoten");
  }
  function stripBraces(text) {
    const t = String(text).trim();
    if (t.startsWith("{") && t.endsWith("}") || t.startsWith("'") && t.endsWith("'")) return t.slice(1, -1).trim();
    return t;
  }
  function evaluateValue(text, lookup) {
    if (text === void 0 || text === null || text === "") return { value: null, error: "kein Wert", isExpr: false };
    const direct = parseSpiceNumber(String(text));
    if (direct !== null) return { value: direct, error: null, isExpr: false };
    const inner = stripBraces(text);
    try {
      const ast = parseExpr(inner);
      return { value: evalAst(ast, lookup), error: null, isExpr: true };
    } catch (e) {
      return { value: null, error: e.message, isExpr: true, missing: e.missing };
    }
  }

  // src/core/library.js
  var lc = (s) => String(s).toLowerCase();
  var base = (p) => String(p).split(/[\\/]/).pop();
  var Library = class {
    constructor() {
      this.files = [];
      this.symbols = [];
      this.subIndex = /* @__PURE__ */ new Map();
      this.globalParams = /* @__PURE__ */ new Map();
    }
    addText(name, text, opts = {}) {
      const short = base(name);
      if (/\.asy$/i.test(short)) {
        const sym = parseAsy(text, short);
        sym.text = text;
        this.symbols.push(sym);
        return { kind: "asy", sym };
      }
      const parsed = parseNetlist(text, short);
      const pt2 = parsed.top;
      const looksLikeNetlist = pt2.elements.length && (parsed.directives.length || parsed.models.length || pt2.params.length || parsed.includes.length);
      if (opts.skipEmpty && !parsed.subckts.length && !looksLikeNetlist) return { kind: "empty", parsed };
      const file = { id: this.files.length, name: short, path: name, text, parsed };
      this.files.push(file);
      for (const s of parsed.subckts) {
        s.fileId = file.id;
        const k = lc(s.name);
        if (!this.subIndex.has(k)) this.subIndex.set(k, []);
        this.subIndex.get(k).push(s);
      }
      for (const p of parsed.top.params) if (!this.globalParams.has(lc(p.name))) this.globalParams.set(lc(p.name), p.expr);
      return { kind: "netlist", file };
    }
    getSub(name, preferFileId = null) {
      const list = this.subIndex.get(lc(name));
      if (!list) return null;
      if (preferFileId !== null) {
        const f2 = list.find((s) => s.fileId === preferFileId);
        if (f2) return f2;
      }
      return list[0];
    }
    /** Teil-Subckt, das nur eine bekannte Vorlage mit Parametern aufruft? → Vorlage, sonst null. */
    templateOf(sub) {
      const xs = sub.elements.filter((e) => e.type === "X");
      const others = sub.elements.filter((e) => e.type !== "X");
      if (xs.length !== 1 || others.length) return null;
      const def = this.getSub(xs[0].subckt, sub.fileId);
      if (!def || def === sub) return null;
      return { def, inst: xs[0] };
    }
    /** Liste aller anzeigbaren Modelle je Datei. Vorlagen, die nur von anderen Subckts benutzt werden, sind markiert. */
    models() {
      const used = /* @__PURE__ */ new Set();
      for (const f2 of this.files) for (const s of f2.parsed.subckts) for (const e of s.elements) if (e.type === "X") used.add(lc(e.subckt));
      const out = [];
      for (const f2 of this.files) {
        const items = f2.parsed.subckts.map((s) => {
          const t = this.templateOf(s);
          return {
            sub: s,
            file: f2,
            name: s.name,
            pins: s.pins.length,
            template: t ? t.def.name : null,
            isTemplate: used.has(lc(s.name)),
            count: s.elements.length
          };
        });
        const p = f2.parsed;
        const hasTop = p.top.elements.length > 0 && (p.directives.length || p.models.length || p.top.params.length || p.includes.length || !p.subckts.length);
        out.push({ file: f2, items, hasTop });
      }
      return out;
    }
    /** Alle Teile, die dieselbe Vorlage benutzen, mit ausgewerteten Parametern. */
    variants(templateName, fileId = null) {
      const rows = [];
      const cols = [];
      const colKey = /* @__PURE__ */ new Map();
      for (const f2 of this.files) {
        if (fileId !== null && f2.id !== fileId) continue;
        for (const s of f2.parsed.subckts) {
          const t = this.templateOf(s);
          if (!t || lc(t.def.name) !== lc(templateName)) continue;
          const vals = {};
          for (const p of t.inst.params) {
            const k = lc(p.name);
            if (!colKey.has(k)) {
              colKey.set(k, cols.length);
              cols.push(p.name);
            }
            const r = evaluateValue(p.expr, (n) => this.globalValue(n));
            vals[k] = { expr: p.expr, value: r.value };
          }
          rows.push({ sub: s, name: s.name, values: vals });
        }
      }
      return { cols, rows };
    }
    /** Varianten zum gewählten Modell: gleiche Vorlage (Teil-Parameter) oder gleiche Schaltung (Vorgaben). */
    variantsFor(sub) {
      if (!sub || sub.isTop) return null;
      const t = this.templateOf(sub);
      if (t) return { kind: "template", key: t.def.name, ...this.variants(t.def.name) };
      const sig = this.signature(sub);
      if (!sig) return null;
      const members = [];
      for (const f2 of this.files) for (const s of f2.parsed.subckts) if (this.signature(s) === sig) members.push(s);
      if (members.length < 2 || !sub.params.length) return null;
      const cols = sub.params.map((p) => p.name);
      const rows = members.map((s) => {
        const sc = makeScope(this, s, null, null);
        const values = {};
        for (const p of s.params) values[lc(p.name)] = { expr: p.expr, value: sc.lookup(p.name) ?? null };
        return { sub: s, name: s.name, values };
      });
      return { kind: "family", key: null, cols, rows };
    }
    signature(sub) {
      if (sub._sig !== void 0) return sub._sig;
      let sig = null;
      if (sub.elements.length && !sub.elements.some((e) => e.type === "X")) {
        sig = sub.pins.length + "#" + sub.elements.map((e) => e.type + ":" + e.nodes.join(",") + ":" + (parseSpiceNumber(String(e.value ?? "")) !== null ? "#" : lc(e.value ?? ""))).join("|") + "#" + sub.params.map((p) => lc(p.name)).sort().join(",");
      }
      sub._sig = sig;
      return sig;
    }
    globalValue(name, seen = /* @__PURE__ */ new Set()) {
      const k = lc(name);
      if (!this.globalParams.has(k) || seen.has(k)) return void 0;
      seen.add(k);
      const r = evaluateValue(this.globalParams.get(k), (n) => this.globalValue(n, seen));
      return r.value ?? void 0;
    }
    /** Oberste Ebene einer Datei als Pseudo-Unterschaltung (ohne Pins). */
    topSub(fileId) {
      const f2 = this.files[fileId];
      if (!f2 || !f2.parsed.top.elements.length) return null;
      if (!f2._top) f2._top = { name: f2.parsed.title || f2.name, pins: [], params: f2.parsed.top.params, elements: f2.parsed.top.elements, fileId, file: f2.name, line: 1, isTop: true, comments: [], localModels: [] };
      return f2._top;
    }
    /** Passendes .asy-Symbol zu einem Subckt (ModelFile = Dateiname, gleiche Pinzahl). */
    symbolFor(sub) {
      const file = this.files[sub.fileId];
      const cand = this.symbols.filter((s) => s.pins.length === sub.pins.length);
      return cand.find((s) => s.modelFile && file && lc(base(s.modelFile)) === lc(file.name)) || cand.find((s) => s.spiceModel && lc(s.spiceModel) === lc(sub.name)) || null;
    }
  };
  function makeScope(lib, sub, instVals, parent) {
    const defs = /* @__PURE__ */ new Map();
    for (const p of sub ? sub.params : []) defs.set(lc(p.name), p.expr);
    const cache = /* @__PURE__ */ new Map();
    const busy = /* @__PURE__ */ new Set();
    const scope = {
      sub,
      instVals,
      defs,
      lookup(name) {
        const k = lc(name);
        if (instVals && instVals.has(k)) return instVals.get(k).value ?? void 0;
        if (defs.has(k)) {
          if (cache.has(k)) return cache.get(k);
          if (busy.has(k)) return void 0;
          busy.add(k);
          const r = evaluateValue(defs.get(k), (n) => scope.lookup(n));
          busy.delete(k);
          cache.set(k, r.value ?? void 0);
          return r.value ?? void 0;
        }
        return lib.globalValue(k);
      },
      source(name) {
        const k = lc(name);
        if (instVals && instVals.has(k)) return "Teil";
        if (defs.has(k)) return "Vorgabe";
        if (lib.globalParams.has(k)) return "global";
        return null;
      }
    };
    void parent;
    return scope;
  }
  function valueIdents(raw) {
    if (raw === null || raw === void 0) return [];
    if (parseSpiceNumber(String(raw)) !== null) return [];
    try {
      return [...exprIdents(parseExpr(stripBraces(raw)))];
    } catch {
      return [];
    }
  }
  function shortName(name) {
    const m = /^([A-Za-z])[a-z]?_(.+)$/.exec(name);
    if (m && m[2][0].toUpperCase() === m[1].toUpperCase()) return m[2];
    return name;
  }
  function flatten(lib, subName, opts = {}) {
    const top = typeof subName === "string" ? lib.getSub(subName, opts.fileId ?? null) : subName;
    if (!top) throw new Error("Unterschaltung nicht gefunden: " + subName);
    const circuit = {
      name: top.name,
      sub: top,
      file: lib.files[top.fileId] || null,
      isTop: !!top.isTop,
      pins: top.pins.map((p, i) => ({ index: i, name: p, net: p })),
      elements: [],
      couplings: [],
      scopes: [],
      warnings: [],
      template: null,
      hasGround: false
    };
    const t = top.isTop ? null : lib.templateOf(top);
    if (t) circuit.template = { name: t.def.name, line: t.def.line, file: lib.files[t.def.fileId]?.name, def: t.def, inst: t.inst };
    const maxDepth = opts.maxDepth ?? 8;
    let uid = 0;
    const ov = opts.overrides || {};
    const ovParams = new Map(Object.entries(ov.params || {}).map(([k, v]) => [lc(k), v]));
    const ovEls = new Map(Object.entries(ov.elements || {}).map(([k, v]) => [lc(k), v]));
    const ovOff = new Set((ov.disabled || []).map(lc));
    function expand(sub, nodeMap, path, scope, depth) {
      const singleWrapper = sub.elements.length === 1 && sub.elements[0].type === "X";
      const localL = /* @__PURE__ */ new Map();
      const pendingK = [];
      const mapNet = (n) => {
        if (nodeMap.has(n)) return nodeMap.get(n);
        if (n === "0" || lc(n) === "gnd" || lc(n) === "gnd!") {
          circuit.hasGround = true;
          return "0";
        }
        return path.length ? path.join(".") + "." + n : n;
      };
      for (const el of sub.elements) {
        if (el.type === "X") {
          const def = depth < maxDepth ? lib.getSub(el.subckt, sub.fileId) : null;
          if (def) {
            const instVals = /* @__PURE__ */ new Map();
            for (const p of el.params) {
              const r = evaluateValue(p.expr, (n) => scope.lookup(n));
              instVals.set(lc(p.name), { name: p.name, expr: p.expr, value: r.value, error: r.error });
            }
            if (depth === 0 && ovParams.size) {
              for (const [k, expr] of ovParams) {
                const r = evaluateValue(expr, (n) => scope.lookup(n));
                const prev = instVals.get(k);
                const dn = prev?.name || def.params.find((p) => lc(p.name) === k)?.name || k;
                instVals.set(k, { name: dn, expr, value: r.value, error: r.error, edited: true, original: prev?.expr ?? def.params.find((p) => lc(p.name) === k)?.expr ?? null });
              }
            }
            if (def.pins.length !== el.nodes.length) {
              circuit.warnings.push({ line: el.line, text: `${el.name}: ${el.nodes.length} Knoten, „${def.name}“ hat ${def.pins.length} Pins` });
            }
            const childMap = /* @__PURE__ */ new Map();
            def.pins.forEach((pin, i) => {
              if (i < el.nodes.length) childMap.set(pin, mapNet(el.nodes[i]));
            });
            const childPath = singleWrapper && depth === 0 ? path : [...path, el.name];
            const childScope = makeScope(lib, def, instVals, scope);
            circuit.scopes.push({ path: childPath, sub: def, inst: el, scope: childScope, instVals, depth: depth + 1 });
            expand(def, childMap, childPath, childScope, depth + 1);
            continue;
          }
          if (depth >= maxDepth) circuit.warnings.push({ line: el.line, text: `${el.name}: Verschachtelung zu tief` });
          else circuit.warnings.push({ line: el.line, text: `${el.name}: Unterschaltung „${el.subckt}“ nicht geladen` });
        }
        if (el.type === "K") {
          pendingK.push(el);
          continue;
        }
        const id = "e" + uid++;
        const fe = {
          id,
          type: el.type,
          name: el.name,
          path: path.slice(),
          nodes: el.nodes.map(mapNet),
          rawNodes: el.nodes.slice(),
          valueRaw: el.value,
          value: null,
          isExpr: false,
          error: null,
          full: path.length ? path.join(".") + "." + el.name : el.name,
          unit: UNIT[el.type] ?? "",
          params: [],
          extra: el.extra || [],
          model: el.model || null,
          subckt: el.type === "X" ? el.subckt : null,
          file: sub.file,
          fileId: sub.fileId,
          line: el.line,
          end: el.end,
          text: el.text,
          scopeSub: sub.name,
          idents: []
        };
        const fullKey = lc(path.length ? path.join(".") + "." + el.name : el.name);
        if (["R", "L", "C"].includes(el.type)) {
          let raw = el.value;
          if (ovEls.has(fullKey)) {
            fe.original = el.value;
            raw = ovEls.get(fullKey);
            fe.valueRaw = raw;
            fe.edited = true;
          }
          const r = evaluateValue(raw, (n) => scope.lookup(n));
          fe.value = r.value;
          fe.isExpr = r.isExpr;
          fe.error = r.error;
          fe.idents = valueIdents(fe.edited ? el.value : raw);
          if (r.error) circuit.warnings.push({ line: el.line, text: `${el.name}: ${r.error}` });
        } else if (el.type === "V" || el.type === "I") {
          const first = (el.value || "").split(/\s+/).filter((x) => !/^dc$/i.test(x))[0];
          const r = first ? evaluateValue(first, (n) => scope.lookup(n)) : { value: null };
          fe.value = r.value;
        } else if ((el.type === "E" || el.type === "G" || el.type === "F" || el.type === "H") && el.value) {
          const r = evaluateValue(el.value, (n) => scope.lookup(n));
          fe.value = r.value;
          fe.isExpr = r.isExpr;
          fe.control = el.control ? el.control.map(mapNet) : null;
          fe.controlSource = el.controlSource || null;
        }
        for (const p of el.params || []) {
          const r = evaluateValue(p.expr, (n) => scope.lookup(n));
          fe.params.push({ name: p.name, raw: p.expr, value: r.value });
        }
        if (ovOff.has(fullKey)) fe.disabled = true;
        if (el.type === "L") localL.set(lc(el.name), id);
        circuit.elements.push(fe);
      }
      for (const k of pendingK) {
        const ids = k.inductors.map((n) => localL.get(lc(n))).filter(Boolean);
        if (ids.length < k.inductors.length) circuit.warnings.push({ line: k.line, text: `${k.name}: Induktivität nicht gefunden (${k.inductors.join(", ")})` });
        const r = evaluateValue(k.value, (n) => scope.lookup(n));
        const kKey = lc(path.length ? path.join(".") + "." + k.name : k.name);
        let kr = r;
        let kEdited = false;
        if (ovEls.has(kKey)) {
          kr = evaluateValue(ovEls.get(kKey), (n) => scope.lookup(n));
          kEdited = true;
        }
        circuit.couplings.push({ edited: kEdited, disabled: ovOff.has(kKey), full: path.length ? path.join(".") + "." + k.name : k.name, id: "k" + uid++, name: k.name, path: path.slice(), inductors: ids, names: k.inductors, kRaw: kEdited ? ovEls.get(kKey) : k.value, k: kr.value, isExpr: kr.isExpr, file: sub.file, fileId: sub.fileId, line: k.line, end: k.end, text: k.text });
      }
    }
    const topMap = new Map(top.pins.map((p) => [p, p]));
    let topInst = null;
    if (ovParams.size && !t) {
      topInst = /* @__PURE__ */ new Map();
      for (const [k, expr] of ovParams) {
        const dp = top.params.find((p) => lc(p.name) === k);
        topInst.set(k, { name: dp?.name || k, expr, value: null, edited: true, original: dp?.expr ?? null });
      }
    }
    const topScope = makeScope(lib, top, topInst, null);
    if (topInst) for (const [k, v] of topInst) v.value = evaluateValue(v.expr, (n) => topScope.lookup(n === k ? "__none__" : n)).value;
    circuit.scopes.push({ path: [], sub: top, inst: null, scope: topScope, instVals: topInst, depth: 0 });
    expand(top, topMap, [], topScope, 0);
    const count = /* @__PURE__ */ new Map();
    for (const e of circuit.elements) {
      const s = shortName(e.name);
      count.set(lc(s), (count.get(lc(s)) || 0) + 1);
    }
    for (const e of circuit.elements) {
      const s = shortName(e.name);
      e.short = count.get(lc(s)) > 1 && e.path.length ? e.path.join(".") + "." + s : s;
      e.full = e.path.length ? e.path.join(".") + "." + e.name : e.name;
    }
    for (const k of circuit.couplings) k.short = shortName(k.name);
    const parent = /* @__PURE__ */ new Map();
    const find = (x) => {
      while (parent.get(x) !== x) {
        parent.set(x, parent.get(parent.get(x)));
        x = parent.get(x);
      }
      return x;
    };
    for (const k of circuit.couplings) for (const id of k.inductors) if (!parent.has(id)) parent.set(id, id);
    for (const k of circuit.couplings) for (let i = 1; i < k.inductors.length; i++) {
      const a = find(k.inductors[0]), b = find(k.inductors[i]);
      if (a !== b) parent.set(a, b);
    }
    const groups = /* @__PURE__ */ new Map();
    for (const k of circuit.couplings) {
      if (!k.inductors.length) continue;
      const r = find(k.inductors[0]);
      if (!groups.has(r)) groups.set(r, { members: /* @__PURE__ */ new Set(), couplings: [] });
      const g = groups.get(r);
      k.inductors.forEach((id) => g.members.add(id));
      g.couplings.push(k);
    }
    circuit.couplingGroups = [...groups.values()].map((g, i) => {
      const ks = g.couplings.map((c) => c.k).filter((v) => v !== null);
      const members = [...g.members];
      const els = members.map((id) => circuit.elements.find((e) => e.id === id));
      return {
        index: i,
        members,
        couplings: g.couplings,
        kMin: ks.length ? Math.min(...ks) : null,
        kMax: ks.length ? Math.max(...ks) : null,
        label: commonLabel(g.couplings.map((c) => c.short)),
        memberNames: els.map((e) => e.short)
      };
    });
    for (const g of circuit.couplingGroups) for (const id of g.members) {
      const e = circuit.elements.find((x) => x.id === id);
      if (e) e.couplingGroup = g.index;
    }
    circuit.paramTable = [];
    for (const sc of circuit.scopes) {
      const names = /* @__PURE__ */ new Map();
      if (sc.instVals) for (const [k, v] of sc.instVals) names.set(k, v.name);
      for (const p of sc.sub.params) if (!names.has(lc(p.name))) names.set(lc(p.name), p.name);
      for (const [k, nm] of names) {
        const inst = sc.instVals && sc.instVals.get(k);
        const def = sc.sub.params.find((p) => lc(p.name) === k);
        const value = sc.scope.lookup(k);
        const usedBy = circuit.elements.filter((e) => e.scopeSub === sc.sub.name && sameScope(e.path, sc.path) && e.idents.some((i) => lc(i) === k)).map((e) => e.short);
        circuit.paramTable.push({
          scope: sc.path.join(".") || sc.sub.name,
          sub: sc.sub.name,
          name: nm,
          instExpr: inst ? inst.expr : null,
          defExpr: def ? def.expr : null,
          value: value ?? null,
          source: sc.scope.source(k),
          usedBy,
          edited: !!inst?.edited,
          original: inst?.original ?? null
        });
      }
    }
    for (const row of circuit.paramTable) {
      if (row.instExpr !== null && !row.usedBy.length && !circuit.paramTable.some((r) => r !== row && lc(r.name) === lc(row.name) && r.usedBy.length)) {
        row.unused = true;
      }
    }
    return circuit;
  }
  function sameScope(a, b) {
    return a.length === b.length && a.every((x, i) => x === b[i]);
  }
  function commonLabel(names) {
    if (!names.length) return "";
    if (names.length === 1) return names[0];
    let p = names[0];
    for (const n of names) while (!n.startsWith(p)) p = p.slice(0, -1);
    if (p.length >= 2) return p + (names.length > 1 ? "" : "");
    return names[0] + "…";
  }

  // src/core/trafo.js
  var REF_RE = /^(0|gnd|ref|vss|com|ground|masse|bezug)$/i;
  var PORT_LEAD = 18;
  var ST_MIN = 18;
  var SLOT_PAD = 14;
  var TERM_W = 14;
  function trafoLayout(ctx) {
    const { circuit, G, measure, Placer: Placer2, orient: orient2, leaves: leaves2, dcR: dcR2, labels, o, postProcess: postProcess2, primBox: primBox2, warnings, tanks, textW: textW2 } = ctx;
    for (const v of G.verts.values()) if (v.kind === "hub") return null;
    const pins = circuit.pins || [];
    if (pins.length < 4) return null;
    const ground = /* @__PURE__ */ new Set(["0"]);
    for (const v of G.verts.values()) if (v.kind === "ground") ground.add(v.id);
    const refPins = pins.filter((p) => REF_RE.test(p.name) || REF_RE.test(p.net));
    if (pins.length - refPins.length >= 4) refPins.forEach((p) => ground.add(p.net));
    const ports = pins.filter((p) => !ground.has(p.net));
    if (ports.length < 4) return null;
    const portByNet = new Map(ports.map((p) => [p.net, p]));
    const par = /* @__PURE__ */ new Map();
    const find = (x2) => {
      if (!par.has(x2)) par.set(x2, x2);
      let r = x2;
      while (par.get(r) !== r) r = par.get(r);
      while (par.get(x2) !== r) {
        const n2 = par.get(x2);
        par.set(x2, r);
        x2 = n2;
      }
      return r;
    };
    const union = (a, b) => {
      const ra = find(a), rb = find(b);
      if (ra !== rb) par.set(ra, rb);
    };
    for (const el of circuit.elements) {
      if (el.type !== "R" && el.type !== "L") continue;
      const [a, b] = el.nodes;
      if (a === void 0 || b === void 0 || ground.has(a) || ground.has(b)) continue;
      if (el.type === "R" && Number.isFinite(el.value) && Math.abs(el.value) > 1e6) continue;
      union(a, b);
    }
    const islandPorts = /* @__PURE__ */ new Map();
    for (const p of ports) {
      const r = find(p.net);
      if (!islandPorts.has(r)) islandPorts.set(r, []);
      islandPorts.get(r).push(p);
    }
    if (islandPorts.size !== 2) return null;
    for (const v of G.verts.values()) if (!ground.has(v.id) && !islandPorts.has(find(v.id))) return null;
    const byId = new Map(circuit.elements.map((e) => [e.id, e]));
    let tg = null;
    for (const g of circuit.couplingGroups || []) {
      const isl2 = new Set(g.members.map((id) => byId.get(id)).filter(Boolean).map((e) => find(e.nodes[0])));
      if ([...islandPorts.keys()].every((r) => isl2.has(r)) && (!tg || g.members.length > tg.members.length)) tg = g;
    }
    if (!tg) return null;
    const tgSet = new Set(tg.members);
    const asyPins = o.asy?.pins || [];
    const asyOf = (p) => asyPins.find((a) => a.name === p.name) || asyPins.find((a) => a.order === p.index + 1) || null;
    const sideOf = (p) => {
      const a = asyOf(p);
      if (a && (a.side === "left" || a.side === "right")) return a.side;
      return ports.indexOf(p) < ports.length / 2 ? "left" : "right";
    };
    const portRank = (p) => {
      const a = asyOf(p);
      return a ? a.y : p.index;
    };
    const isl = [...islandPorts.keys()];
    const leftScore = (r) => islandPorts.get(r).reduce((s, p) => s + (sideOf(p) === "left" ? 1 : -1), 0);
    isl.sort((a, b) => leftScore(b) - leftScore(a));
    const sides = [{ name: "left", island: isl[0] }, { name: "right", island: isl[1] }];
    for (const S of sides) if (!islandPorts.get(S.island).every((p) => sideOf(p) === S.name)) return null;
    const edges = [...G.edges.values()];
    const inIsland = (v, I) => !ground.has(v) && find(v) === I;
    for (const S of sides) {
      const chain = edges.filter((e) => inIsland(e.a, S.island) && inIsland(e.b, S.island) && leaves2(e.blk).some((l) => tgSet.has(l.el.id)));
      if (!chain.length) return null;
      const adj = /* @__PURE__ */ new Map();
      for (const e of chain) for (const v of [e.a, e.b]) {
        if (!adj.has(v)) adj.set(v, []);
        adj.get(v).push(e);
      }
      const endsV = [...adj.entries()].filter(([, l]) => l.length === 1).map(([v]) => v);
      if ([...adj.values()].some((l) => l.length > 2) || endsV.length !== 2) return null;
      const nodes = [endsV[0]], es = [];
      let cur = endsV[0], prevE = null;
      while (true) {
        const nx = adj.get(cur).find((e) => e !== prevE);
        if (!nx) break;
        es.push(nx);
        prevE = nx;
        cur = nx.a === cur ? nx.b : nx.a;
        nodes.push(cur);
      }
      if (es.length !== chain.length) return null;
      S.col = nodes;
      S.colEdges = es;
      S.chainSet = new Set(es);
    }
    const chainAll = /* @__PURE__ */ new Set([...sides[0].colEdges, ...sides[1].colEdges]);
    for (const S of sides) {
      const colSet = new Set(S.col);
      const claimed = /* @__PURE__ */ new Set();
      S.rails = [];
      const sidePorts = islandPorts.get(S.island).slice().sort((a, b) => portRank(a) - portRank(b));
      for (const p of sidePorts) {
        const dist = /* @__PURE__ */ new Map([[p.net, 0]]), prev = /* @__PURE__ */ new Map();
        const done = /* @__PURE__ */ new Set();
        let target = null;
        while (true) {
          let v = null, best = Infinity;
          for (const [k, d] of dist) if (!done.has(k) && d < best) {
            best = d;
            v = k;
          }
          if (v === null) break;
          done.add(v);
          if (colSet.has(v)) {
            target = v;
            break;
          }
          for (const id of G.verts.get(v)?.edges || []) {
            const e = G.edges.get(id);
            if (chainAll.has(e)) continue;
            const w = e.a === v ? e.b : e.a;
            if (ground.has(w) || !inIsland(w, S.island) || claimed.has(w) || portByNet.has(w) && w !== p.net) continue;
            const nd = best + Math.min(dcR2(e.blk), 1e9) + 1e-3;
            if (nd < (dist.get(w) ?? Infinity)) {
              dist.set(w, nd);
              prev.set(w, { v, e });
            }
          }
        }
        if (target === null) return null;
        const nodes = [target], es = [];
        for (let v = target; v !== p.net; ) {
          const pr = prev.get(v);
          es.unshift(pr.e);
          nodes.unshift(pr.v);
          v = pr.v;
        }
        nodes.forEach((v) => {
          if (!colSet.has(v)) claimed.add(v);
        });
        S.rails.push({ port: p, nodes, edges: es, attach: target, k: es.length });
      }
      const att = /* @__PURE__ */ new Set();
      for (const r of S.rails) {
        if (att.has(r.attach)) return null;
        att.add(r.attach);
      }
    }
    const inversions = (S) => {
      const ci = new Map(S.col.map((v, i) => [v, i]));
      const r = S.rails.map((x2) => [portRank(x2.port), ci.get(x2.attach)]);
      let n2 = 0;
      for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if ((r[i][0] - r[j][0]) * (r[i][1] - r[j][1]) < 0) n2++;
      return n2;
    };
    const flip = (S) => {
      S.col.reverse();
      S.colEdges.reverse();
    };
    {
      const L2 = sides[0];
      const n0 = inversions(L2);
      flip(L2);
      if (inversions(L2) >= n0) flip(L2);
      const R2 = sides[1];
      const cross2 = edges.filter((e) => !ground.has(e.a) && !ground.has(e.b) && (L2.col.includes(e.a) && R2.col.includes(e.b) || L2.col.includes(e.b) && R2.col.includes(e.a)));
      const level = () => {
        if (L2.col.length !== R2.col.length) return 0;
        const li = new Map(L2.col.map((v, i) => [v, i])), ri = new Map(R2.col.map((v, i) => [v, i]));
        return cross2.filter((e) => li.has(e.a) ? li.get(e.a) === ri.get(e.b) : li.get(e.b) === ri.get(e.a)).length;
      };
      const a0 = level(), i0 = inversions(R2);
      flip(R2);
      const a1 = level(), i1 = inversions(R2);
      if (a1 < a0 || a1 === a0 && i1 >= i0) flip(R2);
    }
    for (const S of sides) {
      S.ci = new Map(S.col.map((v, i) => [v, i]));
      S.rails.sort((a, b) => S.ci.get(a.attach) - S.ci.get(b.attach));
      S.rails.forEach((r, i) => {
        r.index = i;
      });
      S.M = Math.max(0, ...S.rails.map((r) => r.k));
      S.railOfAttach = new Map(S.rails.map((r) => [r.attach, r]));
    }
    const info = /* @__PURE__ */ new Map();
    for (const S of sides) {
      S.col.forEach((v, i) => info.set(v, { S, col: true, ci: i }));
      for (const r of S.rails) r.nodes.forEach((v, i) => {
        if (i < r.k) info.set(v, { S, rail: r, i });
      });
    }
    const railEdges = new Set(sides.flatMap((S) => S.rails.flatMap((r) => r.edges)));
    for (const S of sides) {
      S.stations = Array.from({ length: S.M }, () => ({ bpIn: [], tag: null, shunts: [], rungs: [], bpOut: [] }));
      S.zone = { bpEnd: [], shunts: [], verts: [] };
      S.bypass = [];
      S.colTags = /* @__PURE__ */ new Set();
    }
    const cross = [];
    const labelled = [];
    for (const e of edges) {
      if (chainAll.has(e) || railEdges.has(e)) continue;
      const ga = ground.has(e.a), gb = ground.has(e.b);
      if (ga && gb) {
        labelled.push({ e, a: e.a, b: e.b });
        continue;
      }
      if (ga || gb) {
        const v = ga ? e.b : e.a, inf = info.get(v);
        if (inf && inf.rail) inf.S.stations[inf.i].shunts.push({ e, v });
        else if (inf && inf.col) inf.S.zone.shunts.push({ e, v });
        else labelled.push({ e, a: v, b: ga ? e.a : e.b });
        continue;
      }
      const ia = info.get(e.a), ib = info.get(e.b);
      if (!ia || !ib) {
        labelled.push({ e, a: e.a, b: e.b });
        continue;
      }
      if (ia.S !== ib.S) {
        if (ia.col && ib.col) cross.push(ia.S.name === "left" ? { e, a: e.a, b: e.b } : { e, a: e.b, b: e.a });
        else labelled.push(ia.S.name === "left" ? { e, a: e.a, b: e.b } : { e, a: e.b, b: e.a });
        continue;
      }
      const S = ia.S;
      if (ia.rail && ib.rail) {
        if (ia.rail === ib.rail) {
          const [p, q] = ia.i < ib.i ? [ia, ib] : [ib, ia];
          S.bypass.push({ e, rail: ia.rail, i: p.i, j: q.i, from: p.i === ia.i ? e.a : e.b, to: p.i === ia.i ? e.b : e.a });
        } else if (ia.i === ib.i) {
          const [t2, b2] = ia.rail.index < ib.rail.index ? [e.a, e.b] : [e.b, e.a];
          S.stations[ia.i].rungs.push({ e, top: t2, bot: b2, rt: info.get(t2).rail, rb: info.get(b2).rail });
        } else labelled.push({ e, a: e.a, b: e.b });
        continue;
      }
      if (ia.rail || ib.rail) {
        const [rn, cn] = ia.rail ? [e.a, e.b] : [e.b, e.a];
        const ri = info.get(rn);
        if (S.railOfAttach.get(cn) === ri.rail) S.bypass.push({ e, rail: ri.rail, i: ri.i, j: ri.rail.k, from: rn, to: cn });
        else labelled.push({ e, a: rn, b: cn });
        continue;
      }
      const [t, b] = ia.ci < ib.ci ? [e.a, e.b] : [e.b, e.a];
      S.zone.verts.push({ e, top: t, bot: b });
    }
    const mH = (b) => measure(b, "h", "pos");
    const mV = (b) => measure(b, "v", "pos");
    const tagW = (name) => textW2(short(name), 11) + 12;
    const short = (n2) => String(n2).split(".").pop();
    for (const S of sides) {
      const mir = S.name === "left";
      S.segM = S.colEdges.map((e) => measure(orient2(e.blk, S.col[S.colEdges.indexOf(e)]), mir ? "vm" : "v", mir ? "neg" : "pos"));
      for (const r of S.rails) {
        r.above = 8;
        r.below = 8;
        r.edges.forEach((e) => {
          const m = mH(e.blk);
          r.above = Math.max(r.above, m.neg);
          r.below = Math.max(r.below, m.pos);
        });
      }
      S.stations.forEach((st) => {
        for (const sh of st.shunts) {
          const r = info.get(sh.v).rail;
          r.below = Math.max(r.below, mV(sh.e.blk).len + 8 + 16);
        }
      });
      for (const r of S.rails) {
        const list = S.bypass.filter((b) => b.rail === r).sort((a, b) => a.j - a.i - (b.j - b.i));
        const up = r.index === 0;
        const placed = [];
        for (const bp of list) {
          const m = mH(orient2(bp.e.blk, bp.from));
          bp.m = m;
          bp.up = up;
          let lim = up ? r.above : r.below;
          for (const q of placed) if (q.i < bp.j && bp.i < q.j || q.i === bp.i || q.j === bp.j) lim = Math.max(lim, q.ext);
          bp.off = up ? lim + 6 + m.pos : lim + 8 + m.neg;
          bp.ext = up ? bp.off + m.neg + 4 : bp.off + m.pos + 4;
          placed.push(bp);
          if (up) r.aboveB = Math.max(r.aboveB || 0, bp.ext);
          else r.belowB = Math.max(r.belowB || 0, bp.ext);
        }
        r.aboveAll = Math.max(r.above, r.aboveB || 0);
        r.belowAll = Math.max(r.below, r.belowB || 0);
      }
    }
    const sync = sides[0].col.length === sides[1].col.length;
    for (const S of sides) S.seg = S.segM.map((m) => m.len);
    if (sync) for (let i = 0; i < sides[0].seg.length; i++) {
      const v = Math.max(sides[0].seg[i], sides[1].seg[i]);
      sides[0].seg[i] = v;
      sides[1].seg[i] = v;
    }
    const cons = [];
    const yOfCol = (S) => {
      const y = [0];
      S.seg.forEach((s) => y.push(y[y.length - 1] + s));
      return y;
    };
    for (const S of sides) {
      for (let a = 0; a + 1 < S.rails.length; a++) {
        const r1 = S.rails[a], r2 = S.rails[a + 1];
        cons.push({ S, i: S.ci.get(r1.attach), j: S.ci.get(r2.attach), need: r1.belowAll + r2.aboveAll + 16 });
      }
      const railCi = S.rails.map((r) => S.ci.get(r.attach)).sort((a, b) => a - b);
      const firstInterval = (i, j) => {
        const mid = railCi.find((c) => c > i && c < j);
        return [i, mid ?? j];
      };
      S.stations.forEach((st) => {
        for (const rg of st.rungs) {
          const [i, j] = firstInterval(S.ci.get(rg.rt.attach), S.ci.get(rg.rb.attach));
          cons.push({ S, i, j, need: mV(rg.e.blk).len + 24 });
        }
      });
      for (const zv of S.zone.verts) {
        const [i, j] = firstInterval(S.ci.get(zv.top), S.ci.get(zv.bot));
        cons.push({ S, i, j, need: mV(zv.e.blk).len + 24 });
      }
    }
    const applyCons = () => {
      for (let pass = 0; pass < 4; pass++) {
        for (const c of cons) {
          if (c.j <= c.i) continue;
          let cur = 0;
          for (let k = c.i; k < c.j; k++) cur += c.S.seg[k];
          if (cur + 0.5 >= c.need) continue;
          const add = (c.need - cur) / (c.j - c.i);
          for (let k = c.i; k < c.j; k++) {
            c.S.seg[k] += add;
          }
          if (sync) {
            const O = c.S === sides[0] ? sides[1] : sides[0];
            for (let k = c.i; k < c.j; k++) O.seg[k] = Math.max(O.seg[k], c.S.seg[k]);
          }
        }
        if (sync) for (let k = 0; k < sides[0].seg.length; k++) {
          const v = Math.max(sides[0].seg[k], sides[1].seg[k]);
          sides[0].seg[k] = v;
          sides[1].seg[k] = v;
        }
      }
    };
    const gapItems = [];
    const matrixItems = [];
    for (const S of sides) S.y = yOfCol(S);
    const sameLevel = (c) => sync && sides[0].ci.get(c.a) === sides[1].ci.get(c.b);
    for (const c of cross) (sameLevel(c) ? gapItems : matrixItems).push(c);
    if (sync) {
      const byLevel = /* @__PURE__ */ new Map();
      for (const g of gapItems) {
        const i = sides[0].ci.get(g.a);
        g.m = mH(orient2(g.e.blk, g.a));
        byLevel.set(i, Math.max(byLevel.get(i) || 0, g.m.pos));
      }
      const neg = /* @__PURE__ */ new Map();
      for (const g of gapItems) {
        const i = sides[0].ci.get(g.a);
        neg.set(i, Math.max(neg.get(i) || 0, g.m.neg));
      }
      for (const [i, p] of byLevel) if (i + 1 < sides[0].col.length) cons.push({ S: sides[0], i, j: i + 1, need: p + (neg.get(i + 1) || 0) + 18 });
    }
    applyCons();
    for (const S of sides) S.y = yOfCol(S);
    if (!sync) {
      const hL = sides[0].y[sides[0].y.length - 1], hR = sides[1].y[sides[1].y.length - 1];
      const d = (hL - hR) / 2;
      if (d > 0) sides[1].y = sides[1].y.map((y) => y + d);
      else sides[0].y = sides[0].y.map((y) => y - d);
    }
    const Y = (S, v) => S.y[S.ci.get(v)];
    for (const S of sides) for (const r of S.rails) r.y = Y(S, r.attach);
    const markNets = /* @__PURE__ */ new Set();
    for (const it of [...labelled, ...matrixItems]) for (const v of [it.a, it.b]) if (!ground.has(v)) markNets.add(v);
    for (const v of markNets) {
      const inf = info.get(v);
      if (!inf) continue;
      if (inf.rail) inf.S.stations[inf.i].tag = { v, w: tagW(v) + 8 };
      else if (inf.col) inf.S.colTags.add(v);
    }
    for (const S of sides) {
      for (let k = 0; k < S.M; k++) {
        const st = S.stations[k];
        const slots = [];
        const bpIn = S.bypass.filter((b) => b.j === k && b.j < b.rail.k).sort((a, b) => a.j - a.i - (b.j - b.i));
        const bpOut = S.bypass.filter((b) => b.i === k).sort((a, b) => b.j - b.i - (a.j - a.i));
        for (const b of bpIn) slots.push({ kind: "bpEnd", bp: b, w: TERM_W });
        if (st.tag) slots.push({ kind: "tag", tag: st.tag, w: st.tag.w });
        for (const sh of st.shunts) {
          const m = mV(orient2(sh.e.blk, sh.v));
          slots.push({ kind: "shunt", it: sh, m, w: m.neg + m.pos + SLOT_PAD });
        }
        for (const rg of st.rungs) {
          const m = mV(orient2(rg.e.blk, rg.top));
          slots.push({ kind: "rung", it: rg, m, w: m.neg + m.pos + SLOT_PAD });
        }
        for (const b of bpOut) slots.push({ kind: "bpStart", bp: b, w: TERM_W });
        st.slots = slots;
        st.w = Math.max(ST_MIN, slots.reduce((s, x2) => s + x2.w, 0) + 8);
      }
      S.gw = Array.from({ length: S.M }, (_, k) => {
        let w = 28;
        for (const r of S.rails) if (k < r.k) w = Math.max(w, mH(r.edges[k].blk).len + 16);
        return w;
      });
      for (const bp of S.bypass) {
        const last = Math.min(bp.j, S.M) - 1;
        let g = bp.i, best = -1;
        for (let k = bp.i; k <= last; k++) if (S.gw[k] > best) {
          best = S.gw[k];
          g = k;
        }
        bp.gap = g;
        S.gw[g] = Math.max(S.gw[g], bp.m.len + 20);
      }
      const zs = [];
      for (const b of S.bypass.filter((x2) => x2.j === x2.rail.k).sort((a, b2) => a.j - a.i - (b2.j - b2.i))) zs.push({ kind: "bpEnd", bp: b, w: TERM_W });
      for (const sh of S.zone.shunts) {
        const m = mV(orient2(sh.e.blk, sh.v));
        zs.push({ kind: "shunt", it: sh, m, w: m.neg + m.pos + SLOT_PAD });
      }
      const zv = S.zone.verts.slice().sort((a, b) => S.ci.get(b.bot) - S.ci.get(b.top) - (S.ci.get(a.bot) - S.ci.get(a.top)));
      for (const it of zv) {
        const m = mV(orient2(it.e.blk, it.top));
        zs.push({ kind: "vert", it, m, w: m.neg + m.pos + SLOT_PAD });
      }
      S.zoneSlots = zs;
      S.zw = zs.reduce((s, x2) => s + x2.w, 0) + (zs.length ? 12 : 0);
      S.colOut = Math.max(12, ...S.segM.map((m) => S.name === "left" ? m.neg : m.pos));
      S.colIn = Math.max(8, ...S.segM.map((m) => S.name === "left" ? m.pos : m.neg));
      S.tagIn = Math.max(0, ...[...S.colTags].map((v) => tagW(v) + 14));
    }
    for (const g of gapItems) g.m = g.m || mH(orient2(g.e.blk, g.a));
    const gapLen = Math.max(40, ...gapItems.map((g) => g.m.len));
    const gapW = Math.max(sides[0].colIn, sides[0].tagIn) + Math.max(sides[1].colIn, sides[1].tagIn) + gapLen + 36;
    const L = sides[0], R = sides[1];
    let x = 0;
    L.xPort = x;
    x += PORT_LEAD;
    L.st = [];
    L.g = [];
    for (let k = 0; k < L.M; k++) {
      L.st.push([x, x + L.stations[k].w]);
      x += L.stations[k].w;
      L.g.push([x, x + L.gw[k]]);
      x += L.gw[k];
    }
    L.zoneX = [x, x + L.zw];
    x += L.zw;
    x += L.colOut + 8;
    L.colX = x;
    x += gapW;
    R.colX = x;
    x += R.colOut + 8;
    R.zoneX = [x, x + R.zw];
    x += R.zw;
    R.st = new Array(R.M);
    R.g = new Array(R.M);
    for (let k = R.M - 1; k >= 0; k--) {
      R.g[k] = [x, x + R.gw[k]];
      x += R.gw[k];
      R.st[k] = [x, x + R.stations[k].w];
      x += R.stations[k].w;
    }
    x += PORT_LEAD;
    R.xPort = x;
    const prims = [];
    const P2 = new Placer2(prims, measure, labels, circuit, o);
    const W = (x12, y12, x2, y2, net) => P2.wire(x12, y12, x2, y2, net);
    const gnd = (xx, yy) => {
      W(xx, yy, xx, yy + 8, "0");
      prims.push({ t: "gnd", x: xx, y: yy + 8 });
    };
    const portLabel = (p) => {
      const a = asyOf(p);
      return a && a.name && a.name !== p.name ? a.name : p.name;
    };
    const portSub = (p) => {
      const a = asyOf(p);
      return a && a.name && a.name !== p.name ? "Knoten " + p.name : null;
    };
    const sideRailYs = (S) => S.rails.map((r) => r.y);
    const bestInterval = (S, y12, y2) => {
      const cuts = sideRailYs(S).filter((y) => y > y12 + 0.5 && y < y2 - 0.5).sort((a, b) => a - b);
      const pts = [y12, ...cuts, y2];
      let bi = 0;
      for (let i = 1; i + 1 < pts.length; i++) if (pts[i + 1] - pts[i] > pts[bi + 1] - pts[bi]) bi = i;
      return [pts[bi], pts[bi + 1]];
    };
    const vElem = (S, xx, yTop, yBot, blk, topNet, botNet) => {
      const m = mV(blk);
      const [u0, u1] = bestInterval(S, yTop, yBot);
      const s = (u0 + u1) / 2 - m.len / 2;
      W(xx, yTop, xx, s, topNet);
      P2.place(blk, "v", "pos", s, xx);
      W(xx, s + m.len, xx, yBot, botNet);
    };
    for (const S of sides) {
      const left = S.name === "left";
      const toward = left ? 1 : -1;
      S.colEdges.forEach((e, i) => {
        const a = S.col[i];
        P2.span(orient2(e.blk, a), left ? "vm" : "v", left ? "neg" : "pos", S.y[i], S.y[i + 1], S.colX);
      });
      for (const r of S.rails) {
        const y = r.y;
        prims.push({ t: "port", x: S.xPort, y, side: S.name, name: portLabel(r.port), sub: portSub(r.port), net: r.port.net });
        if (r.k === 0) {
          W(S.xPort, y, S.colX, y, r.attach);
          continue;
        }
        for (let k = 0; k < r.k; k++) {
          const [g02, g12] = S.g[k];
          const [s0, s1] = S.st[k];
          const vNode = r.nodes[k];
          if (left) W(k === 0 ? S.xPort : s0, y, g02, y, vNode);
          else W(g12, y, k === 0 ? S.xPort : s1, y, vNode);
          const blk = orient2(r.edges[k].blk, left ? r.nodes[k] : r.nodes[k + 1]);
          P2.span(blk, "h", "pos", g02, g12, y);
        }
        const [g0, g1] = S.g[r.k - 1];
        if (left) W(g1, y, S.colX, y, r.attach);
        else W(S.colX, y, g0, y, r.attach);
      }
      const slotX = /* @__PURE__ */ new Map();
      const placeSlots = (slots, xa, xb, ownerY) => {
        let cur = left ? xa + 4 : xb - 4;
        for (const sl of slots) {
          const x02 = left ? cur : cur - sl.w;
          cur = left ? cur + sl.w : cur - sl.w;
          sl.x0 = x02;
          if (sl.kind === "bpEnd" || sl.kind === "bpStart") {
            const xx = x02 + sl.w / 2;
            const rec = slotX.get(sl.bp) || {};
            rec[sl.kind === "bpStart" ? "start" : "end"] = xx;
            slotX.set(sl.bp, rec);
          } else if (sl.kind === "tag") {
            prims.push({ t: "tag", place: "above", anchor: "start", x: x02 + 2, y: ownerY(sl), name: short(sl.tag.v), net: sl.tag.v });
          } else if (sl.kind === "shunt") {
            const xx = x02 + sl.m.neg + 4;
            const y02 = ownerY(sl);
            const blk = orient2(sl.it.e.blk, sl.it.v);
            P2.place(blk, "v", "pos", y02 + 6, xx);
            W(xx, y02, xx, y02 + 6, sl.it.v);
            const yEnd = y02 + 6 + sl.m.len;
            W(xx, yEnd, xx, yEnd + 2, blk.to);
            gnd(xx, yEnd + 2);
          } else if (sl.kind === "rung") {
            const xx = x02 + sl.m.neg + 4;
            const it = sl.it;
            vElem(S, xx, it.rt.y, it.rb.y, orient2(it.e.blk, it.top), it.top, it.bot);
          } else if (sl.kind === "vert") {
            const xx = x02 + sl.m.neg + 4;
            const it = sl.it;
            const yt = Y(S, it.top), yb = Y(S, it.bot);
            vElem(S, xx, yt, yb, orient2(it.e.blk, it.top), it.top, it.bot);
            for (const [v, yy] of [[it.top, yt], [it.bot, yb]]) if (!S.railOfAttach.has(v)) W(left ? xx : S.colX, yy, left ? S.colX : xx, yy, v);
          }
        }
      };
      for (let k = 0; k < S.M; k++) {
        const st = S.stations[k];
        const yOf = (sl) => {
          if (sl.kind === "tag") return info.get(sl.tag.v).rail.y;
          if (sl.kind === "shunt") return info.get(sl.it.v).rail.y;
          return 0;
        };
        placeSlots(st.slots, S.st[k][0], S.st[k][1], yOf);
      }
      placeSlots(S.zoneSlots, S.zoneX[0], S.zoneX[1], (sl) => sl.kind === "shunt" ? Y(S, sl.it.v) : 0);
      for (const bp of S.bypass) {
        const rec = slotX.get(bp);
        if (!rec || rec.start === void 0 || rec.end === void 0) continue;
        const y = bp.rail.y, yb = bp.up ? y - bp.off : y + bp.off;
        W(rec.start, y, rec.start, yb, bp.from);
        W(rec.end, y, rec.end, yb, bp.to);
        const [g0, g1] = S.g[bp.gap];
        const c = (g0 + g1) / 2;
        const u0 = c - bp.m.len / 2, u1 = c + bp.m.len / 2;
        const xs = [rec.start, rec.end];
        const xl = Math.min(...xs), xr = Math.max(...xs);
        const leftNet = rec.start < rec.end ? bp.from : bp.to;
        const rightNet = leftNet === bp.from ? bp.to : bp.from;
        W(xl, yb, u0, yb, leftNet);
        P2.place(orient2(bp.e.blk, leftNet), "h", "pos", u0, yb);
        W(u1, yb, xr, yb, rightNet);
      }
      for (const v of S.colTags) {
        const yy = Y(S, v);
        prims.push({ t: "tag", place: "above", anchor: left ? "start" : "end", x: left ? S.colX + 14 : S.colX - 14, y: yy, name: short(v), net: v });
        void toward;
      }
    }
    for (const g of gapItems) {
      const y = Y(L, g.a);
      P2.span(orient2(g.e.blk, g.a), "h", "pos", L.colX, R.colX, y);
    }
    let maxY = -Infinity, minX = Infinity, maxX = -Infinity;
    for (const pr of prims) {
      const b = primBox2(pr);
      if (!b) continue;
      maxY = Math.max(maxY, b.y + b.h);
      minX = Math.min(minX, b.x);
      maxX = Math.max(maxX, b.x + b.w);
    }
    let yCur = maxY + 44;
    const drawItem = (it, x02, y) => {
      const leftNet = it.a, rightNet = it.b;
      const blk = orient2(it.e.blk, leftNet);
      const m = mH(blk);
      const tl = tagW(leftNet), tr = ground.has(rightNet) ? 0 : tagW(rightNet);
      const xa = x02 + tl + 6;
      prims.push({ t: "tag", anchor: "end", x: xa, y, name: short(leftNet), net: leftNet });
      W(xa, y, xa + 10, y, leftNet);
      P2.place(blk, "h", "pos", xa + 10, y);
      const xb = xa + 10 + m.len + 10;
      W(xa + 10 + m.len, y, xb, y, rightNet);
      if (ground.has(rightNet)) {
        W(xb, y, xb, y + 6, rightNet);
        prims.push({ t: "gnd", x: xb, y: y + 6 });
      } else prims.push({ t: "tag", anchor: "start", x: xb, y, name: short(rightNet), net: rightNet });
      return { w: xb - x02 + tr + 6, neg: m.neg, pos: m.pos };
    };
    const itemW = (it) => {
      const m = mH(orient2(it.e.blk, it.a));
      return tagW(it.a) + 6 + 20 + m.len + (ground.has(it.b) ? 12 : tagW(it.b) + 6);
    };
    const section = (title, rows) => {
      if (!rows.length || !rows.some((r) => r.length)) return;
      prims.push({ t: "title", x: minX, y: yCur, text: title });
      yCur += 26;
      const cols = Math.max(...rows.map((r) => r.length));
      const cw = Math.max(...rows.flat().filter(Boolean).map(itemW)) + 28;
      for (const row of rows) {
        const ms = row.filter(Boolean).map((it) => mH(orient2(it.e.blk, it.a)));
        const neg = Math.max(10, ...ms.map((m) => m.neg)), pos = Math.max(10, ...ms.map((m) => m.pos));
        const y = yCur + neg;
        row.forEach((it, c) => {
          if (it) drawItem(it, minX + c * cw, y);
        });
        yCur = y + pos + 18;
        void cols;
      }
      yCur += 20;
    };
    if (matrixItems.length) {
      const rowsIdx = [...new Set(matrixItems.map((m) => L.ci.get(m.a)))].sort((a, b) => a - b);
      const colsIdx = [...new Set(matrixItems.map((m) => R.ci.get(m.b)))].sort((a, b) => a - b);
      const rows = rowsIdx.map((ri) => colsIdx.map((cj) => matrixItems.find((m) => L.ci.get(m.a) === ri && R.ci.get(m.b) === cj) || null));
      section("Wicklungskapazitäten über Kreuz · Zeile: Knoten links, Spalte: Knoten rechts, verbunden über Netzmarken", rows);
    }
    if (labelled.length) {
      const per = Math.max(1, Math.floor((maxX - minX) / Math.max(...labelled.map(itemW), 1)));
      const rows = [];
      for (let i = 0; i < labelled.length; i += per) rows.push(labelled.slice(i, i + per));
      section("Weitere Querglieder · über Netzmarken verbunden", rows);
    }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const pr of prims) {
      const b = primBox2(pr);
      if (!b) continue;
      x0 = Math.min(x0, b.x);
      x1 = Math.max(x1, b.x + b.w);
      y0 = Math.min(y0, b.y);
      y1 = Math.max(y1, b.y + b.h);
    }
    const pad = 24;
    const view = { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
    const post = postProcess2(prims);
    const nMain = matrixItems.length + labelled.length;
    warnings.push({ text: `Übertrager-Anordnung: Wicklungen „${tg.label.replace(/_$/, "")}“ senkrecht, ${gapItems.length} Wicklungskapazitäten zwischen den Säulen` + (nMain ? `, ${nMain} Glieder unten über Netzmarken` : ""), info: true });
    const pairs = [];
    const n = Math.min(L.rails.length, R.rails.length);
    for (let i = 0; i < n; i++) pairs.push({ left: L.rails[i].port.name, right: R.rails[i].port.name, path: [], side: false, bypasses: 0, items: 0 });
    return { prims, view, warnings, tanks, stats: post.stats, lines: pairs, arrange: "trafo" };
  }

  // src/core/layout.js
  var CW = 0.6;
  var LH = 14;
  var FS = { name: 11, value: 12, expr: 11 };
  var MIN_LEAF = 56;
  var LEAD = 11;
  var PAD = 12;
  var GAP = 10;
  var PORT_LEAD2 = 26;
  var ZONE_GAP = 14;
  var BYPASS_PAD = 14;
  var BODY = {
    R: [30, 6],
    L: [32, 5],
    C: [8, 10],
    D: [16, 8],
    V: [24, 12],
    I: [24, 12],
    E: [24, 12],
    G: [24, 12],
    F: [24, 12],
    H: [24, 12],
    B: [24, 12],
    X: [36, 9],
    T: [36, 9],
    O: [36, 9],
    S: [36, 9],
    W: [36, 9],
    pin: [0, 0],
    other: [36, 9]
  };
  var body = (t) => BODY[t] || BODY.other;
  var textW = (s, size) => Math.ceil(String(s).length * size * CW);
  function trunc(s, n = 26) {
    s = String(s ?? "");
    return s.length > n ? s.slice(0, n - 1) + "…" : s;
  }
  function labelLines(el, circuit, o) {
    if (el.type === "pin") return [];
    const lines = [];
    const name = [{ t: el.short, c: "name" }];
    if (el.couplingGroup !== void 0 && o.couplingTags !== false) {
      const g = circuit.couplingGroups[el.couplingGroup];
      name.push({ t: " " + g.label, c: "tag", g: el.couplingGroup });
    }
    lines.push({ spans: name, size: FS.name });
    if (o.values !== false) {
      let v = null;
      if (["R", "L", "C"].includes(el.type)) v = el.error && el.value === null ? "? " + el.unit : formatEng(el.value, el.unit, o.digits || 4);
      else if (el.type === "V" || el.type === "I") v = trunc(el.valueRaw || "");
      else if (el.type === "D") v = trunc(el.model || "");
      else if (el.type === "X") v = trunc(el.subckt || "");
      else if ("EGFHB".includes(el.type)) v = trunc((el.controlSource ? el.controlSource + " · " : "") + (el.valueRaw || ""));
      else if (el.type === "T" || el.type === "O") v = trunc(el.params.map((p) => p.name + "=" + p.raw).join(" ") || el.model || "");
      else v = trunc(el.model || el.valueRaw || "");
      if (v) lines.push({ spans: [{ t: v, c: el.error ? "err" : el.edited ? "edit" : "value" }], size: FS.value });
    }
    if (o.expr && el.isExpr && el.valueRaw) lines.push({ spans: [{ t: trunc(el.valueRaw, 30), c: "expr" }], size: FS.expr });
    if (el.disabled) lines.push({ spans: [{ t: "weggelassen", c: "err" }], size: FS.expr });
    if (o.values !== false && el.params && el.params.length && ["R", "L", "C"].includes(el.type)) {
      for (const p of el.params.slice(0, 3)) {
        const u = /^(rser|rpar|rs|rp|esr)$/i.test(p.name) ? "Ω" : /^(cpar|cp)$/i.test(p.name) ? "F" : /^(lser|ls|esl)$/i.test(p.name) ? "H" : "";
        lines.push({ spans: [{ t: trunc(p.name + "=" + (p.value !== null ? formatEng(p.value, u, 3).replace(" ", "") : p.raw), 22), c: "expr" }], size: FS.expr });
      }
    }
    for (const l of lines) l.w = textW(l.spans.map((s) => s.t).join(""), l.size);
    return lines;
  }
  function labelBox(lines) {
    return { w: lines.length ? Math.max(...lines.map((l) => l.w)) : 0, h: lines.length * LH };
  }
  var rev = (b) => {
    if (b.k === "leaf") return { ...b, from: b.to, to: b.from };
    if (b.k === "S") return { k: "S", parts: b.parts.slice().reverse().map(rev), from: b.to, to: b.from };
    return { k: "P", parts: b.parts.map(rev), from: b.to, to: b.from };
  };
  var orient = (b, from) => b.from === from ? b : rev(b);
  function dcR(b) {
    if (b._dc !== void 0) return b._dc;
    let r;
    if (b.k === "leaf") {
      const e = b.el;
      switch (e.type) {
        case "R":
          r = e.value === null ? 1 : Math.abs(e.value);
          break;
        case "L":
        case "V":
        case "E":
        case "H":
        case "T":
        case "pin":
        case "X":
        case "B":
        case "S":
        case "W":
          r = 0;
          break;
        case "C":
        case "I":
        case "G":
        case "F":
          r = Infinity;
          break;
        case "D":
          r = 1;
          break;
        default:
          r = 0;
      }
    } else if (b.k === "S") r = b.parts.reduce((s, p) => s + dcR(p), 0);
    else {
      const g = b.parts.reduce((s, p) => s + (dcR(p) === 0 ? Infinity : 1 / dcR(p)), 0);
      r = g === Infinity ? 0 : g === 0 ? Infinity : 1 / g;
    }
    b._dc = r;
    return r;
  }
  var conductive = (b) => dcR(b) < 1e6;
  function leaves(b, out = []) {
    if (b.k === "leaf") out.push(b);
    else b.parts.forEach((p) => leaves(p, out));
    return out;
  }
  function hasType(b, t) {
    return leaves(b).some((l) => l.el.type === t);
  }
  function rank(b) {
    const c = conductive(b);
    return [c ? hasType(b, "L") ? 0 : 1 : 2, leaves(b).length, leaves(b)[0].el._ord];
  }
  function makeP(parts, from, to) {
    const flat = [];
    for (const p of parts) {
      const q = orient(p, from);
      if (q.k === "P") flat.push(...q.parts);
      else flat.push(q);
    }
    flat.sort((a, b) => {
      const ra = rank(a), rb = rank(b);
      for (let i = 0; i < 3; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i];
      return 0;
    });
    return { k: "P", parts: flat, from, to };
  }
  function makeS(b1, b2) {
    const parts = [...b1.k === "S" ? b1.parts : [b1], ...b2.k === "S" ? b2.parts : [b2]];
    return { k: "S", parts, from: b1.from, to: b2.to };
  }
  function buildGraph(circuit) {
    const G = { verts: /* @__PURE__ */ new Map(), edges: /* @__PURE__ */ new Map(), uid: 0, shorted: [] };
    const addV = (id, kind = "int", extra = {}) => {
      if (!G.verts.has(id)) G.verts.set(id, { id, kind, edges: /* @__PURE__ */ new Set(), ...extra });
      return G.verts.get(id);
    };
    const addE = (a, b, blk) => {
      const id = "g" + G.uid++;
      const e = { id, a, b, blk };
      G.edges.set(id, e);
      G.verts.get(a).edges.add(id);
      G.verts.get(b).edges.add(id);
      return e;
    };
    G.addE = addE;
    G.delE = (e) => {
      G.edges.delete(e.id);
      G.verts.get(e.a)?.edges.delete(e.id);
      G.verts.get(e.b)?.edges.delete(e.id);
    };
    circuit.pins.forEach((p, i) => addV(p.net, p.net === "0" ? "ground" : "port", { port: i }));
    circuit.elements.forEach((el, i) => {
      el._ord = i;
    });
    for (const el of circuit.elements) {
      let two = null;
      const n = el.nodes;
      if ("RLCDVIBFHW".includes(el.type)) two = [n[0], n[1]];
      else if (el.type === "E" || el.type === "G" || el.type === "S") two = [n[0], n[1]];
      else if ((el.type === "T" || el.type === "O") && n.length === 4 && n[1] === n[3]) {
        two = [n[0], n[2]];
        el.refNet = n[1];
      } else if (el.type === "X" && n.length === 2) two = [n[0], n[1]];
      if (two && two[0] !== void 0 && two[1] !== void 0) {
        for (const x of two) addV(x, x === "0" ? "ground" : "int");
        if (two[0] === two[1]) {
          G.shorted.push(el);
          continue;
        }
        addE(two[0], two[1], { k: "leaf", el, from: two[0], to: two[1] });
      } else {
        const hid = "hub:" + el.id;
        addV(hid, "hub", { el });
        n.forEach((net, i) => {
          if (net === void 0) return;
          addV(net, net === "0" ? "ground" : "int");
          const pin = { type: "pin", id: el.id + ":" + i, short: String(i + 1), hub: el, pinIndex: i, nodes: [hid, net], _ord: el._ord };
          addE(hid, net, { k: "leaf", el: pin, from: hid, to: net });
        });
      }
    }
    return G;
  }
  function reduce(G, prot) {
    let changed = true;
    let guard = 0;
    while (changed && guard++ < 1e4) {
      changed = false;
      const byPair = /* @__PURE__ */ new Map();
      for (const e of G.edges.values()) {
        if (e.a === e.b) continue;
        const key = e.a < e.b ? e.a + "\0" + e.b : e.b + "\0" + e.a;
        if (!byPair.has(key)) byPair.set(key, []);
        byPair.get(key).push(e);
      }
      for (const list of byPair.values()) {
        if (list.length < 2) continue;
        const a = list[0].a, b = list[0].b;
        const blk = makeP(list.map((e) => e.blk), a, b);
        list.forEach((e) => G.delE(e));
        G.addE(a, b, blk);
        changed = true;
      }
      for (const v of [...G.verts.values()]) {
        if (prot.has(v.id) || v.kind !== "int" || v.edges.size !== 2) continue;
        const [e1, e2] = [...v.edges].map((id) => G.edges.get(id));
        const u = e1.a === v.id ? e1.b : e1.a;
        const w = e2.a === v.id ? e2.b : e2.a;
        if (u === v.id || w === v.id || u === w) continue;
        const blk = makeS(orient(e1.blk, u), orient(e2.blk, v.id));
        G.delE(e1);
        G.delE(e2);
        G.verts.delete(v.id);
        G.addE(u, w, blk);
        changed = true;
      }
    }
    for (const v of [...G.verts.values()]) if (!v.edges.size && v.kind === "int") G.verts.delete(v.id);
  }
  var other = (e, v) => e.a === v ? e.b : e.a;
  function incident(G, v) {
    return [...G.verts.get(v)?.edges || []].map((id) => G.edges.get(id));
  }
  function bfs(G, from, ok, edgeOk) {
    const prev = /* @__PURE__ */ new Map([[from, null]]);
    const dist = /* @__PURE__ */ new Map([[from, 0]]);
    const q = [from];
    while (q.length) {
      const v = q.shift();
      for (const e of incident(G, v)) {
        if (!edgeOk(e)) continue;
        const w = other(e, v);
        if (prev.has(w) || !ok(w)) continue;
        prev.set(w, v);
        dist.set(w, dist.get(v) + 1);
        q.push(w);
      }
    }
    return { prev, dist };
  }
  function pathTo(prev, to) {
    const p = [];
    for (let v = to; v !== null && v !== void 0; v = prev.get(v)) p.unshift(v);
    return p;
  }
  function findLines(circuit, G, asy) {
    const vOk = (id) => G.verts.has(id);
    const pins = circuit.pins.map((p, i) => ({ i, net: p.net, name: p.name, asy: asy && asy.pins.length === circuit.pins.length ? asy.pins[i] : null })).filter((p) => vOk(p.net) && p.net !== "0");
    const dcEdge = (e) => conductive(e.blk);
    const notGround = (v) => G.verts.get(v)?.kind !== "ground";
    const lines = [];
    const taps = [];
    const compOf = /* @__PURE__ */ new Map();
    let ci = 0;
    for (const p of pins) {
      if (compOf.has(p.net)) continue;
      const { prev } = bfs(G, p.net, notGround, dcEdge);
      for (const v of prev.keys()) compOf.set(v, ci);
      ci++;
    }
    const reach = (a, b) => bfs(G, a, notGround, () => true).prev.has(b);
    if (pins.length && pins.every((p) => p.asy) && pins.some((p) => p.asy.side === "left") && pins.some((p) => p.asy.side === "right")) {
      const L = pins.filter((p) => p.asy.side === "left").sort((a, b) => a.asy.y - b.asy.y);
      const R = pins.filter((p) => p.asy.side === "right").sort((a, b) => a.asy.y - b.asy.y);
      pins.filter((p) => p.asy.side === "top" || p.asy.side === "bottom").forEach((p) => taps.push(p));
      const used = /* @__PURE__ */ new Set();
      for (const l of L) {
        let r = R.find((x) => !used.has(x) && compOf.get(x.net) === compOf.get(l.net));
        if (!r) r = R.find((x) => !used.has(x) && reach(l.net, x.net) && !L.some((l2) => l2 !== l && compOf.get(l2.net) === compOf.get(x.net)));
        if (r) used.add(r);
        lines.push({ left: l, right: r || null });
      }
      for (const r of R) if (!used.has(r)) lines.push({ left: null, right: r });
    } else if (pins.length) {
      const groups = /* @__PURE__ */ new Map();
      for (const p of pins) {
        const c = compOf.get(p.net);
        if (!groups.has(c)) groups.set(c, []);
        groups.get(c).push(p);
      }
      const singles = [];
      for (const g of groups.values()) {
        if (g.length === 1) {
          singles.push(g[0]);
          continue;
        }
        let best = null;
        for (let a = 0; a < g.length; a++) {
          const { dist } = bfs(G, g[a].net, notGround, dcEdge);
          for (let b = a + 1; b < g.length; b++) {
            const d = dist.get(g[b].net) ?? -1;
            if (!best || d > best.d) best = { a: g[a], b: g[b], d };
          }
        }
        lines.push({ left: best.a, right: best.b });
        g.filter((p) => p !== best.a && p !== best.b).forEach((p) => taps.push(p));
      }
      const used = /* @__PURE__ */ new Set();
      for (const s of singles) {
        if (used.has(s)) continue;
        used.add(s);
        const partner = singles.find((t) => !used.has(t) && reach(s.net, t.net));
        if (partner) {
          used.add(partner);
          lines.push({ left: s, right: partner });
        } else lines.push({ left: s, right: null });
      }
      lines.sort((a, b) => Math.min(a.left?.i ?? 99, a.right?.i ?? 99) - Math.min(b.left?.i ?? 99, b.right?.i ?? 99));
    }
    return { lines, taps };
  }
  var Cols = class {
    constructor() {
      this.parent = [];
      this.cons = [];
    }
    add() {
      this.parent.push(this.parent.length);
      return this.parent.length - 1;
    }
    find(i) {
      while (this.parent[i] !== i) {
        this.parent[i] = this.parent[this.parent[i]];
        i = this.parent[i];
      }
      return i;
    }
    merge(a, b) {
      a = this.find(a);
      b = this.find(b);
      if (a !== b) this.parent[b] = a;
    }
    ge(a, b, w) {
      this.cons.push([a, b, w]);
    }
    // x_b - x_a ≥ w
    solve() {
      const n = this.parent.length;
      const C = this.cons.map(([a, b, w]) => [this.find(a), this.find(b), w]);
      for (const [a, b, w] of C) if (a === b && w > 0) return null;
      const asap = new Float64Array(n);
      let it = 0, changed = true;
      while (changed) {
        changed = false;
        for (const [a, b, w] of C) if (asap[a] + w > asap[b] + 1e-9) {
          asap[b] = asap[a] + w;
          changed = true;
        }
        if (++it > n + 5) return null;
      }
      let W = 0;
      for (let i = 0; i < n; i++) if (this.find(i) === i) W = Math.max(W, asap[i]);
      const alap = new Float64Array(n).fill(W);
      it = 0;
      changed = true;
      while (changed) {
        changed = false;
        for (const [a, b, w] of C) if (alap[b] - w < alap[a] - 1e-9) {
          alap[a] = alap[b] - w;
          changed = true;
        }
        if (++it > n + 5) return null;
      }
      const x = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const r = this.find(i);
        x[i] = Math.round((asap[r] + alap[r]) / 2);
      }
      for (let k = 0; k < 3; k++) for (const [a, b, w] of this.cons) {
        const ra = this.find(a), rb = this.find(b);
        if (x[rb] - x[ra] < w) {
          const d = w - (x[rb] - x[ra]);
          for (let i = 0; i < n; i++) if (this.find(i) === rb) x[i] += d;
        }
      }
      const min = Math.min(...x);
      for (let i = 0; i < n; i++) x[i] -= min;
      return { x, W };
    }
  };
  function layoutCircuit(circuit, opts = {}) {
    const o = { values: true, expr: false, nodes: false, digits: 4, asy: null, ...opts };
    const warnings = [];
    const G = buildGraph(circuit);
    const prot = /* @__PURE__ */ new Set();
    for (const v of G.verts.values()) if (v.kind !== "int") prot.add(v.id);
    if (circuit.isTop) {
      for (const el of circuit.elements) if (el.type === "V" || el.type === "I") el.nodes.forEach((n2) => {
        if (n2 !== "0") prot.add(n2);
      });
      for (const v of G.verts.values()) if (v.kind === "int" && !/^(n\d+|net\d*|\$?n_?\d+)$/i.test(v.id)) prot.add(v.id);
    }
    reduce(G, prot);
    for (const el of G.shorted) warnings.push({ text: `${el.short}: beide Anschlüsse am selben Knoten (${el.nodes[0]}), nicht gezeichnet`, el: el.id });
    const tanks = findTanks(G);
    const tankOf = /* @__PURE__ */ new Map();
    for (const t of tanks) if (!tankOf.has(t.label)) tankOf.set(t.label, t);
    const labels = /* @__PURE__ */ new Map();
    for (const el of circuit.elements) {
      const lines2 = labelLines(el, circuit, o);
      const t = o.resonances && tankOf.get(el.id);
      if (t && Number.isFinite(t.f0)) {
        const txt = (t.kind === "P" ? "f₀∥ " : "f₀ ") + formatEng(t.f0, "Hz", 3);
        lines2.push({ spans: [{ t: txt, c: "res" }], size: FS.expr, w: textW(txt, FS.expr) });
      }
      labels.set(el.id, lines2);
    }
    const lab = (el) => labelBox(labels.get(el.id) || []);
    const mcache = /* @__PURE__ */ new Map();
    function measure(b, orientation, dir) {
      const key = orientation + dir;
      let c = mcache.get(b);
      if (!c) {
        c = {};
        mcache.set(b, c);
      }
      if (c[key]) return c[key];
      let m;
      if (b.k === "leaf") {
        const el = b.el;
        if (el.type === "pin") m = { len: 28, neg: 2, pos: 12 };
        else {
          const [bl, half] = body(el.type);
          const lb = lab(el);
          const coupled = el.type === "L" && el.couplingGroup !== void 0;
          const negX = half + 3 + (coupled ? 6 : 0);
          if (orientation === "h") m = { len: Math.max(MIN_LEAF, bl + 2 * LEAD, lb.w + 12), neg: Math.max(negX, 8), pos: Math.max(half, 6) + 4 + lb.h };
          else if (orientation === "vm") m = { len: Math.max(MIN_LEAF, bl + 2 * LEAD, lb.h + 10), neg: Math.max(half, 6) + 6 + lb.w, pos: Math.max(negX, 8) };
          else m = { len: Math.max(MIN_LEAF, bl + 2 * LEAD, lb.h + 10), neg: Math.max(negX, 8), pos: Math.max(half, 6) + 6 + lb.w };
        }
      } else if (b.k === "S") {
        const ks = b.parts.map((p) => measure(p, orientation, dir));
        m = { len: ks.reduce((s, k) => s + k.len, 0), neg: Math.max(...ks.map((k) => k.neg)), pos: Math.max(...ks.map((k) => k.pos)), ks };
      } else {
        const ks = b.parts.map((p) => measure(p, orientation, dir));
        const offs = [0];
        for (let i = 1; i < ks.length; i++) {
          offs.push(dir === "neg" ? offs[i - 1] - ks[i - 1].neg - GAP - ks[i].pos : offs[i - 1] + ks[i - 1].pos + GAP + ks[i].neg);
        }
        const last = ks.length - 1;
        const len = Math.max(...ks.map((k) => k.len)) + 2 * PAD;
        void last;
        m = { len, neg: Math.max(...ks.map((k, i) => k.neg - offs[i])), pos: Math.max(...ks.map((k, i) => offs[i] + k.pos)), ks, offs };
      }
      c[key] = m;
      return m;
    }
    if (o.arrange !== "general") {
      const T = trafoLayout({ circuit, G, measure, Placer, orient, leaves, dcR, labels, o, postProcess, primBox, warnings, tanks, textW, body });
      if (T) return T;
      if (o.arrange === "trafo") warnings.push({ text: "Übertrager-Anordnung nicht möglich (keine zwei galvanisch getrennten Seiten mit gekoppelten Wicklungen erkannt), allgemeine Anordnung verwendet" });
    }
    const { lines: lineDefs, taps } = findLines(circuit, G, o.asy);
    const tapSet = new Set(taps.map((t) => t.net));
    const onLine = /* @__PURE__ */ new Map();
    const lines = [];
    const notGround = (v) => G.verts.get(v)?.kind !== "ground";
    const isFree = (v) => G.verts.has(v) && !onLine.has(v) && G.verts.get(v).kind === "int";
    const portNets = new Set(circuit.pins.map((p) => p.net));
    const dcEdge = (e) => conductive(e.blk);
    function claim(path, li) {
      path.forEach((v, pos) => onLine.set(v, { line: li, pos }));
    }
    function makeLine(def) {
      const li = lines.length;
      const start = def.left ? def.left.net : null;
      const end = def.right ? def.right.net : null;
      let path = null;
      const okFor = (target) => (v) => notGround(v) && !onLine.has(v) && (v === target || v === start || !portNets.has(v) || tapSet.has(v)) && G.verts.get(v).kind !== "hub";
      if (start && end) {
        for (const eOk of [dcEdge, () => true]) {
          const { prev } = bfs(G, start, okFor(end), eOk);
          if (prev.has(end)) {
            path = pathTo(prev, end);
            break;
          }
        }
        if (!path) path = [start];
      } else {
        const s = start || end;
        const { prev, dist } = bfs(G, s, okFor(null), dcEdge);
        let far = s, best = 0;
        for (const [v, d] of dist) if (d > best && !portNets.has(v)) {
          best = d;
          far = v;
        }
        path = pathTo(prev, far);
        if (!start) path.reverse();
      }
      const L = { index: li, def, path, left: def.left, right: start && end && path[path.length - 1] === end ? def.right : start ? null : def.right, synthetic: false };
      if (start && end && path[path.length - 1] !== end) {
        warnings.push({ text: `Port ${def.right.name} ist nicht mit Port ${def.left.name} verbunden` });
        L.orphan = def.right;
      }
      lines.push(L);
      claim(path, li);
      return L;
    }
    for (const d of lineDefs) makeLine(d);
    for (const def of lines.filter((l) => l.orphan).map((l) => l.orphan)) {
      if (!onLine.has(def.net)) makeLine({ left: null, right: def });
    }
    if (!lines.length) {
      const srcNodes = circuit.elements.filter((e) => e.type === "V" || e.type === "I").map((e) => e.nodes.find((n2) => n2 !== "0")).filter((n2) => n2 && G.verts.has(n2));
      for (const s of srcNodes) {
        if (onLine.has(s)) continue;
        const { prev, dist } = bfs(G, s, (v) => notGround(v) && !onLine.has(v) && G.verts.get(v).kind !== "hub", () => true);
        let far = s, best = 0;
        for (const [v, d] of dist) if (d > best) {
          best = d;
          far = v;
        }
        const path = pathTo(prev, far);
        lines.push({ index: lines.length, def: {}, path, left: { net: s, name: s, i: -1, plain: true }, right: far !== s ? { net: far, name: far, i: -1, plain: true } : null, synthetic: true });
        claim(path, lines.length - 1);
      }
      if (!lines.length) {
        let best = null;
        for (const v of G.verts.values()) {
          if (v.kind !== "int") continue;
          const { prev, dist } = bfs(G, v.id, (w) => notGround(w) && G.verts.get(w).kind !== "hub", () => true);
          for (const [w, d] of dist) if (!best || d > best.d) best = { d, path: pathTo(prev, w) };
        }
        if (best) {
          const p = best.path;
          lines.push({ index: 0, def: {}, path: p, left: { net: p[0], name: p[0], i: -1, plain: true }, right: p.length > 1 ? { net: p[p.length - 1], name: p[p.length - 1], i: -1, plain: true } : null, synthetic: true });
          claim(p, 0);
        }
      }
    }
    function detours(eOk, maxDepth = 4) {
      let any = true;
      while (any) {
        any = false;
        for (const L of lines) {
          for (let i = 0; i < L.path.length - 1; i++) {
            const a = L.path[i], b = L.path[i + 1];
            const prev = /* @__PURE__ */ new Map([[a, null]]);
            const depth = /* @__PURE__ */ new Map([[a, 0]]);
            const q = [a];
            let hit = null;
            while (q.length && !hit) {
              const v = q.shift();
              if (depth.get(v) >= maxDepth) continue;
              for (const e of incident(G, v)) {
                if (!eOk(e)) continue;
                const w = other(e, v);
                if (w === b && v !== a) {
                  hit = v;
                  break;
                }
                if (prev.has(w) || !isFree(w)) continue;
                prev.set(w, v);
                depth.set(w, depth.get(v) + 1);
                q.push(w);
              }
            }
            if (hit) {
              const ins = pathTo(prev, hit).slice(1);
              L.path.splice(i + 1, 0, ...ins);
              claim(L.path, L.index);
              any = true;
              break;
            }
          }
        }
      }
    }
    detours(dcEdge);
    detours(() => true);
    const dangling = (v) => {
      if (v.edges.size !== 1 || !(v.kind === "int" || v.kind === "port")) return false;
      const nb = G.verts.get(other(G.edges.get([...v.edges][0]), v.id));
      return nb && nb.kind !== "ground" && (onLine.has(nb.id) || nb.edges.size > 1);
    };
    const sideVerts = [...G.verts.values()].filter((v) => !onLine.has(v.id) && v.kind !== "ground" && v.edges.size && !dangling(v));
    const sideSet = new Set(sideVerts.map((v) => v.id));
    while (sideSet.size) {
      const s = [...sideSet][0];
      const { prev, dist } = bfs(G, s, (v) => sideSet.has(v), () => true);
      let far = s, best = -1;
      for (const [v, d] of dist) if (d > best) {
        best = d;
        far = v;
      }
      const { prev: p2, dist: d2 } = bfs(G, far, (v) => sideSet.has(v), () => true);
      let far2 = far;
      best = -1;
      for (const [v, d] of d2) if (d > best) {
        best = d;
        far2 = v;
      }
      const path = pathTo(p2, far2);
      void prev;
      void dist;
      const L = { index: lines.length, def: {}, path, left: null, right: null, synthetic: true, side: true };
      lines.push(L);
      claim(path, L.index);
      path.forEach((v) => sideSet.delete(v));
      detours(() => true);
      for (const v of d2.keys()) if (sideSet.has(v)) {
        L.path.push(v);
        L.gapsAfter = L.gapsAfter || /* @__PURE__ */ new Set();
        L.gapsAfter.add(L.path.length - 2);
        sideSet.delete(v);
        claim(L.path, L.index);
      }
    }
    for (const L of lines) {
      L.stations = L.path.map((v, i) => ({ v, i, line: L.index, items: [], above: [] }));
      L.blocks = [];
      L.bypasses = [];
      for (let i = 1; i < L.path.length; i++) {
        const a = L.path[i - 1], b = L.path[i];
        if (L.gapsAfter && L.gapsAfter.has(i - 1)) {
          L.blocks.push(null);
          continue;
        }
        const e = incident(G, a).find((x) => other(x, a) === b && !x._used);
        if (e) {
          e._used = true;
          L.blocks.push(orient(e.blk, a));
        } else L.blocks.push(null);
      }
    }
    const n = lines.length;
    const tapNets = tapSet;
    for (const L of lines) for (const st of L.stations) {
      if (!tapNets.has(st.v)) continue;
      const tap = taps.find((t) => t.net === st.v);
      st.items.push({ kind: "tap", blk: null, from: { line: L.index, pos: st.i }, far: st.v, tap });
    }
    for (const e of G.edges.values()) {
      if (e._used) continue;
      const A = onLine.get(e.a), B = onLine.get(e.b);
      if (A && B && A.line === B.line) {
        const [s, t] = A.pos < B.pos ? [A, B] : [B, A];
        const L = lines[A.line];
        L.bypasses.push({ i: s.pos, j: t.pos, blk: orient(e.blk, L.path[s.pos]) });
      } else if (A && B) {
        const [up, dn] = A.line < B.line ? [A, B] : [B, A];
        const blk = orient(e.blk, lines[up.line].path[up.pos]);
        const item = { kind: "bridge", blk, from: up, to: dn };
        lines[up.line].stations[up.pos].items.push(item);
        lines[dn.line].stations[dn.pos].above.push(item);
      } else if (A || B) {
        const S = A || B;
        const far = A ? e.b : e.a;
        const blk = orient(e.blk, lines[S.line].path[S.pos]);
        const fv = G.verts.get(far);
        let kind = "open";
        if (fv.kind === "ground") kind = "shunt";
        else if (tapNets.has(far) || fv.kind === "port") kind = "tap";
        const tap = taps.find((t) => t.net === far) || circuit.pins.find((p) => p.net === far);
        lines[S.line].stations[S.pos].items.push({ kind, blk, from: S, far, tap });
      } else {
        warnings.push({ text: "Verbindung nicht platziert: " + leaves(e.blk).map((l) => l.el.short).join(", ") });
      }
    }
    for (const L of lines) for (const st of L.stations) for (const it of st.items) if (it.kind === "bridge") it.straight = false;
    const cols = new Cols();
    const LEFT = cols.add();
    const RIGHT = cols.add();
    const dirOf = (L) => n > 1 && L.index === 0 && !L.side ? "neg" : "pos";
    const vItem = (it) => {
      const m = it.blk ? measure(it.blk, "v", "pos") : { len: 0, neg: 0, pos: 0 };
      let extraW = 0;
      if (it.kind === "shunt") extraW = 10;
      if (it.kind === "tap") extraW = textW(portLabel(it.tap || { name: it.far }), 11) / 2 + 6;
      return { left: Math.max(m.neg, extraW), right: Math.max(m.pos, extraW), len: m.len };
    };
    function buildCols(estimate) {
      cols.parent.length = 2;
      cols.parent[0] = 0;
      cols.parent[1] = 1;
      cols.cons.length = 0;
      for (const L of lines) for (const st of L.stations) for (const it of st.items) {
        delete it.col;
        delete it.colTop;
        delete it.colBot;
      }
      for (const L of lines) {
        for (const st of L.stations) {
          const ownDown = st.items.slice();
          const rightward = (it) => estimate && it.kind === "bridge" && !it.straight && estX(it.to) >= estX(it.from);
          ownDown.sort((a, b) => keyOf(a, rightward) - keyOf(b, rightward) || (a.to?.pos ?? 0) - (b.to?.pos ?? 0));
          const above = st.above.slice().sort((a, b) => a.from.pos - b.from.pos);
          const aboveSorted = [
            ...above.filter((it) => !it.straight && estimate && estX(it.from) < estX(it.to)),
            ...above.filter((it) => it.straight),
            ...above.filter((it) => !it.straight && !(estimate && estX(it.from) < estX(it.to)))
          ];
          st.slots = [];
          for (const it of aboveSorted) st.slots.push({ it, end: "bottom", zone: "up" });
          for (const it of ownDown) st.slots.push({ it, end: "top", zone: "down" });
          if (!st.slots.length) st.slots.push({ it: null, zone: null });
          for (const sl of st.slots) {
            if (sl.it && sl.it.kind === "bridge" && sl.it.straight) {
              if (sl.it.col === void 0) sl.it.col = cols.add();
              sl.col = sl.it.col;
            } else if (sl.it && sl.it.kind === "bridge") {
              if (sl.end === "top") {
                sl.it.colTop = cols.add();
                sl.col = sl.it.colTop;
              } else {
                sl.it.colBot = cols.add();
                sl.col = sl.it.colBot;
              }
            } else {
              sl.col = cols.add();
              if (sl.it) sl.it.col = sl.col;
            }
          }
          for (let k = 1; k < st.slots.length; k++) {
            const a = st.slots[k - 1], b = st.slots[k];
            let w = 18;
            if (a.zone && a.zone === b.zone) w = Math.max(w, sideExt(a.it).right + sideExt(b.it).left + 14);
            cols.ge(a.col, b.col, w);
          }
          st.first = st.slots[0].col;
          st.last = st.slots[st.slots.length - 1].col;
        }
        const S = L.stations;
        for (let i = 1; i < S.length; i++) {
          const b = L.blocks[i - 1];
          const w = b ? measure(b, "h", dirOf(L)).len : 40;
          cols.ge(S[i - 1].last, S[i].first, w);
        }
        if (L.left && !L.left.plain) cols.ge(LEFT, S[0].first, PORT_LEAD2 + 8);
        else cols.ge(LEFT, S[0].first, L.left?.plain ? 30 : 0);
        if (L.right && !L.right.plain) cols.ge(S[S.length - 1].last, RIGHT, PORT_LEAD2 + 8);
        else cols.ge(S[S.length - 1].last, RIGHT, 0);
        for (const bp of L.bypasses) {
          const m = measure(bp.blk, "h", dirOf(L));
          cols.ge(S[bp.i].last, S[bp.j].first, m.len + 2 * BYPASS_PAD);
        }
      }
      for (const L of lines) for (const st of L.stations) for (const it of st.items) {
        if (!estimate || it.kind !== "bridge" || it.straight || it.vjog) continue;
        const m = measure(it.blk, "h", "pos");
        if (estimate && estX(it.to) < estX(it.from)) cols.ge(it.colBot, it.colTop, m.len + 2 * BYPASS_PAD);
        else cols.ge(it.colTop, it.colBot, m.len + 2 * BYPASS_PAD);
      }
    }
    function keyOf(it, rightward) {
      if (it.kind === "bridge" && !it.straight) return rightward(it) ? 4 : 0;
      if (it.kind === "bridge") return 1;
      return 2;
    }
    function sideExt(it) {
      if (!it) return { left: 0, right: 0 };
      if (it.kind === "bridge" && !it.straight && !it.vjog) return { left: 6, right: 6 };
      return vItem(it);
    }
    let est = null;
    const estX = (ref) => {
      const st = lines[ref.line].stations[ref.pos];
      return st.estX ?? ref.pos;
    };
    buildCols(false);
    let sol = cols.solve();
    est = sol ? Array.from(sol.x) : null;
    if (est) for (const L of lines) for (const st of L.stations) {
      st.estX = est[st.first];
      st.estXl = est[st.last];
    }
    let sol2 = null;
    buildCols(true);
    const base2 = cols.solve();
    const W0 = base2 ? base2.W : sol ? sol.W : 0;
    if (est) {
      const st = (ref) => lines[ref.line].stations[ref.pos];
      const cand = [];
      for (let li = 0; li < n; li++) cand.push(...lines[li].stations.flatMap((x) => x.items).filter((it) => it.kind === "bridge" && it.to.line === li + 1));
      cand.sort((a, b) => Math.abs(st(a.from).estX - st(a.to).estX) - Math.abs(st(b.from).estX - st(b.to).estX) || a.from.pos - b.from.pos);
      const ok = [];
      const compatible = (b) => ok.every((a) => a.from.line !== b.from.line || (a.from.pos < b.from.pos ? a.to.pos <= b.to.pos : a.from.pos > b.from.pos ? a.to.pos >= b.to.pos : true));
      let best = null;
      for (const b of cand) {
        if (!compatible(b)) continue;
        b.straight = true;
        buildCols(true);
        const t = cols.solve();
        if (t && t.W <= Math.max(W0 + 60, W0 * 1.12, (best ? best.W : 0) + 40)) {
          ok.push(b);
          best = t;
        } else b.straight = false;
      }
      buildCols(true);
      sol2 = cols.solve();
    } else {
      buildCols(true);
      sol2 = cols.solve();
    }
    if (!sol2) {
      warnings.push({ text: "Spaltenlage widersprüchlich, alle Brücken werden geknickt gezeichnet" });
      for (const L of lines) for (const st of L.stations) for (const it of st.items) if (it.kind === "bridge") it.straight = false;
      buildCols(true);
      sol2 = cols.solve();
    }
    sol = sol2 || sol;
    const extra = [];
    function separateZones() {
      for (let iter = 0; iter < 12; iter++) {
        const x = sol.x;
        let added = 0;
        for (let li = 0; li < n; li++) {
          const zone = [];
          for (const st of lines[li].stations) for (const sl of st.slots) {
            if (!sl.it || sl.zone !== "down") continue;
            const it = sl.it;
            if (it.kind === "bridge" && !it.straight) {
              if (sl.col !== it.colTop) continue;
              zone.push({ col: it.colTop, l: 6, r: 6 });
              if (it.vjog) {
                const e = vItem(it);
                zone.push({ col: it.colBot, l: e.left, r: e.right });
              } else zone.push({ col: it.colBot, l: 6, r: 6 });
            } else {
              const e = vItem(it);
              zone.push({ col: sl.col, l: e.left, r: e.right });
            }
          }
          zone.sort((a, b) => x[a.col] - x[b.col]);
          for (let k = 1; k < zone.length; k++) {
            const a = zone[k - 1], b = zone[k];
            if (cols.find(a.col) === cols.find(b.col)) continue;
            const need = a.r + b.l + 14;
            if (x[b.col] - x[a.col] < need - 0.5) {
              extra.push([a.col, b.col, need]);
              added++;
            }
          }
        }
        if (!added) break;
        buildCols(true);
        for (const c of extra) cols.ge(...c);
        const s2 = cols.solve();
        if (!s2) break;
        sol = s2;
      }
    }
    separateZones();
    for (let round = 0; round < 3; round++) {
      let changed = false;
      for (const L of lines) {
        const obstAll = [];
        for (const st of L.stations) for (const it of st.items) {
          if (it.kind === "bridge" && !it.straight) obstAll.push(sol.x[it.colTop], sol.x[it.colBot]);
          else obstAll.push(sol.x[it.col]);
        }
        for (const st of L.stations) for (const it of st.items) {
          if (it.kind !== "bridge" || it.straight || it.vjog) continue;
          const xt = sol.x[it.colTop], xb = sol.x[it.colBot];
          const [a, b] = xt <= xb ? [xt, xb] : [xb, xt];
          const len = measure(it.blk, "h", "pos").len;
          const obst = obstAll.filter((c) => c !== xt && c !== xb && c > a && c < b);
          if (b - a - 16 < len || slideFreeX(a + 8, b - 8, len, obst) === null) {
            it.vjog = true;
            changed = true;
          }
        }
      }
      if (!changed) break;
      extra.length = 0;
      buildCols(true);
      const s3 = cols.solve();
      if (s3) sol = s3;
      separateZones();
    }
    function slideFreeX(a, b, len, obst) {
      const mid = (a + b - len) / 2;
      const free = (u) => obst.every((c) => c < u - 10 || c > u + len + 10);
      if (free(mid)) return mid;
      for (let d = 2; d <= b - a; d += 2) for (const u of [mid - d, mid + d]) if (u >= a && u + len <= b && free(u)) return u;
      return null;
    }
    const X = (c) => sol.x[c];
    const prims = [];
    const marginX = 70 + Math.max(0, ...circuit.pins.map((p) => textW(p.name, 12)));
    const xs = (c) => X(c) + marginX;
    for (const L of lines) {
      const dir = dirOf(L);
      const ms = L.blocks.map((b) => b ? measure(b, "h", dir) : { len: 0, neg: 0, pos: 0 });
      for (const bp of L.bypasses) {
        const inner = L.stations.slice(bp.i + 1, bp.j);
        const downBusy = inner.some((st) => st.items.length);
        const upBusy = inner.some((st) => st.above.length);
        bp.side = dir;
        if (dir === "pos" && downBusy && !upBusy) bp.side = "neg";
        if (dir === "neg" && upBusy && !downBusy) bp.side = "pos";
      }
      const placed = [];
      L.bypasses.sort((a, b) => a.j - a.i - (b.j - b.i));
      for (const bp of L.bypasses) {
        const sd = bp.side;
        let base3 = 0;
        for (let k = bp.i; k < bp.j; k++) base3 = Math.max(base3, (sd === "neg" ? ms[k]?.neg : ms[k]?.pos) || 0);
        for (const q of placed) if (q.side === sd && q.i < bp.j && bp.i < q.j) base3 = Math.max(base3, q.outer);
        const bm = measure(bp.blk, "h", sd);
        bp.level = base3 + 14 + (sd === "neg" ? bm.pos : bm.neg);
        bp.outer = bp.level + (sd === "neg" ? bm.neg : bm.pos);
        placed.push(bp);
      }
      L.up = Math.max(14, ...ms.map((m) => m.neg), ...L.bypasses.filter((b) => b.side === "neg").map((b) => b.outer));
      L.down = Math.max(14, ...ms.map((m) => m.pos), ...L.bypasses.filter((b) => b.side === "pos").map((b) => b.outer));
    }
    let y = 0;
    for (let li = 0; li < n; li++) {
      const L = lines[li];
      y += L.up + (li === 0 ? 20 : 0);
      L.y = y;
      const jogs = [];
      const verts = [];
      for (const st of L.stations) for (const it of st.items) {
        if (it.kind === "bridge" && !it.straight) {
          jogs.push(it);
          if (it.vjog) verts.push(it);
        } else verts.push(it);
      }
      let zy = y + L.down + ZONE_GAP;
      const order = bestTrackOrder(jogs, (it) => [xs(it.colTop), xs(it.colBot)]);
      for (const it of order) {
        if (it.vjog) {
          it.trackY = zy + 4;
          zy += 12;
          continue;
        }
        const m = measure(it.blk, "h", "pos");
        it.trackY = zy + m.neg;
        zy += m.neg + m.pos + 8;
      }
      if (jogs.length) zy += 6;
      let rowH = 0;
      for (const it of verts) {
        const e = vItem(it);
        let h = e.len;
        if (it.kind === "shunt") h += 26;
        if (it.kind === "tap") h += 34;
        if (it.kind === "open") h += 10;
        rowH = Math.max(rowH, h);
      }
      L.rowTop = zy;
      L.rowH = rowH;
      y = zy + rowH + (rowH ? ZONE_GAP : 0);
    }
    const totalH = y + 30;
    function zoneCols(L) {
      const out = [];
      for (const st of L.stations) for (const it of st.items) {
        if (it.kind === "bridge" && !it.straight) out.push(xs(it.colTop), xs(it.colBot));
        else out.push(xs(it.col));
      }
      return out;
    }
    function slideFree(a, b, len, obst) {
      const mid = (a + b - len) / 2;
      if (!obst.length || b - a < len) return Math.max(a, mid);
      const clear = 10;
      const free = (u) => obst.every((c) => c < u - clear || c > u + len + clear);
      if (free(mid)) return mid;
      let bestU = null;
      for (let d = 2; d <= b - a; d += 2) {
        for (const u of [mid - d, mid + d]) if (u >= a && u + len <= b && free(u)) {
          bestU = u;
          break;
        }
        if (bestU !== null) break;
      }
      return bestU ?? mid;
    }
    const P2 = new Placer(prims, measure, labels, circuit, o);
    for (const L of lines) {
      const yL = L.y;
      const dir = dirOf(L);
      const S = L.stations;
      if (L.left && !L.left.plain) {
        prims.push({ t: "port", x: xs(LEFT) - 8, y: yL, side: "left", name: portLabel(L.left), sub: portSub(L.left), net: L.left.net });
        P2.wire(xs(LEFT) - 8, yL, xs(S[0].first), yL, L.left.net);
      } else if (L.left && L.left.plain) {
        prims.push({ t: "netflag", x: xs(S[0].first), y: yL, side: "left", name: L.left.name, net: L.left.net });
      }
      if (L.right && !L.right.plain) {
        prims.push({ t: "port", x: xs(RIGHT) + 8, y: yL, side: "right", name: portLabel(L.right), sub: portSub(L.right), net: L.right.net });
        P2.wire(xs(S[S.length - 1].last), yL, xs(RIGHT) + 8, yL, L.right.net);
      } else if (L.right && L.right.plain) {
        prims.push({ t: "netflag", x: xs(S[S.length - 1].last), y: yL, side: "right", name: L.right.name, net: L.right.net });
      }
      for (const st of S) {
        if (st.first !== st.last) P2.wire(xs(st.first), yL, xs(st.last), yL, st.v);
        const vk = G.verts.get(st.v);
        if (vk && vk.kind === "hub") prims.push({ t: "hub", x: xs(st.first), y: yL, el: vk.el });
        if (vk && vk.kind === "port" && st.v !== L.left?.net && st.v !== L.right?.net && !tapSet.has(st.v)) {
          const pin = circuit.pins[vk.port];
          prims.push({ t: "netflag", x: xs(st.first), y: yL, side: "right", name: pin ? pin.name : st.v, net: st.v, port: true });
        }
        if (L.side && vk && vk.kind === "int" && !tapSet.has(st.v) && (S.length === 1 || !/^(n\d+|net\d*|\$?n_?\d+)$/i.test(st.v))) prims.push({ t: "netflag", x: xs(st.first), y: yL, side: "right", name: st.v.split(".").pop(), net: st.v });
        else if (o.nodes && vk && vk.kind === "int") prims.push({ t: "node", x: (xs(st.first) + xs(st.last)) / 2, y: yL, text: st.v, dir });
      }
      for (let i = 1; i < S.length; i++) {
        const b = L.blocks[i - 1];
        if (!b) continue;
        P2.span(b, "h", dir, xs(S[i - 1].last), xs(S[i].first), yL);
      }
      for (const bp of L.bypasses) {
        const x0 = xs(S[bp.i].last), x1 = xs(S[bp.j].first);
        const yt = bp.side === "neg" ? yL - bp.level : yL + bp.level;
        P2.wire(x0, yL, x0, yt, S[bp.i].v);
        P2.wire(x1, yt, x1, yL, S[bp.j].v);
        P2.span(bp.blk, "h", bp.side, x0, x1, yt);
      }
      for (const st of S) for (const it of st.items) {
        const vNet = st.v;
        if (it.kind === "bridge" && it.straight) {
          const x = xs(it.col);
          const yB = lines[it.to.line].y;
          const m = measure(it.blk, "v", "pos");
          const top = L.rowTop + Math.max(0, (L.rowH - m.len) / 2);
          P2.wire(x, yL, x, top, vNet);
          P2.place(it.blk, "v", "pos", top, x);
          P2.wire(x, top + m.len, x, yB, it.blk.to);
        } else if (it.kind === "bridge") {
          const xt = xs(it.colTop), xb = xs(it.colBot);
          const yB = lines[it.to.line].y;
          P2.wire(xt, yL, xt, it.trackY, vNet);
          if (it.vjog) {
            const m2 = measure(it.blk, "v", "pos");
            const top = L.rowTop + Math.max(0, (L.rowH - m2.len) / 2);
            P2.wire(xt, it.trackY, xb, it.trackY, vNet);
            P2.wire(xb, it.trackY, xb, top, vNet);
            P2.place(it.blk, "v", "pos", top, xb);
            P2.wire(xb, top + m2.len, xb, yB, it.blk.to);
            continue;
          }
          P2.wire(xb, it.trackY, xb, yB, it.blk.to);
          const [a, b] = xt <= xb ? [xt, xb] : [xb, xt];
          const blk = xt <= xb ? it.blk : rev(it.blk);
          const m = measure(blk, "h", "pos");
          const obst = zoneCols(L).filter((c) => c !== xt && c !== xb && c > a && c < b);
          const u = slideFree(a + 8, b - 8, m.len, obst);
          P2.wire(a, it.trackY, u, it.trackY, blk.from);
          P2.place(blk, "h", "pos", u, it.trackY);
          P2.wire(u + m.len, it.trackY, b, it.trackY, blk.to);
        } else {
          const x = xs(it.col);
          const m = it.blk ? measure(it.blk, "v", "pos") : { len: 0 };
          const top = L.rowTop;
          P2.wire(x, yL, x, top, vNet);
          if (it.blk) P2.place(it.blk, "v", "pos", top, x);
          const yEnd = top + m.len;
          if (it.kind === "shunt") {
            P2.wire(x, yEnd, x, yEnd + 8, "0");
            prims.push({ t: "gnd", x, y: yEnd + 8 });
          } else if (it.kind === "tap") {
            if (it.blk) P2.wire(x, yEnd, x, yEnd + 8, it.far);
            else P2.wire(x, yEnd, x, yEnd + 8, vNet);
            prims.push({ t: "port", x, y: yEnd + 8, side: "down", name: portLabel(it.tap || { name: it.far }), sub: portSub(it.tap || {}), net: it.far });
          } else prims.push({ t: "open", x, y: yEnd, net: it.far });
        }
      }
    }
    let maxX = 0, minX = Infinity, minY = Infinity, maxY = -Infinity;
    for (const pr of prims) {
      const bx = primBox(pr);
      if (!bx) continue;
      minX = Math.min(minX, bx.x);
      maxX = Math.max(maxX, bx.x + bx.w);
      minY = Math.min(minY, bx.y);
      maxY = Math.max(maxY, bx.y + bx.h);
    }
    if (!Number.isFinite(minX)) {
      minX = 0;
      maxX = 100;
      minY = 0;
      maxY = 100;
    }
    const pad = 24;
    const view = { x: minX - pad, y: minY - pad, w: maxX - minX + 2 * pad, h: Math.max(maxY, totalH) - minY + 2 * pad };
    const post = postProcess(prims);
    return {
      prims,
      view,
      warnings,
      tanks,
      stats: post.stats,
      lines: lines.map((L) => ({ left: L.left?.name ?? null, right: L.right?.name ?? null, path: L.path, side: !!L.side, bypasses: L.bypasses.length, items: L.stations.reduce((s, st) => s + st.items.length, 0) }))
    };
    function portLabel(p) {
      return p.asy && p.asy.name && p.asy.name !== p.name ? p.asy.name : p.name;
    }
    function portSub(p) {
      return p.asy && p.asy.name && p.asy.name !== p.name ? "Knoten " + p.name : null;
    }
  }
  function findTanks(G) {
    const out = [];
    const pure = (b, t) => leaves(b).every((l) => (l.el.type === t || l.el.type === "R") && !l.el.disabled) && leaves(b).some((l) => l.el.type === t);
    const serialSum = (b, t) => leaves(b).filter((l) => l.el.type === t).reduce((s, l) => s + (l.el.value ?? NaN), 0);
    const serialC = (b) => 1 / leaves(b).filter((l) => l.el.type === "C").reduce((s, l) => s + 1 / (l.el.value ?? NaN), 0);
    const visit = (b) => {
      if (b.k === "leaf") return;
      if (b.k === "P") {
        const lb = b.parts.find((p) => pure(p, "L")), cb = b.parts.find((p) => pure(p, "C"));
        if (lb && cb) {
          const L = serialSum(lb, "L"), C = serialC(cb);
          const lLeaf = leaves(lb).find((l) => l.el.type === "L");
          out.push({ kind: "P", f0: 1 / (2 * Math.PI * Math.sqrt(L * C)), L, C, label: lLeaf.el.id, els: [...leaves(lb), ...leaves(cb)].filter((l) => l.el.type !== "R").map((l) => l.el.id) });
        }
      }
      if (b.k === "S") {
        const Ls = b.parts.filter((p) => p.k === "leaf" && p.el.type === "L" && !p.el.disabled), Cs = b.parts.filter((p) => p.k === "leaf" && p.el.type === "C" && !p.el.disabled);
        if (Ls.length && Cs.length) {
          const L = Ls.reduce((s, l) => s + l.el.value, 0), C = 1 / Cs.reduce((s, l) => s + 1 / l.el.value, 0);
          out.push({ kind: "S", f0: 1 / (2 * Math.PI * Math.sqrt(L * C)), L, C, label: Ls[0].el.id, els: [...Ls, ...Cs].map((l) => l.el.id) });
        }
      }
      b.parts.forEach(visit);
    };
    for (const e of G.edges.values()) visit(e.blk);
    return out;
  }
  function bestTrackOrder(jogs, xy) {
    if (jogs.length <= 1) return jogs;
    const cross = (order) => {
      let c = 0;
      for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) {
        const [ta, ba] = xy(order[i]), [tb, bb] = xy(order[j]);
        const [a0, a1] = [Math.min(ta, ba), Math.max(ta, ba)];
        const [b0, b1] = [Math.min(tb, bb), Math.max(tb, bb)];
        if (ba > b0 && ba < b1) c++;
        if (tb > a0 && tb < a1) c++;
      }
      return c;
    };
    if (jogs.length > 7) return jogs;
    let best = null, bestC = Infinity;
    const perm = (arr, l) => {
      if (l === arr.length) {
        const c = cross(arr);
        if (c < bestC) {
          bestC = c;
          best = arr.slice();
        }
        return;
      }
      for (let i = l; i < arr.length; i++) {
        [arr[l], arr[i]] = [arr[i], arr[l]];
        perm(arr, l + 1);
        [arr[l], arr[i]] = [arr[i], arr[l]];
      }
    };
    perm(jogs.slice(), 0);
    return best;
  }
  var Placer = class {
    constructor(prims, measure, labels, circuit, o) {
      Object.assign(this, { prims, measure, labels, circuit, o });
    }
    wire(x1, y1, x2, y2, net) {
      if (Math.abs(x1 - x2) < 0.01 && Math.abs(y1 - y2) < 0.01) return;
      this.prims.push({ t: "wire", x1, y1, x2, y2, net });
    }
    // Block mittig in [u0,u1] auf Achse w
    span(b, orientation, dir, u0, u1, w) {
      const m = this.measure(b, orientation, dir);
      const off = Math.max(0, (u1 - u0 - m.len) / 2);
      const T = orientation === "h" ? (u, ww) => [u, ww] : (u, ww) => [ww, u];
      const wr = (ua, ub, net) => {
        const [x1, y1] = T(ua, w);
        const [x2, y2] = T(ub, w);
        this.wire(x1, y1, x2, y2, net);
      };
      wr(u0, u0 + off, b.from);
      this.place(b, orientation, dir, u0 + off, w);
      wr(u0 + off + m.len, u1, b.to);
    }
    place(b, orientation, dir, u0, w) {
      const T = orientation === "h" ? (u, ww) => [u, ww] : (u, ww) => [ww, u];
      const W = (ua, wa, ub, wb, net) => {
        const [x1, y1] = T(ua, wa);
        const [x2, y2] = T(ub, wb);
        this.wire(x1, y1, x2, y2, net);
      };
      const m = this.measure(b, orientation, dir);
      if (b.k === "leaf") return this.leaf(b, orientation, u0, w, m);
      if (b.k === "S") {
        let u = u0;
        b.parts.forEach((p, i) => {
          this.place(p, orientation, dir, u, w);
          u += m.ks[i].len;
        });
        return;
      }
      const L = m.len;
      W(u0, w, u0 + PAD, w, b.from);
      W(u0 + L - PAD, w, u0 + L, w, b.to);
      const last = m.offs[m.offs.length - 1];
      W(u0 + PAD, w, u0 + PAD, w + last, b.from);
      W(u0 + L - PAD, w, u0 + L - PAD, w + last, b.to);
      b.parts.forEach((p, i) => {
        const k = m.ks[i];
        const cu = u0 + PAD + (L - 2 * PAD - k.len) / 2;
        const cw = w + m.offs[i];
        W(u0 + PAD, cw, cu, cw, b.from);
        this.place(p, orientation, dir, cu, cw);
        W(cu + k.len, cw, u0 + L - PAD, cw, b.to);
      });
    }
    leaf(b, orientation, u0, w, m) {
      const el = b.el;
      const T = orientation === "h" ? (u, ww) => [u, ww] : (u, ww) => [ww, u];
      const [bl] = body(el.type);
      const c = u0 + m.len / 2;
      const s = c - bl / 2, e = c + bl / 2;
      const [ax, ay] = T(u0, w), [sx, sy] = T(s, w), [ex, ey] = T(e, w), [zx, zy] = T(u0 + m.len, w);
      this.wire(ax, ay, sx, sy, b.from);
      this.wire(ex, ey, zx, zy, b.to);
      if (el.type === "pin") {
        this.prims.push({ t: "pinlabel", x: (ax + zx) / 2, y: (ay + zy) / 2, text: el.short, orientation });
        return;
      }
      const firstAtStart = el.nodes[0] === b.from;
      const [cx, cy] = T(c, w);
      const mirror = orientation === "vm";
      this.prims.push({ t: "el", el, x1: sx, y1: sy, x2: ex, y2: ey, cx, cy, orientation: mirror ? "v" : orientation, firstAtStart, len: bl, ...mirror ? { mirror: true } : {} });
      const lines = this.labels.get(el.id) || [];
      if (!lines.length) return;
      const [, half] = body(el.type);
      const lb = labelBox(lines);
      if (orientation === "h") {
        const top = cy + Math.max(half, 6) + 4;
        this.prims.push({ t: "label", el, anchor: "middle", x: cx, y: top, lines, box: { x: cx - lb.w / 2, y: top, w: lb.w, h: lb.h } });
      } else if (mirror) {
        const right = cx - Math.max(half, 6) - 6;
        const top = cy - lb.h / 2;
        this.prims.push({ t: "label", el, anchor: "end", x: right, y: top, lines, box: { x: right - lb.w, y: top, w: lb.w, h: lb.h } });
      } else {
        const left = cx + Math.max(half, 6) + 6;
        const top = cy - lb.h / 2;
        this.prims.push({ t: "label", el, anchor: "start", x: left, y: top, lines, box: { x: left, y: top, w: lb.w, h: lb.h } });
      }
    }
  };
  function primBox(p) {
    switch (p.t) {
      case "wire":
        return { x: Math.min(p.x1, p.x2), y: Math.min(p.y1, p.y2), w: Math.abs(p.x2 - p.x1), h: Math.abs(p.y2 - p.y1) };
      case "el": {
        const [, half] = body(p.el.type);
        const h = p.orientation === "h";
        const coupled = p.el.couplingGroup !== void 0 ? 7 : 0;
        return h ? { x: Math.min(p.x1, p.x2), y: p.cy - half - coupled, w: Math.abs(p.x2 - p.x1), h: 2 * half + coupled } : { x: p.cx - half - (p.mirror ? 0 : coupled), y: Math.min(p.y1, p.y2), w: 2 * half + coupled, h: Math.abs(p.y2 - p.y1) };
      }
      case "tag":
        return tagBox(p);
      case "title":
        return { x: p.x, y: p.y - 13, w: textW(p.text, 12), h: 17 };
      case "label":
        return p.box;
      case "port": {
        const w = Math.max(textW(p.name, 13), p.sub ? textW(p.sub, 11) : 0) + 16;
        if (p.side === "left") return { x: p.x - w, y: p.y - 9, w, h: p.sub ? 30 : 18 };
        if (p.side === "right") return { x: p.x, y: p.y - 9, w, h: p.sub ? 30 : 18 };
        return { x: p.x - w / 2, y: p.y, w, h: p.sub ? 34 : 22 };
      }
      case "gnd":
        return { x: p.x - 10, y: p.y, w: 20, h: 14 };
      case "netflag": {
        const w = textW(p.name, 12) + 10;
        return p.side === "left" ? { x: p.x - w - 6, y: p.y - 18, w, h: 16 } : { x: p.x + 6, y: p.y - 18, w, h: 16 };
      }
      case "hub":
        return { x: p.x - 18, y: p.y - 18, w: 36, h: 36 };
      default:
        return null;
    }
  }
  function tagBox(p) {
    const w = textW(p.name, 11) + 12;
    if (p.place === "above") return p.anchor === "end" ? { x: p.x - w, y: p.y - 19, w, h: 15 } : { x: p.x, y: p.y - 19, w, h: 15 };
    return p.anchor === "end" ? { x: p.x - w - 6, y: p.y - 8, w: w + 6, h: 16 } : { x: p.x, y: p.y - 8, w: w + 6, h: 16 };
  }
  function postProcess(prims) {
    const wires = prims.filter((p) => p.t === "wire");
    const ends = /* @__PURE__ */ new Map();
    const key = (x, y) => Math.round(x * 2) / 2 + "," + Math.round(y * 2) / 2;
    const addEnd = (x, y, net) => {
      const k = key(x, y);
      if (!ends.has(k)) ends.set(k, { x, y, net, n: 0 });
      ends.get(k).n++;
    };
    for (const w of wires) {
      addEnd(w.x1, w.y1, w.net);
      addEnd(w.x2, w.y2, w.net);
    }
    const dots = /* @__PURE__ */ new Map();
    for (const [k, e] of ends) if (e.n >= 3) dots.set(k, { t: "dot", x: e.x, y: e.y, net: e.net });
    for (const [k, e] of ends) {
      for (const w of wires) {
        if (w.net !== e.net) continue;
        if (onInterior(w, e.x, e.y)) {
          dots.set(k, { t: "dot", x: e.x, y: e.y, net: e.net });
          break;
        }
      }
    }
    prims.push(...dots.values());
    let crossings = 0, overlapsWire = 0;
    const H = wires.filter((w) => Math.abs(w.y1 - w.y2) < 0.01);
    const V = wires.filter((w) => Math.abs(w.x1 - w.x2) < 0.01);
    for (const h of H) {
      const hx0 = Math.min(h.x1, h.x2), hx1 = Math.max(h.x1, h.x2);
      for (const v of V) {
        const vy0 = Math.min(v.y1, v.y2), vy1 = Math.max(v.y1, v.y2);
        if (v.x1 > hx0 + 0.5 && v.x1 < hx1 - 0.5 && h.y1 > vy0 + 0.5 && h.y1 < vy1 - 0.5) {
          if (h.net === v.net) {
            prims.push({ t: "dot", x: v.x1, y: h.y1, net: h.net });
            continue;
          }
          (h.hops = h.hops || []).push(v.x1);
          crossings++;
        }
      }
    }
    const coll = (a, b, horiz) => {
      if (horiz) {
        if (Math.abs(a.y1 - b.y1) > 0.5) return false;
        return Math.min(Math.max(a.x1, a.x2), Math.max(b.x1, b.x2)) - Math.max(Math.min(a.x1, a.x2), Math.min(b.x1, b.x2)) > 0.5;
      }
      if (Math.abs(a.x1 - b.x1) > 0.5) return false;
      return Math.min(Math.max(a.y1, a.y2), Math.max(b.y1, b.y2)) - Math.max(Math.min(a.y1, a.y2), Math.min(b.y1, b.y2)) > 0.5;
    };
    for (let i = 0; i < H.length; i++) for (let j = i + 1; j < H.length; j++) if (H[i].net !== H[j].net && coll(H[i], H[j], true)) overlapsWire++;
    for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) if (V[i].net !== V[j].net && coll(V[i], V[j], false)) overlapsWire++;
    const boxes = prims.filter((p) => p.t === "label" || p.t === "el" || p.t === "port" || p.t === "gnd" || p.t === "tag" || p.t === "title").map((p) => ({ p, b: primBox(p) }));
    let overlapBoxes = 0, wireThrough = 0;
    const hit = (a, b, m = 1) => a.x < b.x + b.w - m && b.x < a.x + a.w - m && a.y < b.y + b.h - m && b.y < a.y + a.h - m;
    const details = [];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const A = boxes[i], B = boxes[j];
      if (A.p.el && B.p.el && A.p.el === B.p.el) continue;
      if (hit(A.b, B.b, 1)) {
        overlapBoxes++;
        if (details.length < 20) details.push(desc(A.p) + " ↔ " + desc(B.p));
      }
    }
    for (const w of wires) {
      const wb = primBox(w);
      for (const B of boxes) {
        if (B.p.t === "el" || B.p.t === "port" || B.p.t === "gnd" || B.p.t === "tag" && B.p.place !== "above") continue;
        const grow = { x: wb.x - 0.5, y: wb.y - 0.5, w: wb.w + 1, h: wb.h + 1 };
        if (hit(grow, B.b, 1)) {
          wireThrough++;
          if (details.length < 40) details.push("Leitung " + w.net + " ↔ " + desc(B.p));
        }
      }
    }
    for (const w of wires) {
      const wb = primBox(w);
      for (const B of boxes) {
        if (B.p.t !== "el") continue;
        const e = B.p.el;
        if (e.nodes && e.nodes.includes(w.net)) continue;
        const shrink = { x: B.b.x + 1, y: B.b.y + 1, w: B.b.w - 2, h: B.b.h - 2 };
        if (hit({ x: wb.x - 0.5, y: wb.y - 0.5, w: wb.w + 1, h: wb.h + 1 }, shrink, 0)) {
          wireThrough++;
          if (details.length < 40) details.push("Leitung " + w.net + " durch " + desc(B.p));
        }
      }
    }
    return { stats: { crossings, overlapBoxes, wireThrough, overlapsWire, details, elements: prims.filter((p) => p.t === "el").length } };
  }
  function onInterior(w, x, y) {
    if (Math.abs(w.y1 - w.y2) < 0.01) return Math.abs(y - w.y1) < 0.5 && x > Math.min(w.x1, w.x2) + 0.5 && x < Math.max(w.x1, w.x2) - 0.5;
    if (Math.abs(w.x1 - w.x2) < 0.01) return Math.abs(x - w.x1) < 0.5 && y > Math.min(w.y1, w.y2) + 0.5 && y < Math.max(w.y1, w.y2) - 0.5;
    return false;
  }
  function desc(p) {
    return p.t + ":" + (p.el ? p.el.short : p.name || "");
  }

  // src/core/render.js
  var esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  var f = (n) => (Math.round(n * 10) / 10).toString();
  var LH2 = 14;
  function frame(p) {
    const h = p.orientation === "h";
    const ux = h ? 1 : 0, uy = h ? 0 : 1;
    const sg = p.mirror ? -1 : 1;
    const nx = h ? 0 : -sg, ny = h ? -sg : 0;
    return (t, s) => [p.x1 + ux * t + nx * s, p.y1 + uy * t + ny * s];
  }
  var pt = ([x, y]) => f(x) + " " + f(y);
  function symbol(p, o) {
    const P2 = frame(p);
    const el = p.el;
    const h = p.orientation === "h";
    const L = p.len;
    let s = "";
    switch (el.type) {
      case "R":
        if (o.symbols === "ansi") {
          const n = 6, a = 5;
          let d = "M" + pt(P2(0, 0));
          for (let i = 0; i < n; i++) d += " L" + pt(P2((i + 0.5) * (L / n), i % 2 ? -a : a));
          d += " L" + pt(P2(L, 0));
          s += `<path class="sb" d="${d}"/>`;
        } else {
          const c = [P2(0, 5), P2(L, 5), P2(L, -5), P2(0, -5)];
          s += `<path class="sb sf" d="M${c.map(pt).join(" L")} Z"/>`;
        }
        break;
      case "L": {
        const n = 4, w = L / n, r = w / 2;
        let d = "M" + pt(P2(0, 0));
        const sw = (h ? 1 : 0) ^ (p.mirror ? 1 : 0);
        for (let i = 0; i < n; i++) d += ` A${f(r)} ${f(r)} 0 0 ${sw} ${pt(P2((i + 1) * w, 0))}`;
        const g = el.couplingGroup;
        const gc = g !== void 0 ? " g" + g % 8 : "";
        s += `<path class="sb${gc}" d="${d}" fill="none"/>`;
        if (g !== void 0) {
          s += `<path class="core${gc}" d="M${pt(P2(0, r + 3))} L${pt(P2(L, r + 3))} M${pt(P2(0, r + 5.5))} L${pt(P2(L, r + 5.5))}"/>`;
          const t = p.firstAtStart ? 1.5 : L - 1.5;
          const [cx, cy] = P2(t, -5);
          s += `<circle class="phase${gc}" cx="${f(cx)}" cy="${f(cy)}" r="1.9"/>`;
        }
        break;
      }
      case "C": {
        s += `<path class="sb cap" d="M${pt(P2(0, -10))} L${pt(P2(0, 10))} M${pt(P2(L, -10))} L${pt(P2(L, 10))}"/>`;
        break;
      }
      case "D": {
        const a = p.firstAtStart ? 0 : L, k = p.firstAtStart ? L : 0;
        const tri = [P2(a, 7), P2(a, -7), P2(k, 0)];
        s += `<path class="sb sf" d="M${tri.map(pt).join(" L")} Z"/><path class="sb" d="M${pt(P2(k, 7))} L${pt(P2(k, -7))}"/>`;
        break;
      }
      case "V":
      case "I": {
        const [cx, cy] = P2(L / 2, 0);
        s += `<circle class="sb sf" cx="${f(cx)}" cy="${f(cy)}" r="12"/>`;
        if (el.type === "V") {
          const plus = P2(p.firstAtStart ? 6 : L - 6, 0), minus = P2(p.firstAtStart ? L - 6 : 6, 0);
          s += `<path class="sb thin" d="M${f(plus[0] - 3)} ${f(plus[1])} L${f(plus[0] + 3)} ${f(plus[1])} M${f(plus[0])} ${f(plus[1] - 3)} L${f(plus[0])} ${f(plus[1] + 3)} M${f(minus[0] - 3)} ${f(minus[1])} L${f(minus[0] + 3)} ${f(minus[1])}"/>`;
        } else {
          const a = P2(p.firstAtStart ? 5 : L - 5, 0), b = P2(p.firstAtStart ? L - 5 : 5, 0);
          const head = p.firstAtStart ? [P2(L - 9, 3.5), P2(L - 9, -3.5)] : [P2(9, 3.5), P2(9, -3.5)];
          s += `<path class="sb thin" d="M${pt(a)} L${pt(b)} M${pt(head[0])} L${pt(b)} L${pt(head[1])}"/>`;
        }
        break;
      }
      case "E":
      case "G":
      case "F":
      case "H":
      case "B": {
        const d = [P2(0, 0), P2(L / 2, 12), P2(L, 0), P2(L / 2, -12)];
        s += `<path class="sb sf" d="M${d.map(pt).join(" L")} Z"/>`;
        const [cx, cy] = P2(L / 2, 0);
        s += `<text class="st" x="${f(cx)}" y="${f(cy + 3.5)}" text-anchor="middle">${el.type}</text>`;
        break;
      }
      default: {
        const c = [P2(0, 9), P2(L, 9), P2(L, -9), P2(0, -9)];
        s += `<path class="sb sf" d="M${c.map(pt).join(" L")} Z"/>`;
        const [cx, cy] = P2(L / 2, 0);
        s += `<text class="st" x="${f(cx)}" y="${f(cy + 3.5)}" text-anchor="middle">${esc(el.type)}</text>`;
      }
    }
    const half = 13;
    const bx = h ? { x: Math.min(p.x1, p.x2) - 2, y: p.cy - half, w: Math.abs(p.x2 - p.x1) + 4, h: 2 * half } : { x: p.cx - half, y: Math.min(p.y1, p.y2) - 2, w: 2 * half, h: Math.abs(p.y2 - p.y1) + 4 };
    s += `<rect class="hit" x="${f(bx.x)}" y="${f(bx.y)}" width="${f(bx.w)}" height="${f(bx.h)}"/>`;
    return s;
  }
  function label(p) {
    let s = `<text class="lbl" text-anchor="${p.anchor}">`;
    p.lines.forEach((l, i) => {
      const y = p.y + i * LH2 + 11;
      s += `<tspan x="${f(p.x)}" y="${f(y)}" class="ls${l.size}">`;
      for (const sp of l.spans) s += `<tspan class="${sp.c}${sp.g !== void 0 ? " g" + sp.g % 8 : ""}">${esc(sp.t)}</tspan>`;
      s += "</tspan>";
    });
    return s + "</text>";
  }
  function wirePath(w) {
    if (!w.hops || !w.hops.length) return `M${f(w.x1)} ${f(w.y1)} L${f(w.x2)} ${f(w.y2)}`;
    const dir = w.x2 >= w.x1 ? 1 : -1;
    const hops = w.hops.slice().sort((a, b) => (a - b) * dir);
    const r = 4;
    let d = `M${f(w.x1)} ${f(w.y1)}`;
    for (const x of hops) {
      d += ` L${f(x - r * dir)} ${f(w.y1)} A${r} ${r} 0 0 ${dir > 0 ? 1 : 0} ${f(x + r * dir)} ${f(w.y1)}`;
    }
    return d + ` L${f(w.x2)} ${f(w.y2)}`;
  }
  function renderSVG(layout, opts = {}) {
    const o = { symbols: "iec", interactive: true, ...opts };
    const v = layout.view;
    const out = [];
    out.push(`<svg xmlns="http://www.w3.org/2000/svg" class="sch" viewBox="${f(v.x)} ${f(v.y)} ${f(v.w)} ${f(v.h)}" width="${f(v.w)}" height="${f(v.h)}" role="img"${o.title ? ` aria-label="${esc(o.title)}"` : ""}>`);
    if (o.style) out.push(`<style>${o.style}</style>`);
    if (o.background) out.push(`<rect x="${f(v.x)}" y="${f(v.y)}" width="${f(v.w)}" height="${f(v.h)}" fill="${o.background}"/>`);
    out.push('<g class="wires">');
    for (const p of layout.prims) if (p.t === "wire") out.push(`<path class="w" data-net="${esc(p.net)}" d="${wirePath(p)}"/>`);
    out.push("</g>");
    if (o.interactive && !o.style) {
      out.push('<g class="whits">');
      for (const p of layout.prims) if (p.t === "wire") out.push(`<path class="wh" data-net="${esc(p.net)}" d="M${f(p.x1)} ${f(p.y1)} L${f(p.x2)} ${f(p.y2)}"/>`);
      out.push("</g>");
    }
    out.push('<g class="marks">');
    for (const p of layout.prims) {
      switch (p.t) {
        case "dot":
          out.push(`<circle class="dot" data-net="${esc(p.net)}" cx="${f(p.x)}" cy="${f(p.y)}" r="2.8"/>`);
          break;
        case "gnd":
          out.push(`<path class="gnd" d="M${f(p.x - 9)} ${f(p.y)} L${f(p.x + 9)} ${f(p.y)} M${f(p.x - 5.5)} ${f(p.y + 4)} L${f(p.x + 5.5)} ${f(p.y + 4)} M${f(p.x - 2)} ${f(p.y + 8)} L${f(p.x + 2)} ${f(p.y + 8)}"/>`);
          break;
        case "open":
          out.push(`<circle class="term" cx="${f(p.x)}" cy="${f(p.y + 3)}" r="3"/>`);
          break;
        case "port": {
          out.push(`<g class="port" data-net="${esc(p.net)}"><circle class="term" cx="${f(p.x)}" cy="${f(p.y)}" r="3.6"/>`);
          if (p.side === "left") {
            out.push(`<text class="pn" x="${f(p.x - 9)}" y="${f(p.y + 4.5)}" text-anchor="end">${esc(p.name)}</text>`);
            if (p.sub) out.push(`<text class="ps" x="${f(p.x - 9)}" y="${f(p.y + 19)}" text-anchor="end">${esc(p.sub)}</text>`);
          } else if (p.side === "right") {
            out.push(`<text class="pn" x="${f(p.x + 9)}" y="${f(p.y + 4.5)}">${esc(p.name)}</text>`);
            if (p.sub) out.push(`<text class="ps" x="${f(p.x + 9)}" y="${f(p.y + 19)}">${esc(p.sub)}</text>`);
          } else {
            out.push(`<text class="pn" x="${f(p.x)}" y="${f(p.y + 18)}" text-anchor="middle">${esc(p.name)}</text>`);
            if (p.sub) out.push(`<text class="ps" x="${f(p.x)}" y="${f(p.y + 31)}" text-anchor="middle">${esc(p.sub)}</text>`);
          }
          out.push("</g>");
          break;
        }
        case "netflag":
          out.push(`<text class="${p.port ? "pn" : "nf"}" x="${f(p.side === "left" ? p.x - 6 : p.x + 6)}" y="${f(p.y - 6)}" text-anchor="${p.side === "left" ? "end" : "start"}">${esc(p.name)}</text>`);
          break;
        case "tag": {
          const tw = Math.ceil(String(p.name).length * 11 * 0.6) + 12;
          if (p.place === "above") {
            const x0 = p.anchor === "end" ? p.x - tw : p.x;
            out.push(`<g class="tagg" data-net="${esc(p.net)}"><rect class="tg" x="${f(x0)}" y="${f(p.y - 19)}" width="${f(tw)}" height="15" rx="3"/><text class="tgt" x="${f(x0 + tw / 2)}" y="${f(p.y - 8)}" text-anchor="middle">${esc(p.name)}</text></g>`);
          } else {
            const d = p.anchor === "end" ? -1 : 1;
            const a = p.x + d * 6, b = p.x + d * (6 + tw);
            out.push(`<g class="tagg" data-net="${esc(p.net)}"><path class="tg" d="M${f(p.x)} ${f(p.y)} L${f(a)} ${f(p.y - 8)} L${f(b)} ${f(p.y - 8)} L${f(b)} ${f(p.y + 8)} L${f(a)} ${f(p.y + 8)} Z"/><text class="tgt" x="${f((a + b) / 2)}" y="${f(p.y + 4)}" text-anchor="middle">${esc(p.name)}</text></g>`);
          }
          break;
        }
        case "title":
          out.push(`<text class="ttl" x="${f(p.x)}" y="${f(p.y)}">${esc(p.text)}</text>`);
          break;
        case "node":
          out.push(`<text class="nn" x="${f(p.x)}" y="${f(p.dir === "neg" ? p.y + 13 : p.y - 5)}" text-anchor="middle">${esc(p.text)}</text>`);
          break;
        case "pinlabel":
          out.push(`<text class="nn" x="${f(p.x + (p.orientation === "v" ? 4 : 0))}" y="${f(p.y - 4)}" text-anchor="${p.orientation === "v" ? "start" : "middle"}">${esc(p.text)}</text>`);
          break;
        case "hub":
          out.push(`<g class="el" data-id="${esc(p.el.id)}"><rect class="sb sf" x="${f(p.x - 18)}" y="${f(p.y - 18)}" width="36" height="36" rx="3"/><text class="st" x="${f(p.x)}" y="${f(p.y + 4)}" text-anchor="middle">${esc(p.el.type)}</text><rect class="hit" x="${f(p.x - 18)}" y="${f(p.y - 18)}" width="36" height="36"/></g><text class="lbl" x="${f(p.x + 22)}" y="${f(p.y - 8)}"><tspan class="name">${esc(p.el.short)}</tspan><tspan class="value" x="${f(p.x + 22)}" dy="14">${esc(p.el.model || p.el.subckt || "")}</tspan></text>`);
          break;
      }
    }
    out.push('</g><g class="els">');
    for (const p of layout.prims) {
      if (p.t !== "el") continue;
      out.push(`<g class="el t${p.el.type}${p.el.disabled ? " off" : ""}${p.el.edited ? " ed" : ""}" data-id="${esc(p.el.id)}"${p.el.couplingGroup !== void 0 ? ` data-g="${p.el.couplingGroup}"` : ""}>${symbol(p, o)}</g>`);
    }
    out.push('</g><g class="labels">');
    for (const p of layout.prims) if (p.t === "label") out.push(`<g class="lb${p.el.disabled ? " off" : ""}" data-id="${esc(p.el.id)}">${label(p)}</g>`);
    out.push("</g></svg>");
    return out.join("");
  }
  var THEMES = {
    dark: {
      bg: "#1A2522",
      wire: "#8FA39B",
      ink: "#E8EDE8",
      muted: "#9AABA4",
      value: "#E8EDE8",
      expr: "#9AABA4",
      accent: "#E48764",
      dot: "#C9D6CF",
      fill: "#1A2522",
      err: "#E06A5A",
      groups: ["#E48764", "#6FB7C9", "#D9B55A", "#9C8BE0", "#7CC48F", "#E07AA8", "#8FB2E8", "#C9A27A"]
    },
    light: {
      bg: "#FFFEFA",
      wire: "#56645E",
      ink: "#24302E",
      muted: "#56645E",
      value: "#24302E",
      expr: "#6B7872",
      accent: "#BB5031",
      dot: "#24302E",
      fill: "#FFFEFA",
      err: "#B3261E",
      groups: ["#BB5031", "#1F7A8C", "#9A7412", "#5B4BB0", "#2E7D4F", "#A63D6F", "#2F5FA8", "#7A5A2E"]
    }
  };
  function schematicCSS(theme, fontFamily = "'IBM Plex Mono', ui-monospace, monospace", scope = "") {
    const t = THEMES[theme] || THEMES.dark;
    const R = [
      [".w", `fill:none;stroke:${t.wire};stroke-width:1.4;stroke-linecap:square`],
      [".wh", "fill:none;stroke:transparent;stroke-width:9;pointer-events:stroke;cursor:pointer"],
      [".sb", `fill:none;stroke:${t.ink};stroke-width:1.6;stroke-linejoin:round`],
      [".sb.sf", `fill:${t.fill}`],
      [".sb.thin", "stroke-width:1.2"],
      [".sb.cap", "stroke-width:2.2"],
      [".core", "fill:none;stroke-width:1.3"],
      [".dot", `fill:${t.dot}`],
      [".term", `fill:${t.fill};stroke:${t.ink};stroke-width:1.4`],
      [".gnd", `fill:none;stroke:${t.ink};stroke-width:1.5`],
      [".hit", "fill:transparent;stroke:none"],
      ["text", `font-family:${fontFamily};font-variant-numeric:tabular-nums`],
      [".lbl .name", `fill:${t.muted};font-size:11px`],
      [".lbl .value", `fill:${t.value};font-size:12px;font-weight:500`],
      [".lbl .expr", `fill:${t.expr};font-size:11px`],
      [".lbl .err", `fill:${t.err};font-size:12px;font-weight:500`],
      [".lbl .tag", "font-size:11px;font-weight:500"],
      [".lbl .edit", `fill:${t.accent};font-size:12px;font-weight:600`],
      [".lbl .res", `fill:${t.muted};font-size:11px;font-style:italic`],
      [".el.off .sb", "stroke-dasharray:3 3;opacity:.55"],
      [".lb.off", "opacity:.6"],
      [".el.weak", "opacity:.32"],
      [".lb.weak", "opacity:.4"],
      [".st", `fill:${t.ink};font-size:10px`],
      [".pn", `fill:${t.ink};font-size:13px;font-weight:600`],
      [".ps", `fill:${t.muted};font-size:11px`],
      [".nf", `fill:${t.accent};font-size:12px;font-weight:500`],
      [".nn", `fill:${t.muted};font-size:11px`],
      [".tg", `fill:${t.fill};stroke:${t.accent};stroke-width:1.1`],
      [".tgt", `fill:${t.accent};font-size:11px;font-weight:500`],
      [".ttl", `fill:${t.muted};font-size:12px;letter-spacing:.04em`]
    ];
    t.groups.forEach((c, i) => {
      R.push([`.sb.g${i}`, `stroke:${c}`], [`.core.g${i}`, `stroke:${c}`], [`.phase.g${i}`, `fill:${c}`], [`.tag.g${i}`, `fill:${c}`]);
    });
    const pre = scope ? scope + " " : "";
    return R.map(([sel, body2]) => sel.split(",").map((x) => pre + x.trim()).join(",") + "{" + body2 + "}").join("\n");
  }

  // src/core/ac.js
  var TWO_PI = 2 * Math.PI;
  function luFactor(re, im, n) {
    const perm = new Int32Array(n);
    for (let i = 0; i < n; i++) perm[i] = i;
    let singular = false;
    for (let k = 0; k < n; k++) {
      let p = k, best = -1;
      for (let i = k; i < n; i++) {
        const a = re[i * n + k], b = im[i * n + k];
        const m = a * a + b * b;
        if (m > best) {
          best = m;
          p = i;
        }
      }
      if (p !== k) {
        for (let j = 0; j < n; j++) {
          const x = k * n + j, y = p * n + j;
          let t2 = re[x];
          re[x] = re[y];
          re[y] = t2;
          t2 = im[x];
          im[x] = im[y];
          im[y] = t2;
        }
        const t = perm[k];
        perm[k] = perm[p];
        perm[p] = t;
      }
      let pr = re[k * n + k], pi = im[k * n + k];
      if (pr * pr + pi * pi < 1e-300) {
        singular = true;
        re[k * n + k] = pr = 1e-150;
        im[k * n + k] = pi = 0;
      }
      const d = pr * pr + pi * pi;
      for (let i = k + 1; i < n; i++) {
        const ar = re[i * n + k], ai = im[i * n + k];
        if (ar === 0 && ai === 0) continue;
        const lr = (ar * pr + ai * pi) / d, li = (ai * pr - ar * pi) / d;
        re[i * n + k] = lr;
        im[i * n + k] = li;
        for (let j = k + 1; j < n; j++) {
          const ur = re[k * n + j], ui = im[k * n + j];
          if (ur === 0 && ui === 0) continue;
          re[i * n + j] -= lr * ur - li * ui;
          im[i * n + j] -= lr * ui + li * ur;
        }
      }
    }
    return { re, im, n, perm, singular };
  }
  function luSolve(F, bre, bim) {
    const { re, im, n, perm } = F;
    const yr = new Float64Array(n), yi = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      yr[i] = bre[perm[i]];
      yi[i] = bim[perm[i]];
    }
    for (let i = 0; i < n; i++) {
      let sr = yr[i], si = yi[i];
      for (let j = 0; j < i; j++) {
        const lr = re[i * n + j], li = im[i * n + j];
        sr -= lr * yr[j] - li * yi[j];
        si -= lr * yi[j] + li * yr[j];
      }
      yr[i] = sr;
      yi[i] = si;
    }
    for (let i = n - 1; i >= 0; i--) {
      let sr = yr[i], si = yi[i];
      for (let j = i + 1; j < n; j++) {
        const ur = re[i * n + j], ui = im[i * n + j];
        sr -= ur * yr[j] - ui * yi[j];
        si -= ur * yi[j] + ui * yr[j];
      }
      const dr = re[i * n + i], di = im[i * n + i], d = dr * dr + di * di;
      yr[i] = (sr * dr + si * di) / d;
      yi[i] = (si * dr - sr * di) / d;
    }
    return [yr, yi];
  }
  function luSolveT(F, cre, cim) {
    const { re, im, n, perm } = F;
    const wr = Float64Array.from(cre), wi = Float64Array.from(cim);
    for (let i = 0; i < n; i++) {
      let sr = wr[i], si = wi[i];
      for (let j = 0; j < i; j++) {
        const ur = re[j * n + i], ui = im[j * n + i];
        sr -= ur * wr[j] - ui * wi[j];
        si -= ur * wi[j] + ui * wr[j];
      }
      const dr = re[i * n + i], di = im[i * n + i], d = dr * dr + di * di;
      wr[i] = (sr * dr + si * di) / d;
      wi[i] = (si * dr - sr * di) / d;
    }
    for (let i = n - 1; i >= 0; i--) {
      let sr = wr[i], si = wi[i];
      for (let j = i + 1; j < n; j++) {
        const lr = re[j * n + i], li = im[j * n + i];
        sr -= lr * wr[j] - li * wi[j];
        si -= lr * wi[j] + li * wr[j];
      }
      wr[i] = sr;
      wi[i] = si;
    }
    const xr = new Float64Array(n), xi = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      xr[perm[i]] = wr[i];
      xi[perm[i]] = wi[i];
    }
    return [xr, xi];
  }
  function cinv(M, n) {
    const re = new Float64Array(n * n), im = new Float64Array(n * n);
    for (let i = 0; i < n * n; i++) {
      re[i] = M[2 * i];
      im[i] = M[2 * i + 1];
    }
    const F = luFactor(re, im, n);
    const out = new Float64Array(2 * n * n);
    for (let k = 0; k < n; k++) {
      const er = new Float64Array(n), ei = new Float64Array(n);
      er[k] = 1;
      const [xr, xi] = luSolve(F, er, ei);
      for (let i = 0; i < n; i++) {
        out[2 * (i * n + k)] = xr[i];
        out[2 * (i * n + k) + 1] = xi[i];
      }
    }
    return out;
  }
  function cmul(A, B, n) {
    const C = new Float64Array(2 * n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      let sr = 0, si = 0;
      for (let k = 0; k < n; k++) {
        const ar = A[2 * (i * n + k)], ai = A[2 * (i * n + k) + 1], br = B[2 * (k * n + j)], bi = B[2 * (k * n + j) + 1];
        sr += ar * br - ai * bi;
        si += ar * bi + ai * br;
      }
      C[2 * (i * n + j)] = sr;
      C[2 * (i * n + j) + 1] = si;
    }
    return C;
  }
  function yToS(Y, n, z0 = 50) {
    const A = new Float64Array(2 * n * n);
    for (let i = 0; i < n * n; i++) {
      A[2 * i] = z0 * Y[2 * i];
      A[2 * i + 1] = z0 * Y[2 * i + 1];
    }
    for (let i = 0; i < n; i++) A[2 * (i * n + i)] += 1;
    const Q = cinv(A, n);
    const S = new Float64Array(2 * n * n);
    for (let i = 0; i < n * n; i++) {
      S[2 * i] = 2 * Q[2 * i];
      S[2 * i + 1] = 2 * Q[2 * i + 1];
    }
    for (let i = 0; i < n; i++) S[2 * (i * n + i)] -= 1;
    return { S, Q };
  }
  var P = (el, name) => el.params?.find((p) => p.name.toLowerCase() === name)?.value ?? null;
  function prepareAC(circuit, opts = {}) {
    const warnings = [];
    const disabled = opts.disabled || /* @__PURE__ */ new Set();
    const gset = new Set(opts.groundNets || []);
    const ports = (opts.ports || circuit.pins.map((p) => p.net)).filter((x) => x !== "0" && !gset.has(x));
    const portSet = new Set(ports);
    const nodeIdx = /* @__PURE__ */ new Map();
    const node = (net) => {
      if (net === "0" || net === void 0 || gset.has(net)) return -1;
      if (!nodeIdx.has(net)) nodeIdx.set(net, nodeIdx.size);
      return nodeIdx.get(net);
    };
    ports.forEach(node);
    const els = [];
    const skipped = /* @__PURE__ */ new Map();
    for (const e of circuit.elements) {
      if (disabled.has(e.id) || e.disabled) continue;
      const t = e.type;
      if (t === "R" || t === "C" || t === "L") {
        if (e.value === null || !Number.isFinite(e.value)) {
          warnings.push(`${e.short}: kein Zahlenwert, nicht gerechnet`);
          continue;
        }
        els.push({ e, t, a: node(e.nodes[0]), b: node(e.nodes[1]) });
      } else if (t === "V" || t === "I") {
        if (opts.portsReplaceSources !== false && e.nodes.some((x) => portSet.has(x)) && e.nodes.includes("0")) {
          warnings.push(`${e.short}: Quelle am Tor durch das Tor ersetzt`);
          continue;
        }
        els.push({ e, t, a: node(e.nodes[0]), b: node(e.nodes[1]) });
      } else if (t === "E" || t === "G") {
        if (!e.control || e.value === null) {
          skipped.set(t, (skipped.get(t) || 0) + 1);
          continue;
        }
        els.push({ e, t, a: node(e.nodes[0]), b: node(e.nodes[1]), c: node(e.control[0]), d: node(e.control[1]) });
      } else if (t === "F" || t === "H") {
        if (!e.controlSource || e.value === null) {
          skipped.set(t, (skipped.get(t) || 0) + 1);
          continue;
        }
        els.push({ e, t, a: node(e.nodes[0]), b: node(e.nodes[1]) });
      } else if (t === "T" && e.nodes.length === 4) {
        const z0 = P(e, "z0");
        let td = P(e, "td");
        if (td === null && P(e, "f") !== null) td = (P(e, "nl") ?? 0.25) / P(e, "f");
        if (!z0 || !td) {
          skipped.set(t, (skipped.get(t) || 0) + 1);
          continue;
        }
        els.push({ e, t, a: node(e.nodes[0]), b: node(e.nodes[1]), c: node(e.nodes[2]), d: node(e.nodes[3]), z0, td });
      } else {
        skipped.set(t, (skipped.get(t) || 0) + 1);
      }
    }
    for (const [t, c] of skipped) warnings.push(`${c}× ${t}: im Kleinsignalmodell nicht unterstützt, offen gelassen`);
    const nN = nodeIdx.size;
    let nb = 0;
    const Ls = [];
    for (const x of els) {
      if (x.t === "L" || x.t === "V" || x.t === "E" || x.t === "H") {
        x.br = nN + nb++;
        if (x.t === "L") Ls.push(x);
      }
    }
    const portBr = ports.map((net) => ({ net, node: nodeIdx.get(net), br: nN + nb++ }));
    const n = nN + nb;
    const vByName = new Map(els.filter((x) => x.t === "V").map((x) => [x.e.name.toLowerCase(), x]));
    for (const x of els) if (x.t === "F" || x.t === "H") {
      const v = vByName.get(String(x.e.controlSource).toLowerCase());
      if (!v) {
        warnings.push(`${x.e.short}: steuernde Quelle ${x.e.controlSource} fehlt`);
        x.bad = true;
      } else x.ctrl = v.br;
    }
    const lById = new Map(Ls.map((x) => [x.e.id, x]));
    const mut = [];
    for (const k of circuit.couplings) {
      if (k.k === null || !Number.isFinite(k.k)) continue;
      if (disabled.has(k.id)) continue;
      const xs = k.inductors.map((id) => lById.get(id)).filter(Boolean);
      for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) mut.push({ a: xs[i], b: xs[j], k: k.k, kid: k.id });
    }
    return { n, nN, els, Ls, mut, ports: portBr, nodeIdx, warnings, gmin: opts.gmin ?? 1e-12 };
  }
  function assemble(sys, f2) {
    const { n, nN, els, mut, ports, gmin } = sys;
    const w = TWO_PI * f2;
    const re = new Float64Array(n * n), im = new Float64Array(n * n);
    const add = (r, c, vr, vi) => {
      if (r < 0 || c < 0) return;
      re[r * n + c] += vr;
      im[r * n + c] += vi;
    };
    const ystamp = (a, b, yr, yi) => {
      add(a, a, yr, yi);
      add(b, b, yr, yi);
      add(a, b, -yr, -yi);
      add(b, a, -yr, -yi);
    };
    const branch = (a, b, r) => {
      add(a, r, 1, 0);
      add(b, r, -1, 0);
      add(r, a, 1, 0);
      add(r, b, -1, 0);
    };
    for (let i = 0; i < nN; i++) add(i, i, gmin, 0);
    for (const x of els) {
      const e = x.e;
      switch (x.t) {
        case "R": {
          const R = Math.abs(e.value) < 1e-12 ? 1e-12 : e.value;
          ystamp(x.a, x.b, 1 / R, 0);
          break;
        }
        case "C": {
          const C = e.value, rs = P(e, "rser") || 0, ls = P(e, "lser") || 0, rp = P(e, "rpar"), cp = P(e, "cpar") || 0;
          const zr = rs, zi = w * ls - (C !== 0 ? 1 / (w * C) : 0);
          const d = zr * zr + zi * zi;
          let yr = C === 0 ? 0 : zr / d, yi = C === 0 ? 0 : -zi / d;
          if (rp) yr += 1 / rp;
          yi += w * cp;
          ystamp(x.a, x.b, yr, yi);
          break;
        }
        case "L": {
          branch(x.a, x.b, x.br);
          add(x.br, x.br, -(P(e, "rser") || 0), -w * e.value);
          const rp = P(e, "rpar"), cp = P(e, "cpar");
          if (rp || cp) ystamp(x.a, x.b, rp ? 1 / rp : 0, w * (cp || 0));
          break;
        }
        case "V":
          branch(x.a, x.b, x.br);
          break;
        case "I":
          break;
        case "E":
          branch(x.a, x.b, x.br);
          add(x.br, x.c, -e.value, 0);
          add(x.br, x.d, e.value, 0);
          break;
        case "G": {
          const g = e.value;
          add(x.a, x.c, g, 0);
          add(x.a, x.d, -g, 0);
          add(x.b, x.c, -g, 0);
          add(x.b, x.d, g, 0);
          break;
        }
        case "F":
          if (!x.bad) {
            add(x.a, x.ctrl, e.value, 0);
            add(x.b, x.ctrl, -e.value, 0);
          }
          break;
        case "H":
          branch(x.a, x.b, x.br);
          if (!x.bad) add(x.br, x.ctrl, -e.value, 0);
          break;
        case "T": {
          let th = w * x.td;
          const s = Math.sin(th), c = Math.cos(th);
          const ss = Math.abs(s) < 1e-9 ? 1e-9 : s;
          const y11 = -c / ss / x.z0, y12 = 1 / (x.z0 * ss);
          const P1 = [x.a, x.b], P2 = [x.c, x.d];
          const two = (pa, pb, yi) => {
            add(pa[0], pb[0], 0, yi);
            add(pa[0], pb[1], 0, -yi);
            add(pa[1], pb[0], 0, -yi);
            add(pa[1], pb[1], 0, yi);
          };
          two(P1, P1, y11);
          two(P2, P2, y11);
          two(P1, P2, y12);
          two(P2, P1, y12);
          break;
        }
      }
    }
    for (const m of mut) {
      const M = m.k * Math.sqrt(m.a.e.value * m.b.e.value);
      add(m.a.br, m.b.br, 0, -w * M);
      add(m.b.br, m.a.br, 0, -w * M);
    }
    for (const p of ports) {
      add(p.node, p.br, 1, 0);
      add(p.br, p.node, 1, 0);
    }
    return { re, im };
  }
  function dStamp(sys, x, w) {
    const out = [];
    const add = (r, c, vr, vi) => {
      if (r >= 0 && c >= 0) out.push([r, c, vr, vi]);
    };
    const ys = (a, b, yr, yi) => {
      add(a, a, yr, yi);
      add(b, b, yr, yi);
      add(a, b, -yr, -yi);
      add(b, a, -yr, -yi);
    };
    const e = x.e;
    if (x.t === "R") {
      const R = e.value || 1e-12;
      ys(x.a, x.b, -1 / R, 0);
    } else if (x.t === "C") {
      const C = e.value, rs = P(e, "rser") || 0, ls = P(e, "lser") || 0;
      const zr = rs, zi = w * ls - 1 / (w * C);
      const d = zr * zr + zi * zi;
      const z2r = (zr * zr - zi * zi) / (d * d), z2i = -2 * zr * zi / (d * d);
      const ar = 0, ai = 1 / (w * C);
      ys(x.a, x.b, -(ar * z2r - ai * z2i), -(ar * z2i + ai * z2r));
    } else if (x.t === "L") {
      add(x.br, x.br, 0, -w * e.value);
      for (const m of sys.mut) {
        if (m.a !== x && m.b !== x) continue;
        const o = m.a === x ? m.b : m.a;
        const M = m.k * Math.sqrt(m.a.e.value * m.b.e.value);
        add(x.br, o.br, 0, -w * M / 2);
        add(o.br, x.br, 0, -w * M / 2);
      }
    }
    return out;
  }
  function acSweep(circuit, opts = {}) {
    const sys = prepareAC(circuit, opts);
    const z0 = opts.z0 ?? 50;
    const freq = Float64Array.from(opts.freq || logFreq(1e3, 1e9, 20));
    const N = sys.ports.length;
    const Ys = [], Ss = [];
    const sens = /* @__PURE__ */ new Map();
    const sensEls = opts.sens ? sys.els.filter((x) => x.t === "R" || x.t === "L" || x.t === "C") : [];
    for (let fi = 0; fi < freq.length; fi++) {
      const f2 = freq[fi], w = TWO_PI * f2;
      const { re, im } = assemble(sys, f2);
      const F = luFactor(re, im, sys.n);
      const X = [];
      const Y = new Float64Array(2 * N * N);
      for (let k = 0; k < N; k++) {
        const br = new Float64Array(sys.n), bi = new Float64Array(sys.n);
        br[sys.ports[k].br] = 1;
        const x = luSolve(F, br, bi);
        X.push(x);
        for (let j = 0; j < N; j++) {
          const r = sys.ports[j].br;
          Y[2 * (j * N + k)] = -x[0][r];
          Y[2 * (j * N + k) + 1] = -x[1][r];
        }
      }
      const { S, Q } = yToS(Y, N, z0);
      Ys.push(Y);
      Ss.push(S);
      if (sensEls.length || opts.sens && sys.mut.length) {
        const Wt = [];
        for (let j = 0; j < N; j++) {
          const cr = new Float64Array(sys.n), ci = new Float64Array(sys.n);
          cr[sys.ports[j].br] = -1;
          Wt.push(luSolveT(F, cr, ci));
        }
        const measure = (key, stamps) => {
          const dY = new Float64Array(2 * N * N);
          for (const [r, c, ar, ai] of stamps) for (let j = 0; j < N; j++) {
            const wr = Wt[j][0][r], wi = Wt[j][1][r];
            const pr = wr * ar - wi * ai, pi = wr * ai + wi * ar;
            for (let k = 0; k < N; k++) {
              const xr = X[k][0][c], xi = X[k][1][c];
              dY[2 * (j * N + k)] -= pr * xr - pi * xi;
              dY[2 * (j * N + k) + 1] -= pr * xi + pi * xr;
            }
          }
          const T = cmul(cmul(Q, dY, N), Q, N);
          let mx = 0;
          for (let i = 0; i < N * N; i++) mx = Math.max(mx, 2 * z0 * Math.hypot(T[2 * i], T[2 * i + 1]));
          const s = sens.get(key) || { max: 0, at: f2 };
          if (mx > s.max) {
            s.max = mx;
            s.at = f2;
          }
          sens.set(key, s);
        };
        for (const x of sensEls) measure(x.e.id, dStamp(sys, x, w));
        const byK = /* @__PURE__ */ new Map();
        for (const m of sys.mut) {
          const M = m.k * Math.sqrt(m.a.e.value * m.b.e.value);
          if (!byK.has(m.kid)) byK.set(m.kid, []);
          byK.get(m.kid).push([m.a.br, m.b.br, 0, -w * M], [m.b.br, m.a.br, 0, -w * M]);
        }
        for (const [kid, st] of byK) measure(kid, st);
      }
    }
    return { freq, n: N, ports: sys.ports.map((p) => p.net), Y: Ys, S: Ss, sens, warnings: sys.warnings, size: sys.n };
  }
  function logFreq(f1, f2, perDecade = 20) {
    const n = Math.max(2, Math.round(Math.log10(f2 / f1) * perDecade) + 1);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = f1 * Math.pow(f2 / f1, i / (n - 1));
    return out;
  }
  var cget = (M, n, i, j) => [M[2 * (i * n + j)], M[2 * (i * n + j) + 1]];
  var cdiv = ([a, b], [c, d]) => {
    const q = c * c + d * d;
    return [(a * c + b * d) / q, (b * c - a * d) / q];
  };
  function mixedMode(S, order) {
    const n = 4, r = Math.SQRT1_2;
    const Sp = new Float64Array(32);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      Sp[2 * (i * 4 + j)] = S[2 * (order[i] * 4 + order[j])];
      Sp[2 * (i * 4 + j) + 1] = S[2 * (order[i] * 4 + order[j]) + 1];
    }
    const M = new Float64Array(32);
    const set = (i, j, v) => {
      M[2 * (i * 4 + j)] = v;
    };
    set(0, 0, r);
    set(0, 1, -r);
    set(1, 2, r);
    set(1, 3, -r);
    set(2, 0, r);
    set(2, 1, r);
    set(3, 2, r);
    set(3, 3, r);
    const Mt = new Float64Array(32);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) Mt[2 * (i * 4 + j)] = M[2 * (j * 4 + i)];
    return cmul(cmul(M, Sp, n), Mt, n);
  }
  function zcm(Y, n, [a, b, c, d]) {
    void c;
    void d;
    const s = [0, 0];
    for (const i of [a, b]) for (const j of [a, b]) {
      const v = cget(Y, n, i, j);
      s[0] += v[0];
      s[1] += v[1];
    }
    return cdiv([1, 0], s);
  }
  function zdm(Y, n, [a, b, c, d]) {
    const y = (i, j) => cget(Y, n, i, j);
    const add = (...v) => v.reduce((s, x) => [s[0] + x[0], s[1] + x[1]], [0, 0]);
    const sub = (x, z) => [x[0] - z[0], x[1] - z[1]];
    const mul = (x, z) => [x[0] * z[0] - x[1] * z[1], x[0] * z[1] + x[1] * z[0]];
    const h = (x) => [x[0] / 2, x[1] / 2];
    const num2 = h(sub(add(y(c, a), y(d, a)), add(y(c, b), y(d, b))));
    const den = add(y(c, c), y(c, d), y(d, c), y(d, d));
    const vx = cdiv([-num2[0], -num2[1]], den);
    const ia = add(h(y(a, a)), [-y(a, b)[0] / 2, -y(a, b)[1] / 2], mul(add(y(a, c), y(a, d)), vx));
    return cdiv([1, 0], ia);
  }
  function extrema(freq, vals, minProm = 3, max = 6) {
    const out = [];
    for (let i = 1; i < vals.length - 1; i++) {
      const v = vals[i];
      const isMax = v > vals[i - 1] && v >= vals[i + 1];
      const isMin = v < vals[i - 1] && v <= vals[i + 1];
      if (!isMax && !isMin) continue;
      let l = v, r = v;
      for (let j = i - 1; j >= 0; j--) {
        if (isMax ? vals[j] > v : vals[j] < v) break;
        l = isMax ? Math.min(l, vals[j]) : Math.max(l, vals[j]);
      }
      for (let j = i + 1; j < vals.length; j++) {
        if (isMax ? vals[j] > v : vals[j] < v) break;
        r = isMax ? Math.min(r, vals[j]) : Math.max(r, vals[j]);
      }
      const prom = isMax ? v - Math.max(l, r) : Math.min(l, r) - v;
      if (prom >= minProm) out.push({ i, f: refine(freq, vals, i), v, kind: isMax ? "max" : "min", prom });
    }
    out.sort((a, b) => b.prom - a.prom);
    return out.slice(0, max).sort((a, b) => a.f - b.f);
  }
  function refine(freq, vals, i) {
    const x0 = Math.log(freq[i - 1]), x1 = Math.log(freq[i]), x2 = Math.log(freq[i + 1]);
    const y0 = vals[i - 1], y1 = vals[i], y2 = vals[i + 1];
    const d = (x0 - x1) * (x0 - x2) * (x1 - x2);
    if (!d) return freq[i];
    const A = (x2 * (y1 - y0) + x1 * (y0 - y2) + x0 * (y2 - y1)) / d;
    const B = (x2 * x2 * (y0 - y1) + x1 * x1 * (y2 - y0) + x0 * x0 * (y1 - y2)) / d;
    if (!A) return freq[i];
    const xv = -B / (2 * A);
    return xv > x0 && xv < x2 ? Math.exp(xv) : freq[i];
  }

  // src/core/touchstone.js
  var UNIT2 = { hz: 1, khz: 1e3, mhz: 1e6, ghz: 1e9, thz: 1e12 };
  function parseTouchstone(text, name = "") {
    const lines = text.replace(/\r\n?/g, "\n").split("\n");
    let n = null;
    const m = /\.s(\d+)p$/i.exec(name);
    if (m) n = Number(m[1]);
    let unit = 1e9, param = "S", fmt = "MA", z0 = 50, v2 = false, order21 = false, matrix = "full";
    const nums = [];
    let inData = false, optSeen = false;
    const comments = [];
    for (const raw of lines) {
      const ci = raw.indexOf("!");
      if (ci >= 0) comments.push(raw.slice(ci + 1).trim());
      const s = (ci >= 0 ? raw.slice(0, ci) : raw).trim();
      if (!s) continue;
      if (s.startsWith("[")) {
        const k = s.toLowerCase();
        if (k.startsWith("[version]")) v2 = true;
        else if (k.startsWith("[number of ports]")) n = Number(s.split("]")[1]);
        else if (k.startsWith("[two-port data order]")) order21 = /21_12/.test(s);
        else if (k.startsWith("[matrix format]")) matrix = s.split("]")[1].trim().toLowerCase();
        else if (k.startsWith("[reference]")) {
          const r = s.split("]")[1].trim().split(/\s+/).map(Number).filter(Number.isFinite);
          if (r.length) z0 = r[0];
        } else if (k.startsWith("[network data]")) inData = true;
        else if (k.startsWith("[noise data]") || k.startsWith("[end]")) inData = false;
        continue;
      }
      if (s.startsWith("#")) {
        optSeen = true;
        const t = s.slice(1).trim().split(/\s+/);
        for (let i = 0; i < t.length; i++) {
          const w = t[i].toLowerCase();
          if (UNIT2[w]) unit = UNIT2[w];
          else if (["s", "y", "z", "h", "g"].includes(w)) param = w.toUpperCase();
          else if (["ma", "db", "ri"].includes(w)) fmt = w.toUpperCase();
          else if (w === "r" && t[i + 1]) {
            z0 = Number(t[i + 1]);
            i++;
          }
        }
        if (!v2) inData = true;
        continue;
      }
      if (!optSeen && !v2) continue;
      if (v2 && !inData) continue;
      for (const x of s.split(/\s+/)) {
        const v = Number(x);
        if (Number.isFinite(v)) nums.push(v);
      }
    }
    if (!n) throw new Error("Portzahl unbekannt (Dateiendung .sNp oder [Number of Ports])");
    if (param === "H" || param === "G") throw new Error(param + "-Parameter werden nicht unterstützt");
    if (matrix !== "full") throw new Error("Matrix-Format " + matrix + " wird nicht unterstützt");
    const per = 1 + 2 * n * n;
    const count = Math.floor(nums.length / per);
    const freq = new Float64Array(count);
    const out = [];
    for (let k = 0; k < count; k++) {
      const base2 = k * per;
      freq[k] = nums[base2] * unit;
      const M = new Float64Array(2 * n * n);
      for (let idx = 0; idx < n * n; idx++) {
        let i = Math.floor(idx / n), j = idx % n;
        if (n === 2 && (!v2 || order21)) {
          const map = [[0, 0], [1, 0], [0, 1], [1, 1]];
          [i, j] = map[idx];
        }
        const a = nums[base2 + 1 + 2 * idx], b = nums[base2 + 2 + 2 * idx];
        let re, im;
        if (fmt === "RI") {
          re = a;
          im = b;
        } else {
          const mag = fmt === "DB" ? Math.pow(10, a / 20) : a;
          const ph = b * Math.PI / 180;
          re = mag * Math.cos(ph);
          im = mag * Math.sin(ph);
        }
        M[2 * (i * n + j)] = re;
        M[2 * (i * n + j) + 1] = im;
      }
      if (param === "S") out.push(M);
      else {
        const norm = !v2;
        const G = new Float64Array(2 * n * n);
        for (let i = 0; i < 2 * n * n; i++) G[i] = param === "Z" ? norm ? M[i] : M[i] / z0 : norm ? M[i] : M[i] * z0;
        const A = Float64Array.from(G), B = Float64Array.from(G);
        for (let i = 0; i < n; i++) {
          A[2 * (i * n + i)] -= 1;
          B[2 * (i * n + i)] += 1;
        }
        if (param === "Y") for (let i = 0; i < 2 * n * n; i++) A[i] = -A[i];
        out.push(cmul(A, cinv(B, n), n));
      }
    }
    return { name, n, z0, freq, S: out, comments, format: fmt, param };
  }
  function writeTouchstone({ n, z0 = 50, freq, S }, head = []) {
    const L = head.map((h) => "! " + String(h).replace(/[^\x20-\x7E]/g, "?"));
    L.push(`# Hz S RI R ${z0}`);
    const fmt = (v) => Math.abs(v) < 1e-300 ? "0" : v.toExponential(12);
    for (let k = 0; k < freq.length; k++) {
      const M = S[k];
      const pairs = [];
      if (n === 2) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) pairs.push(fmt(M[2 * (i * n + j)]) + " " + fmt(M[2 * (i * n + j) + 1]));
      else for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) pairs.push(fmt(M[2 * (i * n + j)]) + " " + fmt(M[2 * (i * n + j) + 1]));
      if (n <= 2) L.push(fmt(freq[k]) + " " + pairs.join(" "));
      else {
        for (let i = 0; i < n; i++) {
          const row = pairs.slice(i * n, (i + 1) * n);
          for (let c = 0; c < row.length; c += 4) L.push((i === 0 && c === 0 ? fmt(freq[k]) + " " : "  ") + row.slice(c, c + 4).join(" "));
        }
      }
    }
    return L.join("\n") + "\n";
  }

  // src/core/export.js
  var safe = (s) => String(s).replace(/[^\w$+-]/g, "_");
  var num = (v) => {
    if (v === null || v === void 0 || !Number.isFinite(v)) return null;
    const s = Number(v.toPrecision(10)).toString();
    return s;
  };
  function flatNetlist(circuit, meta = {}) {
    const L = [];
    const pins = circuit.pins.map((p) => safe(p.net));
    const name = safe(circuit.name) + (circuit.isTop ? "" : "_flat");
    L.push("* Aufgelöste Netzliste – erzeugt mit SIMONLATION SPICE Netlist Viewer");
    if (meta.file) L.push("* Quelle: " + meta.file + (circuit.isTop ? "" : ", Unterschaltung " + circuit.name));
    if (circuit.template) L.push("* Vorlage: " + circuit.template.name + " (" + (circuit.template.file || "") + ", Zeile " + circuit.template.line + ")");
    L.push("* Parameterwerte eingesetzt, Hierarchie aufgelöst. Ungeprüft gegen den Simulator.");
    if (!circuit.isTop) L.push(`.subckt ${name} ${pins.join(" ")}`);
    const nm = /* @__PURE__ */ new Map();
    for (const e of circuit.elements) nm.set(e.id, safe(e.full));
    for (const e of circuit.elements) {
      const nodes = e.nodes.map(safe).join(" ");
      if (["R", "L", "C"].includes(e.type)) {
        const v = num(e.value);
        const extra = e.params.map((p) => p.name + "=" + (num(p.value) ?? p.raw)).join(" ");
        L.push(`${nm.get(e.id)} ${nodes} ${v ?? e.valueRaw}${extra ? " " + extra : ""}${v === null ? " ; Wert nicht auswertbar" : ""}`);
      } else {
        const toks = e.text.split(/\s+/);
        const rest = toks.slice(1 + e.rawNodes.length).join(" ");
        L.push(`${nm.get(e.id)} ${nodes} ${rest}`.trim());
      }
    }
    for (const k of circuit.couplings) {
      if (k.inductors.length < 2) continue;
      const base2 = safe((k.path.length ? k.path.join(".") + "." : "") + k.name);
      const ids = k.inductors;
      if (ids.length === 2) {
        L.push(`${base2} ${nm.get(ids[0])} ${nm.get(ids[1])} ${num(k.k) ?? k.kRaw}`);
        continue;
      }
      let n = 0;
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
        L.push(`${base2}_${++n} ${nm.get(ids[i])} ${nm.get(ids[j])} ${num(k.k) ?? k.kRaw}`);
      }
    }
    if (!circuit.isTop) L.push(`.ends ${name}`);
    return L.join("\n") + "\n";
  }
  function variantsCSV(v, locale = "de") {
    const sep = locale === "de" ? ";" : ",";
    const fmt = (x) => x === null || x === void 0 ? "" : locale === "de" ? String(x).replace(".", ",") : String(x);
    const q = (s) => /[";,\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    const rows = [["Modell", ...v.cols].map(q).join(sep)];
    for (const r of v.rows) rows.push([q(r.name), ...v.cols.map((c) => fmt(r.values[c.toLowerCase()]?.value ?? ""))].join(sep));
    return "\uFEFF" + rows.join("\r\n") + "\r\n";
  }

  // src/core/model-json.js
  var MODEL_SCHEMA = "simonlation.spice-model/1";
  var MSG_PROTO = "simonlation.spice/1";
  async function sha256(text) {
    const c = globalThis.crypto && globalThis.crypto.subtle;
    if (!c) return null;
    const buf = await c.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  async function toModelJSON({ lib, circuit, edits, settings, tool, asy, layoutLines, touchstone, flat }) {
    const files = /* @__PURE__ */ new Set();
    if (circuit.file) files.add(circuit.file.id);
    for (const sc of circuit.scopes || []) if (sc.sub && sc.sub.fileId !== void 0) files.add(sc.sub.fileId);
    const sources = [];
    for (const id of files) {
      const f2 = lib.files[id];
      sources.push({ name: f2.name, kind: "netlist", sha256: await sha256(f2.text), text: f2.text });
    }
    if (asy) {
      const s = lib.symbols.find((x) => x === asy);
      if (s && s.text) sources.push({ name: s.fileName, kind: "asy", sha256: await sha256(s.text), text: s.text });
    }
    return {
      schema: MODEL_SCHEMA,
      created: (/* @__PURE__ */ new Date()).toISOString(),
      tool,
      model: {
        name: circuit.isTop ? null : circuit.name,
        top: !!circuit.isTop,
        file: circuit.file ? circuit.file.name : null,
        template: circuit.template ? { name: circuit.template.name, file: circuit.template.file, line: circuit.template.line } : null,
        pins: circuit.pins.map((p, i) => ({ index: i + 1, net: p.net, name: p.name, pin: asy?.pins?.[i]?.name ?? null, side: asy?.pins?.[i]?.side ?? null })),
        lines: (layoutLines || []).filter((l) => !l.side).map((l) => ({ left: l.left, right: l.right }))
      },
      edits: { params: { ...edits?.params || {} }, elements: { ...edits?.elements || {} }, disabled: [...edits?.disabled || []] },
      analysis: settings ? { f1: settings.f1, f2: settings.f2, perDecade: settings.ppd, z0: settings.z0, curves: settings.curves || [] } : null,
      flat: flat || null,
      touchstone: touchstone || null,
      sources
    };
  }
  function readModelJSON(obj) {
    if (!obj || obj.schema !== MODEL_SCHEMA) throw new Error("Kein " + MODEL_SCHEMA);
    if (!Array.isArray(obj.sources) || !obj.sources.length) throw new Error("Austauschdatei ohne Quellen");
    for (const s of obj.sources) if (typeof s.name !== "string" || typeof s.text !== "string") throw new Error("Quelle unvollständig");
    return {
      sources: obj.sources.map((s) => ({ name: s.name, text: s.text, sha256: s.sha256 || null })),
      model: obj.model || {},
      edits: { params: obj.edits?.params || {}, elements: obj.edits?.elements || {}, disabled: obj.edits?.disabled || [] },
      analysis: obj.analysis || null,
      touchstone: obj.touchstone || null
    };
  }

  // src/core/zip.js
  var MAX_ENTRIES = 5e3;
  var MAX_TOTAL = 200 * 1024 * 1024;
  async function readZip(buffer, inflateRaw) {
    const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
      if (dv.getUint32(i, true) === 101010256) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error("Keine gültige ZIP-Datei");
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    if (count > MAX_ENTRIES) throw new Error("ZIP hat zu viele Einträge");
    const files = [];
    let total = 0;
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 33639248) throw new Error("ZIP-Verzeichnis beschädigt");
      const flags = dv.getUint16(p + 8, true);
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const usize = dv.getUint32(p + 24, true);
      const nlen = dv.getUint16(p + 28, true);
      const xlen = dv.getUint16(p + 30, true);
      const clen = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const nameBytes = u8.subarray(p + 46, p + 46 + nlen);
      const name = new TextDecoder(flags & 2048 ? "utf-8" : "windows-1252").decode(nameBytes);
      p += 46 + nlen + xlen + clen;
      if (name.endsWith("/")) continue;
      if (name.includes("..")) continue;
      total += usize;
      if (total > MAX_TOTAL) throw new Error("ZIP entpackt zu groß");
      const lnlen = dv.getUint16(local + 26, true);
      const lxlen = dv.getUint16(local + 28, true);
      const start = local + 30 + lnlen + lxlen;
      const data = u8.subarray(start, start + csize);
      let bytes;
      if (method === 0) bytes = data.slice();
      else if (method === 8) bytes = await inflateRaw(data);
      else {
        files.push({ name, error: "Kompression " + method + " nicht unterstützt" });
        continue;
      }
      files.push({ name, bytes });
    }
    return files;
  }
  var CRC_T = null;
  function crc32(u8) {
    if (!CRC_T) {
      CRC_T = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c2 = n;
        for (let k = 0; k < 8; k++) c2 = c2 & 1 ? 3988292384 ^ c2 >>> 1 : c2 >>> 1;
        CRC_T[n] = c2 >>> 0;
      }
    }
    let c = 4294967295;
    for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ c >>> 8;
    return (c ^ 4294967295) >>> 0;
  }
  function writeZip(files) {
    const enc = new TextEncoder();
    const parts = [], central = [];
    let off = 0;
    for (const f2 of files) {
      const name = enc.encode(f2.name);
      const data = typeof f2.data === "string" ? enc.encode(f2.data) : f2.data;
      const crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 67324752, true);
      lh.setUint16(4, 20, true);
      lh.setUint16(6, 2048, true);
      lh.setUint16(8, 0, true);
      lh.setUint32(14, crc, true);
      lh.setUint32(18, data.length, true);
      lh.setUint32(22, data.length, true);
      lh.setUint16(26, name.length, true);
      parts.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 33639248, true);
      ch.setUint16(4, 20, true);
      ch.setUint16(6, 20, true);
      ch.setUint16(8, 2048, true);
      ch.setUint32(16, crc, true);
      ch.setUint32(20, data.length, true);
      ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true);
      ch.setUint32(42, off, true);
      central.push(new Uint8Array(ch.buffer), name);
      off += 30 + name.length + data.length;
    }
    const cdSize = central.reduce((s, p2) => s + p2.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 101010256, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true);
    end.setUint32(16, off, true);
    const all = [...parts, ...central, new Uint8Array(end.buffer)];
    const out = new Uint8Array(all.reduce((s, p2) => s + p2.length, 0));
    let p = 0;
    for (const a of all) {
      out.set(a, p);
      p += a.length;
    }
    return out;
  }

  // src/core/index.js
  var VERSION = "0.3.0";
  return __toCommonJS(index_exports);
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Netlist;
