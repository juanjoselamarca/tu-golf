'use client'

import { BottomSheet } from '@/components/ui/BottomSheet'
import { Check, X } from '@/components/icons'
import type { ItemDeChequeo, ListaDeChequeoDeInicio, PasoDondeSeArregla } from '@/lib/data/tournaments/lista-de-chequeo-de-inicio'

interface Props {
  abierto: boolean
  onCerrar: () => void
  /** null mientras los grupos no se leen: no se afirma nada ni se deja iniciar. */
  lista: ListaDeChequeoDeInicio | null
  /** Iniciando o preparando el inicio. */
  ocupado: boolean
  onElegir: (paso: PasoDondeSeArregla) => void
  onIniciar: () => void
  /** La lectura que la lista necesita falló (los tees): se dice y se reintenta, en vez de «Revisando…» para siempre. */
  errorDeLectura?: { texto: string; onReintentar: () => void } | null
}

/**
 * Hoja «Iniciar torneo» (diseño v26): qué está listo y qué falta, ítem por ítem, con «Elegir» para ir a arreglarlo.
 * El botón queda gris mientras algo bloquee (la misma regla que la ruta de inicio, `listaDeChequeoDeInicio`). Su
 * toque ES la confirmación: los sin índice ya se nombran en la lista.
 */
export function RevisarEIniciarSheet({ abierto, onCerrar, lista, ocupado, onElegir, onIniciar, errorDeLectura = null }: Props) {
  const bloqueado = lista == null || lista.items.some((i) => i.bloquea)
  const habilitado = !bloqueado && !ocupado
  return (
    <BottomSheet abierto={abierto} onCerrar={onCerrar} etiqueta="Iniciar torneo">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h2 style={{ fontSize: 19, fontWeight: 700, margin: 0, color: 'var(--text)' }}>Iniciar torneo</h2>
        <button type="button" onClick={onCerrar} aria-label="Cerrar" style={{ width: 44, height: 44, display: 'grid', placeItems: 'center', background: 'none', border: 'none', color: 'var(--text)', cursor: 'pointer', marginRight: -10 }}>
          <X size={22} />
        </button>
      </div>
      {lista == null && errorDeLectura ? (
        <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, margin: '2px 0 16px', color: 'var(--error-fg)', fontSize: 14 }}>
          <span>{errorDeLectura.texto}</span>
          <button type="button" onClick={errorDeLectura.onReintentar} style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid var(--surface-border-strong)', background: 'var(--bg-surface)', color: 'var(--text)', fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>Reintentar</button>
        </div>
      ) : (
        <p style={{ margin: '2px 0 16px', color: 'var(--text-2)', fontSize: 14 }}>{lista ? lista.resumen : 'Revisando…'}</p>
      )}

      {lista && (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
          {lista.items.map((item, k) => (
            <FilaDeChequeo key={item.clave} item={item} primera={k === 0} onElegir={onElegir} />
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={onIniciar}
        disabled={!habilitado}
        aria-busy={ocupado}
        style={{
          width: '100%', minHeight: 52, marginTop: 20, borderRadius: 12, border: 'none', fontSize: 16, fontWeight: 700,
          background: habilitado ? 'var(--brand-on-bg)' : 'var(--surface-soft)',
          color: habilitado ? 'var(--on-brand-on-bg)' : 'var(--text-2)',
          cursor: habilitado ? 'pointer' : 'not-allowed',
        }}
      >
        {ocupado ? 'Iniciando…' : 'Iniciar torneo'}
      </button>
    </BottomSheet>
  )
}

function FilaDeChequeo({ item, primera, onElegir }: { item: ItemDeChequeo; primera: boolean; onElegir: (p: PasoDondeSeArregla) => void }) {
  const estado = item.ok ? 'listo' : item.bloquea ? 'falta' : 'aviso'
  return (
    <li data-estado={estado} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', minHeight: 56, borderTop: primera ? 'none' : '1px solid var(--border)' }}>
      <IconoDeEstado estado={estado} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 16, color: 'var(--text)' }}>{item.titulo}</div>
        {item.detalle && <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 2, lineHeight: 1.4 }}>{item.detalle}</div>}
      </div>
      {!item.ok && item.pestana && (
        <button
          type="button"
          onClick={() => onElegir(item.pestana as PasoDondeSeArregla)}
          aria-label={`Elegir: ${item.titulo}`}
          style={{ minHeight: 44, padding: '0 16px', borderRadius: 12, border: '1px solid var(--brand-on-bg)', background: 'transparent', color: 'var(--brand-on-bg)', fontWeight: 700, fontSize: 15, cursor: 'pointer', flexShrink: 0 }}
        >
          Elegir
        </button>
      )}
    </li>
  )
}

const COLOR_DEL_ESTADO = { listo: 'var(--status-live-fg)', falta: 'var(--error-fg)', aviso: 'var(--brand-on-bg)' } as const
const NOMBRE_DEL_ESTADO = { listo: 'Listo', falta: 'Falta', aviso: 'Aviso' } as const

function IconoDeEstado({ estado }: { estado: keyof typeof COLOR_DEL_ESTADO }) {
  const color = COLOR_DEL_ESTADO[estado]
  return (
    <span role="img" aria-label={NOMBRE_DEL_ESTADO[estado]} style={{ display: 'grid', placeItems: 'center', width: 24, flexShrink: 0, color }}>
      {estado === 'listo' ? (
        <Check size={22} />
      ) : (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" />
          <path d="M12 7.5v5.5M12 16.5v.01" />
        </svg>
      )}
    </span>
  )
}
