'use client'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { motivoNoInscribible } from '@/golf/tournament-status'
import { useInscripcionTorneo } from './hooks/useInscripcionTorneo'
import { FichaDeLaInvitacion } from './components/FichaDeLaInvitacion'
import { NotaDelInscrito, PieDeInscripcion } from './components/PieDeInscripcion'
import { fichaDeLaInvitacion } from './ficha-de-la-invitacion'
import { InscripcionSinSesion } from './components/InscripcionSinSesion'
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
  const motivoCerrado = tournament ? motivoNoInscribible(tournament, new Date()) : null
  // Torneo de un evento (inscribe el comité) y quien mira no está inscrito: aviso en vez de formulario.
  const comiteAvisa = comite != null && !alreadyRegistered
  // Pantalla 5 del v4: la invitación (logo, nombre, frase del formato y tabla). Sin torneo, el título genérico.
  const ficha = tournament && !loading ? fichaDeLaInvitacion(tournament, capacity, invitacion) : null
  const avisoDeError = error && (
    <div
      role="alert"
      style={{
        background: 'var(--status-closed-bg)',
        border: '1px solid var(--status-closed-bg)',
        borderRadius: '12px',
        padding: '14px 16px',
        color: 'var(--status-closed-fg)',
        fontSize: '14px',
        marginBottom: '20px',
      }}
    >
      {error}
    </div>
  )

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
          junto al pulgar, y no flotando a media pantalla. Crece con flex (nunca 100dvh: con las barras sobraría una franja). */}
      <div style={ficha ? COLUMNA_DE_LA_INVITACION : { width: '100%', boxSizing: 'border-box', maxWidth: '480px', margin: '0 auto', padding: '32px 20px' }}>
        {!(tournament && ficha) && (
          <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: '26px', color: 'var(--text)', fontWeight: 700, margin: '0 0 24px' }}>
            Inscribirse al torneo
          </h1>
        )}

        {/* Sin torneo, el error va arriba; con torneo, junto a la acción (abajo, donde está el pulgar). */}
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
            <FichaDeLaInvitacion nombre={tournament.name} ficha={ficha} />

            {/* Sin envoltorio: el pie «Inscribirme» es sticky y necesita a toda la columna como contenedor. */}
            <div aria-hidden="true" style={{ height: '20px' }} />
            {avisoDeError}

            {comite && comiteAvisa ? (
              /* Torneo de un evento (LB Open): inscribe el comité, nunca el jugador (el servidor también lo rechaza). */
              <AvisoInscribeElComite slug={slug} portada={comite.portada} sinLectura={comite.sinLectura === true} onReintentar={reintentarCarga} />
            ) : !authenticated ? (
              /* Visitor sin sesión: cerrado / completo / formulario de invitado */
              <InscripcionSinSesion
                slug={slug}
                tournament={tournament}
                capacity={capacity}
                guestName={guestName}
                onGuestName={setGuestName}
                guestHandicap={guestHandicap}
                onGuestHandicap={setGuestHandicap}
                teeDelInvitado={teeDelInvitado}
                guestJoining={guestJoining}
                accesoPerdido={accesoInvitadoPerdido}
                onJoin={handleGuestJoin}
                onReintentar={reintentarCarga}
              />
            ) : motivoCerrado === 'borrador' && esOrganizador ? (
              /* Antes que «Ya estás inscrito»: el organizador que juega su propio torneo debe saber que el link
                 todavía no sirve para los demás (Fable E v2). */
              <AvisoInscripcionesCerradas motivo={motivoCerrado} slug={slug} onRevisar={reintentarCarga} esOrganizador />
            ) : alreadyRegistered ? (
              <AvisoInscripcion tono="ok" titulo="Ya estás inscrito en este torneo">
                <LinkVerLeaderboard slug={slug} />
              </AvisoInscripcion>
            ) : motivoCerrado ? (
              <AvisoInscripcionesCerradas motivo={motivoCerrado} slug={slug} onRevisar={reintentarCarga} esOrganizador={esOrganizador} />
            ) : capacity?.full ? (
              <AvisoTorneoCompleto capacity={capacity} slug={slug} />
            ) : profile && profile.indice == null ? (
              /* Guard CERO FALLOS: sin índice de handicap el score NETO sale
                 corrupto (caso garantizado del recién registrado). Lo mandamos a
                 cargar el índice ANTES de inscribirse, en vez de dejarlo entrar mal. */
              <>
                <NotaDelInscrito profile={profile} />
                <AvisoInscripcion
                  titulo="Necesitas tu índice de handicap"
                  detalle="Te pedimos tu RUT para traer tu índice de FedeGolf. Sin índice, tu score neto sale mal en el torneo: cárgalo en tu perfil y vuelve por este mismo link."
                >
                  <Link
                    href="/perfil"
                    style={{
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
                    }}
                  >
                    Cargar mi índice
                  </Link>
                </AvisoInscripcion>
              </>
            ) : (
              <PieDeInscripcion profile={profile} inscribing={inscribing} onInscribirse={handleInscribirse} />
            )}
          </>
        )}
      </div>
    </div>
  )
}

const COLUMNA_DE_LA_INVITACION = {
  width: '100%', boxSizing: 'border-box', maxWidth: '480px', margin: '0 auto', padding: '4px 20px 0',
  display: 'flex', flexDirection: 'column', flex: '1 0 auto',
} as const
