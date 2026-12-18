'use client'

// src/app/organizador/nuevo/TournamentDraftEditor.tsx
//
// Componente raíz de «Nuevo torneo», en tres pasos (diseño v4): Lo básico, Cancha y Cómo se juega. Solo cablea:
// - Ciclo de vida del borrador (`useDraftSession`): arranque directo, otras formas de empezar, carga, reset.
// - Acciones sobre el borrador (`useDraftActions`): cambios manuales, IA, crear torneo.
// - Encabezado / barra de pasos / el paso actual (+ errores) / pie / vista previa.
// - Pasos (`pasos/pasos.ts`): abre siempre en el 1; la barra salta a cualquiera. Al llegar al paso «Cancha» sin cancha, se
//   propone la de su último torneo (`canchaHabitualId`, píldora «sugerido»). No antes: escribirla al abrir ensuciaba
//   el borrador en blanco (`borradorSinTocar`), que se reutiliza y no se lista.
// - «Evento de dos formatos» (`evento`): el aviso del paso arriba; los hooks llevan el evento a la URL y al crear.
//
// La lógica vive en `hooks/`, la vista en `components/`, los datos en
// `@/lib/data/tournament-drafts` y el estado en `@/lib/draft/store`.

import { useCallback, useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronDown, ChevronLeft } from 'lucide-react'
import { useDraftStore, type CollaboratorInfo } from '@/lib/draft/store'
import { pageStyle } from './styles'
import type { CourseOption, DraftSummary, TournamentSummary } from './types'
import { MAS_OPCIONES_KEYS, SECTION_KEYS, hayErrorEn, seccionDeMasOpciones } from './section-keys'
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
import { DescripcionYPortadaSection } from './sections/DescripcionYPortadaSection'
import { ComoJueganSection, HcpDeJuegoSection } from './sections/ComoJueganSection'
import { EquiposSection } from './sections/EquiposSection'
import { MatchPlaySection } from './sections/MatchPlaySection'
import { StablefordSection } from './sections/StablefordSection'
import { CategoriasSection } from './sections/CategoriasSection'
import { TeesSection } from './sections/TeesSection'
import { InscripcionSection } from './sections/InscripcionSection'
import { PremiosSection } from './sections/PremiosSection'
import { AdminsSection, type Collaborator as AdminCollaborator } from './sections/AdminsSection'
import { BarraDePasos } from './pasos/BarraDePasos'
import { HojaVerEjemplo } from './pasos/HojaVerEjemplo'
import { VariantesIndividuales } from './pasos/VariantesDelFormato'
import { formatoConJuegan, PUNTOS_STABLEFORD_VISIBLES, sonPuntosOficiales } from './pasos/variantes'
import { isTeamFormat } from '@/golf/formats'
import { PasoBasico } from './pasos/PasoBasico'
import { PasoCancha } from './pasos/PasoCancha'
import { pasoAnterior, pasoPorClave, pasoSiguiente, rondasConCanchaPropuesta, type ClaveDePaso } from './pasos/pasos'
import { useBloqueosDelBorrador } from './hooks/useBloqueosDelBorrador'
import { irAlCampo } from './DraftFooter'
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
  /** La cancha de su último torneo: se propone al llegar al paso «Cancha» si no eligió otra. */
  canchaHabitualId?: string | null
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
  canchaHabitualId = null,
}: TournamentDraftEditorProps) {
  const router = useRouter()
  const session = useDraftSession(initialDraftId, evento, arranque)
  const { applyChangeManual, applyAssistantConfig, createTournament, discardUnsaved } = useDraftActions(evento)
  const errors = useDraftErrors()
  const [previewOpen, setPreviewOpen] = useState(false)
  const [paso, setPaso] = useState<ClaveDePaso>('basico')
  // La cancha que propuso la app; mientras siga puesta, lleva la píldora «sugerido».
  const [canchaPropuesta, setCanchaPropuesta] = useState<string | null>(null)
  // A dónde llevar el cursor apenas se pinte el paso nuevo (lo que falta ahí).
  const [campoPendiente, setCampoPendiente] = useState<string | null>(null)
  const [masAbierto, setMasAbierto] = useState(false)
  // «Ver ejemplo» (paso 3): la hoja con el leaderboard real y datos de ejemplo. Y «Puntos por hoyo: Propios» elegido
  // con la tabla aún oficial (no hay nada que guardar todavía; apagado mientras `PUNTOS_STABLEFORD_VISIBLES`).
  const [hojaDeEjemplo, setHojaDeEjemplo] = useState(false)
  const [puntosPropiosElegidos, setPuntosPropiosElegidos] = useState(false)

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
  const { bloqueos, listo } = useBloqueosDelBorrador(config, courses)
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

  const irAPaso = useCallback((destino: ClaveDePaso, campo: string | null = null) => {
    // Saltar del 1 al 3 por la barra no deja una cancha puesta sin que nadie la mire: se propone al llegar a «Cancha».
    const propuesta = rondasConCanchaPropuesta(destino, useDraftStore.getState().displayConfig?.rounds, canchaHabitualId)
    if (propuesta && canchaHabitualId) {
      applyChangeManual({ rounds: propuesta })
      setCanchaPropuesta(canchaHabitualId)
    }
    setPaso(destino)
    // Lo que se corrige en «Más opciones» está plegado: se abre antes de llevar el cursor ahí.
    if (seccionDeMasOpciones(campo)) setMasAbierto(true)
    setCampoPendiente(campo)
    window.scrollTo({ top: 0 })
  }, [canchaHabitualId, applyChangeManual])
  useEffect(() => {
    if (!campoPendiente) return
    irAlCampo(campoPendiente)
    setCampoPendiente(null)
  }, [campoPendiente, paso])

  // «Más opciones» se abre solo si algo de adentro tiene un error o bloquea «Crear torneo» (equipos de un scramble,
  // puntos del stableford…): el pie lo nombra y escondido no se podría corregir. Se abre y QUEDA abierto: completar el
  // último dato quita el bloqueo, y cerrarlo ahí mismo lo plegaba bajo el dedo (revisión del PR 4).
  const errorEnMasOpciones = hayErrorEn(errors, MAS_OPCIONES_KEYS) || bloqueos.some((b) => !!seccionDeMasOpciones(b.field))
  useEffect(() => {
    if (errorEnMasOpciones) setMasAbierto(true)
  }, [errorEnMasOpciones])

  const verEjemplo = useCallback(() => setHojaDeEjemplo(true), [])
  const cerrarEjemplo = useCallback(() => setHojaDeEjemplo(false), [])
  // «Por categorías»: las categorías se nombran en «Más opciones → Categorías»; se abre y se lleva el cursor ahí.
  const verCategorias = useCallback(() => {
    setMasAbierto(true)
    setCampoPendiente('categories')
  }, [])
  const puntosPropios = puntosPropiosElegidos || !sonPuntosOficiales(config?.stableford_config?.points_table)
  // La tabla de puntos del Stableford se apaga junto con «Puntos por hoyo» (`PUNTOS_STABLEFORD_VISIBLES`): el motor
  // siempre cuenta con la oficial. Vuelve a verse si el borrador ya trae otra tabla o un error ahí, para poder verlo
  // y corregirlo (si no, el pie nombraría un campo escondido).
  const tablaStablefordVisible = PUNTOS_STABLEFORD_VISIBLES || !sonPuntosOficiales(config?.stableford_config?.points_table)
    || hayErrorEn(errors, SECTION_KEYS.stableford) || bloqueos.some((b) => b.field === 'stableford_config')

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
  const siguiente = pasoSiguiente(paso)
  const anterior = pasoAnterior(paso)

  return (
    <div style={{ ...pageStyle, display: 'flex', flexDirection: 'column' }}>
      <DraftEditorStyles />

      <div className="draft-editor-page" style={pageInnerStyle}>
        <DraftHeader
          draftId={draftId}
          evento={evento}
          syncStatus={syncStatus}
          pendingCount={pendingChanges.length}
          collaborators={collaborators}
          statusMessage={errors.summary}
          unsavedCount={errors.count}
          onDiscardUnsaved={discardUnsaved}
          volverAlPaso={anterior ? { titulo: pasoPorClave(anterior).titulo, onVolver: () => irAPaso(anterior) } : null}
        />

        {evento && <AvisoDelEvento evento={evento} onSalir={evento.paso === 'primero' ? sacarBorradorDelEvento : undefined} conBorrador />}

        <BarraDePasos actual={paso} onIr={(p) => irAPaso(p)} />

        <DraftFieldErrorsContext.Provider value={errors.byPath}>
        <div className="draft-editor-form" style={{ ...formStackStyle, flex: 1 }}>
          {paso === 'basico' && (
            <>
              <PasoBasico config={config} applyChange={applyChangeManual} />
              <FieldErrors keys={SECTION_KEYS.basico} sectionMessages={sectionMessages} />
            </>
          )}

          {paso === 'cancha' && (
            <>
              <PasoCancha
                config={config}
                applyChange={applyChangeManual}
                courses={courses}
                sugerida={!!canchaPropuesta && config.rounds[0]?.course_id === canchaPropuesta}
              />
              <FieldErrors keys={SECTION_KEYS.rondas} sectionMessages={sectionMessages} />
            </>
          )}

          {paso === 'como' && (
            <>
              <ComoJueganSection
                config={configParaElegirModo}
                applyChange={applyChangeManual}
                hcpDeJuegoAparte
                onVerEjemploEnHandicap={isTeamFormat(config.format) ? verEjemplo : undefined}
              >
                {/* Las variantes del formato elegido; cada una con «Ver ejemplo» junto a su pregunta. */}
                <MatchPlaySection config={config} applyChange={applyChangeManual} variante="juegan" onVerEjemplo={verEjemplo} />
                {formatoConJuegan(config.format) && (
                  <VariantesIndividuales
                    config={config}
                    applyChange={applyChangeManual}
                    puntosPropios={puntosPropios}
                    onPuntosPropios={setPuntosPropiosElegidos}
                    onVerEjemplo={verEjemplo}
                    onVerCategorias={verCategorias}
                  />
                )}
              </ComoJueganSection>
              <HojaVerEjemplo
                abierta={hojaDeEjemplo}
                onCerrar={cerrarEjemplo}
                config={configParaElegirModo}
                puntosPropios={puntosPropios}
              />
              <FieldErrors keys={SECTION_KEYS.comoJuegan} sectionMessages={sectionMessages} />

              <details
                style={masOpcionesStyle}
                open={masAbierto}
                onToggle={(e) => setMasAbierto((e.currentTarget as HTMLDetailsElement).open)}
              >
                <summary className="mas-opciones-resumen" style={masOpcionesResumenStyle}>
                  Más opciones
                  <ChevronDown size={20} strokeWidth={2} aria-hidden="true" className="mas-opciones-chevron" />
                </summary>
                <div style={formStackStyle}>
                  <div id="mas-hcp-de-juego" style={cajaDeSeccionStyle}>
                    <HcpDeJuegoSection config={configParaElegirModo} applyChange={applyChangeManual} />
                  </div>
                  <div id="mas-equipos" style={cajaDeSeccionStyle}>
                    <EquiposSection config={config} applyChange={applyChangeManual} />
                    <FieldErrors keys={SECTION_KEYS.equipos} sectionMessages={sectionMessages} />
                  </div>
                  <div id="mas-match-play" style={cajaDeSeccionStyle}>
                    <MatchPlaySection config={config} applyChange={applyChangeManual} variante="llaves" />
                    <FieldErrors keys={SECTION_KEYS.matchPlay} sectionMessages={sectionMessages} />
                  </div>
                  {tablaStablefordVisible && (
                    <div id="mas-stableford" style={cajaDeSeccionStyle}>
                      <StablefordSection config={config} applyChange={applyChangeManual} />
                      <FieldErrors keys={SECTION_KEYS.stableford} sectionMessages={sectionMessages} />
                    </div>
                  )}
                  <div id="mas-categorias" style={cajaDeSeccionStyle}>
                    <CategoriasSection config={config} applyChange={applyChangeManual} />
                    <FieldErrors keys={SECTION_KEYS.categorias} sectionMessages={sectionMessages} />
                  </div>
                  <TeesSection config={config} applyChange={applyChangeManual} />
                  <div id="mas-inscripcion" style={cajaDeSeccionStyle}>
                    {/* En un evento inscribe el comité («Agregar jugador»): modo, código, plazo y cupo no aplican. Si algo
                        de inscripción quedó con error, la sección vuelve para poder corregirlo. */}
                    {(!evento || hayErrorEn(errors, SECTION_KEYS.inscripcion)) && (
                      <InscripcionSection config={config} applyChange={applyChangeManual} />
                    )}
                    <FieldErrors keys={SECTION_KEYS.inscripcion} sectionMessages={sectionMessages} />
                  </div>
                  <div id="mas-premios" style={cajaDeSeccionStyle}>
                    <PremiosSection config={config} applyChange={applyChangeManual} />
                    <FieldErrors keys={SECTION_KEYS.premios} sectionMessages={sectionMessages} />
                  </div>
                  <div id="mas-portada" style={cajaDeSeccionStyle}>
                    <DescripcionYPortadaSection config={config} applyChange={applyChangeManual} draftId={draftId} />
                    <FieldErrors keys={SECTION_KEYS.portada} sectionMessages={sectionMessages} />
                  </div>
                  <div id="mas-admins" style={cajaDeSeccionStyle}>
                    <AdminsSection
                      config={config}
                      applyChange={applyChangeManual}
                      collaborators={adminCollaborators}
                      draftId={draftId}
                    />
                    <FieldErrors keys={SECTION_KEYS.admins} sectionMessages={sectionMessages} />
                  </div>
                </div>
              </details>

              {/* Al final y cerrado: es una ayuda opcional, no el primer paso (Juanjo 16-dic). */}
              <AssistantHero draftId={draftId} onChangeApplied={applyAssistantConfig} plegado />
            </>
          )}

          <DraftFooter
            paso={paso}
            bloqueos={bloqueos}
            listo={listo}
            onSiguiente={() => { if (siguiente) irAPaso(siguiente, null) }}
            onIrAPaso={irAPaso}
            onPreview={handlePreview}
            onCreate={createTournament}
            copiar={ofreceOtrasFormas ? {
              // Fuera de un evento abre todas las formas de empezar (plantilla, repetir, borrador, evento de dos torneos).
              texto: evento ? 'Usar un borrador o partir en blanco' : 'Otras formas de empezar',
              onCopiar: session.verOtrasFormas,
            } : null}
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
  // El pie va pegado abajo aunque el paso sea corto (diseño v4): la página crece hasta el alto que le deja el layout
  // (flex, sin 100dvh: con las barras, una página corta medida por la pantalla entera se desborda).
  flex: '1 0 auto',
  width: '100%',
  boxSizing: 'border-box',
  padding: '16px 16px 0',
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
}

const masOpcionesStyle: React.CSSProperties = { borderTop: '1px solid var(--border-md)', paddingTop: 4 }

const masOpcionesResumenStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  listStyle: 'none',
  minHeight: 48,
  fontSize: 16,
  fontWeight: 600,
  color: 'var(--brand-on-bg)',
  cursor: 'pointer',
}

/**
 * La caja de cada sección de «Más opciones»: solo pone el id adonde lleva el pie («Falta»). `contents`: no dibuja caja,
 * así la separación del formulario queda igual y una sección que no aplica (null) no deja un hueco.
 */
const cajaDeSeccionStyle: React.CSSProperties = { display: 'contents' }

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
