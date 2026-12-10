// Portada del evento de dos torneos (/evento/[slug]): la foto del evento con nombre, cancha y día; un botón por torneo,
// en el orden guardado (arriba el que se juega primero). Antes y después del juego cada botón lleva a la ficha normal
// /torneo/[slug]; con el torneo en juego, la tarjeta muestra las acciones de quien mira (`entradaDelTorneo`):
// «Anotar <grupo>» al anotador, «Ver en vivo» a todos y «Panel de <torneo>» al organizador. Terminado, lleva al
// resultado y la copa muestra su marcador final.
// Primera pantalla del jugador que abre el link de WhatsApp: una mano, al sol, modo claro y oscuro por tokens.

import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import { ChevronRight } from '@/components/icons'
import { buttonClassName, FOCO_VISIBLE } from '@/components/ui/button-classes'
import { formatDate } from '@/lib/format'
import { loginUrl } from '@/lib/auth/login-url'
import { ShareButton } from '@/components/share/ShareButton'
import { badgeDelTorneo, badgeEnJuego, torneoSinEmpezar } from '@/golf/tournament-status'
import { bajadaDelTorneo, nombreEnElEvento } from '@/golf/torneo/dos-formatos'
import { isMatchPlayFormat } from '@/golf/formats'
import { horaDeSalidaEnChile } from '@/lib/fecha-chile'
import { lineaDelEvento, textoDeLaLinea } from '@/lib/torneo/linea-del-evento'
import { BandaDelEvento, SOMBRA_DEL_TITULO, TEXTO_2_SOBRE_LA_FOTO } from '@/components/torneo/BandaDelEvento'
import { payloadParaSeguirElEvento } from '@/lib/torneo/compartir-el-evento'
import { StatusChip } from '@/components/torneo/TorneoHeader'
import { MarcadorDeLaCopaEnVivo } from '@/components/torneo/MarcadorDeLaCopaEnVivo'
import { LiderDelTorneoEnVivo } from '@/components/torneo/LiderDelTorneoEnVivo'
import { RefrescoAlEmpezar } from '@/components/torneo/RefrescoAlEmpezar'
import {
  avisoAlQueVinoAAnotar, entradaDelTorneo, ofrecerEntrarParaAnotar, rutaDelEvento, rutaParaEntrarAAnotar,
  type AccionDeLaEntrada, type EntradaDelTorneo, type TarjetaQueAnotaEnElEvento,
} from '@/golf/torneo/entrada-del-evento'
import type { EventoDosFormatos, TorneoDelEvento } from '@/lib/data/torneos-dos-formatos'
import { fotoDelEvento } from '@/lib/eventos/galeria-de-portada'

/** Quién abre la portada. `userId` null = sin sesión. */
export interface QuienMira {
  userId: string | null
  /** Tarjetas en curso del evento que anota (`fetchTarjetasQueAnoto`, filtradas a los dos torneos). */
  tarjetas: TarjetaQueAnotaEnElEvento[]
  /** No se pudo leer si anota: la portada lo dice en vez de esconder su botón sin aviso. */
  sinLecturaDeTarjetas: boolean
  /** Viene de «¿Anotas? Ingresa» (`?anotar=1`): si su cuenta no anota nada, la portada se lo dice. */
  vinoAAnotar?: boolean
  /** El correo de la cuenta con la que entró: «Entraste como …» le deja ver si se equivocó de cuenta. */
  email?: string | null
  /** Ids de los torneos del evento cuyo panel abre (dueño o admin). */
  paneles?: readonly string[]
}

