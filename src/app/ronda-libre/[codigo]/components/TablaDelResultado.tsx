// La tabla de una ronda CERRADA (#1294, diseño aprobado por Juanjo el 31-dic-2026): los totales, el primer lugar
// destacado y un «+» por fila que abre la tarjeta. Individual y equipos usan esta misma; las columnas y los números son
// los de la imagen que se comparte (`imagen-de-la-ronda.ts`), así que nunca dicen otra cosa.
import type { ReactNode } from 'react'
import { MasMenos } from '@/components/scorecard/MasMenos'

export interface FilaDelResultado {
  id: string
  /** null: no compite por un puesto (jugó solo, sin hándicap, no anotó). */
  posicion: string | null
  nombre: string
  /** Debajo del nombre: los integrantes de un equipo y su HCP. */
  detalle?: ReactNode
  /** Una por columna, en el mismo orden; la última es el número protagonista. */
  celdas: ReactNode[]
  gana: boolean
  /** Sin hoyos anotados no hay tarjeta que abrir. */
  conTarjeta: boolean
}

interface Props {
  /** Lo que la fila destacada no dice sola: «Empate», «Contra el par», por qué no hay ganador. */
  nota?: string
  /** Rótulo de la columna del nombre. */
  quien: 'Jugador' | 'Equipo'
  columnas: readonly string[]
  filas: readonly FilaDelResultado[]
  abierta: string | null
  onAbrir: (id: string) => void
  renderTarjeta: (id: string) => ReactNode
}

const NUMERO = { textAlign: 'right', whiteSpace: 'nowrap' } as const

export function TablaDelResultado({ nota, quien, columnas, filas, abierta, onAbrir, renderTarjeta }: Props) {
  const grilla = {
    display: 'grid', columnGap: '6px', alignItems: 'center', width: '100%',
    gridTemplateColumns: `26px minmax(0, 1fr) ${columnas.map((c, i) => (c === 'HCP' ? '32px' : i === columnas.length - 1 ? '48px' : '44px')).join(' ')} 20px`,
    padding: '0 16px',
  } as const

  return (
    <div style={{ background: 'var(--bg-surface)', borderBlock: '1px solid var(--border)', margin: '0 -16px 16px' }}>
      {nota && <p style={{ fontSize: '14px', color: 'var(--text-2)', margin: 0, padding: '14px 16px 0' }}>{nota}</p>}
      <div data-testid="columnas-del-resultado" style={{ ...grilla, minHeight: '40px', fontSize: '13px', color: 'var(--text-2)' }}>
        <span className="sr-only">Posición</span>
        <span style={{ gridColumn: 2 }}>{quien}</span>
        {columnas.map(c => <span key={c} style={{ ...NUMERO, whiteSpace: 'normal', lineHeight: 1.1 }}>{c}</span>)}
      </div>

      {filas.map(f => {
        const estaAbierta = f.conTarjeta && abierta === f.id
        const gris = f.gana ? 'var(--ivory-muted)' : 'var(--text-2)'
        const celdas = (
          <>
            <span data-testid="posicion" className="num" style={{ fontSize: '14px', color: gris, whiteSpace: 'nowrap' }}>{f.posicion ?? ''}</span>
            <span style={{ minWidth: 0, padding: '10px 0' }}>
              <span style={{ display: 'block', fontSize: '16px', fontWeight: f.gana ? 700 : 500, lineHeight: 1.2, overflowWrap: 'anywhere' }}>{f.nombre}</span>
              {f.detalle && <span style={{ display: 'block', fontSize: '13px', color: gris, marginTop: '2px' }}>{f.detalle}</span>}
            </span>
            {f.celdas.map((celda, i) => {
              const principal = i === f.celdas.length - 1
              return (
                <span key={columnas[i]} className="num" data-testid={principal ? 'principal' : undefined} style={{
                  ...NUMERO, fontSize: principal ? '18px' : '14px', fontWeight: principal ? 700 : 400,
                  color: !principal ? gris : f.gana ? 'var(--gold)' : 'inherit',
                }}>{celda}</span>
              )
            })}
            {/* Sin `aria-label`: taparía el puesto y los números al lector de pantalla. */}
            {f.conTarjeta && <span className="sr-only">Ver tarjeta</span>}
            {f.conTarjeta && <MasMenos abierta={estaAbierta} color={f.gana ? 'var(--gold)' : undefined} />}
          </>
        )
        const fila = {
          ...grilla, minHeight: '60px', border: 'none', borderTop: `1px solid ${f.gana ? 'rgba(243,239,230,0.16)' : 'var(--border)'}`, textAlign: 'left', font: 'inherit',
          background: f.gana ? 'var(--bg-deep)' : 'transparent', color: f.gana ? 'var(--ivory)' : 'var(--text)',
        } as const
        return (
          <div key={f.id} data-testid="fila-del-resultado" data-gana={f.gana}>
            {f.conTarjeta ? (
              <button
                type="button"
                onClick={() => onAbrir(f.id)}
                aria-expanded={estaAbierta}
                style={{ ...fila, cursor: 'pointer' }}
              >{celdas}</button>
            ) : <div style={fila}>{celdas}</div>}
            {estaAbierta && <div style={{ background: 'var(--surface-soft)', padding: '8px 12px 16px' }}>{renderTarjeta(f.id)}</div>}
          </div>
        )
      })}
    </div>
  )
}
