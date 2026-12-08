'use client'

import { useEffect, useRef, useState } from 'react'
import type { GrupoSaveStatus } from '../hooks/useGrupoScoreSave'
import type { ConexionScorer } from '../hooks/useRondaGrupoData'
import type { EstadoDelAnotador } from '@/golf/ronda-libre/permisos'
import { avisoSinSesionGrupo } from './ConexionScorerBanner'
import { faltaSenal, useSinRed } from './sin-senal'
import { CloudAlert, CloudCheck, CloudOff, CloudUpload } from 'lucide-react'

export type VistaDelGuardado = 'guardado' | 'enviando' | 'sin_senal' | 'sin_enviar' | 'sin_sesion' | 'ronda_cerrada' | 'en_el_telefono'

/** Cómo está el envío de UNA tarjeta (en la salida hay una por match; en la vista de grupo, una). */
export interface EnvioDeTarjeta {
  /** El código de la tarjeta: recuerda por separado si cada una ya guardó. */
  id: string
  estado: GrupoSaveStatus
  /** Hay golpes en el teléfono que el servidor no tiene (`pendienteDeEnvio`). */
  sinEnviar: boolean
  /** Cómo le fue al último envío con el servidor: con `sin_conexion`, «Sin señal» (`faltaSenal`). */
  conexion: ConexionScorer
  /** Golpes recién anotados que todavía no salen (`hasUnsaved`). */
  porEnviar: boolean
  /** Sin sesión (abierta así o perdida en plena ronda): el mismo predicado que la franja (`avisoSinSesionGrupo`). */
  sinSesion: boolean
  /** El servidor dijo que la ronda está cerrada (P0002): ya no se reintenta. */
  rondaCerrada: boolean
  /** La tarjeta sigue siendo de este teléfono (`tarjeta.estado === 'anota'`). */
  anota: boolean
  /** Quedan golpes apartados por un rechazo firme (P0004, equipo terminado): no están en el servidor. */
  rechazada: boolean
  /** Cómo se llama la tarjeta («Match 3»): con varias (la salida), el detalle dice de cuál se trata. */
  nombre?: string
}

/** Lo que el motor de una tarjeta expone y el ícono lee. Una sola traducción para la vista de grupo y la salida. */
export interface MotorConEnvio {
  codigo: string
  saveStatus: GrupoSaveStatus
  pendienteDeEnvio: boolean
  hasUnsaved: boolean
  conexion: ConexionScorer
  sesionPerdida: boolean
  rondaCerrada: boolean
  rechazoFirmeVigente: boolean
  tarjeta: { estado: EstadoDelAnotador }
}

export function envioDeTarjeta(m: MotorConEnvio): EnvioDeTarjeta {
  return {
    id: m.codigo,
    estado: m.saveStatus,
    sinEnviar: m.pendienteDeEnvio,
    conexion: m.conexion,
    porEnviar: m.hasUnsaved,
    sinSesion: avisoSinSesionGrupo(m.codigo, m.conexion, m.sesionPerdida) !== null,
    rondaCerrada: m.rondaCerrada,
    anota: m.tarjeta.estado === 'anota',
    rechazada: m.rechazoFirmeVigente,
  }
}

/**
 * Qué dice el ícono de UNA tarjeta. La promesa «se envían solos cuando vuelva la señal» va solo cuando es cierta:
 * golpes pendientes, con sesión y con la ronda abierta. Sin sesión pide iniciarla; con la ronda cerrada (P0002 no
 * se reintenta) y tras un rechazo firme (P0004, golpes apartados) dice que quedan en el teléfono, sin prometer.
 * Un rechazo firme vigente gana a «enviando» y a «guardado»: un envío aceptado de otro hoyo no tapa lo apartado. Con
 * golpes recién anotados que aún no salen, «enviando». «Guardado» solo tras un envío aceptado y con la tarjeta
 * todavía en este teléfono.
 */