/** Link de texto (no un botón): a ancho completo pesaba igual que «Compartir» y duplicaba «Entrar» de la barra. */
export const COPY_ENTRAR_PARA_ANOTAR = '¿Anotas? Ingresa'
export const COPY_COMPARTIR_EVENTO = 'Compartir'
export const COPY_SIN_LECTURA_DE_TARJETAS = 'No pudimos revisar si anotas un grupo.'
export const COPY_REINTENTAR = 'Reintentar'
export const COPY_NO_ANOTAS = 'Con esta cuenta no anotas ningún grupo.'
export const COPY_PIDE_SER_ANOTADOR = 'Pídele al organizador que te deje de anotador de tu grupo.'
export const COPY_TODAVIA_NO_ANOTAS = 'Todavía no tienes una tarjeta para anotar.'
export function copyTarjetaAlIniciar(torneo: string | null): string {
  return torneo
    ? `Si anotas en ${torneo}, tu tarjeta aparece cuando el organizador lo inicie.`
    : 'Tu tarjeta aparece cuando el organizador inicie el torneo.'
}
export function copyPideSerAnotadorEn(torneo: string): string {
  return `Si anotas en ${torneo}, ${COPY_PIDE_SER_ANOTADOR.charAt(0).toLowerCase()}${COPY_PIDE_SER_ANOTADOR.slice(1)}`
}
export const COPY_REVISAR_DE_NUEVO = 'Revisar de nuevo'

const SIN_SESION: QuienMira = { userId: null, tarjetas: [], sinLecturaDeTarjetas: false }

/** Alto de la foto de la portada (variante B, 390 px de ancho). */
export const ALTO_DE_LA_FOTO_PX = 300

/**
 * El panel del organizador es LA MISMA portada con otros botones (Juanjo 10-dic: «que sean iguales con distintos botones
 * no más»): sobre la foto, volver y la cámara; en cada tarjeta, su estado de organizador y su acción; abajo, sus botones.
 */
export interface ModoOrganizador {
  /** Botones sobre la foto (volver, cámara de 44 px). */
  sobreLaFoto: ReactNode
  /** Alto de la foto: más baja si hace falta para que «Iniciar torneo» quede sobre el pliegue a 390×844. */
  altoDeLaFoto: number
  /** Lo que va antes de los torneos (abrir el evento en borrador). */
  antesDeLosTorneos?: ReactNode
  /** Por id de torneo: la pastilla de estado del organizador («Listo para iniciar»). */
  pastillas: Record<string, ReactNode>
  /** Por id de torneo: resumen y acción bajo la tarjeta (Preparar con «Falta:», Iniciar torneo, Ver en vivo). */
  acciones: Record<string, ReactNode>
  /** Reemplaza «Compartir» y «¿Anotas? Ingresa». */
  pie: ReactNode
}

interface Props {
  evento: EventoDosFormatos
  /** «Ahora» del servidor: el badge de cada torneo depende de la fecha (en vivo, finalizado). */
  ahora: Date
  quien?: QuienMira
  /** Primera salida de cada torneo (ISO del `tee_time`), por id: «Padre-Hijo · 10:30». */
  salidas?: Record<string, string>
  /** El panel del organizador (`/organizador/evento/[slug]`): la misma portada con sus botones. */
  organizador?: ModoOrganizador
}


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

/** Sangría de cada tramo de la bajada, donde va su «·» centrado: el ancho de « · » (espacio, punto, espacio) en DM Sans,
 *  en `em` para que escale con el zoom de texto y se vea igual que los otros «·» de la pantalla. */
const SANGRIA_DEL_TRAMO = '0.73em'

/** «Match Play Neto · Hoyos 1-9» → «Match play neto · hoyos 1-9»: en la portada va en minúscula (diseño v26 · 1). */
function aMinuscula(texto: string): string {
  const bajo = texto.toLocaleLowerCase('es-CL')
  return bajo.charAt(0).toLocaleUpperCase('es-CL') + bajo.slice(1)
}

/** Lo que cada tarjeta necesita del evento: su nombre (para acortar el del torneo) y las horas de salida. */
interface DelEvento {
  nombre: string
  salidas: Record<string, string>
}

/** En el evento inscribe el comité: un torneo por jugar dice «Por jugar», nunca «Inscripciones abiertas». */
const OPCIONES_DEL_EVENTO = { inscribeElComite: true } as const

