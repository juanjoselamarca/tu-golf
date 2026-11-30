/**
 * Foco temporal de los agentes nocturnos (config/foco-nocturno.json).
 *
 * Mientras la fecha de la noche esté entre `desde` y `hasta` (inclusive, AAAA-MM-DD de Chile,
 * el mismo `nightId` de la noche), cada agente recibe al COMIENZO de su prompt un bloque que
 * le acota el trabajo a ese frente. Fuera del rango, o sin archivo, o con el archivo roto, no
 * agrega nada: los agentes vuelven solos a su labor normal sin que nadie tenga que acordarse.
 */
import { existsSync, readFileSync } from 'node:fs';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Lee y valida el foco. Devuelve null si no hay archivo o no es válido (y avisa por `log`). */
export function leerFoco(path, log = () => {}) {
  if (!existsSync(path)) return null;
  try {
    const f = JSON.parse(readFileSync(path, 'utf8'));
    const ok = FECHA.test(f.desde) && FECHA.test(f.hasta) && f.desde <= f.hasta
      && typeof f.titulo === 'string' && Array.isArray(f.instrucciones) && f.instrucciones.length > 0
      && f.instrucciones.every(i => typeof i === 'string');
    if (!ok) { log(`⚠ Foco temporal ignorado: ${path} no tiene desde/hasta/titulo/instrucciones válidos.`); return null; }
    return f;
  } catch (e) {
    log(`⚠ Foco temporal ignorado: ${path} no es JSON válido (${e.message}).`);
    return null;
  }
}

/** ¿Rige el foco en la noche `nightId` (AAAA-MM-DD)? */
export function focoVigente(foco, nightId) {
  return !!foco && FECHA.test(nightId) && foco.desde <= nightId && nightId <= foco.hasta;
}

/** Bloque de prompt del foco para esa noche, o '' si no rige. */
export function bloqueFoco(foco, nightId) {
  if (!focoVigente(foco, nightId)) return '';
  return [
    `## FOCO TEMPORAL DE ESTA NOCHE (vigente hasta el ${foco.hasta}, inclusive) — ${foco.titulo}`,
    '',
    'Esto acota el área de tu trabajo y pesa más que las prioridades de tu prompt de abajo.',
    'NO cambia night-rules ni merge-rule: esas reglas siguen igual.',
    '',
    ...foco.instrucciones.map(i => `- ${i}`),
    '',
    '---',
    '',
  ].join('\n');
}
