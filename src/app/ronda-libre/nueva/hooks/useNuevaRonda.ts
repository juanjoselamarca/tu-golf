'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { esTeeRojo, teeNoExisteParaElGenero } from '@/golf/courses/tee-solo-damas'
import { teeIgualODelMismoColor, teesDeLosRecorridos } from '@/golf/courses/tees-de-recorridos'
import { SETUP_DE_CANCHA_VACIO } from '@/lib/data/ronda-libre-nueva'
import { HCP_PCT_DEFAULT } from '@/golf/core/playing-handicap'
import type { FormatoJuego } from '@/golf/core/rules'
import { isMatchPlayFormat, isSharedBallFormat } from '@/golf/formats'
import { admiteEquiposDeClub } from '@/golf/ronda-libre/equipos-de-club'
import { juegaConHcp, problemaDelNetoSinTee, sinHcpPorTee } from '@/golf/ronda-libre/neto-sin-tee'
import { completarNueves, esMultiRecorrido, formaDeLaRonda, nuevesQueFaltan, recorridosDeLaRonda } from '@/golf/ronda-libre/forma-de-la-ronda'
import { CARGANDO_LA_CANCHA, primerBloqueo, primerBloqueoDelPaso1, problemaDeNueves, problemaDelJuegoConLaCancha, ROJO_SIN_LEER, TEES_SIN_CARGAR } from './bloqueo-de-nueva-ronda'
import { destinoAlCrear } from './destino-al-crear'
import { elegirFormatoDeLaRonda, elegirSkinsDeLaRonda, elegirTimbaDeLaRonda } from './elegir-el-juego'
import { conHcpAMano, hcpManualDeLaRonda, inversaParaElEquipo } from './hcp-a-mano'
import { jugadoresFrecuentes, jugadoresRecordados } from './sugerencias-de-jugador'
import { textoDelCta, textoDelCtaDelPaso1 } from './texto-del-cta'
import { configParaEnviar } from './timba-del-formulario'
import { useCartaDeLaRonda } from './useCartaDeLaRonda'
import { useCanchaDeLosEquipos } from './useCanchaDeLosEquipos'
import { recordarUltimaCancha, useCreadorDeRonda } from './useCreadorDeRonda'
import { jugadoresDeLaRonda, useCrearRonda } from './useCrearRonda'
import { useEmbudoDeNuevaRonda } from './useEmbudoDeNuevaRonda'
import { useEquiposDeClub, type EquiposDeClubParaLaVista } from './useEquiposDeClub'
import { teeDelRival, useFormularioDeRonda, type FormularioDeRonda } from './useFormularioDeRonda'
import { useHandicapDeCancha } from './useHandicapDeCancha'
import { useEstadoDelPermisoDeJuegosDeLaRonda } from './usePermisoDeJuego'
import type { VarianteDeNuevaRonda } from './usePantallaDeNuevaRonda'
import { usePrecargaDeLaRonda } from './usePrecargaDeLaRonda'
import { useRepetirRonda } from './useRepetirRonda'
import { useSkinsDeLaRonda } from './useSkinsDeLaRonda'
import { useTeesCoherentes } from './useTeesCoherentes'
import { irALaPrimeraEntrada } from './useVistaDeNuevaRonda'
import { problemaDeLaTimbaEnJugadores, problemaParaCrearLaTimba, useTimbaDeLaRonda } from './useTimbaDeLaRonda'

/**
 * Lo que la vista NO puede tocar directo: cada una de estas acciones arrastra otra cosa (suelta un juego, cancela el
 * Skins repetido, recuerda la cancha, fija los tees heredados…) y tiene su manejador en `useNuevaRonda`. Sin ellas en
 * el tipo, una segunda vista que se los salte no compila.
 */
type AccionAcopladaDelFormulario =
  | 'elegirFormato' | 'setModo' | 'elegirCancha' | 'limpiarCancha' | 'elegirHoyos' | 'setTees'
  | 'agregarEquipoRival' | 'quitarEquipo' | 'moverAlEquipo' | 'juntarEquipos' | 'repartirEquipos' | 'repetirRonda' | 'precargarUltimaRonda'