/** El nombre del torneo en su tarjeta: dos líneas como máximo, la segunda con «…» si no cabe. */
export const ESTILO_NOMBRE_DEL_TORNEO: CSSProperties = {
  display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden', overflowWrap: 'anywhere',
  fontSize: '18px', fontWeight: 600, lineHeight: 1.3,
}

function ContenidoDelBoton({ torneo, ahora, abierto, conFecha, conFlecha, delEvento, enVivo = false, pastilla }: {
  torneo: TorneoDelEvento; ahora: Date; abierto: boolean; conFecha: boolean; conFlecha: boolean; delEvento: DelEvento
  /** Modo organizador: su pastilla de estado en vez de la del espectador. */
  pastilla?: ReactNode
  /** En juego por su status (`entrada.verEnVivo`): iniciado la víspera, la fecha no lo deja en «Por jugar» ni con hora. */
  enVivo?: boolean
}) {
  const porFecha = badgeDelTorneo(torneo, ahora, 'player', 'lista', OPCIONES_DEL_EVENTO)
  const badge = enVivo && porFecha.estado === 'por_jugar' ? badgeEnJuego('player') : porFecha
  const salida = horaDeSalidaEnChile(delEvento.salidas[torneo.id])
  // Por jugar con hora de salida: la hora a la derecha en vez de la pastilla (diseño v26 · 1). Sin hora, «Por jugar».
  const horaALaDerecha = !pastilla && abierto && badge.estado === 'por_jugar' && !!salida
  return (
    <>
      <span style={{ flex: 1, minWidth: 0 }}>
        {/* Hasta dos líneas: a 390 px, con la pastilla al lado, «PADRE E HIJO 2026» quedaba en «PADRE E HIJO 20…» (fotos del
            7-dic, inbox 612e95df). Un nombre más largo termina en «…» en la segunda (el completo queda en el title). */}
        <span title={torneo.name} style={ESTILO_NOMBRE_DEL_TORNEO}>
          {nombreEnElEvento(torneo.name, delEvento.nombre, torneo.lados)}
        </span>
        {/* Corta solo entre los tramos («hoyos 1-9» nunca queda partido junto a la pastilla). El «·» de cada tramo vive en
            su sangría: el que empieza línea lo deja fuera del borde y el `overflow: hidden` lo recorta, así nunca queda
            un punto colgando al final ni al inicio de una línea (solo entre dos tramos de la misma). */}
        <span style={{ display: 'block', marginTop: '4px', fontSize: '14px', color: 'var(--text-2)', overflow: 'hidden' }}>
          <span style={{ display: 'flex', flexWrap: 'wrap', marginLeft: `calc(-1 * ${SANGRIA_DEL_TRAMO})` }}>
            {[aMinuscula(bajadaDelTorneo(torneo)), conFecha && torneo.date_start ? formatDate(torneo.date_start, 'short') : null]
              .filter(Boolean).join(' · ').split(' · ')
              .map((tramo, i) => (
                <span key={i} style={{ position: 'relative', whiteSpace: 'nowrap', paddingLeft: SANGRIA_DEL_TRAMO }}>
                  {i > 0 && <span aria-hidden="true" style={{ position: 'absolute', left: 0, width: SANGRIA_DEL_TRAMO, textAlign: 'center' }}>·</span>}
                  {i > 0 && <span className="sr-only">, </span>}
                  {tramo}
                </span>
              ))}
          </span>
        </span>
      </span>
      {/* A la derecha, como en el diseño: la hora de salida (por jugar) o la pastilla de estado. */}
      {horaALaDerecha ? (
        <span aria-label={`Sale a las ${salida}`} style={{ flexShrink: 0, fontSize: '16px', fontWeight: 500, color: 'var(--text-2)', fontVariantNumeric: 'tabular-nums' }}>
          {salida}
        </span>
      ) : (
        // La pastilla canónica del estado (en vivo: «● EN VIVO», diseño v26 · 1).
        <span style={{ flexShrink: 0 }} data-testid="portada-pastilla">
          {pastilla ?? (abierto
            ? <StatusChip label={badge.label} bg={badge.bg} fg={badge.fg} tone={badge.tone} />
            : <StatusChip label="Todavía no abre" bg="var(--status-draft-bg)" fg="var(--status-draft-fg)" tone="neutral" />)}
        </span>
      )}
      {conFlecha && <ChevronRight size={24} strokeWidth={1.75} aria-hidden="true" style={{ flexShrink: 0, color: 'var(--text-2)' }} />}
    </>
  )
}

