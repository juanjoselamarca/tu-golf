'use client'

import { useRef, type ReactNode } from 'react'
import { campoGrandeStyle, etiquetaPasoStyle } from '@/app/organizador/nuevo/pasos/estilos'
import { FONT_SIZE } from '@/lib/font-size'
import type { Elegido } from '../../hooks/useAgregarJugadores'
import type { NuevaRonda } from '../../hooks/useNuevaRonda'
import type { PasoDeJugadores } from '../../hooks/usePasoDeJugadores'
import type { Navegacion } from '../../hooks/useVistaDeNuevaRonda'
import { nombresDelTeeDeCadaUno } from '../pantalla/nombre-de-tee'
import { Seccion } from '../pantalla/Seccion'
import { CabeceraDeVista } from './CabeceraDeVista'
import { FilaDeInvitado, FilaParaElegir } from './FilaParaElegir'
import { PieDeVista } from './PieDeVista'

/** Con quién se juega: se marcan varios de los de siempre, se busca una cuenta o se escribe un invitado. */
export function VistaAgregarJugador({ nueva, nav, paso2: { agregar } }: { nueva: NuevaRonda; nav: Navegacion; paso2: PasoDeJugadores }) {
  const campo = useRef<HTMLInputElement>(null)
  const nombreDelTee = nombresDelTeeDeCadaUno(nueva.tees)

  const filas = (titulo: string, id: string, gente: readonly Elegido[], alFinal?: ReactNode): ReactNode => (gente.length > 0 || alFinal) && (
    <Seccion id={id} titulo={titulo}>
      <div role="group" aria-labelledby={id}>
        {gente.map(s => {
          const elegido = agregar.estaElegido(s)
          return (
            <FilaParaElegir
              key={s.clave}
              jugador={s}
              elegido={elegido}
              apagada={agregar.lleno && !elegido}
              neto={nueva.form.modo === 'neto'}
              nombreDelTee={nombreDelTee(s.tee, s.genero)}
              onAlternar={() => {
                agregar.alternar(s)
                // Elegido desde la búsqueda, el cursor vuelve al campo para escribir el siguiente (la fila tocada desaparece).
                if (agregar.buscando) campo.current?.focus()
              }}
            />
          )
        })}
        {alFinal}
      </div>
    </Seccion>
  )

  return (
    <>
      <CabeceraDeVista titulo={agregar.cupo === 1 ? 'Agregar jugador' : 'Agregar jugadores'} onVolver={nav.cerrar} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label htmlFor="agregar-nombre" style={etiquetaPasoStyle}>Nombre</label>
        <input
          ref={campo}
          id="agregar-nombre"
          type="text"
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="search"
          value={agregar.texto}
          onChange={e => agregar.setTexto(e.target.value)}
          style={campoGrandeStyle}
        />
      </div>

      {/* Buscando, primero los de siempre. Sin buscar, ellos ya están abajo y arriba queda lo que se acaba de sumar. */}
      {agregar.buscando && filas('Has jugado con', 'agregar-conocidos', agregar.conocidos)}
      {filas('Con cuenta', 'agregar-cuentas', agregar.cuentas)}
      {!agregar.buscando && filas('Sin cuenta', 'agregar-invitados', agregar.invitados)}
      {!agregar.buscando && filas('Has jugado con', 'agregar-conocidos', agregar.conocidos)}
      <p role="status" style={{ margin: 0, fontSize: FONT_SIZE.small, color: 'var(--text-2)', ...(agregar.esperando ? null : { display: 'none' }) }}>
        {agregar.esperando ? 'Buscando…' : ''}
      </p>
      {agregar.buscando && filas('Sin cuenta', 'agregar-invitados', agregar.invitados, agregar.nombreNuevo && (
        <FilaDeInvitado
          nombre={agregar.nombreNuevo}
          apagada={agregar.lleno}
          onInvitar={() => {
            const queda = agregar.invitar()
            if (queda === 'ficha') nav.abrir('ficha')
            else if (queda === 'agregado') nav.volverA('paso2')
          }}
        />
      ))}

      <PieDeVista
        cta={{ texto: agregar.textoDeAgregar, habilitado: agregar.elegidos.length > 0, problema: null }}
        onSeguir={() => { if (agregar.confirmar()) nav.volverA('paso2') }}
      />
    </>
  )
}
