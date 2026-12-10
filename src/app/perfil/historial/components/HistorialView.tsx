/**
 * Vista client del historial — orquestador interactivo.
 *
 * Recibe la carga inicial por props desde el Server Component page.tsx
 * (rondas + stats agregadas, resueltas en paralelo server-side — patrón
 * PR #262 de /perfil/stats). Acá vive TODO lo interactivo con paridad 1:1:
 * menú (…) por portal (#256), borrar/excluir/editar con recálculo de índice,
 * agregar ronda, borrado masivo, FAB.
 *
 * `stats` puede ser null (fetch server falló): las pills y los PR caen al
 * cálculo local desde las rondas — misma degradación que tenía el fetch
 * client non-blocking a /api/historial/stats.
 */
'use client'

import { useState, useMemo } from 'react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { ChevronDown, ChevronRight } from '@/components/icons'
import { KNOWN_FORMAT_KEYS, FORMATS } from '@/golf/formats'
import { computeHistorialStats, type HistorialStats } from '@/golf/stats/historial'
import { useHistorialRounds } from '../hooks/useHistorialRounds'
import { useRoundActions } from '../hooks/useRoundActions'
import { useExpandedRounds } from '../hooks/useExpandedRounds'
import { useAddRoundForm } from '../hooks/useAddRoundForm'
import { FatalErrorScreen, EmptyHistorialState } from './EmptyStates'
import { HistorialHeader } from './HistorialHeader'
import { DefaultTeeBanner } from '@/components/DefaultTeeBanner'
import { PersonalRecordsGrid } from './PersonalRecordsGrid'
import { AddRoundForm } from './AddRoundForm'
import { RoundCard } from './RoundCard'
import { BulkDeleteModal } from './BulkDeleteModal'
import { groupByMonth, formatOv } from '../lib/helpers'
import { cardStyle } from '../lib/constants'
import { useToast } from '@/hooks/useToast'
import type { HistoricalRound, Pill } from '../lib/types'
import { fechaDeCalendario } from '@/lib/format'
import { formatearIndice } from '@/golf/handicap-index-range'

/* ── Style for filter selects ── */
const filterSelectStyle: React.CSSProperties = {
  padding: '8px 12px',
  minHeight: '44px',
  borderRadius: '8px',
  border: '1px solid var(--border)',
  background: 'var(--bg-surface)',
  color: 'var(--text)',
  fontSize: '13px',
}

/* ── Lazy-loaded chart to avoid bundle bloat on initial load ── */
const HandicapChart = dynamic(() => import('./HandicapChart'), { ssr: false })

export interface HistorialViewProps {
  userId: string
  initialRounds: HistoricalRound[]
  initialLoadError: boolean
  stats: HistorialStats | null
  /** true si la página se abrió con ?add=true (deep-link al form de ronda). */
  initialShowForm: boolean
}

