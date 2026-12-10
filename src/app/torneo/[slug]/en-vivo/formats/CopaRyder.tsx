'use client'

// Leaderboard de la copa Ryder (LB-4), lienzo aprobado por Juanjo (10 · 10b · 10c): marcador Junior | Senior y la
// tabla de matches con el estado y lo que queda al centro; el lado que va ganando, tintado. Tocar un match lo abre
// en su lugar con la vista de espectador de match play (titular, tira de hoyos y, abajo, el hoyo a hoyo). La ven
// igual el espectador, el jugador y el anotador. Todo el cálculo viene del servidor (`armarCopaDelTorneo`).

import { nombresConInicialDelPar } from '@/lib/iniciales'
import { useEffect, useRef, useState, type Ref } from 'react'
import type { CopaEnVivo, MatchEnVivo } from '@/lib/data/tournaments/copa'
import type { LadoDeCopa } from '@/golf/formats/copa-match-play'
import type { StatusAudience } from '@/golf/tournament-status'
import { navbarHeight } from '@/lib/navbar-height'
import { matchPedidoEnLaCopa } from '@/lib/torneo/match-en-la-copa'
import { COLORES_DEL_DUELO_DE_COPA, EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import type { ColoresDelDuelo } from '@/app/ronda-libre/[codigo]/components/CasillaDeHoyo'
import { MatchStrip, type DueloDeEquipos } from '@/app/ronda-libre/[codigo]/components/matchplay/MatchStrip'
import { MatchDetailTable } from '@/app/ronda-libre/[codigo]/components/matchplay/MatchDetailTable'
import {
  avisoDeLaCopaAlOrganizador, columnaDelMatch, etiquetaDelMatch, hoyosDelDuelo, apellidosDelMatch, lineaDePuntosDeLaCopa, orientarMatch,
  multiplicadorDelMatch, puntosDeCopa, quienVaArribaEnLaFila, ROTULO_CIERRE_PROYECTADO, titularDeLaCopa, titularDelMatch,
} from './copa-texto'

const SANS = "var(--font-dm-sans, 'DM Sans', sans-serif)"
/** Botón sin estilo del navegador que CONSERVA el anillo de foco del teclado (`all: unset` lo borraba). */
const BOTON_LIMPIO = { appearance: 'none', background: 'transparent', border: 0, padding: 0, margin: 0, color: 'inherit', textAlign: 'inherit' } as const
const FOCO = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[color:var(--brand-on-bg)]'
const SERIF = "var(--font-playfair, 'Playfair Display', serif)"

/** Tokens de cada equipo (fuente única: `colores-de-copa`). */
const EQUIPO = EQUIPO_DE_COPA
const COLORES: ColoresDelDuelo = COLORES_DEL_DUELO_DE_COPA
/** El jugador de la izquierda va con el primer equipo; si el match no tiene equipos, por su posición. */
const equipoDe = (m: MatchEnVivo, lado: 'a' | 'b'): LadoDeCopa => m[lado].lado ?? (lado === 'a' ? 'A' : 'B')

/**
 * `cerrada`: la copa de un torneo cerrado (ficha `/torneo/[slug]`); cambia el aviso al organizador, que con
 * `panelHref` lleva a su panel (donde se reabre el torneo).
 *
 * `matchInicial` (`?match=` de la URL, LB-I): quien acaba de finalizar la tarjeta de un match llega con ese match
 * abierto, a la vista y con el foco en su fila. Una sola vez: después cada toque manda. Un id que no está se ignora.
 */
export default function CopaRyder({ copa, audiencia = 'player', cerrada = false, panelHref, matchInicial, tarjetaDelMatch, llevarAlMatch = true }: {
  copa: CopaEnVivo; audiencia?: StatusAudience; cerrada?: boolean; panelHref?: string; matchInicial?: string | null
  /**
   * Desplazar la página hasta el match pedido. Con un «Anotar …» arriba (el anotador que sigue con otra tarjeta del
   * evento) va en false: el match se abre igual, pero la página no se lleva la acción principal fuera de la vista
   * (Fable #1026 (a)).
   */
  llevarAlMatch?: boolean
  /** Código de la tarjeta del match pedido (`?tarjeta=`): «Ver la tarjeta» en ESE match, salida a la ronda. */
  tarjetaDelMatch?: string | null
}) {
  const pedido = matchPedidoEnLaCopa(matchInicial, copa.matches)
  const [abierto, setAbierto] = useState<string | null>(pedido)
  const filaPedida = useRef<HTMLButtonElement | null>(null)
  const llevado = useRef(false)
  useEffect(() => {
    // El match puede aparecer recién con una respuesta del polling: se abre cuando existe, y una sola vez.
    if (!pedido || llevado.current) return
    setAbierto(pedido)
    if (!llevarAlMatch) { llevado.current = true; return }
    // Tras pintar el match abierto: a la vista bajo la barra fija y con el foco del teclado y del lector en su fila.
    // «Llevado» recién cuando de verdad se hizo: un efecto cancelado (desmontaje, StrictMode) no se lo salta.
    const raf = requestAnimationFrame(() => {
      const fila = filaPedida.current
      if (!fila) return
      llevado.current = true
      fila.focus({ preventScroll: true })
      const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      window.scrollTo({ top: Math.max(0, fila.getBoundingClientRect().top + window.scrollY - navbarHeight() - 8), behavior: quieto ? 'auto' : 'smooth' })
    })
    return () => cancelAnimationFrame(raf)
  }, [pedido, llevarAlMatch])
  if (copa.matches.length === 0) {
    return <p style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--text-2)', fontFamily: SANS, fontSize: '15px', margin: 0 }}>Aún no hay matches armados.</p>
  }
  const lados = copa.lados
  const aviso = audiencia === 'organizer' ? avisoDeLaCopaAlOrganizador(copa, cerrada) : null
  const etiquetas = lados && lados.A.nombre[0]?.toUpperCase() !== lados.B.nombre[0]?.toUpperCase()
    ? { a: lados.A.nombre[0].toUpperCase(), b: lados.B.nombre[0].toUpperCase() }
    : null
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontFamily: SANS, color: 'var(--text)' }}>
      <MarcadorDeLaCopa copa={copa} />
      {aviso && (
        // Solo el organizador: lo que tiene que corregir (el espectador ve los matches tal cual).
        <div role="status" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-md)', borderRadius: '14px', padding: '12px 14px', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
          <p style={{ margin: 0, fontSize: '15px', fontWeight: 700 }}>{aviso.titulo}</p>
          {aviso.textos.map((texto) => (
            <p key={texto} style={{ margin: 0, fontSize: '15px', color: 'var(--text-2)' }}>{texto}</p>
          ))}
          {aviso.alPanel && panelHref && (
            <a href={panelHref} className={FOCO} style={{ display: 'inline-flex', alignItems: 'center', minHeight: '44px', fontSize: '15px', fontWeight: 600, color: 'var(--brand-on-bg)', textDecoration: 'none' }}>
              Ir al panel del torneo
            </a>
          )}
        </div>
      )}
      <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-md)', borderRadius: '16px', overflow: 'hidden' }}>
        {lados && (
          <div aria-hidden style={{ display: 'flex', padding: '10px 14px', borderBottom: '1px solid var(--border-md)', fontSize: '13px', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
            <span style={{ flex: 1, color: EQUIPO.A.texto }}>{lados.A.nombre}</span>
            <span style={{ flex: 1, textAlign: 'right', color: EQUIPO.B.texto }}>{lados.B.nombre}</span>
          </div>
        )}
        <ul aria-label="Matches" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {copa.matches.map((original, i) => {
            const m = orientarMatch(original)
            const ultimo = i === copa.matches.length - 1
            return (
              <li key={m.id} style={{ borderBottom: ultimo ? undefined : '1px solid var(--border-md)' }}>
                <FilaDelMatch
                  match={m}
                  abierto={abierto === m.id}
                  onToggle={() => setAbierto(abierto === m.id ? null : m.id)}
                  filaRef={m.id === pedido ? filaPedida : undefined}
                />
                {abierto === m.id && (
                  <MatchAbierto
                    match={m}
                    tarjeta={m.id === pedido ? tarjetaDelMatch : null}
                    equipos={{
                      colores: COLORES,
                      texto: { a: EQUIPO.A.texto, b: EQUIPO.B.texto },
                      etiquetas: etiquetas ?? { a: (apellidosDelMatch(m.a.nombre, m.b.nombre).a[0] ?? 'A').toUpperCase(), b: (apellidosDelMatch(m.a.nombre, m.b.nombre).b[0] ?? 'B').toUpperCase() },
                      nombres: lados ? { a: lados.A.nombre, b: lados.B.nombre } : apellidosDelMatch(m.a.nombre, m.b.nombre),
                    }}
                  />
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

/** Alto de la tira de cada equipo (8 + 36 + 8). */
export const ALTO_TIRA_DE_LA_COPA_PX = 52
/** Separación entre las tiras y cada línea de la leyenda. */
const GAP_DEL_MARCADOR_PX = 6
/** Alto de cada línea de la leyenda (titular, puntos, «Cierre proyectado»): fijo, para poder reservarlo. */
const LINEA_DEL_MARCADOR_PX = 20
/**
 * La leyenda tiene como mucho dos líneas y las reserva siempre: titular + «Cierre proyectado» en juego; titular + lo
 * que vale la copa (puntaje personalizado) decidida, virtual o con matches por resolver. La proyección no va con la
 * copa virtual (el titular ya dice quién gana) ni junto a la línea de puntos (sería la tercera).
 */
const ALTO_LEYENDA_DEL_MARCADOR_PX = LINEA_DEL_MARCADOR_PX * 2 + GAP_DEL_MARCADOR_PX
/**
 * Rótulo de las tiras: lo grande son los puntos YA ganados (matches cerrados). Sin él, la familia leía dos marcadores
 * que no calzan (las tiras y «Cierre proyectado»).
 */
export const ROTULO_PUNTOS_GANADOS = 'Puntos ganados'
/** Alto del rótulo sobre las tiras (su línea + la separación): el hueco de carga deja las tiras donde van a quedar. */
export const ALTO_ROTULO_DEL_MARCADOR_PX = LINEA_DEL_MARCADOR_PX + GAP_DEL_MARCADOR_PX
/** Alto completo del marcador (rótulo + tiras + leyenda): la portada lo reserva mientras el marcador carga (sin salto). */
export const ALTO_DEL_MARCADOR_DE_LA_COPA_PX =
  ALTO_ROTULO_DEL_MARCADOR_PX + ALTO_TIRA_DE_LA_COPA_PX + GAP_DEL_MARCADOR_PX + ALTO_LEYENDA_DEL_MARCADOR_PX

/** Marcador de la copa (tiras de los dos equipos + titular + leyenda): también lo usa la portada del evento. */
export function MarcadorDeLaCopa({ copa }: { copa: CopaEnVivo }) {
  const { lados, marcador } = copa
  if (!lados || !marcador) return null
  const titular = titularDeLaCopa(copa)
  // Con puntaje personalizado: cuánto vale la copa, si el titular no lo dice ya (copa decidida o virtual).
  const puntos = lineaDePuntosDeLaCopa(copa)
  const caption = puntos !== titular ? puntos : null
  // «Cierre proyectado» solo mientras se juega: ni decidida ni virtual (el titular ya dice quién gana), y sin la línea
  // de puntos al lado (el tope de la leyenda es de dos líneas).
  const hayProyeccion = marcador.enJuego + marcador.porCerrar > 0 && !marcador.decidida && !marcador.virtual && !caption
  // role="img": el nombre accesible de la tira se lee (un aria-label en un div sin rol no lo anuncia el lector).
  const tira = (lado: LadoDeCopa) => (
    <div
      role="img"
      aria-label={`${lados[lado].nombre}: ${puntosDeCopa(marcador.oficial[lado])} puntos`}
      style={{
        flex: 1, minWidth: 0, minHeight: `${ALTO_TIRA_DE_LA_COPA_PX}px`, background: EQUIPO[lado].relleno, color: 'var(--copa-sobre-lado)', borderRadius: '14px', padding: '8px 14px',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexDirection: lado === 'A' ? 'row' : 'row-reverse',
      }}
    >
      {/* Una línea con «…»: un nombre largo nunca se monta sobre el puntaje ni cambia el alto reservado (aria-label entero). */}
      <span aria-hidden style={{ fontSize: '15px', fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{lados[lado].nombre}</span>
      <span aria-hidden className="num" style={{ flexShrink: 0, fontSize: '30px', fontWeight: 700, lineHeight: 1.2 }}>{puntosDeCopa(marcador.oficial[lado])}</span>
    </div>
  )
  return (
    <div role="group" aria-label="Marcador de la copa" style={{ display: 'flex', flexDirection: 'column', gap: `${GAP_DEL_MARCADOR_PX}px` }}>
      <p data-testid="rotulo-puntos-ganados" style={{ margin: 0, textAlign: 'center', fontSize: '13px', fontWeight: 600, lineHeight: `${LINEA_DEL_MARCADOR_PX}px`, color: 'var(--text-2)' }}>
        {ROTULO_PUNTOS_GANADOS}
      </p>
      <div style={{ display: 'flex', gap: '8px' }}>
        {tira('A')}
        {tira('B')}
      </div>
      <div data-testid="leyenda-del-marcador" style={{ display: 'flex', flexDirection: 'column', gap: `${GAP_DEL_MARCADOR_PX}px`, minHeight: `${ALTO_LEYENDA_DEL_MARCADOR_PX}px` }}>
      {titular && <p style={{ margin: 0, textAlign: 'center', fontSize: '15px', fontWeight: 600, lineHeight: `${LINEA_DEL_MARCADOR_PX}px` }}>{titular}</p>}
      {caption && <p className="num" style={{ margin: 0, textAlign: 'center', fontSize: '13px', lineHeight: `${LINEA_DEL_MARCADOR_PX}px`, color: 'var(--text-2)' }}>{caption}</p>}
      {hayProyeccion && (
        // role="img": el aria-label de un párrafo no se anuncia (el lector leía un párrafo vacío).
        <p
          role="img"
          aria-label={`${ROTULO_CIERRE_PROYECTADO}: ${lados.A.nombre} ${puntosDeCopa(marcador.proyectado.A)}, ${lados.B.nombre} ${puntosDeCopa(marcador.proyectado.B)}`}
          // Una línea siempre (alto reservado): a 360 px con nombres largos se corta en «…» y el aria-label lo dice entero.
          data-testid="proyeccion-de-la-copa"
          style={{ margin: 0, display: 'flex', justifyContent: 'center', alignItems: 'baseline', gap: '8px', fontSize: '13px', lineHeight: `${LINEA_DEL_MARCADOR_PX}px`, whiteSpace: 'nowrap', minWidth: 0 }}
        >
          {/* 13 px y color secundario de texto (AA): a 11 px en versalitas grises no se leía al sol. */}
          <span aria-hidden style={{ flexShrink: 0, color: 'var(--text-2)' }}>
            {ROTULO_CIERRE_PROYECTADO}:
          </span>
          {/* Se cortan los nombres, nunca los números: cada equipo es nombre (cede) + puntos (fijo). */}
          <span aria-hidden className="num" style={{ display: 'flex', alignItems: 'baseline', minWidth: 0, fontVariantNumeric: 'tabular-nums', color: 'var(--text-2)' }}>
            {(['A', 'B'] as const).map((lado) => (
              <span key={lado} data-testid={`proyeccion-${lado}`} style={{ display: 'flex', alignItems: 'baseline', gap: '4px', minWidth: 0, color: EQUIPO[lado].texto, fontWeight: 600 }}>
                {lado === 'B' && <span style={{ flexShrink: 0, color: 'var(--text-2)', fontWeight: 400, whiteSpace: 'pre' }}>{' · '}</span>}
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{lados[lado].nombre}</span>
                <span data-testid={`proyeccion-puntos-${lado}`} style={{ flexShrink: 0 }}>{puntosDeCopa(marcador.proyectado[lado])}</span>
              </span>
            ))}
          </span>
        </p>
      )}
      </div>
    </div>
  )
}

function FilaDelMatch({ match: m, abierto, onToggle, filaRef }: {
  match: MatchEnVivo; abierto: boolean; onToggle: () => void; filaRef?: Ref<HTMLButtonElement>
}) {
  const { principal, secundaria } = columnaDelMatch(m)
  // Un match sin terminar no tiene ganador: sin color ni tinte del que iba arriba.
  const lider = m.estado === 'sin_terminar' ? null : m.lider
  const colorLider = lider ? EQUIPO[equipoDe(m, lider)].texto : 'var(--text-2)'
  const quien = quienVaArribaEnLaFila(m)
  const cortos = nombresConInicialDelPar(m.a.nombre, m.b.nombre)
  const nombre = (lado: 'a' | 'b') => {
    const gana = lider === lado
    return (
      <span style={{
        flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', padding: '8px',
        justifyContent: lado === 'a' ? 'flex-start' : 'flex-end', textAlign: lado === 'a' ? 'left' : 'right',
        background: gana ? EQUIPO[equipoDe(m, lado)].tinte : undefined,
      }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', minWidth: 0, flexDirection: lado === 'a' ? 'row' : 'row-reverse' }}>
          <span style={{ fontSize: '15px', fontWeight: gana ? 700 : 500, color: m[lado].lado ? EQUIPO[m[lado].lado].texto : 'var(--text)', overflowWrap: 'anywhere' }}>
            {/* Inicial del nombre de pila: entero se partía en 2-3 líneas a 390 px. El nombre completo va en el aria-label. */}
            {/* La inicial va pegada al apellido: «A. Chadwick» no se parte; si no cabe, baja solo el «Sr.». */}
            {cortos[lado].replace(/^(\S+\.) /, '$1\u00a0')}
          </span>
          {m.capitanes && <MarcaDeCapitan />}
        </span>
      </span>
    )
  }
  // Lo que vale el match (≠ 1): un «×2» chico sobre el estado. «Capitanes» va como una (C) junto a cada nombre. Antes
  // era una línea «CAPITANES · VALE 2» encima de la fila (inbox 09-dic: «muy feo y poco pro»).
  const multiplicador = multiplicadorDelMatch(m)
  const fila = (
    <>
      {nombre('a')}
      <span aria-hidden style={{ width: '92px', flex: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '2px', textAlign: 'center', padding: '6px 0' }}>
        {multiplicador && (
          <span data-testid="fila-multiplicador" className="num" style={{ fontSize: '12px', fontWeight: 700, lineHeight: 1.2, color: 'var(--brand-on-bg)' }}>{multiplicador}</span>
        )}
        {/* Quién va arriba, con nombre: el color solo no lo dice (daltonismo, sol). La jerga (UP, AS, 3&2) no se traduce. */}
        {quien && (
          <span data-testid="fila-quien-va-arriba" style={{ maxWidth: '100%', fontSize: '13px', fontWeight: 700, lineHeight: 1.25, color: colorLider, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {quien}
          </span>
        )}
        <span className="num" style={{ fontSize: '17px', fontWeight: 700, lineHeight: 1.2, color: colorLider }}>{principal}</span>
        {secundaria && <span className="num" style={{ fontSize: '12px', lineHeight: 1.25, color: 'var(--text-2)' }}>{secundaria}</span>}
        {/* Se despliega: la flecha leve dice que tocar el match abre su tarjeta hoyo a hoyo (inbox 09-dic). */}
        <svg data-testid="fila-flecha" aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-2)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: abierto ? 'rotate(180deg)' : undefined, transition: 'transform 150ms ease-out' }}><path d="m6 9 6 6 6-6" /></svg>
      </span>
      {nombre('b')}
    </>
  )
  const boton = { ...BOTON_LIMPIO, boxSizing: 'border-box', width: '100%', minHeight: '72px', cursor: 'pointer', display: 'flex', fontFamily: SANS } as const
  return (
    <button
      ref={filaRef}
      type="button"
      onClick={onToggle}
      aria-expanded={abierto}
      aria-label={etiquetaDelMatch(m)}
      className={FOCO}
      style={{ ...boton, alignItems: 'stretch' }}
    >
      {fila}
    </button>
  )
}

/**
 * (C) junto al nombre de un capitán, como la cinta del brazo. 13 px en un círculo de 22: se lee al sol sin competir
 * con el nombre (15 px); a 10 px no se leía. El lector lo oye en la etiqueta de la fila.
 */
function MarcaDeCapitan() {
  return (
    <span
      aria-hidden
      data-testid="marca-de-capitan"
      style={{
        flex: 'none', display: 'inline-grid', placeItems: 'center', width: '22px', height: '22px', borderRadius: '50%',
        border: '1.5px solid var(--brand-on-bg)', color: 'var(--brand-on-bg)', fontSize: '13px', fontWeight: 700, lineHeight: 1,
      }}
    >
      C
    </span>
  )
}

/** `tarjeta`: código de la tarjeta, solo en el match al que llegó quien la anotó: «Ver la tarjeta» (salida a la ronda). */
function MatchAbierto({ match: m, equipos, tarjeta }: { match: MatchEnVivo; equipos: DueloDeEquipos; tarjeta?: string | null }) {
  const [hoyoAHoyo, setHoyoAHoyo] = useState(false)
  const { titular, detalle } = titularDelMatch(m)
  const cortos = apellidosDelMatch(m.a.nombre, m.b.nombre)
  const holes = hoyosDelDuelo(m.hoyos)
  const lider = m.lider && m.estado !== 'sin_terminar' ? EQUIPO[equipoDe(m, m.lider)] : null
  return (
    <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px', borderTop: '1px solid var(--border-md)', boxShadow: 'inset 3px 0 0 var(--brand)' }}>
      <div aria-live="polite" style={{ borderRadius: '14px', background: lider?.tinte ?? 'var(--surface-soft)', padding: '10px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '2px' }}>
        {/* «Por salir» no es un resultado: va en texto normal; el titular grande es solo para el estado del match
            (la fila ya lo dice en grande; revisión del espectador, LB Open 10-dic). */}
        {m.estado === 'sin_empezar'
          ? <span style={{ fontFamily: SANS, fontSize: '15px', fontWeight: 600, color: 'var(--text-2)' }}>{titular}</span>
          : <span style={{ fontFamily: SERIF, fontSize: '24px', fontWeight: 700, lineHeight: 1.15, fontVariantNumeric: 'lining-nums', color: lider?.texto ?? 'var(--text)' }}>{titular}</span>}
        {detalle && <span style={{ fontSize: '14px', color: 'var(--text-2)' }}>{detalle}</span>}
      </div>
      {holes.length > 0 && <MatchStrip mr={{ holes }} nombreA={m.a.nombre} nombreB={m.b.nombre} equipos={equipos} />}
      {m.jugados > 0 && (
        <button
          type="button"
          onClick={() => setHoyoAHoyo(!hoyoAHoyo)}
          aria-expanded={hoyoAHoyo}
          className={FOCO}
          style={{ ...BOTON_LIMPIO, boxSizing: 'border-box', minHeight: '44px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontFamily: SANS, fontSize: '15px', fontWeight: 600, color: 'var(--brand-on-bg)' }}
        >
          {hoyoAHoyo ? 'Ocultar hoyo a hoyo' : 'Ver hoyo a hoyo'}
          <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ transform: hoyoAHoyo ? 'rotate(180deg)' : undefined }}><path d="m6 9 6 6 6-6" /></svg>
        </button>
      )}
      {hoyoAHoyo && <MatchDetailTable mr={{ holes }} nombreA={cortos.a} nombreB={cortos.b} equipos={equipos} />}
      {tarjeta && (
        <a
          href={`/ronda-libre/${encodeURIComponent(tarjeta)}`}
          className={FOCO}
          style={{ alignSelf: 'center', display: 'inline-flex', alignItems: 'center', minHeight: '44px', padding: '0 12px', fontFamily: SANS, fontSize: '14px', fontWeight: 600, color: 'var(--text-2)', textDecoration: 'underline', textUnderlineOffset: '3px' }}
        >
          Ver la tarjeta
        </a>
      )}
    </div>
  )
}
