'use client'

// La pestaña «Llave» del panel del organizador (PR 6 de las llaves; plan docs/superpowers/plans/2026-12-19-llaves-match-play.md
// §5). Lee `GET /api/torneos/[slug]/llave` y ofrece las acciones del organizador, todas en el servidor:
//  - Antes de iniciar: armar (o re-armar) la llave por índice y ajustar la siembra a mano (D2), `POST …/llave`.
//  - En juego: decidir un AS por comité (D1, solo el organizador: `decidir` 'desempate'), deshacer una decisión del
//    comité, poner al día la llave (`reconciliar`) y reincorporar a un retirado (WD) de la llave (`reinstate_player`,
//    requisito del 4b: es la única salida de un WD por error; incluye a quien tiene bye y espera rival).
// Re-armar, decidir, deshacer y reincorporar se confirman con el modal de la app (`useConfirmModal`; decidir, con el
// suyo propio, donde se elige al ganador). Los 409 del servidor se muestran tal cual (`MENSAJES_DECIDIR`).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useToast } from '@/hooks/useToast'
import { useConfirmModal } from '@/hooks/useConfirmModal'
import { captureError } from '@/lib/error-tracking'
import { inscritoAprobado, inscritoRetirado, jugadorFueraDelTorneo, torneoSinEmpezar } from '@/golf/tournament-status'
import { torneoAceptaScores } from '@/golf/tournament-live-status'
import { decisionDelComite, decisionPorRetiro, motivoLlave, sembrarPorIndice, type DecisionDelComite } from '@/golf/torneo/llave'
import type { InscritoDeLaLlave, LlaveDelPanel } from '@/lib/data/tournaments/llave-del-panel'
import type { FilaDeLaLlave } from '@/app/torneo/[slug]/en-vivo/formats/llave/llave-texto'

/** Cada cuánto se relee la llave con el torneo en juego (la llave avanza sola al cerrarse tarjetas). */
export const RELECTURA_EN_JUEGO_MS = 30_000

/** Lo que el organizador puede hacer con un cruce desde la pestaña. */
export type AccionDelCruce = 'decidir' | 'confirmar' | 'deshacer'

/** El ganador que da la tarjeta cerrada de un cruce que la llave no avanzó sola; null si no hay uno que confirmar. */
export function ganadorPorConfirmar(fila: Pick<FilaDeLaLlave, 'cruce'>): string | null {
  const c = fila.cruce
  const alCerrar = c.match?.alCerrar
  if (c.ganador != null || c.estado !== 'cerrado' || alCerrar?.estado !== 'ganado') return null
  return alCerrar.ganador === c.a?.id || alCerrar.ganador === c.b?.id ? alCerrar.ganador : null
}

/**
 * La acción de un cruce, o null. `fuera`: los inscritos retirados o descalificados.
 *  - Decidir: el cruce sin ganador con sus dos jugadores, si la tarjeta cerró sin ganador (`sin_terminar`: AS al último
 *    hoyo, D1, o el match sin terminar) o si uno de los dos está fuera y la llave no lo adjudicó sola (los dos fuera, o
 *    con el match ya empezado: lo que el toast del WD manda a decidir «en la pestaña Llave»).
 *  - Confirmar: la tarjeta cerró con ganador y la llave no avanzó sola (p. ej. se jugó sin la tabla de SI del match:
 *    la reconciliación lo deja al comité). Se confirma el ganador de la tarjeta (`accion: 'confirmar'`).
 *  - Deshacer: lo que decidió el comité o un retiro (walkover, retiro, desempate, comite). Un 'jugado' se corrige reabriendo
 *    su tarjeta y un bye es parte del cuadro. Un walkover o retiro con el perdedor todavía fuera y el ganador
 *    compitiendo no: la llave lo rehace sola (el servidor responde 409 «reincorpóralo primero»).
 */
