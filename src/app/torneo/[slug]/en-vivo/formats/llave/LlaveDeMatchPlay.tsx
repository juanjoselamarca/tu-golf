'use client'

// La llave de match play del en vivo (PR 5b; variante A elegida por Juanjo el 22-dic: pestañas por ronda, sin árbol
// horizontal a 390 px). Arriba el campeón cuando ya lo hay; las pestañas del sistema (DESIGN §14.5) con un punto verde
// en la ronda que se está jugando; la ronda con sus cruces (lo que se juega primero) y, bajo cada cruce, adónde va el
// ganador (un botón que lleva a esa ronda). Tocar un cruce con hoyos abre su tira hoyo a hoyo (la de la vista de
// espectador de match play, `MatchStrip`). Todo sale de `TorneoEnVivo.llave`; nada se recalcula acá.

import { ChevronRight, Trophy } from 'lucide-react'
import type { LlaveEnVivo } from '@/lib/data/tournaments/llave-en-vivo'
import { COLOR_DEL_LADO, COLORES_DEL_DUELO } from '@/app/ronda-libre/[codigo]/components/CasillaDeHoyo'
import { MatchStrip } from '@/app/ronda-libre/[codigo]/components/matchplay/MatchStrip'
import { PestanasSubrayadas } from '@/components/ui/PestanasSubrayadas'
import { useLlaveDeMatchPlay } from '@/hooks/en-vivo/useLlaveDeMatchPlay'
import { apellidosDelMatch, hoyosDelDuelo, inicialesDelMatch } from '../copa-texto'
import { FilaDelCruce, FOCO } from './FilaDelCruce'
import type { FilaDeLaLlave } from './llave-texto'

const SANS = "var(--font-dm-sans, 'DM Sans', sans-serif)"
const BOTON_LIMPIO = { appearance: 'none', background: 'transparent', border: 0, padding: 0, margin: 0, color: 'inherit', textAlign: 'inherit' } as const

/** La llave todavía sin armar (antes de iniciar, el organizador no la sembró): no hay cruces que mostrar. */
export const COPY_LLAVE_SIN_ARMAR = 'Los cruces aparecen cuando el organizador arme la llave.'

export function LlaveSinArmar() {
  return <p data-testid="llave-sin-armar" style={{ margin: 0, padding: '24px 0', fontSize: '16px', lineHeight: 1.4, color: 'var(--text-2)', textAlign: 'center' }}>{COPY_LLAVE_SIN_ARMAR}</p>
}

const idDePestana = (ronda: number) => `llave-pestana-${ronda}`
const idDelPanel = (ronda: number) => `llave-panel-${ronda}`

