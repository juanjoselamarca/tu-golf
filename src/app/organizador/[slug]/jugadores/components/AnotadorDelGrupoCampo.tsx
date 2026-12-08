'use client'

import {
  COPY_NO_SALE_CON_EL_GRUPO, COPY_SALIDA_SIN_CUENTAS, COPY_SIN_ANOTADOR, COPY_SIN_ANOTADOR_DETALLE, type CandidatoAAnotar,
} from '@/lib/data/tournaments/anotador-antes-de-iniciar'
import { unirNombres } from '@/golf/ronda-libre/juego-en-vivo'
import { inputStyle } from '../styles'

interface Props {
  grupoId: string
  nombre: string
  anotadorUserId: string | null
  candidatos: readonly CandidatoAAnotar[]
  /** El nombre del anotador guardado, para mostrarlo también cuando ya no sale con este grupo. */
  nombreDelElegido: string | null
  guardando: boolean
  /** Otro grupo se está guardando: este espera. */
  enEspera: boolean
  onElegir: (grupoId: string, userId: string | null) => void
  /** Los otros grupos de su salida: el selector es de la salida entera (uno por salida). */
  otros?: readonly string[]
  /** Nadie de la salida tiene cuenta: «Sin anotador» se explica con el organizador o el papel. */
  sinCuentas?: boolean
}


/** Un grupo que comparte salida y no lleva el selector: dice quién la anota y dónde se elige. */
export function AnotadorDeLaSalida({ grupoId, primero, nombreDelElegido, fuera, sinCuentas = false }: {
  grupoId: string; primero: string; nombreDelElegido: string | null; fuera: boolean
  /** Nadie de la salida tiene cuenta: no hay a quién elegir salvo el organizador. */
  sinCuentas?: boolean
}) {
  return (
    <p data-testid={`anotador-de-${grupoId}`} style={{ margin: '10px 0 0', fontSize: '13px', lineHeight: 1.45, color: fuera ? 'var(--error-fg)' : 'var(--text-2)' }}>
      {fuera
        ? `Su anotador ya no sale con este grupo. Elige quién anota en ${primero} (misma salida).`
        : nombreDelElegido
          ? <>Lo anota <strong style={{ color: 'var(--text)' }}>{nombreDelElegido}</strong>, igual que {primero} (misma salida).</>
          : sinCuentas
            ? `${COPY_SALIDA_SIN_CUENTAS} (misma salida que ${primero}).`
            : `Sin anotador, igual que ${primero} (misma salida): ${COPY_SIN_ANOTADOR_DETALLE.toLowerCase()}`}
    </p>
  )
}

/** «Anota»: quién lleva la tarjeta del grupo y de los otros de su salida (uno por salida). Antes de iniciar, en el paso Grupos. */
export function AnotadorDelGrupoCampo({ grupoId, nombre, anotadorUserId, candidatos, nombreDelElegido, guardando, enEspera, onElegir, otros = [], sinCuentas = false }: Props) {
  const fuera = anotadorUserId != null && !candidatos.some((c) => c.userId === anotadorUserId)
  return (
    <label style={{ display: 'block', marginTop: '10px', fontSize: '13px', color: 'var(--text-2)' }}>
      {otros.length > 0 ? `Anota la salida (con ${unirNombres(otros)})` : 'Anota'}
      <select
        aria-label={`Quién anota ${nombre}`}
        data-testid={`anotador-de-${grupoId}`}
        value={anotadorUserId ?? ''}
        disabled={guardando || enEspera}
        onChange={(e) => onElegir(grupoId, e.target.value || null)}
        style={{ ...inputStyle, display: 'block', width: '100%', minHeight: '44px', marginTop: '6px', opacity: guardando ? 0.6 : 1 }}
      >
        <option value="">{COPY_SIN_ANOTADOR}</option>
        {candidatos.map((c) => (
          <option key={c.userId} value={c.userId}>{c.grupo ? `${c.nombre} · ${c.grupo}` : c.nombre}</option>
        ))}
        {/* Quedó elegido alguien que ya no sale con este grupo (cambió la hora o el grupo): se muestra, no se esconde. */}
        {fuera && <option value={anotadorUserId}>{nombreDelElegido ?? 'Alguien'} · {COPY_NO_SALE_CON_EL_GRUPO}</option>}
      </select>
      {anotadorUserId == null && (
        <span style={{ display: 'block', marginTop: '6px', fontSize: '13px', color: 'var(--text-2)' }}>
          {sinCuentas ? `${COPY_SALIDA_SIN_CUENTAS}.` : COPY_SIN_ANOTADOR_DETALLE}
        </span>
      )}
      {fuera && (
        <span role="alert" style={{ display: 'block', marginTop: '6px', fontSize: '13px', color: 'var(--error-fg)' }}>
          Elige a alguien de esta salida para poder iniciar.
        </span>
      )}
    </label>
  )
}
