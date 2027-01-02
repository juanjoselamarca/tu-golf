'use client'

import { useCallback, useEffect, useState } from 'react'
import { adminCard, adminColors, adminFonts } from '@/components/admin/admin-tokens'
import { FONT_SIZE } from '@/lib/font-size'
import {
  CLAVE_PANTALLA_NUEVA_RONDA, esValorDeInterruptor, pantallaHabilitada, VALORES_DE_LA_PANTALLA, type PantallaDeNuevaRonda,
} from '@/lib/interruptores'

const RUTA = '/api/admin/interruptores'
const SIN_RESPUESTA = 'No se pudo conectar. Intenta de nuevo.'
const TEXTO: Record<PantallaDeNuevaRonda, string> = { apagado: 'Apagada', a_pedido: 'A pedido', todos: 'Para todos' }

/** El cuerpo de la respuesta, o un error con el texto del servidor. */
async function pedir(init?: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetch(RUTA, { cache: 'no-store', ...init }).catch(() => null)
  const cuerpo = (await res?.json().catch(() => null)) as Record<string, unknown> | null
  if (!res?.ok || !cuerpo) throw new Error(typeof cuerpo?.error === 'string' ? cuerpo.error : SIN_RESPUESTA)
  return cuerpo
}

/** Qué pantalla de «Nueva ronda» se abre: se cambia acá, sin promover a producción ni correr SQL. */
export function InterruptorDeNuevaRonda() {
  const [puesto, setPuesto] = useState<PantallaDeNuevaRonda | null>(null)
  const [ocupado, setOcupado] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const hacer = useCallback(async (accion: () => Promise<PantallaDeNuevaRonda>) => {
    setOcupado(true)
    setError(null)
    try {
      setPuesto(await accion())
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setOcupado(false)
    }
  }, [])

  const leer = useCallback(() => hacer(async () => {
    const valor = (await pedir())[CLAVE_PANTALLA_NUEVA_RONDA]
    if (!esValorDeInterruptor(CLAVE_PANTALLA_NUEVA_RONDA, valor)) throw new Error(SIN_RESPUESTA)
    return valor
  }), [hacer])

  useEffect(() => { void leer() }, [leer])

  const cambiar = (valor: PantallaDeNuevaRonda) => {
    if (valor === puesto) return
    void hacer(async () => {
      await pedir({
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clave: CLAVE_PANTALLA_NUEVA_RONDA, valor }),
      })
      return valor
    })
  }

  return (
    <section aria-labelledby="interruptor-nueva-ronda" aria-busy={ocupado}>
      <h2 id="interruptor-nueva-ronda" style={{ ...adminFonts.sectionTitle, fontSize: FONT_SIZE.h2, marginBottom: 16 }}>
        Nueva ronda en dos pasos
      </h2>
      <div style={{ ...adminCard, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div role="group" aria-labelledby="interruptor-nueva-ronda" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {VALORES_DE_LA_PANTALLA.map(valor => {
            const elegido = valor === puesto
            const habilitado = pantallaHabilitada(valor)
            return (
              <button
                key={valor}
                type="button"
                aria-pressed={elegido}
                disabled={ocupado || puesto === null || !habilitado}
                aria-describedby={habilitado ? undefined : 'interruptor-nueva-ronda-nota'}
                onClick={() => cambiar(valor)}
                style={{
                  ...adminFonts.body,
                  flex: '1 1 auto',
                  minHeight: 48,
                  padding: '10px 16px',
                  fontSize: FONT_SIZE.body,
                  fontWeight: elegido ? 700 : 500,
                  color: elegido ? adminColors.bgDeep : adminColors.ivory,
                  background: elegido ? adminColors.gold : 'transparent',
                  border: `1px solid ${elegido ? adminColors.gold : adminColors.border}`,
                  borderRadius: 8,
                  cursor: ocupado ? 'wait' : habilitado ? 'pointer' : 'not-allowed',
                  opacity: ocupado || !habilitado ? 0.6 : 1,
                }}
              >
                {TEXTO[valor]}
              </button>
            )
          })}
        </div>
        <p style={{ ...adminFonts.body, fontSize: FONT_SIZE.small, color: adminColors.gray, margin: 0 }}>
          A pedido: solo con ?pantalla=dos-pasos en el enlace.
        </p>
        {!pantallaHabilitada('todos') && (
          <p id="interruptor-nueva-ronda-nota" style={{ ...adminFonts.body, fontSize: FONT_SIZE.small, color: adminColors.gray, margin: 0 }}>
            {puesto === 'todos'
              ? '«Para todos» está guardado, pero hoy opera como «A pedido»: falta completar la pantalla.'
              : 'Para todos: falta completar la pantalla.'}
          </p>
        )}
        {error && (
          <p role="alert" style={{ ...adminFonts.body, fontSize: FONT_SIZE.small, color: adminColors.red, margin: 0 }}>{error}</p>
        )}
        {error && puesto === null && (
          <button
            type="button"
            onClick={() => void leer()}
            style={{
              ...adminFonts.body, alignSelf: 'flex-start', minHeight: 44, padding: '10px 16px', fontSize: FONT_SIZE.small,
              background: 'transparent', border: `1px solid ${adminColors.border}`, borderRadius: 8, cursor: 'pointer',
            }}
          >
            Reintentar
          </button>
        )}
      </div>
    </section>
  )
}
