'use client'

import { useContext, useState, type CSSProperties } from 'react'
import { SelectorTeeInvitado, useTeeAlEnviar } from '@/components/torneo/SelectorTeeInvitado'
import { faltaElTeeDelHcp } from '@/golf/courses/jugadores-sin-tee'
import { nombreVisibleDelTee } from '@/golf/courses/opciones-de-tee'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import type { JugadorParaTraer, TorneoParaTraer } from '@/lib/data/tournaments/traer-inscritos'
import { useTapGuard } from '@/hooks/useTapGuard'
import { EnLaPestana, useContextoDelPanel, useTeesDelAlta } from '../hooks/contextoDelPanel'
import { claveDelNombre } from '../hooks/listaPegada'
import type { LoteDelAlta } from '../hooks/useLoteDelAlta'
import { FONT_SIZE } from '@/lib/font-size'

/** El torneo abierto para elegir el tee de los que no traen uno, y el tee elegido para ESE torneo. */
interface Eleccion { torneoId: string; teeId: string | null }

const botonDelTorneo: CSSProperties = {
  width: '100%', minHeight: 48, padding: '8px 14px', borderRadius: 12, border: '1px solid var(--border)',
  background: 'var(--bg-surface)', color: 'var(--text)', fontSize: FONT_SIZE.body, fontWeight: 600, textAlign: 'left', overflowWrap: 'anywhere',
}
const nota: CSSProperties = { margin: '6px 0 0', fontSize: FONT_SIZE.small, color: 'var(--text-2)' }

/**
 * «Traer jugadores de otro torneo»: copia los inscritos de otro torneo del organizador, con su cuenta, índice, tee y
 * equipo. Es una alternativa: va al final de la inscripción y plegada (pedido de Juanjo, 18-dic), después del link, de
 * agregar uno y de pegar la lista. En la hoja «Agregar jugador» (con gente ya inscrita) solo queda el otro torneo del
 * evento, también si este torneo nace de «Repetir».
 *
 * «Repetir trae siempre» (Juanjo, 18-dic): en la pestaña, si este torneo nace de «Repetir» y el que se repite se puede
 * traer, el bloque parte abierto y ofrece solo ese, con el borde de la marca: es lo que el organizador vino a hacer. Si
 * no se puede traer (ya están todos, o las categorías no calzan), vuelve a los recientes, plegado.
 *
 * El tee de cada traído: el suyo si los dos torneos son en la misma cancha; si no, el que le toca acá (su categoría o el
 * del torneo, `faltaElTeeDelHcp`). Solo a los que no tienen ninguno se les pide uno, debajo del torneo que se trae y con
 * su propio botón para confirmar. La elección es de ESE torneo: abrir otro la limpia.
 */
