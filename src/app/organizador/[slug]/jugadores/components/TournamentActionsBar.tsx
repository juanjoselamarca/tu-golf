'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { CSSProperties } from 'react'
import { useTecladoAbierto } from '../hooks/useTecladoAbierto'
import { buildInvitacionAlTorneoShare } from '@/golf/share/payload'
import { VAR_AVISOS_SOBRE_BARRA } from '@/hooks/useToast'

/** Acción secundaria de la barra (Abrir inscripciones / Compartir link).
 *  Variante nav (DESIGN §5): sin relleno, borde y texto --brand-on-bg (con el
 *  tinte dorado de fondo el texto bajaba a 4,37:1 en claro). */
const estiloSecundario: CSSProperties = {
  background: 'transparent',
  color: 'var(--brand-on-bg)',
  fontWeight: 600,
  fontSize: '14px',
  lineHeight: 1.25,
  padding: '12px 14px',
  minHeight: '48px',
  borderRadius: '8px',
  border: '1px solid var(--brand-on-bg)',
  cursor: 'pointer',
  transition: 'all 200ms',
  // Base = su texto (no 0). Es el único de la fila que se achica: si no cabe (p. ej. con letra grande), el que
  // se parte en dos líneas es este, nunca el botón de iniciar.
  flex: '1 1 auto',
  minWidth: 0,
  // Con letra grande del sistema o a 320 px, «inscripciones» se corta dentro de su caja en vez de meterse bajo el
  // botón de iniciar, que ya no cede ancho.
  overflowWrap: 'anywhere',
}

/** «Hoja de salida» / «Ver scoring» con el torneo en juego: mismo ancho, ocupan la fila (LB-32). */
const estiloFilaEnJuego: CSSProperties = {
  fontWeight: 600,
  fontSize: '15px',
  lineHeight: 1.25,
  padding: '12px 14px',
  minHeight: '48px',
  borderRadius: '8px',
  cursor: 'pointer',
  transition: 'all 200ms',
  flex: '1 1 0%',
  minWidth: 0,
}

/**
 * «Cerrar torneo» / «Reabrir torneo»: tokens de error (DESIGN), que cambian con el tema. El #fca5a5 fijo de antes
 * quedaba en 1,44:1 en modo claro. Contraste del texto sobre --error-bg compositado: 5,31:1 claro, 8,77:1 oscuro.
 */
const estiloPeligro: CSSProperties = {
  background: 'var(--error-bg)',
  color: 'var(--error-fg)',
  border: '1px solid var(--error-border)',
  borderRadius: '8px',
  minHeight: '48px',
  transition: 'all 200ms',
  whiteSpace: 'nowrap',
  flexShrink: 0,
}

/**
 * Texto del botón de iniciar. Sin número: «Iniciar torneo · 0» invitaba a partir con nadie y «· 12» no decía qué
 * contaba (Juanjo 07-dic). Dice lo que hace: abre la hoja que revisa qué falta (`RevisarEIniciarSheet`), con la cuenta de
 * jugadores y matches; el «Iniciar torneo» que inicia de verdad es el de esa hoja.
 */
export const TEXTO_INICIAR_TORNEO = 'Revisar e iniciar'

interface Props {
  tournamentStatus: string
  slug: string
  tournamentName: string
  /**
   * La portada del «Torneo dos formatos» si ya se puede compartir: «Compartir link» copia /evento/<slug>,
   * el mismo link que manda el WhatsApp de la tarjeta de invitación. Sin portada, el link de inscripción del torneo.
   */
  portada?: { slug: string; nombre: string } | null
  /** Jugadores APROBADOS (los que reciben tarjeta al iniciar). */
  playersCount: number
  starting: boolean
  preparandoInicio: boolean
  closing: boolean
  opening: boolean
  allRoundsClosed: boolean
  /** Abre la hoja «Iniciar torneo» (`RevisarEIniciarSheet`): ahí se ve qué falta y se inicia. */
  onStart: () => void
  onOpenInscriptions: () => void
  /**
   * Torneo de un evento de dos formatos: inscribe el comité, así que con inscripciones abiertas la acción que sigue es
   * «Agregar jugador», no «Compartir link» (el link del evento está en el ícono de arriba). Sin esto, «Compartir link».
   */
  onAgregarJugador?: () => void
  onClose: () => void
  onReopen: () => void
  /** Altura real de la barra (cambia con el ancho): la página la usa de holgura inferior. */
  onAltura?: (px: number) => void
}

