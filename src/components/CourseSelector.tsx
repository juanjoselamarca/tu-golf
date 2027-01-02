'use client'

// src/components/CourseSelector.tsx
//
// Selector de canchas del catálogo (torneo, ronda libre y otros): buscador arriba, favoritas, recientes, resultados o
// canchas populares por club (club → recorrido). Ordenado en el PR 6 de crear torneo v4: la lógica vive en
// `course-selector/useCourseSelector`, las lecturas en `@/lib/data/catalogo-de-canchas`, el catálogo puro en
// `course-selector/catalogo` y las piezas de la vista en `course-selector/`.

import { useEffect, useRef, type ReactNode } from 'react'
import { claveDelClub, favToMerged, type ClubGroup, type MergedCourse } from '@/components/course-selector/catalogo'
import { CanchaElegida } from '@/components/course-selector/CanchaElegida'
import { ItemDeCancha } from '@/components/course-selector/ItemDeCancha'
import { ItemDeClub } from '@/components/course-selector/ItemDeClub'
import { SectionLabel, Spinner } from '@/components/course-selector/piezas'
import { C } from '@/components/course-selector/tokens'
import { useCourseSelector, type CanchaDelSelector } from '@/components/course-selector/useCourseSelector'
import { FONT_SIZE } from '@/lib/font-size'

interface CourseSelectorProps {
  onSelect: (course: CanchaDelSelector) => void
  initialValue?: string
  /**
   * false en un torneo: el interruptor «Varones / Damas» no se muestra. El torneo apunta a una carta y el tee de cada
   * jugador se toma de la de su género (`resolvePlayerTee`); elegir una carta ahí no cambia nada y confundía (C2, 07-dic).
   */
  conGenero?: boolean
  /**
   * En el paso «Cancha» de un torneo de una ronda: si devuelve true para las fichas de un club de varios recorridos,
   * tocarlo lo elige entero (su primera ficha) en vez de abrir la lista; el paso muestra después la cancha y los nueves
   * (`OpcionesDeRecorrido`). Devuelve false si el paso no sabe ofrecer todas esas fichas: el club se abre como siempre.
   */
  elegirClub?: (fichaIds: string[]) => boolean
  /** El cursor parte en el buscador (sin mover la página): para cuando el usuario tocó «Cambiar» la cancha. */
  enfocarAlAbrir?: boolean
  /** Lo primero bajo el buscador mientras no se escribe (en ronda libre, «Tus últimas rondas»); al buscar, se va. */
  bajoElBuscador?: ReactNode
  /** Favoritas y recientes con el nombre oficial del club («C.G. Los Leones»), no solo el recorrido («Los Leones»). */
  conNombreOficial?: boolean
}

