'use client'

// «Editar torneo»: se llega desde el resumen de Preparar y se vuelve ahí. Usa los MISMOS tres pasos que crear (diseño
// v4: Lo básico, Cancha, Cómo se juega; PR 11b) a través del adaptador `config-de-la-edicion.ts`. Lo que se puede
// cambiar se cambia; lo que no, se muestra fijo con el motivo, nunca como un botón apagado sin explicación (reporte de
// Juanjo, 10-dic). Con inscritos, un cambio que los afecta abre la hoja de la pantalla 13 antes de guardar.

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { Check } from 'lucide-react'
import { formatLabel, nombreDelModo } from '@/golf/core/rules'
import { isMatchPlayFormat } from '@/golf/formats'
import { primeraSalidaDelTorneo } from '@/golf/torneo/salidas'
import { ANCLA_HCP_DE_JUEGO, rutaPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'
import { ladoDeLaCategoria, ladosDeLaCopa } from '@/lib/data/tournaments/copa'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import { BarraDePasos, idDePestana, idDelPanel } from '@/app/organizador/nuevo/pasos/BarraDePasos'
import { PASOS } from '@/app/organizador/nuevo/pasos/pasos'
import { PasoBasico } from '@/app/organizador/nuevo/pasos/PasoBasico'
import { PasoCancha } from '@/app/organizador/nuevo/pasos/PasoCancha'
import { FORMATOS_DEL_TORNEO } from '@/app/organizador/nuevo/pasos/formatos'
import { DesempateSection, nombreDelDesempate, TITULO_SI_HAY_EMPATE } from '@/app/organizador/nuevo/sections/DesempateSection'
import { ComoJueganSection, HcpDeJuegoSection } from '@/app/organizador/nuevo/sections/ComoJueganSection'
import { PuntosPorHoyo } from '@/app/organizador/nuevo/pasos/VariantesDelFormato'
import { resumenDePuntos } from '@/app/organizador/nuevo/pasos/variantes'
import { DraftEditorStyles } from '@/app/organizador/nuevo/components/DraftEditorStyles'
import { DraftFieldErrorsContext, InlineFieldError, fieldErrorState } from '@/app/organizador/nuevo/components/InlineFieldError'
import type { CourseOption } from '@/app/organizador/nuevo/types'
import {
  botonDeOroStyle, campoGrandeStyle, etiquetaPasoStyle, grupoPasoStyle, tituloDeGrupoStyle,
} from '@/app/organizador/nuevo/pasos/estilos'
import { CAMPO, rutaDeRegreso, useEditarTorneo, type TorneoParaEditar } from './hooks/useEditarTorneo'
import { HojaDeCambios } from './HojaDeCambios'
import { VistaPreviaDeLaPortada, canchaDeLaOpcion } from '@/components/tournament-draft/VistaPreviaDeLaPortada'
import { esPortadaMostrable } from '@/lib/eventos/galeria-de-portada'

interface Props { tournament: TorneoParaEditar; courses: CourseOption[] }

const nota: CSSProperties = { fontSize: 14, color: 'var(--text-2)', margin: '6px 0 0', lineHeight: 1.4 }

const enlace: CSSProperties = { color: 'var(--brand-on-bg)', textDecoration: 'underline', textUnderlineOffset: 3, display: 'inline-flex', alignItems: 'center', minHeight: 44 }

/** Un dato que no se edita acá: etiqueta a la izquierda, valor a la derecha (como el resumen de Preparar). */
function FilaFija({ titulo, children, motivo, salida }: { titulo: string; children: ReactNode; motivo?: string | null; salida?: ReactNode }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 32 }}>
        <span style={{ color: 'var(--text-2)', fontSize: 15, flexShrink: 0 }}>{titulo}</span>
        <span style={{ flex: 1, textAlign: 'right', fontWeight: 600, fontSize: 16, color: 'var(--text)', overflowWrap: 'anywhere' }}>{children}</span>
      </div>
      {motivo && <p style={nota}>{motivo}</p>}
      {motivo && salida}
    </div>
  )
}

/** «Volver a borrador» vive al final de la pestaña Cierre del panel (`AccionesDeGestion`): se lleva ahí. */
function IrAVolverABorrador({ slug }: { slug: string }) {
  return <Link href={rutaPanelDelTorneo(slug, 'cierre')} style={{ ...enlace, fontSize: 15 }}>Volver a borrador (en Cierre)</Link>
}