export function vistaDeUnaTarjeta(t: EnvioDeTarjeta, huboGuardado: boolean, sinRed = false): VistaDelGuardado | null {
  if (t.sinSesion && (t.sinEnviar || t.porEnviar || t.estado === 'error')) return 'sin_sesion'
  if (t.rondaCerrada) return t.sinEnviar ? 'ronda_cerrada' : null
  // «Sin señal» (`faltaSenal`, la misma fuente que el aviso de «Elige tu equipo») solo cuando de verdad falta la red;
  // golpes pendientes con red son «Sin enviar». Un rechazo firme (P0004, golpes apartados) gana a la señal: esos no
  // «se envían solos» aunque vuelva (Fable #1026 P1-1).
  if (t.sinEnviar) return faltaSenal(t.conexion, sinRed) ? 'sin_senal' : 'sin_enviar'
  if (t.rechazada) return 'en_el_telefono'
  if (faltaSenal(t.conexion, sinRed)) return 'sin_senal'
  if (t.estado === 'error') return 'en_el_telefono'
  if (t.estado === 'saving' || t.porEnviar) return 'enviando'
  if (t.anota && (t.estado === 'saved' || huboGuardado)) return 'guardado'
  return null
}

/** De la más urgente a la más tranquila: con varias tarjetas (la salida), el ícono dice la peor. */
const PRIORIDAD: readonly VistaDelGuardado[] = ['sin_sesion', 'sin_senal', 'sin_enviar', 'ronda_cerrada', 'en_el_telefono', 'enviando', 'guardado']

/**
 * Las vistas sin promesa («quedan en el teléfono»): con varias tarjetas, una de estas en una tarjeta le gana a un
 * «Sin señal» de otra que no tiene golpes por subir (Fable #1026 P2-1: el rechazo firme del Match 3 no se tapa porque
 * el Match 4, limpio, esté sin red).
 */
const SIN_PROMESA: ReadonlySet<VistaDelGuardado> = new Set(['sin_sesion', 'ronda_cerrada', 'en_el_telefono'])

export function vistaDelGuardado(tarjetas: readonly EnvioDeTarjeta[], huboGuardado: ReadonlySet<string>, sinRed = false): VistaDelGuardado | null {
  const vistas = tarjetas.map(t => vistaDeUnaTarjeta(t, huboGuardado.has(t.id), sinRed))
  const conGolpes = tarjetas.some((t, i) => vistas[i] === 'sin_senal' && (t.sinEnviar || t.porEnviar))
  const peor = PRIORIDAD.find(v => vistas.includes(v)) ?? null
  if (peor === 'sin_senal' && !conGolpes) {
    const sinPromesa = PRIORIDAD.find(v => SIN_PROMESA.has(v) && vistas.includes(v))
    if (sinPromesa) return sinPromesa
  }
  return peor
}

/**
 * La explicación al tocar el ícono. Con varias tarjetas (la salida) y un problema que no es de todas, nombra cuáles
 * («Match 3: la ronda ya está cerrada…»): si no, una tarjeta cerrada tapaba a la otra sin decir cuál era.
 */
export function detalleDelGuardado(
  vista: VistaDelGuardado, tarjetas: readonly EnvioDeTarjeta[], huboGuardado: ReadonlySet<string>, sinRed = false,
): string {
  const detalle = TEXTO[vista].detalle
  if (tarjetas.length < 2 || vista === 'guardado' || vista === 'enviando') return detalle
  const cuales = tarjetas.filter(t => vistaDeUnaTarjeta(t, huboGuardado.has(t.id), sinRed) === vista)
  const nombres = cuales.map(t => t.nombre?.trim()).filter((n): n is string => Boolean(n))
  // Se nombra solo si cada tarjeta tiene un nombre propio y distinto: dos «Match» sin número (o un nombre vacío)
  // nombrarían a la tarjeta equivocada; entonces el detalle va sin nombre, que es cierto.
  const todos = tarjetas.map(t => t.nombre?.trim()).filter(Boolean)
  const distinguibles = todos.length === tarjetas.length && new Set(todos).size === tarjetas.length
  if (cuales.length === tarjetas.length || nombres.length !== cuales.length || !distinguibles) return detalle
  const quien = nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
  return `${quien}: ${detalle.charAt(0).toLowerCase()}${detalle.slice(1)}`
}

