'use client'

import { useState } from 'react'
import { sinTeesParaElGenero } from '@/golf/courses/tee-solo-damas'
import { campoGrandeStyle, etiquetaPasoStyle } from '@/app/organizador/nuevo/pasos/estilos'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import { tieneMalElIndice, type CambioDeJugador, type JugadorDelPaso2 } from '../../hooks/usePasoDeJugadores'
import { AvisosDeLaCancha, NotaDeDatosParciales } from '../pantalla/AvisosDeLaCancha'
import { ErrorDelCampo } from './CampoConPlus'
import { CampoIndice, HandicapDeLaFicha } from './HandicapDeLaFicha'
import { ResultadoDeLaFicha } from './ResultadoDeLaFicha'
import { leFaltaElRojo } from '../RojoNoCargo'
import { TeeDeLaFicha } from './TeeDeLaFicha'
import { useAvisarBloqueo } from './useAvisarBloqueo'

interface Props {
  jugador: JugadorDelPaso2
  nueva: NuevaRonda
  onCambio: (c: CambioDeJugador) => void
  onBloquea: (bloquea: boolean) => void
  /** El cursor parte en el índice: lo primero que se le pide a un invitado nuevo. */
  enfocar?: boolean
}

/**
 * Los datos de un jugador: nombre y teléfono si es un invitado, su índice o su HCP a mano, y su tee. La misma ficha para el
 * creador, para alguien con cuenta y para un invitado: a los tres se les puede poner el índice. Se monta una por jugador (`key`).
 */
export function FichaDeJugador({ jugador, nueva, onCambio, onBloquea, enfocar }: Props) {
  const neto = nueva.form.modo === 'neto'
  // En gross el tee no cambia el score: se elige solo si falta (sin él la ronda no se crea).
  // Si faltaba al abrir la ficha se queda a la vista: que no desaparezca bajo el dedo al elegirlo.
  const [faltaba] = useState(jugador.tee == null)
  // Lo mismo con un índice fuera de rango, que frena la ronda en cualquier modo.
  const [indiceMalo] = useState(tieneMalElIndice(jugador, neto))
  const pideTee = faltaba || jugador.tee == null || (neto && (nueva.tees.length > 1 || leFaltaElRojo(nueva.setup, jugador.genero)))
  const noHayTees = sinTeesParaElGenero(nueva.tees, jugador.genero)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {!jugador.esCreador && !jugador.conCuenta && <CampoNombre nombre={jugador.nombre} onNombre={nombre => onCambio({ nombre })} onBloquea={onBloquea} />}
      {neto
        ? <HandicapDeLaFicha jugador={jugador} nueva={nueva} onCambio={onCambio} onBloquea={onBloquea} enfocar={enfocar} />
        : indiceMalo && <CampoIndice jugador={jugador} onIndice={indice => onCambio({ indice })} onBloquea={onBloquea} enfocar={enfocar} />}
      <AvisosDeLaCancha setup={{ ...nueva.setup, details: null }} />
      {noHayTees && <NotaDeDatosParciales />}
      {pideTee && !noHayTees && nueva.tees.length > 0 && <TeeDeLaFicha tees={nueva.tees} genero={jugador.genero} tee={jugador.tee} onTee={tee => onCambio({ tee })} setup={nueva.setup} />}
      {neto && <ResultadoDeLaFicha jugador={jugador} nueva={nueva} />}
      {jugador.telefono != null && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="ficha-telefono" style={etiquetaPasoStyle}>Teléfono (opcional)</label>
          <input
            id="ficha-telefono"
            type="tel"
            autoComplete="off"
            placeholder="WhatsApp, para mandarle la ronda"
            value={jugador.telefono}
            onChange={e => onCambio({ telefono: e.target.value })}
            style={campoGrandeStyle}
          />
        </div>
      )}
    </div>
  )
}

/** El nombre de un invitado. Vacío no se manda: una fila sin nombre no viaja a la ronda y el jugador desaparecería. */
function CampoNombre({ nombre, onNombre, onBloquea }: { nombre: string; onNombre: (n: string) => void; onBloquea: (b: boolean) => void }) {
  const [texto, setTexto] = useState(nombre)
  const falta = texto.trim() === ''
  useAvisarBloqueo(falta, onBloquea)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label htmlFor="ficha-nombre" style={etiquetaPasoStyle}>Nombre</label>
      <input
        id="ficha-nombre"
        type="text"
        autoComplete="off"
        value={texto}
        onChange={e => { setTexto(e.target.value); if (e.target.value.trim()) onNombre(e.target.value) }}
        aria-invalid={falta}
        aria-describedby={falta ? 'ficha-nombre-error' : undefined}
        style={campoGrandeStyle}
      />
      {falta && <ErrorDelCampo id="ficha-nombre-error">Falta el nombre.</ErrorDelCampo>}
    </div>
  )
}
