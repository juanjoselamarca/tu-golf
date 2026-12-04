// Portada del evento de dos torneos (/evento/[slug]): cabecera con foto, sello, nombre, cancha y día; un botón por torneo,
// en el orden guardado (arriba el que se juega primero). Antes y después del juego cada botón lleva a la ficha normal
// /torneo/[slug]; con el torneo en juego, la tarjeta muestra las acciones de quien mira (`entradaDelTorneo`):
// «Anotar <grupo>» al anotador, «Ver en vivo» a todos y «Panel de <torneo>» al organizador.
// Primera pantalla del jugador que abre el link de WhatsApp: una mano, al sol, modo claro y oscuro por tokens.

import Link from 'next/link'
import type { CSSProperties } from 'react'
import { ChevronRight } from '@/components/icons'
import { buttonClassName, FOCO_VISIBLE } from '@/components/ui/button-classes'
import { formatDate } from '@/lib/format'
import { loginUrl } from '@/lib/auth/login-url'
import { badgeDelTorneo } from '@/golf/tournament-status'
import { bajadaDelTorneo, botonAbierto, mismaFechaDeInicio, nombreEnElEvento } from '@/golf/torneo/dos-formatos'
import { isMatchPlayFormat } from '@/golf/formats'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import { cleanCourseName } from '@/components/course-selector/nombre-cancha'
import { SelloDelEvento } from '@/components/torneo/CabeceraDelEvento'
import { MarcadorDeLaCopaEnVivo } from '@/components/torneo/MarcadorDeLaCopaEnVivo'
import {
  entradaDelTorneo, ofrecerEntrarParaAnotar, type AccionDeLaEntrada, type EntradaDelTorneo, type TarjetaQueAnotaEnElEvento,
} from '@/golf/torneo/entrada-del-evento'
import { canchaDelTorneo, type EventoDosFormatos, type TorneoDelEvento } from '@/lib/data/torneos-dos-formatos'

/** Quién abre la portada. `userId` null = sin sesión. */
export interface QuienMira {
  userId: string | null
  /** Tarjetas en curso del evento que anota (`fetchTarjetasQueAnoto`, filtradas a los dos torneos). */
  tarjetas: TarjetaQueAnotaEnElEvento[]
  /** No se pudo leer si anota: la portada lo dice en vez de esconder su botón sin aviso. */
  sinLecturaDeTarjetas: boolean
}

export const COPY_ENTRAR_PARA_ANOTAR = 'Soy jugador'
export const COPY_SIN_LECTURA_DE_TARJETAS = 'No pudimos revisar si anotas un grupo.'
export const COPY_REINTENTAR = 'Reintentar'

const SIN_SESION: QuienMira = { userId: null, tarjetas: [], sinLecturaDeTarjetas: false }

interface Props {
  evento: EventoDosFormatos
  /** «Ahora» del servidor: el badge de cada torneo depende de la fecha (en vivo, finalizado). */
  ahora: Date
  quien?: QuienMira
  /** Primera salida de cada torneo (ISO del `tee_time`), por id: «Padre-Hijo · 10:30». */
  salidas?: Record<string, string>
}

const MONO = "var(--font-dm-mono, 'DM Mono', monospace)"

const boton: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '12px',
  minHeight: '88px',
  padding: '16px',
  borderRadius: '16px',
  border: '1px solid var(--border-md)',
  background: 'var(--bg-surface)',
  color: 'var(--text)',
  textDecoration: 'none',
  WebkitTapHighlightColor: 'transparent',
}

/** «Panel de <torneo>»: pisa el alto fijo del botón (h-12) y deja que el texto envuelva, mínimo 48 px. */
const panelAltoLibre: CSSProperties = {
  height: 'auto',
  minHeight: '48px',
  paddingTop: '12px',
  paddingBottom: '12px',
  textAlign: 'center',
  overflowWrap: 'anywhere',
}

/** Lo que cada tarjeta necesita del evento: su nombre (para acortar el del torneo) y las horas de salida. */
/** «Match Play Neto · Hoyos 1-9» → «Match play neto · hoyos 1-9»: en la portada va en minúscula (diseño v26 · 1). */
function aMinuscula(texto: string): string {
  const bajo = texto.toLocaleLowerCase('es-CL')
  return bajo.charAt(0).toLocaleUpperCase('es-CL') + bajo.slice(1)
}

interface DelEvento {
  nombre: string
  salidas: Record<string, string>
  /**
   * La hora de salida va a la derecha de cada torneo por jugar (diseño v26 · 1) solo si TODOS los por jugar la tienen:
   * si a uno le falta, los dos llevan la pastilla a la derecha y la hora (si hay) en la bajada. Mismo tratamiento en ambos.
   */
  horasALaDerecha: boolean
}

/** ¿El torneo está abierto y por jugar? (lo que decide si su lado derecho es la hora o la pastilla). */
function porJugar(torneo: TorneoDelEvento, ahora: Date): boolean {
  return botonAbierto(torneo) && badgeDelTorneo(torneo, ahora, 'player', 'lista').estado === 'por_jugar'
}

