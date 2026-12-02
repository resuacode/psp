#!/usr/bin/env node
// Convierte los bancos GIFT de banco-preguntas/**/*.gift en static/quiz/<banco>.json
// Sin dependencias. Si algo está mal escrito, falla indicando banco e id.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'banco-preguntas');
const OUT = path.join(ROOT, 'static', 'quiz');
const SPECIAL = '\\~=#{}:';

class GiftError extends Error {}

/** Busca la primera aparición sin escapar de `pred` desde `from`. */
function findUnescaped(s, test, from = 0) {
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (test(s, i)) return i;
  }
  return -1;
}

function unescape(s) {
  return s.replace(/\\([\s\S])/g, (m, c) => (SPECIAL.includes(c) ? c : m));
}

function walk(dir) {
  const res = [];
  for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) res.push(...walk(p));
    else if (e.name.endsWith('.gift')) res.push(p);
  }
  return res.sort();
}

function parseWeight(s) {
  const m = s.match(/^%(-?\d+(?:\.\d+)?)%/);
  return m ? {weight: parseFloat(m[1]), rest: s.slice(m[0].length)} : {weight: null, rest: s};
}

function parseQuestion(block) {
  const head = block.match(/^::([^:\s][^:]*)::(?:\[(\w+)\])?([\s\S]*)$/);
  if (!head) throw new GiftError('no empieza por ::id::');
  const id = head[1].trim();
  const fail = (msg) => { throw new GiftError(`[${id}] ${msg}`); };
  if (!/^[A-Za-z0-9][\w.-]*$/.test(id)) fail('id inválido (solo letras, números, _ . -)');
  if (head[2] && head[2] !== 'markdown') fail(`formato [${head[2]}] no soportado (usa [markdown])`);
  const rest = head[3];
  const open = findUnescaped(rest, (s, i) => s[i] === '{');
  if (open < 0) fail('falta { (las preguntas de redacción no están soportadas)');
  let close = -1;
  for (let i = rest.length - 1; i > open; i--) {
    if (rest[i] === '}' && (rest.slice(0, i).match(/\\*$/)[0].length % 2 === 0)) { close = i; break; }
  }
  if (close < 0) fail('falta }');
  if (rest.slice(close + 1).trim()) fail('texto después de } no soportado');
  const text = unescape(rest.slice(0, open)).trim();
  if (!text) fail('enunciado vacío');
  let body = rest.slice(open + 1, close);

  let feedback = '';
  const fb = findUnescaped(body, (s, i) => s.startsWith('####', i));
  if (fb >= 0) { feedback = unescape(body.slice(fb + 4)).trim(); body = body.slice(0, fb); }
  if (findUnescaped(body, (s, i) => s[i] === '#') >= 0) fail('retroalimentación por opción (#) no soportada; usa ####');
  body = body.trim();

  const q = {id, text, feedback};
  if (/^(T|F|TRUE|FALSE)$/.test(body)) {
    q.type = 'tf';
    q.answer = body[0] === 'T';
    return q;
  }
  // Separa opciones por = y ~ sin escapar
  const marks = [];
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '\\') { i++; continue; }
    if (body[i] === '=' || body[i] === '~') marks.push(i);
  }
  if (!marks.length) fail('el bloque de respuestas no tiene opciones (= / ~) ni es {T}/{F}');
  if (body.slice(0, marks[0]).trim()) fail('texto inesperado antes de la primera opción');
  const opts = marks.map((m, k) => {
    const raw = body.slice(m + 1, k + 1 < marks.length ? marks[k + 1] : body.length).trim();
    const {weight, rest: t} = parseWeight(raw);
    return {kind: body[m], weight, text: unescape(t).trim(), rawText: t};
  });
  if (opts.some((o) => !o.text)) fail('opción vacía');
  const eqs = opts.filter((o) => o.kind === '=');
  const tildes = opts.filter((o) => o.kind === '~');

  if (!tildes.length) {
    if (eqs.every((o) => o.rawText.includes('->'))) fail('las preguntas de emparejamiento no están soportadas');
    if (eqs.some((o) => o.weight !== null)) fail('respuesta corta: no se admiten pesos');
    if (/^[-+]?\d/.test(eqs[0].text) && eqs.some((o) => /#/.test(o.text))) fail('numéricas no soportadas');
    q.type = 'short';
    q.answers = eqs.map((o) => o.text);
    return q;
  }
  const weighted = opts.some((o) => o.weight !== null);
  if (!weighted) {
    if (eqs.length !== 1) fail(`opción única: debe haber exactamente una = (hay ${eqs.length})`);
    if (tildes.length < 2) fail('opción única: se necesitan al menos 2 incorrectas');
    q.type = 'single';
    q.options = opts.map((o) => ({text: o.text, correct: o.kind === '='}));
    return q;
  }
  if (eqs.length) fail('opción múltiple: usa solo ~%peso% (sin =)');
  if (opts.some((o) => o.weight === null)) fail('opción múltiple: todas las opciones deben llevar peso');
  const pos = opts.filter((o) => o.weight > 0);
  const neg = opts.filter((o) => o.weight <= 0);
  if (opts.some((o) => o.weight < 0 && o.weight !== -100)) fail('opción múltiple: las incorrectas deben ser ~%-100%');
  if (opts.some((o) => o.weight === 0)) fail('opción múltiple: peso 0 no soportado (usa -100)');
  const sum = pos.reduce((a, o) => a + o.weight, 0);
  if (Math.abs(sum - 100) > 0.05) fail(`opción múltiple: los pesos positivos suman ${sum}, deben sumar 100`);
  if (pos.length < 2) fail('opción múltiple: se necesitan al menos 2 correctas');
  if (!neg.length) fail('opción múltiple: se necesita al menos una incorrecta');
  q.type = 'multi';
  q.options = opts.map((o) => ({text: o.text, correct: o.weight > 0}));
  return q;
}

function parseBank(file, content) {
  const lines = content.replace(/\r\n?/g, '\n').split('\n').filter((l) => !l.startsWith('//'));
  const blocks = lines.join('\n').split(/\n[ \t]*\n/).map((b) => b.trim()).filter(Boolean);
  return blocks.map((b, i) => {
    try { return parseQuestion(b); }
    catch (e) {
      if (!(e instanceof GiftError)) throw e;
      const idm = b.match(/^::([^:]*)::/);
      throw new GiftError(`${path.relative(ROOT, file)} (pregunta ${i + 1}, id ${idm ? idm[1] : '?'}): ${e.message}`);
    }
  });
}

function main() {
  if (!fs.existsSync(SRC)) { console.log('build-quizzes: no hay banco-preguntas/'); return; }
  fs.rmSync(OUT, {recursive: true, force: true});
  fs.mkdirSync(OUT, {recursive: true});
  const files = walk(SRC);
  const bankIds = new Map();
  const qIds = new Map();
  let total = 0;
  for (const f of files) {
    const bank = path.basename(f, '.gift');
    if (bankIds.has(bank)) throw new GiftError(`id de banco duplicado "${bank}": ${path.relative(ROOT, f)} y ${bankIds.get(bank)}`);
    bankIds.set(bank, path.relative(ROOT, f));
    const questions = parseBank(f, fs.readFileSync(f, 'utf8'));
    for (const q of questions) {
      if (qIds.has(q.id)) throw new GiftError(`${bank}: id de pregunta duplicado "${q.id}" (ya en ${qIds.get(q.id)})`);
      qIds.set(q.id, bank);
    }
    fs.writeFileSync(path.join(OUT, `${bank}.json`), JSON.stringify({id: bank, questions}));
    total += questions.length;
  }
  console.log(`build-quizzes: ${files.length} bancos, ${total} preguntas -> static/quiz/`);
}

try { main(); }
catch (e) {
  if (e instanceof GiftError) { console.error(`\nERROR build-quizzes: ${e.message}\n`); process.exit(1); }
  throw e;
}