export function HistorialView({ userId, initialRounds, initialLoadError, stats, initialShowForm }: HistorialViewProps) {
  /* ── Hooks ── */
  const router = useRouter()
  const { loadError, rounds, setRounds, setLoadError, reload } =
    useHistorialRounds({ userId, initialRounds, initialLoadError })
  const {
    deleting, deletingAll, savingEdit,
    deleteRound, toggleExcluded, saveEdit, deleteAllRounds,
  } = useRoundActions({ userId, setRounds, alCambiar: () => router.refresh() })
  const { isExpanded, toggleExpand, forceExpand, courseParCache } = useExpandedRounds()
  const toast = useToast()

  /* ── Local state ── */
  const [showForm, setShowForm] = useState(initialShowForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showBulkConfirm, setShowBulkConfirm] = useState(false)

  /* ── Filters (Task 2.10) ── */
  const [filterCourse, setFilterCourse] = useState<string>('')
  const [filterFormat, setFilterFormat] = useState<string>('')
  const [filterDateRange, setFilterDateRange] = useState<'all' | '30d' | '90d' | '1y'>('all')

  /* ── Chart (Task 2.11) ── */
  const [showChart, setShowChart] = useState(false)

  /* ── Handlers con feedback visible (CERO FALLOS: nada falla en silencio) ── */
  // Subtítulo honesto: muestra el índice REAL recalculado, no una promesa vacía.
  // null = <3 rondas válidas (todavía no hay índice).
  const idxMsg = (index?: number | null) =>
    index != null ? `Tu índice ahora: ${formatearIndice(index)}` : 'Índice recalculado.'

  const handleDelete = async (id: string) => {
    const res = await deleteRound(id)
    if (res.ok) {
      toast.showSuccess('Ronda eliminada', idxMsg(res.index))
    } else if (res.reason === 'noop') {
      toast.showWarning('No se eliminó', 'La ronda ya no existe. Recarga la página.')
    } else {
      toast.showError('No se pudo eliminar', 'Revisa tu conexión e intenta de nuevo.')
    }
  }

  const handleToggleExcluded = async (round: typeof rounds[number]) => {
    const willExclude = !round.excluded_from_handicap
    const res = await toggleExcluded(round)
    if (res.ok) {
      toast.showSuccess(
        willExclude ? 'Excluida del índice' : 'Incluida en el índice',
        idxMsg(res.index),
      )
    } else {
      toast.showError(
        'No se pudo cambiar',
        res.reason === 'noop' ? 'La ronda ya no existe. Recarga.' : 'Revisa tu conexión e intenta de nuevo.',
      )
    }
  }

  const handleDeleteAll = async () => {
    const res = await deleteAllRounds()
    setShowBulkConfirm(false)
    if (res.ok) {
      toast.showSuccess(
        `${res.deletedCount} ${res.deletedCount === 1 ? 'ronda eliminada' : 'rondas eliminadas'}`,
        res.index != null ? `Tu índice ahora: ${formatearIndice(res.index)}` : 'Ya no tienes índice (sin rondas).',
      )
    } else if (res.reason === 'noop') {
      toast.showWarning('No se eliminó nada', 'Recarga la página e intenta de nuevo.')
    } else {
      toast.showError('No se pudieron eliminar', 'Revisa tu conexión e intenta de nuevo.')
    }
  }

  const form = useAddRoundForm({
    userId,
    onSaved: async () => { setShowForm(false); await reload(); router.refresh() },
  })

  /* ── Stats: las del server; si esa query falló, el MISMO motor sobre las rondas
     ya cargadas (sin catálogo: usa los pares de cada tarjeta). Una sola fuente. ── */
  const statsLocal = useMemo(
    () => (stats ? null : computeHistorialStats(rounds.map(r => ({
      id: r.id, course_name: r.course_name, course_id: r.course_id ?? null,
      played_at: r.played_at, scores: r.scores, total_gross: r.total_gross,
      holes_played: r.holes_played, import_source: null, par_per_hole: r.par_per_hole,
      metadata: r.metadata, formato_juego: r.formato_juego,
    })), [], [])),
    [stats, rounds],
  )
  const st = stats ?? statsLocal

  /* ── Header pills ── */
  const totalRounds = rounds.length
  const statProm = st?.avgOverPar18 != null ? formatOv(st.avgOverPar18) : '—'
  const pills: Pill[] = [
    { label: 'Rondas',  value: String(st?.totalRounds ?? totalRounds) },
    { label: 'Prom',    value: statProm },
    { label: 'Birdies', value: String(st?.totalBirdies ?? 0) },
    { label: 'Eagles',  value: String(st?.totalEagles ?? 0) },
  ]
  const progress = Math.min(totalRounds / Math.max(totalRounds, 1), 1)

  /* ── Filters + chart data (Tasks 2.10 & 2.11) ── */
  const uniqueCourses = useMemo(
    () => Array.from(new Set(rounds.map(r => r.course_name).filter(Boolean))).sort(),
    [rounds],
  )

  const filteredRounds = useMemo(() => {
    let result = rounds
    if (filterCourse) result = result.filter(r => r.course_name === filterCourse)
    if (filterFormat) result = result.filter(r => r.formato_juego === filterFormat)
    if (filterDateRange !== 'all') {
      const now = new Date()
      const days = filterDateRange === '30d' ? 30 : filterDateRange === '90d' ? 90 : 365
      const cutoff = new Date(now.getTime() - days * 86400000)
      result = result.filter(r => fechaDeCalendario(r.played_at) >= cutoff)
    }
    return result
  }, [rounds, filterCourse, filterFormat, filterDateRange])

  const chartData = useMemo(() => {
    return rounds
      .filter(r => r.diferencial != null && r.played_at)
      .sort((a, b) => fechaDeCalendario(a.played_at).getTime() - fechaDeCalendario(b.played_at).getTime())
      .map(r => ({
        date: fechaDeCalendario(r.played_at).toLocaleDateString('es-CL', { month: 'short', day: 'numeric' }),
        diferencial: Number(r.diferencial!.toFixed(1)),
      }))
  }, [rounds])

  const monthGroups = groupByMonth(filteredRounds)

  /* ── Guards ── */
  if (loadError && rounds.length === 0) {
    return <FatalErrorScreen onRetry={() => { setLoadError(false); void reload() }} />
  }

  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      <HistorialHeader pills={pills} totalRounds={totalRounds} progress={progress} />

      <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '20px 16px', paddingBottom: 'calc(140px + env(safe-area-inset-bottom, 0px))' }}>
        {/* Red de seguridad: tarjetas importadas sin tee → fijar el tee habitual
            para que alimenten el índice. Auto-oculto si ya lo fijó. */}
        <DefaultTeeBanner />

        {/* Personal Records */}
        <PersonalRecordsGrid
          bestRound18={st?.bestRound18 ?? null}
          bestRound9={st?.bestRound9 ?? null}
        />

        {/* Handicap progression chart (Task 2.11) */}
        {chartData.length >= 3 && (
          <div style={{ marginBottom: '20px' }}>
            <button
              onClick={() => setShowChart(prev => !prev)}
              type="button"
              aria-expanded={showChart}
              style={{
                fontSize: '13px', color: 'var(--brand-on-bg)', background: 'none', border: 'none', cursor: 'pointer',
                marginBottom: '8px', fontWeight: 600, minHeight: '44px', padding: 0,
                display: 'inline-flex', alignItems: 'center', gap: '6px',
              }}
            >
              {showChart
                ? <><ChevronDown size={16} strokeWidth={1.75} aria-hidden /> Ocultar progresión</>
                : <><ChevronRight size={16} strokeWidth={1.75} aria-hidden /> Ver progresión de diferencial</>}
            </button>
            {showChart && <HandicapChart data={chartData} />}
          </div>
        )}

        {/* Filters (Task 2.10) */}
        {rounds.length > 0 && (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px', alignItems: 'center' }}>
            <select
              value={filterCourse}
              onChange={e => setFilterCourse(e.target.value)}
              style={filterSelectStyle}
            >
              <option value="">Todas las canchas</option>
              {uniqueCourses.map(c => <option key={c} value={c}>{c}</option>)}
            </select>

            <select
              value={filterFormat}
              onChange={e => setFilterFormat(e.target.value)}
              style={filterSelectStyle}
            >
              <option value="">Todos los formatos</option>
              {KNOWN_FORMAT_KEYS.map(k => (
                <option key={k} value={k}>{FORMATS[k].name}</option>
              ))}
            </select>

            <select
              value={filterDateRange}
              onChange={e => setFilterDateRange(e.target.value as 'all' | '30d' | '90d' | '1y')}
              style={filterSelectStyle}
            >
              <option value="all">Todo el historial</option>
              <option value="30d">Últimos 30 días</option>
              <option value="90d">Últimos 90 días</option>
              <option value="1y">Último año</option>
            </select>

            {(filterCourse || filterFormat || filterDateRange !== 'all') && (
              <span style={{ fontSize: '12px', color: 'var(--text-3)' }}>
                {filteredRounds.length} de {rounds.length} rondas
              </span>
            )}
          </div>
        )}

        {/* Add round form */}
        {showForm && <AddRoundForm form={form} />}

        {/* Empty state */}
        {rounds.length === 0 && !showForm && (
          <EmptyHistorialState loadError={loadError} onAddRound={() => setShowForm(true)} />
        )}

        {/* Rounds grouped by month */}
        {rounds.length > 0 && (
          <>
            {monthGroups.map(group => (
              <div key={group.key} style={{ marginBottom: '24px' }}>
                <h2 style={{
                  fontFamily: '"Playfair Display", serif',
                  fontSize: '18px', fontWeight: 700, color: 'var(--text)',
                  margin: '0 0 10px 4px',
                }}>
                  {group.label}
                </h2>
                <div style={{ ...cardStyle }}>
                  {group.rounds.map((r, rIdx) => (
                    <RoundCard
                      key={r.id}
                      round={r}
                      isExpanded={isExpanded(r.id)}
                      isEditing={editingId === r.id}
                      isLast={rIdx === group.rounds.length - 1}
                      deleting={deleting === r.id}
                      savingEdit={savingEdit}
                      courseParCache={r.course_id ? courseParCache[r.course_id] : undefined}
                      onToggleExpand={() => toggleExpand(r)}
                      onStartEdit={() => { setEditingId(r.id); forceExpand(r.id) }}
                      onCancelEdit={() => setEditingId(null)}
                      onSaveEdit={async (scores) => {
                        const res = await saveEdit(r.id, scores)
                        if (res.ok) { setEditingId(null); toast.showSuccess('Ronda actualizada', idxMsg(res.index)) }
                        else toast.showError('No se pudo guardar', 'Revisa tu conexión e intenta de nuevo.')
                      }}
                      onToggleExcluded={() => void handleToggleExcluded(r)}
                      onDeleteRound={() => void handleDelete(r.id)}
                    />
                  ))}
                </div>
              </div>
            ))}
            <p style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-3)', marginTop: '20px' }}>
              {filteredRounds.length === rounds.length
                ? `${rounds.length} tarjetas guardadas`
                : `${filteredRounds.length} de ${rounds.length} tarjetas`}
            </p>

            {/* Borrado masivo — detrás de confirmación fuerte (acción destructiva) */}
            <div style={{ textAlign: 'center', marginTop: '8px' }}>
              <button
                type="button"
                onClick={() => setShowBulkConfirm(true)}
                disabled={deletingAll}
                data-testid="historial-bulk-delete-open"
                style={{
                  background: 'none', border: 'none',
                  color: 'var(--error-fg)', fontSize: '12px', fontWeight: 600,
                  cursor: deletingAll ? 'not-allowed' : 'pointer',
                  padding: '8px 12px', opacity: deletingAll ? 0.5 : 1,
                  textDecoration: 'underline', textUnderlineOffset: '2px',
                }}
              >
                Eliminar todas mis rondas
              </button>
            </div>
          </>
        )}
      </div>

      {/* Modal de borrado masivo */}
      <BulkDeleteModal
        open={showBulkConfirm}
        count={rounds.length}
        deleting={deletingAll}
        onConfirm={() => void handleDeleteAll()}
        onCancel={() => setShowBulkConfirm(false)}
      />

      {/* FAB */}
      <button
        onClick={() => { setShowForm(!showForm); if (!showForm) form.resetForm() }}
        style={{
          // Sobre el bottom nav fijo (52px + safe-area): a 24px quedaba tapado a medias.
          position: 'fixed', bottom: 'calc(72px + env(safe-area-inset-bottom, 0px))', right: '20px',
          width: '56px', height: '56px', borderRadius: '50%',
          background: showForm ? 'var(--text-3)' : 'var(--brand-on-bg)',
          color: showForm ? '#ffffff' : 'var(--on-brand-on-bg)',
          border: 'none', cursor: 'pointer',
          boxShadow: '0 4px 14px rgba(0,0,0,0.2)',
          fontSize: '24px', fontWeight: 700,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 50,
          transition: 'background 0.2s, transform 0.2s',
        }}
        aria-label={showForm ? 'Cancelar' : 'Agregar ronda'}
      >
        <span style={{ transform: showForm ? 'rotate(45deg)' : 'none', transition: 'transform 0.2s', display: 'inline-block', lineHeight: 1 }}>+</span>
      </button>
    </div>
  )
}
