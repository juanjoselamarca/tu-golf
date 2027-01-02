'use client'

import { useRef } from 'react'
import { maxRivales } from '@/golf/ronda-libre/plantilla-de-jugadores'
import { useToast } from '@/hooks/useToast'
import {
  estaLibre, normalizarNombre, sugerenciasDeJugador, type SugerenciaDeJugador,
} from './sugerencias-de-jugador'
import { useEstadoAlDia } from './useEstadoAlDia'
import { esRivalEnBlanco, teeDelRival, type DatosDeRival } from './useFormularioDeRonda'
import type { NuevaRonda } from './useNuevaRonda'
import type { CambioDeJugador, JugadorDelPaso2 } from './usePasoDeJugadores'
import { usePlayerSearch } from './usePlayerSearch'

/** Alguien marcado para entrar a la ronda: una sugerencia, o un invitado que se escribió recién (con lo que diga su ficha). */
export interface Elegido extends Omit<SugerenciaDeJugador, 'origen'> {
  origen: SugerenciaDeJugador['origen'] | 'invitado'
  hcpManual?: number | null
  telefono?: string
}

/** Lo que viaja de un elegido: lo mismo que vincularlo (o escribirlo) en la pantalla clásica. */
const comoRival = (e: Elegido): DatosDeRival => e.origen === 'invitado'
  ? {
    nombre: e.nombre,
    ...(e.indice != null ? { handicap: e.indice } : null), ...(e.tee ? { tees: e.tee } : null),
    ...(e.hcpManual != null ? { hcpManual: e.hcpManual } : null), ...(e.telefono ? { telefono: e.telefono } : null),
  }
  : { nombre: e.nombre, handicap: e.indice, tees: e.tee, profileId: e.perfilId, genero: e.genero }

/**
 * Agregar varios jugadores de una vez: a quién se ofrece, los elegidos, y la ficha del invitado nuevo. Nadie entra a la
 * ronda hasta confirmar, y entran exactamente los que se ven marcados: el invitado es un elegido más, ocupa su cupo desde que
 * se abre su ficha, y nunca se eligen más de los que caben.
 */
