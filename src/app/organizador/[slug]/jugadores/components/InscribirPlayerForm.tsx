'use client'

import { type ReactNode, type RefObject, useEffect, useRef } from 'react'
import { inputStyle } from '../styles'
import type { Profile } from '../hooks/useProfileSearch'
import {
  formatearIndice,
  leerCampoHandicap,
  presentacionHandicapInscrito,
  PLACEHOLDER_CAMPO_HANDICAP,
  REGLA_INVITADO,
} from '@/golf/handicap-index-range'
import { EstadoBusquedaPerfil } from './EstadoBusquedaPerfil'
import { AgregarVarios } from './AgregarVarios'
import { SelectorTeeInvitado, teesConRating, useTeeAlEnviar, type TeeDelInvitado } from '@/components/torneo/SelectorTeeInvitado'
import { AvisoCampo } from '@/components/ui/AvisoCampo'
import type { LoteDelAlta } from '../hooks/useLoteDelAlta'
import type { LineaDeLaLista, ResultadoDeInscribir } from '../hooks/listaPegada'
import { ID_CAMPO_HCP_DEL_ALTA } from '../hooks/useIndiceOHcpDelAlta'
import { useAvisoIndiceAlEnviar } from '@/hooks/useAvisoIndiceAlEnviar'
import { useTapGuard } from '@/hooks/useTapGuard'
import { useConfirmaSinIndice } from '../hooks/useConfirmaSinIndice'
import { FONT_SIZE } from '@/lib/font-size'

export type InscribirMode = 'search' | 'guest' | 'batch'

interface Props {
  dropdownRef: RefObject<HTMLDivElement | null>
  search: string
  setSearch: (v: string) => void
  results: Profile[]
  searching: boolean
  failed: boolean
  showResults: boolean
  setShowResults: (v: boolean) => void
  selectedProfile: Profile | null
  setSelectedProfile: (p: Profile | null) => void
  loading: boolean
  onInscribir: () => void
  /** Modo invitado (jugador sin cuenta): nombre + handicap tipeados a mano. */
  mode: InscribirMode
  setMode: (m: InscribirMode) => void
  guestName: string
  setGuestName: (v: string) => void
  guestHcp: string
  setGuestHcp: (v: string) => void
  /** Tee de salida del alta, con o sin cuenta (sin tees en la cancha, el campo no aparece). */
  teeDelInvitado: TeeDelInvitado
  /** Return the promise of the request: a double tap on «Agregar» enrolls the guest once (`useTapGuard`). */
  onInscribirGuest: () => unknown
  /** Inscripcion masiva: recibe array de {name, hcp} y retorna cuantos se agregaron. */
  onInscribirBatch?: (entries: LineaDeLaLista[]) => Promise<ResultadoDeInscribir>
  /** `tournaments.hcp_calc_mode`: decide si el número del lote se rotula Índice o HCP. */
  hcpCalcMode?: string | null
  /** Con los grupos fijos (torneo iniciado), el alta no entra a ningún grupo ni tarjeta: se avisa, no se
   *  bloquea (#810). `null` = sin aviso. */
  avisoSinGrupo?: string | null
  /** El equipo (o categoría) del alta, justo antes del botón (`SelectorDeEquipoDelAlta`). */
  campoEquipo?: ReactNode
  /** Torneo WHS: la casilla HCP junto al índice del invitado («escribes uno, sale el otro», `useIndiceOHcpDelAlta`). */
  hcpDelInvitado?: { texto: string; onTexto: (v: string) => void; escala: string | null; aviso: string | null; derivado: boolean; bloquea: boolean; validarAlEnviar: () => boolean } | null
  /** La lista de «Varios» y su resultado: los guarda el panel (`useLoteDelAlta`), así cerrar la hoja no la borra. */
  lote: LoteDelAlta
}

