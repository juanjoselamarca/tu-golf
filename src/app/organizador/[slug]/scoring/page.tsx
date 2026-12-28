'use client'

// Scorer del organizador — orquestador delgado (regla "el que toca, ordena").
//   - Datos:   src/lib/data/tournaments/scoring.ts (cero supabase.from acá)
//   - Lógica:  hooks/ (useScoringData, useScoreEntry, useResumenBoard, useHcpEditor)
//   - Vista:   components/
// El tab Resumen consume el MISMO motor que el board público
// (`buildLeaderboardFromLegacy`), no recalcula nada por su cuenta.

import { useState } from 'react'
import { useParams } from 'next/navigation'
import { Flag, PersonStanding } from '@/components/icons'
import { FONT_SIZE } from '@/lib/font-size'
import { TorneoNoEncontrado } from '@/components/torneo/TorneoNoEncontrado'
import { motivoSinScores } from '@/golf/tournament-status'
import { useScoringData } from './hooks/useScoringData'
import { useScoreEntry } from './hooks/useScoreEntry'
import { useCrearTarjeta } from './hooks/useCrearTarjeta'
import { useResumenBoard } from './hooks/useResumenBoard'
import { useHcpEditor } from './hooks/useHcpEditor'
import { ScoringHeader } from './components/ScoringHeader'
import { textoChipPendientes, textoDescartablesOtras } from './components/texto-guardado'
import { MultiRoundControls } from './components/MultiRoundControls'
import { ResumenTab } from './components/ResumenTab'
import { PlayerCards } from './components/PlayerCards'
import { ScorecardPanel } from './components/ScorecardPanel'
import { AvisoSinScores } from './components/AvisoSinScores'
import { useTarjetasDeGrupo } from './hooks/useTarjetasDeGrupo'
import { TarjetasDeGrupo, EsperandoTarjetas } from './components/TarjetasDeGrupo'
import { useCambiarAnotador } from './hooks/useCambiarAnotador'
import { CambiarAnotadorSheet } from './components/CambiarAnotadorSheet'
import { useReabrirTarjeta } from './hooks/useReabrirTarjeta'
import { ReabrirTarjetaSheet } from './components/ReabrirTarjetaSheet'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'

const SIN_TARJETAS: TarjetaDeGrupo[] = []

function CenteredScreen({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ background: 'var(--bg-surface)', flex: '1 0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {children}
    </div>
  )
}

