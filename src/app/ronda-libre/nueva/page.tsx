'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { teeIgualODelMismoColor, teesDeLosRecorridos } from '@/golf/courses/tees-de-recorridos'
import { HCP_PCT_DEFAULT } from '@/golf/core/playing-handicap'
import { isMatchPlayFormat } from '@/golf/formats'
import { admiteEquiposDeClub } from '@/golf/ronda-libre/equipos-de-club'
import { completarNueves, esMultiRecorrido, formaDeLaRonda, nuevesQueFaltan, recorridosDeLaRonda } from '@/golf/ronda-libre/forma-de-la-ronda'
import { AbriendoElHoyo } from './components/AbriendoElHoyo'
import { AvisoDeRepetir } from './components/AvisoDeRepetir'
import { BotonReintentar } from './components/BotonReintentar'
import { DiferenciaDeHandicap } from './components/DiferenciaDeHandicap'
import { colores } from './components/estilos'
import { PantallaCompartir } from './components/PantallaCompartir'
import { CabeceraDeLaCancha } from './components/pantalla/CabeceraDeLaCancha'
import { LineaDeFecha } from './components/pantalla/LineaDeFecha'
import { ListaDeJugadores } from './components/pantalla/ListaDeJugadores'
import { OpcionesEnFila } from './components/pantalla/OpcionesEnFila'
import { PieDeLaRonda } from './components/pantalla/PieDeLaRonda'
import { Seccion } from './components/pantalla/Seccion'
import { SeccionEquipos } from './components/pantalla/SeccionEquipos'
import { SeccionHandicap } from './components/pantalla/SeccionHandicap'
import { SeccionHoyos } from './components/pantalla/SeccionHoyos'
import { SeccionJuego } from './components/pantalla/SeccionJuego'
import { SoloEquiposDeClub } from './components/pantalla/SoloEquiposDeClub'
import { ParejasDeLaTimba } from './components/timba/ParejasDeLaTimba'
import { conHcpAMano, hcpManualDeLaRonda } from './hooks/hcp-a-mano'
import type { ProblemaDeLaRonda } from '@/golf/ronda-libre/validar-nueva-ronda'
import { jugadoresRecordados } from './hooks/sugerencias-de-jugador'
import { textoDelCta } from './hooks/texto-del-cta'
import { queSePrecarga } from './hooks/precarga-de-la-ronda'
import { configParaEnviar } from './hooks/timba-del-formulario'
import { useCreadorDeRonda, recordarUltimaCancha } from './hooks/useCreadorDeRonda'
import { destinoAlCrear } from './hooks/destino-al-crear'
import { useCrearRonda, jugadoresDeLaRonda } from './hooks/useCrearRonda'
import { useEmbudoDeNuevaRonda } from './hooks/useEmbudoDeNuevaRonda'
import { useEquiposDeClub } from './hooks/useEquiposDeClub'
import { teeDelRival, useFormularioDeRonda } from './hooks/useFormularioDeRonda'
import { useHandicapDeCancha } from './hooks/useHandicapDeCancha'
import { useEstadoDelPermisoDeJuegosDeLaRonda } from './hooks/usePermisoDeJuego'
import { useRepetirRonda } from './hooks/useRepetirRonda'
import { useSetupDeCancha } from './hooks/useSetupDeCancha'
import { useSkinsDeLaRonda } from './hooks/useSkinsDeLaRonda'
import { useTeesCoherentes } from './hooks/useTeesCoherentes'
import { problemaDeLaTimbaEnJugadores, problemaParaCrearLaTimba, useTimbaDeLaRonda } from './hooks/useTimbaDeLaRonda'
import { FONT_SIZE } from '@/lib/font-size'

/**
 * Nueva ronda, en una pantalla: cancha → hoyos → juego → hándicap → jugadores → «Ir al hoyo N». Todo viene elegido
 * (la última ronda, o lo de casi todos) y se cambia solo lo distinto: la ronda de siempre son dos toques.
 */
