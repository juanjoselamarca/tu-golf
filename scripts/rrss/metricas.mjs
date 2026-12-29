// La revisión semanal de RRSS: qué dicen los números propios y qué está rindiendo en golf.
//
// Hasta el 22-dic-2026 las métricas se anotaban a mano en `estrategia-viva.md`, tarde (las
// lecturas de 72 h y 7 días de las piezas 2 y 3 nunca se hicieron) y ninguna decidía qué se
// producía después. Este script guarda las lecturas como datos y saca de ahí el punto de partida
// de la próxima idea. No publica ni lee Instagram: los números entran desde Chrome, y cuando
// exista el token de Meta entrarán por la API a este mismo archivo.
//
//   node scripts/rrss/metricas.mjs                       revisión: qué repetir, qué enfriar, qué falta leer
//   node scripts/rrss/metricas.mjs --pieza <link> <publicada ISO> "<tema>"
//   node scripts/rrss/metricas.mjs --lectura <link> '<json>'
//   node scripts/rrss/metricas.mjs --radar <archivo.json>   reels de otras cuentas que rompieron su mediana
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { idDeLink } from './referencias.mjs'

const AQUI = path.dirname(fileURLToPath(import.meta.url))
export const RUTA_METRICAS = path.join(AQUI, 'metricas', 'propias.json')

/** Las cuentas que mira el radar. Las eligió Juanjo el 19-nov-2026 (estrategia-viva.md). */
export const CUENTAS_RADAR = ['arccosgolf', '18birdiesapp', 'thegrintgolf', 'mygolfspy', 'golf_com', 'golfdigest']

/** Con menos espectadores que esto, una tasa es ruido: 1 guardado sobre 49 personas ya es un 2 %. */
export const MIN_ESPECTADORES = 300
/** Cuántas veces sobre (o bajo) la mediana hay que estar para que valga la pena mirarlo. */
export const FACTOR_REPETIR = 2
export const FACTOR_ENFRIAR = 0.5
/** Cuántas veces la mediana de SU cuenta tiene que hacer un reel ajeno para entrar al radar. */
export const FACTOR_RADAR = 2
/** Las lecturas que toda pieza tiene que tener, en días desde que se publicó, y su holgura. */
export const HITOS = [
  { nombre: '72 h', dias: 3, hasta: 5 },
  { nombre: '7 días', dias: 7, hasta: 10 },
]
/** Una lectura perdida no se recupera: se avisa una semana y después solo se cuenta. */
export const DIAS_AVISO_PERDIDA = 7

const DIA_MS = 86_400_000
const CAMPOS = ['visualizaciones', 'espectadores', 'me_gusta', 'comentarios', 'guardados', 'compartidos', 'seguidores']

export function mediana(valores) {
  if (!valores.length) return null
  const v = [...valores].sort((a, b) => a - b)
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}

/** La señal que reparte un reel a gente que no nos sigue: se manda o se guarda, por espectador. */
export function fuerza(lectura) {
  return (lectura.compartidos + lectura.guardados) / lectura.espectadores
}

export function ultimaLectura(pieza) {
  return [...pieza.lecturas].sort((a, b) => a.fecha.localeCompare(b.fecha)).at(-1) ?? null
}

/** Las lecturas de 72 h y 7 días que tocan ahora o que se pasaron sin hacerse. */
export function lecturasPendientes(piezas, ahora = new Date()) {
  const edad = (pieza, fecha) => (new Date(fecha) - new Date(pieza.publicada)) / DIA_MS
  return piezas.flatMap((p) =>
    HITOS.filter((h) => edad(p, ahora) >= h.dias)
      .filter((h) => !p.lecturas.some((l) => edad(p, l.fecha) >= h.dias && edad(p, l.fecha) <= h.hasta))
      .map((h) => ({
        id: p.id,
        tema: p.tema,
        hito: h.nombre,
        perdida: edad(p, ahora) > h.hasta,
        vieja: edad(p, ahora) > h.hasta + DIAS_AVISO_PERDIDA,
      })),
  )
}

/**
 * La lectura con la que se compara una pieza: la de 7 días (dentro de su holgura), porque los
 * compartidos se juntan al principio y el alcance tardío viene de explorar; una pieza leída a 7 días
 * no se puede comparar con otra leída a 30. Sin lectura de 7 días, la última, marcada `fueraDeHito`.
 */
export function lecturaComparable(pieza) {
  const h = HITOS.at(-1)
  const edad = (l) => (new Date(l.fecha) - new Date(pieza.publicada)) / DIA_MS
  const enHito = pieza.lecturas.filter((l) => edad(l) >= h.dias && edad(l) <= h.hasta)
  if (enHito.length) return { lectura: ultimaLectura({ lecturas: enHito }), fueraDeHito: false }
  const ultima = ultimaLectura(pieza)
  return ultima ? { lectura: ultima, fueraDeHito: true } : null
}