export function TraerInscritos({ lote }: { lote: LoteDelAlta }) {
  const panel = useContextoDelPanel()
  const enLaPestana = useContext(EnLaPestana)
  const tapGuard = useTapGuard()
  const { courseTees } = useTeesDelAlta()
  const [eleccion, setEleccion] = useState<Eleccion | null>(null)
  /** Los que ya entraron, sin esperar a que el panel se relea: un segundo toque no los repite. */
  const [traidos, setTraidos] = useState<readonly string[]>([])
  const tee = {
    courseTees,
    teeId: eleccion?.teeId ?? null,
    onTee: (teeId: string) => setEleccion((e) => (e ? { ...e, teeId } : e)),
  }
  const campoTee = useTeeAlEnviar(tee)
  if (!panel || (lote.texto.trim() !== '' && !lote.agregando)) return null

  const inscritos = new Set([...panel.inscritos.map(claveDelNombre), ...traidos])
  const categoriaDe = (j: JugadorParaTraer) =>
    j.categoria == null ? undefined : panel.categorias.find((c) => claveDelNombre(c.name) === claveDelNombre(j.categoria as string))
  const ofrecibles = (torneos: readonly TorneoParaTraer[]) => torneos
    .map((t) => ({ ...t, faltan: t.jugadores.filter((j) => !inscritos.has(claveDelNombre(j.nombre))) }))
    // Con equipos o categorías hay que saber la de cada uno: sin eso no se ofrece, para no mandar a todos a la primera.
    .filter((t) => t.faltan.length > 0 && (panel.categorias.length <= 1 || t.faltan.every((j) => categoriaDe(j) != null)))
  const delRepetido = enLaPestana ? ofrecibles(panel.torneosParaTraer.filter((t) => t.repetido)) : []
  const repite = delRepetido.length > 0
  const opciones = repite ? delRepetido : ofrecibles(panel.torneosParaTraer.filter((t) => enLaPestana || t.delEvento))
  if (opciones.length === 0) return null

  // Sin la suya, el alta lo deja en la primera categoría (`inscribirBatch`): de ahí sale el tee que hereda.
  const sinTeeAca = (j: JugadorParaTraer) => {
    const categoria = categoriaDe(j) ?? panel.categorias[0] ?? null
    return faltaElTeeDelHcp({ tee_id: j.teeId, categories: categoria }, courseTees, panel.tournament.tees ?? null)
  }
  const presentacion = presentacionHandicapInscrito(panel.tournament.hcp_calc_mode)
  const cuantos = (t: { faltan: JugadorParaTraer[] }) =>
    t.faltan.length === 1 ? `a ${t.faltan[0].nombre}` : `${t.faltan.length}`

  const traer = async (t: TorneoParaTraer & { faltan: JugadorParaTraer[] }) => {
    const inscribir = panel.altaDeLote.current
    if (!inscribir || lote.agregando) return
    const porElegir = t.faltan.filter(sinTeeAca)
    // Primer toque con jugadores sin tee: se abre el selector de ESTE torneo, vacío. Nada se trae todavía.
    if (porElegir.length > 0 && eleccion?.torneoId !== t.id) { campoTee.limpiar(); setEleccion({ torneoId: t.id, teeId: null }); return }
    if (porElegir.length > 0 && !campoTee.validarAlEnviar()) return
    const elegido = porElegir.length > 0 ? eleccion?.teeId ?? null : null
    lote.setAgregando(true)
    try {
      const { agregados, fallidas } = await inscribir(t.faltan.map((j) => {
        const teeId = porElegir.includes(j) ? elegido : j.teeId
        const categoriaId = categoriaDe(j)?.id
        return {
          name: j.nombre, hcp: j.hcp,
          ...(teeId ? { teeId } : {}),
          ...(j.userId ? { userId: j.userId } : {}),
          ...(categoriaId ? { categoriaId } : {}),
        }
      }), '')
      const fuera = new Set(fallidas.map((f) => claveDelNombre(f.name)))
      if (agregados > 0) {
        setTraidos((v) => [...v, ...t.faltan.map((j) => claveDelNombre(j.nombre)).filter((n) => !fuera.has(n))])
        setEleccion(null)
      }
      lote.setResultado(agregados === 0 ? null : { added: agregados, total: t.faltan.length, fallidas, traidos: true })
    } finally {
      lote.setAgregando(false)
    }
  }

  const soloDelEvento = opciones.every((t) => t.delEvento)
  return (
    // Plegado al final: traer de otro torneo es la alternativa última (18-dic). Con «Repetir» es lo que se vino a hacer:
    // parte abierto.
    <details open={repite} style={{ marginTop: 20, borderTop: '1px solid var(--border)', paddingTop: 4 }}>
      <summary className="plegable-summary" style={{ minHeight: 44, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: 'var(--text-2)', fontSize: FONT_SIZE.body }}>
        Traer jugadores de otro torneo
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
      </summary>
      <div role="group" aria-label="Traer de otro torneo" style={{ display: 'grid', gap: 10, paddingTop: 4 }}>
        <p style={{ margin: 0, fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>
          Copia los jugadores de otro torneo tuyo, con su {presentacion.enFrase}.{' '}
          {soloDelEvento ? 'Sirve para inscribir a los mismos en el otro formato del evento.' : 'Sirve para repetir un torneo con el mismo grupo.'}
        </p>
        {courseTees.length > 0 && (
          <p style={{ margin: 0, fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>
            Si fue en esta cancha, conservan el tee que tenían asignado. Los demás toman el de este torneo, o lo eliges tú.
          </p>
        )}
        {opciones.map((t) => {
          const porElegir = t.faltan.filter(sinTeeAca).length
          const esperaTees = panel.leyendoTees && t.faltan.some((j) => !j.teeId)
          const apagado = lote.agregando || esperaTees
          const seQuedan = t.faltan.filter((j) => j.pierdeHcp).length
          const abierto = eleccion?.torneoId === t.id && porElegir > 0
          const teeElegido = abierto && eleccion?.teeId ? courseTees.find((c) => c.id === eleccion.teeId) : undefined
          return (
            <div key={t.id}>
              <button
                type="button"
                disabled={apagado}
                aria-expanded={porElegir > 0 ? abierto : undefined}
                // Abierto, este botón solo pliega: inscribe únicamente el de abajo, con el tee a la vista.
                onClick={() => { if (abierto) { campoTee.limpiar(); setEleccion(null) } else void tapGuard(() => traer(t)) }}
                style={{
                  ...botonDelTorneo, cursor: apagado ? 'not-allowed' : 'pointer', opacity: apagado ? 0.6 : 1,
                  // El dorado que se lee sobre el fondo: 5,06:1 en claro y 6,47:1 en oscuro (WCAG 1.4.11, ≥3:1).
                  ...(t.repetido && repite ? { border: '2px solid var(--brand-on-bg)' } : {}),
                }}
              >
                {t.faltan.length === 1 ? `Traer a ${t.faltan[0].nombre}` : t.faltan.length === t.jugadores.length ? `Traer los ${t.faltan.length}` : `Traer ${t.faltan.length} más`} de «{t.nombre}»
              </button>
              {seQuedan > 0 && (
                <p style={nota}>{seQuedan === 1 ? 'Uno llega' : `${seQuedan} llegan`} sin {presentacion.enFrase}: el de ese torneo no sirve para este.</p>
              )}
              {abierto && (
                <div style={{ marginTop: 12, display: 'grid', gap: 12 }}>
                  <p style={{ margin: 0, fontSize: FONT_SIZE.small, color: 'var(--text-2)' }}>
                    {porElegir === 1
                      ? `${t.faltan.find(sinTeeAca)?.nombre} no trae tee. ¿Con cuál juega?`
                      : `${porElegir === t.faltan.length ? 'No traen' : `${porElegir} no traen`} tee. ¿Con cuál juegan?`}
                  </p>
                  {/* Un solo tee para todos los que no traen: se dice que no queda fijo. */}
                  <p style={{ ...nota, marginTop: -8 }}>{porElegir === 1 ? 'Después puedes cambiarlo.' : 'Después puedes cambiar el de cada uno.'}</p>
                  <div><SelectorTeeInvitado {...tee} campo={campoTee} deshabilitado={lote.agregando} /></div>
                  <button
                    type="button"
                    disabled={lote.agregando}
                    onClick={() => { void tapGuard(() => traer(t)) }}
                    style={{
                      width: '100%', minHeight: 48, borderRadius: 12, border: '1.5px solid var(--brand)', background: 'transparent',
                      color: 'var(--brand-on-bg)', fontSize: FONT_SIZE.body, fontWeight: 700, cursor: lote.agregando ? 'not-allowed' : 'pointer', opacity: lote.agregando ? 0.6 : 1,
                    }}
                  >
                    {lote.agregando ? 'Trayendo…' : `Traer ${cuantos(t)}${teeElegido ? ` con tee ${nombreVisibleDelTee(teeElegido, courseTees)}` : ''}`}
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </details>
  )
}
