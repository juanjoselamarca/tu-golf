'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { BrandedLoading } from '@/components/ronda/BrandedLoading'
import { ConfirmarFinalizarHoja } from '@/components/ronda/ConfirmarFinalizarHoja'
import { hojaFinalizarGrupo } from '@/components/ronda/finalizar-copy'
import { SCORER_THEME as theme } from '@/components/ronda/scorer-theme'
import { CompartirEnJuego } from '@/components/ronda/CompartirEnJuego'
import { DENSIDAD_SCORER } from '@/components/ronda/scorer-densidad'
import { haptic } from '@/lib/ronda/helpers'
import { guardarParaSinSenal } from '@/lib/pwa/sin-senal'
import { resultadoDelMatchDecidido } from '@/golf/ronda-libre/match-de-la-ronda'
import type { TarjetaDeLaSalidaLocal } from '@/lib/ronda/salida-de-copa-local'
import type { TipoDeSalida } from '@/lib/torneo/pantalla-de-la-salida'
import CopaRyder from '@/app/torneo/[slug]/en-vivo/formats/CopaRyder'
import { PestanasDeLaTimba, PANEL_DE_PESTANA, ETIQUETAS_DE_EQUIPOS, type PestanaDeLaTimba } from '../../../components/timba/PestanasDeLaTimba'
import { HojaDeRetiro } from '../../../components/timba/HojaDeRetiro'
import type { MotorDeTarjeta } from '../../hooks/useMotorDeTarjeta'
import { destinoSinAbiertas, ordenDeMontaje, useCoordinacionDeLaSalida, type TarjetaCerrada } from '../../hooks/useCoordinacionDeLaSalida'
import { useTablaDelTorneoEnVivo } from '../../hooks/useTablaDelTorneoEnVivo'
import { GrupoScorerHeader } from '../GrupoScorerHeader'
import { HoleProgressRow } from '../HoleProgressRow'
import { GrupoHoleInfoRow } from '../GrupoHoleInfoRow'
import { GrupoNavBar } from '../GrupoNavBar'
import { EstadoDelGuardado, envioDeTarjeta } from '../EstadoDelGuardado'
import { LeyendaDeGolpes } from '../copa/FilaDeJugadorDelMatch'
import { ConexionScorerBanner } from '../ConexionScorerBanner'
import { useSalirDelScorer } from '../../hooks/useSalirDelScorer'
import { useCompartirDelScorer } from '../../hooks/useCompartirDelScorer'
import { DETALLE_RETIRO_TORNEO } from '../RetiroEnLaTarjeta'
import { HandicapDeEquipoSheet } from '../HandicapDeEquipoSheet'
import { EnlaceAlEnVivoDelTorneo, TablaDelTorneoEnVivo } from '../TablaEnVivoDelScorer'
import { ConMotores } from './ConMotores'
import { TarjetaDeLaSalida, tituloDeLaPareja } from './TarjetaDeLaSalida'
import { AyudaGanaElHoyo, algunoRecibeGolpeEnElHoyo, necesitaAyudaGanaElHoyo, tituloDelMatch } from '../copa/MatchDeLaSalida'

/**
 * El anotador de la salida (`TipoDeSalida`): las tarjetas que este teléfono anota en la misma salida, un motor por
 * tarjeta (`ConMotores`), UN hoyo y UNA barra Anterior / Siguiente. Cada tarjeta se finaliza en su pie; cerrar una no
 * saca al anotador de la otra; al cerrar la última, su destino (el match en la copa, LB-I; la tarjeta finalizada).
 * - `copa` (pantallas 9 / 9d / 9e): Match 3 y Match 4; Leaderboard = el marcador de la copa.
 * - `parejas` (diseño v26, ScorerPH): las dos parejas del Padre-Hijo; Leaderboard = la tabla del torneo.
 */
export function ScorerDeLaSalida({ tipo, ancla, slug, tarjetas }: { tipo: TipoDeSalida; ancla: string; slug: string; tarjetas: readonly TarjetaDeLaSalidaLocal[] }) {
  const codigos = tarjetas.map(t => t.codigo)
  const coord = useCoordinacionDeLaSalida(codigos)
  // Una tarjeta que se suma (traspaso hacia este teléfono) se monta al final: las que ya están no se remontan.
  const montaje = useRef<readonly string[]>(codigos)
  montaje.current = ordenDeMontaje(montaje.current, codigos)
  // Sin señal tras una recarga: el link de CUALQUIER tarjeta de la salida abre (el SW guarda cada scorer).
  const firma = codigos.join(',')
  useEffect(() => {
    for (const c of firma.split(',')) if (c !== ancla) void guardarParaSinSenal(true, `/ronda-libre/${c}/score-grupo`)
  }, [firma, ancla])
  return (
    <ConMotores codigos={montaje.current} opcionesDe={coord.opcionesDe}>
      {(motores) => (
        <VistaDeLaSalida
          tipo={tipo} ancla={ancla} slug={slug} tarjetas={tarjetas} motores={motores} cerradas={coord.cerradas}
          marcarInteraccion={coord.marcarInteraccion} reubicar={coord.reubicar} informarAbiertas={coord.informarAbiertas}
        />
      )}
    </ConMotores>
  )
}

