'use client'

import { avisoFaltaElHoyo, avisoFaltaElHoyoDelRival } from './finalizar-copy'

interface AvisoMatchDecididoProps {
  /** `resultadoDelMatchDecidido`: «Benja gana 4&3», «Match empatado». */
  resultado: string
}

/**
 * Match play decidido (4&3): el resultado fijo sobre la barra inferior, justo encima de «Finalizar match». Ocupa el
 * lugar de «Tarjeta completa» (`AvisoTarjetaCompleta`): con el match decidido no queda nada por anotar. Si una
 * corrección devuelve el match a estar vivo, el scorer deja de pintarlo.
 */
/**
 * El motor ya cerró el match pero un hoyo anterior al cierre quedó sin anotar (`hoyoPendienteDelMatch`): los hoyos
 * siguientes dicen «No se juega» y no se ofrece «Finalizar match» hasta anotarlo. Sin este aviso la tarjeta parece
 * trabada. Lleva al hoyo; si el que falta es el del rival (tarjeta individual: cada uno anota lo suyo), solo lo dice.
 */
export function AvisoFaltaHoyoDelMatch({ hoyo, onIr, deQuien }: { hoyo: number; onIr?: (hoyo: number) => void; deQuien?: string }) {
  return (
    <div
      role="status"
      style={{
        flexShrink: 0, padding: '8px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px',
        background: 'var(--bg-surface)', borderTop: '1px solid var(--border)',
      }}
    >
      <span style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text)', minHeight: onIr ? undefined : '44px', display: 'flex', alignItems: 'center' }}>
        {deQuien ? avisoFaltaElHoyoDelRival(hoyo, [deQuien]).title : avisoFaltaElHoyo(hoyo)}
      </span>
      {onIr && <button
        type="button"
        onClick={() => onIr(hoyo)}
        style={{
          minHeight: '44px', padding: '0 16px', borderRadius: '12px', border: '1px solid rgba(196,153,42,0.4)',
          background: 'transparent', color: 'var(--brand-on-bg)', fontSize: '14px', fontWeight: 600, whiteSpace: 'nowrap',
          cursor: 'pointer', touchAction: 'manipulation',
        }}
      >Ir al hoyo {hoyo}</button>}
    </div>
  )
}

export function AvisoMatchDecidido({ resultado }: AvisoMatchDecididoProps) {
  return (
    <div
      role="status"
      style={{
        flexShrink: 0, padding: '10px 16px', textAlign: 'center',
        background: 'var(--bg-surface)', borderTop: '1px solid var(--border)',
      }}
    >
      <div style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-2)' }}>
        Match terminado
      </div>
      <div style={{ marginTop: '2px', fontSize: '17px', fontWeight: 700, color: 'var(--brand-on-bg)', lineHeight: 1.25 }}>
        {resultado}
      </div>
    </div>
  )
}
