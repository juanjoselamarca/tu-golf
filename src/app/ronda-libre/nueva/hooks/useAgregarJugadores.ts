'use client'

import { useState } from 'react'
import { maxRivales } from '@/golf/ronda-libre/plantilla-de-jugadores'
import {
  estaLibre, normalizarNombre, sugerenciasDeJugador, type SugerenciaDeJugador,
} from './sugerencias-de-jugador'
import { useEstadoAlDia } from './useEstadoAlDia'
import { esRivalEnBlanco, teeDelRival, type DatosDeRival } from './useFormularioDeRonda'
import type { NuevaRonda } from './useNuevaRonda'
import type { CambioDeJugador, JugadorDelPaso2 } from './usePasoDeJugadores'
import { usePlayerSearch } from './usePlayerSearch'

const ID_DEL_INVITADO = 'invitado'

/** Lo que viaja de una sugerencia elegida: lo mismo que vincularla en la pantalla clásica. */
const comoRival = (s: SugerenciaDeJugador): DatosDeRival => ({
  nombre: s.nombre, handicap: s.indice, tees: s.tee, profileId: s.perfilId, genero: s.genero,
})

/**
 * Agregar varios jugadores de una vez: a quién se ofrece, los elegidos, y el invitado nuevo con su ficha. Nadie entra a la
 * ronda hasta confirmar, y nunca se eligen más de los que caben.
 */
export function useAgregarJugadores({ nueva, puedeSumar }: { nueva: NuevaRonda; puedeSumar: boolean }) {
  const { form, jugadores } = nueva
  const [texto, setTexto] = useState('')
  const [elegidosAntes, setElegidos, leerElegidos] = useEstadoAlDia<SugerenciaDeJugador[]>([])
  const [invitado, setInvitado, leerInvitado] = useEstadoAlDia<DatosDeRival | null>(null)
  const { results, searching } = usePlayerSearch(texto)

  // Las filas en blanco que abre la clásica (Match Play) se llenan primero: no quitan cupo (`sumarRivales`).
  const cupo = puedeSumar ? Math.max(0, maxRivales(form.formato) - form.rivales.filter(r => !esRivalEnBlanco(r)).length) : 0
  const enLaRonda = {
    nombresEnLaRonda: new Set(jugadores.map(j => normalizarNombre(j.nombre))),
    perfilesEnLaRonda: new Set([nueva.creador.userId, ...jugadores.map(j => j.perfilId)].flatMap(p => (p ? [p] : []))),
  }
  // Con «adelante» se vuelve a esta vista después de haber agregado: los que ya están, o no caben, se sueltan.
  const vigentes = (lista: SugerenciaDeJugador[]) => lista.filter(s => estaLibre(s, enLaRonda)).slice(0, cupo)
  const elegidos = vigentes(elegidosAntes)
  const estaElegido = (s: SugerenciaDeJugador) => elegidos.some(e => e.clave === s.clave)

  const buscando = texto.trim() !== ''
  const sugerencias = buscando
    ? sugerenciasDeJugador({ texto, recordados: nueva.frecuentes, cuentas: results, ...enLaRonda })
    : nueva.frecuentes.filter(s => estaLibre(s, enLaRonda))
  const conocidos = sugerencias.filter(s => s.origen === 'reciente')
  const nombreNuevo = texto.trim()
  // Dos personas pueden llamarse igual: solo no se repite a quien ya se está ofreciendo arriba.
  const yaSugerido = conocidos.some(s => normalizarNombre(s.nombre) === normalizarNombre(nombreNuevo))

  const alternar = (s: SugerenciaDeJugador) => {
    setElegidos(previos => {
      const quedan = vigentes(previos)
      if (quedan.some(e => e.clave === s.clave)) return quedan.filter(e => e.clave !== s.clave)
      // Con un solo cupo (Match Play) elegir a otro lo cambia: no hay que soltar primero al anterior.
      if (cupo === 1) return [s]
      return quedan.length < cupo ? [...quedan, s] : quedan
    })
    setTexto('')
  }

  const sumar = (nuevos: DatosDeRival[]) => {
    setTexto(''); setElegidos([]); setInvitado(null)
    form.agregarRivales(nuevos)
  }

  const elTee = invitado && teeDelRival({ tees: invitado.tees ?? null, genero: null }, form.tees)
  const fichaDelInvitado: JugadorDelPaso2 | null = invitado && {
    id: ID_DEL_INVITADO, nombre: invitado.nombre ?? '', esCreador: false, conCuenta: false, genero: null,
    indice: invitado.handicap ?? null, hcpManual: invitado.hcpManual ?? null,
    hcp: nueva.hcpMostrado({ indice: invitado.handicap ?? null, hcpManual: invitado.hcpManual ?? null, tees: elTee }),
    tee: elTee, telefono: invitado.telefono ?? '',
  }

  return {
    /** Cuántos más caben en la ronda, sin contar los elegidos. */
    cupo,
    lleno: elegidos.length >= cupo,
    texto, setTexto, buscando,
    /** Todavía no llega la respuesta: no se dice «sin resultados». */
    esperando: searching,
    /** Los elegidos que no están en la lista de abajo (una cuenta recién buscada). */
    elegidosAparte: elegidos.filter(e => !sugerencias.some(s => s.clave === e.clave)),
    conocidos,
    cuentas: sugerencias.filter(s => s.origen === 'cuenta'),
    nombreNuevo: nombreNuevo && !yaSugerido ? nombreNuevo : null,
    elegidos, estaElegido, alternar,
    /** Abrir la vista empieza de cero. */
    empezar: () => { setTexto(''); setElegidos([]); setInvitado(null) },
    /** Suma a los elegidos; `false` si no había nadie (el segundo de dos toques). */
    confirmar: (): boolean => {
      const quienes = vigentes(leerElegidos())
      if (quienes.length === 0) return false
      sumar(quienes.map(comoRival))
      return true
    },

    invitado: fichaDelInvitado,
    hayInvitado: () => leerInvitado() !== null,
    /** El invitado nuevo: en neto se le pide el índice en su ficha; en gross no hay nada que pedirle y entra directo. */
    invitar: (nombre: string): 'ficha' | 'agregado' => {
      if (form.modo === 'neto') {
        setInvitado({ nombre })
        return 'ficha'
      }
      sumar([...vigentes(leerElegidos()).map(comoRival), { nombre }])
      return 'agregado'
    },
    cambiarInvitado: ({ indice, tee, ...resto }: CambioDeJugador) => {
      if (tee !== undefined) nueva.cotizarTee(tee)
      setInvitado(previo => previo && {
        ...previo, ...resto, ...(indice !== undefined ? { handicap: indice } : null), ...(tee !== undefined ? { tees: tee } : null),
      })
    },
    /** Entra con los que ya se habían elegido: volver a la lista no pierde a ninguno. */
    confirmarInvitado: (): boolean => {
      const nuevo = leerInvitado()
      if (!nuevo?.nombre?.trim()) return false
      sumar([...vigentes(leerElegidos()).map(comoRival), nuevo])
      return true
    },
  }
}

export type AgregarJugadores = ReturnType<typeof useAgregarJugadores>