function ContenidoDelBoton({ torneo, ahora, abierto, conFecha, conFlecha, delEvento }: {
  torneo: TorneoDelEvento; ahora: Date; abierto: boolean; conFecha: boolean; conFlecha: boolean; delEvento: DelEvento
}) {
  const badge = badgeDelTorneo(torneo, ahora, 'player', 'lista')
  const salida = horaDeSalidaEnChile(delEvento.salidas[torneo.id])
  const esPorJugar = abierto && badge.estado === 'por_jugar'
  // Por jugar: la hora de salida a la derecha en vez de la pastilla (diseño v26 · 1), si todos los por jugar la tienen.
  const horaALaDerecha = esPorJugar && !!salida && delEvento.horasALaDerecha
  return (
    <>
      <span style={{ flex: 1, minWidth: 0 }}>
        {/* Una línea: un nombre que no cabe termina en «…» (el completo queda en el title). */}
        <span title={torneo.name} style={{ display: 'block', fontSize: '18px', fontWeight: 600, lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {nombreEnElEvento(torneo.name, delEvento.nombre, torneo.lados)}
        </span>
        <span style={{ display: 'block', marginTop: '4px', fontSize: '14px', color: 'var(--text-2)' }}>
          {aMinuscula(bajadaDelTorneo(torneo))}
          {conFecha && torneo.date_start ? ` · ${formatDate(torneo.date_start, 'short')}` : null}
          {esPorJugar && salida && !horaALaDerecha ? ` · ${salida}` : null}
        </span>
      </span>
      {/* A la derecha, como en el diseño: la hora de salida (por jugar) o la pastilla de estado. */}
      {horaALaDerecha ? (
        <span aria-label={`Sale a las ${salida}`} style={{ flexShrink: 0, fontSize: '16px', fontWeight: 500, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>
          {salida}
        </span>
      ) : (
        <span
          style={{
            flexShrink: 0,
            padding: '4px 10px',
            borderRadius: '999px',
            fontSize: '13px',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            background: abierto ? badge.bg : 'var(--status-draft-bg)',
            color: abierto ? badge.fg : 'var(--status-draft-fg)',
          }}
        >
          {abierto ? badge.label : 'Todavía no abre'}
        </span>
      )}
      {conFlecha && <ChevronRight size={24} strokeWidth={1.75} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--text-2)' }} />}
    </>
  )
}

/**
 * Torneo en juego (o con una tarjeta que anota quien mira): la tarjeta entera lleva al en vivo, con su chevron y, en la
 * copa, el marcador al día (diseño v26 · 1). «Anotar <grupo>» va bajo la tarjeta, fuera del enlace.
 */
function TorneoEnJuego({ torneo, ahora, conFecha, entrada, verEnVivo, delEvento }: {
  torneo: TorneoDelEvento; ahora: Date; conFecha: boolean; entrada: EntradaDelTorneo
  verEnVivo: AccionDeLaEntrada; delEvento: DelEvento
}) {
  return (
    <section aria-label={torneo.name} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }} data-testid="portada-torneo-en-juego">
      <Link
        href={verEnVivo.href}
        className={FOCO_VISIBLE}
        style={{ ...boton, flexDirection: 'column', alignItems: 'stretch', gap: '16px' }}
        data-testid="portada-en-vivo"
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <ContenidoDelBoton torneo={torneo} ahora={ahora} abierto conFecha={conFecha} conFlecha delEvento={delEvento} />
        </span>
        {/* Copa (Ryder) en juego: el marcador al día de los dos equipos. */}
        {isMatchPlayFormat(torneo.formato_juego) && <MarcadorDeLaCopaEnVivo slug={torneo.slug} />}
        {/* Adónde lleva, para el lector de pantalla (a la vista lo dicen la pastilla y el chevron). */}
        <span className="sr-only">{verEnVivo.etiqueta}</span>
      </Link>
      {entrada.anotar.map(a => (
        <Link key={a.href} href={a.href} className={buttonClassName({ variant: 'commit', size: 'lg', fullWidth: true })} data-testid="portada-anotar">
          {a.etiqueta}
        </Link>
      ))}
    </section>
  )
}

export function PortadaDosFormatos({ evento, ahora, quien = SIN_SESION, salidas = {} }: Props) {
  const porJugarDelEvento = [evento.primero, evento.segundo].filter(t => porJugar(t, ahora))
  const delEvento: DelEvento = {
    nombre: evento.nombre,
    salidas,
    horasALaDerecha: porJugarDelEvento.every(t => !!horaDeSalidaEnChile(salidas[t.id])),
  }
  // Fechas distintas (el selector permite «Otras fechas»): la cabecera no afirma una sola; cada botón lleva la suya.
  const mismaFecha = mismaFechaDeInicio(evento.primero.date_start, evento.segundo.date_start)
  const fecha = mismaFecha && evento.primero.date_start ? formatDate(evento.primero.date_start, 'dia-semana') : null
  // «C.G. Los Leones - Los Leones (VARONES)» → «Los Leones» (la limpieza del selector de canchas).
  const nombreCancha = canchaDelTorneo(evento.primero)
  const cancha = nombreCancha ? cleanCourseName(nombreCancha).displayName : null
  const datos = [cancha, fecha].filter(Boolean).join(' · ')
  const torneos = [evento.primero, evento.segundo].map(torneo => ({
    torneo,
    entrada: entradaDelTorneo(torneo, ahora, quien.userId, quien.tarjetas),
  }))

  return (
    <main style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)' }}>
      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '32px 16px 48px' }}>
        {/* Portada del evento (diseño v26 · 1): foto de cancha con degradado, sello, nombre y «cancha · día». La banda es
            oscura en los dos modos: el texto blanco va siempre sobre el degradado. */}
        <header
          data-testid="portada-cabecera"
          style={{
            margin: '-32px -16px 0', minHeight: '232px', padding: '24px 16px 20px', display: 'flex', flexDirection: 'column',
            justifyContent: 'flex-end', gap: '10px', color: '#ffffff', backgroundColor: '#070d18',
            backgroundImage: "linear-gradient(180deg, rgba(7,13,24,0.15) 0%, rgba(7,13,24,0.55) 45%, rgba(7,13,24,0.94) 100%), url('/home/hero-2.webp')",
            backgroundSize: 'cover', backgroundPosition: 'center',
          }}
        >
          {/* Sello en fila con el nombre y «cancha · día» (diseño v26 · 1). */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <SelloDelEvento size={56} />
            <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <h1 style={{ margin: 0, color: '#ffffff', fontFamily: "var(--font-playfair, 'Playfair Display', serif)", fontSize: '32px', fontWeight: 700, lineHeight: 1.15, overflowWrap: 'anywhere' }}>
                {evento.nombre}
              </h1>
              {datos && <p style={{ margin: 0, fontFamily: MONO, fontSize: '14px', color: '#E4E7EC' }}>{datos}</p>}
            </div>
          </div>
        </header>

        {quien.sinLecturaDeTarjetas && (
          <div role="status" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '16px' }} data-testid="portada-sin-lectura">
            <span style={{ fontSize: '15px', color: 'var(--text)' }}>{COPY_SIN_LECTURA_DE_TARJETAS}</span>
            {/* <a> y no <Link>: recarga de verdad (el caché del router devolvería la misma página sin releer). */}
            <a href={`/evento/${evento.slug}`} className={buttonClassName({ variant: 'nav', size: 'md' })} data-testid="portada-reintentar">
              {COPY_REINTENTAR}
            </a>
          </div>
        )}

        <nav aria-label="Torneos del evento" style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '24px' }}>
          {torneos.map(({ torneo, entrada }) => (
            <div key={torneo.id} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {entrada.verEnVivo ? (
                <TorneoEnJuego torneo={torneo} ahora={ahora} conFecha={!mismaFecha} entrada={entrada} verEnVivo={entrada.verEnVivo} delEvento={delEvento} />
              ) : entrada.ficha ? (
                <Link href={entrada.ficha} className={FOCO_VISIBLE} style={boton} data-testid="portada-boton">
                  <ContenidoDelBoton torneo={torneo} ahora={ahora} abierto conFecha={!mismaFecha} conFlecha delEvento={delEvento} />
                </Link>
              ) : (
                <div role="link" aria-disabled="true" style={{ ...boton, color: 'var(--text-2)', borderStyle: 'dashed' }} data-testid="portada-boton-cerrado">
                  <ContenidoDelBoton torneo={torneo} ahora={ahora} abierto={false} conFecha={!mismaFecha} conFlecha={false} delEvento={delEvento} />
                </div>
              )}
              {entrada.panel && (
                <Link
                  href={entrada.panel.href}
                  className={buttonClassName({ variant: 'ghost', size: 'md', fullWidth: true })}
                  // Alto automático: un nombre de torneo largo baja a dos líneas sin montarse sobre la tarjeta siguiente.
                  style={panelAltoLibre}
                  data-testid="portada-panel"
                >
                  {entrada.panel.etiqueta}
                </Link>
              )}
            </div>
          ))}
        </nav>

        {/* Sin saber si hay sesión (Auth caído) no se ofrece «Entrar»: con sesión, /login lo manda a /dashboard. */}
        {!quien.sinLecturaDeTarjetas && ofrecerEntrarParaAnotar(quien.userId, torneos.map(t => t.entrada)) && (
          <p style={{ margin: '24px 0 0' }}>
            <Link
              href={loginUrl(`/evento/${evento.slug}`)}
              className={buttonClassName({ variant: 'nav', size: 'lg', fullWidth: true })}
              data-testid="portada-entrar-para-anotar"
            >
              {COPY_ENTRAR_PARA_ANOTAR}
            </Link>
          </p>
        )}
      </div>
    </main>
  )
}
