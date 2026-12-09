'use client'

// src/app/organizador/nuevo/TournamentDraftEditor.tsx
//
// Componente raíz del editor de torneos. Solo cablea:
// - Ciclo de vida del borrador (`useDraftSession`): modal de arranque, carga, reset.
// - Acciones sobre el borrador (`useDraftActions`): cambios manuales, IA, crear torneo.
// - Header / hero IA / secciones (+ errores por sección) / footer / preview modal.
// - «Evento de dos formatos» (`evento`): el aviso del paso arriba; los hooks llevan el evento a la URL y al crear.
//
// La lógica vive en `hooks/`, la vista en `components/`, los datos en
// `@/lib/data/tournament-drafts` y el estado en `@/lib/draft/store`.

import { useCallback, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useDraftStore, type CollaboratorInfo } from '@/lib/draft/store'
import { pageStyle } from './styles'
import type { CourseOption, DraftSummary, TournamentSummary } from './types'
import { SECTION_KEYS, hayErrorEn } from './section-keys'
import { useDraftSession } from './hooks/useDraftSession'
import { useDraftActions } from './hooks/useDraftActions'
import { useDraftErrors } from './hooks/useDraftErrors'
import { StartModal } from './components/StartModal'
import { AssistantHero } from './components/AssistantHero'
import { DraftEditorStyles } from './components/DraftEditorStyles'
import { FieldErrors } from './components/FieldErrors'
import { DraftFieldErrorsContext } from './components/InlineFieldError'
import { DraftHeader } from './DraftHeader'
import { DraftFooter } from './DraftFooter'
import { DraftPreviewModal } from './DraftPreviewModal'
import { hcpPctEfectivo } from '@/golf/core/playing-handicap'
import { QueTorneoSection } from './sections/QueTorneoSection'
import { ComoJueganSection } from './sections/ComoJueganSection'
import { EquiposSection } from './sections/EquiposSection'
import { MatchPlaySection } from './sections/MatchPlaySection'
import { StablefordSection } from './sections/StablefordSection'
import { CategoriasSection } from './sections/CategoriasSection'
import { RondasSection } from './sections/RondasSection'
import { TeesSection } from './sections/TeesSection'
import { InscripcionSection } from './sections/InscripcionSection'
import { PremiosSection } from './sections/PremiosSection'
import { AdminsSection, type Collaborator as AdminCollaborator } from './sections/AdminsSection'
import { AvisoDelEvento } from './components/EventoNuevo'
import { rutaDelPrimerTorneo, type EventoNuevo } from './evento-nuevo'
import { olvidarEventoDelBorrador, rutaDelBorrador } from './evento-del-borrador'
import { rutaPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'

export type { CourseOption, DraftSummary, TournamentSummary } from './types'

export interface TournamentDraftEditorProps {
  userId: string
  courses: CourseOption[]
  existingDrafts: DraftSummary[]
  recentTournaments: TournamentSummary[]
  initialDraftId?: string
  /** «Evento de dos formatos»: en qué paso va (lo arma la página desde la URL). */
  evento?: EventoNuevo | null
}

// Mapper entre Collaborator del store y el shape esperado por AdminsSection.
function toAdminCollaborator(c: CollaboratorInfo): AdminCollaborator {
  return {
    user_id: c.user_id,
    full_name: c.name ?? null,
    email: null,
    role: c.role === 'owner' ? 'owner' : 'admin',
    avatar_url: null,
  }
}

export default function TournamentDraftEditor({
  userId: _userId,
  courses,
  existingDrafts,
  recentTournaments,
  initialDraftId,
  evento = null,
}: TournamentDraftEditorProps) {
  const router = useRouter()
  const session = useDraftSession(initialDraftId, evento)
  const { applyChangeManual, applyAssistantConfig, createTournament, discardUnsaved } = useDraftActions(evento)
  const errors = useDraftErrors()
  const [previewOpen, setPreviewOpen] = useState(false)

  const draftId = useDraftStore((s) => s.draftId)
  // Las secciones editan lo que el organizador ve: config válida + lo que
  // todavía no pasa el schema (queda en pantalla con su error, no se guarda).
  const config = useDraftStore((s) => s.displayConfig)
  const collaborators = useDraftStore((s) => s.collaborators)
  const syncStatus = useDraftStore((s) => s.syncStatus)
  const pendingChanges = useDraftStore((s) => s.pendingChanges)

  const empezarEvento = useCallback((nombre: string) => router.replace(rutaDelPrimerTorneo(nombre)), [router])
  // Dejar el evento: en el primero, el arranque de un torneo suelto; en el segundo, el panel del primero (ya creado;
  // se vincula después a mano desde «Torneo dos formatos»).
  const salirDelEvento = useCallback(() => {
    // El borrador abierto deja de ser del evento: retomarlo después no lo devuelve a él.
    olvidarEventoDelBorrador(useDraftStore.getState().draftId)
    if (evento?.paso === 'segundo') router.push(rutaPanelDelTorneo(evento.primero.slug))
    else router.replace('/organizador/nuevo')
  }, [router, evento])

  // En el editor: este borrador deja el evento y sigue como torneo suelto (también saca uno abierto por error).
  const sacarBorradorDelEvento = useCallback(() => {
    const id = useDraftStore.getState().draftId
    if (!id) return
    olvidarEventoDelBorrador(id)
    router.replace(rutaDelBorrador(id, null))
  }, [router])

  const handlePreview = useCallback(() => setPreviewOpen(true), [])
  const handlePreviewClose = useCallback(() => setPreviewOpen(false), [])

  const adminCollaborators = useMemo(
    () => collaborators.map(toAdminCollaborator),
    [collaborators],
  )

  if (session.showStartModal) {
    return (
      <StartModal
        recentTournaments={recentTournaments}
        existingDrafts={existingDrafts}
        onStartFromScratch={session.startFromScratch}
        onStartFromTemplate={session.startFromTemplate}
        onDuplicateFromTournament={session.duplicateFromTournament}
        onResumeDraft={session.resumeDraft}
        creating={session.creating}
        errorMsg={session.loadError}
        evento={evento}
        onEmpezarEvento={empezarEvento}
        onEmpezarJuntoAlPrimero={session.startJuntoAlPrimero}
        onSalirDelEvento={salirDelEvento}
      />
    )
  }

  if (session.loading || !config || !draftId) {
    return (
      <div style={pageStyle}>
        <div style={loadingPanelStyle}>
          <p>{session.loadError ?? 'Cargando borrador...'}</p>
        </div>
      </div>
    )
  }

  const sectionMessages = errors.sectionMessages

  return (
    <div style={pageStyle}>
      <DraftEditorStyles />

      <div className="draft-editor-page" style={pageInnerStyle}>
        {evento && <AvisoDelEvento evento={evento} onSalir={sacarBorradorDelEvento} conBorrador />}

        {/* Header del borrador (nombre, autosave, colaboradores) */}
        <DraftHeader
          draftId={draftId}
          evento={evento}
          config={config}
          applyChange={applyChangeManual}
          syncStatus={syncStatus}
          pendingCount={pendingChanges.length}
          collaborators={collaborators}
          statusMessage={errors.summary}
          unsavedCount={errors.count}
          onDiscardUnsaved={discardUnsaved}
        />

        <AssistantHero draftId={draftId} onChangeApplied={applyAssistantConfig} plegado={!!evento} />

        {/* Secciones del formulario — fuente de verdad editable manualmente.
            Debajo de cada una, los errores de las keys que edita. */}
        <DraftFieldErrorsContext.Provider value={errors.byPath}>
        <div className="draft-editor-form" style={formStackStyle}>
          <QueTorneoSection config={config} applyChange={applyChangeManual} courses={courses} draftId={draftId} />
          <FieldErrors keys={SECTION_KEYS.queTorneo} sectionMessages={sectionMessages} />
          <ComoJueganSection config={config} applyChange={applyChangeManual} />
          <FieldErrors keys={SECTION_KEYS.comoJuegan} sectionMessages={sectionMessages} />
          <EquiposSection config={config} applyChange={applyChangeManual} />
          <FieldErrors keys={SECTION_KEYS.equipos} sectionMessages={sectionMessages} />
          <MatchPlaySection config={config} applyChange={applyChangeManual} />
          <FieldErrors keys={SECTION_KEYS.matchPlay} sectionMessages={sectionMessages} />
          <StablefordSection config={config} applyChange={applyChangeManual} />
          <FieldErrors keys={SECTION_KEYS.stableford} sectionMessages={sectionMessages} />
          <CategoriasSection config={config} applyChange={applyChangeManual} />
          <FieldErrors keys={SECTION_KEYS.categorias} sectionMessages={sectionMessages} />
          <RondasSection config={config} applyChange={applyChangeManual} courses={courses} />
          <FieldErrors keys={SECTION_KEYS.rondas} sectionMessages={sectionMessages} />
          <TeesSection config={config} applyChange={applyChangeManual} />
          {/* En un evento inscribe el comité («Agregar jugador»): modo, código, plazo y cupo no aplican. Si algo de
              inscripción quedó con error, la sección vuelve para poder corregirlo. */}
          {(!evento || hayErrorEn(errors, SECTION_KEYS.inscripcion)) && (
            <InscripcionSection config={config} applyChange={applyChangeManual} />
          )}
          <FieldErrors keys={SECTION_KEYS.inscripcion} sectionMessages={sectionMessages} />
          <PremiosSection config={config} applyChange={applyChangeManual} />
          <FieldErrors keys={SECTION_KEYS.premios} sectionMessages={sectionMessages} />
          <AdminsSection
            config={config}
            applyChange={applyChangeManual}
            collaborators={adminCollaborators}
            draftId={draftId}
          />
          <FieldErrors keys={SECTION_KEYS.admins} sectionMessages={sectionMessages} />

          <DraftFooter
            draftId={draftId}
            config={config}
            courses={courses}
            onPreview={handlePreview}
            onCreate={createTournament}
          />
        </div>
        </DraftFieldErrorsContext.Provider>
      </div>

      <DraftPreviewModal
        draftId={draftId}
        open={previewOpen}
        onClose={handlePreviewClose}
        hcpPct={hcpPctEfectivo({ formato: config.format, modo: config.modo, hcpPct: config.hcp_pct })}
      />
    </div>
  )
}

// ── Styles ────────────────────────────────────────────────────────────

const pageInnerStyle: React.CSSProperties = {
  maxWidth: 880,
  margin: '0 auto',
  padding: '16px 16px 96px',
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
}

const formStackStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
  minWidth: 0,
}

const loadingPanelStyle: React.CSSProperties = {
  padding: 32,
  maxWidth: 600,
  margin: '40px auto',
  textAlign: 'center',
  color: 'var(--text-secondary)',
}
