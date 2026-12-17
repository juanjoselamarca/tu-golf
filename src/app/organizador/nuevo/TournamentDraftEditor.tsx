'use client'

// src/app/organizador/nuevo/TournamentDraftEditor.tsx
//
// Componente raíz del editor de torneos. Solo cablea:
// - Ciclo de vida del borrador (`useDraftSession`): arranque directo, otras formas de empezar, carga, reset.
// - Acciones sobre el borrador (`useDraftActions`): cambios manuales, IA, crear torneo.
// - Header / hero IA / secciones (+ errores por sección) / footer / preview modal.
// - «Evento de dos formatos» (`evento`): el aviso del paso arriba; los hooks llevan el evento a la URL y al crear.
//
// La lógica vive en `hooks/`, la vista en `components/`, los datos en
// `@/lib/data/tournament-drafts` y el estado en `@/lib/draft/store`.

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronLeft } from 'lucide-react'
import { useDraftStore, type CollaboratorInfo } from '@/lib/draft/store'
import { pageStyle } from './styles'
import type { CourseOption, DraftSummary, TournamentSummary } from './types'
import { SECTION_KEYS, hayErrorEn } from './section-keys'
import { guardarLoEscrito, useDraftSession } from './hooks/useDraftSession'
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
import { OtrasFormasDeEmpezar } from './components/OtrasFormasDeEmpezar'
import { borradorSinTocar } from '@/lib/draft/borrador-sin-tocar'
import { modoSinElegir } from '@/golf/tournament-modo'
import type { ScoringMode } from '@/lib/draft/types'
import type { Arranque } from './arranque'
import { AvisoDelEvento } from './components/EventoNuevo'
import { rutaDelPrimerTorneo, rutaDelSegundoTorneo, type EventoNuevo } from './evento-nuevo'
import { olvidarEventoDelBorrador, rutaDelBorrador, rutaDelBorradorEnSuEvento } from './evento-del-borrador'

export type { CourseOption, DraftSummary, TournamentSummary } from './types'