export default function NuevaRondaLibrePage() {
  const router = useRouter()
  const creador = useCreadorDeRonda()
  const form = useFormularioDeRonda()
  const embudo = useEmbudoDeNuevaRonda({
    userId: creador.userId, lista: creador.cargado, tieneRecientes: creador.rondasLeidas ? creador.rondasRecientes.length > 0 : null,
    hayCancha: !!form.cancha, hayOtroJugador: form.hayGente,
  })
  // Timba libre y Skins: una sola pregunta del permiso (`puedeCrearJuegoPersonalizado`); cada juego, su interruptor.
  const estadoDelPermiso = useEstadoDelPermisoDeJuegosDeLaRonda()
  const permisoDeJuego = estadoDelPermiso === 'si'
  const timba = useTimbaDeLaRonda(permisoDeJuego)
  const setup = useSetupDeCancha({ courseId: form.courseId, nuevesRepetidos: form.nuevesRepetidos, hoyos: form.hoyosElegidos })
  // Los nueves que se juegan, en orden y cortados al botón 18 / 9: todo lo que sigue lee estos, no lo tocado.
  const recorridos = recorridosDeLaRonda(setup.loops, setup.recorridosElegidos, form.hoyosElegidos)
  const faltanNueves = nuevesQueFaltan(setup.loops, setup.recorridosElegidos, form.hoyosElegidos)
  const tees = teesDeLosRecorridos(setup.tees, recorridos)

  // Sólo los rivales que van a la ronda: en "cada uno en su celular" los que el usuario haya escrito quedan guardados
  // pero no viajan ni se validan.
  useTeesCoherentes({
    tees: setup.tees,
    recorridos,
    teeGlobal: form.tees,
    generoDelCreador: creador.genero,
    onTeeGlobal: form.setTees,
    rivales: form.rivalesEnJuego,
    onTeeDeRival: (idx, tee) => form.actualizarRival(idx, 'tees', tee),
  })

  // La pantalla abre con la última ronda (cancha, tee, hoyos, juego, hándicap), o al menos con la última cancha
  // (`queSePrecarga`). Se decide una sola vez, cuando ya llegó todo lo del creador (la cancha recordada llega antes que
  // las rondas), y solo si el usuario no eligió nada.
  const precargada = useRef(false)
  useEffect(() => {
    if (!creador.cargado || precargada.current) return
    precargada.current = true
    if (form.courseId) return
    const precarga = queSePrecarga(creador.rondasRecientes[0] ?? null, creador.ultimaCancha)
    // Una ronda vieja puede venir sin nombre de cancha: ahí no queda cancha puesta, y la que elija después es suya.
    const nombrePrecargado = !precarga ? '' : 'ronda' in precarga ? precarga.ronda.course_name : precarga.cancha.nombre
    if (nombrePrecargado) embudo.marcarCanchaPrecargada()
    if (precarga && 'ronda' in precarga) form.precargarUltimaRonda(precarga.ronda)
    else if (precarga) form.elegirCancha(precarga.cancha)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creador.cargado])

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
  const conClub = admiteEquiposDeClub(form.formato)

  const jugadoresBase = jugadoresDeLaRonda({
    creador: { nombre: creador.nombre, indice: creador.indice },
    teeGlobal: form.tees,
    // «Solo equipos»: el creador es la única tarjeta (los rivales escritos quedan guardados por si vuelve).
    rivales: club.soloEquipos ? [] : form.rivalesEnJuego,
  })
  const handicap = useHandicapDeCancha({
    courseId: form.courseId,
    parTotal: setup.details?.par_total ?? null,
    holes: forma.holes,
    hoyoInicio: forma.hoyoInicio,
    recorridos,
    teesEnJuego: jugadoresBase.flatMap(j => (j.tees ? [j.tees] : [])),
  })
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

  const { crear, creando, creada, problema } = useCrearRonda({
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
  const problemaDeNueves: ProblemaDeLaRonda | null = faltanNueves === 0 ? null : faltanNueves === 1
    ? { titulo: 'Falta un nueve', detalle: 'Toca el otro nueve que juegan.' }
    : { titulo: 'Faltan los nueves', detalle: 'Tócalos en el orden en que los juegan.' }
  const problemaQueFrena = repetir.bloqueoDeCrear ?? problemaDeNueves ?? problemaDelFormulario ?? hcpAMano.problema ?? problemaTimbaJugadores
    ?? skins.problemaEnJugadores ?? problema
  const cta = textoDelCta({ hayCancha: !!form.cancha, creando, problema: problemaQueFrena, hoyoInicio: forma.hoyoInicio })
  const reintentar = problemaQueFrena != null && problemaQueFrena === hcpAMano.problema && hcpAMano.reintentable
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
    // «Ir al hoyo N» lleva al hoyo; `replace`: «atrás» desde el scorer no vuelve a un formulario ya enviado.
    if (destino) router.replace(destino)
    // «Ronda creada» abre desde arriba: sin esto heredaba el scroll de la pantalla y su título quedaba fuera de la vista.
    else window.scrollTo({ top: 0 })
    // Una sola vez, al crear: `creada` no vuelve a cambiar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creada])

  // Mientras navega al anotador: «Ronda creada», a qué hoyo va y un botón de respaldo (no el formulario ya enviado).
  if (creada && destino) return <AbriendoElHoyo hoyo={forma.hoyoInicio} destino={destino} />

  if (creada) {
    return (
      <PantallaCompartir
        codigo={creada.codigo}
        cancha={form.cancha}
        holes={forma.holes}
        llevaElScoreDelGrupo={form.llevaElScoreDelGrupo}
        unCelularPorEquipo={club.unCelularPorEquipo}
        onEmpezar={() =>
          router.push(
            // Un formato de equipos (los equipos de club incluidos) siempre lleva el score del grupo:
            // `exigeLlevarElScoreDelGrupo` lo fuerza, así que va al scorer de grupo por esta misma condición.
            form.llevaElScoreDelGrupo
              ? `/ronda-libre/${creada.codigo}/score-grupo`
              : `/ronda-libre/${creada.codigo}/score`,
          )
        }
      />
    )
  }

  const hayCancha = !!form.cancha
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
  const esMatchNeto = isMatchPlayFormat(form.formato) && form.modo === 'neto' && form.llevaElScoreDelGrupo && jugadores.length === 2
  const hcpMostrado = (j: (typeof jugadores)[number]) => j.hcpManual ?? (j.tees ? handicap.hcpVisibleDe(j.indice, j.tees) : null)

  return (
    <div style={{ background: colores.fondo, flex: '1 0 auto', padding: '20px 16px 0' }}>
      <div style={{ maxWidth: 600, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 28 }}>
        <div>
          <Link href="/dashboard" style={{ color: colores.texto2, fontSize: FONT_SIZE.small, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>
            ← Dashboard
          </Link>
          <h1 style={{ fontFamily: '"Playfair Display", serif', fontSize: FONT_SIZE.h1, color: colores.texto, margin: '4px 0 0', fontWeight: 700 }}>
            Nueva ronda
          </h1>
        </div>

        {(repetir.esperandoPermiso || repetir.aviso) && (
          <AvisoDeRepetir
            texto={repetir.esperandoPermiso ? 'Confirmando el Skins…' : repetir.aviso ?? ''}
            confirmando={repetir.esperandoPermiso}
            onCancelarSkins={repetir.cancelarSkins}
            onDescartar={repetir.descartar}
          />
        )}

        <CabeceraDeLaCancha
          cancha={form.cancha}
          cargando={!creador.cargado && !form.cancha}
          setup={setup}
          onElegirCancha={c => { form.elegirCancha(c); recordarUltimaCancha(c) }}
          rondasRecientes={creador.rondasRecientes}
          onRepetir={repetir.repetir}
        />

        {hayCancha && (
          <>
            <SeccionHoyos
              esMultiRecorrido={esMultiRecorrido(setup.loops)}
              loops={setup.loops}
              recorridosElegidos={setup.recorridosElegidos}
              onElegirRecorridos={setup.setRecorridosElegidos}
              hoyosElegidos={form.hoyosElegidos}
              onElegirHoyos={n => {
                // De 9 a 18 en una cancha de recorridos se suma el siguiente nueve: la ronda sigue lista sin otro toque.
                if (n === 18 && esMultiRecorrido(setup.loops)) setup.setRecorridosElegidos(completarNueves(setup.loops, setup.recorridosElegidos))
                form.elegirHoyos(n)
              }}
              mitad={form.mitad}
              onElegirMitad={form.elegirMitad}
              holes={forma.holes}
              hoyoInicio={forma.hoyoInicio}
              onElegirHoyoDeSalida={form.elegirHoyoDeSalida}
            />

            <SeccionJuego
              formato={form.formato}
              juego={timba.timba ? 'timba' : skins.skins ? 'skins' : null}
              onFormato={f => { repetir.descartar(); timba.soltar(); skins.soltar(); form.elegirFormato(f) }}
              modo={form.modo}
              holes={forma.holes}
              timba={{
                puedeElegir: timba.puedeElegir,
                actual: timba.timba,
                // Timba libre se arma sobre la ronda individual base, anotada en un solo celular.
                onElegir: () => { repetir.descartar(); skins.soltar(); form.elegirFormato('stroke_play'); form.elegirQuienAnota(true); timba.elegir() },
                onTimba: timba.setTimba,
              }}
              skins={{
                puedeElegir: skins.puedeElegir,
                actual: skins.skins,
                // Como la Timba: sobre la ronda individual base, un solo celular. Abre en neto (default del spec).
                onElegir: () => {
                  if (skins.skins) return
                  repetir.descartar(); timba.soltar(); form.elegirFormato('stroke_play'); form.elegirQuienAnota(true); club.elegirModo('neto'); skins.elegir()
                },
                onSkins: skins.setSkins,
              }}
            />

            <SeccionHandicap modo={form.modo} onModo={club.elegirModo} netoBloqueado={form.netoBloqueado} />

            {conClub && <SoloEquiposDeClub club={club} modo={form.modo} holes={forma.holes} />}

            {conClub && club.soloEquipos ? null : (
              <>
                <ListaDeJugadores
                  modo={form.modo}
                  holes={forma.holes}
                  formato={form.formato}
                  esFormatoDeEquipo={form.esFormatoDeEquipo}
                  tees={tees}
                  teeGlobal={form.tees}
                  creador={{ id: creador.userId, nombre: creador.nombre, indice: creador.indice }}
                  rivales={form.rivales}
                  equipos={form.equipos}
                  ocultarRivales={form.preguntaQuienAnota && !form.anotaPorTodos}
                  recordados={jugadoresRecordados(creador.rondasRecientes, t => teeIgualODelMismoColor(tees.map(x => x.nombre), t))}
                  hcpManualDe={form.hcpManualDe}
                  onHcpManual={form.ponerHcpManual}
                  hcpVisibleDe={handicap.hcpVisibleDe}
                  datosParaMostrar={handicap.datosParaMostrar}
                  onIndiceCreador={creador.setIndice}
                  onTeeGlobal={cambiarTeeDelCreador}
                  onAgregarRival={base => form.agregarRival(base)}
                  onCampoRival={form.actualizarRival}
                  onQuitarRival={form.quitarRival}
                />

                {form.esFormatoDeEquipo && (
                  <SeccionEquipos
                    formato={form.formato}
                    equipos={form.equipos}
                    rivales={form.rivales}
                    nombreDelCreador={creador.nombre}
                    onAgregarEquipo={() => { repetir.descartar(); form.agregarEquipoRival() }}
                    onQuitarEquipo={i => { repetir.descartar(); form.quitarEquipo(i) }}
                    onRenombrarEquipo={form.renombrarEquipo}
                    onMoverAlEquipo={id => { repetir.descartar(); form.moverAlEquipo(id) }}
                  />
                )}

                {esMatchNeto && (
                  <DiferenciaDeHandicap
                    hoyos={forma.holes}
                    jugadorA={{ nombre: jugadores[0].nombre, golpes: handicap.golpesDe(jugadores[0].indice, jugadores[0].tees), hcp: hcpMostrado(jugadores[0]) }}
                    jugadorB={{ nombre: jugadores[1].nombre, golpes: handicap.golpesDe(jugadores[1].indice, jugadores[1].tees), hcp: hcpMostrado(jugadores[1]) }}
                  />
                )}

                {timba.timba && (
                  <ParejasDeLaTimba timba={timba.timba} onTimba={timba.setTimba} jugadores={jugadoresDeLaTimba} holes={forma.holes} />
                )}

                {form.preguntaQuienAnota && form.hayGente && (
                  <Seccion id="nueva-ronda-quien-anota" titulo="¿Quién anota?">
                    <OpcionesEnFila<'yo' | 'cada-uno'>
                      tituloId="nueva-ronda-quien-anota"
                      opciones={[
                        { valor: 'yo', texto: 'Yo, por todos', detalle: 'Tú marcas el score del grupo' },
                        { valor: 'cada-uno', texto: 'Cada uno', detalle: 'En su celular, con el enlace' },
                      ]}
                      valor={form.anotaPorTodos ? 'yo' : 'cada-uno'}
                      onElegir={v => form.elegirQuienAnota(v === 'yo')}
                    />
                  </Seccion>
                )}
              </>
            )}

            <LineaDeFecha fecha={form.fecha} onFecha={form.setFecha} />
          </>
        )}

        <PieDeLaRonda
          cta={cta}
          creando={creando}
          onCrear={() => { if (!repetir.esperandoPermiso) void crear() }}
          extra={reintentar ? <BotonReintentar onReintentar={reintentar} /> : undefined}
        />
      </div>
    </div>
  )
}
