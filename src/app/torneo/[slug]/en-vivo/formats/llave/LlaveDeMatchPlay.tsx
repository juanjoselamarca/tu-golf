'use client'

// La llave de match play del en vivo (PR 5b; variante A elegida por Juanjo el 22-dic: pestañas por ronda, sin árbol
// horizontal a 390 px). Arriba el campeón cuando ya lo hay; las pestañas del sistema (DESIGN §14.5) con un punto verde
// en la ronda que se está jugando; la ronda con sus cruces (lo que se juega primero) y, bajo cada cruce, adónde va el
// ganador (un botón que lleva a esa ronda). Tocar un cruce con hoyos abre su tira hoyo a hoyo (la de la vista de
// espectador de match play, `MatchStrip`). Todo sale de `TorneoEnVivo.llave`; nada se recalcula acá.

import { ChevronDown, ChevronRight, FileText, Trophy } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { navbarHeight } from '@/lib/navbar-height'
import type { LlaveEnVivo } from '@/lib/data/tournaments/llave-en-vivo'
import { COLOR_DEL_LADO, COLORES_DEL_DUELO } from '@/app/ronda-libre/[codigo]/components/CasillaDeHoyo'
import { MatchStrip } from '@/app/ronda-libre/[codigo]/components/matchplay/MatchStrip'
import { PestanasSubrayadas } from '@/components/ui/PestanasSubrayadas'
import { useLlaveDeMatchPlay } from '@/hooks/en-vivo/useLlaveDeMatchPlay'
import { apellidosDelMatch, hoyosDelDuelo, inicialesDelMatch } from '../copa-texto'
import { FilaDelCruce, FOCO } from './FilaDelCruce'
import { textoDeLosByes, type FilaDeLaLlave } from './llave-texto'

const SANS = "var(--font-dm-sans, 'DM Sans', sans-serif)"
const BOTON_LIMPIO = { appearance: 'none', background: 'transparent', border: 0, padding: 0, margin: 0, color: 'inherit', textAlign: 'inherit' } as const

/** La llave todavía sin armar (antes de iniciar, el organizador no la sembró): no hay cruces que mostrar. */
export const COPY_LLAVE_SIN_ARMAR = 'Los cruces aparecen cuando el organizador arme la llave.'

export function LlaveSinArmar() {
  return <p data-testid="llave-sin-armar" style={{ margin: 0, padding: '24px 0', fontSize: '16px', lineHeight: 1.4, color: 'var(--text-2)', textAlign: 'center' }}>{COPY_LLAVE_SIN_ARMAR}</p>
}

const idDePestana = (ronda: number) => `llave-pestana-${ronda}`
const idDelPanel = (ronda: number) => `llave-panel-${ronda}`

/**
 * `matchInicial` (`?match=<grupo>`, LB-I): quien acaba de finalizar la tarjeta de su cruce llega a esa ronda con el
 * cruce abierto, a la vista y con el foco; `tarjetaDelMatch` (`?tarjeta=`) agrega «Ver la tarjeta» en ese cruce.
 * El cruce pedido muestra «Ver la tarjeta» también si ya no tiene tira: al cerrar la tarjeta la llave lo avanza
 * (decidido, sin hoyos que mostrar) y quien la finalizó igual tiene que poder volver a ella.
 * `llevarAlMatch` = false cuando el aviso del anotador ya ocupa la vista (como en la copa).
 * `accion`: lo que va bajo cada cruce además (el panel del organizador: decidir, deshacer); null = nada.
 */
