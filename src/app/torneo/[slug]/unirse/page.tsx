'use client'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { motivoNoInscribible } from '@/golf/tournament-status'
import { useInscripcionTorneo } from './hooks/useInscripcionTorneo'
import { TarjetaTorneoInscripcion } from './components/TarjetaTorneoInscripcion'
import { TarjetaPerfilInscripcion } from './components/TarjetaPerfilInscripcion'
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
  // Torneo de un evento (inscribe el comité) y quien mira no está inscrito: aviso en vez de formulario. Ya cerrado,
  // manda «inscripciones cerradas»: «si juegas, ya estás en la lista» habla de un torneo que ya se jugó.
  const comiteAvisa = comite != null && !alreadyRegistered && motivoCerrado !== 'cerrado'

  return (
    <div style={{ flex: '1 0 auto', background: 'var(--bg)', padding: '0' }}>
      {/* En borrador la ficha no es pública: «Volver al torneo» llevaría a «Página no encontrada». */}
      <div style={{ padding: '24px 20px 0', minHeight: '44px' }}>
        {!enBorrador && (
          <Link href={`/torneo/${slug}`} style={{ color: 'var(--text-2)', fontSize: '14px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', minHeight: '44px', minWidth: '44px', padding: '0 8px', margin: '0 -8px' }}>
            ← Volver al torneo
          </Link>
        )}
      </div>
      <div style={{ maxWidth: '480px', margin: '0 auto', padding: '32px 20px' }}>
        <h1
          style={{
            fontFamily: '"Playfair Display", serif',
            fontSize: '26px',
            color: 'var(--text)',
            fontWeight: 700,
            margin: '0 0 24px',
          }}
        >
          {/* Donde inscribe el comité no hay «inscribirse»: el título es el torneo (el aviso dice quién inscribe). */}
          {comiteAvisa && tournament ? tournament.name : 'Inscribirse al torneo'}
        </h1>

        {error && (
          <div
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
        )}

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

        {!loading && tournament && (
          <>
            <TarjetaTorneoInscripcion tournament={tournament} conNombre={!comiteAvisa} />

            {profile && <TarjetaPerfilInscripcion profile={profile} />}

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
              <AvisoInscripcion
                titulo="Necesitas tu índice de handicap"
                detalle="Sin índice, tu score neto sale mal en el torneo. Cárgalo en tu perfil y vuelve por este mismo link."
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
            ) : (
              <Button type="button" variant="commit" size="lg" fullWidth onClick={handleInscribirse} disabled={inscribing || !profile}>
                {inscribing ? 'Inscribiendo...' : 'Inscribirme'}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
