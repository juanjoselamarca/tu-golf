'use client'

// Fila de un cruce de la llave (PR 5b, variante A). El idioma de la fila del match de la copa (`FilaDelMatchDeLaCopa`:
// nombres frente a frente, el estado grande al centro, la flecha que abre el hoyo a hoyo), con una regla más dura de
// SIMETRÍA (Juanjo, 22-dic): los dos lados son iguales —la siembra en el borde de afuera de cada uno, el mismo tamaño y
// ningún fondo de un solo lado—; quien va arriba o ganó se distingue solo por el peso de su nombre, y quien perdió se
// atenúa. Todo lo que dice sale de `filaDelCruce` (`llave-texto.ts`).

import { ChevronDown } from 'lucide-react'
import { useCallback, useState, type CSSProperties } from 'react'
import { NombreEnteroDeLaFila } from '../NombreDeLaFila'
import type { FilaDeLaLlave, LadoDeLaFila } from './llave-texto'

const SANS = "var(--font-dm-sans, 'DM Sans', sans-serif)"
/** Botón sin estilo del navegador que CONSERVA el anillo de foco del teclado. */
const BOTON_LIMPIO = { appearance: 'none', background: 'transparent', border: 0, padding: 0, margin: 0, color: 'inherit', textAlign: 'inherit' } as const
export const FOCO = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[color:var(--brand-on-bg)]'
/** Ancho del centro: el mismo de la fila de la copa. */
const ANCHO_DEL_CENTRO_PX = 92

function Mitad({ fila, lado, paso, onPaso }: { fila: FilaDeLaLlave; lado: 'a' | 'b'; paso: number; onPaso: (lado: 'a' | 'b', paso: number) => void }) {
  const l: LadoDeLaFila = fila[lado]
  const izquierda = lado === 'a'
  const base: CSSProperties = {
    flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: '8px', padding: '8px',
    flexDirection: izquierda ? 'row' : 'row-reverse', textAlign: izquierda ? 'left' : 'right',
  }
  if (l.tipo === 'vacio') return <span data-testid={`cruce-lado-${lado}`} style={base} />
  if (l.tipo === 'por_definir') {
    return (
      <span data-testid={`cruce-lado-${lado}`} style={base}>
        <span data-testid="cruce-por-definir" style={{ fontSize: '14px', lineHeight: 1.3, color: 'var(--text-2)', border: '1px dashed var(--border-md)', borderRadius: '8px', padding: '4px 8px', maxWidth: '100%' }}>
          {l.texto}
        </span>
      </span>
    )
  }
  // Simetría: el que va arriba (o ganó) en negrita y el otro atenuado, en juego igual que terminado; en AS, iguales.
  const gana = fila.destacado === lado
  const pierde = fila.destacado != null && !gana
  return (
    <span data-testid={`cruce-lado-${lado}`} data-destacado={gana || undefined} style={base}>
      <span className="num" style={{ flex: 'none', minWidth: '16px', fontSize: '13px', fontWeight: 500, color: 'var(--text-2)', textAlign: 'center' }}>
        {l.siembra > 0 ? l.siembra : ''}
      </span>
      {/* Nombre completo a los dos lados, nunca abreviado ni cortado (se achica dentro de la escala si no cabe). */}
      <NombreEnteroDeLaFila
        nombre={l.nombre}
        alinear={izquierda ? 'left' : 'right'}
        style={{ fontWeight: gana ? 700 : 500, color: pierde ? 'var(--text-2)' : 'var(--text)' }}
        paso={paso}
        onPaso={(p) => onPaso(lado, p)}
      />
    </span>
  )
}

