'use client'

interface Props {
  categorias: ReadonlyArray<{ id: string; name: string }>
  elegida: string
  onElegir: (id: string) => void
  /** «Equipo» en la copa (Junior/Senior); «Categoría» en el resto. */
  etiqueta: 'Equipo' | 'Categoría'
}

/**
 * A qué equipo (o categoría) entra el jugador que se agrega. Antes no había cómo elegirlo y todo alta caía en la
 * primera categoría: en el Ryder, cada invitado quedaba Junior. Con una sola categoría no hay nada que elegir.
 */
export function SelectorDeEquipoDelAlta({ categorias, elegida, onElegir, etiqueta }: Props) {
  if (categorias.length < 2) return null
  return (
    <div style={{ marginTop: 16 }}>
      <div id="equipo-del-alta" style={{ fontSize: 14, color: 'var(--text-2)', marginBottom: 8 }}>{etiqueta} del jugador que agregas</div>
      <div role="radiogroup" aria-labelledby="equipo-del-alta" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {categorias.map((c) => {
          const activa = c.id === elegida
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={activa}
              onClick={() => onElegir(c.id)}
              style={{
                flex: '1 1 0', minWidth: 120, minHeight: 48, borderRadius: 12, fontSize: 16, fontWeight: activa ? 700 : 500,
                border: `${activa ? 2 : 1}px solid ${activa ? 'var(--brand)' : 'var(--border)'}`,
                background: activa ? 'var(--gold-soft)' : 'var(--bg-surface)', color: 'var(--text)', cursor: 'pointer',
              }}
            >
              {c.name}
            </button>
          )
        })}
      </div>
    </div>
  )
}
