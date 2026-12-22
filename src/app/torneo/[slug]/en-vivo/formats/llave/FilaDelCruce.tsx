'use client'

// Fila de un cruce de la llave (PR 5b, variante A). El idioma de la fila del match de la copa (`FilaDelMatchDeLaCopa`:
// nombres frente a frente, el estado grande al centro, la flecha que abre el hoyo a hoyo), con una regla más dura de
// SIMETRÍA (Juanjo, 22-dic): los dos lados son iguales —la siembra en el borde de afuera de cada uno, el mismo tamaño y
// ningún fondo de un solo lado—; quien va arriba o ganó se distingue solo por el peso de su nombre, y quien perdió se
// atenúa. Todo lo que dice sale de `filaDelCruce` (`llave-texto.ts`).

import { ChevronDown } from 'lucide-react'
import type { CSSProperties } from 'react'
import { NombreDeLaFila } from '../NombreDeLaFila'
import type { FilaDeLaLlave, LadoDeLaFila } from './llave-texto'

const SANS = "var(--font-dm-sans, 'DM Sans', sans-serif)"
/** Botón sin estilo del navegador que CONSERVA el anillo de foco del teclado. */
const BOTON_LIMPIO = { appearance: 'none', background: 'transparent', border: 0, padding: 0, margin: 0, color: 'inherit', textAlign: 'inherit' } as const
export const FOCO = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[color:var(--brand-on-bg)]'
/** Ancho del centro: el mismo de la fila de la copa. */
const ANCHO_DEL_CENTRO_PX = 92

function Mitad({ fila, lado }: { fila: FilaDeLaLlave; lado: 'a' | 'b' }) {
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
  const gana = fila.destacado === lado
  const pierde = fila.definido && !gana
  return (
    <span data-testid={`cruce-lado-${lado}`} data-destacado={gana || undefined} style={base}>
      <span className="num" style={{ flex: 'none', minWidth: '16px', fontSize: '13px', fontWeight: 500, color: 'var(--text-2)', textAlign: 'center' }}>
        {l.siembra > 0 ? l.siembra : ''}
      </span>
      <NombreDeLaFila
        nombre={l.nombre}
        corto={l.corto}
        alinear={izquierda ? 'left' : 'right'}
        style={{ fontSize: '16px', fontWeight: gana ? 700 : 500, color: pierde ? 'var(--text-2)' : 'var(--text)' }}
      />
    </span>
  )
}

export function FilaDelCruce({ fila, abierto, onToggle }: { fila: FilaDeLaLlave; abierto: boolean; onToggle: () => void }) {
  const { centro } = fila
  const seAbre = fila.hoyos != null
  const bye = fila.cruce.estado === 'bye'
  const contenido = (
    <>
      <Mitad fila={fila} lado="a" />
      <span aria-hidden style={{ width: `${ANCHO_DEL_CENTRO_PX}px`, flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px', textAlign: 'center', padding: '6px 0' }}>
        <span
          data-testid="cruce-principal"
          className="num"
          style={centro.tono === 'tenue'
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
      <Mitad fila={fila} lado="b" />
    </>
  )
  const estilo: CSSProperties = { boxSizing: 'border-box', width: '100%', minHeight: bye ? '56px' : '72px', display: 'flex', alignItems: 'stretch', fontFamily: SANS }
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
