'use client'

import { useEffect, useState } from 'react'
import { BottomSheet } from '@/components/ui/BottomSheet'
import { AvisoCampo } from '@/components/ui/AvisoCampo'
import {
  ayudaPasoStyle,
  botonDeOroStyle,
  campoGrandeStyle,
  etiquetaPasoStyle,
  segmentadoStyle,
  segmentoStyle,
} from '@/app/organizador/nuevo/pasos/estilos'
import { swatchDeTee } from '@/golf/courses/tee-colors'
import { sinHcpPorTee } from '@/golf/ronda-libre/neto-sin-tee'
import { sinTeesParaElGenero, teesParaElGenero } from '@/golf/courses/tee-solo-damas'
import {
  formatearHandicap,
  leerCampoHandicap,
  MENSAJE_HANDICAP_OPCIONAL_NO_ES_NUMERO,
  MENSAJE_HANDICAP_UN_DECIMAL,
  textoCampoHandicap,
} from '@/golf/handicap-index-range'
import { NotaDeDatosParciales } from './AvisosDeLaCancha'
import type { CourseData } from '@/golf/core/course-handicap'
import type { ModoJuego } from '@/golf/core/rules'
import { useCampoHandicap } from '@/hooks/useCampoHandicap'
import type { CourseTee } from '@/lib/data/ronda-libre-nueva'
import { leFaltaElRojo, RojoNoCargo, type LecturaDelRojo } from '../RojoNoCargo'
import { botonDeTextoStyle } from './Seccion'
import { formulaDelHcp } from './formula-del-hcp'
import { nombresDeTees } from './nombre-de-tee'
import { FONT_SIZE } from '@/lib/font-size'

/** El jugador que se edita en la hoja: el creador o un rival. */
export interface JugadorDeLaHoja {
  id: string
  /** Como se ve en la lista («Pedro», «Jugador 2»). */
  nombre: string
  esCreador: boolean
  /** A un varón no se le ofrece el Rojo; `null` = no se sabe y no se descarta nada. */
  genero: string | null
  indice: number | null
  hcpManual: number | null
  /** El tee con que juega; `null` = tiene que elegirlo. */
  tee: string | null
  /** Solo los invitados (sin cuenta) llevan teléfono: a quien tiene cuenta le llega la ronda en la app. */
  telefono: string | null
}

interface Props {
  abierto: boolean
  onCerrar: () => void
  jugador: JugadorDeLaHoja | null
  modo: ModoJuego
  /** Hoyos de la ronda: el HCP se muestra y se escribe siempre a 18; en 9 se dice, porque se recibe la mitad. */
  holes: number
  tees: CourseTee[]
  /** La lectura del Rojo de damas: si no llegó, su fila dice que no cargó y deja reintentar. */
  setup: LecturaDelRojo
  hcpVisibleDe: (indice: number | null | undefined, tee: string | null | undefined) => number | null
  datosParaMostrar: (tee: string | null | undefined) => CourseData | null
  onIndice: (indice: number | null) => void
  onHcpManual: (hcp: number | null) => void
  onTee: (tee: string) => void
  onTelefono?: (telefono: string) => void
  /** Ausente para el creador: él no sale de su ronda. */
  onQuitar?: () => void
}

/**
 * La hoja de un jugador: su índice (o su HCP a mano, solo para esta ronda), su tee, y si es invitado su teléfono.
 *
 * En gross no hay HCP que pedir: la hoja muestra el tee solo si falta (la ronda no se crea sin él) y el teléfono. El
 * HCP que se muestra es el de 18 hoyos (`hcpVisibleDe`) con la fórmula y los datos con que sale, para que el número
 * se pueda revisar contra la tarjeta del club.
 */
export function HojaDelHandicap(props: Props) {
  const etiqueta = props.jugador ? `Datos de ${props.jugador.nombre}` : 'Datos del jugador'
  // Un HCP a mano mal escrito («12.5») no se manda: la hoja no cierra (ni «Listo», ni Escape, ni el telón) hasta que se
  // corrija o se vuelva al índice, para no salir jugando con el índice sin que se note. El aviso dice qué falta.
  const [hcpPorCorregir, setHcpPorCorregir] = useState(false)
  const cerrar = () => { if (!hcpPorCorregir) props.onCerrar() }
  return (
    <BottomSheet
      abierto={props.abierto && props.jugador != null}
      onCerrar={cerrar}
      etiqueta={etiqueta}
      pie={
        <button type="button" onClick={cerrar} disabled={hcpPorCorregir} style={botonDeOroStyle(!hcpPorCorregir, false)}>
          Listo
        </button>
      }
    >
      {/* Con `key`: cada jugador abre su hoja con sus propios valores, no los textos del anterior. */}
      {props.jugador && (
        <Contenido key={props.jugador.id} {...props} jugador={props.jugador} onHcpPorCorregir={setHcpPorCorregir} />
      )}
    </BottomSheet>
  )
}

