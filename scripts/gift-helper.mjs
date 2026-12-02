// Helper para GENERAR bancos GIFT con escapes automáticos. No escribas .gift a mano.
//
//   import {single, multi, short, tf, code, writeBank} from '/ruta/a/scripts/gift-helper.mjs';
//   writeBank('banco-preguntas/tema1/t1-x.gift', [
//     single({id: 't1-x-01', text: `¿Qué imprime?\n${code('kotlin', 'println(1)')}`,
//             correct: '1', wrong: ['2', '3'], explain: 'Porque...'}),
//   ]);
//
// El texto admite Markdown (`código`, **negrita**, bloques ```lang). Sin líneas en blanco.
import fs from 'node:fs';
import path from 'node:path';

export const esc = (s) => s.replace(/[\\~=#{}:]/g, (c) => '\\' + c);

// Elimina las líneas en blanco del código (Moodle las trata como separador de preguntas).
export const code = (lang, src) =>
  '```' + lang + '\n' + src.split('\n').filter((l) => l.trim()).join('\n').replace(/\s+$/, '') + '\n```';

function checkText(id, label, s, {oneLine = false} = {}) {
  if (typeof s !== 'string' || !s.trim()) throw new Error(`[${id}] ${label} vacío`);
  if (oneLine && s.includes('\n')) throw new Error(`[${id}] ${label} debe ser de una línea: ${s}`);
  const lines = s.split('\n');
  lines.forEach((l, i) => {
    if (!l.trim()) throw new Error(`[${id}] línea en blanco en ${label} (línea ${i + 1}): Moodle la trata como separador`);
    if (l.startsWith('//')) throw new Error(`[${id}] línea que empieza por // en columna 0 en ${label}: "${l}". Sangra o reescribe.`);
  });
}

function head(id, text) {
  if (!/^[A-Za-z0-9][\w.-]*$/.test(id)) throw new Error(`id inválido: ${id}`);
  checkText(id, 'enunciado', text);
  return `::${id}::[markdown]${esc(text.trim())}{`;
}

function tail(id, explain) {
  if (!explain) return '}';
  checkText(id, 'explicación', explain);
  return `####${esc(explain.trim())}\n}`;
}

export function single({id, text, correct, wrong, explain}) {
  if (!Array.isArray(wrong) || wrong.length < 2) throw new Error(`[${id}] se necesitan >=2 incorrectas`);
  const all = [correct, ...wrong];
  all.forEach((o) => checkText(id, 'opción', o, {oneLine: true}));
  if (new Set(all.map((o) => o.trim())).size !== all.length) throw new Error(`[${id}] opciones repetidas`);
  return [head(id, text), `=${esc(correct)}`, ...wrong.map((w) => `~${esc(w)}`), tail(id, explain)].join('\n');
}

const WEIGHTS = {2: '50', 3: '33.33333', 4: '25', 5: '20'};
export function multi({id, text, correct, wrong, explain}) {
  if (!WEIGHTS[correct.length]) throw new Error(`[${id}] entre 2 y 5 correctas`);
  if (!wrong.length) throw new Error(`[${id}] falta alguna incorrecta`);
  [...correct, ...wrong].forEach((o) => checkText(id, 'opción', o, {oneLine: true}));
  return [head(id, text),
    ...correct.map((c) => `~%${WEIGHTS[correct.length]}%${esc(c)}`),
    ...wrong.map((w) => `~%-100%${esc(w)}`), tail(id, explain)].join('\n');
}

export function short({id, text, answers, explain}) {
  if (!answers?.length) throw new Error(`[${id}] sin respuestas`);
  answers.forEach((a) => checkText(id, 'respuesta', a, {oneLine: true}));
  return [head(id, text), ...answers.map((a) => `=${esc(a)}`), tail(id, explain)].join('\n');
}

export function tf({id, text, answer, explain}) {
  return [head(id, text).replace(/\{$/, '{' + (answer ? 'T' : 'F')), tail(id, explain)].join('\n');
}

export function writeBank(file, questions) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, questions.join('\n\n') + '\n');
  return questions.length;
}
