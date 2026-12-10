'use client'

// «Editar torneo»: se llega desde el resumen de Preparar y se vuelve ahí. Mismo lenguaje que el panel del organizador
// (tokens, modo claro/oscuro del usuario, filas de 48 px). Lo que se puede cambiar se cambia; lo que no, se muestra
// fijo con el motivo, nunca como un botón apagado sin explicación (reporte de Juanjo, 10-dic).

import { useState, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { formatLabel, modoDeJuego, nombreDelModo } from '@/golf/core/rules'
import { isMatchPlayFormat } from '@/golf/formats'
import { opcionesDeHoyosDelTorneo } from '@/golf/torneo/opciones-de-hoyos'
import { rutaPanelDelTorneo } from '@/golf/torneo/entrada-del-evento'
import { ladosDeLaCopa } from '@/lib/data/tournaments/copa'
import { EQUIPO_DE_COPA } from '@/lib/torneo/colores-de-copa'
import type { CanchaParaEditar } from '@/lib/data/tournaments/editar-torneo'
import { rutaDeRegreso, useEditarTorneo, type TorneoParaEditar } from './hooks/useEditarTorneo'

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

/** Un dato que no se edita acá: etiqueta a la izquierda, valor a la derecha (como el resumen de Preparar). */
function FilaFija({ titulo, children, motivo }: { titulo: string; children: ReactNode; motivo?: string | null }) {
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 32 }}>
        <span style={{ color: 'var(--text-2)', fontSize: 15 }}>{titulo}</span>
        <span style={{ flex: 1, textAlign: 'right', fontWeight: 600, fontSize: 16, color: 'var(--text)' }}>{children}</span>
      </div>
      {motivo && <p style={nota}>{motivo}</p>}
    </div>
  )
}

function motivoDeLosHoyos(hasScores: boolean, status: string | null | undefined): string {
  if (hasScores) return 'No se puede cambiar el número de hoyos después de que los jugadores comenzaron a scorear.'
  return status === 'open' ? 'Para cambiar los hoyos, vuelve el torneo a borrador.' : 'Los hoyos ya no se pueden cambiar: el torneo empezó.'
}

export default function EditTorneoForm({ tournament, courses }: Props) {
  const e = useEditarTorneo(tournament)
  const [verCanchas, setVerCanchas] = useState(false)
  const texto = e.courseSearch.trim().toLowerCase()
  const canchas = courses.filter((c) => !texto || c.nombre.toLowerCase().includes(texto) || (c.ciudad || '').toLowerCase().includes(texto)).slice(0, 15)
  const lados = isMatchPlayFormat(tournament.format) ? ladosDeLaCopa(tournament.categorias) : null
  const regreso = rutaDeRegreso(tournament.slug)

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      <div style={{ maxWidth: 600, margin: '0 auto', padding: '12px 16px 32px' }}>
        <Link href={regreso} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, color: 'var(--text-2)', fontSize: 15, textDecoration: 'none' }}>
          <span aria-hidden="true" style={{ fontSize: 18 }}>←</span> Preparar
        </Link>
        <h1 style={{ fontFamily: 'var(--font-playfair), "Playfair Display", serif', fontSize: 30, lineHeight: 1.15, color: 'var(--text)', margin: '4px 0 4px' }}>
          Editar torneo
        </h1>
        <p style={{ color: 'var(--text-2)', fontSize: 15, margin: '0 0 20px' }}>{tournament.name}</p>

        <form onSubmit={(ev) => { ev.preventDefault(); void e.guardar() }} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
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
            </div>
            <div style={{ position: 'relative' }}>
              <label htmlFor="editar-cancha" style={etiqueta}>Cancha</label>
              {/* Con el torneo en juego la cancha no cambia: sus tarjetas ya nacieron sobre ella. */}
              <input id="editar-cancha" type="text" placeholder="Busca la cancha" value={e.courseSearch} disabled={e.canchaBloqueada}
                autoComplete="off" role="combobox" aria-expanded={verCanchas && canchas.length > 0} aria-controls="editar-canchas"
                onChange={(ev) => { e.buscarCancha(ev.target.value); setVerCanchas(true) }}
                onFocus={() => { if (!e.canchaBloqueada) setVerCanchas(true) }}
                onBlur={() => setTimeout(() => setVerCanchas(false), 150)}
                style={campo(!!e.fieldError('course'), e.canchaBloqueada)} />
              <ErrorDeCampo msg={e.fieldError('course')} />
              {e.canchaBloqueada && <p style={nota}>La cancha ya no se puede cambiar: el torneo empezó.</p>}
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
          </section>

          <section aria-labelledby="editar-como" style={tarjeta}>
            <h2 id="editar-como" style={tituloDeTarjeta}>Cómo se juega</h2>
            {e.motivoFormatoFijo ? (
              <FilaFija titulo="Formato" motivo={e.motivoFormatoFijo}>{formatLabel(e.format)}</FilaFija>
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
            <FilaFija titulo="Modalidad">{nombreDelModo(modoDeJuego(tournament.modo_juego))}</FilaFija>
            {lados ? (
              <FilaFija titulo="Equipos">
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
            <p style={{ ...nota, marginTop: -8 }}>{lados ? 'La modalidad y los equipos se eligen al crear el torneo.' : tournament.categorias.length > 0 ? 'La modalidad y las categorías se eligen al crear el torneo.' : 'La modalidad se elige al crear el torneo.'}</p>

            {e.estructuraBloqueada ? (
              <FilaFija titulo="Hoyos" motivo={motivoDeLosHoyos(e.hasScores, tournament.status)}>{e.opcionHoyos.label}</FilaFija>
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
              <Link href={rutaPanelDelTorneo(tournament.slug, 'inscritos')} style={{ color: 'var(--brand-on-bg)', textDecoration: 'underline', textUnderlineOffset: 3, display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>
                Por jugador, en Inscritos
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

          <div style={{ display: 'flex', gap: 12 }}>
            <Link href={regreso} style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 52, borderRadius: 12, border: '1px solid var(--border-md)', color: 'var(--text)', fontSize: 16, fontWeight: 600, textDecoration: 'none' }}>
              Cancelar
            </Link>
            <button type="submit" disabled={e.loading} style={{ flex: 2, minHeight: 52, borderRadius: 12, border: 'none', background: '#c4992a', color: 'var(--brand-dark)', fontSize: 16, fontWeight: 700, cursor: e.loading ? 'wait' : 'pointer', opacity: e.loading ? 0.6 : 1 }}>
              {e.loading ? 'Guardando…' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