/** Botón principal del alta: ancho completo, dorado, ≥52 px (se toca con el pulgar). */
function botonAgregar(apagado: boolean): React.CSSProperties {
  return {
    width: '100%', minHeight: 52, marginTop: 20, borderRadius: 12, border: 'none', fontSize: FONT_SIZE.h2, fontWeight: 700,
    background: 'var(--brand)', color: '#070d18', cursor: apagado ? 'not-allowed' : 'pointer', opacity: apagado ? 0.6 : 1,
    // `AvisoSinIndice` lo trae a la vista con block 'end': que no quede bajo el indicador de inicio de iOS.
    scrollMarginBottom: 'calc(24px + env(safe-area-inset-bottom, 0px))',
  }
}
const rotuloCampo: React.CSSProperties = { display: 'block', fontSize: FONT_SIZE.body, color: 'var(--text-2)', fontWeight: 500, margin: '16px 0 8px' }

/**
 * El aviso de «va sin índice» antes del botón: legible al sol (16 px, token de error). Al aparecer sube a la vista con
 * el botón que confirma: en una hoja de 844 px quedaban bajo el pie y, con el teclado abierto, no se veía ninguno
 * (revisión visual 390 px, 07-dic).
 */
function AvisoSinIndice({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const boton = ref.current?.nextElementSibling ?? ref.current
    boton?.scrollIntoView?.({ block: 'end', behavior: 'smooth' })
  }, [])
  return <p ref={ref} role="alert" style={{ margin: '16px 0 0', fontSize: FONT_SIZE.body, fontWeight: 500, color: 'var(--error-fg)' }}>{children}</p>
}

/** Formulario de inscripcion: buscar un perfil existente, agregar un invitado,
 *  o pegar una lista de nombres para inscripcion masiva. */