function Contenido(props: Props & { jugador: JugadorDeLaHoja; onHcpPorCorregir: (v: boolean) => void }) {
  const { jugador, modo } = props
  const neto = modo === 'neto'
  const [aMano, setAMano] = useState(jugador.hcpManual != null)
  const idIndice = `hoja-${jugador.id}-indice`
  const idHcp = `hoja-${jugador.id}-hcp`
  const campoIndice = useCampoHandicap(jugador.indice, props.onIndice)
  // El HCP a mano es un número entero (el HCP de cancha): «12.5» no se manda. Texto propio y no `useCampoHandicap`:
  // ese hook vuelve a escribir el texto cuando el valor del padre cambia, y el null que manda «15.5» borraba lo escrito.
  // Solo esta hoja cambia el HCP a mano y se monta por jugador (`key`), así que el texto no tiene con quién desfasarse.
  const [textoHcp, setTextoHcp] = useState(() => textoCampoHandicap(jugador.hcpManual))
  const leidoHcp = leerCampoHandicap(textoHcp)
  const hcpInvalido = leidoHcp.estado === 'invalido'
  const hcpConDecimales = leidoHcp.valor != null && !Number.isInteger(leidoHcp.valor)
  const porCorregir = aMano && neto && (hcpInvalido || hcpConDecimales)
  const { onHcpPorCorregir } = props
  useEffect(() => {
    onHcpPorCorregir(porCorregir)
    return () => onHcpPorCorregir(false)
  }, [porCorregir, onHcpPorCorregir])
  const a18 = props.holes === 9
  const tituloDelNumero = a18 ? 'HCP a 18 hoyos' : 'HCP en esta ronda'
  const su = jugador.esCreador ? 'tu' : 'su'
  const onTextoHcp = (t: string) => {
    setTextoHcp(t)
    const { valor } = leerCampoHandicap(t)
    props.onHcpManual(valor != null && Number.isInteger(valor) ? valor : null)
  }

  const nombreDeTee = nombresDeTees(props.tees)
  const faltaTee = jugador.tee == null
  // En gross el tee no cambia nada del score: se elige solo si falta.
  const tees = teesParaElGenero(props.tees, jugador.genero)
  const faltaElRojo = leFaltaElRojo(props.setup, jugador.genero)
  const noHayTees = sinTeesParaElGenero(props.tees, jugador.genero)
  const muestraTees = !noHayTees && (props.tees.length > 0 || faltaElRojo) && (faltaTee || (neto && (props.tees.length > 1 || faltaElRojo)))

  const sinSuTee = sinHcpPorTee(props.tees, { genero: jugador.genero, tees: jugador.tee })
  const hcp = aMano ? jugador.hcpManual : sinSuTee ? null : props.hcpVisibleDe(jugador.indice, jugador.tee)
  const datos = !aMano && !sinSuTee && jugador.indice != null ? props.datosParaMostrar(jugador.tee) : null

  const elegirModoDelHcp = (mano: boolean) => {
    setAMano(mano)
    // Volver al índice borra el HCP a mano: si quedara guardado, la ronda seguiría jugando con él. Volver a «HCP a
    // mano» lo manda de nuevo: el campo conserva lo escrito y la ronda tiene que jugar con lo que se ve.
    if (mano) onTextoHcp(textoHcp)
    else props.onHcpManual(null)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <h2 style={{ margin: 0, fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)' }}>{jugador.nombre}</h2>

      {neto && (
        <>
          <div role="group" aria-label={`Cómo se da ${su} hándicap`} style={segmentadoStyle}>
            {([false, true] as const).map(mano => (
              <button
                key={String(mano)}
                type="button"
                aria-pressed={aMano === mano}
                onClick={() => elegirModoDelHcp(mano)}
                style={{ ...segmentoStyle(aMano === mano), fontSize: FONT_SIZE.body }}
              >
                {mano ? 'HCP a mano' : jugador.esCreador ? 'Tu índice' : 'Su índice'}
              </button>
            ))}
          </div>

          {aMano ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label htmlFor={idHcp} style={etiquetaPasoStyle}>{tituloDelNumero}</label>
              <input
                id={idHcp}
                type="text"
                inputMode="text"
                autoComplete="off"
                placeholder="ej. 14"
                value={textoHcp}
                onChange={e => onTextoHcp(e.target.value)}
                aria-invalid={hcpInvalido || hcpConDecimales}
                aria-describedby={`${idHcp}-ayuda`}
                style={{ ...campoGrandeStyle, fontVariantNumeric: 'tabular-nums' }}
              />
              {hcpInvalido && <AvisoCampo id={`${idHcp}-error`}>Escribe un número entero (14, o +2 si es plus).</AvisoCampo>}
              {hcpConDecimales && <AvisoCampo id={`${idHcp}-error`}>El HCP es un número entero, sin decimales.</AvisoCampo>}
              <p id={`${idHcp}-ayuda`} style={ayudaPasoStyle}>
                Solo para esta ronda: {su} índice no cambia.{a18 ? ` En 9 hoyos ${jugador.esCreador ? 'recibes' : 'recibe'} cerca de la mitad.` : ''}
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label htmlFor={idIndice} style={etiquetaPasoStyle}>Índice</label>
              <input
                id={idIndice}
                type="text"
                inputMode="text"
                autoComplete="off"
                placeholder="ej. 18.5 o +2"
                value={campoIndice.texto}
                onChange={e => campoIndice.onTexto(e.target.value)}
                aria-invalid={campoIndice.bloquea}
                aria-describedby={campoIndice.invalido || campoIndice.dosDecimales ? `${idIndice}-error` : undefined}
                style={{ ...campoGrandeStyle, fontVariantNumeric: 'tabular-nums' }}
              />
              {campoIndice.invalido && <AvisoCampo id={`${idIndice}-error`}>{MENSAJE_HANDICAP_OPCIONAL_NO_ES_NUMERO}</AvisoCampo>}
              {campoIndice.dosDecimales && <AvisoCampo id={`${idIndice}-error`}>{MENSAJE_HANDICAP_UN_DECIMAL}</AvisoCampo>}
              {jugador.indice == null && !campoIndice.bloquea && (
                <p style={ayudaPasoStyle}>Sin índice juega gross.</p>
              )}
            </div>
          )}
        </>
      )}

      {noHayTees && <NotaDeDatosParciales />}
      {muestraTees && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span id={`hoja-${jugador.id}-tee`} style={etiquetaPasoStyle}>Tee de salida</span>
          <div role="group" aria-labelledby={`hoja-${jugador.id}-tee`} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {tees.map(t => {
              const val = t.nombre.toLowerCase()
              const elegido = jugador.tee === val
              const muestra = swatchDeTee(t.nombre)
              return (
                <button
                  key={val}
                  type="button"
                  aria-pressed={elegido}
                  onClick={() => props.onTee(val)}
                  style={{
                    appearance: 'none', display: 'inline-flex', alignItems: 'center', gap: 8,
                    minHeight: 48, padding: '0 16px', borderRadius: 999, cursor: 'pointer',
                    fontFamily: 'inherit', fontSize: FONT_SIZE.body, fontWeight: 600, color: 'var(--text)',
                    // Como `opcionSueltaStyle`: la elegida se ve por el borde y el fondo, no solo por el grosor.
                    background: elegido ? 'var(--status-open-bg)' : 'var(--input-bg, var(--bg-surface))',
                    border: elegido ? '2px solid var(--brand-on-bg)' : '1px solid var(--campo, var(--border-md))',
                  }}
                >
                  <span
                    aria-hidden
                    style={{
                      width: 14, height: 14, borderRadius: '50%', flex: 'none',
                      background: muestra?.swatch ?? 'var(--text-3)',
                      border: muestra?.border ? `1px solid ${muestra.border}` : 'none',
                    }}
                  />
                  {nombreDeTee(val)}
                </button>
              )
            })}
          </div>
          {faltaElRojo && <RojoNoCargo setup={props.setup} />}
          {faltaTee && <p style={{ ...ayudaPasoStyle, color: 'var(--error-fg)' }}>Elige {su} tee: sin él no se crea la ronda.</p>}
        </div>
      )}

      {neto && hcp != null && (
        <div style={{
          display: 'flex', flexDirection: 'column', gap: 4, padding: '14px 16px', borderRadius: 14,
          background: 'var(--bg-surface)', border: '1px solid var(--border)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
            <span style={{ fontSize: FONT_SIZE.body, color: 'var(--text-2)' }}>{tituloDelNumero}</span>
            <span style={{ fontSize: FONT_SIZE.stat, fontWeight: 700, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>
              {formatearHandicap(hcp)}
            </span>
          </div>
          {datos && jugador.indice != null && (
            <>
              <span style={{ fontSize: FONT_SIZE.small, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>
                {formulaDelHcp(jugador.indice, datos)}
              </span>
              <span style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-3)' }}>
                índice × slope ÷ 113 + (rating − par). Fórmula del WHS.{a18 ? ` En 9 hoyos ${jugador.esCreador ? 'recibes' : 'recibe'} cerca de la mitad.` : ''}
              </span>
            </>
          )}
        </div>
      )}

      {props.onTelefono && jugador.telefono != null && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor={`hoja-${jugador.id}-tel`} style={etiquetaPasoStyle}>Teléfono (opcional)</label>
          <input
            id={`hoja-${jugador.id}-tel`}
            type="tel"
            autoComplete="off"
            placeholder="WhatsApp, para mandarle la ronda"
            value={jugador.telefono}
            onChange={e => props.onTelefono?.(e.target.value)}
            style={campoGrandeStyle}
          />
        </div>
      )}

      {props.onQuitar && (
        <button
          type="button"
          onClick={() => { props.onQuitar?.(); props.onCerrar() }}
          style={{ ...botonDeTextoStyle, alignSelf: 'flex-start', color: 'var(--error-fg)' }}
        >
          Quitar a {jugador.nombre}
        </button>
      )}
    </div>
  )
}
