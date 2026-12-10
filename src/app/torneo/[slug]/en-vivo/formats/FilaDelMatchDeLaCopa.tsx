'use client'

// Fila de un match de la copa (lienzo 10 · 10b · 10c; transiciones del 10-dic, criterios §B). Sacada de CopaRyder.
// En juego: la mitad del que va arriba con el tinte de su equipo, un filete de 4 px en su borde y su nombre más
// marcado; AS sin color. Terminado: la fila entera con el tinte del ganador (dorado si quedó empatado) y el ganador
// en negrita. Se conservan de prod (SPEC §6): la C del capitán, el sello «×N», «quién va arriba» y la flecha que
// despliega el hoyo a hoyo. El destello de una jugada es una capa encima (`destello`): nunca borra el fondo.

import { nombresConInicialDelPar } from '@/lib/iniciales'
import type { Ref } from 'react'
import type { MatchEnVivo } from '@/lib/data/tournaments/copa'
import { matchDeCopaTerminado } from '@/golf/formats/copa-match-play'
import { EQUIPO_DE_COPA, ORO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { ALTO_DE_MARCA_PX, MarcaDeCapitan } from './MarcaDeCapitan'
import { NombreDeLaFila } from './NombreDeLaFila'
import { columnaDelMatch, etiquetaDelMatch, ladoDelJugador, multiplicadorDelMatch, quienVaArribaEnLaFila } from './copa-texto'
import type { DestelloDeFila } from './transiciones-de-la-copa'

const SANS = "var(--font-dm-sans, 'DM Sans', sans-serif)"
/** Botón sin estilo del navegador que CONSERVA el anillo de foco del teclado (`all: unset` lo borraba). */
const BOTON_LIMPIO = { appearance: 'none', background: 'transparent', border: 0, padding: 0, margin: 0, color: 'inherit', textAlign: 'inherit' } as const
const FOCO = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[color:var(--brand-on-bg)]'
/** Ancho del filete del que va arriba en un match en juego. */
const FILETE_PX = 4

/** El destello de la última jugada de este match: la clase y la versión de la actualización (la capa se rearma). */
export interface DestelloDelMatch { clase: DestelloDeFila; version: number }

export function FilaDelMatch({ match: m, abierto, onToggle, filaRef, destello }: {
  match: MatchEnVivo; abierto: boolean; onToggle: () => void; filaRef?: Ref<HTMLButtonElement>; destello?: DestelloDelMatch | null
}) {
  const { principal, secundaria } = columnaDelMatch(m)
  // Un match sin terminar no tiene ganador: sin color ni tinte del que iba arriba.
  const lider = m.estado === 'sin_terminar' ? null : m.lider
  const terminado = matchDeCopaTerminado(m.estado)
  const ladoLider = lider ? ladoDelJugador(m, lider) : null
  const colorLider = ladoLider ? EQUIPO_DE_COPA[ladoLider].texto : 'var(--text-2)'
  // El fondo de la fila entera: el del ganador si terminó, dorado si terminó empatado.
  const fondoDeLaFila = !terminado || m.estado === 'sin_terminar' ? undefined : ladoLider ? EQUIPO_DE_COPA[ladoLider].marca : ORO_DE_COPA.marca
  // El cierre anima hasta el tinte final en su capa: mientras la capa está puesta, el fondo fijo no se suma encima.
  const capaConElFinal = destello != null && destello.clase.startsWith('ev-cierre')
  const quien = quienVaArribaEnLaFila(m)
  const cortos = nombresConInicialDelPar(m.a.nombre, m.b.nombre)
  const nombre = (lado: 'a' | 'b') => {
    const gana = lider === lado
    const equipo = EQUIPO_DE_COPA[ladoDelJugador(m, lado)]
    const enJuegoArriba = gana && !terminado
    return (
      <span
        data-testid={`fila-mitad-${lado}`}
        data-arriba={enJuegoArriba || undefined}
        style={{
          // relative: el texto pinta sobre la capa del destello (que va absoluta, antes en el DOM).
          position: 'relative', flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', padding: '8px',
          justifyContent: lado === 'a' ? 'flex-start' : 'flex-end', textAlign: lado === 'a' ? 'left' : 'right',
          background: enJuegoArriba ? equipo.marca : undefined,
          boxShadow: enJuegoArriba ? `inset ${lado === 'a' ? FILETE_PX : -FILETE_PX}px 0 0 ${equipo.relleno}` : undefined,
        }}
      >
        <NombreDeLaFila
          nombre={m[lado].nombre}
          // Forma corta del PAR: si los dos se acortan igual («J. Lamarca» y «J. Lamarca»), van enteros.
          corto={cortos[lado]}
          marca={m[lado].capitan ? <MarcaDeCapitan lado={ladoDelJugador(m, lado)} /> : null}
          alinear={lado === 'a' ? 'left' : 'right'}
          style={{ fontSize: '15px', fontWeight: gana ? (terminado ? 700 : 600) : 500, color: m[lado].lado ? EQUIPO_DE_COPA[m[lado].lado].texto : 'var(--text)' }}
        />
      </span>
    )
  }
  // Lo que vale el match (≠ 1): un sello «×2» sobre el estado, de la misma familia que la C del capitán (inbox 10-dic:
  // el «×2» dorado suelto era «pobre y feo»). La C va junto al capitán de cada equipo, no por match.
  const multiplicador = multiplicadorDelMatch(m)
  const boton = { ...BOTON_LIMPIO, boxSizing: 'border-box', width: '100%', minHeight: '72px', cursor: 'pointer', display: 'flex', fontFamily: SANS } as const
  return (
    <button
      ref={filaRef}
      type="button"
      onClick={onToggle}
      aria-expanded={abierto}
      aria-label={etiquetaDelMatch(m)}
      data-testid="fila-del-match"
      data-terminado={terminado || undefined}
      className={FOCO}
      style={{ ...boton, alignItems: 'stretch', position: 'relative', background: capaConElFinal ? undefined : fondoDeLaFila }}
    >
      {destello && (
        <span key={destello.version} aria-hidden data-testid="fila-destello" data-destello={destello.clase} className={destello.clase}
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
      )}
      {nombre('a')}
      <span aria-hidden style={{ position: 'relative', width: '92px', flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px', textAlign: 'center', padding: '6px 0' }}>
        {multiplicador && (
          <span
            data-testid="fila-multiplicador"
            className="num"
            style={{
              display: 'inline-flex', alignItems: 'center', height: `${ALTO_DE_MARCA_PX}px`, padding: '0 6px', borderRadius: '5px',
              background: 'var(--text)', color: 'var(--bg-surface)', fontSize: '12px', fontWeight: 700, lineHeight: 1,
              fontVariantNumeric: 'tabular-nums', marginBottom: '2px',
            }}
          >
            {multiplicador}
          </span>
        )}
        {/* Quién va arriba, con nombre: el color solo no lo dice (daltonismo, sol). La jerga (UP, AS, 3&2) no se traduce. */}
        {quien && (
          <span data-testid="fila-quien-va-arriba" style={{ maxWidth: '100%', fontSize: '13px', fontWeight: 700, lineHeight: 1.25, color: colorLider, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {quien}
          </span>
        )}
        <span className="num" style={{ fontSize: '17px', fontWeight: 700, lineHeight: 1.2, color: colorLider }}>{principal}</span>
        {secundaria && <span className="num" style={{ fontSize: '12px', lineHeight: 1.25, color: terminado ? 'var(--text)' : 'var(--text-2)', fontWeight: terminado ? (lider ? 700 : 600) : 400 }}>{secundaria}</span>}
        {/* Se despliega: la flecha leve dice que tocar el match abre su tarjeta hoyo a hoyo (inbox 09-dic). */}
        <svg data-testid="fila-flecha" aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-2)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: abierto ? 'rotate(180deg)' : undefined, transition: 'transform 150ms ease-out' }}><path d="m6 9 6 6 6-6" /></svg>
      </span>
      {nombre('b')}
    </button>
  )
}