/**
 * Torneo en juego (o con una tarjeta que anota quien mira) o terminado: la tarjeta entera lleva al en vivo (en juego) o
 * al resultado (terminado), con su chevron y, en la copa, el marcador al día o el final (diseño v26 · 1). «Anotar
 * <grupo>» va bajo la tarjeta, fuera del enlace.
 */
function TorneoConMarcador({ torneo, ahora, conFecha, entrada, accion, final, delEvento, antes = false, pastilla }: {
  torneo: TorneoDelEvento; ahora: Date; conFecha: boolean; entrada: EntradaDelTorneo
  accion: AccionDeLaEntrada; final: boolean; delEvento: DelEvento
  /** Por jugar (la ficha): la copa igual muestra su 0 a 0 y lo que hay en juego (variante B, estado «antes»). */
  antes?: boolean
  pastilla?: ReactNode
}) {
  return (
    <section aria-label={torneo.name} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }} data-testid={antes ? 'portada-torneo-por-jugar' : final ? 'portada-torneo-terminado' : 'portada-torneo-en-juego'}>
      <Link
        href={accion.href}
        className={FOCO_VISIBLE}
        style={{ ...boton, flexDirection: 'column', alignItems: 'stretch', gap: '16px' }}
        data-testid={antes ? 'portada-boton' : final ? 'portada-resultado' : 'portada-en-vivo'}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <ContenidoDelBoton torneo={torneo} ahora={ahora} abierto conFecha={conFecha} conFlecha delEvento={delEvento} enVivo={!antes && !!entrada.verEnVivo && !final} pastilla={pastilla} />
        </span>
        {/* Copa (Ryder): el marcador de los dos equipos, al día en juego y el final al terminar. */}
        {isMatchPlayFormat(torneo.formato_juego)
          ? <MarcadorDeLaCopaEnVivo slug={torneo.slug} final={final} antes={antes} />
          // Equipos (Padre-Hijo) en juego: quién lidera, de la misma tabla del en vivo.
          : !final && !antes && <LiderDelTorneoEnVivo slug={torneo.slug} />}
        {/* Adónde lleva, para el lector de pantalla (a la vista lo dicen la pastilla y el chevron). */}
        <span className="sr-only">{accion.etiqueta}</span>
      </Link>
      {entrada.anotar.map(a => (
        <Link key={a.href} href={a.href} className={buttonClassName({ variant: 'commit', size: 'lg', fullWidth: true })} data-testid="portada-anotar">
          {a.etiqueta}
        </Link>
      ))}
    </section>
  )
}

