'use client'

import { useState } from 'react'
import { Check } from '@/components/icons'
import { BottomSheet } from '@/components/ui/BottomSheet'
import type { ConfigJuego } from '@/golf/formats/personalizado'
import { colores } from '../estilos'
import { fraseDelJuego, type TrozoDeFrase } from './frase-del-juego'
import { FONT_SIZE } from '@/lib/font-size'

type Valor = Extract<TrozoDeFrase, { tipo: 'valor' }>

/** Alto táctil mínimo de cada valor de la frase (se usa con guante y al sol). */
const ALTO_TACTIL = 44
/**
 * Renglón de la frase `compacta`, relativo a la letra (28 px, y más con la letra grande del teléfono). El blanco de 44 px toca
 * el margen del renglón vecino, nunca sus letras, así que tocar un valor siempre abre ese valor.
 */
const RENGLON_COMPACTO = 1.75

type Pieza = { tipo: 'texto'; texto: string } | { tipo: 'valor'; valor: Valor; puntuacion: string }

/** Pega a cada valor la puntuación con que empieza el texto que lo sigue (".", ",", ":"…). */
export function renglonesConPuntuacion(trozos: readonly TrozoDeFrase[]): Pieza[] {
  const piezas: Pieza[] = []
  for (const t of trozos) {
    if (t.tipo === 'valor') {
      piezas.push({ tipo: 'valor', valor: t, puntuacion: '' })
      continue
    }
    const previa = piezas[piezas.length - 1]
    const signos = previa?.tipo === 'valor' ? (/^[.,;:!?)]+/.exec(t.texto)?.[0] ?? '') : ''
    if (signos && previa?.tipo === 'valor') previa.puntuacion = signos
    const resto = t.texto.slice(signos.length)
    if (resto) piezas.push({ tipo: 'texto', texto: resto })
  }
  return piezas
}

/** La hoja de alternativas abierta (por el título del valor) y quién la mueve. */
export interface HojaDelValor {
  titulo: string | null
  abrir: (titulo: string) => void
  cerrar: () => void
}

interface Props {
  config: ConfigJuego
  holes: number
  onConfig: (c: ConfigJuego) => void
  /** Renglones corridos en vez de uno cada 44 px. */
  compacta?: boolean
  /** Con ella, la hoja la maneja quien llama (la navegación de la pantalla de dos pasos); sin ella, la frase sola. */
  hoja?: HojaDelValor
}

/** "Así se juega": la frase con cada valor tocable; tocarlo abre sus alternativas en una hoja inferior. */
export function FraseDelJuego({ config, holes, onConfig, compacta, hoja }: Props) {
  const [propio, setPropio] = useState<string | null>(null)
  const { titulo, abrir, cerrar } = hoja ?? { titulo: propio, abrir: setPropio, cerrar: () => setPropio(null) }
  const trozos = fraseDelJuego(config, holes)
  const abierto = trozos.find((t): t is Valor => t.tipo === 'valor' && t.titulo === titulo) ?? null

  return (
    <>
      {/* Sin `compacta`, cada renglón mide 44px (el alto táctil del valor): dos valores en renglones seguidos no se pisan. */}
      <p style={{ margin: 0, fontSize: FONT_SIZE.body, lineHeight: compacta ? RENGLON_COMPACTO : `${ALTO_TACTIL}px`, color: colores.texto }}>
        {renglonesConPuntuacion(trozos).map((t, i) => t.tipo === 'texto'
          ? <span key={i}>{t.texto}</span>
          : (
            // El valor y la puntuación que lo sigue van juntos: nunca queda un "." huérfano al inicio del renglón.
            <span key={i} style={{ whiteSpace: 'nowrap' }}>
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`${t.valor.titulo}: ${t.valor.texto}. Cambiar`}
                onClick={() => abrir(t.valor.titulo)}
                style={{
                  // El botón mide lo que mide su texto (sea "2" o "peor bola"), así la frase se lee corrida
                  // y la puntuación queda pegada. El área táctil de 44×44 la da el hijo absoluto, que no
                  // ocupa lugar en el renglón. minWidth/minHeight 0 anulan la regla global de botones.
                  display: 'inline-block', position: 'relative', minWidth: 0, minHeight: 0,
                  border: 0, background: 'transparent', padding: 0, margin: 0, font: 'inherit', fontWeight: 700,
                  lineHeight: 'inherit', color: colores.oroTexto, cursor: 'pointer',
                  textDecoration: `underline dotted ${colores.oroTexto}`, textDecorationThickness: '2px', textUnderlineOffset: '4px',
                }}
              >
                {t.valor.texto}
                <span
                  aria-hidden
                  style={{
                    position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                    width: '100%', minWidth: `${ALTO_TACTIL}px`, height: `${ALTO_TACTIL}px`,
                  }}
                />
              </button>
              {t.puntuacion}
            </span>
          ))}
      </p>
      <BottomSheet abierto={abierto != null} onCerrar={cerrar} etiqueta={abierto?.titulo ?? ''}>
        {abierto && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ fontSize: FONT_SIZE.body, fontWeight: 600, marginBottom: '4px' }}>{abierto.titulo}</div>
            {abierto.opciones.map(o => (
              <button
                key={o.etiqueta}
                type="button"
                aria-pressed={o.activa}
                onClick={() => { onConfig(o.config); cerrar() }}
                style={{
                  minHeight: '52px', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '0 16px', borderRadius: '12px', fontSize: FONT_SIZE.body, fontWeight: 600, cursor: 'pointer',
                  textAlign: 'left', color: colores.texto, background: colores.tarjeta,
                  border: o.activa ? `2px solid ${colores.texto}` : `1px solid ${colores.borde}`,
                }}
              >
                <span>{o.etiqueta.charAt(0).toUpperCase() + o.etiqueta.slice(1)}</span>
                {o.activa && <Check size={18} strokeWidth={2} aria-hidden="true" />}
              </button>
            ))}
          </div>
        )}
      </BottomSheet>
    </>
  )
}