export function InscribirPlayerForm({
  dropdownRef, search, setSearch, results, searching, failed, showResults, setShowResults,
  selectedProfile, setSelectedProfile, loading, onInscribir,
  mode, setMode, guestName, setGuestName, guestHcp, setGuestHcp, teeDelInvitado, onInscribirGuest,
  onInscribirBatch, hcpCalcMode, avisoSinGrupo = null, campoEquipo = null, hcpDelInvitado = null, lote,
}: Props) {
  const presentacionHcp = presentacionHandicapInscrito(hcpCalcMode)

  // Handicap es opcional: si está vacío se inscribe con null. Si tiene valor se lee como en el
  // resto de la app ("+2" plus, "18,5" con coma); lo que no es número se avisa, no se pierde.
  // El botón no se apaga por el hándicap: a medio escribir ("+", "-") se avisa en el campo al tocarlo, con foco.
  // El rango depende de lo que guarda el torneo: lo valida quien inscribe.
  const campoGuestHcp = useAvisoIndiceAlEnviar(guestHcp, 'guest-hcp', REGLA_INVITADO)
  const campoTee = useTeeAlEnviar(teeDelInvitado)
  // The server has no uniqueness check for guests: a second tap would enroll the same guest twice.
  const tapGuard = useTapGuard()
  const guestReady = guestName.trim() !== ''
  // Sin índice (ni HCP) se puede agregar, pero no sin darse cuenta: el primer «Agregar» avisa y pide confirmarlo.
  const sinIndiceGuest = useConfirmaSinIndice({
    inscrito: leerCampoHandicap(guestHcp).valor, indiceDelPerfil: null, hcpCalcMode, jugador: `invitado:${guestName.trim()}`,
  })
  // Con cuenta, el servidor inscribe lo del perfil: el índice (WHS) o el HCP de cancha que sale de él (raw). Lo que se
  // va a guardar existe si el perfil tiene índice, en los dos modos.
  const sinIndicePerfil = useConfirmaSinIndice({
    inscrito: selectedProfile?.indice ?? null, indiceDelPerfil: selectedProfile?.indice ?? null, hcpCalcMode,
    jugador: `perfil:${selectedProfile?.id ?? ''}`,
  })

  const tabStyle = (active: boolean): React.CSSProperties => ({
    flex: 1,
    padding: '8px 12px',
    minHeight: '44px',
    borderRadius: '10px',
    border: 'none',
    background: active ? 'var(--bg-surface)' : 'transparent',
    boxShadow: active ? 'var(--shadow-card)' : 'none',
    color: active ? 'var(--text)' : 'var(--text-2)',
    fontSize: FONT_SIZE.body,
    fontWeight: 600,
    cursor: 'pointer',
  })

  return (
    // Vive en la hoja «Agregar jugador» (`AgregarJugadorSheet`): el título y el cierre son de la hoja.
    <div>
      {avisoSinGrupo && (
        <p role="note" style={{ fontSize: FONT_SIZE.small, color: 'var(--text-2)', margin: '0 0 12px' }}>{avisoSinGrupo}</p>
      )}

      {/* Buscar (perfil de la app) · A mano (invitado) · Varios (lista pegada). C15, 07-dic: «Con / Sin cuenta» era
          una distinción del sistema; el organizador solo quiere agregar a alguien. */}
      <div role="group" aria-label="Cómo lo agregas" style={{ display: 'flex', gap: '4px', padding: '4px', borderRadius: '14px', background: 'var(--surface-soft)', border: '1px solid var(--border)', marginBottom: '4px' }}>
        <button type="button" aria-pressed={mode === 'search'} style={tabStyle(mode === 'search')} onClick={() => setMode('search')}>
          Buscar
        </button>
        <button type="button" aria-pressed={mode === 'guest'} style={tabStyle(mode === 'guest')} onClick={() => setMode('guest')}>
          A mano
        </button>
        <button type="button" aria-pressed={mode === 'batch'} style={tabStyle(mode === 'batch')} onClick={() => { setMode('batch'); lote.setResultado(null) }}>
          Varios
        </button>
      </div>

      {mode === 'search' ? (
        <div>
          {/* Search */}
          <div ref={dropdownRef} style={{ position: 'relative' }}>
            <label htmlFor="alta-perfil" style={rotuloCampo}>Jugador</label>
            <input
              id="alta-perfil"
              type="text"
              placeholder="Buscar por nombre o email..."
              value={selectedProfile ? selectedProfile.name : search}
              onChange={(e) => {
                setSearch(e.target.value)
                setSelectedProfile(null)
              }}
              style={{ ...inputStyle, width: '100%', minHeight: 48, fontSize: FONT_SIZE.body }}
              onFocus={(e) => {
                if (search) setShowResults(true)
                // El teclado del teléfono tapaba los resultados: el campo sube al tope de la hoja (C15).
                const campo = e.currentTarget
                setTimeout(() => campo.scrollIntoView?.({ block: 'start', behavior: 'smooth' }), 300)
              }}
            />
            {selectedProfile && (
              <div style={{ fontSize: FONT_SIZE.small, color: 'var(--brand-on-bg)', marginTop: '6px' }}>
                {selectedProfile.name}{selectedProfile.indice != null ? ` — Índice ${formatearIndice(Number(selectedProfile.indice))}` : ''}
              </div>
            )}
            {/* Mientras busca, la lista vieja no se toca: era de otra búsqueda (revisión #1052). */}
            {showResults && results.length > 0 && !selectedProfile && !searching && (
              <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, background: 'var(--bg-surface)', border: '1px solid var(--border-md)', borderRadius: '8px', maxHeight: '180px', overflowY: 'auto', zIndex: 50, boxShadow: 'var(--shadow-md)' }}>
                {results.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      // Sin setSearch(p.name): el campo ya muestra el nombre elegido y volver a escribirlo disparaba
                      // una segunda búsqueda por jugador (con el tope de 30/min, el comité quedaba sin buscador).
                      setSelectedProfile(p)
                      setShowResults(false)
                    }}
                    style={{ display: 'block', width: '100%', textAlign: 'left', padding: '9px 14px', background: 'none', border: 'none', cursor: 'pointer', borderBottom: '1px solid var(--border)' }}
                    onMouseEnter={(e) => ((e.currentTarget as HTMLButtonElement).style.background = 'rgba(196,153,42,0.08)')}
                    onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.background = 'none')}
                  >
                    <div style={{ color: 'var(--text)', fontSize: FONT_SIZE.body, fontWeight: 500 }}>{p.name}</div>
                    <div style={{ color: 'var(--text-2)', fontSize: FONT_SIZE.caption }}>
                      {p.email}
                      {p.indice != null && <span> · Índice {formatearIndice(Number(p.indice))}</span>}
                    </div>
                  </button>
                ))}
              </div>
            )}
            {!selectedProfile && (
              <EstadoBusquedaPerfil
                search={search} searching={searching} failed={failed} abierto={showResults} cantidad={results.length}
                sinResultados={`Nadie con cuenta se llama «${search.trim()}». Agrégalo en «A mano».`}
              />
            )}
          </div>

          {/* Sin índice en su perfil igual se agrega: el comité escribe su índice o su HCP en la lista. */}
          {selectedProfile && selectedProfile.indice == null && (
            <p role="note" style={{ fontSize: FONT_SIZE.small, color: 'var(--text-2)', margin: '6px 0 0' }}>
              No tiene índice en su perfil: al agregarlo, escribe su índice o su HCP en la lista.
            </p>
          )}
          {/* El tee se elige al agregarlo, igual que al invitado: sin él quedaba «Elegir tee» y el HCP con otra carta. */}
          {teesConRating(teeDelInvitado.courseTees).length > 0 && (
            <div style={{ marginTop: 16 }}>
              <SelectorTeeInvitado {...teeDelInvitado} campo={campoTee} deshabilitado={loading} />
            </div>
          )}
          {campoEquipo}
          {sinIndicePerfil.pidiendo && (
            <AvisoSinIndice>Sin {presentacionHcp.enFrase} juega con 0. Agrégalo y escríbelo en la lista.</AvisoSinIndice>
          )}
          <button type="button" onClick={() => { if (campoTee.validarAlEnviar() && sinIndicePerfil.alEnviar()) onInscribir() }} disabled={loading || !selectedProfile} style={botonAgregar(loading || !selectedProfile)}>
            {loading ? 'Agregando…' : sinIndicePerfil.pidiendo ? `Agregar sin ${presentacionHcp.enFrase}` : 'Agregar'}
          </button>
        </div>
      ) : mode === 'guest' ? (
        <div>
          <label htmlFor="guest-name" style={rotuloCampo}>Nombre</label>
          <input
            id="guest-name"
            type="text"
            placeholder="Ej: Juan Pérez"
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            style={{ ...inputStyle, width: '100%', minHeight: 48, fontSize: FONT_SIZE.body }}
          />

          {teesConRating(teeDelInvitado.courseTees).length > 0 && (
            <div style={{ marginTop: 16 }}>
              <SelectorTeeInvitado {...teeDelInvitado} campo={campoTee} deshabilitado={loading} />
            </div>
          )}

          <div style={{ display: 'flex', gap: 12 }}>
            <div style={{ flex: '1 1 0', minWidth: 0 }}>
              <label htmlFor="guest-hcp" style={rotuloCampo}>{hcpDelInvitado ? presentacionHcp.rotulo : `${presentacionHcp.rotulo} (opcional)`}</label>
              {/* type="text": un type="number" deja el valor en '' con "+2" (y se inscribía sin
                  hándicap sin avisar); inputMode "text" porque el teclado decimal del iPhone no tiene signo. */}
              <input
                id="guest-hcp"
                type="text"
                inputMode="text"
                autoComplete="off"
                placeholder={hcpDelInvitado ? 'Opcional' : PLACEHOLDER_CAMPO_HANDICAP}
                value={guestHcp}
                onChange={(e) => setGuestHcp(e.target.value)}
                {...campoGuestHcp.propsDelCampo}
                style={{ ...inputStyle, width: '100%', minHeight: 48, fontSize: FONT_SIZE.body }}
              />
            </div>
            {hcpDelInvitado && (
              <div style={{ flex: '1 1 0', minWidth: 0 }}>
                {/* Copa de 9: el HCP que se escribe es el de esos 9, y se dice en el rótulo (como en la lista). */}
                <label htmlFor={ID_CAMPO_HCP_DEL_ALTA} style={rotuloCampo}>{hcpDelInvitado.escala ? `HCP · ${hcpDelInvitado.escala}` : 'HCP'}</label>
                <input
                  id={ID_CAMPO_HCP_DEL_ALTA}
                  type="text"
                  inputMode="text"
                  autoComplete="off"
                  placeholder="Opcional"
                  value={hcpDelInvitado.texto}
                  onChange={(e) => hcpDelInvitado.onTexto(e.target.value)}
                  aria-invalid={hcpDelInvitado.aviso != null}
                  aria-describedby={hcpDelInvitado.aviso != null ? 'guest-hcp-juego-aviso' : undefined}
                  style={{ ...inputStyle, width: '100%', minHeight: 48, fontSize: FONT_SIZE.body }}
                />
              </div>
            )}
          </div>
          {/* Con dos casillas el comité no sabía cuál llenar (simulación LB Open 09-dic): basta una, la otra sale sola. */}
          {hcpDelInvitado && !guestHcp.trim() && !hcpDelInvitado.texto.trim() && (
            <p style={{ fontSize: FONT_SIZE.small, color: 'var(--text-2)', margin: '6px 0 0' }}>Escribe uno: con el índice, el HCP sale solo.</p>
          )}
          {campoGuestHcp.aviso != null && <AvisoCampo id={campoGuestHcp.idAviso}>{campoGuestHcp.aviso}</AvisoCampo>}
          {hcpDelInvitado?.aviso != null && <AvisoCampo id="guest-hcp-juego-aviso">{hcpDelInvitado.aviso}</AvisoCampo>}
          {hcpDelInvitado?.derivado && hcpDelInvitado.aviso == null && (
            <p style={{ fontSize: FONT_SIZE.small, color: 'var(--text-2)', margin: '6px 0 0' }}>{hcpDelInvitado.escala ? `Índice aproximado: sale del HCP de ${hcpDelInvitado.escala} con su tee.` : 'Índice aproximado: sale del HCP con su tee.'}</p>
          )}

          {campoEquipo}
          {sinIndiceGuest.pidiendo && (
            <AvisoSinIndice>Falta el {presentacionHcp.enFrase}: sin él juega con 0. Escríbelo o agrégalo así.</AvisoSinIndice>
          )}
          <button
            type="button"
            onClick={() => { void tapGuard(() => {
              if (!((hcpDelInvitado ? hcpDelInvitado.validarAlEnviar() : true) && campoGuestHcp.validarAlEnviar() && campoTee.validarAlEnviar())) return
              // Primer toque sin el dato: no inscribe y avisa. Sin llevar el foco al campo: el teclado tapaba el aviso y
              // el «Agregar sin índice»; quien lo tiene toca el campo y lo escribe.
              if (!sinIndiceGuest.alEnviar()) return
              return onInscribirGuest()
            }) }}
            disabled={loading || !guestReady}
            style={botonAgregar(loading || !guestReady)}
          >
            {loading ? 'Agregando…' : sinIndiceGuest.pidiendo ? `Agregar sin ${presentacionHcp.enFrase}` : 'Agregar'}
          </button>
        </div>
      ) : (
        <AgregarVarios lote={lote} onInscribirBatch={onInscribirBatch} hcpCalcMode={hcpCalcMode} campoEquipo={campoEquipo} />
      )}
    </div>
  )
}