/** La tarjeta deja de contar como «ya guardó» si pasa por un error o deja de ser de este teléfono (tarjeta ajena). */
function huboGuardadoTras(previo: ReadonlySet<string>, tarjetas: readonly EnvioDeTarjeta[]): ReadonlySet<string> {
  let cambio = false
  const sig = new Set(previo)
  for (const t of tarjetas) {
    if (t.estado === 'saved' && t.anota && !sig.has(t.id)) { sig.add(t.id); cambio = true }
    else if ((t.estado === 'error' || !t.anota) && sig.has(t.id)) { sig.delete(t.id); cambio = true }
  }
  return cambio ? sig : previo
}

const QUEDAN = 'Tus golpes quedan en este teléfono.'
const TEXTO: Record<VistaDelGuardado, { titulo: string; detalle: string; color: string }> = {
  guardado: { titulo: 'Guardado', detalle: 'Tus golpes ya están en el servidor.', color: 'var(--status-live-fg)' },
  enviando: { titulo: 'Enviando…', detalle: 'Tus golpes se están enviando.', color: 'var(--text-2)' },
  sin_senal: { titulo: 'Sin señal', detalle: 'Tus golpes quedan en este teléfono y se envían solos cuando vuelva la señal.', color: 'var(--status-warn-fg)' },
  sin_enviar: { titulo: 'Sin enviar', detalle: 'Tus golpes quedan en este teléfono y se envían solos.', color: 'var(--status-warn-fg)' },
  sin_sesion: { titulo: 'Sin enviar', detalle: `${QUEDAN} Inicia sesión para enviarlos.`, color: 'var(--status-warn-fg)' },
  ronda_cerrada: { titulo: 'Sin enviar', detalle: `La ronda ya está cerrada. ${QUEDAN}`, color: 'var(--status-warn-fg)' },
  en_el_telefono: { titulo: 'Sin enviar', detalle: QUEDAN, color: 'var(--status-warn-fg)' },
}

/** Tiempo que queda abierta la explicación tras tocar el ícono. */
const DETALLE_ABIERTO_MS = 4000

/** Las vistas de «tus golpes no están en el servidor»: ícono sobre un círculo de aviso, y el globo se abre solo al llegar. */
const AVISOS: ReadonlySet<VistaDelGuardado> = new Set(['sin_sesion', 'sin_senal', 'sin_enviar', 'ronda_cerrada', 'en_el_telefono'])

/**
 * Ícono de guardado en el encabezado del scorer de grupo / de la salida (revisión UX LB Open A1). Antes la única señal
 * era una línea de 3 px arriba, dorada o verde: invisible al sol y solo por color. Ahora cada estado tiene su FORMA, de
 * la familia nube (nube con ✓ guardado; con flecha enviando o sin enviar; tachada sin señal; con alerta solo en las vistas sin promesa: sin sesión, ronda cerrada, en el teléfono; la flecha sola se confundía con compartir) y su nombre
 * para el lector; al tocarlo dice en palabras qué pasa (aviso = ícono que se abre, nunca franja: memoria
 * `feedback_avisos_como_icono`, diseño v26 SinSenal). Al pasar a un aviso (sin señal) el globo se abre solo una vez:
 * reemplaza a la franja que lo decía sin que nadie lo tocara. El hueco de 44 px está siempre, con o sin ícono: el
 * encabezado no se corre al aparecer. La explicación no atrapa toques (`pointer-events: none`): tocar la tira o las
 * pestañas que quedan debajo funciona y la cierra.
 */
