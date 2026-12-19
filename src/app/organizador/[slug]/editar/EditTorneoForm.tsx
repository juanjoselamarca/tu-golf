'use client'

// «Editar torneo»: se llega desde el resumen de Preparar y se vuelve ahí. Mismo lenguaje que el panel del organizador
// (tokens, modo claro/oscuro del usuario, filas de 48 px). Lo que se puede cambiar se cambia; lo que no, se muestra
// fijo con el motivo, nunca como un botón apagado sin explicación (reporte de Juanjo, 10-dic).

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { Check } from 'lucide-react'
import { formatLabel, nombreDelModo, type ModoJuego } from '@/golf/core/rules'
import { MENSAJE_NETO_PRO } from '@/golf/billing/modo-por-plan'
import { isMatchPlayFormat } from '@/golf/formats'
import { opcionesDeHoyosDelTorneo } from '@/golf/torneo/opciones-de-hoyos'
import { HCP_PCT_OPCIONES } from '@/golf/core/playing-handicap'
import { explicacionDelHcpPct } from '@/golf/torneo/edicion-del-torneo'
import { PildoraSugerido } from '@/components/PildoraSugerido'
import { ANCLA_HCP_DE_JUEGO, rutaPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'
import { ladoDeLaCategoria, ladosDeLaCopa } from '@/lib/data/tournaments/copa'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import type { CanchaParaEditar } from '@/lib/data/tournaments/editar-torneo'
import { rutaDeRegreso, useEditarTorneo, type TorneoParaEditar } from './hooks/useEditarTorneo'
import { HojaDeCambios } from './HojaDeCambios'
import { botonDeOroStyle } from '@/app/organizador/nuevo/pasos/estilos'

interface Props { tournament: TorneoParaEditar; courses: CanchaParaEditar[] }

const tarjeta: CSSProperties = {
  background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 16, padding: 16,
  display: 'flex', flexDirection: 'column', gap: 16,
}
const tituloDeTarjeta: CSSProperties = { fontSize: 13, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-2)', margin: 0 }
const etiqueta: CSSProperties = { display: 'block', fontSize: 15, color: 'var(--text-2)', marginBottom: 6 }
const nota: CSSProperties = { fontSize: 14, color: 'var(--text-2)', margin: '6px 0 0', lineHeight: 1.4 }
const campo = (conError: boolean, bloqueado = false): CSSProperties => ({
  background: 'var(--input-bg)', border: `1px solid ${conError ? 'var(--error-border)' : 'var(--input-border)'}`,
  color: 'var(--text)', borderRadius: 10, padding: '0 14px', minHeight: 48, width: '100%', fontSize: 16,
  boxSizing: 'border-box', opacity: bloqueado ? 0.6 : 1,
})
const opcion = (activa: boolean): CSSProperties => ({
  minHeight: 48, padding: '10px 14px', borderRadius: 10, textAlign: 'left', cursor: 'pointer', fontSize: 15,
  border: activa ? '2px solid var(--brand)' : '1px solid var(--border-md)',
  background: activa ? 'var(--gold-soft)' : 'var(--input-bg)', color: 'var(--text)', fontWeight: activa ? 700 : 500,
})

function ErrorDeCampo({ msg }: { msg: string | null }) {
  if (!msg) return null
  return <p role="alert" style={{ color: 'var(--error-fg)', fontSize: 14, margin: '6px 0 0' }}>{msg}</p>
}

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
  const e = useEditarTorneo(tournament)
  const [verCanchas, setVerCanchas] = useState(false)
  // Guardó y se queda (aviso de tees o «Avisar por WhatsApp»): el aviso está al final del formulario; se trae a la vista.
  const trasGuardar = useRef<HTMLDivElement>(null)
  useEffect(() => { if (e.guardado) trasGuardar.current?.scrollIntoView?.({ block: 'center' }) }, [e.guardado])
  const texto = e.courseSearch.trim().toLowerCase()
  const canchas = courses.filter((c) => !texto || c.nombre.toLowerCase().includes(texto) || (c.ciudad || '').toLowerCase().includes(texto)).slice(0, 15)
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

  return (
    <div style={{ background: 'var(--bg)', flex: '1 0 auto' }}>
      <div style={{ maxWidth: 600, margin: '0 auto', padding: '12px 16px 32px' }}>
        <Link href={regreso} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, color: 'var(--text-2)', fontSize: 15, textDecoration: 'none' }}>
          <span aria-hidden="true" style={{ fontSize: 18 }}>←</span> Preparar
        </Link>
        <h1 style={{ fontFamily: 'var(--font-playfair), "Playfair Display", serif', fontSize: 30, lineHeight: 1.15, color: 'var(--text)', margin: '4px 0 4px' }}>
          Editar torneo
        </h1>
        <p style={{ color: 'var(--text-2)', fontSize: 15, margin: '0 0 20px' }}>{tournament.name}</p>

        <form onSubmit={(ev) => { ev.preventDefault(); void e.guardar() }} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {e.motivoTarjetas && <Aviso tono="aviso">{e.motivoTarjetas}</Aviso>}
          <section aria-labelledby="editar-datos" style={tarjeta}>
            <h2 id="editar-datos" style={tituloDeTarjeta}>Datos</h2>
            <div>
              <label htmlFor="editar-nombre" style={etiqueta}>Nombre</label>
              <input id="editar-nombre" type="text" value={e.name} onChange={(ev) => e.cambiarNombre(ev.target.value)} style={campo(!!e.fieldError('name'))} />
              <ErrorDeCampo msg={e.fieldError('name')} />
            </div>
            <div>
              <label htmlFor="editar-fecha" style={etiqueta}>Fecha</label>
              <input id="editar-fecha" type="date" value={e.dateValue} onChange={(ev) => e.cambiarFecha(ev.target.value)} style={campo(!!e.fieldError('date'))} />
              <ErrorDeCampo msg={e.fieldError('date')} />
              {varias && <p style={nota}>Las fechas de las otras rondas no se mueven.</p>}
            </div>
            {e.canchaBloqueada ? (
              <FilaFija titulo="Cancha" motivo={enLaFila(e.motivoCanchaFija)}>{tournament.courses?.nombre ?? 'Sin cancha'}</FilaFija>
            ) : (
            <div style={{ position: 'relative' }}>
              <label htmlFor="editar-cancha" style={etiqueta}>Cancha</label>
              <input id="editar-cancha" type="text" placeholder="Busca la cancha" value={e.courseSearch}
                autoComplete="off" role="combobox" aria-expanded={verCanchas && canchas.length > 0} aria-controls="editar-canchas"
                onChange={(ev) => { e.buscarCancha(ev.target.value); setVerCanchas(true) }}
                onFocus={() => setVerCanchas(true)}
                onBlur={() => setTimeout(() => setVerCanchas(false), 150)}
                style={campo(!!e.fieldError('course'))} />
              <ErrorDeCampo msg={e.fieldError('course')} />
              {/* El campo corta los nombres largos («Club de Golf … · Recorrido …»): debajo va entero. */}
              {e.selectedCourse && <p style={nota}>{e.selectedCourse.nombre}</p>}
              {verCanchas && canchas.length > 0 && (
                <ul id="editar-canchas" role="listbox" style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, margin: 0, padding: 0, listStyle: 'none', background: 'var(--bg-surface)', border: '1px solid var(--border-md)', borderRadius: 10, maxHeight: 264, overflowY: 'auto', zIndex: 50, boxShadow: 'var(--shadow-md)' }}>
                  {canchas.map((c) => (
                    <li key={c.id} role="option" aria-selected={e.selectedCourse?.id === c.id}>
                      <button type="button" onMouseDown={(ev) => ev.preventDefault()} onClick={() => { e.elegirCancha(c); setVerCanchas(false) }}
                        style={{ display: 'block', width: '100%', minHeight: 48, textAlign: 'left', padding: '10px 14px', background: 'none', border: 'none', borderBottom: '1px solid var(--border)', cursor: 'pointer', color: 'var(--text)', fontSize: 15 }}>
                        {c.nombre}{c.ciudad && <span style={{ color: 'var(--text-2)', fontSize: 14 }}> · {c.ciudad}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            )}
          </section>

          <section aria-labelledby="editar-como" style={tarjeta}>
            <h2 id="editar-como" style={tituloDeTarjeta}>Cómo se juega</h2>
            {e.motivoFormatoFijo ? (
              <FilaFija titulo="Formato" motivo={enLaFila(e.motivoFormatoFijo)} salida={salidaABorrador}>{formatLabel(e.format)}</FilaFija>
            ) : (
              <div>
                <span id="editar-formato" style={etiqueta}>Formato</span>
                <div role="group" aria-labelledby="editar-formato" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {e.formatos.map((f) => (
                    <button key={f.value} type="button" aria-pressed={e.format === f.value} onClick={() => e.setFormat(f.value)} style={opcion(e.format === f.value)}>
                      {f.label}
                      <span style={{ display: 'block', fontSize: 14, fontWeight: 400, color: 'var(--text-2)', marginTop: 2 }}>{f.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {e.motivoModalidadFija ? (
              <FilaFija titulo="Modalidad" motivo={enLaFila(e.motivoModalidadFija)}>{nombreDelModo(e.modo)}</FilaFija>
            ) : (
              <div>
                <span id="editar-modalidad" style={etiqueta}>Modalidad</span>
                <div role="group" aria-labelledby="editar-modalidad" style={{ display: 'flex', gap: 8 }}>
                  {(['gross', 'neto'] as ModoJuego[]).map((m) => {
                    const bloqueado = m === 'neto' && e.netoBloqueado
                    return (
                      <button key={m} type="button" aria-pressed={e.modo === m} disabled={bloqueado} onClick={() => e.setModo(m)}
                        style={{ ...opcion(e.modo === m), flex: 1, textAlign: 'center', opacity: bloqueado ? 0.6 : 1, cursor: bloqueado ? 'not-allowed' : 'pointer' }}>
                        {nombreDelModo(m)}
                      </button>
                    )
                  })}
                </div>
                {e.netoBloqueado && <p style={nota}>{MENSAJE_NETO_PRO}</p>}
              </div>
            )}
            {/* `id`: la fila «Hándicap de juego» del panel llega acá (`rutaEditarTorneo(slug, ANCLA_HCP_DE_JUEGO)`). */}
            {e.muestraHcpPct && (
              <div id={ANCLA_HCP_DE_JUEGO} style={{ scrollMarginTop: 16 }}>
                {e.hcpPctFijo ? (
                  <FilaFija titulo="Hándicap de juego">{e.hcpPct} % del HCP</FilaFija>
                ) : (
                  <>
                    <span id="editar-hcp-pct-etiqueta" style={etiqueta}>Hándicap de juego</span>
                    <div role="group" aria-labelledby="editar-hcp-pct-etiqueta" aria-describedby="editar-hcp-pct-nota" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {HCP_PCT_OPCIONES.map((pct) => {
                        const activa = e.hcpPct === pct
                        const sugerido = pct === e.hcpPctDelFormato
                        return (
                          <button key={pct} type="button" aria-pressed={activa} onClick={() => e.setHcpPct(pct)}
                            aria-label={sugerido ? `${pct} %, sugerido` : undefined}
                            style={{ ...opcion(activa), flex: '1 1 auto', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, whiteSpace: 'nowrap' }}>
                            {pct} %
                            {sugerido && <PildoraSugerido />}
                          </button>
                        )
                      })}
                    </div>
                    <p id="editar-hcp-pct-nota" style={nota}>{explicacionDelHcpPct(e.format)}</p>
                  </>
                )}
              </div>
            )}
            {lados && e.equiposEditables ? (
              <div>
                <span id="editar-equipos" style={etiqueta}>Equipos</span>
                <div role="group" aria-labelledby="editar-equipos" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {(['A', 'B'] as const).map((l, i) => {
                    const cat = e.equipos.find((c) => c.id === lados[l].id)
                    if (!cat) return null
                    // El color del lado sale del ORDEN de los nombres (`ladosDeLaCopa`): renombrar puede cambiarlo, y el
                    // punto lo muestra al escribir. Los campos no se reordenan mientras se escribe.
                    const lado = ladoDeLaCategoria(cat.id, ladosDeLaCopa(e.equipos)) ?? l
                    return (
                      <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: '50%', background: EQUIPO_DE_COPA[lado].relleno, flexShrink: 0 }} />
                        <input type="text" aria-label={`Nombre del equipo ${i + 1}`} value={cat.name} maxLength={60}
                          onChange={(ev) => e.renombrarEquipo(cat.id, ev.target.value)} style={campo(!!e.fieldError('equipos'))} />
                      </div>
                    )
                  })}
                </div>
                <ErrorDeCampo msg={e.fieldError('equipos')} />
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

            {e.estructuraBloqueada ? (
              <FilaFija titulo="Hoyos" motivo={enLaFila(e.motivoHoyosFijos)}>{e.opcionHoyos.label}</FilaFija>
            ) : (
              <div>
                <span id="editar-hoyos" style={etiqueta}>Hoyos</span>
                {/* Cantidad y salida en un solo control: «Hoyos 10-18» solo si el formato puede salir por el 10. */}
                <div role="group" aria-labelledby="editar-hoyos" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {opcionesDeHoyosDelTorneo(e.format).map((o) => {
                    const activa = e.opcionHoyos.valor === o.valor
                    return (
                      <button key={o.valor} type="button" aria-pressed={activa} onClick={() => e.elegirHoyos(o)} style={{ ...opcion(activa), flex: '1 1 auto', textAlign: 'center', whiteSpace: 'nowrap' }}>
                        {o.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            <FilaFija titulo="Tee">
              {/* `tournaments.tees` (modo de asignación del wizard o un color), en las palabras de la hoja de salida. */}
              <Link href={inscritos} style={enlace}>
                {etiquetaTees ? `${etiquetaTees}, en Inscritos` : 'En Inscritos'}
              </Link>
            </FilaFija>
          </section>

          <section aria-labelledby="editar-portada" style={tarjeta}>
            <h2 id="editar-portada" style={tituloDeTarjeta}>Portada</h2>
            <div>
              <label htmlFor="editar-foto" style={etiqueta}>Enlace a la foto (opcional)</label>
              <input id="editar-foto" type="url" inputMode="url" placeholder="https://…" value={e.coverUrl} onChange={(ev) => e.setCoverUrl(ev.target.value)} style={campo(false)} />
            </div>
          </section>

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
                <button type="submit" disabled={e.loading} style={{ flex: 2, minHeight: 52, borderRadius: 12, border: 'none', background: 'var(--brand)', color: 'var(--brand-dark)', fontSize: 16, fontWeight: 700, cursor: e.loading ? 'wait' : 'pointer', opacity: e.loading ? 0.6 : 1 }}>
                  {e.loading ? 'Guardando…' : 'Guardar cambios'}
                </button>
              </div>
            </div>
          )}
        </form>
        <HojaDeCambios hoja={e.hoja} guardando={e.loading} onCancelar={e.cerrarHoja} onConfirmar={(avisar) => { void e.confirmarHoja(avisar) }} />
      </div>
    </div>
  )
}
