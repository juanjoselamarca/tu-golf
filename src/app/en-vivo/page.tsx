'use client'

import { formatThru, THRU_LABEL } from '@/golf/leaderboard/thru'
import { useState, useEffect, useCallback, useRef } from 'react'
import { createClient } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import Link from 'next/link'
import { Radio, Flag } from '@/components/icons'
import { LoadingSkeleton } from '@/components/ui/LoadingSkeleton'
import { trackPageView } from '@/lib/analytics'
import { FollowRoundButton } from '@/components/ronda/FollowRoundButton'
import { cleanupFollowedRounds, dropRoundsStoppedFromNotifications } from '@/lib/round-notifications'
import { chipDeFormato, filasDeLaTarjeta, publicaPuntos, scoreDeLaFila, separarPorTorneo } from '@/lib/ronda/feed-en-vivo'
import { TorneoEnVivoCard } from './components/TorneoEnVivoCard'
import { esPrimerLugar } from '@/golf/core/posiciones'
import { FONT_SIZE } from '@/lib/font-size'

/** Fila de la tarjeta: un jugador, o un equipo en scramble/foursome (el puntaje es del equipo). */
interface JugadorEnVivo {
  id: string
  nombre: string
  holesCompleted: number
  totalGross: number
  vsPar: number
  /** null = la ronda no publica puntos (no es Stableford, o es Stableford neto). */
  stablefordPts: number | null
  totalHoles: number
}

interface RondaEnVivo {
  id: string
  codigo: string
  course_name: string
  tees: string
  holes: number
  fecha: string
  /** Hora de inicio (created_at): de aquí sale el "Hace Xh", no de `fecha` (un DATE). */
  inicio: string
  hoyo_inicio: number
  formato_juego: string
  /** false en Stableford neto: el feed público es "solo bruto" (decisión 08-oct). */
  muestra_puntos?: boolean
  /** true en una ronda NETO: lo que llega es la clasificación bruta, y la tarjeta lo dice (chip "Stroke Play Neto · en gross", "Gross +7"). */
  clasificacion_bruta?: boolean
  jugadores: JugadorEnVivo[]
  maxHolesCompleted: number
  /** Hoyos que cerró todo el grupo: el «Thru» del aviso al seguir la ronda. */
  hoyosCerrados: number
  /** Personas en la ronda (no filas): en un scramble de 2 equipos sigue siendo 4. */
  totalJugadores: number
  /** El torneo de la ronda (null = ronda libre): las de un torneo van juntas en una tarjeta. */
  torneo?: { slug: string; nombre: string; formato?: string | null } | null
}

/** Con qué cancha se pide el feed: desde 2 letras; con menos, el feed entero (''). */
function canchaBuscada(texto: string): string {
  const t = texto.trim()
  return t.length >= 2 ? t : ''
}