export function EstadoDelGuardado({ tarjetas }: { tarjetas: readonly EnvioDeTarjeta[] }) {
  // Un envío aceptado ya pasó: tras «saved» el hook vuelve a «idle» en 1,5 s y el ícono sigue diciendo «Guardado».
  const [huboGuardado, setHuboGuardado] = useState<ReadonlySet<string>>(() => new Set())
  const siguiente = huboGuardadoTras(huboGuardado, tarjetas)
  if (siguiente !== huboGuardado) setHuboGuardado(siguiente)
  const sinRed = useSinRed()
  const vista = vistaDelGuardado(tarjetas, siguiente, sinRed)
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement>(null)

  // El globo se abre solo al LLEGAR a un aviso (de «guardado» a «sin señal») o cuando cambia la promesa (hacia o desde
  // una vista sin promesa: sin sesión, ronda cerrada, en el teléfono). Entre «sin señal» y «sin enviar» no se reabre:
  // dicen lo mismo de los golpes y no persigue al anotador hoyo a hoyo (Fable #1026 P2-2).
  const vistaPrevia = useRef<VistaDelGuardado | null>(null)
  useEffect(() => {
    const previa = vistaPrevia.current
    vistaPrevia.current = vista
    if (!vista || vista === previa || !AVISOS.has(vista)) return
    if (!previa || !AVISOS.has(previa) || SIN_PROMESA.has(vista) || SIN_PROMESA.has(previa)) setAbierto(true)
  }, [vista])

  useEffect(() => {
    if (!abierto) return
    const id = setTimeout(() => setAbierto(false), DETALLE_ABIERTO_MS)
    // Tocar fuera la cierra; el toque sigue su camino (no se cancela).
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false) }
    document.addEventListener('pointerdown', fuera)
    return () => { clearTimeout(id); document.removeEventListener('pointerdown', fuera) }
  }, [abierto])

  const t = vista ? TEXTO[vista] : null
  const detalle = vista ? detalleDelGuardado(vista, tarjetas, siguiente, sinRed) : ''
  // «Enviando…» ya termina en puntos suspensivos: no se le suma otro punto («Enviando….»).
  const rotulo = t ? (t.titulo.endsWith('…') ? t.titulo : `${t.titulo}.`) : ''
  return (
    <div ref={caja} style={{ position: 'relative', width: '44px', height: '44px', flexShrink: 0 }}>
      {/* Lo que el lector anuncia al cambiar (sin repetir el detalle). */}
      <span aria-live="polite" className="sr-only">{t?.titulo ?? ''}</span>
      {t && vista && (
        <button
          type="button"
          data-testid="estado-del-guardado"
          data-vista={vista}
          aria-label={`${rotulo} ${detalle}`}
          aria-expanded={abierto}
          onClick={() => setAbierto(a => !a)}
          style={{
            width: '44px', height: '44px', padding: 0, border: 'none', background: 'none', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', color: t.color, touchAction: 'manipulation',
          }}
        >
          {/* En aviso (v26 SinSenal): nube blanca sobre círculo dorado SÓLIDO, se ve al sol. --aviso-solido / --on-aviso-solido:
              3,76:1 el ícono sobre el círculo; el círculo sobre --bg-surface, 3,77:1 en claro y ~4,5:1 en oscuro (WCAG 1.4.11). */}
          <span data-testid="estado-del-guardado-circulo" style={{
            width: '36px', height: '36px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
            ...(AVISOS.has(vista) ? { background: 'var(--aviso-solido)', color: 'var(--on-aviso-solido)' } : {}),
          }}>
            <IconoDelGuardado vista={vista} />
          </span>
        </button>
      )}
      {t && abierto && (
        <p
          role="note"
          style={{
            position: 'absolute', top: '44px', right: '-52px', zIndex: 30, width: '220px', margin: 0, padding: '10px 12px',
            borderRadius: '12px', background: 'var(--bg-surface)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-lg)',
            fontSize: '14px', lineHeight: 1.35, color: 'var(--text)', textAlign: 'left', pointerEvents: 'none',
          }}
        >
          <strong style={{ color: t.color, fontWeight: 700 }}>{rotulo}</strong> {detalle}
        </p>
      )}
    </div>
  )
}

function IconoDelGuardado({ vista }: { vista: VistaDelGuardado }) {
  const comun = { size: 22, strokeWidth: 2, 'aria-hidden': true } as const
  if (vista === 'guardado') return <CloudCheck {...comun} />
  if (vista === 'enviando' || vista === 'sin_enviar') return <CloudUpload {...comun} />
  if (vista === 'sin_senal') return <CloudOff {...comun} />
  // Solo las vistas sin promesa (`SIN_PROMESA`): sin sesión, ronda cerrada, en el teléfono.
  return <CloudAlert {...comun} />
}