export function accionDelCruce(fila: Pick<FilaDeLaLlave, 'cruce'>, fuera: ReadonlySet<string>): AccionDelCruce | null {
  const c = fila.cruce
  if (c.ganador == null && c.a && c.b && (c.estado === 'sin_terminar' || fuera.has(c.a.id) || fuera.has(c.b.id))) return 'decidir'
  if (ganadorPorConfirmar(fila)) return 'confirmar'
  if (c.estado !== 'decidido' || c.ganador == null) return null
  if (decisionPorRetiro(c.decision)) {
    const perdedor = c.a?.id === c.ganador ? c.b?.id : c.a?.id
    return perdedor && fuera.has(perdedor) && !fuera.has(c.ganador) ? null : 'deshacer'
  }
  return c.decision === 'desempate' || c.decision === 'comite' ? 'deshacer' : null
}

/**
 * Con qué decisión adjudica el comité el cruce (`decisionDelComite`, la regla única): AS al último hoyo con la tarjeta
 * cerrada (lo que da la tarjeta, `alCerrar` 'empate') → 'desempate' (D1). Con un jugador fuera: 'walkover' con el
 * match sin empezar, 'retiro' si ya se jugó. Sin nadie fuera (el match no terminó) → 'comite': nadie se retiró.
 */
export function decisionParaElCruce(fila: Pick<FilaDeLaLlave, 'cruce'>, fuera: ReadonlySet<string>): DecisionDelComite {
  const c = fila.cruce
  return decisionDelComite({
    empateAlUltimoHoyo: c.estado === 'sin_terminar' && c.match?.alCerrar?.estado === 'empate',
    conRetirado: !!((c.a && fuera.has(c.a.id)) || (c.b && fuera.has(c.b.id))),
    sinJuego: c.estado === 'sin_empezar' || (c.match?.jugados ?? 0) === 0,
  })
}

/** Un inscrito con su lugar en la siembra (1 = el mejor). */
export type SembradoDeLaLlave = InscritoDeLaLlave & { siembra: number }

/**
 * El orden de la siembra que se ve, se ajusta y con el que se re-arma: con la llave armada, el de sus cruces de
 * ronda 1 y, detrás, los aprobados que no están en ella (aprobados después de armarla) por índice; sin armar, por
 * índice (`sembrarPorIndice`, D2/D3). Solo los aprobados (los que arma la llave): el orden trae a TODOS, que es lo
 * que el armado exige (`motivoDelOrdenManual`). La siembra se numera de nuevo 1..N.
 */
export function siembraDelPanel(datos: Pick<LlaveDelPanel, 'filas' | 'inscritos'>): SembradoDeLaLlave[] {
  const aprobados = datos.inscritos.filter((p) => inscritoAprobado(p.status))
  const deLaLlave = new Map<string, number>()
  for (const f of datos.filas) {
    if (f.ronda !== 1) continue
    if (f.a && f.siembraA != null) deLaLlave.set(f.a, f.siembraA)
    if (f.b && f.siembraB != null) deLaLlave.set(f.b, f.siembraB)
  }
  const enLaLlave = aprobados.filter((p) => deLaLlave.has(p.id)).sort((x, y) => (deLaLlave.get(x.id) as number) - (deLaLlave.get(y.id) as number))
  const nuevos = sembrarPorIndice(aprobados.filter((p) => !deLaLlave.has(p.id)))
  return [...enLaLlave, ...nuevos].map((p, i) => ({ ...p, siembra: i + 1 }))
}

/**
 * Los cruces cerrados por avanzar (tarjeta cerrada, la llave sin ganador), como firma: si no cambia tras una puesta al
 * día que los dejó al comité, el aviso «por avanzar» no vuelve (cada uno ya tiene su acción en la llave).
 */
export function firmaDeLosCerrados(llave: LlaveDelPanel['llave']): string {
  return (llave?.rondas ?? []).flatMap((r) => r.cruces.filter((c) => c.estado === 'cerrado').map((c) => `${c.ronda}:${c.posicion}`)).join(',')
}

/** Los aprobados que no están en la primera ronda de la llave armada (inscritos después de armarla). */
export function aprobadosFueraDeLaLlave(datos: Pick<LlaveDelPanel, 'filas' | 'inscritos'>): number {
  const enLaLlave = new Set(datos.filas.filter((f) => f.ronda === 1).flatMap((f) => [f.a, f.b]))
  return datos.inscritos.filter((p) => inscritoAprobado(p.status) && !enLaLlave.has(p.id)).length
}

