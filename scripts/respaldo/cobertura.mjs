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
 * El respaldo del que sale entera una tabla, o null si ninguno la trae con filas. Para una copia de `respaldos` es el
 * más reciente entre los que tienen MÁS filas: no cambia después de tomada, así que uno con menos es una copia recortada.
 * Para el resto, el más reciente con filas (ahí borrar es normal).
 */
function mejorManifiesto(manifiestos, tabla) {
  const filas = m => m.tablas?.[tabla]?.filas ?? 0
  const minimo = tabla.startsWith('respaldos.') ? Math.max(1, ...manifiestos.map(filas)) : 1
  return manifiestos.findLast(m => filas(m) >= minimo) ?? null
}

/**
 * Copias de `respaldos` que hoy tienen menos filas que en algún respaldo guardado. Si una copia encoge, alguien la vació,
 * y es el único lugar donde vive ese dato. Se compara con todos los respaldos y no solo con el de ayer: así avisa todos
 * los días hasta que se restaure, y como ese respaldo queda incompleto, la retención no borra el que la trae entera.
 * Una copia que se elimina con DROP no entra acá (la avisa `avisosDeCobertura`, un solo día; si era la última, hay que
 * eliminar también el schema, que vacío avisa siempre): esa es la salida si ya no hace falta. Recortarla a propósito deja
 * el aviso encendido y la retención detenida.
 *
 * @param {object} p
 * @param {Record<string, { filas: number }>} p.tablas  las exportadas hoy, como quedan en el manifiesto.
 * @param {{ dia: string, tablas?: Record<string, { filas?: number }> }[]} p.manifiestos  los anteriores, por día.
 * @returns {string[]}
 */
export function avisosDeCopiasEncogidas({ tablas = {}, manifiestos = [] }) {
  return Object.entries(tablas).flatMap(([t, { filas }]) => {
    if (!t.startsWith('respaldos.')) return []
    const mejor = mejorManifiesto(manifiestos, t)
    if (!mejor || filas >= mejor.tablas[t].filas) return []
    return [`${t} tiene ${filas} filas y el ${mejor.dia} tenía ${mejor.tablas[t].filas}: la copia perdió datos. Se recupera con restaurar.mjs --fecha ${mejor.dia}.`]
  })
}

/**
 * ¿Lo que ya se guardó HOY de una copia de `respaldos` es más completo que lo que trae esta corrida? Una segunda corrida
 * el mismo día sobrescribe los archivos: si la copia nació hoy y se vació entre medio, el de la mañana es el único entero.
 *
 * @param {string} tabla
 * @param {number} filas  las que trae esta corrida; 0 si su consulta falló.
 * @param {{ tablas?: Record<string, { filas?: number }> } | null} deHoy  el manifiesto de la corrida anterior de hoy.
 */
export function conservarElDeHoy(tabla, filas, deHoy) {
  return tabla.startsWith('respaldos.') && (deHoy?.tablas?.[tabla]?.filas ?? 0) > filas
}

/**
 * La fecha de la que restaurar una tabla cuando no se pide una (criterio: `mejorManifiesto`). El día más reciente puede
 * no servir: un respaldo fallido con manifiesto vacío, una tabla que ya no estaba o una copia recortada.
 *
 * @param {{ dia: string, tablas?: Record<string, { filas?: number }> }[]} manifiestos  ordenados por día.
 * @param {string} tabla
 * @returns {string | null}
 */
export function ultimaFechaConTabla(manifiestos, tabla) {
  return mejorManifiesto(manifiestos, tabla)?.dia ?? null
}