/**
 * Cada pieza contra la mediana de las piezas ANTERIORES con muestra (con menos de 3, contra la primera con
 * muestra), la regla de `docs/rrss/estrategia-viva.md` («El método»). `baseFueraDeHito`: alguna pieza de esa
 * base no tiene lectura de 7 días, así que la comparación es orientativa. El veredicto orienta la próxima idea; no cambia la
 * estrategia: para eso sigue rigiendo el umbral de ese archivo.
 */
export function revisar(piezas) {
  const leidas = piezas.map((p) => ({ p, ...lecturaComparable(p) })).filter((x) => x.lectura)
  const conMuestra = leidas
    .filter((x) => x.lectura.espectadores >= MIN_ESPECTADORES)
    .sort((a, b) => a.p.publicada.localeCompare(b.p.publicada))
  return leidas
    .map(({ p, lectura: l, fueraDeHito }) => {
      const base = { id: p.id, tema: p.tema, lectura: l, fueraDeHito }
      if (l.espectadores < MIN_ESPECTADORES) return { ...base, fuerza: null, veredicto: 'sin-muestra' }
      const f = fuerza(l)
      const anteriores = conMuestra.filter((x) => x.p.publicada < p.publicada)
      const contra = anteriores.length >= 3 ? anteriores : anteriores.slice(0, 1)
      const med = mediana(contra.map((x) => fuerza(x.lectura)))
      const baseFueraDeHito = contra.some((x) => x.fueraDeHito)
      let veredicto = 'normal'
      if (med === null) veredicto = 'sin-comparacion'
      else if (f > 0 && f >= med * FACTOR_REPETIR) veredicto = 'repetir'
      else if (f < med * FACTOR_ENFRIAR) veredicto = 'enfriar'
      return { ...base, fuerza: f, veredicto, baseFueraDeHito }
    })
    .sort((a, b) => (b.fuerza ?? -1) - (a.fuerza ?? -1))
}

/**
 * Los reels ajenos que rompieron la mediana de su propia cuenta. Se compara contra su cuenta y no en
 * vistas totales: 100 mil vistas es un mal día para Golf Digest y un éxito para TheGrint. Los
 * fijados quedan fuera porque suelen ser viejos o pagados.
 */
export function radar(cuentas) {
  return cuentas
    .flatMap(({ cuenta, reels }) => {
      const libres = reels.filter((r) => !r.fijado && Number.isFinite(r.vistas))
      const med = mediana(libres.map((r) => r.vistas))
      if (!med) return []
      return libres.map((r) => ({ cuenta, ...r, factor: r.vistas / med }))
    })
    .filter((r) => r.factor >= FACTOR_RADAR)
    .sort((a, b) => b.factor - a.factor)
}

/** «47,1 mil», «1,2 M», «2860» o «47.1K», como los escribe Instagram, a número. */
export function vistasANumero(texto) {
  const m = String(texto ?? '').trim().match(/^([\d.,]+)\s*(mil|k|m|mill\.?)?$/i)
  if (!m) return NaN
  const escala = !m[2] ? 1 : /^(mil|k)$/i.test(m[2]) ? 1e3 : 1e6
  // Sin sufijo, punto y coma separan miles («10.169»); con sufijo, separan decimales («47,1 mil»).
  return Math.round(Number(escala === 1 ? m[1].replace(/[.,]/g, '') : m[1].replace(',', '.')) * escala)
}

export function validarLectura(lectura) {
  const malos = CAMPOS.filter((c) => !Number.isInteger(lectura?.[c]) || lectura[c] < 0)
  if (malos.length) throw new Error(`Lectura incompleta, faltan enteros en: ${malos.join(', ')}.`)
  if (!lectura.espectadores) throw new Error('Una lectura con 0 espectadores no dice nada: vuelve a leerla.')
  if (lectura.espectadores > lectura.visualizaciones)
    throw new Error('Hay más espectadores que visualizaciones: los números están cruzados.')
  if (Number.isNaN(Date.parse(lectura.fecha))) throw new Error('La lectura necesita una fecha válida.')
  return lectura
}

export function leerMetricas(ruta = RUTA_METRICAS) {
  return existsSync(ruta) ? JSON.parse(readFileSync(ruta, 'utf8')) : []
}

function guardar(piezas, ruta) {
  mkdirSync(path.dirname(ruta), { recursive: true })
  writeFileSync(ruta, `${JSON.stringify(piezas, null, 2)}\n`)
}