const centrado: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', boxSizing: 'border-box' }
const contornoStyle: CSSProperties = {
  ...centrado, minHeight: 52, borderRadius: 12, border: '1px solid var(--border-md)', color: 'var(--text)', fontSize: 16, fontWeight: 600,
}
// «Cambios guardados»: tono neutro (no es una advertencia); el check en oro de texto (`--brand-on-bg`, AA).
const guardadoStyle: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 10, borderRadius: 12, padding: '12px 14px', fontSize: 15,
  background: 'var(--surface-soft)', border: '1px solid var(--surface-border)', color: 'var(--text)',
}

function Aviso({ tono, children }: { tono: 'error' | 'aviso'; children: ReactNode }) {
  const error = tono === 'error'
  return (
    <div role={error ? 'alert' : 'status'} style={{
      borderRadius: 12, padding: '12px 14px', fontSize: 15, lineHeight: 1.45,
      background: error ? 'var(--error-bg)' : 'var(--status-warn-bg)',
      border: `1px solid ${error ? 'var(--error-border)' : 'var(--status-warn-border)'}`,
      color: error ? 'var(--error-fg)' : 'var(--text)',
    }}>{children}</div>
  )
}

export default function EditTorneoForm({ tournament, courses }: Props) {
  const e = useEditarTorneo(tournament, courses)
  const { setPaso } = e
  // Guardó y se queda (aviso de tees o «Avisar por WhatsApp»): el aviso está al final del formulario; se trae a la vista.
  const trasGuardar = useRef<HTMLDivElement>(null)
  useEffect(() => { if (e.guardado) trasGuardar.current?.scrollIntoView?.({ block: 'center' }) }, [e.guardado])
  // La fila «Hándicap de juego» del panel llega con su ancla (`rutaEditarTorneo(slug, ANCLA_HCP_DE_JUEGO)`): abre el
  // paso 3 y baja hasta el selector.
  const [alHcp, setAlHcp] = useState(false)
  useEffect(() => {
    if (window.location.hash === `#${ANCLA_HCP_DE_JUEGO}`) { setPaso('como'); setAlHcp(true) }
  }, [setPaso])
  useEffect(() => {
    if (alHcp && e.paso === 'como') document.getElementById(ANCLA_HCP_DE_JUEGO)?.scrollIntoView?.({ block: 'start' })
  }, [alHcp, e.paso])
  const lados = isMatchPlayFormat(tournament.format) ? ladosDeLaCopa(tournament.categorias) : null
  const regreso = rutaDeRegreso(tournament.slug)
  const inscritos = rutaPanelDelTorneo(tournament.slug, 'inscritos')
  // «Vuelve a borrador» solo tiene sentido con la inscripción abierta y sin golpes; en juego no hay vuelta. Va una sola
  // vez, en el Formato (la primera fila fija): repetirlo bajo Modalidad y Hoyos era ruido.
  // Con tarjetas armadas volver a borrador no destraba nada: no se ofrece.
  const salidaABorrador = tournament.status === 'open' && !e.hasScores && !e.motivoTarjetas ? <IrAVolverABorrador slug={tournament.slug} /> : null
  // Tarjetas armadas: el motivo va una vez, arriba; las filas fijas no lo repiten.
  const enLaFila = (motivo: string | null) => (motivo === e.motivoTarjetas ? null : motivo)
  const varias = (tournament.total_rounds ?? 1) > 1
  const etiquetaTees = tournament.tees_etiqueta ? tournament.tees_etiqueta.charAt(0).toUpperCase() + tournament.tees_etiqueta.slice(1) : null
  // Los formatos de crear (mismo nombre y misma línea), solo los que se pueden elegir al editar.
  const formatos = FORMATOS_DEL_TORNEO.filter((f) => e.formatos.some((x) => x.value === f.value))
  const errorEquipos = e.errores[CAMPO.equipos] ?? null
  const estadoErrorEquipos = fieldErrorState(e.errores, CAMPO.equipos)
  const estadoErrorFoto = fieldErrorState(e.errores, CAMPO.foto)
  // La cancha guardada puede no estar en el catálogo de crear (una ficha dada de baja después): se suma con su nombre
  // para que la tarjeta del paso la muestre, nunca en blanco.
  const guardada = tournament.courses
  const opcionesDeCancha = !guardada || courses.some((c) => c.id === guardada.id)
    ? courses
    : [...courses, { id: guardada.id, nombre: guardada.nombre, fedegolfClubId: guardada.fedegolf_club_id ?? null, activa: false }]

  const filaTee = (
    <FilaFija titulo="Tee">
      {/* `tournaments.tees` (modo de asignación del wizard o un color), en las palabras de la hoja de salida. */}
      <Link href={inscritos} style={enlace}>
        {etiquetaTees ? `${etiquetaTees}, en Inscritos` : 'En Inscritos'}
      </Link>
    </FilaFija>
  )
  const hoyosFijos = <FilaFija titulo="Hoyos" motivo={enLaFila(e.motivoHoyosFijos)}>{e.opcionHoyos.label}</FilaFija>

  return (
    <div style={{ background: 'var(--bg)', flex: '1 0 auto' }}>
      {/* Los mismos estilos de campo que crear: borde que llega a 3:1 y foco visible en oro (revisión Fable 11b). */}
      <DraftEditorStyles />
      <div className="draft-editor-page" style={{ maxWidth: 600, margin: '0 auto', padding: '12px 16px 32px' }}>
        <Link href={regreso} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, color: 'var(--text-2)', fontSize: 15, textDecoration: 'none' }}>
          <span aria-hidden="true" style={{ fontSize: 18 }}>←</span> Preparar
        </Link>
        <h1 style={{ fontFamily: 'var(--font-playfair), "Playfair Display", serif', fontSize: 30, lineHeight: 1.15, color: 'var(--text)', margin: '4px 0 4px' }}>
          Editar torneo
        </h1>
        <p style={{ color: 'var(--text-2)', fontSize: 15, margin: '0 0 16px' }}>{tournament.name}</p>

        {/* Sin <form>, como crear: Enter en «Buscar cancha» o en cualquier campo no guarda el torneo (revisión Fable 11b).
            La fecha guardada puede quedar fuera de los límites del calendario (un torneo de ayer): la valida
            `errorDeLaFechaDeInicio`, igual que el servidor. */}
        <div className="draft-editor-form" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {e.motivoTarjetas && <Aviso tono="aviso">{e.motivoTarjetas}</Aviso>}
          <BarraDePasos actual={e.paso} onIr={setPaso} etiqueta="Pasos para editar el torneo" modo="pestanas" pasosConError={e.pasosConError} />

          <DraftFieldErrorsContext.Provider value={e.errores}>
            {/* El paso activo en su panel; los otros dos, vacíos y ocultos, para que cada pestaña apunte a un panel. El
                primer capítulo del paso va directo en el panel (sin filete bajo las pestañas, regla de DraftEditorStyles). */}
            {PASOS.filter((p) => p.clave !== e.paso).map((p) => (
              <div key={p.clave} role="tabpanel" id={idDelPanel(p.clave)} aria-labelledby={idDePestana(p.clave)} hidden />
            ))}
            <div role="tabpanel" id={idDelPanel(e.paso)} aria-labelledby={idDePestana(e.paso)} style={grupoPasoStyle}>
            {e.paso === 'basico' && (
              <PasoBasico
                config={e.config}
                applyChange={e.applyChange}
                notaDeLaFecha={varias ? 'Las fechas de las otras rondas no se mueven.' : null}
                primeraSalidaFija={e.primeraSalidaFija
                  ? <FilaFija titulo="Primera salida" motivo={e.motivoPrimeraSalidaFija}>{primeraSalidaDelTorneo(tournament.first_tee_time)}</FilaFija>
                  : undefined}
              />
            )}

            {e.paso === 'cancha' && (e.canchaBloqueada ? (
              <>
                <FilaFija titulo="Cancha" motivo={enLaFila(e.motivoCanchaFija)}>{tournament.courses?.nombre ?? 'Sin cancha'}</FilaFija>
                {hoyosFijos}
                {filaTee}
              </>
            ) : (
              <PasoCancha
                config={e.config}
                applyChange={e.applyChange}
                courses={opcionesDeCancha}
                sugerida={false}
                edicion={{ hoyosFijos: e.estructuraBloqueada ? hoyosFijos : null, tee: filaTee }}
              />
            ))}

            {e.paso === 'como' && (
              <>
                <ComoJueganSection
                  config={e.config}
                  applyChange={e.applyChange}
                  hcpDeJuegoAparte
                  formatos={formatos}
                  conservaNeto={e.conservaNeto}
                  formatoFijo={e.motivoFormatoFijo
                    ? <FilaFija titulo="Formato" motivo={enLaFila(e.motivoFormatoFijo)} salida={salidaABorrador}>{formatLabel(e.format)}</FilaFija>
                    : undefined}
                  modoFijo={e.motivoModalidadFija
                    ? <FilaFija titulo="Hándicap" motivo={enLaFila(e.motivoModalidadFija)}>{nombreDelModo(e.modo)}</FilaFija>
                    : undefined}
                >
                  {e.format === 'stableford' && (e.estructuraBloqueada ? (
                    <FilaFija titulo="Puntos por hoyo" motivo={enLaFila(e.motivoFormatoFijo)}>{resumenDePuntos(e.tablaGuardada)}</FilaFija>
                  ) : (
                    <>
                      <PuntosPorHoyo config={e.config} applyChange={e.applyChange} puntosPropios={e.puntosPropios} onPuntosPropios={e.setPuntosPropios} />
                      <InlineFieldError state={fieldErrorState(e.errores, CAMPO.puntos)} />
                    </>
                  ))}
                  {lados && e.equiposEditables ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <span id="editar-equipos" style={tituloDeGrupoStyle}>Equipos</span>
                      <div role="group" aria-labelledby="editar-equipos" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {(['A', 'B'] as const).map((l, i) => {
                          const cat = e.equipos.find((c) => c.id === lados[l].id)
                          if (!cat) return null
                          // El color del lado sale del ORDEN de los nombres (`ladosDeLaCopa`): renombrar puede cambiarlo,
                          // y el punto lo muestra al escribir. Los campos no se reordenan mientras se escribe.
                          const lado = ladoDeLaCategoria(cat.id, ladosDeLaCopa(e.equipos)) ?? l
                          return (
                            <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: '50%', background: EQUIPO_DE_COPA[lado].relleno, flexShrink: 0 }} />
                              <input type="text" aria-label={`Nombre del equipo ${i + 1}`} value={cat.name} maxLength={60}
                                {...estadoErrorEquipos.inputProps}
                                onChange={(ev) => e.renombrarEquipo(cat.id, ev.target.value)}
                                style={{ ...campoGrandeStyle, ...(errorEquipos ? { borderColor: 'var(--error-border)' } : {}) }} />
                            </div>
                          )
                        })}
                      </div>
                      <InlineFieldError state={estadoErrorEquipos} />
                      <p style={nota}>Cambiar el nombre no mueve a nadie: cada jugador sigue en su equipo.</p>
                    </div>
                  ) : lados ? (
                    <FilaFija titulo="Equipos" motivo={enLaFila(e.motivoEquiposFijos)}>
                      {(['A', 'B'] as const).map((l, i) => (
                        <span key={l}>
                          {i > 0 && ' · '}
                          <span aria-hidden="true" style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: EQUIPO_DE_COPA[l].relleno, marginRight: 6, verticalAlign: 'middle' }} />
                          {lados[l].nombre}
                        </span>
                      ))}
                    </FilaFija>
                  ) : tournament.categorias.length > 0 ? (
                    <FilaFija titulo="Categorías">{tournament.categorias.map((c) => c.name).join(' · ')}</FilaFija>
                  ) : null}
                </ComoJueganSection>

                {/* `id`: la fila «Hándicap de juego» del panel llega acá (`rutaEditarTorneo(slug, ANCLA_HCP_DE_JUEGO)`). */}
                {e.muestraHcpPct && (
                  <div id={ANCLA_HCP_DE_JUEGO} style={{ scrollMarginTop: 16 }}>
                    {e.hcpPctFijo
                      ? <FilaFija titulo="Hándicap de juego">{e.hcpPct} % del HCP</FilaFija>
                      : <HcpDeJuegoSection config={e.config} applyChange={e.applyChange} conservaNeto={e.conservaNeto} conSugerido />}
                  </div>
                )}

                {e.muestraDesempate && (e.desempateFijo
                  ? <FilaFija titulo={TITULO_SI_HAY_EMPATE}>{nombreDelDesempate(e.desempate, e.opcionHoyos.holeCount)}</FilaFija>
                  : <DesempateSection config={e.config} applyChange={e.applyChange} />)}

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label htmlFor="editar-foto" style={etiquetaPasoStyle}>Portada: enlace a la foto (opcional)</label>
                  <input id="editar-foto" type="url" inputMode="url" placeholder="https://…" value={e.config.cover_image_url ?? ''}
                    onChange={(ev) => e.applyChange({ cover_image_url: ev.target.value })}
                    {...estadoErrorFoto.inputProps} style={{ ...campoGrandeStyle, ...estadoErrorFoto.borderStyle }} />
                  <InlineFieldError state={estadoErrorFoto} />
                  {esPortadaMostrable(e.config.cover_image_url) && (
                    <VistaPreviaDeLaPortada url={e.config.cover_image_url} nombreDelTorneo={e.config.name}
                      cancha={canchaDeLaOpcion(opcionesDeCancha, e.canchaId)} />
                  )}
                </div>
              </>
            )}
            </div>
          </DraftFieldErrorsContext.Provider>

          {e.errorGeneral && (
            <Aviso tono="error">
              {e.errorGeneral}
              {e.avisoDeTeesConError && (
                <>
                  <span style={{ display: 'block', marginTop: 8 }}>{e.avisoDeTeesConError}</span>
                  {/* El enlace toma el color del aviso (error o texto): el oro sobre el tinte del aviso no llega a AA en claro. */}
                  <Link href={inscritos} style={{ ...enlace, color: 'inherit', display: 'flex', fontWeight: 600 }}>Ir a Inscritos</Link>
                </>
              )}
            </Aviso>
          )}
          {e.guardado && (
            <div ref={trasGuardar} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Solo mientras lo de la pantalla es lo guardado: editando otra vez ya no es cierto (y un segundo
                  guardado que falla no puede convivir con «guardados»). */}
              {e.sinEdicionesTrasGuardar && (
                <div role="status" style={guardadoStyle}>
                  <Check size={20} aria-hidden style={{ color: 'var(--brand-on-bg)', flexShrink: 0 }} />
                  <strong>Cambios guardados.</strong>
                </div>
              )}
              {e.avisoTrasGuardar && (
                <Aviso tono="aviso">
                  {e.avisoTrasGuardar}
                  <Link href={inscritos} style={{ ...enlace, color: 'inherit', display: 'flex', fontWeight: 600 }}>Ir a Inscritos</Link>
                </Aviso>
              )}
            </div>
          )}

          {/* Guardado y sin tocar nada más: lo que sigue es avisar (o volver), no guardar. Si vuelve a editar, «Guardar
              cambios» recupera el oro y el aviso baja a contorno. El enlace de WhatsApp queda a la vista: abrirlo solo
              tras el guardado lo bloquea el navegador. */}
          {e.sinEdicionesTrasGuardar ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {e.avisoPorWhatsApp && (
                <a href={e.avisoPorWhatsApp} target="_blank" rel="noopener noreferrer" style={{ ...botonDeOroStyle(true, false), ...centrado }}>
                  Avisar por WhatsApp
                </a>
              )}
              <Link href={regreso} style={e.avisoPorWhatsApp ? contornoStyle : { ...botonDeOroStyle(true, false), ...centrado }}>Volver al torneo</Link>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {e.guardado && e.avisoPorWhatsApp && (
                <a href={e.avisoPorWhatsApp} target="_blank" rel="noopener noreferrer" style={contornoStyle}>Avisar por WhatsApp</a>
              )}
              <div style={{ display: 'flex', gap: 12 }}>
                <Link href={regreso} style={{ ...contornoStyle, flex: 1 }}>
                  {e.guardado ? 'Volver' : 'Cancelar'}
                </Link>
                <button type="button" onClick={() => { void e.guardar() }} disabled={e.loading} style={{ flex: 2, minHeight: 52, borderRadius: 12, border: 'none', background: 'var(--brand)', color: 'var(--brand-dark)', fontSize: 16, fontWeight: 700, cursor: e.loading ? 'wait' : 'pointer', opacity: e.loading ? 0.6 : 1 }}>
                  {e.loading ? 'Guardando…' : 'Guardar cambios'}
                </button>
              </div>
            </div>
          )}
        </div>
        <HojaDeCambios hoja={e.hoja} guardando={e.loading} onCancelar={e.cerrarHoja} onConfirmar={(avisar) => { void e.confirmarHoja(avisar) }} />
      </div>
    </div>
  )
}