export default function ScoringPage() {
  const { slug } = useParams() as { slug: string }
  const [activeTab, setActiveTab] = useState<'scoring' | 'resumen'>('scoring')

  const data = useScoringData(slug)
  const {
    tournament, players, courseHoles, parTotal, rondaActiva, rondaActivaError, retryRondaActiva,
    loading, loadError, retryLoad, holeCount, isMultiRound, totalRounds, activeRoundNum,
  } = data

  // La entrada de scores puntúa con la cancha de la ronda ACTIVA (par, SI,
  // tees, ratings): en un torneo multi-ronda cada ronda puede jugarse en otra
  // cancha. Hasta que resuelve, `tournament` null = sin gate, sin guardar.
  const entry = useScoreEntry({
    tournament: rondaActiva?.tournament ?? null,
    players,
    courseHoles: rondaActiva?.courseHoles ?? [],
    courseTees: rondaActiva?.courseTees ?? [],
    holeCount,
    getActiveRound: data.getActiveRound,
    applyRoundTotals: data.applyRoundTotals,
    reloadRoster: data.reloadRoster,
  })
  // Jugador sin tarjeta en la ronda en juego: el organizador se la crea desde el panel.
  const crearTarjeta = useCrearTarjeta({ slug: tournament?.slug ?? null, playerId: entry.selectedId, reloadRoster: data.reloadRoster })

  const resumen = useResumenBoard({
    tournament,
    courseHoles,
    parTotal,
    active: activeTab === 'resumen',
  })

  const hcpEditor = useHcpEditor({
    slug,
    // Qué guarda `handicap_at_registration` en este torneo (índice en WHS,
    // course handicap en raw) decide el rango del editor.
    hcpCalcMode: tournament?.hcp_calc_mode,
    course: tournament?.courses ?? null,
    onSaved: (playerId, value) => {
      data.setPlayerHandicap(playerId, value)
      // El board reparte golpes con este número: se rearma con el motor.
      resumen.reload()
    },
    onConflicto: () => {
      void data.reloadRoster()
      resumen.reload()
    },
  })

  // Torneo por grupos: se anota en la tarjeta de cada grupo, no por jugador (LB-12).
  const grupos = useTarjetasDeGrupo(tournament?.id, slug)
  const porGrupos = grupos.lectura.estado === 'listo' && grupos.lectura.porGrupos
  const cambioDeAnotador = useCambiarAnotador({
    tarjetas: grupos.lectura.estado === 'listo' ? grupos.lectura.tarjetas : SIN_TARJETAS,
    userId: grupos.lectura.estado === 'listo' ? grupos.lectura.userId : null,
    onCambiado: grupos.aplicarAnotador,
    onDesactualizado: grupos.refrescar,
  })
  const reabrirTarjeta = useReabrirTarjeta({
    tournamentId: tournament?.id ?? null,
    tarjetas: grupos.lectura.estado === 'listo' ? grupos.lectura.tarjetas : SIN_TARJETAS,
    onReabierta: grupos.aplicarReabierta,
    onDesactualizado: grupos.refrescar,
  })

  if (loading) {
    return <CenteredScreen><div style={{ color: 'var(--text-2)' }}>Cargando torneo...</div></CenteredScreen>
  }

  if (loadError) {
    return (
      <CenteredScreen>
        <div style={{ textAlign: 'center' }}>
          <div style={{ color: 'var(--status-closed-fg)', marginBottom: '16px' }}>No pudimos cargar el torneo.</div>
          <button
            onClick={retryLoad}
            style={{ background: 'rgba(196,153,42,0.12)', color: 'var(--brand-on-bg)', border: '1px solid rgba(196,153,42,0.3)', padding: '10px 24px', borderRadius: '8px', fontSize: '14px', cursor: 'pointer', minHeight: '44px' }}
          >
            Reintentar
          </button>
        </div>
      </CenteredScreen>
    )
  }

  if (!tournament) {
    return <CenteredScreen><TorneoNoEncontrado href="/dashboard" /></CenteredScreen>
  }

  // Fuera de "en curso" `/api/game` rechaza cada golpe: se dice antes, no con un "Intenta nuevamente" que nunca funciona.
  const sinScores = motivoSinScores(tournament.status)

  if (players.length === 0) {
    return (
      <CenteredScreen>
        <div style={{ textAlign: 'center', padding: '40px 20px' }}>
          <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'center' }}><PersonStanding size={56} strokeWidth={1.5} /></div>
          <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: FONT_SIZE.h1, fontWeight: 600, color: 'var(--text)', marginBottom: '10px' }}>
            Sin jugadores inscritos
          </h1>
          <p style={{ color: 'var(--text-2)', marginBottom: '24px', fontSize: FONT_SIZE.body }}>
            Inscribe jugadores antes de ingresar scores
          </p>
          <button
            onClick={() => (window.location.href = `/organizador/${slug}/jugadores`)}
            style={{ background: 'var(--brand)', color: 'var(--brand-dark)', fontWeight: 700, fontSize: FONT_SIZE.body, minHeight: '44px', padding: '12px 28px', borderRadius: '10px', border: 'none', cursor: 'pointer' }}
          >
            Inscribir jugadores →
          </button>
        </div>
      </CenteredScreen>
    )
  }

  return (
    <div style={{ background: 'var(--bg-surface)', flex: '1 0 auto' }}>
      <ScoringHeader
        name={tournament.name}
        slug={tournament.slug}
        status={tournament.status}
        isMultiRound={isMultiRound}
        activeRoundNum={activeRoundNum}
        totalRounds={totalRounds}
        saving={entry.saving}
        lastAction={entry.lastAction}
        onUndo={entry.undoLast}
        avisoPendientes={textoChipPendientes(entry.pendientes, entry.selectedRound?.id ?? null, entry.nombreDeRonda)}
        hayRechazo={entry.pendientes.some((x) => x.estado === 'rechazado')}
        onReintentar={() => entry.reintentarGuardado()}
        descartarOtras={entry.hayDescartablesEnOtras
          ? { detalle: textoDescartablesOtras(entry.descartablesEnOtras), onConfirmar: () => { void entry.descartarRechazosDeOtras() } }
          : null}
      />

      <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '28px 20px' }}>
        {/* Tab switcher */}
        <div style={{ display: 'flex', gap: '4px', marginBottom: '20px', background: 'var(--surface-soft)', borderRadius: '10px', padding: '4px', border: '1px solid var(--surface-border)' }}>
          {(['scoring', 'resumen'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              style={{
                flex: 1,
                padding: '10px 16px',
                background: activeTab === tab ? 'var(--status-open-bg)' : 'transparent',
                border: activeTab === tab ? '1px solid rgba(196,153,42,0.4)' : '1px solid transparent',
                borderRadius: '8px',
                // La pestaña activa se marca con el tinte y el borde dorados; el texto en oro
                // sobre ese tinte quedaba en 4,2:1 (claro y oscuro).
                color: activeTab === tab ? 'var(--text)' : 'var(--text-2)',
                fontSize: '14px',
                fontWeight: activeTab === tab ? 600 : 400,
                cursor: 'pointer',
                transition: 'all 180ms',
              }}
            >
              {tab === 'scoring' ? (porGrupos ? 'Tarjetas' : 'Scoring') : 'Resumen'}
            </button>
          ))}
        </div>

        {isMultiRound && (
          <MultiRoundControls
            totalRounds={totalRounds}
            activeRoundNum={activeRoundNum}
            players={players}
            canStartNextRound={data.canStartNextRound}
            startingNextRound={data.startingNextRound}
            onSelectRound={(rn) => {
              data.selectRound(rn)
              entry.clearSelection()
            }}
            onStartNextRound={async () => {
              const ok = await data.startNextRound()
              if (ok) entry.clearSelection()
            }}
          />
        )}

        {/* Sin saber si el torneo juega por grupos no se muestra ni el Resumen ni el scoring por jugador: con grupos,
            el board por jugador queda en cero y el scoring por jugador no cuenta (LB-12). */}
        {grupos.lectura.estado !== 'listo' && (activeTab === 'resumen' || sinScores !== 'no_empezo') && (
          <EsperandoTarjetas error={grupos.lectura.estado === 'error'} onReintentar={grupos.reintentar} />
        )}

        {activeTab === 'resumen' && grupos.lectura.estado === 'listo' && (
          <ResumenTab board={resumen} roster={players} hcpEditor={hcpEditor} hcpCalcMode={tournament.hcp_calc_mode} porGrupos={porGrupos ? { slug: tournament.slug } : null} />
        )}

        {activeTab === 'scoring' && sinScores !== 'no_empezo' && porGrupos && grupos.lectura.estado === 'listo' && (
          <>
            <TarjetasDeGrupo tarjetas={grupos.lectura.tarjetas} userId={grupos.lectura.userId} onCambiarAnotador={cambioDeAnotador.abrir}
              // Reabrir UNA tarjeta solo con el torneo en juego; cerrado, primero se reabre el torneo (reopenTarjetaAction).
              onReabrir={tournament.status === 'in_progress' ? reabrirTarjeta.abrir : undefined}
            />
            <CambiarAnotadorSheet cambio={cambioDeAnotador} userId={grupos.lectura.userId} />
            <ReabrirTarjetaSheet reabrir={reabrirTarjeta} />
          </>
        )}

        {/* Sin empezar no hay tarjetas que mostrar; cerrado o publicado, las tarjetas se siguen leyendo (revisarlas
            entre cerrar y publicar) pero no se editan. Reabrir sólo existe para 'closed' (reopenTournamentAction). */}
        {activeTab === 'scoring' && sinScores && (
          <AvisoSinScores motivo={sinScores} status={tournament.status} slug={tournament.slug} />
        )}

        {activeTab === 'scoring' && sinScores !== 'no_empezo' && grupos.lectura.estado === 'listo' && !porGrupos && (
          <>
            <PlayerCards
              players={players}
              selectedId={entry.selectedId}
              holeCount={holeCount}
              filledCount={entry.filledCount}
              getActiveRound={data.getActiveRound}
              hasScoresLoaded={Object.keys(entry.currentScores).length > 0}
              roundHoleCounts={data.roundHoleCounts}
              rondaVigente={data.esRondaVigente}
              admiteTarjetas={sinScores !== 'cerrado'}
              onSelect={entry.selectPlayer}
            />

            {entry.selectedPlayer && rondaActiva ? (
              <ScorecardPanel
                tournament={rondaActiva.tournament}
                courseHoles={rondaActiva.courseHoles}
                holeCount={holeCount}
                entry={entry}
                crearTarjeta={crearTarjeta}
                ronda={{ numero: activeRoundNum, vigente: data.esRondaVigente }}
                soloLectura={sinScores === 'cerrado'}
              />
            ) : entry.selectedPlayer ? (
              <div style={{ background: 'var(--card-bg)', border: '1px solid var(--surface-border)', borderRadius: '14px', padding: '48px', textAlign: 'center', color: 'var(--text-2)' }}>
                {rondaActivaError ? (
                  <>
                    <div style={{ color: 'var(--status-closed-fg)', marginBottom: '16px' }}>
                      No pudimos cargar la cancha de la ronda {activeRoundNum}.
                    </div>
                    <button
                      type="button"
                      onClick={retryRondaActiva}
                      style={{ background: 'rgba(196,153,42,0.12)', color: 'var(--brand-on-bg)', border: '1px solid rgba(196,153,42,0.3)', padding: '10px 24px', borderRadius: '8px', fontSize: '14px', cursor: 'pointer', minHeight: '44px' }}
                    >
                      Reintentar
                    </button>
                  </>
                ) : (
                  <>Cargando la cancha de la ronda {activeRoundNum}...</>
                )}
              </div>
            ) : (
              <div style={{ background: 'var(--card-bg)', border: '1px solid var(--surface-border)', borderRadius: '14px', padding: '48px', textAlign: 'center', color: 'var(--text-2)' }}>
                <div style={{ marginBottom: '12px', display: 'flex', justifyContent: 'center' }}><Flag size={36} strokeWidth={1.5} /></div>
                <div style={{ fontSize: '16px', color: 'var(--text)', marginBottom: '6px' }}>Selecciona un jugador arriba</div>
                <div style={{ fontSize: '13px' }}>Luego ingresa los scores hoyo a hoyo.</div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
