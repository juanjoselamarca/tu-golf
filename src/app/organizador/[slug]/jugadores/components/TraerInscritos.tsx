'use client'

import { useContext, useState } from 'react'
import { SelectorTeeInvitado, useTeeAlEnviar } from '@/components/torneo/SelectorTeeInvitado'
import type { JugadorParaTraer } from '@/lib/data/tournaments/traer-inscritos'
import { useTapGuard } from '@/hooks/useTapGuard'
import { EnLaPestana, useContextoDelPanel, useTeesDelAlta } from '../hooks/contextoDelPanel'
import { claveDelNombre } from '../hooks/listaPegada'
import type { LoteDelAlta } from '../hooks/useLoteDelAlta'

/**
 * «Traer los 24 de Copa Otoño»: los inscritos de otro torneo del organizador, en un toque, con su cuenta, índice, tee y
 * equipo. Si alguno no trae tee (otra cancha) y el torneo no tiene uno por defecto, se elige uno para ellos. En la hoja (con gente ya inscrita) solo queda el otro torneo del evento: los anteriores estorbarían.
 */
export function TraerInscritos({ lote }: { lote: LoteDelAlta }) {
  const panel = useContextoDelPanel()
  const enLaPestana = useContext(EnLaPestana)
  const tapGuard = useTapGuard()
  const { courseTees, teeId: teeHeredado } = useTeesDelAlta()
  const [teeElegido, setTeeElegido] = useState<string | null>(null)
  /** El torneo que se tocó y trae jugadores sin tee: debajo de su botón se elige. */
  const [pideTee, setPideTee] = useState<string | null>(null)
  /** Los que ya entraron, sin esperar a que el panel se relea: un segundo toque no los repite. */
  const [traidos, setTraidos] = useState<readonly string[]>([])
  const tee = { courseTees, teeId: teeElegido ?? teeHeredado, onTee: setTeeElegido }
  const campoTee = useTeeAlEnviar(tee)
  if (!panel || (lote.texto.trim() !== '' && !lote.agregando)) return null

  const inscritos = new Set([...panel.inscritos.map(claveDelNombre), ...traidos])
  const categoriaDe = (j: JugadorParaTraer) =>
    j.categoria == null ? undefined : panel.categorias.find((c) => claveDelNombre(c.name) === claveDelNombre(j.categoria as string))?.id
  const opciones = panel.torneosParaTraer
    .filter((t) => enLaPestana || t.delEvento)
    .map((t) => ({ ...t, faltan: t.jugadores.filter((j) => !inscritos.has(claveDelNombre(j.nombre))) }))
    // Con equipos o categorías hay que saber la de cada uno: sin eso no se ofrece, para no mandar a todos a la primera.
    .filter((t) => t.faltan.length > 0 && (panel.categorias.length <= 1 || t.faltan.every((j) => categoriaDe(j) != null)))
  if (opciones.length === 0) return null

  const sinTee = (jugadores: JugadorParaTraer[]) => jugadores.filter((j) => !j.teeId).length
  const traer = async (torneoId: string, jugadores: JugadorParaTraer[]) => {
    const inscribir = panel.altaDeLote.current
    if (!inscribir || lote.agregando) return
    if (sinTee(jugadores) > 0) {
      if (!tee.teeId) setPideTee(torneoId)
      if (!campoTee.validarAlEnviar()) return
    }
    lote.setAgregando(true)
    try {
      const { agregados, fallidas } = await inscribir(jugadores.map((j) => ({
        name: j.nombre, hcp: j.hcp,
        ...(j.teeId ?? teeElegido ? { teeId: j.teeId ?? teeElegido ?? undefined } : {}),
        ...(j.userId ? { userId: j.userId } : {}),
        ...(categoriaDe(j) ? { categoriaId: categoriaDe(j) } : {}),
      })), '')
      const fuera = new Set(fallidas.map((f) => claveDelNombre(f.name)))
      if (agregados > 0) setTraidos((v) => [...v, ...jugadores.map((j) => claveDelNombre(j.nombre)).filter((n) => !fuera.has(n))])
      lote.setResultado(agregados === 0 ? null : { added: agregados, total: jugadores.length, fallidas, traidos: true })
    } finally {
      lote.setAgregando(false)
    }
  }

  return (
    <div role="group" aria-label="Traer de otro torneo" style={{ display: 'grid', gap: 8, marginTop: 16 }}>
      <p style={{ margin: 0, fontSize: 16, color: 'var(--text-2)' }}>Trae los jugadores de otro torneo</p>
      {opciones.map((t) => {
        const esperaTees = panel.leyendoTees && sinTee(t.faltan) > 0
        const sinSuHcp = t.faltan.filter((j) => j.pierdeHcp).length
        return (
        <div key={t.id}>
        <button
          type="button"
          disabled={lote.agregando || esperaTees}
          onClick={() => { void tapGuard(() => traer(t.id, t.faltan)) }}
          style={{
            width: '100%', minHeight: 52, padding: '8px 14px', borderRadius: 12, border: '1.5px solid var(--brand)', background: 'transparent',
            color: 'var(--brand-on-bg)', fontSize: 16, fontWeight: 700, cursor: lote.agregando || esperaTees ? 'not-allowed' : 'pointer',
            opacity: lote.agregando || esperaTees ? 0.6 : 1, overflowWrap: 'anywhere',
          }}
        >
          {t.faltan.length === 1 ? `Traer a ${t.faltan[0].nombre}` : t.faltan.length === t.jugadores.length ? `Traer los ${t.faltan.length}` : `Traer ${t.faltan.length} más`} de «{t.nombre}»
        </button>
        {sinSuHcp > 0 && (
          <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--text-2)' }}>
            {sinSuHcp === 1 ? 'Uno llega' : `${sinSuHcp} llegan`} sin hándicap: el de ese torneo no sirve para este.
          </p>
        )}
        {pideTee === t.id && (
          <div style={{ marginTop: 12 }}>
            {sinTee(t.faltan) < t.faltan.length && (
              <p style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--text-2)' }}>Para los {sinTee(t.faltan)} que no traen tee:</p>
            )}
            <SelectorTeeInvitado {...tee} campo={campoTee} deshabilitado={lote.agregando} />
          </div>
        )}
        </div>
        )
      })}
    </div>
  )
}
