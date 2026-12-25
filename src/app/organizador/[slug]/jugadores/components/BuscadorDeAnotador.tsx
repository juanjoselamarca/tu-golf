'use client'

import { useEffect, useId, useRef, type CSSProperties } from 'react'
import { Button } from '@/components/ui/Button'
import { PROFILE_SEARCH_MIN_CHARS } from '@/lib/profile-search'
import { motivoImpideAnotar } from '@/golf/torneo/salidas'
import { inputStyle } from '../styles'
import { useProfileSearch, type Profile } from '../hooks/useProfileSearch'
import { EstadoBusquedaPerfil } from './EstadoBusquedaPerfil'
import { FONT_SIZE } from '@/lib/font-size'

const fila: CSSProperties = { display: 'flex', alignItems: 'center', gap: '12px', minHeight: '48px', borderTop: '1px solid var(--border)' }
const nombre: CSSProperties = { flex: 1, minWidth: 0, overflowWrap: 'anywhere', fontSize: FONT_SIZE.body, color: 'var(--text)' }
const detalle: CSSProperties = { display: 'block', fontSize: FONT_SIZE.caption, color: 'var(--text-2)' }

interface Props {
  grupo: string
  /** null = se puede elegir; un texto = por qué no (`motivoParaNoAnotarElGrupo`). Si juega en otra salida no se elige;
   *  si solo se llama igual que un inscrito sin cuenta, se avisa y se puede «Elegir igual» (`motivoImpideAnotar`). */
  motivoParaNoElegir: (perfil: Pick<Profile, 'id' | 'name'>) => string | null
  onElegir: (perfil: Pick<Profile, 'id' | 'name'>) => void
  onCancelar: () => void
}

/**
 * Buscar a cualquier cuenta de Golfers+ para que anote la salida: un padre, un caddie o un jugador que quedó inscrito
 * sin su cuenta (inbox Juanjo 09-dic: «se tiene que poder asignar a un usuario con cuenta aunque el nombre no sea
 * exactamente igual»). Busca por nombre o email (`useProfileSearch`, la misma API que inscribir).
 */
export function BuscadorDeAnotador({ grupo, motivoParaNoElegir, onElegir, onCancelar }: Props) {
  const id = useId()
  const entrada = useRef<HTMLInputElement>(null)
  const { search, setSearch, results, searching, failed, showResults, setShowResults } = useProfileSearch()
  useEffect(() => { entrada.current?.focus() }, [])
  const visibles = showResults && search.trim().length >= PROFILE_SEARCH_MIN_CHARS && !searching ? results : []

  return (
    <div data-testid="buscador-de-anotador" style={{ marginTop: '8px' }}>
      <label htmlFor={`${id}-q`} style={{ display: 'block', fontSize: FONT_SIZE.caption, color: 'var(--text-2)' }}>
        Busca quién anota {grupo}
      </label>
      <input
        ref={entrada}
        id={`${id}-q`}
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onFocus={() => setShowResults(true)}
        placeholder="Nombre o email"
        autoComplete="off"
        enterKeyHint="search"
        style={{ ...inputStyle, display: 'block', width: '100%', minHeight: '44px', marginTop: '6px' }}
      />
      <EstadoBusquedaPerfil
        search={search} searching={searching} failed={failed} abierto={showResults} cantidad={results.length}
        sinResultados={`Nadie con cuenta se llama «${search.trim()}». Debe crear su cuenta en Golfers+ para anotar.`}
      />
      {visibles.length > 0 && (
        <ul aria-label="Resultados" style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
          {visibles.map((p) => {
            const motivo = motivoParaNoElegir({ id: p.id, name: p.name })
            const impide = motivoImpideAnotar(motivo)
            return (
              <li key={p.id} style={fila}>
                <span style={nombre}>
                  {p.name}
                  {p.email && <span style={detalle}>{p.email}</span>}
                  {motivo && !impide && <span style={detalle}>{motivo}</span>}
                </span>
                {impide
                  ? <span style={{ ...detalle, flexShrink: 0, maxWidth: '40%', textAlign: 'right' }}>{motivo}</span>
                  : <Button variant="nav" onClick={() => onElegir({ id: p.id, name: p.name })}>{motivo ? 'Elegir igual' : 'Elegir'}</Button>}
              </li>
            )
          })}
        </ul>
      )}
      <div style={{ marginTop: '8px' }}>
        <Button variant="ghost" onClick={onCancelar}>Cancelar</Button>
      </div>
    </div>
  )
}
