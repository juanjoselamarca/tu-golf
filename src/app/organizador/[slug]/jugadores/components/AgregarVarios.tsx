'use client'

import { useState, type CSSProperties, type ReactNode } from 'react'
import { SelectorTeeInvitado, useTeeAlEnviar } from '@/components/torneo/SelectorTeeInvitado'
import { useTapGuard } from '@/hooks/useTapGuard'
import { presentacionHandicapInscrito } from '@/golf/handicap-index-range'
import { inputStyle } from '../styles'
import { useContextoDelPanel, useTeesDelAlta } from '../hooks/contextoDelPanel'
import type { LoteDelAlta } from '../hooks/useLoteDelAlta'
import {
  cambiarFilas, claveDelNombre, escribirLinea, hcpFueraDeRango, indiceSugerido, leerListaPegada,
  type LineaDeLaLista, type ResultadoDeInscribir,
} from '../hooks/listaPegada'
import { teesDeLaLista } from '../hooks/teeDeLaLista'

interface Props {
  lote: LoteDelAlta
  /** Inscribe la lista: cuántos entraron y las líneas que no (0 agregados = ya se avisó y la lista queda escrita). */
  onInscribirBatch?: (entries: LineaDeLaLista[]) => Promise<ResultadoDeInscribir>
  /** `tournaments.hcp_calc_mode`: decide si el número se rotula Índice o HCP. */
  hcpCalcMode?: string | null
  /** El equipo (o categoría) del lote: va primero, abajo de la lista se olvidaba (C22, 07-dic). */
  campoEquipo?: ReactNode
}

const notaStyle: CSSProperties = {
  margin: '12px 0 0', padding: '10px 14px', borderRadius: 8, fontSize: 14,
  background: 'var(--status-warn-bg)', border: '1px solid var(--status-warn-border)', color: 'var(--status-warn-fg)',
}

const SIN_INSCRITOS: string[] = []
const plural = (n: number) => (n === 1 ? 'jugador' : 'jugadores')

/**
 * «Varios»: pegar la lista como llega (WhatsApp o planilla) e inscribir a todos como invitados.
 * Un solo toque agrega: lo que se ve debajo ES la revisión (LB-18). Por eso se muestra lo que se entendió de cada
 * línea, cada duda trae su arreglo al lado y las líneas que no entran quedan escritas con su motivo.
 */
