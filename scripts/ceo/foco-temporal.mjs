/**
 * Foco temporal de los agentes nocturnos (config/foco-nocturno.json).
 *
 * Mientras la fecha de la noche esté entre `desde` y `hasta` (inclusive, AAAA-MM-DD de Chile,
 * el mismo `nightId` de la noche), cada agente recibe al COMIENZO de su prompt un bloque que
 * le acota el trabajo a ese frente. Fuera del rango, o sin archivo, o con el archivo roto, no
 * agrega nada: los agentes vuelven solos a su labor normal sin que nadie tenga que acordarse.
 *
 * `noches` (opcional): noches de misión. { "AAAA-MM-DD": { pozoSemanal, finHora, agentes } } reemplaza SOLO esa
 * noche la cola de agentes, el pozo de cupo (fracción del semanal) y la hora tope para empezar trabajo. Lo pidió
 * Juanjo el 15-dic-2026 («que trabajen hasta gastar todo»): es por fecha, así el 5 % por noche sigue siendo la norma.
 */
import { existsSync, readFileSync } from 'node:fs';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
export const POZO_MAXIMO = 0.5;
/** Una misión puede correr de día (16-dic-2026, pedido de Juanjo), pero cierra antes de la noche normal de las 00:00. */
export const FIN_MAXIMO = '22:30';

/** Fecha de una noche: la segunda noche del mismo día se llama AAAA-MM-DD-2. */
const fechaDe = nightId => String(nightId).slice(0, 10);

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
  const fecha = fechaDe(nightId);
  return !!foco && FECHA.test(fecha) && foco.desde <= fecha && fecha <= foco.hasta;
}

/**
 * Misión de esa noche, o null (noche normal). Una misión mal escrita se ignora entera y avisa: es mejor
 * correr la noche de siempre que una cola a medias. Exige el nightId exacto: una segunda noche del mismo día
 * (AAAA-MM-DD-2) es una noche normal, así la misión no puede gastar dos veces.
 */
export function misionDe(foco, nightId, log = () => {}) {
  if (!focoVigente(foco, nightId)) return null;
  const m = foco.noches?.[nightId];
  if (!m) return null;
  const nombres = Array.isArray(m.agentes) ? m.agentes.map(a => a?.name) : [];
  const ok = m.pozoSemanal > 0 && m.pozoSemanal <= POZO_MAXIMO && HORA.test(m.finHora) && m.finHora <= FIN_MAXIMO
    && nombres.length > 0 && new Set(nombres).size === nombres.length
    && m.agentes.every(a => /^[a-z0-9-]+$/.test(a?.name ?? '') && ['feat', 'fix'].includes(a.prefix) && a.timeout > 0 && a.maxTurns > 0);
  if (!ok) { log(`⚠ Misión de la noche ${nightId} ignorada: pozoSemanal, finHora o agentes no son válidos.`); return null; }
  return m;
}

/** Bloque de prompt del foco para esa noche, o '' si no rige. */
export function bloqueFoco(foco, nightId) {
  if (!focoVigente(foco, nightId) || (foco.noches && !foco.noches[nightId])) return '';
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
