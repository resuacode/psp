import React, {useCallback, useEffect, useRef, useState} from 'react';
import clsx from 'clsx';
import CodeBlock from '@theme/CodeBlock';
import useBaseUrl from '@docusaurus/useBaseUrl';
import styles from './styles.module.css';

type QType = 'single' | 'multi' | 'short' | 'tf';

interface RawQuestion {
  id: string;
  type: QType;
  text: string;
  feedback: string;
  options?: {text: string; correct: boolean}[];
  answers?: string[];
  answer?: boolean;
}

interface Question extends RawQuestion {
  /** Opciones ya barajadas */
  options?: {text: string; correct: boolean}[];
}

type Answer = number[] | string | boolean | null;

interface Props {
  bank: string;
  count?: number;
}

const cache = new Map<string, RawQuestion[]>();

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function draw(bank: RawQuestion[], count: number): Question[] {
  return shuffle(bank)
    .slice(0, count)
    .map((q) => (q.options ? {...q, options: shuffle(q.options)} : q));
}

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function emptyAnswer(q: Question): Answer {
  if (q.type === 'multi') return [];
  if (q.type === 'short') return '';
  return null;
}

function hasAnswer(q: Question, a: Answer): boolean {
  if (q.type === 'multi') return (a as number[]).length > 0;
  if (q.type === 'short') return (a as string).trim() !== '';
  return a !== null;
}

function isCorrect(q: Question, a: Answer): boolean {
  switch (q.type) {
    case 'single':
      return a !== null && !!(q.options as {correct: boolean}[])[(a as number[])[0]]?.correct;
    case 'multi': {
      const sel = new Set(a as number[]);
      return (q.options as {correct: boolean}[]).every((o, i) => o.correct === sel.has(i));
    }
    case 'short': {
      const n = normalize(a as string);
      return (q.answers as string[]).some((x) => normalize(x) === n);
    }
    case 'tf':
      return a === q.answer;
  }
}

/** Texto de la respuesta válida para mostrar al alumno */
function correctText(q: Question): string {
  switch (q.type) {
    case 'single':
    case 'multi':
      return (q.options as {text: string; correct: boolean}[])
        .filter((o) => o.correct)
        .map((o) => o.text)
        .join(' · ');
    case 'short':
      return (q.answers as string[]).join(' / ');
    case 'tf':
      return q.answer ? 'Verdadero' : 'Falso';
  }
}

function answerText(q: Question, a: Answer): string {
  if (!hasAnswer(q, a)) return 'Sin responder';
  switch (q.type) {
    case 'single':
    case 'multi':
      return (a as number[]).map((i) => (q.options as {text: string}[])[i].text).join(' · ');
    case 'short':
      return a as string;
    case 'tf':
      return a ? 'Verdadero' : 'Falso';
  }
}

/* ---------- Mini render de Markdown: bloques de código, `código`, **negrita**, *cursiva* ---------- */

function Inline({text}: {text: string}) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (p.startsWith('`') && p.endsWith('`') && p.length > 2) return <code key={i}>{p.slice(1, -1)}</code>;
        if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>;
        if (p.startsWith('*') && p.endsWith('*') && p.length > 2) return <em key={i}>{p.slice(1, -1)}</em>;
        return <React.Fragment key={i}>{p}</React.Fragment>;
      })}
    </>
  );
}

function Md({text, inline = false}: {text: string; inline?: boolean}) {
  if (inline) return <Inline text={text} />;
  const chunks = text.split(/```(\w*)\n([\s\S]*?)\n?```/g);
  const out: React.ReactNode[] = [];
  for (let i = 0; i < chunks.length; i += 3) {
    const prose = chunks[i].trim();
    if (prose) {
      prose.split('\n').forEach((line, k) => out.push(<p key={`p${i}-${k}`} className={styles.prose}><Inline text={line} /></p>));
    }
    if (i + 2 < chunks.length) {
      out.push(
        <CodeBlock key={`c${i}`} language={chunks[i + 1] || 'text'}>
          {chunks[i + 2]}
        </CodeBlock>,
      );
    }
  }
  return <>{out}</>;
}

/* ---------- Componente ---------- */

