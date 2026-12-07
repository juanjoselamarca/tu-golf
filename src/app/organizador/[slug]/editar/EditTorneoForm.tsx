'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import { useToast } from '@/hooks/useToast'
import { useFormErrors } from '@/hooks/useFormErrors'
import type { CourseOption } from './page'
import { FORMAT_META } from '@/golf/core/rules'
import type { FormatoJuego } from '@/golf/core/rules'
import { opcionDeHoyosActual, opcionesDeHoyosDelTorneo } from '@/golf/torneo/opciones-de-hoyos'
import { rutaPanelDelTorneo, TEXTO_VOLVER_AL_PANEL } from '@/golf/torneo/entrada-del-evento'
import { estructuraDelTorneoBloqueada, guardarEdicionDelTorneo, type TorneoDelFormularioDeEdicion } from '@/lib/data/tournaments/editar-torneo'

type TournamentData = Pick<TorneoDelFormularioDeEdicion,
  'id' | 'name' | 'slug' | 'format' | 'hole_count' | 'hoyo_inicio' | 'tees' | 'use_handicap' | 'date_start' | 'cover_image_url' | 'courses' | 'status'>
  & { has_scores?: boolean }

interface Props { tournament: TournamentData; courses: CourseOption[] }

/** Formatos derivados de FORMAT_META canónico (regla "un concepto, una fuente"). */
const FORMATS = (Object.entries(FORMAT_META) as [FormatoJuego, typeof FORMAT_META[FormatoJuego]][]).map(
  ([key, meta]) => ({ value: key, label: meta.label, desc: meta.description }),
)
const TEES = [
  { value: 'negras', label: 'Negras' },
  { value: 'azul',       label: 'Azul' },
  { value: 'blanco',     label: 'Blanco' },
  { value: 'rojo',       label: 'Rojo' },
]

function FieldErr({ msg }: { msg: string | null }) {
  if (!msg) return null
  return <p style={{ color: 'var(--error-fg)', fontSize: '12px', marginTop: '4px' }}>{msg}</p>
}

