'use client'

// Hoja «¿Reabrir …?» de una tarjeta finalizada (torneo en juego): confirma antes de quitarle lo oficial al resultado.
// El error va dentro de la hoja, nunca en una franja; «Reabrir» queda para reintentar.

import { BottomSheet } from '@/components/ui/BottomSheet'
import { Button } from '@/components/ui/Button'
import type { UseReabrirTarjetaReturn } from '../hooks/useReabrirTarjeta'
import { FONT_SIZE } from '@/lib/font-size'

export const TEXTO_REABRIR = 'El resultado deja de ser oficial hasta que se vuelva a finalizar.'

export function ReabrirTarjetaSheet({ reabrir }: { reabrir: UseReabrirTarjetaReturn }) {
  const { tarjeta, envio } = reabrir
  if (!tarjeta) return null
  const enviando = envio.estado === 'enviando'
  return (
    <BottomSheet abierto onCerrar={reabrir.cerrar} etiqueta={`Reabrir ${tarjeta.nombre}`}>
      <h2 style={{ margin: '0 0 6px', fontSize: FONT_SIZE.h2, fontWeight: 600, color: 'var(--text)', overflowWrap: 'anywhere' }}>
        ¿Reabrir {tarjeta.nombre}?
      </h2>
      <p style={{ margin: '0 0 16px', fontSize: FONT_SIZE.body, lineHeight: 1.45, color: 'var(--text-2)' }}>{TEXTO_REABRIR}</p>
      {envio.estado === 'error' && (
        <p role="alert" style={{ margin: '0 0 14px', fontSize: FONT_SIZE.body, fontWeight: 600, lineHeight: 1.4, color: 'var(--status-closed-fg)' }}>
          {envio.mensaje}
        </p>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <Button type="button" variant="commit" size="lg" fullWidth loading={enviando} disabled={enviando} onClick={() => { void reabrir.confirmar() }}>
          Reabrir
        </Button>
        <Button type="button" variant="nav" size="lg" fullWidth onClick={reabrir.cerrar}>Cancelar</Button>
      </div>
    </BottomSheet>
  )
}