/** El bye no es un match: una línea de ancho completo, la siembra y el nombre a la izquierda y «bye» a la derecha. */
function FilaDelBye({ fila }: { fila: FilaDeLaLlave }) {
  const l = fila.a.tipo === 'jugador' ? fila.a : fila.b.tipo === 'jugador' ? fila.b : null
  return (
    <div role="group" aria-label={fila.etiqueta} data-testid="fila-del-cruce" data-estado="bye"
      style={{ boxSizing: 'border-box', width: '100%', minHeight: '48px', display: 'flex', alignItems: 'center', gap: '8px', padding: '0 12px 0 8px', fontFamily: SANS }}>
      <span className="num" style={{ flex: 'none', minWidth: '16px', fontSize: '13px', fontWeight: 500, color: 'var(--text-2)', textAlign: 'center' }}>
        {l && l.siembra > 0 ? l.siembra : ''}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <NombreEnteroDeLaFila nombre={l?.nombre ?? ''} alinear="left" style={{ fontWeight: 500, color: 'var(--text)' }} />
      </span>
      <span data-testid="cruce-principal" style={{ flex: 'none', fontSize: '14px', fontWeight: 500, color: 'var(--text-2)' }}>bye</span>
    </div>
  )
}

/** Los dos nombres de la fila al mismo tamaño: el paso de la escala del que menos cabe (simetría). Solo cuentan los lados con jugador. */
function usePasoComun(fila: FilaDeLaLlave) {
  const [pasos, setPasos] = useState({ a: 0, b: 0 })
  const onPaso = useCallback((lado: 'a' | 'b', p: number) => setPasos((s) => (s[lado] === p ? s : { ...s, [lado]: p })), [])
  const de = (lado: 'a' | 'b') => (fila[lado].tipo === 'jugador' ? pasos[lado] : 0)
  return { paso: Math.max(de('a'), de('b')), onPaso }
}

export function FilaDelCruce({ fila, abierto, onToggle }: { fila: FilaDeLaLlave; abierto: boolean; onToggle: () => void }) {
  const { centro } = fila
  const { paso, onPaso } = usePasoComun(fila)
  const seAbre = fila.hoyos != null
  if (fila.cruce.estado === 'bye') return <FilaDelBye fila={fila} />
  const contenido = (
    <>
      <Mitad fila={fila} lado="a" paso={paso} onPaso={onPaso} />
      <span aria-hidden style={{ width: `${ANCHO_DEL_CENTRO_PX}px`, flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px', textAlign: 'center', padding: '6px 0' }}>
        <span
          data-testid="cruce-principal"
          className="num"
          style={centro.tono === 'tenue' || centro.principalChico
            ? { fontSize: '14px', fontWeight: 500, lineHeight: 1.25, color: 'var(--text-2)' }
            : { fontSize: '18px', fontWeight: 700, lineHeight: 1.2, color: 'var(--text)' }}
        >
          {centro.principal}
        </span>
        {centro.detalle && (
          <span
            data-testid="cruce-detalle"
            style={{ fontSize: '13px', lineHeight: 1.25, fontWeight: centro.tono === 'aviso' ? 600 : 400, color: centro.tono === 'aviso' ? 'var(--status-warn-fg)' : 'var(--text-2)' }}
          >
            {centro.detalle}
          </span>
        )}
        {seAbre && (
          <ChevronDown data-testid="cruce-flecha" aria-hidden size={16} strokeWidth={2} color="var(--text-2)" style={{ transform: abierto ? 'rotate(180deg)' : undefined, transition: 'transform 150ms ease-out' }} />
        )}
      </span>
      <Mitad fila={fila} lado="b" paso={paso} onPaso={onPaso} />
    </>
  )
  const estilo: CSSProperties = { boxSizing: 'border-box', width: '100%', minHeight: '72px', display: 'flex', alignItems: 'stretch', fontFamily: SANS }
  if (!seAbre) {
    return <div role="group" aria-label={fila.etiqueta} data-testid="fila-del-cruce" data-estado={fila.cruce.estado} style={estilo}>{contenido}</div>
  }
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={abierto}
      aria-label={fila.etiqueta}
      data-testid="fila-del-cruce"
      data-estado={fila.cruce.estado}
      className={FOCO}
      style={{ ...BOTON_LIMPIO, ...estilo, cursor: 'pointer' }}
    >
      {contenido}
    </button>
  )
}