export default function EditTorneoForm({ tournament, courses }: Props) {
  const router = useRouter()
  const { showError, showSuccess } = useToast()
  const { fieldError, setFieldError, clearAll } = useFormErrors()
  const dropdownRef = useRef<HTMLDivElement>(null)


  const [name,           setName]           = useState(tournament.name)
  const [courseSearch,   setCourseSearch]   = useState(tournament.courses?.nombre || '')
  const [selectedCourse, setSelectedCourse] = useState<CourseOption | null>(
    tournament.courses ? { id: tournament.courses.id, nombre: tournament.courses.nombre, ciudad: null } : null
  )
  const [showCourses,    setShowCourses]    = useState(false)
  const [format,         setFormat]         = useState(tournament.format)
  const [holeCount,      setHoleCount]      = useState(tournament.hole_count)
  const [hoyoInicio,     setHoyoInicio]     = useState<number | null>(tournament.hoyo_inicio ?? 1)
  const [tees,           setTees]           = useState(tournament.tees)
  const [useHandicap,    setUseHandicap]    = useState(tournament.use_handicap)
  const [dateValue,      setDateValue]      = useState(tournament.date_start ?? '')
  const [coverUrl,       setCoverUrl]       = useState(tournament.cover_image_url || '')
  const [loading,        setLoading]        = useState(false)

  const filteredCourses = courses.filter(
    (c) => courseSearch === '' ||
      c.nombre.toLowerCase().includes(courseSearch.toLowerCase()) ||
      (c.ciudad || '').toLowerCase().includes(courseSearch.toLowerCase())
  )

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node))
        setShowCourses(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const dateISO = dateValue

  // Formato y cantidad de hoyos son la estructura del torneo: se fijan apenas deja de ser borrador.
  // `has_scores` solo mira hole_scores; un scramble anota en ronda_equipos, así que el estado es el
  // que cubre un torneo en juego sin golpes individuales.
  // Lo que juega de verdad (un 10 guardado que el formato ya no admite se lee como 1).
  const opcionHoyos = opcionDeHoyosActual(holeCount, hoyoInicio, format)
  const formatLocked = estructuraDelTorneoBloqueada(tournament.status, !!tournament.has_scores)
  // La cancha se bloquea recién cuando el torneo empezó: ahí sus tarjetas ya nacieron sobre ella (LB-21).
  const canchaLocked = !!tournament.has_scores || (tournament.status != null && tournament.status !== 'draft' && tournament.status !== 'open')

  const inputStyle = (field: string): React.CSSProperties => ({
    background: 'var(--input-bg)', border: `1px solid ${fieldError(field) ? 'var(--error-border)' : 'var(--input-border)'}`,
    color: 'var(--text)', borderRadius: '8px', padding: '12px', width: '100%',
    fontSize: '15px', outline: 'none', transition: 'border-color 200ms', boxSizing: 'border-box' as const,
  })
  const labelStyle: React.CSSProperties = { display: 'block', fontSize: '12px', color: 'var(--text-2)', marginBottom: '6px' }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    clearAll()
    let hasErrors = false
    if (!name.trim()) { setFieldError('name', 'El nombre es obligatorio.'); hasErrors = true }
    if (!selectedCourse) { setFieldError('course', 'Debes seleccionar una cancha.'); hasErrors = true }
    if (!dateISO) { setFieldError('date', 'La fecha es obligatoria.'); hasErrors = true }
    if (hasErrors) return

    setLoading(true)
    const ok = await guardarEdicionDelTorneo(createClient(), tournament.id, {
      name: name.trim(),
      courseId: selectedCourse!.id,
      format, holeCount, hoyoInicio, tees,
      useHandicap,
      coverImageUrl: coverUrl.trim() || null,
      dateStart: dateISO,
    })

    if (!ok) {
      showError('Error al guardar', 'No pudimos guardar los cambios. Intenta nuevamente.')
      setLoading(false)
      return
    }

    showSuccess('¡Torneo actualizado!', 'Los cambios fueron guardados correctamente.')
    router.push(`/organizador/${tournament.slug}/jugadores`)
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', backgroundImage: 'url(https://images.unsplash.com/photo-1535131749006-b7f58c99034b?w=1920&q=80)', backgroundSize: 'cover', backgroundPosition: 'center', position: 'relative', padding: '40px 16px' }}>
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(7,13,24,0.85)' }} />
      {/* La card es un hero oscuro intencional (foto de cancha + overlay navy). Los
          tokens de texto (var(--text), var(--text-2)…) resuelven al tema del usuario;
          en tema claro se volvían oscuros e ilegibles sobre el navy. data-theme="dark"
          fuerza que TODOS los tokens hijos resuelvan a la paleta dark, coherente con el
          diseño hero. Fix sistémico (sin hardcodear colores). Reporte inbox e637b979. */}
      <div data-theme="dark" style={{ position: 'relative', zIndex: 10, background: 'rgba(14,28,47,0.94)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', border: '1px solid rgba(196,153,42,0.25)', borderRadius: '16px', padding: '40px', maxWidth: '600px', width: '100%' }}>
        <Link href={rutaPanelDelTorneo(tournament.slug)} style={{ color: 'var(--text-2)', fontSize: '14px', textDecoration: 'none', display: 'flex', alignItems: 'center', minHeight: '44px', marginBottom: '8px' }}>{TEXTO_VOLVER_AL_PANEL}</Link>
        <div style={{ marginBottom: '28px' }}>
          <div style={{ fontFamily: '"Playfair Display", serif', fontSize: '13px', color: 'var(--brand-on-bg)', marginBottom: '6px' }}>Golfers+</div>
          <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: '28px', color: 'var(--text)', margin: 0 }}>Editar torneo</h1>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Nombre */}
          <div>
            <label style={labelStyle}>Nombre del torneo</label>
            <input type="text" value={name} onChange={(e) => { setName(e.target.value); if (fieldError('name')) clearAll() }}
              style={inputStyle('name')}
              onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--brand)' }}
              onBlur={(e) => { e.currentTarget.style.borderColor = fieldError('name') ? 'var(--error-border)' : 'rgba(122,143,168,0.3)' }} />
            <FieldErr msg={fieldError('name')} />
          </div>

          {/* Cancha */}
          <div ref={dropdownRef} style={{ position: 'relative' }}>
            <label style={labelStyle}>Cancha</label>
            {/* Con el torneo en juego la cancha no cambia: sus tarjetas ya nacieron sobre ella. */}
            <input type="text" placeholder="Buscar cancha..." value={courseSearch} disabled={canchaLocked}
              onChange={(e) => { setCourseSearch(e.target.value); setSelectedCourse(null); setShowCourses(true) }}
              onFocus={() => { if (!canchaLocked) setShowCourses(true) }}
              style={{ ...inputStyle('course'), opacity: canchaLocked ? 0.5 : 1, cursor: canchaLocked ? 'not-allowed' : undefined, borderColor: fieldError('course') ? 'var(--error-border)' : selectedCourse ? 'var(--brand)' : 'rgba(122,143,168,0.3)' }} />
            {selectedCourse && <div style={{ fontSize: '12px', color: 'var(--brand-on-bg)', marginTop: '4px' }}>✓ {selectedCourse.nombre}</div>}
            <FieldErr msg={fieldError('course')} />
            {canchaLocked && <p style={{ fontSize: '12px', color: 'var(--text-2)', marginTop: '6px' }}>La cancha ya no se puede cambiar: el torneo empezó.</p>}
            {showCourses && filteredCourses.length > 0 && (
              <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, background: 'var(--bg-surface)', border: '1px solid var(--border-md)', borderRadius: '8px', maxHeight: '200px', overflowY: 'auto', zIndex: 50 }}>
                {filteredCourses.slice(0, 15).map((c) => (
                  <button key={c.id} type="button"
                    onClick={() => { setSelectedCourse(c); setCourseSearch(c.nombre); setShowCourses(false); clearAll() }}
                    style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 14px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text)', fontSize: '14px', borderBottom: '1px solid var(--border)' }}
                    onMouseEnter={(e) => ((e.currentTarget as HTMLButtonElement).style.background = 'rgba(196,153,42,0.08)')}
                    onMouseLeave={(e) => ((e.currentTarget as HTMLButtonElement).style.background = 'none')}>
                    {c.nombre}{c.ciudad && <span style={{ color: 'var(--text-2)', fontSize: '12px', marginLeft: '8px' }}>— {c.ciudad}</span>}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Formato */}
          <div>
            <label style={labelStyle}>Formato</label>
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              {FORMATS.map((f) => {
                return (
                  <button key={f.value} type="button" onClick={() => setFormat(f.value)} disabled={formatLocked}
                    style={{ flex: '1 1 calc(50% - 6px)', minWidth: '140px', padding: '14px', border: format === f.value ? '2px solid var(--brand)' : '1px solid rgba(122,143,168,0.3)', borderRadius: '10px', background: format === f.value ? 'rgba(196,153,42,0.08)' : 'rgba(7,13,24,0.4)', cursor: formatLocked ? 'not-allowed' : 'pointer', textAlign: 'left', transition: 'all 200ms', opacity: formatLocked ? 0.5 : 1 }}>
                    <div style={{ color: 'var(--text)', fontWeight: 600, fontSize: '14px' }}>{f.label}</div>
                    <div style={{ color: 'var(--text-2)', fontSize: '12px', marginTop: '4px' }}>{f.desc}</div>
                  </button>
                )
              })}
            </div>
            {tournament.has_scores && (
              <p style={{ fontSize: '12px', color: 'var(--error-fg)', marginTop: '8px' }}>No se puede cambiar el formato después de que los jugadores comenzaron a scorear.</p>
            )}
            {!tournament.has_scores && tournament.status != null && tournament.status !== 'draft' && (
              <p style={{ fontSize: '12px', color: 'var(--error-fg)', marginTop: '8px' }}>{tournament.status === 'open' ? 'Para cambiar el formato, vuelve el torneo a borrador.' : 'El formato ya no se puede cambiar: el torneo empezó.'}</p>
            )}
          </div>

          {/* Hoyos + Tees (se apilan en el teléfono: «Hoyos 10-18» necesita el ancho) */}
          <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 240px' }}>
              <label style={labelStyle} id="editar-hoyos">Hoyos</label>
              {/* Cantidad y salida en un solo control (`opcionesDeHoyosDelTorneo`): «Hoyos 10-18» solo si el formato
                  puede salir por el 10. Se bloquea con el mismo predicado que el formato. */}
              <div role="group" aria-labelledby="editar-hoyos" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                {opcionesDeHoyosDelTorneo(format).map((o) => {
                  const activa = opcionHoyos.valor === o.valor
                  return (
                    <button key={o.valor} type="button" aria-pressed={activa} disabled={formatLocked}
                      onClick={() => { setHoleCount(o.holeCount); setHoyoInicio(o.hoyoInicio) }}
                      style={{ flex: '1 1 auto', minHeight: '44px', padding: '10px 12px', whiteSpace: 'nowrap', border: activa ? '2px solid var(--brand)' : '1px solid var(--border)', borderRadius: '8px', background: activa ? 'rgba(196,153,42,0.08)' : 'var(--input-bg)', color: activa ? 'var(--text)' : 'var(--text-2)', cursor: formatLocked ? 'not-allowed' : 'pointer', fontSize: '14px', fontWeight: activa ? 600 : 400, opacity: formatLocked ? 0.5 : 1 }}>
                      {o.label}
                    </button>
                  )
                })}
              </div>
              {tournament.has_scores && (
                <p style={{ fontSize: '12px', color: 'var(--error-fg)', marginTop: '8px' }}>No se puede cambiar el número de hoyos después de que los jugadores comenzaron a scorear.</p>
              )}
              {!tournament.has_scores && tournament.status != null && tournament.status !== 'draft' && (
                <p style={{ fontSize: '12px', color: 'var(--error-fg)', marginTop: '8px' }}>{tournament.status === 'open' ? 'Para cambiar los hoyos, vuelve el torneo a borrador.' : 'Los hoyos ya no se pueden cambiar: el torneo empezó.'}</p>
              )}
            </div>
            <div style={{ flex: '1 1 240px' }}>
              <label style={labelStyle}>Tee</label>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {TEES.map((t) => (
                  <button key={t.value} type="button" onClick={() => setTees(t.value)}
                    style={{ minHeight: 44, padding: '8px 12px', border: tees === t.value ? '2px solid var(--brand)' : '1px solid var(--border)', borderRadius: '6px', background: tees === t.value ? 'rgba(196,153,42,0.08)' : 'var(--input-bg)', color: tees === t.value ? 'var(--text)' : 'var(--text-2)', cursor: 'pointer', fontSize: '13px', fontWeight: tees === t.value ? 600 : 400 }}>
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Handicap */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'rgba(7,13,24,0.4)', borderRadius: '10px', border: '1px solid rgba(122,143,168,0.15)' }}>
            <div>
              <div style={{ color: 'var(--text)', fontSize: '14px', fontWeight: 500 }}>Aplicar hándicap WHS</div>
              <div style={{ color: 'var(--text-2)', fontSize: '12px', marginTop: '2px' }}>Ajusta los scores según el índice de cada jugador</div>
            </div>
            <button type="button" onClick={() => setUseHandicap(!useHandicap)}
              style={{ width: '48px', height: '26px', borderRadius: '13px', background: useHandicap ? 'var(--brand)' : 'rgba(122,143,168,0.3)', position: 'relative', transition: 'background 200ms', border: 'none', cursor: 'pointer', flexShrink: 0 }}>
              <span style={{ position: 'absolute', top: '3px', left: useHandicap ? '25px' : '3px', width: '20px', height: '20px', borderRadius: '50%', background: 'white', transition: 'left 200ms' }} />
            </button>
          </div>

          {/* Fecha */}
          <div>
            <label style={labelStyle}>Fecha del torneo</label>
            <input
              type="date"
              value={dateValue}
              onChange={(e) => { setDateValue(e.target.value); if (fieldError('date')) clearAll() }}
              style={inputStyle('date')}
              onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--brand)' }}
              onBlur={(e) => { e.currentTarget.style.borderColor = fieldError('date') ? 'var(--error-border)' : 'rgba(122,143,168,0.3)' }}
            />
            <FieldErr msg={fieldError('date')} />
          </div>

          {/* Foto */}
          <div>
            <label style={labelStyle}>Foto de portada (opcional)</label>
            <input type="url" placeholder="URL de imagen" value={coverUrl} onChange={(e) => setCoverUrl(e.target.value)}
              style={{ background: 'var(--input-bg)', border: '1px solid var(--input-border)', color: 'var(--text)', borderRadius: '8px', padding: '12px', width: '100%', fontSize: '15px', outline: 'none', boxSizing: 'border-box' }}
              onFocus={(e) => (e.currentTarget.style.borderColor = 'var(--brand)')}
              onBlur={(e) => (e.currentTarget.style.borderColor = 'rgba(122,143,168,0.3)')} />
          </div>

          {/* Buttons */}
          <div style={{ display: 'flex', gap: '12px' }}>
            <Link href={`/organizador/${tournament.slug}/jugadores`}
              style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '13px', borderRadius: '8px', border: '1px solid var(--border)', color: 'var(--text-2)', fontSize: '15px', textDecoration: 'none', fontWeight: 500, textAlign: 'center' }}>
              Cancelar
            </Link>
            <button type="submit" disabled={loading}
              style={{ flex: 2, background: 'var(--brand)', color: 'var(--brand-dark)', fontWeight: 700, fontSize: '15px', borderRadius: '8px', padding: '13px', border: 'none', cursor: loading ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', opacity: loading ? 0.5 : 1, transition: 'filter 200ms' }}
              onMouseEnter={(e) => { if (!loading) (e.currentTarget as HTMLButtonElement).style.filter = 'brightness(1.08)' }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.filter = 'brightness(1)' }}>
              {loading ? 'Guardando...' : 'Guardar cambios →'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
