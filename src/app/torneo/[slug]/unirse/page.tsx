'use client'
import type { ReactNode } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { motivoNoInscribible } from '@/golf/tournament-status'
import { estadoDelTorneo } from '@/golf/tournament-live-status'
import { RUTA_EDITAR_INDICE } from '@/lib/rutas'
import { useInscripcionTorneo } from './hooks/useInscripcionTorneo'
import { FichaDeLaInvitacion } from './components/FichaDeLaInvitacion'
import { NotaDelInscrito, PieDeInscripcion } from './components/PieDeInscripcion'
import { AvisoDeError } from './components/AvisoDeError'
import { fichaDeLaInvitacion } from './ficha-de-la-invitacion'
import { InscripcionSinSesion, queVeElInvitado } from './components/InscripcionSinSesion'
import {
  AvisoInscripcion, AvisoInscripcionesCerradas, AvisoTorneoCompleto, LinkVerLeaderboard, LINK_SECUNDARIO_44,
} from './components/AvisoInscripcion'
import { Button } from '@/components/ui/Button'
import { InscripcionExitosa } from './components/InscripcionExitosa'
import { AvisoInscribeElComite } from './components/AvisoInscribeElComite'

export default function UnirsePage() {
  const params = useParams()
  const slug = params.slug as string
  const {
    loading,
    tournament,
    invitacion,
    profile,
    alreadyRegistered,
    capacity,
    authenticated,
    inscribing,
    error,
    success,
    loadFailed,
    enBorrador,
    esOrganizador,
    comite,
    guestName,
    setGuestName,
    guestHandicap,
    setGuestHandicap,
    teeDelInvitado,
    guestJoining,
    accesoInvitadoPerdido,
    reintentarCarga,
    handleInscribirse,
    handleGuestJoin,
  } = useInscripcionTorneo(slug)

  if (success && tournament) {
    return <InscripcionExitosa slug={slug} nombreTorneo={tournament.name} />
  }
  // Fuente única con la ficha y el servidor (`enrollPlayer`): borrador, fecha vencida o cerrado.
  const ahora = new Date()
  const motivoCerrado = tournament ? motivoNoInscribible(tournament, ahora) : null
  // Torneo de un evento (inscribe el comité) y quien mira no está inscrito: aviso en vez de formulario, por jugar y en
  // juego (el jugador del evento que abre el link en plena ronda ya está en la lista). Ya jugado (finalizado o vencido)
  // manda el aviso de cerrado o de fecha pasada: «si juegas, ya estás en la lista» habla de un torneo por jugarse.
  const estado = tournament ? estadoDelTorneo(tournament, ahora) : null
  // Sin poder leer el comité y con el torneo ya sin inscripción, «Reintentar» no cambia nada: manda la cascada normal.
  const comiteSinLecturaInutil = comite?.sinLectura === true && motivoCerrado !== null
  const comiteAvisa = comite != null && !alreadyRegistered && estado !== 'finalizado' && estado !== 'vencido' && !comiteSinLecturaInutil
  // Pantalla 5 del v4: la invitación (logo, nombre, frase del formato y tabla). Sin torneo, el título genérico.
  const ficha = tournament && !loading ? fichaDeLaInvitacion(tournament, capacity, invitacion) : null
  const avisoDeError = error && <AvisoDeError>{error}</AvisoDeError>

  // Con la invitación, cada estado va en uno de tres lugares (la lógica de qué estado toca no cambia):
  //  - arriba: los estados sin inscripción posible (comité, cerrada, completo, ya inscrito, sin índice), entre la
  //    cabeza y la tabla, para que se vean sin hacer scroll;
  //  - abajo: el formulario del invitado sin sesión, después de la tabla;
  //  - el pie fijo «Inscribirme» (con su error adentro, sobre el botón: el pie nunca tapa el error).
  let arriba: ReactNode = null
  let abajo: ReactNode = null
  let conPie = false
  if (tournament && ficha) {
    if (comite && comiteAvisa) {
      /* Torneo de un evento (LB Open): inscribe el comité, nunca el jugador (el servidor también lo rechaza). */
      arriba = <AvisoInscribeElComite slug={slug} portada={comite.portada} sinLectura={comite.sinLectura === true} onReintentar={reintentarCarga} />
    } else if (!authenticated) {
      /* Visitor sin sesión: la cascada es `queVeElInvitado` (la misma que pinta `InscripcionSinSesion`). */
      const sinSesion = (
        <InscripcionSinSesion
          slug={slug}
          motivoCerrado={motivoCerrado}
          capacity={capacity}
          guestName={guestName}
          onGuestName={setGuestName}
          guestHandicap={guestHandicap}
          onGuestHandicap={setGuestHandicap}
          teeDelInvitado={teeDelInvitado}
          guestJoining={guestJoining}
          accesoPerdido={accesoInvitadoPerdido}
          error={error}
          onJoin={handleGuestJoin}
          onReintentar={reintentarCarga}
        />
      )
      if (queVeElInvitado({ accesoPerdido: accesoInvitadoPerdido, motivoCerrado, capacity }) === 'formulario') abajo = sinSesion
      else arriba = sinSesion
    } else if (motivoCerrado === 'borrador' && esOrganizador) {
      /* Antes que «Ya estás inscrito»: el organizador que juega su propio torneo debe saber que el link todavía no
         sirve para los demás (Fable E v2). */
      arriba = <AvisoInscripcionesCerradas motivo={motivoCerrado} slug={slug} onRevisar={reintentarCarga} esOrganizador />
    } else if (alreadyRegistered) {
      arriba = (
        <AvisoInscripcion tono="ok" titulo="Ya estás inscrito en este torneo">
          <LinkVerLeaderboard slug={slug} />
        </AvisoInscripcion>
      )
    } else if (motivoCerrado) {
      arriba = <AvisoInscripcionesCerradas motivo={motivoCerrado} slug={slug} onRevisar={reintentarCarga} esOrganizador={esOrganizador} />
    } else if (capacity?.full) {
      arriba = <AvisoTorneoCompleto capacity={capacity} slug={slug} />
    } else if (profile && profile.indice == null) {
      /* Guard CERO FALLOS: sin índice de handicap el score NETO sale corrupto (caso garantizado del recién
         registrado). Lo mandamos a cargar el índice ANTES de inscribirse, en vez de dejarlo entrar mal. */
      arriba = (
        <>
          <NotaDelInscrito profile={profile} />
          <AvisoInscripcion titulo="Necesitas tu índice de handicap" detalle="Cárgalo en tu perfil y vuelve a este link.">
            <Link href={RUTA_EDITAR_INDICE} style={LINK_CARGAR_INDICE}>
              Cargar mi índice
            </Link>
          </AvisoInscripcion>
        </>
      )
    } else {
      conPie = true
    }
  }
  // Con un aviso arriba, el error va junto a él (con pie, dentro del pie; con el formulario, sobre su botón).
  const errorSinPie = arriba ? avisoDeError : null

  return (
    <div style={{ flex: '1 0 auto', background: 'var(--bg)', padding: '0', display: 'flex', flexDirection: 'column' }}>
      {/* En borrador la ficha no es pública: «Volver al torneo» llevaría a «Página no encontrada». */}
      <div style={{ width: '100%', boxSizing: 'border-box', maxWidth: '480px', margin: '0 auto', padding: '12px 20px 0', minHeight: '44px' }}>
        {!enBorrador && (
          <Link href={`/torneo/${slug}`} style={{ color: 'var(--text-2)', fontSize: '14px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', minHeight: '44px', minWidth: '44px', padding: '0 8px', margin: '0 -8px' }}>
            ← Volver al torneo
          </Link>
        )}
      </div>
      {/* Con la invitación, la columna llena la pantalla: en un torneo de pocas filas el pie «Inscribirme» queda abajo,
          junto al pulgar, y no flotando a media pantalla. Crece con flex (nunca 100dvh: con las barras sobraría una franja).
          Sin pie, aire abajo para que el final no quede bajo la barra ni bajo el botón «Jugar». */}
      <div style={ficha ? (conPie ? COLUMNA_DE_LA_INVITACION : COLUMNA_SIN_PIE) : { width: '100%', boxSizing: 'border-box', maxWidth: '480px', margin: '0 auto', padding: '32px 20px' }}>
        {!(tournament && ficha) && (
          <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: '26px', color: 'var(--text)', fontWeight: 700, margin: '0 0 24px' }}>
            Inscribirse al torneo
          </h1>
        )}

        {/* Sin torneo, el error va arriba; con torneo, junto al estado o dentro del pie. */}
        {!(tournament && ficha) && avisoDeError}

        {loading && (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-2)', fontSize: '14px' }}>
            Cargando...
          </div>
        )}

        {!loading && loadFailed && (
          <div style={{ textAlign: 'center' }}>
            <Button type="button" variant="commit" size="lg" fullWidth onClick={reintentarCarga}>
              Reintentar
            </Button>
            <Link href="/" style={{ ...LINK_SECUNDARIO_44, marginTop: '6px' }}>
              Ir al inicio →
            </Link>
          </div>
        )}

        {!loading && enBorrador && (
          /* LB-13: el link se compartió antes de abrir inscripciones. El torneo existe, pero sin ficha pública. */
          <AvisoInscripcionesCerradas motivo="borrador" slug={slug} onRevisar={reintentarCarga} />
        )}

        {!loading && tournament && ficha && (
          <>
            <FichaDeLaInvitacion
              nombre={tournament.name}
              ficha={ficha}
              aviso={arriba && (
                <div data-testid="aviso-de-la-invitacion">
                  {errorSinPie}
                  {arriba}
                </div>
              )}
            />

            {/* Sin envoltorio: el pie «Inscribirme» es sticky y necesita a toda la columna como contenedor. */}
            <div aria-hidden="true" style={{ height: '20px' }} />
            {/* El formulario del invitado pinta su error sobre su botón (`FormInvitado`). */}
            {abajo}
            {conPie && (
              <PieDeInscripcion profile={profile} inscribing={inscribing} error={error} onInscribirse={handleInscribirse} />
            )}
          </>
        )}
      </div>
    </div>
  )
}

const LINK_CARGAR_INDICE = {
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: '44px',
  background: 'var(--brand)',
  color: 'var(--brand-dark)',
  fontWeight: 700,
  fontSize: '14px',
  padding: '0 24px',
  borderRadius: '10px',
  textDecoration: 'none',
} as const

const COLUMNA_DE_LA_INVITACION = {
  width: '100%', boxSizing: 'border-box', maxWidth: '480px', margin: '0 auto', padding: '4px 20px 0',
  display: 'flex', flexDirection: 'column', flex: '1 0 auto',
} as const

/** Sin pie fijo: 32 px más el área segura al final, para que lo último no quede bajo la barra ni bajo «Jugar». */
const COLUMNA_SIN_PIE = {
  ...COLUMNA_DE_LA_INVITACION, paddingBottom: 'calc(32px + env(safe-area-inset-bottom, 0px))',
} as const
