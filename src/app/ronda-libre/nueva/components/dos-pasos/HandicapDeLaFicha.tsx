'use client'

import { useState } from 'react'
import { ayudaPasoStyle, segmentadoStyle, segmentoStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { avisoCampoHandicap, leerCampoHandicap, MENSAJE_HANDICAP_UN_DECIMAL, textoCampoHandicap } from '@/golf/handicap-index-range'
import { useCampoHandicap } from '@/hooks/useCampoHandicap'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { CambioDeJugador, JugadorDelPaso2 } from '../../hooks/usePasoDeJugadores'
import { CampoConPlus } from './CampoConPlus'
import { useAvisarBloqueo } from './useAvisarBloqueo'

interface Props {
  jugador: JugadorDelPaso2
  nueva: NuevaRonda
  onCambio: (c: CambioDeJugador) => void
  /** Lo escrito no es un índice ni un HCP que valga: la ficha no se cierra con «Listo». */
  onBloquea: (bloquea: boolean) => void
  enfocar?: boolean
}

/** Su índice, o el HCP con que juega solo esta ronda: manda el que se puso. */
export function HandicapDeLaFicha({ jugador, nueva, onCambio, onBloquea, enfocar }: Props) {
  const [aMano, setAMano] = useState(jugador.hcpManual != null)
  // El texto del HCP es propio (como en la hoja de la clásica): el `null` que manda «15.5» no puede borrar lo escrito.
  const [textoHcp, setTextoHcp] = useState(() => textoCampoHandicap(jugador.hcpManual))
  const onHcpManual = (hcpManual: number | null) => onCambio({ hcpManual })
  const elegir = (mano: boolean) => {
    setAMano(mano)
    onHcpManual(mano ? enteroDe(textoHcp) : null)
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div role="group" aria-label="Hándicap" style={segmentadoStyle}>
        {([false, true] as const).map(mano => (
          <button key={String(mano)} type="button" aria-pressed={aMano === mano} onClick={() => elegir(mano)} style={segmentoStyle(aMano === mano)}>
            {mano ? 'HCP a mano' : 'Índice'}
          </button>
        ))}
      </div>
      {aMano
        ? <CampoHcp jugador={jugador} nueva={nueva} texto={textoHcp} onTexto={t => { setTextoHcp(t); onHcpManual(enteroDe(t)) }} onBloquea={onBloquea} />
        : <CampoIndice jugador={jugador} onIndice={indice => onCambio({ indice })} onBloquea={onBloquea} enfocar={enfocar} />}
    </div>
  )
}

/** El HCP escrito, si es un número entero; «12.5» o «abc» no se juegan. */
function enteroDe(texto: string): number | null {
  const { valor } = leerCampoHandicap(texto)
  return valor != null && Number.isInteger(valor) ? valor : null
}

export function CampoIndice({ jugador, onIndice, onBloquea, enfocar }: {
  jugador: JugadorDelPaso2; onIndice: (i: number | null) => void; onBloquea: (b: boolean) => void; enfocar?: boolean
}) {
  const campo = useCampoHandicap(jugador.indice, onIndice)
  const error = avisoCampoHandicap(campo.texto, { opcional: true, rango: 'indice' })
    ?? (campo.dosDecimales ? MENSAJE_HANDICAP_UN_DECIMAL : campo.bloquea ? 'Falta el número.' : null)
  useAvisarBloqueo(error != null, onBloquea)
  return <CampoConPlus id="ficha-indice" etiqueta="Índice" texto={campo.texto} onTexto={campo.onTexto} teclado="decimal" ejemplo="ej. 18.5" error={error} enfocar={enfocar} />
}

function CampoHcp({ jugador, nueva, texto, onTexto, onBloquea }: {
  jugador: JugadorDelPaso2; nueva: NuevaRonda; texto: string; onTexto: (t: string) => void; onBloquea: (b: boolean) => void
}) {
  const { estado } = leerCampoHandicap(texto)
  const hcp = enteroDe(texto)
  const mal = estado === 'vacio' ? null
    : estado === 'invalido' ? 'Escribe un número entero.'
      : estado === 'incompleto' ? 'Falta el número.'
        : hcp == null ? 'El HCP es un número entero, sin decimales.' : null
  useAvisarBloqueo(mal != null, onBloquea)
  // Ningún índice da ese HCP con este tee: no cierra el paso (el tee se cambia acá mismo) y el botón de la ronda también lo frena.
  const noExiste = hcp != null && nueva.handicap.indiceParaHcp(hcp, jugador.tee).estado === 'fuera-de-rango'
  return (
    <>
      <CampoConPlus
        id="ficha-hcp"
        etiqueta={nueva.forma.holes === 9 ? 'HCP a 18 hoyos' : 'HCP'}
        texto={texto}
        onTexto={onTexto}
        teclado="numeric"
        ejemplo="ej. 14"
        error={mal ?? (noExiste ? 'Ese HCP no existe con este tee.' : null)}
      />
      <p style={ayudaPasoStyle}>Solo para esta ronda.</p>
    </>
  )
}