export function agregarPieza(link, publicada, tema, ruta = RUTA_METRICAS) {
  const id = idDeLink(link)
  const piezas = leerMetricas(ruta)
  if (piezas.some((p) => p.id === id)) throw new Error(`${id} ya está registrada.`)
  if (Number.isNaN(Date.parse(publicada))) throw new Error('Falta la fecha de publicación en ISO.')
  if (!String(tema ?? '').trim()) throw new Error('Falta el tema de la pieza.')
  guardar([...piezas, { id, link, publicada, tema: tema.trim(), lecturas: [] }], ruta)
  return id
}

export function agregarLectura(link, datos, { ruta = RUTA_METRICAS, ahora = new Date() } = {}) {
  const id = idDeLink(link)
  const piezas = leerMetricas(ruta)
  const pieza = piezas.find((p) => p.id === id)
  if (!pieza) throw new Error(`${id} no está registrada: primero --pieza.`)
  pieza.lecturas.push(validarLectura({ fecha: ahora.toISOString(), ...datos }))
  guardar(piezas, ruta)
  return id
}

const TEXTO = {
  repetir: 'REPETIR con otro ángulo',
  enfriar: 'ENFRIAR: casi nadie lo mandó ni lo guardó',
  normal: 'normal',
  'sin-muestra': `muy poca gente (menos de ${MIN_ESPECTADORES}): no se puede leer`,
  'sin-comparacion': 'todavía no hay con qué comparar',
}

const pct = (x) => `${(x * 100).toFixed(2)} %`

function imprimirRevision(piezas) {
  console.log(`Revisión semanal · ${piezas.length} piezas (compartidos + guardados por espectador · solo compartidos)`)
  for (const r of revisar(piezas)) {
    const tasas = r.fuerza === null ? '  —  ' : `${pct(r.fuerza)} · ${pct(r.lectura.compartidos / r.lectura.espectadores)}`
    const tarde = [
      r.fueraDeHito && 'sin lectura de 7 días: no es del todo comparable',
      r.baseFueraDeHito && 'la base tiene piezas sin lectura de 7 días',
    ].filter(Boolean)
    const nota = tarde.length ? ` (${tarde.join('; ')})` : ''
    console.log(`   ${tasas} · ${r.lectura.visualizaciones} vis. · ${r.tema} → ${TEXTO[r.veredicto]}${nota}`)
  }
  const pendientes = lecturasPendientes(piezas)
  for (const f of pendientes.filter((x) => !x.vieja))
    console.log(`   ${f.perdida ? '⚠️ se perdió' : '⏰ toca'} la lectura de ${f.hito}: ${f.tema} (${f.id})`)
  const viejas = pendientes.filter((x) => x.vieja).length
  if (viejas) console.log(`   (${viejas} lecturas perdidas hace más de una semana: ya no se pueden hacer)`)
  console.log('Orienta la próxima idea; la estrategia solo cambia con el umbral de docs/rrss/estrategia-viva.md.')
}

function main() {
  const [modo, a, b, c] = process.argv.slice(2)
  if (!modo) return imprimirRevision(leerMetricas())
  if (modo === '--pieza') return console.log(`✅ ${agregarPieza(a, b, c)}`)
  if (modo === '--lectura') return console.log(`✅ ${agregarLectura(a, JSON.parse(b))}`)
  if (modo === '--radar') {
    const cuentas = JSON.parse(readFileSync(a, 'utf8')).map((x) => ({
      ...x,
      reels: x.reels.map((r) => ({ ...r, vistas: typeof r.vistas === 'number' ? r.vistas : vistasANumero(r.vistas) })),
    }))
    const legibles = (x) => x.reels.filter((r) => Number.isFinite(r.vistas)).length
    const faltan = CUENTAS_RADAR.filter((q) => !cuentas.some((x) => x.cuenta === q && legibles(x)))
    if (faltan.length) console.log(`⚠️ sin datos legibles de: ${faltan.join(', ')}`)
    for (const x of cuentas) {
      const malas = x.reels.length - legibles(x)
      if (malas && legibles(x)) console.log(`⚠️ ${malas} vistas ilegibles en @${x.cuenta}`)
    }
    const top = radar(cuentas).slice(0, 8)
    if (!top.length) console.log('Nada rompió su mediana esta semana.')
    top.forEach((r) => console.log(`   ${r.factor.toFixed(1)}× · @${r.cuenta} · ${r.vistas} · ${r.link}`))
    return
  }
  throw new Error(`Modo desconocido: ${modo}`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main()
  } catch (e) {
    console.error(`❌ ${e.message}`)
    process.exit(1)
  }
}
