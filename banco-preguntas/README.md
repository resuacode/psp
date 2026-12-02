# Bancos de preguntas (tests de autoevaluación)

Los bancos son ficheros **GIFT compatibles con Moodle**. Están fuera de `docs/`, por lo que **no aparecen en las páginas ni en el buscador**.

```
banco-preguntas/<carpeta-por-tema>/<id-del-banco>.gift
```

- El **nombre del fichero sin extensión es el id del banco** (`t4-s4-programacion-segura`). Debe ser **único en todo el repo**; los ids de pregunta también.
- Convención de ids: `t1-general`, `t2-s4-sincronizacion` (subsección), y preguntas `<prefijo>-NN` (`t4-s4-01`, `t4-g-01`).
- `node scripts/build-quizzes.mjs` convierte cada banco en `static/quiz/<id>.json` (carpeta ignorada por git). Se ejecuta solo en `npm start` y `npm run build`. Si una pregunta está mal escrita, el build falla indicando banco e id.

## Uso en un MDX

```mdx
import Quiz from '@site/src/components/Quiz';

## Test de autoevaluación

<Quiz bank="t4-s4-programacion-segura" count={10} />
```

Subsección: 10 preguntas de un banco de ~30. Tema: 15 preguntas de un banco de 30-40 (preguntas transversales).

## Formato soportado

```gift
::id-unico::[markdown]Enunciado con `código` y bloques de código{
=correcta
~incorrecta
~incorrecta
####Explicación (retroalimentación general)
}
```

| Tipo | Sintaxis |
|------|----------|
| Opción única | una `=` y varias `~` (sin pesos) |
| Opción múltiple | `~%50%correcta` (los pesos positivos suman 100) e incorrectas `~%-100%` |
| Respuesta corta | solo `=resp1` `=resp2` (se ignoran mayúsculas, tildes y espacios extra) |
| Verdadero/falso | `{T}` o `{F}` |

**No soportado:** emparejamiento (todas las `=` con `->`), numéricas, redacción, retroalimentación por opción (`#`).

### Reglas importantes

- **Escapar con `\`** los caracteres `~ = # { } :` y `\`, también dentro del código.
- **Sin líneas en blanco** en el enunciado ni en el código (Moodle las toma como separador de preguntas).
- **Sin líneas que empiecen por `//` en la columna 0** (Moodle las toma como comentario).
- Una opción por línea.
- Un `->` suelto (lambdas, flechas) no es emparejamiento; solo lo es si **todas** las `=` lo llevan.

## No escribas los `.gift` a mano

Genéralos con `scripts/gift-helper.mjs`, que escapa y valida automáticamente:

```js
import {single, multi, short, tf, code, writeBank} from '/ruta/al/repo/scripts/gift-helper.mjs';

writeBank('banco-preguntas/tema1-fundamentos/t1-ejemplo.gift', [
  single({id: 't1-e-01', text: `¿Qué imprime?\n${code('kotlin', 'println(1 + 1)')}`,
          correct: '2', wrong: ['11', '1', 'Error'], explain: 'Suma de enteros.'}),
  multi({id: 't1-e-02', text: 'Marca las correctas', correct: ['a', 'b'], wrong: ['c'], explain: '...'}),
  short({id: 't1-e-03', text: 'Palabra clave para...', answers: ['val'], explain: '...'}),
  tf({id: 't1-e-04', text: 'Enunciado', answer: true, explain: '...'}),
]);
```

`code()` elimina las líneas en blanco del fragmento. Evita empezar una línea de código con `//` (sangra o reescribe). `multi` admite de 2 a 5 correctas.

## Importar en Moodle

Banco de preguntas → **Importar** → formato **GIFT** → seleccionar el `.gift`. Los enunciados usan `[markdown]`.

## Nota de seguridad

El sitio es estático: las respuestas viajan al navegador en el JSON (`/quiz/<banco>.json`). No se muestran, pero un alumno que abra las herramientas de desarrollo podría verlas. Es un test de autoevaluación, no un examen.