export default function LlaveDeMatchPlay({ llave, matchInicial, tarjetaDelMatch, llevarAlMatch = true, accion }: {
  llave: LlaveEnVivo
  matchInicial?: string | null
  tarjetaDelMatch?: string | null
  llevarAlMatch?: boolean
  accion?: (fila: FilaDeLaLlave) => ReactNode
}) {
  const vista = useLlaveDeMatchPlay(llave, matchInicial)
  const filaPedida = useRef<HTMLDivElement | null>(null)
  const llevado = useRef(false)
  useEffect(() => {
    if (!vista.pedido || llevado.current || !llevarAlMatch) return
    const raf = requestAnimationFrame(() => {
      const fila = filaPedida.current?.querySelector<HTMLElement>('[data-testid="fila-del-cruce"]')
      if (!fila) return
      llevado.current = true
      fila.focus({ preventScroll: true })
      const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      window.scrollTo({ top: Math.max(0, fila.getBoundingClientRect().top + window.scrollY - navbarHeight() - 8), behavior: quieto ? 'auto' : 'smooth' })
    })
    return () => cancelAnimationFrame(raf)
  }, [vista.pedido, llevarAlMatch])
  const conPestanas = vista.pestanas.length > 1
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
      {/* Una sola ronda (llave de 2, la Final): una pestaña sola no elige nada. */}
      {conPestanas && <PestanasSubrayadas pestanas={pestanas} actual={String(vista.ronda)} onIr={(r) => vista.irARonda(Number(r))} etiqueta="Rondas de la llave" />}
      <div
        {...(conPestanas
          ? { role: 'tabpanel', id: idDelPanel(vista.ronda), 'aria-labelledby': idDePestana(vista.ronda) }
          : { role: 'region', 'aria-label': vista.pestanas[0]?.nombre ?? 'Llave' })}
        style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
      >
        {vista.resumen && <p data-testid="llave-resumen" style={{ margin: 0, fontSize: '14px', color: 'var(--text-2)' }}>{vista.resumen}</p>}
        <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-md)', borderRadius: '16px', overflow: 'hidden' }}>
          <ul aria-label="Cruces" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {vista.filas.map((fila, i) => (
              <li key={fila.clave} style={{ borderBottom: i === vista.filas.length - 1 ? undefined : '1px solid var(--border-md)' }}>
                <div ref={fila.clave === vista.pedido ? filaPedida : undefined}>
                  <FilaDelCruce fila={fila} abierto={vista.abierto === fila.clave} onToggle={() => vista.alternar(fila.clave)} />
                </div>
                {vista.abierto === fila.clave && <TiraDelCruce fila={fila} tarjeta={fila.clave === vista.crucePedido ? tarjetaDelMatch : null} />}
                {tarjetaDelMatch && fila.clave === vista.crucePedido && !tieneTira(fila) && (
                  <div style={{ display: 'flex', justifyContent: 'center', padding: '12px', borderTop: '1px solid var(--border-md)', background: 'var(--surface-soft)' }}>
                    <VerLaTarjeta codigo={tarjetaDelMatch} />
                  </div>
                )}
                {accion?.(fila)}
                {fila.siguiente && <BotonSiguiente siguiente={fila.siguiente} onIr={vista.irARonda} />}
              </li>
            ))}
            {vista.byes && (
              <li style={{ borderTop: vista.filas.length > 0 ? '1px solid var(--border-md)' : undefined }}>
                <button
                  type="button"
                  onClick={vista.alternarByes}
                  aria-expanded={vista.byesAbiertos}
                  data-testid="llave-byes"
                  className={FOCO}
                  style={{ ...BOTON_LIMPIO, boxSizing: 'border-box', width: '100%', minHeight: '48px', display: 'flex', alignItems: 'center', gap: '8px', padding: '0 8px 0 12px', cursor: 'pointer', fontFamily: SANS, fontSize: '14px', color: 'var(--text-2)' }}
                >
                  <span style={{ flex: 1 }}>{textoDeLosByes(vista.byes.length)}</span>
                  <ChevronDown aria-hidden size={20} strokeWidth={1.75} color="var(--text-2)" style={{ flex: 'none', transform: vista.byesAbiertos ? 'rotate(180deg)' : undefined, transition: 'transform 150ms ease-out' }} />
                </button>
                {vista.byesAbiertos && (
                  <ul aria-label="Pasan con bye" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                    {vista.byes.map((fila) => (
                      <li key={fila.clave} style={{ borderTop: '1px solid var(--border)' }}>
                        <FilaDelCruce fila={fila} abierto={false} onToggle={() => {}} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )}
          </ul>
        </div>
      </div>
    </section>
  )
}

const tieneTira = (fila: FilaDeLaLlave) => fila.hoyos != null && fila.a.tipo === 'jugador' && fila.b.tipo === 'jugador'

/** La tira hoyo a hoyo del cruce (la de la vista de espectador de match play), en el orden del cruce. */
function TiraDelCruce({ fila, tarjeta }: { fila: FilaDeLaLlave; tarjeta?: string | null }) {
  const { a, b } = fila
  if (!fila.hoyos || a.tipo !== 'jugador' || b.tipo !== 'jugador') return null
  return (
    <div data-testid="tira-del-cruce" style={{ padding: '12px', borderTop: '1px solid var(--border-md)', background: 'var(--surface-soft)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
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
      {tarjeta && <VerLaTarjeta codigo={tarjeta} />}
    </div>
  )
}

/** Vuelve a la tarjeta del cruce (`/ronda-libre/<código>`): 44 px, ícono del sistema. */
function VerLaTarjeta({ codigo }: { codigo: string }) {
  return (
    <a
      href={`/ronda-libre/${encodeURIComponent(codigo)}`}
      data-testid="cruce-ver-tarjeta"
      className={FOCO}
      style={{
        alignSelf: 'center', boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
        minHeight: '44px', padding: '0 16px', borderRadius: '12px', border: '1px solid var(--border-md)', background: 'var(--bg-surface)',
        fontFamily: SANS, fontSize: '14px', fontWeight: 600, color: 'var(--text)', textDecoration: 'none',
      }}
    >
      <FileText aria-hidden size={18} strokeWidth={1.75} color="var(--brand-on-bg)" />
      Ver la tarjeta
    </a>
  )
}

/** Adónde va el ganador: la ronda y el rival que lo espera. Lleva a esa ronda (44 px, ícono del sistema). */
function BotonSiguiente({ siguiente, onIr }: { siguiente: NonNullable<FilaDeLaLlave['siguiente']>; onIr: (ronda: number) => void }) {
  return (
    <button
      type="button"
      onClick={() => onIr(siguiente.ronda)}
      aria-label={`Ir a ${siguiente.nombreDeLaRonda}, contra ${siguiente.rival}`}
      data-testid="cruce-siguiente"
      className={FOCO}
      style={{
        ...BOTON_LIMPIO, boxSizing: 'border-box', width: '100%', minHeight: '44px', display: 'flex', alignItems: 'center', gap: '8px',
        padding: '0 8px 0 12px', borderTop: '1px solid var(--border)', cursor: 'pointer', fontFamily: SANS, fontSize: '13px', color: 'var(--text-2)',
      }}
    >
      {/* Se parte en palabras, nunca «…»: el nombre del rival va completo. */}
      <span style={{ flex: 1, minWidth: 0, padding: '6px 0', lineHeight: 1.3, overflowWrap: 'normal', wordBreak: 'normal' }}>
        {siguiente.nombreDeLaRonda} · vs <b style={{ fontWeight: 600, color: 'var(--text)' }}>{siguiente.rival}</b>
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