/** Barra de acciones fija inferior: cambia según estado del torneo
 *  (draft → abrir inscripciones/iniciar; open → compartir link/iniciar;
 *  in_progress → salida/scoring/cerrar; closed → reabrir/leaderboard). */
export function TournamentActionsBar({
  tournamentStatus, slug, tournamentName, portada = null, playersCount, starting, preparandoInicio, closing, opening, allRoundsClosed,
  onStart, onOpenInscriptions, onAgregarJugador, onClose, onReopen, onAltura,
}: Props) {
  const router = useRouter()
  const [copied, setCopied] = useState(false)
  const barraRef = useRef<HTMLDivElement>(null)
  // Con el teclado abierto la barra fija sube con él y tapa el campo que se
  // está escribiendo: se esconde (y su alto pasa a 0) mientras dure.
  const tecladoAbierto = useTecladoAbierto()

  // La barra es fija y su alto depende de cuántas
  // filas ocupan los botones: se mide en vez de estimarlo, para que nunca tape
  // la última fila de la tabla.
  // El mismo alto sube los avisos flotantes (`ToastContainer`) por encima de la barra: «Horarios generados» tapaba
  // los botones (A6, 07-dic).
  useEffect(() => {
    const el = barraRef.current
    if (!el) return
    const raiz = document.documentElement
    const informar = () => {
      const caja = el.getBoundingClientRect()
      onAltura?.(caja.height)
      // La distancia desde el borde inferior de la pantalla hasta el TOPE de la barra, no su alto: en el teléfono la
      // barra va sobre el nav (`.organizador-barra-acciones`, bottom 56 px + safe-area) y con el alto solo el aviso
      // caía encima de «Revisar e iniciar» (revisión Fable, 07-dic). Escondida (alto 0): sin variable, manda el 88.
      const sobre = caja.height > 0 ? Math.round(window.innerHeight - caja.top) + 12 : 0
      raiz.style.setProperty(VAR_AVISOS_SOBRE_BARRA, `${sobre}px`)
    }
    informar()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(informar)
    ro?.observe(el)
    // Al cruzar los 767 px cambia el `bottom` de la barra sin cambiar su alto: el ResizeObserver no se entera.
    window.addEventListener('resize', informar)
    return () => { ro?.disconnect(); window.removeEventListener('resize', informar); raiz.style.removeProperty(VAR_AVISOS_SOBRE_BARRA) }
  }, [onAltura])

  const handleShareLink = async () => {
    // El mismo link que la tarjeta de invitación y el ícono del panel (`buildInvitacionAlTorneoShare`).
    const url = buildInvitacionAlTorneoShare({ tournamentName, slug, portada }).url
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback: si clipboard falla (http inseguro / permisos), abrir el link
      // para que el organizador lo copie a mano. Nunca dejamos sin salida.
      window.prompt(portada ? 'Copia el link del evento:' : 'Copia el link de inscripción:', url)
    }
  }

  // Antes de iniciar, la barra fija lleva UNA fila: la acción que sigue + Iniciar.
  // Eliminar y "Volver a borrador" viven al final de la página
  // (`AccionesDeGestion`): con 3 botones apilados + el motivo en caja, la barra
  // tapaba media pantalla en un teléfono (inbox 16-nov).
  const preInicio = tournamentStatus === 'draft' || tournamentStatus === 'open'

  return (
    <div ref={barraRef} className="organizador-barra-acciones" style={{ position: 'fixed', bottom: 0, left: 0, right: 0, background: 'var(--bg)', borderTop: '1px solid var(--border-md)', padding: preInicio ? '10px 16px' : '16px 24px', paddingBottom: `calc(${preInicio ? 22 : 16}px + env(safe-area-inset-bottom, 0px))` /* ≥20: el botón JUGAR del nav sobresale ~15 px hacia arriba */, display: tecladoAbierto ? 'none' : 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: preInicio ? '8px' : '12px', zIndex: 50 }}>
      {preInicio && (
        <div style={{ display: 'flex', gap: '10px', width: '100%', maxWidth: '640px' }}>
          {tournamentStatus === 'draft' ? (
            <button
              onClick={onOpenInscriptions}
              disabled={opening}
              style={{ ...estiloSecundario, cursor: opening ? 'not-allowed' : 'pointer' }}
            >
              {opening ? 'Abriendo...' : 'Abrir inscripciones'}
            </button>
          ) : onAgregarJugador ? (
            <button onClick={onAgregarJugador} style={estiloSecundario}>
              Agregar jugador
            </button>
          ) : (
            // En 'open' el estado ya lo dice el badge del header ("Inscripciones abiertas").
            <button onClick={handleShareLink} style={estiloSecundario}>
              {copied ? '¡Link copiado!' : 'Compartir link'}
            </button>
          )}
          <BotonIniciar playersCount={playersCount} starting={starting} preparando={preparandoInicio} onStart={onStart} />
        </div>
      )}

      {tournamentStatus === 'in_progress' && (
        <>
          <div data-fila-en-juego style={{ display: 'flex', gap: '10px', width: '100%', maxWidth: '640px' }}>
            <button
              onClick={() => router.push(`/organizador/${slug}/salida`)}
              style={{ ...estiloFilaEnJuego, background: 'transparent', color: 'var(--brand-on-bg)', border: '1px solid var(--brand-on-bg)' }}
            >
              Hoja de salida
            </button>
            <button
              onClick={() => router.push(`/organizador/${slug}/scoring`)}
              style={{ ...estiloFilaEnJuego, background: 'var(--brand)', color: '#070d18', fontWeight: 700, border: 'none' }}
            >
              Ver scoring
            </button>
          </div>
          {allRoundsClosed && (
            <button
              onClick={onClose}
              disabled={closing}
              style={{ ...estiloPeligro, fontWeight: 700, fontSize: '16px', padding: '14px 30px', cursor: closing ? 'not-allowed' : 'pointer' }}
            >
              {closing ? 'Cerrando...' : 'Cerrar torneo'}
            </button>
          )}
        </>
      )}

      {tournamentStatus === 'closed' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: '12px' }}>
          <button
            onClick={onReopen}
            disabled={closing}
            style={{ ...estiloPeligro, fontWeight: 600, fontSize: '15px', padding: '12px 20px', cursor: closing ? 'not-allowed' : 'pointer' }}
          >
            {closing ? 'Reabriendo...' : 'Reabrir torneo'}
          </button>
          <button
            onClick={() => window.open(`/torneo/${slug}`, '_blank')}
            style={{
              background: 'var(--brand)',
              color: '#070d18',
              fontWeight: 700,
              fontSize: '14px',
              padding: '12px 24px',
              borderRadius: '8px',
              border: 'none',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            Ver leaderboard
          </button>
        </div>
      )}
    </div>
  )
}


