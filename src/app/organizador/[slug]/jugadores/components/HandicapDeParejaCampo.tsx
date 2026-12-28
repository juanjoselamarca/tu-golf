'use client'
// components/HandicapDeParejaCampo.tsx
//
// Caja «HCP» de una pareja en su tarjeta del panel (LB Open, canvas Parejas aprobado). El número va en la escala del
// HCP visible del torneo (`pareja.hoyos`): 18 por regla general (Juanjo 12-nov), o los 9 que se juegan en una copa de 9
// hoyos del LB Open (excepción Juanjo 8-dic: ahí se juega tal cual). El calculado (35/15) va sobrio; el que fija el comité, en dorado con lápiz y con el
// calculado al lado para volver a él. En una ronda de 9 la pareja juega el de la dificultad de esos hoyos: eso lo
// resuelve el inicio, aquí no se muestra otro número.

import { aclaracionDeLosHoyos } from '@/golf/torneo/hcp-visible-del-torneo'
import { useState } from 'react'
import { Pencil } from '@/components/icons'
import {
  esHandicapDelComiteValido,
  handicapDeClubDesdeTexto,
  handicapDelComiteMaximo,
  textoDeHandicapDeClub,
} from '@/golf/ronda-libre/equipos-de-club'
import { useReemplazoAlEnfocar } from '@/lib/reemplazo-al-enfocar'
import type { GuardarHandicap, HandicapDePareja } from '../hooks/useHandicapDeParejas'
import { FONT_SIZE } from '@/lib/font-size'

interface Props {
  grupoId: string
  nombre: string
  pareja: HandicapDePareja | undefined
  /** Torneo sin empezar y pareja sin tarjeta: se puede fijar. Si no, solo se muestra. */
  editable: boolean
  guardar: GuardarHandicap
  /** Integrantes del grupo: el trío de un scramble de parejas (trio-de-parejas.ts) dice «HCP equipo», no «pareja». */
  jugadores?: number
}

const textoDe = (v: number | null | undefined) => (v == null ? '' : String(v))