export default function LlaveDeMatchPlay({ llave }: { llave: LlaveEnVivo }) {
  const vista = useLlaveDeMatchPlay(llave)
  const pestanas = vista.pestanas.map((p) => ({
    clave: String(p.ronda),
    titulo: p.nombre,
    idPestana: idDePestana(p.ronda),
    idPanel: idDelPanel(p.ronda),
    testId: `llave-pestana-${p.ronda}`,
    ...(p.enJuego ? { punto: { color: 'var(--status-live-fg)', nombreAccesible: `${p.nombre}, en juego`, testId: `llave-en-juego-${p.ronda}` } } : {}),
  }))
  return (
    <section aria-label="Llave de match play" data-testid="llave-de-match-play" style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontFamily: SANS }}>
      {vista.campeon && <Campeon nombre={vista.campeon.nombre} detalle={vista.campeon.detalle} />}
      <PestanasSubrayadas pestanas={pestanas} actual={String(vista.ronda)} onIr={(r) => vista.irARonda(Number(r))} etiqueta="Rondas de la llave" />
      <div role="tabpanel" id={idDelPanel(vista.ronda)} aria-labelledby={idDePestana(vista.ronda)} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {vista.resumen && <p data-testid="llave-resumen" style={{ margin: 0, fontSize: '14px', color: 'var(--text-2)' }}>{vista.resumen}</p>}
        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-md)', borderRadius: '16px', overflow: 'hidden' }}>
          <ul aria-label="Cruces" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {vista.filas.map((fila, i) => (
              <li key={fila.clave} style={{ borderBottom: i === vista.filas.length - 1 ? undefined : '1px solid var(--border-md)' }}>
                <FilaDelCruce fila={fila} abierto={vista.abierto === fila.clave} onToggle={() => vista.alternar(fila.clave)} />
                {vista.abierto === fila.clave && <TiraDelCruce fila={fila} />}
                {fila.siguiente && <BotonSiguiente siguiente={fila.siguiente} onIr={vista.irARonda} />}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

/** La tira hoyo a hoyo del cruce (la de la vista de espectador de match play), en el orden del cruce. */
function TiraDelCruce({ fila }: { fila: FilaDeLaLlave }) {
  const { a, b } = fila
  if (!fila.hoyos || a.tipo !== 'jugador' || b.tipo !== 'jugador') return null
  return (
    <div data-testid="tira-del-cruce" style={{ padding: '12px', borderTop: '1px solid var(--border-md)', background: 'var(--surface-soft)' }}>
      <MatchStrip
        mr={{ holes: hoyosDelDuelo(fila.hoyos) }}
        nombreA={a.nombre}
        nombreB={b.nombre}
        equipos={{
          colores: COLORES_DEL_DUELO,
          texto: { a: COLOR_DEL_LADO.a, b: COLOR_DEL_LADO.b },
          etiquetas: inicialesDelMatch(a.nombre, b.nombre),
          nombres: apellidosDelMatch(a.nombre, b.nombre),
        }}
      />
    </div>
  )
}

/** Adónde va el ganador: la ronda y el rival que lo espera. Lleva a esa ronda (44 px, ícono del sistema). */
function BotonSiguiente({ siguiente, onIr }: { siguiente: NonNullable<FilaDeLaLlave['siguiente']>; onIr: (ronda: number) => void }) {
  return (
    <button
      type="button"
      onClick={() => onIr(siguiente.ronda)}
      aria-label={`Ir a ${siguiente.nombreDeLaRonda}${siguiente.rival ? `, contra ${siguiente.rival}` : ''}`}
      data-testid="cruce-siguiente"
      className={FOCO}
      style={{
        ...BOTON_LIMPIO, boxSizing: 'border-box', width: '100%', minHeight: '44px', display: 'flex', alignItems: 'center', gap: '8px',
        padding: '0 8px 0 12px', borderTop: '1px solid var(--border)', cursor: 'pointer', fontFamily: SANS, fontSize: '13px', color: 'var(--text-2)',
      }}
    >
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {siguiente.nombreDeLaRonda}
        {siguiente.rival && <> · vs <b style={{ fontWeight: 600, color: 'var(--text)' }}>{siguiente.rival}</b></>}
      </span>
      <ChevronRight aria-hidden size={20} strokeWidth={1.75} color="var(--brand-on-bg)" style={{ flex: 'none' }} />
    </button>
  )
}

function Campeon({ nombre, detalle }: { nombre: string; detalle: string }) {
  return (
    <div data-testid="llave-campeon" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '16px', borderRadius: '16px', border: '1px solid var(--border-md)', background: 'var(--bg-surface)' }}>
      <span aria-hidden style={{ width: '44px', height: '44px', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '12px', border: '1px solid var(--brand-on-bg)', color: 'var(--brand-on-bg)' }}>
        <Trophy size={24} strokeWidth={1.75} />
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
        <span style={{ fontSize: '13px', color: 'var(--text-2)' }}>Campeón</span>
        <span style={{ fontSize: '18px', fontWeight: 700, lineHeight: 1.2, color: 'var(--text)' }}>{nombre}</span>
        <span style={{ fontSize: '14px', color: 'var(--text-2)' }}>{detalle}</span>
      </span>
    </div>
  )
}