export function AgregarVarios({ lote, onInscribirBatch, hcpCalcMode, campoEquipo = null }: Props) {
  const { texto, setTexto, resultado, setResultado, agregando, setAgregando } = lote
  const presentacion = presentacionHandicapInscrito(hcpCalcMode)
  const panel = useContextoDelPanel()
  const { courseTees, teeId: teeHeredado } = useTeesDelAlta()
  const [teeElegido, setTeeElegido] = useState<string | null>(null)
  // El texto para el que se pidió agregar también a los que ya están (dos socios con el mismo nombre).
  const [igualPara, setIgualPara] = useState<string | null>(null)

  const tees = teesDeLaLista(courseTees)
  const { lineas, filas, repetidos, descartes, encabezados, invertidas } = leerListaPegada(texto, tees)
  const inscritos = new Set((panel?.inscritos ?? SIN_INSCRITOS).map(claveDelNombre))
  const yaEstan = igualPara === texto ? [] : lineas.filter((l) => inscritos.has(claveDelNombre(l.name)))
  const porAgregar = lineas.filter((l) => !yaEstan.includes(l))
  const n = porAgregar.length
  const fueraDeRango = porAgregar.filter(hcpFueraDeRango)
  const bloqueado = agregando || fueraDeRango.length > 0

  // Sin tee por defecto hay que elegirlo, igual que al agregar uno solo: sin él se juega con la carta equivocada.
  const teeDelLote = { courseTees, teeId: teeElegido ?? teeHeredado, onTee: setTeeElegido }
  const faltaTee = porAgregar.some((l) => !l.teeId)
  const campoTee = useTeeAlEnviar(teeDelLote)
  // `agregando` is state: a second tap before it renders would send the list again.
  const tapGuard = useTapGuard()

  const agregar = async () => {
    if (!onInscribirBatch || n === 0 || bloqueado) return
    if (faltaTee && !campoTee.validarAlEnviar()) return
    setAgregando(true)
    try {
      const { agregados, fallidas } = await onInscribirBatch(
        porAgregar.map((l) => (l.teeId || !teeElegido ? l : { ...l, teeId: teeElegido })))
      // Ninguno entró (ya avisó el toast): la lista sigue escrita y no queda a la vista el resultado de un lote anterior.
      if (agregados === 0) { setResultado(null); return }
      // Quedan escritos solo los que no entraron: re-enviar la lista entera duplicaba a los que sí.
      setTexto(fallidas.map((l) => escribirLinea(l, tees)).join('\n'))
      setResultado({ added: agregados, total: n, fallidas })
    } finally {
      setAgregando(false)
    }
  }

  const corregir = (cambios: Map<number, string | null>) => { setTexto(cambiarFilas(texto, cambios)); setResultado(null) }
  const corregirLinea = (l: LineaDeLaLista, hcp: number | null) =>
    corregir(new Map([[filas[lineas.indexOf(l)], escribirLinea({ ...l, hcp }, tees)]]))
  const dejarAntesDeLaComa = () =>
    corregir(new Map(invertidas.map(({ i, antesDeLaComa }) => [filas[i], escribirLinea({ ...lineas[i], name: antesDeLaComa }, tees)])))
  /** De cada nombre repetido queda una línea: la primera que traiga índice. */
  const quitarRepetidos = () => {
    const cambios = new Map<number, string | null>()
    for (const nombre of repetidos) {
      const suyas = lineas.map((l, i) => ({ l, i })).filter(({ l }) => claveDelNombre(l.name) === claveDelNombre(nombre))
      const queda = suyas.find(({ l }) => l.hcp != null) ?? suyas[0]
      for (const { i } of suyas) if (i !== queda.i) cambios.set(filas[i], null)
    }
    corregir(cambios)
  }

  const nombreDelTee = (id: string) => tees.find((t) => t.id === id)?.texto ?? ''
  const progreso = panel?.progresoDelLote

  return (
    <div>
      {campoEquipo}
      <label htmlFor="alta-lista" style={{ display: 'block', fontSize: 15, color: 'var(--text-2)', fontWeight: 500, margin: '16px 0 4px' }}>
        Pega una lista, un jugador por línea
      </label>
      <p id="alta-lista-formato" style={{ fontSize: 13, color: 'var(--text-2)', margin: '0 0 8px' }}>
        De WhatsApp o Excel. Con {presentacion.enFrase} y tee, si los tienes.
      </p>
      <textarea
        id="alta-lista"
        aria-describedby="alta-lista-formato"
        value={texto}
        onChange={(e) => { setTexto(e.target.value); setResultado(null) }}
        readOnly={agregando}
        placeholder={'Juan Pérez, 18.4\nMaría López, 12.0\nPedro González'}
        rows={6}
        style={{ ...inputStyle, width: '100%', resize: 'vertical', minHeight: 120, fontSize: 16 }}
      />

      {invertidas.length > 0 && (
        <NotaConArreglo arreglo="Dejar solo lo de antes de la coma" onArreglar={dejarAntesDeLaComa} deshabilitado={agregando}>
          Leído como apellido, nombre: {enLista(invertidas.map(({ i }) => lineas[i].name))}.
        </NotaConArreglo>
      )}
      {repetidos.length > 0 && (
        <NotaConArreglo arreglo="Dejar uno de cada uno" onArreglar={quitarRepetidos} deshabilitado={agregando}>
          Repetido{repetidos.length !== 1 ? 's' : ''} en la lista: {enLista(repetidos)}
        </NotaConArreglo>
      )}
      {yaEstan.length > 0 && !agregando && (
        <NotaConArreglo arreglo="Agregar igual" onArreglar={() => setIgualPara(texto)}>
          Ya inscrito{yaEstan.length !== 1 ? 's' : ''}, no se agrega{yaEstan.length !== 1 ? 'n' : ''}: {enLista(yaEstan.map((l) => l.name))}
        </NotaConArreglo>
      )}
      {descartes.length + encabezados.length > 0 && (
        <p role="note" style={notaStyle}>
          Sin usar: {enLista([...encabezados.map((e) => `«${e}»`), ...descartes.map((d) => `«${d.descartado}» (${d.name})`)])}
        </p>
      )}

      {n > 0 && (
        <ul aria-label="Se agregan" style={{
          listStyle: 'none', margin: '12px 0 0', padding: '4px 12px', maxHeight: 220, overflowY: 'auto',
          background: 'var(--surface-soft)', border: '1px solid var(--border)', borderRadius: 8,
        }}>
          {/* Lo que hay que corregir va primero: en una lista de 100 no se puede quedar abajo del scroll. */}
          {[...fueraDeRango, ...porAgregar.filter((l) => !fueraDeRango.includes(l))].map((l, i) => {
            const malo = hcpFueraDeRango(l)
            const sugerido = indiceSugerido(l)
            return (
              <li key={i} style={{ fontSize: 14, color: 'var(--text)', padding: '6px 0', borderBottom: i < n - 1 ? '1px solid var(--border)' : 'none' }}>
                {l.name}
                <span style={{ color: malo ? 'var(--error-fg)' : 'var(--text-2)', fontWeight: malo ? 600 : undefined, marginLeft: 8, fontStyle: l.hcp == null ? 'italic' : undefined }}>
                  {l.hcp != null ? `${presentacion.rotulo} ${presentacion.formatear(l.hcp)}` : `sin ${presentacion.enFrase}`}
                  {malo && ' · fuera de rango'}
                </span>
                {l.teeId && <span style={{ color: 'var(--text-2)', marginLeft: 8 }}>· {nombreDelTee(l.teeId)}</span>}
                {malo && (
                  <span style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                    {sugerido != null && <BotonDeArreglo onClick={() => corregirLinea(l, sugerido)}>Usar {presentacion.formatear(sugerido)}</BotonDeArreglo>}
                    <BotonDeArreglo onClick={() => corregirLinea(l, null)}>Sin {presentacion.enFrase}</BotonDeArreglo>
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {fueraDeRango.length > 0 && (
        <p role="alert" style={{ margin: '12px 0 0', fontSize: 14, color: 'var(--error-fg)' }}>
          Corrige {fueraDeRango.length === 1 ? 'el' : 'los'} {presentacion.enFrase} fuera de rango para agregar la lista.
        </p>
      )}

      {lineas.length === 0 && texto.trim() !== '' && (
        <p role="alert" style={{ margin: '8px 0 0', fontSize: 14, color: 'var(--error-fg)' }}>
          No encontramos nombres. Escribe uno por línea.
        </p>
      )}

      {n > 0 && (
        <>
          {faltaTee && courseTees.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <SelectorTeeInvitado {...teeDelLote} campo={campoTee} deshabilitado={agregando} />
            </div>
          )}
          <button
            type="button"
            onClick={() => { void tapGuard(agregar) }}
            disabled={bloqueado}
            style={{
              width: '100%', minHeight: 52, marginTop: 16, borderRadius: 12, border: 'none', fontSize: 17, fontWeight: 700,
              background: 'var(--brand)', color: '#070d18', cursor: bloqueado ? 'not-allowed' : 'pointer', opacity: bloqueado ? 0.6 : 1,
            }}
          >
            {agregando ? (progreso ? `Agregando ${progreso.van} de ${progreso.total}…` : 'Agregando…') : `Agregar ${n} ${plural(n)}`}
          </button>
        </>
      )}

      {resultado && (
        <div role="status" style={{
          margin: '12px 0 0', padding: '10px 14px', borderRadius: 8, fontSize: 14,
          ...(resultado.fallidas.length === 0
            ? { background: 'var(--status-live-bg)', color: 'var(--status-live-fg)' }
            : { background: 'var(--status-warn-bg)', border: '1px solid var(--status-warn-border)', color: 'var(--status-warn-fg)' }),
        }}>
          <p style={{ margin: 0, fontWeight: 600 }}>
            {resultado.fallidas.length === 0
              ? `${resultado.added} agregado${resultado.added !== 1 ? 's' : ''}`
              : `${resultado.added} de ${resultado.total} agregados. No entraron (quedan escritos arriba):`}
          </p>
          {resultado.fallidas.length > 0 && (
            <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
              {resultado.fallidas.map((f, i) => <li key={i}>{f.name}: {f.motivo}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

/** Con 100 nombres un aviso no puede ocupar la pantalla: los primeros y cuántos más. */
const enLista = (nombres: string[]) =>
  nombres.length <= 4 ? nombres.join(', ') : `${nombres.slice(0, 3).join(', ')} y ${nombres.length - 3} más`

function NotaConArreglo({ children, arreglo, onArreglar, deshabilitado }: {
  children: ReactNode
  arreglo: string
  onArreglar: () => void
  deshabilitado?: boolean
}) {
  return (
    <div style={{ ...notaStyle, paddingBottom: 2 }}>
      <p role="note" style={{ margin: 0 }}>{children}</p>
      <BotonDeArreglo onClick={onArreglar} deshabilitado={deshabilitado}>{arreglo}</BotonDeArreglo>
    </div>
  )
}

function BotonDeArreglo({ children, onClick, deshabilitado }: { children: ReactNode; onClick: () => void; deshabilitado?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={deshabilitado}
      style={{ minHeight: 44, padding: 0, marginRight: 16, background: 'none', border: 'none', color: 'inherit', fontSize: 14, fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: 3, cursor: 'pointer' }}
    >
      {children}
    </button>
  )
}