export type FormularioParaLaVista = Omit<FormularioDeRonda, AccionAcopladaDelFormulario>
/** Timba y Skins se eligen y se sueltan con `elegirTimba`, `elegirSkins` y `elegirFormato`. */
type JuegoParaLaVista<J> = Omit<J, 'elegir' | 'soltar'>

/**
 * Todo el cableado de «Nueva ronda»: junta los hooks de la pantalla en su orden, la precarga, el aviso que frena, los
 * manejadores que tocan más de una cosa y lo que pasa al crear. La vista solo dibuja lo que esto devuelve, así dos
 * vistas de la misma pantalla no pueden tener reglas distintas. `variante`: cuál la dibuja (`null` = todavía se decide); acá
 * solo se mide.
 */
export function useNuevaRonda(variante: VarianteDeNuevaRonda | null = 'clasica') {
  const router = useRouter()
  const creador = useCreadorDeRonda()
  const formulario = useFormularioDeRonda()
  const hayVaron = [creador.genero, ...formulario.rivalesEnJuego.map(r => r.genero)].some(g => teeNoExisteParaElGenero('rojo', g))
  const { form, setup, varonesSinLeer } = useCartaDeLaRonda(formulario, hayVaron)
  const [seVioElPaso2, setSeVioElPaso2] = useState(false)
  const embudo = useEmbudoDeNuevaRonda({
    userId: creador.userId, variante, lista: creador.cargado, enPaso2: seVioElPaso2, tieneRecientes: creador.rondasLeidas ? creador.rondasRecientes.length > 0 : null,
    hayCancha: !!form.cancha, hayOtroJugador: form.hayGente,
  })
  // Timba libre y Skins: una sola pregunta del permiso (`puedeCrearJuegoPersonalizado`); cada juego, su interruptor.
  const estadoDelPermiso = useEstadoDelPermisoDeJuegosDeLaRonda()
  const permisoDeJuego = estadoDelPermiso === 'si'
  const timba = useTimbaDeLaRonda(permisoDeJuego)
  // Los nueves que se juegan, en orden y cortados al botón 18 / 9: todo lo que sigue lee estos, no lo tocado.
  const recorridos = recorridosDeLaRonda(setup.loops, setup.recorridosElegidos, form.hoyosElegidos)
  const tees = teesDeLosRecorridos(setup.tees, recorridos)

  // Sólo los rivales que van a la ronda: en "cada uno en su celular" los que el usuario haya escrito quedan guardados
  // pero no viajan ni se validan.
  useTeesCoherentes({
    // Cargando, o sin poder leer la ficha de varones, a la vista están los tees de la carta de damas (`useCartaDeLaRonda`): no son
    // los del varón. Ningún tee cambia sin un gesto del usuario por efecto de la red (useNuevaRonda.tees-y-red.test.ts).
    tees: setup.cargando || varonesSinLeer ? SETUP_DE_CANCHA_VACIO.tees : setup.tees,
    recorridos,
    rojoSinLeer: setup.rojoSinLeer,
    teeGlobal: form.tees,
    generoDelCreador: creador.genero,
    onTeeGlobal: form.setTees,
    rivales: form.rivalesEnJuego,
    onTeeDeRival: (idx, tee) => form.actualizarRival(idx, 'tees', tee),
  })

  const entrada = usePrecargaDeLaRonda({ creador, form, marcarCanchaPrecargada: embudo.marcarCanchaPrecargada })

  // Forma de la ronda: una sola respuesta a "cuántos hoyos y desde cuál", para el HCP, el botón y el payload.
  const forma = formaDeLaRonda({
    loops: setup.loops,
    loopsElegidos: recorridos,
    hoyosElegidos: form.hoyosElegidos,
    mitad: form.mitad,
    shotgun: form.shotgun,
    hoyoShotgun: form.hoyoShotgun,
  })

  // Scramble rápido: «Solo equipos», con el hándicap del club y sin jugadores.
  const club = useEquiposDeClub({
    formato: form.formato,
    modo: form.modo,
    holes: forma.holes,
    netoBloqueado: form.netoBloqueado,
    onModo: form.setModo,
  })

  const jugadoresBase = jugadoresDeLaRonda({
    creador: { nombre: creador.nombre, indice: creador.indice, genero: creador.genero },
    teeGlobal: form.tees,
    // «Solo equipos»: el creador es la única tarjeta (los rivales escritos quedan guardados por si vuelve).
    rivales: club.soloEquipos ? [] : form.rivalesEnJuego,
  })
  const [teeACotizar, setTeeACotizar] = useState<string | null>(null)
  const teesEnJuego = [...jugadoresBase.map(j => j.tees), teeACotizar].flatMap(t => (t ? [t] : []))
  const individual = useHandicapDeCancha({
    courseId: form.courseId,
    parTotal: setup.details?.par_total ?? null,
    holes: forma.holes,
    hoyoInicio: forma.hoyoInicio,
    recorridos,
    teesEnJuego,
  })
  // Scramble y foursome en neto: el HCP del equipo tiene sus propios datos de cancha, y el HCP a mano se lee con esos mismos.
  const conHcpDeEquipo = form.esFormatoDeEquipo && !club.soloEquipos && form.modo === 'neto' && isSharedBallFormat(form.formato)
  const canchaDeLosEquipos = useCanchaDeLosEquipos({
    activo: conHcpDeEquipo, courseId: form.courseId, holes: forma.holes, hoyoInicio: forma.hoyoInicio, recorridos, tees: teesEnJuego,
  })
  const handicap = !conHcpDeEquipo || !form.courseId ? individual : {
    ...individual,
    indiceParaHcp: inversaParaElEquipo(individual.indiceParaHcp, canchaDeLosEquipos),
    reintentarCarga: () => { individual.reintentarCarga(); canchaDeLosEquipos.reintentar() },
  }
  // «HCP a mano»: la única puerta del índice con que se juega. Todo lo que sigue lee estos jugadores. Solo en neto:
  // en gross no hay hándicap, y un HCP escrito antes de pasar a gross no puede cambiar el índice que se guarda.
  const hcpAMano = conHcpAMano(jugadoresBase, hcpManualDeLaRonda(form.modo, form.hcpManualDe), handicap.indiceParaHcp)
  const jugadores = hcpAMano.jugadores

  // Skins: valida con el MISMO validador y el mismo contexto (CH y SI de la cancha) que la API.
  const skins = useSkinsDeLaRonda(permisoDeJuego, {
    courseId: form.courseId,
    holes: forma.holes,
    hoyoInicio: forma.hoyoInicio,
    recorridos,
    tees: form.tees,
    jugadores: jugadores.map(j => ({ nombre: j.nombre, indice: j.indice, tees: j.tees })),
    modo: form.modo,
    adminMode: form.llevaElScoreDelGrupo,
    filasSinNombre: form.filasSinNombre,
  })
  // Repetir: un Skins se repite con sus reglas, armado igual que al elegirlo (ronda individual, un solo celular), y
  // espera el permiso si todavía no llegó; sin permiso queda la ronda individual y se avisa. El % de hándicap es 100
  // siempre: un Skins viejo al 85 % se repite al 100.
  const repetir = useRepetirRonda({
    permiso: estadoDelPermiso,
    repetirBase: (r: Parameters<typeof form.repetirRonda>[0]) => { form.repetirRonda(r); club.restaurar(r.equiposDeClub) },
    ponerSkins: s => {
      timba.soltar(); form.elegirQuienAnota(true); club.elegirModo(s.modo); skins.setSkins({ ...s, hcpPct: HCP_PCT_DEFAULT })
    },
    soltarSkins: skins.soltar,
  })
  // Las filas de jugador sin nombre no frenan una ronda que no las lleva.
  const problemaDelFormulario = club.soloEquipos ? null : form.problemaDelFormulario

  // Timba libre: el juego se valida con la MISMA función que la API. Sus jugadores quedan fijos al crearla (sus puntos
  // van por identidad): no pueden sumarse después por el link, así que se anota en un solo celular.
  const jugadoresDeLaTimba = jugadores.map(j => ({ id: j.id, nombre: j.nombre, indice: j.indice }))
  const problemaTimbaJugadores = timba.timba
    ? problemaDeLaTimbaEnJugadores(timba.timba, jugadoresDeLaTimba, forma.holes, form.modo, form.courseId, form.llevaElScoreDelGrupo,
        form.filasSinNombre)
    : null
  const juegoTimba = timba.timba
    ? {
        reglasJuego: configParaEnviar(timba.timba, jugadoresDeLaTimba.map(j => j.id), form.modo),
        problema: problemaParaCrearLaTimba(timba.timba, jugadoresDeLaTimba, forma.holes, form.modo, form.courseId, form.llevaElScoreDelGrupo),
      }
    : null

  const { crear, creando, creada, problema, formatoQueViaja } = useCrearRonda({
    userId: creador.userId,
    courseId: form.courseId,
    cancha: form.cancha,
    teeGlobal: form.tees,
    jugadores,
    equipos: form.equipos,
    formato: form.formato,
    modo: form.modo,
    fecha: form.fecha,
    forma,
    recorridos,
    llevaElScoreDelGrupo: form.llevaElScoreDelGrupo,
    timba: juegoTimba,
    skins: skins.paraEnviar,
    equiposDeClub: club.paraEnviar,
    quienAnotaEquiposDeClub: club.quienAnotaParaEnviar,
    anotarDrivesEquiposDeClub: club.anotarDrivesParaEnviar,
    drivesMinimoEquiposDeClub: club.drivesMinimoParaEnviar,
    datosDelEmbudo: embudo.datosDelEmbudo,
  })
  const juego = timba.timba ? 'timba' as const : skins.skins ? 'skins' as const : null
  const nueves = problemaDeNueves(nuevesQueFaltan(setup.loops, setup.recorridosElegidos, form.hoyosElegidos))
  const ctaDelPaso1 = textoDelCtaDelPaso1({
    hayCancha: !!form.cancha,
    problema: primerBloqueoDelPaso1({ nueves, juegoConLaCancha: problemaDelJuegoConLaCancha(juego, form.courseId, forma.holes) }),
    porEquipos: form.esFormatoDeEquipo,
  })
  // Sin sus tees y sus nueves la ronda saldría con el HCP mal o sin `recorridos`: frena si fallaron y también mientras llegan.
  // El rating del rojo no lo usa una ronda de solo equipos, que trae el HCP del club.
  const faltaElRojo = setup.rojoSinLeer && !club.soloEquipos && jugadores.some(j => esTeeRojo(j.tees))
  const netoSinTee = form.modo === 'neto' && !club.soloEquipos
    ? problemaDelNetoSinTee(tees, jugadores.map(j => ({ ...j, conHandicap: juegaConHcp(formatoQueViaja, { indice: j.indicePropio, hcpAMano: j.hcpManual }) })))
    : null
  // Sin la ficha de varones no se sabe qué tees tiene un varón: si le falta el suyo o su HCP, se vuelve a leer. Con el tee puesto
  // y en gross no depende de ella.
  const faltaLaDeVarones = varonesSinLeer && !club.soloEquipos
    && (netoSinTee != null || jugadores.some(j => !j.tees && teeNoExisteParaElGenero('rojo', j.genero)))
  const sinLaCancha = setup.error || faltaLaDeVarones ? TEES_SIN_CARGAR
    : setup.cargando || (faltaElRojo && setup.releyendo) ? CARGANDO_LA_CANCHA
      : faltaElRojo ? ROJO_SIN_LEER : null
  const problemaQueFrena = primerBloqueo({
    repetir: repetir.bloqueoDeCrear,
    nueves,
    tees: sinLaCancha,
    formulario: problemaDelFormulario,
    netoSinTee,
    hcpAMano: hcpAMano.problema,
    timba: problemaTimbaJugadores,
    skins: skins.problemaEnJugadores,
    validador: problema,
  })
  const cta = textoDelCta({ hayCancha: !!form.cancha, creando, problema: problemaQueFrena, hoyoInicio: forma.hoyoInicio })
  const reintentar = problemaQueFrena === TEES_SIN_CARGAR || problemaQueFrena === ROJO_SIN_LEER
    ? setup.reintentar
    : problemaQueFrena != null && problemaQueFrena === hcpAMano.problema && hcpAMano.reintentable
      ? handicap.reintentarCarga
      : skins.reintentarSiMuestra(problemaQueFrena)

  const destino = creada
    ? destinoAlCrear(creada.codigo, {
        llevaElScoreDelGrupo: form.llevaElScoreDelGrupo, unCelularPorEquipo: club.unCelularPorEquipo, hayGente: form.hayGente,
      })
    : null
  useEffect(() => {
    if (!creada) return
    // La cancha de la ronda creada es la que se recuerda: si no, una elegida a mano hace semanas le ganaría a la última
    // ronda al abrir (`queSePrecarga`).
    if (form.courseId) recordarUltimaCancha({ id: form.courseId, nombre: form.cancha })
    // «Ir al hoyo N» lleva al hoyo; `replace`: «atrás» desde el scorer no vuelve a un formulario ya enviado. En la pantalla
    // de dos pasos hay que volver antes a su primera entrada, también si queda en «Ronda creada».
    const enLaPrimera = irALaPrimeraEntrada()
    if (destino) void enLaPrimera.then(() => router.replace(destino))
    // «Ronda creada» abre desde arriba: sin esto heredaba el scroll de la pantalla y su título quedaba fuera de la vista.
    else window.scrollTo({ top: 0 })
    // Una sola vez, al crear: `creada` no vuelve a cambiar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creada])

  // Desde «Ronda creada». Un formato de equipos (los equipos de club incluidos) siempre lleva el score del grupo:
  // `exigeLlevarElScoreDelGrupo` lo fuerza, así que va al scorer de grupo por esta misma condición.
  const empezar = () => {
    if (!creada) return
    router.push(form.llevaElScoreDelGrupo ? `/ronda-libre/${creada.codigo}/score-grupo` : `/ronda-libre/${creada.codigo}/score`)
  }

  const elegirCancha = (c: { id: string | null; nombre: string }) => { form.elegirCancha(c); recordarUltimaCancha(c) }
  const elegirHoyos = (n: 9 | 18) => {
    // De 9 a 18 en una cancha de recorridos se suma el siguiente nueve: la ronda sigue lista sin otro toque.
    if (n === 18 && esMultiRecorrido(setup.loops)) setup.setRecorridosElegidos(completarNueves(setup.loops, setup.recorridosElegidos))
    form.elegirHoyos(n)
  }
  // El tee del creador es el de la ronda: los que lo heredaban quedan con el que tenían (cada fila muestra el suyo y no
  // cambia porque se tocó otra).
  const cambiarTeeDelCreador = (tee: string) => {
    if (form.tees) {
      form.rivales.forEach((r, i) => {
        if (r.tees == null && teeDelRival(r, form.tees)) form.actualizarRival(i, 'tees', form.tees)
      })
    }
    form.setTees(tee)
  }
  const piezas = { repetir, form, club, timba, skins }

  // La diferencia de hándicap del match: solo Match Play neto, con los dos jugadores en la ronda.
  const esMatchNeto = isMatchPlayFormat(form.formato) && form.modo === 'neto' && form.llevaElScoreDelGrupo && jugadores.length === 2
  const hcpMostrado = (j: { indice: number | null; hcpManual?: number | null; tees: string | null; genero: string | null }) =>
    j.hcpManual ?? (j.tees && !sinHcpPorTee(tees, j) ? handicap.hcpVisibleDe(j.indice, j.tees) : null)
  // Mientras la carta se lee, o si la de varones falló, todavía no se sabe.
  const sinHcp = (j: { tees: string | null; genero: string | null }) => !setup.cargando && !varonesSinLeer && sinHcpPorTee(tees, j)
  const ladoDelMatch = (j: (typeof jugadores)[number]) => ({ nombre: j.nombre, golpes: handicap.golpesDe(j.indice, j.tees), hcp: hcpMostrado(j) })

  const teeDeHoy = (t: string) => teeIgualODelMismoColor(tees.map(x => x.nombre), t)
  const formDeLaVista: FormularioParaLaVista = form
  const clubDeLaVista: EquiposDeClubParaLaVista = club
  const timbaDeLaVista: JuegoParaLaVista<typeof timba> = timba
  const skinsDeLaVista: JuegoParaLaVista<typeof skins> = skins

  return {
    creador, form: formDeLaVista, setup, club: clubDeLaVista, timba: timbaDeLaVista, skins: skinsDeLaVista, repetir, handicap, canchaDeLosEquipos,
    forma, tees,
    /** Los nueves que se juegan, en orden y cortados al botón 18 / 9 (vacío en una cancha simple). */
    recorridos,
    /** Los que van a la ronda, en orden (el creador primero), con el HCP a mano ya aplicado: los mismos que se validan y viajan. */
    jugadores,
    /** El formato con que se valida y se crea: con Timba o Skins no es `form.formato` (ese es el individual de base). */
    formatoQueViaja,
    /** «Solo equipos» existe en este formato. */
    conClub: admiteEquiposDeClub(form.formato),
    juego,
    jugadoresDeLaTimba,
    /** Los de rondas anteriores, para las sugerencias al escribir, con el tee que esta cancha ofrece. */
    recordados: jugadoresRecordados(creador.rondasRecientes, teeDeHoy),
    frecuentes: jugadoresFrecuentes(creador.rondasRecientes, teeDeHoy),
    /** `null` = todavía no se sabe, o la lectura falló: quien decida con esto no lo trata como «nunca creó una». */
    yaCreoUnaRonda: creador.yaCreoUnaRonda,
    /** Con qué paso abre la pantalla de dos pasos (`entradaConLaPrecarga`). */
    entrada,
    /** La pantalla de dos pasos avisa que mostró el paso 2. Solo medición. */
    marcarPaso2: useCallback(() => setSeVioElPaso2(true), []),
    /** El HCP que se muestra de un jugador: el escrito a mano o el del motor, siempre a 18 hoyos. */
    hcpMostrado,
    /** La carta no publica un tee suyo: no tiene HCP en ella, y un índice no se lo daría. */
    sinHcp,
    /** De quién es el HCP a mano que no existe con su tee. */
    hcpPorRevisar: hcpAMano.porRevisar,
    /** Pide los datos de un tee que todavía nadie juega: el del invitado que se está agregando. */
    cotizarTee: setTeeACotizar,
    diferenciaDelMatch: esMatchNeto ? { jugadorA: ladoDelMatch(jugadores[0]), jugadorB: ladoDelMatch(jugadores[1]) } : null,

    elegirCancha, elegirHoyos, cambiarTeeDelCreador,
    elegirFormato: (f: FormatoJuego) => elegirFormatoDeLaRonda(piezas, f),
    elegirTimba: () => elegirTimbaDeLaRonda(piezas),
    elegirSkins: () => elegirSkinsDeLaRonda(piezas),
    // Tocar los equipos es tomar otro camino: se olvida el Skins repetido que esperaba el permiso.
    agregarEquipo: () => { repetir.descartar(); form.agregarEquipoRival() },
    quitarEquipo: (i: number) => { repetir.descartar(); form.quitarEquipo(i) },
    moverAlEquipo: (id: string) => { repetir.descartar(); form.moverAlEquipo(id) },
    juntarEquipos: () => { repetir.descartar(); form.juntarEquipos() },
    repartirEquipos: () => { repetir.descartar(); form.repartirEquipos() },

    cta, creando, reintentar,
    /** El botón del paso 1 de la pantalla de dos pasos: frena solo por lo que se arregla ahí. */
    ctaDelPaso1,
    crear: () => { if (!repetir.esperandoPermiso && !sinLaCancha) void crear() },
    creada, destino, empezar,
  }
}

export type NuevaRonda = ReturnType<typeof useNuevaRonda>