export default function EnVivoPage() {
  const [rondas, setRondas] = useState<RondaEnVivo[]>([])
  const [loading, setLoading] = useState(true)
  const [busqueda, setBusqueda] = useState('')
  const { user } = useAuth()
  const isLoggedIn = !!user
  const [fetchError, setFetchError] = useState(false)
  /** Búsqueda con la que llegó lo que está en pantalla ('' = el feed entero). */
  const [filtro, setFiltro] = useState('')
  /** Rondas del último feed SIN filtro: decide si hay buscador. Con las filtradas, buscar lo hacía desaparecer. */
  const [totalSinFiltro, setTotalSinFiltro] = useState(0)
  /** Ya llegó un feed: si después falla un refresco, se conserva lo que hay en pantalla. */
  const [cargado, setCargado] = useState(false)

  // Ref espejo de busqueda para que cargarFeed sea estable.
  // Sin esto, cada keystroke recreaba el callback y destruía/creaba
  // la suscripción Supabase realtime (WebSocket churn en mobile).
  const busquedaRef = useRef('')
  useEffect(() => { busquedaRef.current = busqueda }, [busqueda])

  // Una respuesta atrasada no pisa a la búsqueda actual ni a una más nueva ya mostrada. Las demás cuentan aunque ya haya
  // salido otro pedido, también si fallan: con esperas de más de 30 s (el polling), exigir la última dejaba la pantalla
  // cargando para siempre.
  const pedidoRef = useRef(0)
  const mostradoRef = useRef(0)

  const cargarFeed = useCallback(async () => {
    const pedido = ++pedidoRef.current
    const cancha = canchaBuscada(busquedaRef.current)
    const vencido = () => pedido < mostradoRef.current || cancha !== canchaBuscada(busquedaRef.current)
    try {
      const params = cancha ? `?cancha=${encodeURIComponent(cancha)}` : ''
      const res = await fetch(`/api/en-vivo${params}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const json = await res.json()
      if (vencido()) return
      mostradoRef.current = pedido
      const loaded = json.rondas ?? []
      setRondas(loaded)
      setFiltro(cancha)
      if (!cancha) setTotalSinFiltro(loaded.length)
      setCargado(true)
      setFetchError(false)
      setLoading(false)
      // Deja de seguir (también en el servidor) las rondas que ya no están en juego.
      // Solo con el feed completo: con búsqueda por cancha la API filtra en la query y
      // una ronda seguida de otra cancha no es "terminada"; con `completo: false` el
      // feed vino cortado por su tope. `omitidas` son rondas en juego que la API no
      // pudo armar (error por ronda): siguen seguidas.
      if (params === '' && json.completo !== false) {
        cleanupFollowedRounds([...loaded.map((r: RondaEnVivo) => r.codigo), ...((json.omitidas as string[] | undefined) ?? [])])
      }
    } catch {
      if (vencido()) return
      setFetchError(true)
      setLoading(false)
    }
  }, [])

  useEffect(() => dropRoundsStoppedFromNotifications(), [])

  // Track page view (auth comes from useAuth — no extra getSession needed)
  useEffect(() => {
    const supabase = createClient()
    trackPageView(supabase, user?.id ?? null, '/en-vivo')
  }, [user?.id])

  // Load + polling cada 30s. Realtime global removido el 2026-09-01 por causar
  // 50+ refetches/minuto con usuarios simultáneos (post-mortem 30-ago-2026).
  // El API tiene revalidate=10 en edge, así que polling 30s es suficiente.
  useEffect(() => {
    cargarFeed()
    const interval = setInterval(cargarFeed, 30000)
    return () => clearInterval(interval)
  }, [cargarFeed])

  // Debounce search — skip first run para evitar doble fetch en montaje
  const isFirstSearchRef = useRef(true)
  useEffect(() => {
    if (isFirstSearchRef.current) {
      isFirstSearchRef.current = false
      return
    }
    const t = setTimeout(cargarFeed, 400)
    return () => clearTimeout(t)
  }, [busqueda, cargarFeed])

  // Una tarjeta por torneo (sus matches juntos) y una por ronda libre: es lo que el espectador cuenta como «activas».
  const { torneos, sueltas } = separarPorTorneo(rondas)
  const tarjetas = torneos.length + sueltas.length
  const muestraBuscador = totalSinFiltro >= 3 || busqueda !== ''

  const tiempoRelativo = (instante: string) => {
    const diff = Date.now() - new Date(instante).getTime()
    const mins = Math.floor(diff / 60000)
    if (mins < 1) return 'Ahora'
    if (mins < 60) return `Hace ${mins}m`
    const hrs = Math.floor(mins / 60)
    return `Hace ${hrs}h`
  }

  return (
    <div style={{ background: 'var(--bg)', flex: '1 0 auto', padding: '0 0 44px' }}>
      {/* Header sticky */}
      <div style={{
        position: 'sticky', top: 'var(--navbar-height)', zIndex: 40,
        background: 'var(--bg-surface)', backdropFilter: 'blur(12px)',
        padding: '16px 16px 12px',
        borderBottom: '1px solid var(--border)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: muestraBuscador ? '12px' : '0' }}>
          {/* Dot pulsante */}
          <div style={{
            width: '8px', height: '8px', borderRadius: '50%',
            background: rondas.length > 0 ? 'var(--status-live-fg)' : 'var(--border-md)',
            boxShadow: rondas.length > 0 ? '0 0 8px rgba(74,222,128,0.6)' : 'none',
            animation: rondas.length > 0 ? 'livePulse 2s ease-in-out infinite' : 'none',
            flexShrink: 0,
          }} />
          <h1 style={{
            fontFamily: 'var(--font-playfair)', fontSize: '22px', fontWeight: 700,
            color: 'var(--text)', margin: 0, flex: 1,
          }}>En Vivo</h1>
          {rondas.length > 0 && (
            <span style={{
              fontSize: '9px', fontWeight: 700, fontFamily: 'var(--font-dm-mono), monospace',
              letterSpacing: '0.08em', padding: '2px 8px', borderRadius: '4px',
              background: 'rgba(74,222,128,0.15)', color: 'var(--status-live-fg)',
              border: '1px solid rgba(74,222,128,0.3)',
            }}>{tarjetas} ACTIVA{tarjetas > 1 ? 'S' : ''}</span>
          )}
        </div>

        {/* Buscador — solo si hay 3+ rondas en juego, y siempre que haya algo escrito (para poder borrarlo) */}
        {muestraBuscador && (
          <input
            type="text"
            placeholder="Buscar cancha..."
            aria-label="Buscar cancha"
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
            style={{
              width: '100%', padding: '10px 14px',
              background: 'var(--input-bg)', border: '1px solid var(--input-border)',
              borderRadius: '10px', color: 'var(--text)', fontSize: FONT_SIZE.body,
              fontFamily: 'var(--font-dm-sans)', outline: 'none',
            }}
          />
        )}
      </div>

      {/* Feed */}
      <div style={{ padding: '16px' }}>
        {fetchError && cargado && !loading && (
          <p role="status" style={{ margin: '0 0 12px', fontSize: FONT_SIZE.body, fontFamily: 'var(--font-dm-sans)', color: 'var(--text-2)', textAlign: 'center' }}>
            Sin conexión · reintentando
          </p>
        )}
        {loading ? (
          <LoadingSkeleton lines={4} />
        ) : fetchError && !cargado ? (
          /* Error de conexión */
          <div style={{ textAlign: 'center', padding: '60px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}><Radio size={56} strokeWidth={1.5} /></div>
            <h2 style={{
              fontFamily: 'var(--font-playfair)', fontSize: '22px', fontWeight: 700,
              color: 'var(--text)', marginBottom: '8px',
            }}>Sin conexión</h2>
            <p style={{
              fontFamily: 'var(--font-dm-sans)', fontSize: '14px',
              color: 'var(--text-2)', marginBottom: '24px', lineHeight: 1.6,
            }}>
              No pudimos cargar las rondas en vivo. Verifica tu conexión a internet.
            </p>
            <button onClick={() => { setFetchError(false); setLoading(true); cargarFeed() }} style={{
              padding: '14px 28px', background: 'var(--brand)', color: 'var(--brand-dark)',
              borderRadius: '10px', fontSize: '15px', fontWeight: 700, border: 'none', cursor: 'pointer',
            }}>Reintentar</button>
          </div>
        ) : rondas.length === 0 && filtro ? (
          /* La búsqueda no encontró nada: hay gente jugando en otras canchas */
          <div style={{ textAlign: 'center', padding: '60px 20px' }}>
            <h2 style={{
              fontFamily: 'var(--font-playfair)', fontSize: '22px', fontWeight: 700,
              color: 'var(--text)', marginBottom: '24px', overflowWrap: 'anywhere',
            }}>Sin rondas en «{filtro}»</h2>
            <button onClick={() => { setBusqueda(''); busquedaRef.current = ''; cargarFeed() }} style={{
              padding: '14px 28px', background: 'var(--brand)', color: 'var(--brand-dark)',
              borderRadius: '10px', fontSize: '15px', fontWeight: 700, border: 'none', cursor: 'pointer',
            }}>Ver todas</button>
          </div>
        ) : rondas.length === 0 ? (
          /* Estado vacío */
          <div style={{ textAlign: 'center', padding: '60px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}><Flag size={56} strokeWidth={1.5} /></div>
            <h2 style={{
              fontFamily: 'var(--font-playfair)', fontSize: '22px', fontWeight: 700,
              color: 'var(--text)', marginBottom: '8px',
            }}>Nadie jugando ahora</h2>
            <p style={{
              fontFamily: 'var(--font-dm-sans)', fontSize: '14px',
              color: 'var(--text-2)', marginBottom: '24px', lineHeight: 1.6,
            }}>
              Las rondas activas aparecen aquí en tiempo real.
            </p>
            {isLoggedIn && (
              <Link href="/ronda-libre/nueva" style={{
                display: 'inline-block', padding: '14px 28px',
                background: 'var(--brand)', color: 'var(--brand-dark)',
                borderRadius: '10px', fontSize: '15px', fontWeight: 700,
                textDecoration: 'none',
              }}>Crea una ronda y empieza a jugar →</Link>
            )}
          </div>
        ) : (
          /* Rondas activas — agrupadas por cancha (H15: evita duplicación del header de club) */
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {torneos.map(t => <TorneoEnVivoCard key={t.slug} torneo={t} haceCuanto={tiempoRelativo(t.inicio)} />)}
            {(() => {
              // Agrupa rondas manteniendo orden del feed (rondas ya vienen ordenadas por recencia)
              const orderedCourses: string[] = []
              const byCourse = new Map<string, RondaEnVivo[]>()
              sueltas.forEach(r => {
                const key = r.course_name
                if (!byCourse.has(key)) {
                  byCourse.set(key, [])
                  orderedCourses.push(key)
                }
                byCourse.get(key)!.push(r)
              })
              return orderedCourses.map(courseName => {
                const grupo = byCourse.get(courseName)!
                const showHeader = grupo.length > 1
                return (
                  <div key={courseName} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {showHeader && (
                      <div style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        gap: '10px', padding: '0 2px',
                      }}>
                        <h2 style={{
                          fontFamily: 'var(--font-playfair)', fontSize: '16px', fontWeight: 700,
                          color: 'var(--text)', margin: 0, letterSpacing: '-0.01em',
                        }}>{courseName}</h2>
                        <span style={{
                          fontSize: '10px', fontWeight: 600, fontFamily: 'var(--font-dm-mono), monospace',
                          color: 'var(--text-3)', letterSpacing: '0.06em', textTransform: 'uppercase',
                        }}>{grupo.length} rondas</span>
                      </div>
                    )}
                    {grupo.map(ronda => (
              <Link
                key={ronda.id}
                href={`/ronda-libre/${ronda.codigo}`}
                style={{ textDecoration: 'none' }}
              >
                <div style={{
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                  borderRadius: '16px', padding: '16px',
                  transition: 'background 0.15s',
                }}>
                  {/* Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        {/* Si el grupo tiene header, omitimos el course_name para evitar duplicación (H15) */}
                        {!showHeader && (
                          <div style={{
                            fontSize: '15px', fontWeight: 700, color: 'var(--text)',
                            fontFamily: 'var(--font-dm-sans)',
                          }}>{ronda.course_name}</div>
                        )}
                        {/* Badge defensivo "9/18 HOYOS" — nunca confundir rondas de 9 con 18 */}
                        <span style={{
                          display: 'inline-block',
                          padding: '3px 9px',
                          // Único chip dorado de la tarjeta (dieta del dorado, DESIGN.md §5). Fondo
                          // ≤0.10 para que --brand-on-bg pase AA en claro; el 9h se distingue por el borde.
                          background: ronda.holes <= 9 ? 'rgba(196,153,42,0.10)' : 'rgba(196,153,42,0.06)',
                          color: 'var(--brand-on-bg)',
                          border: ronda.holes <= 9 ? '1px solid rgba(196,153,42,0.55)' : '1px solid rgba(196,153,42,0.28)',
                          borderRadius: '999px',
                          fontSize: '10px',
                          fontWeight: 700,
                          letterSpacing: '0.06em',
                          fontFamily: 'var(--font-dm-mono), monospace',
                          textTransform: 'uppercase',
                          whiteSpace: 'nowrap',
                        }}>{ronda.holes} HOYOS</span>
                        {/* Badge de formato — el espectador siempre sabe qué modalidad se juega, y si lo que ve es la clasificación bruta */}
                        {ronda.formato_juego && (
                          <span style={{
                            display: 'inline-block',
                            padding: '3px 9px',
                            background: 'var(--surface-soft)',
                            color: 'var(--text-2)',
                            border: '1px solid var(--border)',
                            borderRadius: '999px',
                            fontSize: '10px',
                            fontWeight: 700,
                            letterSpacing: '0.06em',
                            fontFamily: 'var(--font-dm-mono), monospace',
                            textTransform: 'uppercase',
                            whiteSpace: 'nowrap',
                          }}>{chipDeFormato(ronda)}</span>
                        )}
                      </div>
                      <div style={{
                        fontSize: '11px', fontFamily: 'var(--font-dm-mono), monospace',
                        color: 'var(--text-3)', marginTop: '2px',
                      }}>
                        {ronda.totalJugadores} jugador{ronda.totalJugadores !== 1 ? 'es' : ''} · {tiempoRelativo(ronda.inicio)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                      <span style={{
                        fontSize: '10px', fontWeight: 700, fontFamily: 'var(--font-dm-mono), monospace',
                        padding: '3px 8px', borderRadius: '6px',
                        // Neutro: el dorado de la tarjeta lo lleva el chip de hoyos.
                        background: 'var(--surface-soft)', color: 'var(--text-2)',
                        letterSpacing: '0.04em', textTransform: 'uppercase',
                      }}>{THRU_LABEL} {formatThru(ronda.maxHolesCompleted, ronda.holes)}</span>
                      {/* Seguir funciona con y sin cuenta (identidad = dispositivo). */}
                      <FollowRoundButton
                        compact
                        codigo={ronda.codigo}
                        courseName={ronda.course_name}
                        players={ronda.jugadores.map(j => ({
                          nombre: j.nombre,
                          vsPar: j.vsPar,
                          holesCompleted: j.holesCompleted,
                          totalHoles: j.totalHoles,
                        }))}
                        totalHoles={ronda.holes}
                        hoyosCerrados={ronda.hoyosCerrados}
                        formato={ronda.formato_juego}
                      />
                    </div>
                  </div>

                  {/* Jugadores */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {(() => {
                      // Stableford neto llega sin puntos ("solo bruto"): se ordena y muestra por golpes brutos.
                      const isStab = publicaPuntos(ronda)
                      // Orden y posición con empates "T2" (fuente única: `filasDeLaTarjeta`).
                      return filasDeLaTarjeta(ronda, ronda.jugadores)
                      .slice(0, 4)
                      .map(({ jugador: j, posicion }: { jugador: JugadorEnVivo; posicion: string | null }) => {
                        // Mismo criterio que el orden: puntos, o vs par (con "Gross" delante si la ronda es neto).
                        const score = scoreDeLaFila(ronda, j)
                        // Líder = primer lugar (solo o empatado), no la primera fila por nombre.
                        const lider = esPrimerLugar(posicion)
                        return (
                        <div key={j.id} style={{
                          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                          padding: '4px 8px', borderRadius: '6px',
                          background: lider ? 'rgba(200,165,90,0.08)' : 'transparent',
                        }}>
                          <span style={{
                            fontSize: '13px', color: lider ? 'var(--text-primary)' : 'var(--text-2)',
                            fontWeight: lider ? 600 : 400,
                            display: 'flex', alignItems: 'baseline', gap: '6px', minWidth: 0,
                          }}>
                            {/* Ancho mínimo para que "T10" quepa y los nombres queden alineados. */}
                            <span data-testid="posicion" style={{ minWidth: '24px', flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{posicion ?? '—'}</span>
                            <span>{j.nombre}</span>
                          </span>
                          {isLoggedIn && j.holesCompleted > 0 && (
                            <span style={{
                              fontSize: '12px', fontWeight: 700, fontFamily: 'var(--font-dm-mono), monospace',
                              color: 'var(--text-2)',
                              display: 'flex', alignItems: 'baseline', gap: '6px',
                            }}>
                              {score.etiqueta && (
                                <span style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-3)' }}>{score.etiqueta}</span>
                              )}
                              <span style={{ color: 'var(--text)' }}>{score.valor}</span>
                              {j.holesCompleted < j.totalHoles ? (
                                <span style={{
                                  fontSize: '10px', fontWeight: 500, color: 'var(--text-3)',
                                }}>
                                  en {j.holesCompleted} {j.holesCompleted === 1 ? 'hoyo' : 'hoyos'}
                                </span>
                              ) : !isStab ? (
                                <span style={{
                                  fontSize: '10px', fontWeight: 500, color: 'var(--text-3)',
                                }}>
                                  ({j.totalGross})
                                </span>
                              ) : null}
                            </span>
                          )}
                          {!isLoggedIn && (
                            <span style={{
                              fontSize: '10px', fontWeight: 600,
                              color: 'var(--brand-on-bg)', letterSpacing: '0.02em',
                            }}>Ver →</span>
                          )}
                        </div>
                        )
                      }) })()}
                    {ronda.jugadores.length > 4 && (
                      <div style={{ fontSize: '12px', color: 'var(--text-3)', padding: '2px 8px' }}>
                        +{ronda.jugadores.length - 4} más
                      </div>
                    )}
                  </div>
                </div>
              </Link>
                    ))}
                  </div>
                )
              })
            })()}
          </div>
        )}
      </div>
    </div>
  )
}