/** Los retirados (WD) que están en la llave: los que se pueden reincorporar. Un DQ no tiene deshacer. */
export function retiradosDeLaLlave(datos: Pick<LlaveDelPanel, 'filas' | 'inscritos'>): InscritoDeLaLlave[] {
  const enLaLlave = new Set(datos.filas.flatMap((f) => [f.a, f.b]).filter((id): id is string => id != null))
  return datos.inscritos.filter((p) => inscritoRetirado(p.status) && enLaLlave.has(p.id))
}

/** Mueve `id` un lugar (−1 sube, +1 baja) en el orden de la siembra. Fuera de rango: el mismo orden. */
export function moverEnLaSiembra(orden: readonly string[], id: string, paso: -1 | 1): string[] {
  const i = orden.indexOf(id)
  const j = i + paso
  if (i < 0 || j < 0 || j >= orden.length) return [...orden]
  const nuevo = [...orden]
  ;[nuevo[i], nuevo[j]] = [nuevo[j], nuevo[i]]
  return nuevo
}

export const COPY_LLAVE = {
  sinConexion: 'Revisa la señal e intenta de nuevo.',
  armada: 'Llave armada',
  sinArmar: 'Llave sin armar',
  rearmarTitulo: 'Re-armar la llave',
  rearmarTexto: 'Los matches se arman de nuevo con esta siembra: sus horas y anotadores se borran.',
  confirmarTitulo: 'Confirmar el ganador',
  confirmarTexto: (nombre: string, marcador: string) => `${nombre} pasa${marcador ? ` ${marcador}` : ''}, como dice su tarjeta.`,
  deshacerTitulo: 'Deshacer la decisión',
  deshacerTexto: (a: string, b: string) => `${a} vs ${b} vuelve a quedar sin ganador.`,
  reincorporarTitulo: 'Reincorporar',
  reincorporarTexto: (nombre: string) => `${nombre} vuelve a competir en la llave.`,
  reincorporado: 'Vuelve a la llave.',
  /** El `aviso` del servidor (el match que su retiro adjudicó ya siguió) dicho al organizador: nada cambió en la llave. */
  reincorporadoYaSiguio: 'Su match ya siguió en la llave y quedó como estaba.',
  decidido: (nombre: string) => `${nombre} pasa.`,
  alDia: 'Llave al día',
  paraElComite: (n: number) => (n === 1 ? '1 match lo decide el comité.' : `${n} matches los decide el comité.`),
} as const

type Ocupado = 'armar' | 'decidir' | 'deshacer' | 'reconciliar' | 'reincorporar' | null

interface Args {
  slug: string
  tournamentId: string
  status: string
  /** Al armar cambian los grupos y al reincorporar, un inscrito: el panel los relee. */
  onCambio?: () => void | Promise<void>
}