export function useAgregarJugadores({ nueva, puedeSumar }: { nueva: NuevaRonda; puedeSumar: boolean }) {
  const { form, jugadores } = nueva
  const { showError } = useToast()
  const [texto, setTexto, leerTexto] = useEstadoAlDia('')
  const [elegidosAntes, setElegidos, leerElegidos] = useEstadoAlDia<Elegido[]>([])
  const [enFicha, setEnFicha, leerEnFicha] = useEstadoAlDia<string | null>(null)
  const invitados = useRef(0)
  const { results, searching } = usePlayerSearch(texto)

  // Las filas en blanco que abre la clásica (Match Play) se llenan primero: no quitan cupo (`sumarRivales`).
  const cupo = puedeSumar ? Math.max(0, maxRivales(form.formato) - form.rivales.filter(r => !esRivalEnBlanco(r)).length) : 0
  const enLaRonda = {
    nombresEnLaRonda: new Set(jugadores.map(j => normalizarNombre(j.nombre))),
    perfilesEnLaRonda: new Set([nueva.creador.userId, ...jugadores.map(j => j.perfilId)].flatMap(p => (p ? [p] : []))),
  }
  // Con «adelante» se vuelve a esta vista después de haber agregado: los que ya están, o no caben, se sueltan. Un invitado
  // puede llamarse igual que otro jugador: es otra persona.
  const vigentes = (lista: Elegido[]) => lista.filter(e => e.origen === 'invitado' || estaLibre(e, enLaRonda)).slice(0, cupo)
  const elegidos = vigentes(elegidosAntes)
  const estaElegido = (s: Pick<Elegido, 'clave'>) => elegidos.some(e => e.clave === s.clave)

  const buscando = texto.trim() !== ''
  const sugerencias = buscando
    ? sugerenciasDeJugador({ texto, recordados: nueva.frecuentes, cuentas: results, ...enLaRonda })
    : nueva.frecuentes.filter(s => estaLibre(s, enLaRonda))
  // Los elegidos que no están entre lo que se ofrece ahora siguen a la vista, también buscando, en la sección de lo que son
  // y después de lo encontrado: entra exactamente lo que se ve marcado.
  const aparte = elegidos.filter(e => !sugerencias.some(s => s.clave === e.clave))
  const deOrigen = (origen: Elegido['origen']): Elegido[] => [...sugerencias, ...aparte].filter(e => e.origen === origen)
  const conocidos = deOrigen('reciente')
  const nombreNuevo = texto.trim()
  // Dos personas pueden llamarse igual: solo no se repite a quien ya se está ofreciendo arriba.
  const yaSugerido = conocidos.some(s => normalizarNombre(s.nombre) === normalizarNombre(nombreNuevo))

  /** Lo marca si cabe. Con un solo cupo (Match Play) elegir a otro lo cambia: no hay que soltar primero al anterior. */
  const elegir = (e: Elegido): boolean => {
    const quedan = vigentes(leerElegidos())
    if (cupo !== 1 && quedan.length >= cupo) return false
    setElegidos(cupo === 1 ? [e] : [...quedan, e])
    return true
  }
  const alternar = (s: Elegido) => {
    const quedan = vigentes(leerElegidos())
    if (quedan.some(e => e.clave === s.clave)) setElegidos(quedan.filter(e => e.clave !== s.clave))
    else elegir(s)
    setTexto('')
  }

  /** Suma a los elegidos; `false` si no había nadie (el segundo de dos toques). */
  const confirmar = (): boolean => {
    const quienes = vigentes(leerElegidos())
    if (quienes.length === 0) return false
    setTexto(''); setElegidos([]); setEnFicha(null)
    // La vista ya no deja marcar de más. Si el formulario igual rechaza a alguien, se dice quién: nunca se pierde callado.
    const fuera = form.agregarRivales(quienes.map(comoRival))
    if (fuera.length > 0) showError('No caben todos', `Quedó fuera: ${fuera.map(f => f.nombre).join(', ')}.`)
    return true
  }

  const invitado = elegidos.find(e => e.clave === enFicha) ?? null
  const elTee = invitado && teeDelRival({ tees: invitado.tee, genero: null }, form.tees)
  const fichaDelInvitado: JugadorDelPaso2 | null = invitado && {
    id: invitado.clave, nombre: invitado.nombre, esCreador: false, conCuenta: false, genero: null,
    indice: invitado.indice, hcpManual: invitado.hcpManual ?? null,
    hcp: nueva.hcpMostrado({ indice: invitado.indice, hcpManual: invitado.hcpManual ?? null, tees: elTee, genero: null }),
    sinHcp: nueva.sinHcp({ tees: elTee, genero: null }), tee: elTee, telefono: invitado.telefono ?? '',
  }

  const n = elegidos.length
  const textoDeAgregar = n === 0 ? 'Agregar' : n === 1 ? 'Agregar 1 jugador' : `Agregar ${n} jugadores`

  return {
    /** Cuántos más caben en la ronda, sin contar los elegidos. */
    cupo,
    /** No cabe otro sin desmarcar a alguien. Con un solo cupo nunca: elegir a otro lo cambia. */
    lleno: cupo > 1 && n >= cupo,
    texto, setTexto, buscando,
    /** Todavía no llega la respuesta: no se dice «sin resultados». */
    esperando: searching,
    conocidos,
    cuentas: deOrigen('cuenta'),
    invitados: deOrigen('invitado'),
    nombreNuevo: nombreNuevo && !yaSugerido ? nombreNuevo : null,
    elegidos, estaElegido, alternar, confirmar,
    textoDeAgregar,
    /** Abrir la vista empieza de cero. */
    empezar: () => { setTexto(''); setElegidos([]); setEnFicha(null) },

    invitado: fichaDelInvitado,
    /** En su ficha el botón lo nombra; si entran más con él, dice cuántos. */
    textoDeAgregarInvitado: n === 1 && invitado ? `Agregar a ${invitado.nombre.trim()}` : textoDeAgregar,
    /** Para la navegación, que pregunta en el mismo toque en que se escribió. */
    hayInvitado: () => vigentes(leerElegidos()).some(e => e.clave === leerEnFicha()),
    /**
     * El invitado nuevo, con el nombre del campo: en neto se le pide el índice en su ficha; en gross no hay nada que pedirle y
     * entra directo, con los demás. `null` si no había nombre (el segundo de dos toques) o no cabe.
     */
    invitar: (): 'ficha' | 'agregado' | null => {
      const nombre = leerTexto().trim()
      if (!nombre) return null
      const clave = `invitado:${invitados.current + 1}`
      if (!elegir({ clave, nombre, indice: null, tee: null, perfilId: null, genero: null, origen: 'invitado' })) return null
      invitados.current += 1
      setTexto('')
      if (form.modo !== 'neto') {
        confirmar()
        return 'agregado'
      }
      setEnFicha(clave)
      return 'ficha'
    },
    cambiarInvitado: ({ tee, ...resto }: CambioDeJugador) => {
      if (tee !== undefined) nueva.cotizarTee(tee)
      setElegidos(previos => previos.map(e => (e.clave === enFicha ? { ...e, ...resto, ...(tee !== undefined ? { tee } : null) } : e)))
    },
  }
}

export type AgregarJugadores = ReturnType<typeof useAgregarJugadores>