export default function Quiz({bank, count = 10}: Props) {
  const url = useBaseUrl(`/quiz/${bank}.json`);
  const [phase, setPhase] = useState<'intro' | 'loading' | 'error' | 'quiz' | 'results'>('intro');
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [checked, setChecked] = useState<boolean[]>([]);
  const [idx, setIdx] = useState(0);
  const [total, setTotal] = useState(0);
  const headingRef = useRef<HTMLLegendElement>(null);
  const resultsRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  const start = useCallback((raw: RawQuestion[]) => {
    const qs = draw(raw, count);
    setQuestions(qs);
    setAnswers(qs.map(emptyAnswer));
    setChecked(qs.map(() => false));
    setIdx(0);
    setTotal(raw.length);
    setPhase('quiz');
  }, [count]);

  const begin = useCallback(async () => {
    const hit = cache.get(bank);
    if (hit) { start(hit); return; }
    setPhase('loading');
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      cache.set(bank, data.questions);
      start(data.questions);
    } catch {
      setPhase('error');
    }
  }, [bank, url, start]);

  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    if (phase === 'quiz') headingRef.current?.focus();
    if (phase === 'results') resultsRef.current?.focus();
  }, [phase, idx]);

  const setAnswer = (a: Answer) => setAnswers((prev) => prev.map((x, i) => (i === idx ? a : x)));

  if (phase === 'intro' || phase === 'loading' || phase === 'error') {
    return (
      <section className={styles.quiz} aria-label="Test de autoevaluación">
        <p className={styles.introText}>
          Test de autoevaluación: preguntas al azar sobre este contenido. Tus respuestas no se guardan ni se envían a ningún sitio.
        </p>
        <button type="button" className="button button--primary button--lg" onClick={begin} disabled={phase === 'loading'}>
          {phase === 'loading' ? 'Cargando…' : 'Empezar'}
        </button>
        <div role="alert">
          {phase === 'error' && <p className={styles.error}>No se pudo cargar el test. Inténtalo de nuevo.</p>}
        </div>
      </section>
    );
  }

  if (phase === 'results') {
    const ok = questions.map((q, i) => isCorrect(q, answers[i]));
    const score = ok.filter(Boolean).length;
    const pct = Math.round((score / questions.length) * 100);
    return (
      <section className={styles.quiz} aria-label="Resultados del test">
        <h3 ref={resultsRef} tabIndex={-1} className={styles.resultsTitle}>Resultado</h3>
        <p className={styles.score} aria-live="polite">
          <strong>{score}</strong> de {questions.length} aciertos ({pct} %)
        </p>
        <div className={styles.bar} aria-hidden="true"><div className={styles.barFill} style={{width: `${pct}%`}} /></div>
        <h4>Repaso</h4>
        <ol className={styles.review}>
          {questions.map((q, i) => (
            <li key={q.id} className={clsx(styles.reviewItem, ok[i] ? styles.ok : styles.ko)}>
              <div className={styles.reviewHead}>
                <span className={styles.badge}>{ok[i] ? '✓ Correcta' : '✗ Incorrecta'}</span>
              </div>
              <Md text={q.text} />
              {!ok[i] && <p><strong>Tu respuesta:</strong> <Md text={answerText(q, answers[i])} inline /></p>}
              <p><strong>Respuesta válida:</strong> <Md text={correctText(q)} inline /></p>
              {q.feedback && <p className={styles.explain}><Md text={q.feedback} inline /></p>}
            </li>
          ))}
        </ol>
        <button type="button" className="button button--primary" onClick={() => start(cache.get(bank) as RawQuestion[])}>
          Reintentar
        </button>
      </section>
    );
  }

  const q = questions[idx];
  const a = answers[idx];
  const done = checked[idx];
  const good = done && isCorrect(q, a);
  const last = idx === questions.length - 1;
  const name = `${bank}-${idx}`;

  return (
    <section className={styles.quiz} aria-label="Test de autoevaluación">
      <p className={styles.progress}>
        Pregunta {idx + 1} de {questions.length}
        <span className={styles.bankSize}> · banco de {total}</span>
      </p>
      <fieldset className={styles.fieldset}>
        <legend ref={headingRef} tabIndex={-1} className={styles.legend}>
          <Md text={q.text} />
        </legend>
        {(q.type === 'single' || q.type === 'multi') && (
          <div className={styles.options}>
            {(q.options as {text: string; correct: boolean}[]).map((o, i) => {
              const sel = q.type === 'multi' ? (a as number[]).includes(i) : (a as number[] | null)?.[0] === i;
              return (
                <label
                  key={i}
                  className={clsx(styles.option, sel && styles.selected, done && o.correct && styles.optOk, done && sel && !o.correct && styles.optKo)}>
                  <input
                    type={q.type === 'multi' ? 'checkbox' : 'radio'}
                    name={name}
                    checked={sel}
                    disabled={done}
                    onChange={() => {
                      if (q.type === 'multi') {
                        const cur = a as number[];
                        setAnswer(cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]);
                      } else setAnswer([i]);
                    }}
                  />
                  <span><Md text={o.text} inline /></span>
                </label>
              );
            })}
          </div>
        )}
        {q.type === 'tf' && (
          <div className={styles.options}>
            {[true, false].map((v) => (
              <label
                key={String(v)}
                className={clsx(styles.option, a === v && styles.selected, done && q.answer === v && styles.optOk, done && a === v && q.answer !== v && styles.optKo)}>
                <input type="radio" name={name} checked={a === v} disabled={done} onChange={() => setAnswer(v)} />
                <span>{v ? 'Verdadero' : 'Falso'}</span>
              </label>
            ))}
          </div>
        )}
        {q.type === 'short' && (
          <div className={styles.shortWrap}>
            <label htmlFor={name} className={styles.shortLabel}>Tu respuesta</label>
            <input
              id={name}
              type="text"
              className={styles.shortInput}
              value={a as string}
              disabled={done}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              onChange={(e) => setAnswer(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !done && hasAnswer(q, a)) { e.preventDefault(); setChecked((c) => c.map((x, i) => (i === idx ? true : x))); } }}
            />
          </div>
        )}
        {q.type === 'multi' && !done && <p className={styles.hint}>Marca todas las correctas.</p>}
      </fieldset>

      <div aria-live="polite" className={styles.live}>
        {done && (
          <div className={clsx(styles.feedback, good ? styles.ok : styles.ko)}>
            <p className={styles.verdict}>{good ? '✓ Correcta' : '✗ Incorrecta'}</p>
            {!good && <p><strong>Respuesta válida:</strong> <Md text={correctText(q)} inline /></p>}
            {q.feedback && <p className={styles.explain}><Md text={q.feedback} inline /></p>}
          </div>
        )}
      </div>

      <div className={styles.actions}>
        {!done ? (
          <button
            type="button"
            className="button button--primary"
            disabled={!hasAnswer(q, a)}
            onClick={() => setChecked((c) => c.map((x, i) => (i === idx ? true : x)))}>
            Comprobar
          </button>
        ) : (
          <button
            type="button"
            className="button button--primary"
            onClick={() => (last ? setPhase('results') : setIdx(idx + 1))}>
            {last ? 'Ver resultados' : 'Siguiente'}
          </button>
        )}
      </div>
    </section>
  );
}