export function useLlave({ slug, tournamentId, status, onCambio }: Args) {
  const { showError, showSuccess, showWarning } = useToast()
  const { confirm, modalProps } = useConfirmModal()
  const [datos, setDatos] = useState<LlaveDelPanel | null>(null)
  const [errorDeLectura, setErrorDeLectura] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState<Ocupado>(null)
  /** A quién se está reincorporando (el spinner va solo en su fila). */
  const [reincorporando, setReincorporando] = useState<string | null>(null)
  const [ajuste, setAjuste] = useState<string[] | null>(null)
  const [decidiendo, setDecidiendo] = useState<FilaDeLaLlave | null>(null)
  // Mientras el modal de re-armar está a la vista, la hoja de la siembra se esconde (sin perder el orden ajustado).
  const [confirmandoArmar, setConfirmandoArmar] = useState(false)
  /** La firma de los cerrados que una puesta al día dejó al comité: con la misma, sin aviso «por avanzar». */
  const [alComite, setAlComite] = useState<string | null>(null)
  const ruta = `/api/torneos/${encodeURIComponent(slug)}/llave`

  // Solo cuenta la última lectura pedida (la relectura periódica no pisa la que sigue a una acción).
  const vigente = useRef(0)
  /** Lee la llave del panel; devuelve lo leído (null si falló o una lectura más nueva la reemplazó). */
  const leer = useCallback(async (): Promise<LlaveDelPanel | null> => {
    const n = ++vigente.current
    try {
      const res = await fetch(ruta, { cache: 'no-store' })
      const cuerpo = (await res.json().catch(() => ({}))) as Partial<LlaveDelPanel> & { error?: string }
      if (n !== vigente.current) return null
      if (!res.ok) { setErrorDeLectura(cuerpo.error ?? 'No se pudo leer la llave.'); return null }
      const leidos: LlaveDelPanel = { llave: cuerpo.llave ?? null, filas: cuerpo.filas ?? [], inscritos: cuerpo.inscritos ?? [] }
      setDatos(leidos)
      setErrorDeLectura(null)
      return leidos
    } catch (err) {
      if (n !== vigente.current) return null
      void captureError(err, { context: 'organizador.llave.leer', level: 'warning', meta: { tournamentId } })
      setErrorDeLectura('No se pudo leer la llave.')
      return null
    }
  }, [ruta, tournamentId])

  useEffect(() => { void leer() }, [leer])
  const enJuego = torneoAceptaScores(status)
  useEffect(() => {
    if (!enJuego) return
    const id = setInterval(() => { if (document.visibilityState === 'visible') void leer() }, RELECTURA_EN_JUEGO_MS)
    return () => clearInterval(id)
  }, [enJuego, leer])

  /** POST con el cuerpo; null = sin conexión (ya avisado). */
  const enviar = useCallback(async (url: string, cuerpo: unknown, contexto: string): Promise<{ ok: boolean; data: Record<string, unknown> } | null> => {
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
      return { ok: res.ok, data: (await res.json().catch(() => ({}))) as Record<string, unknown> }
    } catch (err) {
      void captureError(err, { context: `organizador.llave.${contexto}`, level: 'warning', meta: { tournamentId } })
      showError('Sin conexión', COPY_LLAVE.sinConexion)
      return null
    }
  }, [showError, tournamentId])

  const sinEmpezar = torneoSinEmpezar(status)
  const armada = (datos?.filas.length ?? 0) > 0
  const siembra = useMemo(() => (datos ? siembraDelPanel(datos) : []), [datos])
  // Reincorporar es del torneo en juego: cerrado, el servidor ya no lo acepta.
  const retirados = useMemo(() => (datos && enJuego ? retiradosDeLaLlave(datos) : []), [datos, enJuego])
  const motivoParaArmar = datos ? motivoLlave(datos.inscritos.filter((p) => inscritoAprobado(p.status)).length) : null
  const cerrados = firmaDeLosCerrados(datos?.llave ?? null)
  const hayPorAvanzar = cerrados !== '' && cerrados !== alComite
  const conAprobadosNuevos = datos != null && (datos.filas.length > 0) && aprobadosFueraDeLaLlave(datos) > 0
  const fuera = useMemo(() => new Set((datos?.inscritos ?? []).filter((p) => jugadorFueraDelTorneo(p.status)).map((p) => p.id)), [datos])
  const accionDe = useCallback((fila: FilaDeLaLlave) => accionDelCruce(fila, fuera), [fuera])
  const nombreDe = useCallback((id: string) => datos?.inscritos.find((p) => p.id === id)?.nombre ?? 'Jugador', [datos])
  /** WD o DQ del inscrito fuera del torneo; null si compite. */
  const fueraDe = useCallback((id: string): 'WD' | 'DQ' | null => {
    const status = datos?.inscritos.find((p) => p.id === id)?.status
    return !jugadorFueraDelTorneo(status) ? null : inscritoRetirado(status) ? 'WD' : 'DQ'
  }, [datos])
  const idDelCruce = (fila: FilaDeLaLlave) => datos?.filas.find((f) => f.ronda === fila.cruce.ronda && f.posicion === fila.cruce.posicion)?.id ?? null

  /**
   * Arma la llave (sin `orden`: por índice; con él, en ese orden, D2). Re-armar una armada pide confirmación y, sin
   * `orden`, conserva la siembra vigente (la de la llave, con los aprobados nuevos detrás): nunca pierde el ajuste.
   */
  const armar = useCallback(async (orden?: readonly string[]): Promise<boolean> => {
    // Con aprobados que no están en la llave, re-armar primero muestra la siembra con ellos (el organizador la ve y
    // la ajusta); confirmarla vuelve aquí con su orden.
    if (!orden && conAprobadosNuevos) { setAjuste(siembra.map((p) => p.id)); return false }
    if (armada) {
      setConfirmandoArmar(true)
      const ok = await confirm({ title: COPY_LLAVE.rearmarTitulo, description: COPY_LLAVE.rearmarTexto, confirmText: 'Re-armar', variant: 'warning' })
      setConfirmandoArmar(false)
      if (!ok) return false
    }
    setOcupado('armar')
    try {
      const vigente = orden ?? (armada ? siembra.map((p) => p.id) : undefined)
      const r = await enviar(ruta, vigente ? { orden: vigente } : {}, 'armar')
      if (!r) return false
      if (!r.ok) { showError('No se pudo armar', String(r.data.error ?? 'Intenta de nuevo.')); return false }
      showSuccess(COPY_LLAVE.armada)
      await Promise.all([leer(), onCambio?.()])
      return true
    } finally {
      setOcupado(null)
    }
  }, [armada, conAprobadosNuevos, confirm, enviar, leer, onCambio, ruta, showError, showSuccess, siembra])

  const ajusteDeLaSiembra = {
    orden: ajuste,
    /** La hoja a la vista: con un orden en ajuste y sin el modal de re-armar encima. */
    visible: ajuste != null && !confirmandoArmar,
    abrir: () => setAjuste(siembra.map((p) => p.id)),
    cerrar: () => setAjuste(null),
    mover: (id: string, paso: -1 | 1) => setAjuste((o) => (o ? moverEnLaSiembra(o, id, paso) : o)),
    guardar: async () => {
      if (!ajuste) return
      if (await armar(ajuste)) setAjuste(null)
    },
  }

  /** Adjudica el cruce que se está decidiendo a `ganador` (el modal de decidir ya fue la confirmación). */
  const decidir = useCallback(async (ganador: string) => {
    const fila = decidiendo
    const cruceId = fila ? idDelCruce(fila) : null
    if (!fila || !cruceId) return
    setOcupado('decidir')
    try {
      const r = await enviar(`${ruta}/decidir`, { accion: 'adjudicar', cruceId, decision: decisionParaElCruce(fila, fuera), ganador }, 'decidir')
      if (!r) return
      if (!r.ok) { showError('No se pudo decidir', String(r.data.error ?? 'Intenta de nuevo.')); await leer(); return }
      setDecidiendo(null)
      showSuccess('Match decidido', COPY_LLAVE.decidido(nombreDe(ganador)))
      await leer()
    } finally {
      setOcupado(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decidiendo, datos, enviar, fuera, leer, nombreDe, ruta, showError, showSuccess])

  /** Confirma el ganador que da la tarjeta cerrada (la llave no avanzó sola): avanza como 'jugado'. */
  const confirmarGanador = useCallback(async (fila: FilaDeLaLlave) => {
    const cruceId = idDelCruce(fila)
    const ganador = ganadorPorConfirmar(fila)
    if (!cruceId || !ganador) return
    const ok = await confirm({
      title: COPY_LLAVE.confirmarTitulo,
      description: COPY_LLAVE.confirmarTexto(nombreDe(ganador), fila.cruce.match?.marcador ?? ''),
      confirmText: 'Confirmar',
      variant: 'warning',
    })
    if (!ok) return
    setOcupado('decidir')
    try {
      const r = await enviar(`${ruta}/decidir`, { accion: 'confirmar', cruceId, ganador }, 'confirmar')
      if (!r) return
      if (!r.ok) { showError('No se pudo confirmar', String(r.data.error ?? 'Intenta de nuevo.')); await leer(); return }
      showSuccess('Match decidido', COPY_LLAVE.decidido(nombreDe(ganador)))
      await leer()
    } finally {
      setOcupado(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirm, datos, enviar, leer, nombreDe, ruta, showError, showSuccess])

  const deshacer = useCallback(async (fila: FilaDeLaLlave) => {
    const cruceId = idDelCruce(fila)
    if (!cruceId) return
    const ok = await confirm({
      title: COPY_LLAVE.deshacerTitulo,
      description: COPY_LLAVE.deshacerTexto(fila.cruce.a?.nombre ?? '', fila.cruce.b?.nombre ?? ''),
      confirmText: 'Deshacer',
      variant: 'danger',
    })
    if (!ok) return
    setOcupado('deshacer')
    try {
      const r = await enviar(`${ruta}/decidir`, { accion: 'deshacer', cruceId }, 'deshacer')
      if (!r) return
      // El 409 dice por qué no (sigue retirado, está descalificado, el siguiente ya se jugó…): tal cual.
      if (!r.ok) { showError('No se pudo deshacer', String(r.data.error ?? 'Intenta de nuevo.')); return }
      showSuccess('Decisión deshecha')
      await leer()
    } finally {
      setOcupado(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirm, datos, enviar, leer, ruta, showError, showSuccess])

  const reconciliar = useCallback(async () => {
    setOcupado('reconciliar')
    try {
      const r = await enviar(`${ruta}/reconciliar`, {}, 'reconciliar')
      if (!r) return
      if (!r.ok) { showError('No se pudo poner al día', String(r.data.error ?? 'Intenta de nuevo.')); return }
      // Lo que quedó al comité no está «al día»: se dice cuántos (y se ven con su acción en la llave).
      const paraElComite = Number(r.data.paraElComite ?? 0)
      if (paraElComite > 0) showWarning('Llave puesta al día', COPY_LLAVE.paraElComite(paraElComite))
      else showSuccess(COPY_LLAVE.alDia)
      const leidos = await leer()
      if (leidos) setAlComite(paraElComite > 0 ? firmaDeLosCerrados(leidos.llave) : null)
    } finally {
      setOcupado(null)
    }
  }, [enviar, leer, ruta, showError, showSuccess, showWarning])

  /** «Deshacer Se retiró» de un WD de la llave (`reinstate_player`): el `aviso` del servidor va como warning. */
  const reincorporar = useCallback(async (jugador: InscritoDeLaLlave) => {
    const ok = await confirm({
      title: COPY_LLAVE.reincorporarTitulo,
      description: COPY_LLAVE.reincorporarTexto(jugador.nombre),
      confirmText: 'Reincorporar',
      variant: 'warning',
    })
    if (!ok) return
    setOcupado('reincorporar')
    setReincorporando(jugador.id)
    try {
      const r = await enviar('/api/game', { action: 'reinstate_player', tournament_id: tournamentId, player_id: jugador.id }, 'reincorporar')
      if (!r) return
      if (!r.ok) { showError('No se pudo reincorporar', String(r.data.error ?? 'Intenta de nuevo.')); return }
      // El toast nombra a quién y dice qué pasó. El `aviso` del servidor le habla a quien anota («lo corrige el
      // organizador»); aquí lo lee el organizador: se le dice qué quedó.
      if (typeof r.data.aviso === 'string') showWarning(jugador.nombre, COPY_LLAVE.reincorporadoYaSiguio)
      else showSuccess(jugador.nombre, COPY_LLAVE.reincorporado)
      await Promise.all([leer(), onCambio?.()])
    } finally {
      setOcupado(null)
      setReincorporando(null)
    }
  }, [confirm, enviar, leer, onCambio, showError, showSuccess, showWarning, tournamentId])

  return {
    datos,
    errorDeLectura,
    reintentar: leer,
    ocupado,
    reincorporando,
    sinEmpezar,
    enJuego,
    armada,
    siembra,
    motivoParaArmar,
    retirados,
    hayPorAvanzar,
    nombreDe,
    fueraDe,
    accionDe,
    decisionDe: (fila: FilaDeLaLlave) => decisionParaElCruce(fila, fuera),
    armar,
    ajuste: ajusteDeLaSiembra,
    decision: {
      fila: decidiendo,
      abrir: (fila: FilaDeLaLlave) => setDecidiendo(fila),
      cerrar: () => setDecidiendo(null),
      confirmar: decidir,
    },
    confirmarGanador,
    deshacer,
    reconciliar,
    reincorporar,
    confirmModalProps: modalProps,
  }
}