export function PortadaDosFormatos({ evento, ahora, quien = SIN_SESION, salidas = {}, organizador }: Props) {
  const delEvento: DelEvento = { nombre: evento.nombre, salidas }
  // «Los Leones · jueves 10 dic». Fechas distintas (el selector permite «Otras fechas»): la cabecera no afirma una sola;
  // cada botón lleva la suya.
  const linea = lineaDelEvento(evento)
  const mismaFecha = linea.mismaFecha
  const datos = textoDeLaLinea(linea)
  const torneos = [evento.primero, evento.segundo].map(torneo => {
    const entrada = entradaDelTorneo(torneo, ahora, quien.userId, quien.tarjetas, quien.paneles?.includes(torneo.id) ?? false)
    // En juego → al en vivo; terminado → al resultado. Ninguno → ficha o cerrada.
    return { torneo, entrada, accion: entrada.verEnVivo ?? entrada.resultado }
  })
  const aviso = quien.sinLecturaDeTarjetas
    ? null
    : avisoAlQueVinoAAnotar(quien.vinoAAnotar === true, quien.userId, quien.tarjetas, torneos.map(t => ({ nombre: nombreEnElEvento(t.torneo.name, evento.nombre, t.torneo.lados), slug: t.torneo.slug, status: t.torneo.status, entrada: t.entrada })))

  return (
    <main style={{ minHeight: '100dvh', background: 'var(--bg)', color: 'var(--text)' }}>
      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '32px 16px 48px' }}>
        {/* La foto del evento (`fotoDelEvento`; sin ella, la de cancha de la marca), con el nombre y «cancha · día».
            Sin sello: Juanjo 10-dic, «ícono de bandera en círculo» = look IA. */}
        <BandaDelEvento
          foto={fotoDelEvento(evento)}
          minHeight={organizador?.altoDeLaFoto ?? ALTO_DE_LA_FOTO_PX}
          testId="portada-cabecera"
          style={{ margin: '-32px -16px 0' }}
          sobreLaFoto={organizador?.sobreLaFoto}
        >
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <h1 style={{ margin: 0, color: '#ffffff', fontFamily: "var(--font-playfair, 'Playfair Display', serif)", fontSize: '28px', fontWeight: 600, lineHeight: 1.15, overflowWrap: 'anywhere', textShadow: SOMBRA_DEL_TITULO }}>
              {evento.nombre}
            </h1>
            {datos && <p className="num" style={{ margin: 0, fontSize: '16px', color: TEXTO_2_SOBRE_LA_FOTO }}>{datos}</p>}
          </div>
        </BandaDelEvento>

        {organizador?.antesDeLosTorneos}

        {quien.sinLecturaDeTarjetas && (
          <div role="status" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '16px' }} data-testid="portada-sin-lectura">
            <span style={{ fontSize: '15px', color: 'var(--text)' }}>{COPY_SIN_LECTURA_DE_TARJETAS}</span>
            {/* <a> y no <Link>: recarga de verdad (el caché del router devolvería la misma página sin releer). */}
            <a
              href={quien.vinoAAnotar ? rutaParaEntrarAAnotar(evento.slug) : rutaDelEvento(evento.slug)}
              className={buttonClassName({ variant: 'nav', size: 'md' })}
              data-testid="portada-reintentar"
            >
              {COPY_REINTENTAR}
            </a>
          </div>
        )}

        {/* Tocó «¿Anotas? Ingresa», entró y su cuenta no anota nada: se le dice por qué no ve «Anotar» y qué hacer. */}
        {aviso && (
          <div
            role="status"
            style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '16px', padding: '16px', borderRadius: '16px', border: '1px solid var(--border-md)', background: 'var(--bg-surface)' }}
            data-testid={aviso.tipo === 'todavia' ? 'portada-todavia-no-anotas' : 'portada-no-anotas'}
          >
            <p style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--text)' }}>
              {aviso.tipo === 'todavia' ? COPY_TODAVIA_NO_ANOTAS : COPY_NO_ANOTAS}
            </p>
            {/* Primero lo urgente: quien anota el torneo en juego está en el tee; el del que falta tiene tiempo. */}
            <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.45, color: 'var(--text-2)', overflowWrap: 'anywhere' }}>
              {quien.email ? `Entraste como ${quien.email}. ` : null}
              {aviso.tipo === 'no_anota' ? COPY_PIDE_SER_ANOTADOR : aviso.enJuego ? copyPideSerAnotadorEn(aviso.enJuego) : copyTarjetaAlIniciar(aviso.torneo)}
            </p>
            {aviso.tipo === 'todavia' && aviso.enJuego && (
              <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.45, color: 'var(--text-2)', overflowWrap: 'anywhere' }}>{copyTarjetaAlIniciar(aviso.torneo)}</p>
            )}
            {/* <a> y no <Link>: relee de verdad; cuando el organizador lo asigne, este toque lo deja en su tarjeta. */}
            <a href={rutaParaEntrarAAnotar(evento.slug)} className={buttonClassName({ variant: 'nav', size: 'lg', fullWidth: true })} data-testid="portada-revisar-de-nuevo">
              {COPY_REVISAR_DE_NUEVO}
            </a>
          </div>
        )}

        <nav aria-label="Torneos del evento" style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '16px' }}>
          {torneos.map(({ torneo, entrada, accion }) => (
            <div key={torneo.id} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {accion ? (
                <TorneoConMarcador
                  torneo={torneo} ahora={ahora} conFecha={!mismaFecha} entrada={entrada} delEvento={delEvento}
                  accion={accion} final={!entrada.verEnVivo} pastilla={organizador?.pastillas[torneo.id]}
                />
              ) : entrada.ficha && isMatchPlayFormat(torneo.formato_juego) ? (
                <TorneoConMarcador
                  torneo={torneo} ahora={ahora} conFecha={!mismaFecha} entrada={entrada} delEvento={delEvento}
                  accion={{ href: entrada.ficha, etiqueta: 'Ver el torneo' }} final={false} antes pastilla={organizador?.pastillas[torneo.id]}
                />
              ) : entrada.ficha ? (
                <>
                  <Link href={entrada.ficha} className={FOCO_VISIBLE} style={boton} data-testid="portada-boton">
                    <ContenidoDelBoton torneo={torneo} ahora={ahora} abierto conFecha={!mismaFecha} conFlecha delEvento={delEvento} pastilla={organizador?.pastillas[torneo.id]} />
                  </Link>
                  {/* Por jugar sin marcador (Padre-Hijo): al empezar, la portada se recarga igual que con la copa. */}
                  {torneoSinEmpezar(torneo.status) && <RefrescoAlEmpezar slug={torneo.slug} />}
                </>
              ) : (
                <div role="link" aria-disabled="true" style={{ ...boton, color: 'var(--text-2)', borderStyle: 'dashed' }} data-testid="portada-boton-cerrado">
                  <ContenidoDelBoton torneo={torneo} ahora={ahora} abierto={false} conFecha={!mismaFecha} conFlecha={false} delEvento={delEvento} pastilla={organizador?.pastillas[torneo.id]} />
                </div>
              )}
              {organizador?.acciones[torneo.id]}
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

        {organizador ? organizador.pie : (
          <>
        {/* Compartir con todos (diseño v26 · 1): el jugador se lo manda a sus amigos por WhatsApp. */}
        <div style={{ marginTop: '24px' }} data-testid="portada-compartir">
          <ShareButton
            payload={payloadParaSeguirElEvento(evento)}
            label={COPY_COMPARTIR_EVENTO}
            variant="nav"
            size="lg"
            fullWidth
          />
        </div>

        {/* Sin saber si hay sesión (Auth caído) no se ofrece «Entrar»: con sesión, /login lo manda a /dashboard. */}
        {!quien.sinLecturaDeTarjetas && ofrecerEntrarParaAnotar(quien.userId, torneos.map(t => t.entrada)) && (
          <p style={{ margin: '16px 0 0', textAlign: 'center' }}>
            {/* Link de texto con área táctil de 44 px (uso en cancha, una mano). */}
            <Link
              href={loginUrl(rutaParaEntrarAAnotar(evento.slug))}
              className={FOCO_VISIBLE}
              style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: '44px', minWidth: '44px', padding: '0 12px', fontSize: '15px', fontWeight: 600, color: 'var(--brand-on-bg)', textDecoration: 'underline', textUnderlineOffset: '3px' }}
              data-testid="portada-entrar-para-anotar"
            >
              {COPY_ENTRAR_PARA_ANOTAR}
            </Link>
          </p>
        )}
          </>
        )}
      </div>
    </main>
  )
}