export function HandicapDeParejaCampo({ grupoId, nombre, pareja, editable, guardar, jugadores = 2 }: Props) {
  const calculado = pareja?.calculado ?? null
  const comite = pareja?.comite ?? null
  const hoyos = pareja?.hoyos ?? 18
  // El nueve que se juega (1 o 10); sin la salida no se nombra un nueve que podría ser el otro, pero sí la escala de 9.
  const escala = aclaracionDeLosHoyos(hoyos, pareja?.hoyoInicio ?? null)
  const vigente = comite ?? calculado
  // Lo escrito y aún sin confirmar. Sin borrador el campo muestra lo que dice el servidor: una relectura (p. ej. tras
  // asignar tees) no borra lo que el comité está escribiendo, y tras cualquier guardado se ve el número vigente.
  const [borrador, setBorrador] = useState<string | null>(null)
  const texto = editable ? (borrador ?? textoDe(vigente)) : textoDe(vigente)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [textoFueraDeRango, setTextoFueraDeRango] = useState(false)
  // Viene prellenado con el calculado: lo que el comité escribe lo reemplaza («3» + «5» no es «35»).
  const reemplazo = useReemplazoAlEnfocar()
  // Un borrador solo vale mientras se puede confirmar: si el campo deja de ser editable (lectura caída, torneo iniciado),
  // se descarta para que no reaparezca después como si fuera el número guardado (ajuste en el render).
  // Con eso también se va un error viejo: sobre un campo de solo lectura no hay nada que corregir.
  if (!editable && (borrador !== null || error !== null)) {
    setBorrador(null)
    setError(null)
    setTextoFueraDeRango(false)
  }

  const confirmar = async (valor: number | null) => {
    setError(null)
    setTextoFueraDeRango(false)
    setGuardando(true)
    const err = await guardar(grupoId, valor)
    setGuardando(false)
    // Guardado o rechazado, el campo vuelve a lo que dice el servidor.
    setBorrador(null)
    if (err) setError(err)
    // Si el foco sigue en el campo (p. ej. tras «Usar calculado»), lo próximo que se escriba reemplaza el número nuevo.
    reemplazo.rearmar()
  }

  const alSalir = () => {
    // Sin nada escrito no hay qué guardar; con un guardado en vuelo, ese manda (su respuesta limpia el borrador).
    if (borrador === null || guardando) return
    const valor = handicapDeClubDesdeTexto(texto)
    // Vacío = sin número del comité (vuelve al calculado).
    if (valor === null) return void confirmar(null)
    if (!esHandicapDelComiteValido(valor, hoyos)) {
      const tope = handicapDelComiteMaximo(hoyos)
      setError(`Va de 0 a ${tope}, sin decimales.`)
      setTextoFueraDeRango(true)
      return
    }
    void confirmar(valor)
  }

  if (!pareja && !editable) return null
  const delComite = comite !== null

  return (
    <div style={{ borderTop: '1px solid var(--border)', marginTop: '6px', paddingTop: '10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: FONT_SIZE.caption, fontWeight: 500, color: 'var(--text-2)' }}>
            HCP {jugadores > 2 ? 'equipo' : 'pareja'}{escala ? ` · ${escala}` : ''}
          </div>
          {delComite && (
            <div style={{ fontSize: FONT_SIZE.caption, color: 'var(--text-2)', marginTop: '2px', whiteSpace: 'nowrap' }}>
              Comité{calculado !== null ? ` · calculado ${calculado}` : ''}
            </div>
          )}
          {delComite && editable && (
            <button
              type="button"
              // Sin esto, tocarlo con el campo editado dispara primero el blur (guarda lo escrito) y el toque se pierde.
              // (Pointer y mouse: no todos los navegadores respetan el preventDefault de uno solo para el foco.)
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void confirmar(null)}
              disabled={guardando}
              style={{
                minHeight: '44px', padding: '0', marginTop: '2px', border: 'none', background: 'transparent',
                color: 'var(--brand-on-bg)', fontSize: FONT_SIZE.caption, fontWeight: 600, whiteSpace: 'nowrap',
                cursor: guardando ? 'wait' : 'pointer',
              }}
            >
              Usar calculado
            </button>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
          <label
            style={{
              position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              width: '64px', height: '48px', borderRadius: '10px',
              // Error (fuera de rango o rechazado): borde de error, aunque el número vigente sea del comité.
              border: error ? '1.5px solid var(--error-fg)' : delComite ? '1.5px solid var(--brand)' : '1px solid var(--border-md)',
              background: delComite ? 'rgba(196,153,42,0.12)' : 'var(--bg-surface)',
              opacity: guardando ? 0.6 : 1,
            }}
          >
            {delComite && (
              <Pencil size={11} aria-hidden style={{ position: 'absolute', top: '5px', right: '5px', color: 'var(--brand-on-bg)' }} />
            )}
            <input
              aria-label={`Hándicap de ${nombre} (${hoyos} hoyos)`}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `hcp-pareja-error-${grupoId}` : undefined}
              inputMode="numeric"
              enterKeyHint="done"
              value={texto}
              placeholder="—"
              readOnly={!editable || guardando}
              onChange={(e) => {
                setError(null)
                setTextoFueraDeRango(false)
                setBorrador(textoDeHandicapDeClub(reemplazo.textoDelCambio(e)))
              }}
              onFocus={editable ? reemplazo.onFocus : undefined}
              onMouseUp={editable ? reemplazo.onMouseUp : undefined}
              onBlur={() => {
                reemplazo.alSalir()
                if (editable) alSalir()
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
              style={{
                width: '100%', height: '100%', border: 'none', background: 'transparent', textAlign: 'center',
                fontFamily: 'inherit', fontSize: FONT_SIZE.h2, fontWeight: 600,
                fontVariantNumeric: 'tabular-nums', color: 'var(--text)', outline: 'none',
                cursor: editable ? 'text' : 'default',
              }}
            />
          </label>
        </div>
      </div>
      {error && (
        <div id={`hcp-pareja-error-${grupoId}`} role="alert" style={{ fontSize: FONT_SIZE.caption, color: 'var(--error-fg)', marginTop: '6px' }}>
          {textoFueraDeRango ? `${error} Queda ${vigente ?? 'sin número'}.` : error}
        </div>
      )}
    </div>
  )
}