export default function CourseSelector({ onSelect, initialValue, conGenero = true, elegirClub, enfocarAlAbrir = false, bajoElBuscador, conNombreOficial = false }: CourseSelectorProps) {
  const buscadorRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (enfocarAlAbrir) buscadorRef.current?.focus({ preventScroll: true })
  }, [enfocarAlAbrir])
  const {
    allCourses, loading, selectedName, selectedCourse, gender, setGender, searchQuery, searchLoading, favorites,
    recents, expandedClubKey, sortedClubGroups, searchClubGroups, onSearchInput, doSelect, toggleFavorite, isFavorite,
    selectCustom, deseleccionar, handleClubClick, hasSearch, noSearchMatch,
  } = useCourseSelector({ onSelect, initialValue, elegirClub })

  // ── Selected state ──────────────────────────────────────────────────────────

  if (selectedName) {
    return (
      <CanchaElegida
        nombre={selectedName}
        curso={selectedCourse}
        gender={gender}
        conGenero={conGenero}
        onGenero={(g) => {
          setGender(g)
          if (selectedCourse) doSelect(selectedCourse, g)
        }}
        onCambiar={deseleccionar}
      />
    )
  }

  const renderCourseItem = (course: MergedCourse, showClub = true, isSearchResult = false) => (
    <ItemDeCancha
      key={`${course.clubId}_${course.displayName}`}
      course={course}
      showClub={showClub}
      conNombreOficial={conNombreOficial}
      isSearchResult={isSearchResult}
      fav={isFavorite(course.displayName, course.clubId)}
      onElegir={() => doSelect(course, gender)}
      onFavorito={() => toggleFavorite(course)}
    />
  )

  const renderClubItem = (group: ClubGroup) => {
    const key = claveDelClub(group)
    return (
      <ItemDeClub key={key} group={group} expanded={expandedClubKey === key} onAbrir={() => handleClubClick(group)}>
        {group.courses.map((c) => renderCourseItem(c, false, false))}
      </ItemDeClub>
    )
  }

  // ── Open selector ───────────────────────────────────────────────────────────

  return (
    <div
      style={{
        background: C.cardGradient,
        border: `1px solid ${C.goldDim}`,
        borderRadius: 14,
        overflow: 'hidden',
      }}
    >
      {/* ── Search bar (TOP) ── */}
      {/* P19: contraste WCAG AA placeholder, borde definido, icon lupa visible.
          TODO(foundation): reemplazar por <Input variant="search" /> cuando Foundation
          publique el componente. Por ahora usamos tokens inline con el icon inline. */}
      <div style={{ padding: '12px 12px 8px', borderBottom: `1px solid ${C.goldFaint}`, background: C.card }}>
        <div style={{ position: 'relative' }}>
          <span
            aria-hidden="true"
            style={{
              position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)',
              display: 'flex', alignItems: 'center', pointerEvents: 'none',
              color: 'var(--text-2)',
            }}
          >
            {/* Lupa line icon — coherente con sistema line (no emojis, no cartoon). */}
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="7" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </span>
          <input
            ref={buscadorRef}
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchInput(e.target.value)}
            placeholder="Buscar cancha..."
            aria-label="Buscar cancha"
            style={{
              width: '100%',
              padding: '12px 14px 12px 40px',
              fontSize: FONT_SIZE.body,
              color: C.ivory,
              background: C.inputBg,
              border: `2px solid var(--text-3)`,
              borderRadius: 10,
              outline: 'none',
              minHeight: 48,
              boxSizing: 'border-box',
              transition: 'border-color 0.15s',
            }}
            onFocus={(e) => { e.currentTarget.style.borderColor = C.gold }}
            onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--text-3)' }}
          />
        </div>
      </div>
      <div
        style={{
          maxHeight: '50vh',
          overflowY: 'auto',
          padding: '12px 12px 0',
        }}
      >
        {!hasSearch && bajoElBuscador}
        {loading ? (
          <Spinner />
        ) : (
          <>
            {/* ── Favoritas ── */}
            {favorites.length > 0 && !hasSearch && (
              <div style={{ marginBottom: 8 }}>
                <SectionLabel>Favoritas</SectionLabel>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {favorites.map((fav) => {
                    const merged = allCourses.find(
                      c => c.displayName === fav.displayName && c.clubId === fav.clubId
                    ) ?? favToMerged(fav)
                    return renderCourseItem(merged)
                  })}
                </div>
              </div>
            )}

            {/* ── Recientes ── */}
            {recents.length > 0 && !hasSearch && (
              <div style={{ marginBottom: 8 }}>
                <SectionLabel>Recientes</SectionLabel>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {recents.map((rec) => {
                    const merged = allCourses.find(
                      c => c.displayName === rec.displayName && c.clubId === rec.clubId
                    ) ?? favToMerged(rec)
                    return renderCourseItem(merged)
                  })}
                </div>
              </div>
            )}

            {/* ── Search results ── */}
            {hasSearch ? (
              <div style={{ marginBottom: 8 }}>
                <SectionLabel>Resultados</SectionLabel>
                {searchLoading ? (
                  <Spinner />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {searchClubGroups.map((group) => renderClubItem(group))}
                    {noSearchMatch && (
                      <div style={{ padding: '12px 0', textAlign: 'center' }}>
                        <p style={{ fontSize: 13, color: C.tertiary, marginBottom: 8 }}>
                          No se encontraron canchas
                        </p>
                        <button
                          type="button"
                          onClick={selectCustom}
                          style={{
                            width: '100%',
                            padding: '10px 16px',
                            fontSize: 14,
                            color: C.muted,
                            background: 'transparent',
                            border: `1px dashed ${C.tertiary}`,
                            borderRadius: 10,
                            cursor: 'pointer',
                            transition: 'all 0.2s ease',
                            minHeight: 44,
                          }}
                        >
                          Usar &ldquo;{searchQuery}&rdquo; como cancha
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* ── Canchas populares ── */
              <div style={{ marginBottom: 8 }}>
                <SectionLabel>Canchas populares</SectionLabel>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {sortedClubGroups.map((group) => renderClubItem(group))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Search bar moved to top */}
    </div>
  )
}
