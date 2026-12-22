/**
 * ¿El respaldo de hoy cubre lo que cubría ayer?
 *
 * Vive aparte de `respaldo-diario.mjs` porque ese archivo corre al importarse (top-level await), así
 * que no se puede probar: acá la lógica es pura y tiene canario propio (`cobertura.test.mjs`). Es el
 * guard que decide si un respaldo se declara completo, y un guard sin test es una promesa.
 *
 * Devuelve mensajes para `_manifiesto.json` → `errores`, NO excepciones: eso deja el día
 * `completo: false` (la retención no purga los respaldos buenos y el script avisa por Telegram) y
 * además deja que se dumpee todo el resto. Un `throw` cambiaba un hueco parcial por no tener
 * respaldo de NADA —ni `public` ni `auth`— todos los días hasta que alguien lo notara.
 */

/**
 * @param {object} p
 * @param {string[]} p.schemasExistentes  schemas de `SCHEMAS_RESPALDADOS` que EXISTEN en la base
 *   (preguntado a `pg_namespace`, no a `information_schema.schemata`, que filtra por privilegios y
 *   haría al guard tan ciego como al bug que busca). Uno que todavía no existe no es error: hasta
 *   que su migración corra no hay nada que respaldar.
 * @param {string[]} p.tablas  las tablas que se van a respaldar hoy, como `schema.tabla`.
 * @param {{ dia: string, tablas: Record<string, unknown> } | null} p.previo  manifiesto del último
 *   respaldo anterior a hoy, o null si es el primero.
 * @returns {string[]} avisos, vacío si la cobertura está igual o mejor que ayer.
 */
export function avisosDeCobertura({ schemasExistentes = [], tablas = [], previo = null }) {
  const avisos = []

  // (1) Un schema que existe pero no aportó ninguna tabla. `information_schema.tables` solo muestra
  // lo que el rol ve: si alguien dropea la tabla de respaldo, renombra el schema o `exec_sql` deja
  // de correr como su dueño, la consulta devuelve las de `public` y el respaldo se guardaría
  // completo sin ese schema adentro. Con `respaldos` eso es grave: ahí viven las copias que toma una
  // migración antes de anular datos, el ÚNICO lugar donde queda ese dato.
  for (const s of schemasExistentes) {
    if (!tablas.some(t => t.startsWith(`${s}.`))) {
      avisos.push(`el schema ${s} existe pero no aportó ninguna tabla: o quedó sin tablas, o este rol dejó de verlas. El respaldo de hoy NO cubre ese dato.`)
    }
  }

  // (2) Tablas que estaban en el último respaldo y hoy no aparecen. Sin esto el guard (1) tiene la
  // tolerancia del tamaño del error: con tres copias en `respaldos` y dos dropeadas, basta UNA para
  // que el schema "aporte tablas" y el respaldo pase verde. Un DROP a propósito (una migración que
  // limpia una copia ya devuelta a producción) avisa una sola vez: mañana el manifiesto de
  // referencia ya no la lista.
  if (previo && previo.tablas) {
    const hoy = new Set(tablas)
    const perdidas = Object.keys(previo.tablas).filter(t => !hoy.has(t))
    if (perdidas.length) {
      avisos.push(`estas tablas estaban en el respaldo del ${previo.dia} y hoy no aparecen: ${perdidas.join(', ')}. Si fue un DROP a propósito, este aviso no se repite mañana.`)
    }
  }

  return avisos
}

/**
 * Copias de `respaldos` que hoy tienen menos filas que en el último respaldo. Una copia no cambia después de tomada:
 * si encoge, alguien la vació, y es el único lugar donde vive ese dato. En `public` y `auth` borrar filas es normal, así
 * que ahí no se mira. Va aparte porque las filas se conocen recién al exportar.
 *
 * @param {object} p
 * @param {Record<string, { filas: number }>} p.tablas  las exportadas hoy, como quedan en el manifiesto.
 * @param {{ dia: string, tablas?: Record<string, { filas?: number }> } | null} p.previo
 * @returns {string[]}
 */
export function avisosDeCopiasEncogidas({ tablas = {}, previo = null }) {
  return Object.entries(tablas)
    .filter(([t, { filas }]) => t.startsWith('respaldos.') && filas < (previo?.tablas?.[t]?.filas ?? 0))
    .map(([t, { filas }]) => `${t} tiene ${filas} filas y el ${previo.dia} tenía ${previo.tablas[t].filas}: la copia perdió datos. Se recupera con restaurar.mjs --fecha ${previo.dia}.`)
}

/**
 * La fecha de la que restaurar una tabla cuando no se pide una: la última cuyo manifiesto la trae con filas. El día más
 * reciente puede no servir (respaldo fallido con manifiesto vacío, o una tabla que ya no estaba). null si ninguna la trae.
 *
 * @param {{ dia: string, tablas?: Record<string, { filas?: number }> }[]} manifiestos  ordenados por día.
 * @param {string} tabla
 * @returns {string | null}
 */
export function ultimaFechaConTabla(manifiestos, tabla) {
  return manifiestos.findLast(m => (m.tablas?.[tabla]?.filas ?? 0) > 0)?.dia ?? null
}