/**
 * "Iniciar torneo": abre la hoja que revisa qué falta (`RevisarEIniciarSheet`), así que solo se apaga mientras
 * inicia. El conteo es de jugadores aprobados.
 */
function BotonIniciar({ playersCount, starting, preparando, onStart }: {
  playersCount: number
  starting: boolean
  preparando: boolean
  onStart: () => void
}) {
  const ocupado = starting || preparando
  // Sin aprobados todavía no es el paso que sigue: se ve como secundario (abre igual la hoja, que dice qué falta).
  const sinJugadores = playersCount === 0
  return (
    <button
      onClick={() => onStart()}
      disabled={ocupado}
      data-sin-jugadores={sinJugadores || undefined}
      style={{
        background: sinJugadores ? 'transparent' : 'var(--brand)',
        color: sinJugadores ? 'var(--text-2)' : '#070d18',
        fontWeight: 700,
        fontSize: '15px',
        lineHeight: 1.25,
        padding: '12px 14px',
        minHeight: '48px',
        borderRadius: '8px',
        border: sinJugadores ? '1px solid var(--border-md)' : 'none',
        cursor: ocupado ? 'not-allowed' : 'pointer',
        transition: 'all 200ms',
        // LB-32: siempre en una línea. No se achica (shrink 0): con dos dígitos la acción secundaria cede el ancho.
        flex: '1.3 0 auto',
        whiteSpace: 'nowrap',
      }}
    >
      {preparando ? 'Preparando...' : starting ? 'Iniciando...' : TEXTO_INICIAR_TORNEO}
    </button>
  )
}