export interface TournamentDraftEditorProps {
  userId: string
  courses: CourseOption[]
  existingDrafts: DraftSummary[]
  recentTournaments: TournamentSummary[]
  /** Torneos suyos que pueden ser el torneo 1 de un evento nuevo. */
  libresParaEvento?: TournamentSummary[]
  initialDraftId?: string
  /** Sin borrador en la URL: cómo parte solo (lo arma la página). */
  arranque?: Arranque | null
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
  libresParaEvento = [],
  initialDraftId,
  arranque = null,
  evento = null,
}: TournamentDraftEditorProps) {
  const router = useRouter()
  const session = useDraftSession(initialDraftId, evento, arranque)
  const { applyChangeManual, applyAssistantConfig, createTournament, discardUnsaved } = useDraftActions(evento)
  const errors = useDraftErrors()
  const [previewOpen, setPreviewOpen] = useState(false)

  const draftId = useDraftStore((s) => s.draftId)
  // Las secciones editan lo que el organizador ve: config válida + lo que
  // todavía no pasa el schema (queda en pantalla con su error, no se guarda).
  const config = useDraftStore((s) => s.displayConfig)
  const collaborators = useDraftStore((s) => s.collaborators)
  // Recién abierto desde cero se ofrecen las otras formas de empezar; siguen ahí aunque ya haya escrito algo.
  const [partioSolo] = useState(arranque?.tipo === 'cero' || arranque?.tipo === 'junto')
  const otrosBorradores = existingDrafts.filter((d) => d.id !== draftId)
  // En el torneo 1 de un evento, la única otra forma es seguir un borrador: sin ninguno, no se ofrece.
  const ofreceOtrasFormas = evento
    ? partioSolo && (evento.paso === 'segundo' || otrosBorradores.length > 0)
    : partioSolo || borradorSinTocar(config)
  // Lo primero que falta es el nombre: el cursor ya está ahí.
  const editorListo = !session.showStartModal && !session.loading && !!draftId
  useEffect(() => {
    if (!editorListo || useDraftStore.getState().displayConfig?.name) return
    document.getElementById('t-name')?.focus({ preventScroll: true })
  }, [editorListo])
  const syncStatus = useDraftStore((s) => s.syncStatus)
  const pendingChanges = useDraftStore((s) => s.pendingChanges)

  // Con `slugDelPrimero` (un torneo que ya creó) el evento salta directo al segundo: así se arma un evento con un
  // torneo existente, sin vincular a mano después (Juanjo 9-dic: «se crea, se separan y después se vinculan»).
  // Mientras entra al evento, el menú queda bloqueado: un «Empezar desde cero» tocado antes de que llegue la página
  // del evento creaba el borrador suelto (visto en la prueba local del 10-dic).
  const [entrandoAlEvento, entrarAlEvento] = useTransition()
  // Lo que ya escribió entra con él al evento; en blanco, el evento abre el suyo.
  const [guardandoAntes, setGuardandoAntes] = useState(false)
  const empezarEvento = useCallback(
    async (nombre: string, slugDelPrimero?: string) => {
      const { draftId: abierto, displayConfig } = useDraftStore.getState()
      let ruta = slugDelPrimero ? rutaDelSegundoTorneo(nombre, slugDelPrimero) : rutaDelPrimerTorneo(nombre)
      if (abierto && displayConfig && !borradorSinTocar(displayConfig)) {
        setGuardandoAntes(true)
        await guardarLoEscrito()
        setGuardandoAntes(false)
        ruta = rutaDelBorradorEnSuEvento(abierto, { nombre, eventoCon: slugDelPrimero })
      }
      entrarAlEvento(() => router.replace(ruta))
    },
    [router],
  )
  const yendoAlEvento = guardandoAntes || entrandoAlEvento
  // Dejar el evento solo antes de crear nada (paso 1): con el primero ya creado, salir lo dejaba suelto y obligaba a
  // vincular a mano. En el paso 2 no hay salida: si se va igual, «Usar uno que ya creaste» lo retoma.
  const salirDelEvento = useCallback(() => {
    // El borrador abierto deja de ser del evento: retomarlo después no lo devuelve a él.
    olvidarEventoDelBorrador(useDraftStore.getState().draftId)
    router.replace('/organizador/nuevo')
  }, [router])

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
      <div style={pageStyle}>
      {session.volverAlBorrador && (
        <div style={volverFilaStyle}>
          <button type="button" style={volverStyle} onClick={session.volverAlBorrador}>
            <ChevronLeft size={18} aria-hidden="true" />
            Volver al torneo
          </button>
        </div>
      )}
      <StartModal
        recentTournaments={recentTournaments}
        existingDrafts={otrosBorradores}
        onStartFromScratch={session.startFromScratch}
        onStartFromTemplate={session.startFromTemplate}
        onDuplicateFromTournament={session.duplicateFromTournament}
        onResumeDraft={session.resumeDraft}
        creating={session.creating}
        errorMsg={session.loadError}
        evento={evento}
        onEmpezarEvento={empezarEvento}
        entrandoAlEvento={yendoAlEvento}
        libresParaEvento={libresParaEvento}
        // Con el torneo 2 ya abierto así, volver a él es «Volver al torneo».
        onEmpezarJuntoAlPrimero={session.volverAlBorrador ? undefined : session.startJuntoAlPrimero}
        onSalirDelEvento={evento?.paso === 'primero' ? salirDelEvento : undefined}
      />
      </div>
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
  // Sin elegir, ni Gross ni Neto salen marcados (la config guarda un Gross que nadie eligió).
  const configParaElegirModo = modoSinElegir(config) ? { ...config, modo: undefined as unknown as ScoringMode } : config
  const otrasFormas = ofreceOtrasFormas && (
    <OtrasFormasDeEmpezar
      onVerOtras={session.verOtrasFormas}
      onEmpezarEvento={evento ? undefined : empezarEvento}
      entrandoAlEvento={yendoAlEvento}
      libresParaEvento={libresParaEvento}
    />
  )

  return (
    <div style={pageStyle}>
      <DraftEditorStyles />

      <div className="draft-editor-page" style={pageInnerStyle}>
        {evento && <AvisoDelEvento evento={evento} onSalir={evento.paso === 'primero' ? sacarBorradorDelEvento : undefined} conBorrador />}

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

        {!evento && otrasFormas}

        {/* Secciones del formulario — fuente de verdad editable manualmente.
            Debajo de cada una, los errores de las keys que edita. */}
        <DraftFieldErrorsContext.Provider value={errors.byPath}>
        <div className="draft-editor-form" style={formStackStyle}>
          <QueTorneoSection config={config} applyChange={applyChangeManual} courses={courses} draftId={draftId} />
          <FieldErrors keys={SECTION_KEYS.queTorneo} sectionMessages={sectionMessages} />
          {/* Qué torneo → dónde → cómo juegan: el orden en que se arma un torneo de verdad. */}
          <RondasSection config={config} applyChange={applyChangeManual} courses={courses} />
          <FieldErrors keys={SECTION_KEYS.rondas} sectionMessages={sectionMessages} />
          <ComoJueganSection config={configParaElegirModo} applyChange={applyChangeManual} />
          <FieldErrors keys={SECTION_KEYS.comoJuegan} sectionMessages={sectionMessages} />
          <EquiposSection config={config} applyChange={applyChangeManual} />
          <FieldErrors keys={SECTION_KEYS.equipos} sectionMessages={sectionMessages} />
          <MatchPlaySection config={config} applyChange={applyChangeManual} />
          <FieldErrors keys={SECTION_KEYS.matchPlay} sectionMessages={sectionMessages} />
          <StablefordSection config={config} applyChange={applyChangeManual} />
          <FieldErrors keys={SECTION_KEYS.stableford} sectionMessages={sectionMessages} />
          <CategoriasSection config={config} applyChange={applyChangeManual} />
          <FieldErrors keys={SECTION_KEYS.categorias} sectionMessages={sectionMessages} />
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

          {/* En un evento va al final: arriba, con el aviso del evento, el nombre quedaba tapado por el pie. */}
          {evento && otrasFormas}

          {/* Al final y cerrado: es una ayuda opcional, no el primer paso (Juanjo 16-dic). */}
          <AssistantHero draftId={draftId} onChangeApplied={applyAssistantConfig} plegado />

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

const volverFilaStyle: React.CSSProperties = { maxWidth: 560, margin: '0 auto', padding: '12px 16px 0' }

const volverStyle: React.CSSProperties = {
  appearance: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  minHeight: 44,
  padding: 0,
  border: 'none',
  background: 'transparent',
  color: 'var(--brand-on-bg)',
  fontFamily: 'inherit',
  fontSize: 14,
  fontWeight: 600,
  cursor: 'pointer',
}

const loadingPanelStyle: React.CSSProperties = {
  padding: 32,
  maxWidth: 600,
  margin: '40px auto',
  textAlign: 'center',
  color: 'var(--text-secondary)',
}