/** La tarjeta se anota en esta pantalla (cargada, sin cerrar, de este teléfono). */
function abierta(m: MotorDeTarjeta, cerradas: Readonly<Record<string, TarjetaCerrada>>): boolean {
  return !cerradas[m.codigo] && !m.rondaCerrada && !m.loadError && !!m.ronda && m.tarjeta.estado === 'anota'
}

/** Una sola cifra si todas las tarjetas abiertas la comparten; si no, null (va en la cabecera de cada match). */
function comun(valores: number[]): number | null {
  return valores.length > 0 && valores.every(v => v === valores[0]) ? valores[0] : null
}

export function VistaDeLaSalida({ tipo, ancla, slug, tarjetas, motores: enMontaje, cerradas, marcarInteraccion, reubicar, informarAbiertas }: {
  tipo: TipoDeSalida
  ancla: string
  slug: string
  tarjetas: readonly TarjetaDeLaSalidaLocal[]
  motores: MotorDeTarjeta[]
  cerradas: Readonly<Record<string, TarjetaCerrada>>
  marcarInteraccion: () => void
  reubicar: (soloEstas?: readonly string[]) => void
  /** Qué tarjetas anota este teléfono en pantalla (null: alguna cargando): decide si la pantalla sale a su destino. */
  informarAbiertas: (lista: readonly string[] | null) => void
}) {
  const [pestana, setPestana] = useState<PestanaDeLaTimba>('tarjeta')
  // En el orden de salida (los motores se montan en el orden de llegada: `ordenDeMontaje`).
  const posicion = (c: string) => { const i = tarjetas.findIndex(t => t.codigo === c); return i < 0 ? tarjetas.length : i }
  const motores = [...enMontaje].sort((a, b) => posicion(a.codigo) - posicion(b.codigo))
  // La flecha de salir lleva a la portada del evento (LB Open); si no es de uno, a la ronda.
  const router = useRouter()
  const torneo = motores.find(m => m.torneo?.torneoId)?.torneo ?? motores.find(m => m.torneo)?.torneo
  const salirA = useSalirDelScorer(ancla, torneo?.torneoId)
  // Compartir: en un torneo, el evento (o el torneo); en una ronda libre, la ronda.
  const compartir = useCompartirDelScorer(ancla, torneo, { unCelularPorEquipo: false })
  // Solo la primera carga tapa la pantalla; una tarjeta que se suma después carga en su lugar (`TarjetaDeLaSalida`).
  const yaAbrio = useRef(false)
  const cargando = !yaAbrio.current && motores.some(m => m.loading && !cerradas[m.codigo])
  if (!cargando) yaAbrio.current = true
  const abiertos = motores.filter(m => abierta(m, cerradas))
  /** El rótulo del botón Finalizar de una tarjeta, el mismo que pinta `TarjetaDeLaSalida`. */
  const grupoDe = (m: (typeof motores)[number]) => tarjetas.find(t => t.codigo === m.codigo)?.grupo ?? m.torneo?.grupo ?? null
  /** Cómo se llama la tarjeta («Match 3», la pareja): el ícono de guardado la nombra si el problema es solo de ella. */
  const tituloDe = (m: (typeof motores)[number]): string =>
    tipo === 'copa' ? tituloDelMatch(grupoDe(m), m.torneo?.esCruceDeLlave === true).titulo : tituloDeLaPareja(grupoDe(m), m.teamEquipos).titulo
  const finalizarDe = (m: (typeof motores)[number]): string => {
    const grupo = grupoDe(m)
    if (tipo !== 'copa') return tituloDeLaPareja(grupo, m.teamEquipos).finalizar
    const esCruce = m.torneo?.esCruceDeLlave === true
    const match = tituloDelMatch(grupo, esCruce)
    // Un cruce se nombra como lo dice `tituloDelMatch` («Finalizar Semifinal 2»; la final, «Finalizar match»: «¿Finalizar
    // Final?» no se lee, Fable v3 P2-1).
    if (esCruce) return match.finalizar
    // Un match sin número («Capitanes»): al pie de su tarjeta basta «Finalizar match»; la hoja tapa la tarjeta y lo nombra.
    return /\d/.test(match.titulo) || match.titulo === 'Match' ? match.finalizar : `Finalizar ${match.titulo}`
  }

  const algunaCargando = motores.some(m => (m.loading || (!m.ronda && !m.loadError)) && !cerradas[m.codigo])
  // Para salir de la pantalla cuentan también las propias «Sin cargar» y las que se están entregando (traspasada con golpes en
  // cola): siguen siendo de este teléfono y sin cerrar, y salir las dejaría atrás. Solo una ya entregada es ajena.
  const propiasPendientes = motores.filter(m => !cerradas[m.codigo] && !m.rondaCerrada && m.tarjeta.estado !== 'desactivado')
  const firmaAbiertas = algunaCargando ? null : propiasPendientes.map(m => m.codigo).join(',')
  useEffect(() => {
    informarAbiertas(firmaAbiertas == null ? null : firmaAbiertas.split(',').filter(Boolean))
  }, [firmaAbiertas, informarAbiertas])

  // Ya cargadas todas: el hoyo va al más temprano que falte entre los matches que siguen en juego (un match decidido
  // 4&3 no arrastra la pantalla a un hoyo que ya no juega). Una vez; después lo mueve solo el anotador: una tarjeta que
  // se suma después (traspaso) no mueve el hoyo bajo el dedo.
  const reubicado = useRef(false)
  const deLaApertura = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!reubicado.current) {
      if (cargando || abiertos.length === 0) return
      reubicado.current = true
      for (const m of motores) deLaApertura.current.add(m.codigo)
      const enJuego = abiertos.filter(m => !m.matchResult?.isFinished).map(m => m.codigo)
      if (enJuego.length > 0) reubicar(enJuego)
      marcarInteraccion()
      return
    }
    for (const m of motores) {
      if (deLaApertura.current.has(m.codigo) || m.loading || !m.ronda) continue
      deLaApertura.current.add(m.codigo)
      m.marcarInteraccion()
    }
  })

  if (cargando) return <BrandedLoading message="Preparando scorer" variant="dark" />
  // Todas cerradas y alguna por su cierre: la pantalla ya va a su destino (su match en la copa, la tarjeta finalizada). Si ninguna cerró así (traspasadas,
  // borradas) no se navega: cada tarjeta dice lo suyo (nunca un «Abriendo la copa» que no termina).
  const codigosDeMotores = motores.map(m => m.codigo)
  if (motores.length > 0 && destinoSinAbiertas(codigosDeMotores, cerradas, []) != null && motores.every(m => cerradas[m.codigo])) {
    return <BrandedLoading message={tipo === 'copa' ? 'Abriendo la copa' : 'Abriendo la tarjeta'} variant="dark" />
  }
  // Ninguna tarjeta se pudo leer: la primera dice por qué (con Reintentar), como el scorer de siempre.
  const guia = abiertos[0] ?? motores.find(m => m.ronda) ?? motores[0]
  if (!guia?.ronda) {
    return <ScorerSinTarjetas motores={motores} />
  }

  const marcarTodo = () => { marcarInteraccion(); for (const m of motores) m.marcarInteraccion() }
  const hoyo = guia.currentHole
  const enCurso = abiertos.length > 0 ? abiertos : [guia]
  // ✓ y THRU: los matches que siguen en juego. Uno decidido (4&3) ya no juega sus hoyos aunque no se haya tocado
  // «Finalizar»; si todos están decididos, los abiertos.
  const enJuego = enCurso.filter(m => !m.matchResult?.isFinished)
  const delProgreso = enJuego.length > 0 ? enJuego : enCurso
  const thru = Math.min(...delProgreso.map(m => m.maxThru))
  const parComun = comun(enCurso.map(m => m.par))
  const siComun = comun(enCurso.map(m => m.holeData.stroke_index))
  const detalleDe = (m: MotorDeTarjeta) => (parComun == null || siComun == null)
    ? [parComun == null ? `Par ${m.par}` : null, siComun == null ? `SI ${m.holeData.stroke_index}` : null].filter(Boolean).join(' · ')
    : undefined
  const conProblema = motores.find(m => m.conexion !== 'ok' || m.pendienteDeEnvio || m.sesionPerdida) ?? guia
  const congelada = abiertos.some(m => m.congelada)

  const siguiente = async () => {
    if (congelada || abiertos.length === 0) return
    marcarTodo()
    // Cada match frena por lo suyo (el drive que falta): se marcan todos y no se avanza.
    const frenan = abiertos.map(m => m.freno.frenaEnPantalla())
    if (frenan.some(Boolean)) return
    haptic(30)
    // Cada tarjeta confirma SU hoyo (relleno, respaldo y cola propios); el hoyo avanza una sola vez.
    if (guia.currentHoleIdx >= 0) await Promise.all(abiertos.map(m => m.confirmarHoyoEnPantalla()))
    guia.nav.advanceHole()
  }

  const conPedido = motores.find(m => m.retiro.pedido)
  const conHoja = motores.find(m => m.confirmFinalize)

  return (
    <div className="scorer-pantalla" style={{ background: theme.bg, height: '100dvh', overflow: 'hidden', display: 'flex', flexDirection: 'column', userSelect: 'none' }}>

      <GrupoScorerHeader
        currentHole={hoyo}
        modoLabel={guia.modoLabel}
        anotadorNombre={guia.anotadorNombre}
        maxThru={thru}
        totalHoles={guia.totalHoles}
        onExit={() => router.push(salirA)}
        theme={theme}
        estadoDeGuardado={<EstadoDelGuardado tarjetas={motores.map(m => ({ ...envioDeTarjeta(m), nombre: tituloDe(m) }))} />}
      />

      <div style={{ padding: `${DENSIDAD_SCORER.franjaPy} 8px 0` }}>
        <PestanasDeLaTimba activa={pestana} onCambiar={setPestana} etiquetas={ETIQUETAS_DE_EQUIPOS} />
      </div>

      {pestana === 'juego' && (
        <div id={PANEL_DE_PESTANA('juego')} role="tabpanel" style={{ flex: 1, overflowY: 'auto', padding: '12px 8px', minHeight: 0 }}>
          {tipo === 'copa' ? <MarcadorDeLaCopa slug={slug} /> : <TablaDelTorneoEnVivo slug={slug} />}
          <EnlaceAlEnVivoDelTorneo slug={slug} />
        </div>
      )}

      {/* Scorecard: oculta (no desmontada) mientras se mira el Leaderboard: nada de lo anotado se pierde. */}
      <div hidden={pestana === 'juego'} style={{ display: pestana === 'juego' ? 'none' : 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <HoleProgressRow
          ordenHoyos={guia.ordenHoyos}
          currentHole={hoyo}
          setCurrentHole={(h) => { marcarTodo(); guia.setCurrentHole(h) }}
          hoyoCompleto={(h) => delProgreso.every(m => m.hoyoCompleto(h))}
          // Punto dorado donde ALGUIEN de las tarjetas abiertas recibe golpe, como en una ronda normal (Juanjo 10-dic):
          // la fuente es la del motor (`hoyoConGolpe`: golpes del match, nunca en gross ni con neto al total, así que
          // el Padre-Hijo no lo lleva); quién lo recibe lo dice el punto junto al nombre al entrar al hoyo.
          hoyoConGolpe={(h) => abiertos.some(m => m.hoyoConGolpe(h))}
          progressRowRef={guia.nav.progressRowRef}
          theme={theme}
        />
        <GrupoHoleInfoRow
          par={parComun}
          strokeIndex={siComun}
          yardaje={null}
          showNetStableford={false}
          maxStrokes={0}
          accion={<CompartirEnJuego de={compartir.de} enlaces={compartir.enlaces} color={theme.textFaint} />}
          theme={theme}
        />
        <div id={PANEL_DE_PESTANA('tarjeta')} role="tabpanel" style={{ flex: 1, overflowY: 'auto', padding: `${DENSIDAD_SCORER.panelPy} 8px`, minHeight: 0 }}>
          {motores.map((m) => (
            <TarjetaDeLaSalida
              key={m.codigo}
              tipo={tipo}
              motor={m}
              grupo={tarjetas.find(t => t.codigo === m.codigo)?.grupo ?? m.torneo?.grupo ?? null}
              detalle={detalleDe(m)}
              cerrada={cerradas[m.codigo] ?? null}
              // Misma regla que «salir de la pantalla» (`propiasPendientes`): también cuentan las «Sin cargar» y las que se entregan.
              quedanAbiertas={propiasPendientes.some(a => a.codigo !== m.codigo)}
              alTocar={marcarTodo}
              theme={theme}
            />
          ))}
          {/* La leyenda del punto dorado solo si alguna fila en pantalla lo lleva en este hoyo; va al pie y no mueve los − / +. */}
          {tipo === 'copa' && abiertos.some(algunoRecibeGolpeEnElHoyo) && <LeyendaDeGolpes theme={theme} />}
          {tipo === 'copa' && abiertos.some(necesitaAyudaGanaElHoyo) && <AyudaGanaElHoyo theme={theme} />}
        </div>
      </div>

      {/* «Sin conexión» abajo, sobre la barra: al aparecer achica el panel por abajo y no mueve los + / −. */}
      <ConexionScorerBanner conexion={conProblema.conexion} codigo={conProblema.codigo} sesionPerdida={motores.some(m => m.sesionPerdida)} />

      {/* En el Leaderboard no hay hoyo que anotar: sin barra Anterior / Siguiente. */}
      {pestana !== 'juego' && <GrupoNavBar
        currentHoleIdx={guia.currentHoleIdx}
        hoyoAnterior={guia.ordenHoyos[guia.currentHoleIdx - 1]}
        isLastHole={guia.isLastHole}
        canFinalize={false}
        finalizing={abiertos.some(m => m.cerrando)}
        congelada={congelada}
        actualizando={abiertos.some(m => m.repintando)}
        onPrev={() => { marcarTodo(); guia.nav.goToPrevHole() }}
        onNext={siguiente}
        onFinalize={() => {}}
        theme={theme}
      />}

      {conPedido?.retiro.pedido && (
        <HojaDeRetiro key={`${conPedido.codigo}-${conPedido.retiro.pedido.id}`} jugador={conPedido.retiro.pedido} detalle={DETALLE_RETIRO_TORNEO}
          onConfirmar={(desde) => { marcarTodo(); conPedido.retiro.confirmar(conPedido.retiro.pedido!.id, desde) }} onCancelar={conPedido.retiro.cancelar} />
      )}
      {conHoja && (
        <ConfirmarFinalizarHoja
          {...hojaFinalizarGrupo({
            esTimba: false, esSkins: false, hoyosSinJugarTimba: [], hoyosNadieJugoTimba: [], parEnPantallaTimba: conHoja.parEnPantallaTimba,
            hoyosPorMarcar: conHoja.hoyosPorMarcar, resultadoMatch: resultadoDelMatchDecidido(conHoja.matchDeLaHoja, conHoja.jugadores),
            // Varias tarjetas en pantalla: la hoja dice CUÁL se finaliza («¿Finalizar Lamarca?», «¿Finalizar match 3?»).
            finalizarCual: finalizarDe(conHoja),
            cruceSinTerminar: conHoja.cruceSinTerminar, quedoEnElHoyo: conHoja.cruceQuedoEnElHoyo,
          })}
          onConfirmar={() => conHoja.cerrarSiNoFrena(conHoja.finalizeRound, () => conHoja.setConfirmFinalize(false))}
          onCancelar={() => conHoja.setConfirmFinalize(false)}
        />
      )}
      {/* Hándicap de un equipo de club (la hoja de su tarjeta): solo se abre en la que lo pidió. */}
      {motores.map(m => <HandicapDeEquipoSheet key={`hcp-${m.codigo}`} h={m.handicap} />)}
    </div>
  )
}

/** Pestaña Leaderboard de la copa: su marcador (`CopaRyder`), de la misma fuente que el espectador. */
function MarcadorDeLaCopa({ slug }: { slug: string }) {
  const tabla = useTablaDelTorneoEnVivo(slug, true)
  if (tabla.estado === 'ok' && tabla.copa) return <CopaRyder copa={tabla.copa} audiencia="player" />
  return (
    <p role="status" style={{ padding: '24px 12px', textAlign: 'center', fontSize: '14px', color: 'var(--text-2)' }}>
      {tabla.estado === 'sin_tabla' ? 'No pudimos cargar la copa. Reintentando…' : 'Cargando la copa…'}
    </p>
  )
}

/** Ninguna tarjeta de la salida cargó: el motivo de la primera y Reintentar (todas). */
function ScorerSinTarjetas({ motores }: { motores: MotorDeTarjeta[] }) {
  const motivo = motores.find(m => m.loadError)?.loadError ?? 'No se pudo cargar la salida'
  return (
    <div className="scorer-pantalla" style={{ background: theme.bg, minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '16px', padding: '24px', textAlign: 'center' }}>
      <p style={{ margin: 0, fontSize: '16px', color: theme.text }}>{motivo}</p>
      <button type="button" onClick={() => { for (const m of motores) void m.recargar() }}
        style={{ minHeight: '48px', padding: '0 24px', borderRadius: '12px', border: 'none', background: theme.gold, color: 'var(--brand-dark)', fontSize: '16px', fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' }}>
        Reintentar
      </button>
    </div>
  )
}
