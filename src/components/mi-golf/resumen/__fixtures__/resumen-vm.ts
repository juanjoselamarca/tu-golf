// View-models del Resumen para tests y capturas, con los datos reales del mockup v4 (cuenta de
// prueba de Juanjo, 9-dic-2026): diferenciales Golfers+ 25-sep → 6-dic, la ronda de Las Brisas
// del 6-dic y las últimas tarjetas FedeGolf. Cada estado sale de `conDatos` cambiando lo justo.
import type { EstadoFedegolf } from '@/lib/fedegolf/estado-vinculo'
import type { ClubVM, PanelFedegolfVM, ResumenVM } from '@/lib/mi-golf/view-models'
import { getNivel } from '@/golf/stats/categoria'
import { contarResultadosDeTarjeta } from '@/golf/stats/conteo-de-tarjeta'
import { rangoYDelGrafico } from '@/golf/stats/serie-diferenciales'
import { textoDeTendencia } from '@/golf/stats/tendencia-diferencial'

const club = (nombre: string, monograma: string, recorrido: string | null = null): ClubVM => ({ nombre, recorrido, esFederado: true, monograma })
const LEONES = club('C.G. Los Leones', 'LL')
const BRISAS = club('C.G. Las Brisas De Santo Domingo', 'LB', 'Sur - Norte')

const DIFERENCIALES: [string, number][] = [
  ['2026-09-25', 16.78], ['2026-09-26', 11.38], ['2026-09-27', 12.01], ['2026-10-04', 13.88], ['2026-10-10', 10.55], ['2026-10-23', 15.07],
  ['2026-10-30', 15.07], ['2026-11-02', 14.15], ['2026-11-04', 13.31], ['2026-11-13', 18.49], ['2026-11-15', 18.03], ['2026-12-06', 14.17],
]
const PARES = [4, 4, 4, 3, 5, 4, 3, 5, 4, 4, 4, 4, 3, 5, 4, 3, 5, 4]
const TARJETA = [3, 7, 5, 4, 5, 5, 3, 7, 6, 4, 4, 5, 4, 7, 4, 5, 5, 6]

const FEDEGOLF_FILAS: [string, number, number][] = [
  ['2026-11-15', 98, 20.5], ['2026-10-24', 87, 11.3], ['2026-10-23', 92, 15.5], ['2026-10-10', 87, 11.3], ['2026-10-04', 90, 13.9],
]

const vinculado: EstadoFedegolf = { estado: 'vinculado', indice: 8.5, ultimoSync: '2026-12-09T10:00:00Z' }

const panelFedegolf = (vinculo: EstadoFedegolf, conFilas = true, actualizado = 'Actualizado hoy'): PanelFedegolfVM => ({
  estado: 'ok',
  vinculo,
  tarjetas: {
    estado: 'ok',
    filas: conFilas
      ? FEDEGOLF_FILAS.map(([fecha, gross, diferencial], i) => ({ id: `fg-${i}`, club: LEONES, fecha, hoyos: 18, tee: null, gross, diferencial }))
      : [],
  },
  actualizado,
})

export const conDatos: ResumenVM = {
  enJuego: { estado: 'nada' },
  indices: {
    golfers: { estado: 'ok', indice: { estado: 'con-indice', valor: 10.4, texto: '10.4' }, actualizado: 'Actualizado el 7 dic' },
    fedegolf: { estado: 'ok', vinculo: 'vinculado', indice: { estado: 'con-indice', valor: 8.5, texto: '8.5' }, actualizado: 'Actualizado hoy' },
  },
  categoria: { estado: 'ok', nivel: getNivel(8.5), fuente: 'fedegolf', rotuloFuente: 'según tu índice FedeGolf' },
  grafico: {
    estado: 'ok',
    puntos: DIFERENCIALES.map(([played_at, diferencial], i) => ({ id: `r-${i}`, played_at, diferencial })),
    referencia: 10.4,
    rangoY: rangoYDelGrafico(DIFERENCIALES.map(([, d]) => d), 10.4)!,
  },
  tendencia: { estado: 'ok', texto: textoDeTendencia({ direccion: 'down', delta: 2.5, dias: 30 })!, sentido: 'sube' },
  ultimaRonda: {
    estado: 'ok', id: 'r-11', club: BRISAS, fecha: '2026-12-06', tee: 'rojo', hoyos: 18, gross: 89, vsPar: 17, diferencial: 14.17,
    fueraDePromedios: null, soloTotal: false, tarjeta: TARJETA, pares: PARES, hoyosEstimados: [],
    conteo: contarResultadosDeTarjeta(TARJETA, PARES),
  },
  fedegolf: panelFedegolf(vinculado),
  proximoTorneo: {
    estado: 'ok', id: 't-1', slug: 'prueba-ryder', nombre: 'PRUEBA Ryder', club: LEONES, fechaInicio: '2026-12-10',
    estadoDelTorneo: 'por_jugar', miInscripcion: 'approved', etiquetaDias: 'Mañana',
  },
}

export const enJuego: ResumenVM = {
  ...conDatos,
  enJuego: { estado: 'ok', tipo: 'ronda', id: 'rl-1', codigo: 'ABC123', club: LEONES, formatoJuego: 'scramble', holes: 9, anoto: true },
}

export const sinVinculo: ResumenVM = {
  ...conDatos,
  indices: { ...conDatos.indices, fedegolf: { estado: 'no_vinculado' } },
  categoria: { estado: 'ok', nivel: getNivel(10.4), fuente: 'golfers', rotuloFuente: null },
  fedegolf: panelFedegolf({ estado: 'no_vinculado' }, false),
}

export const requiereReconexion: ResumenVM = {
  ...conDatos,
  indices: { ...conDatos.indices, fedegolf: { estado: 'ok', vinculo: 'requiere_reconexion', indice: { estado: 'con-indice', valor: 8.5, texto: '8.5' }, actualizado: 'Actualizado hace 12 días' } },
  fedegolf: panelFedegolf({ estado: 'requiere_reconexion', ultimoIndice: 8.5, ultimoSync: '2026-11-27T10:00:00Z', sinIndiceDesde: null }, true, 'Actualizado hace 12 días'),
}

export const sinIndiceVigente: ResumenVM = {
  ...conDatos,
  indices: { ...conDatos.indices, fedegolf: { estado: 'ok', vinculo: 'sin_indice_vigente', indice: { estado: 'sin-indice' }, actualizado: null } },
  categoria: { estado: 'ok', nivel: getNivel(10.4), fuente: 'golfers', rotuloFuente: 'según tu índice Golfers+' },
  fedegolf: panelFedegolf({ estado: 'sin_indice_vigente', ultimoIndice: 8.5, desde: '2026-11-30' }),
}

export const usuarioNuevo: ResumenVM = {
  enJuego: { estado: 'nada' },
  indices: { golfers: { estado: 'ok', indice: { estado: 'sin-indice' }, actualizado: null }, fedegolf: { estado: 'no_vinculado' } },
  categoria: { estado: 'sin-indice' },
  grafico: { estado: 'insuficiente' },
  tendencia: { estado: 'sin-tendencia' },
  ultimaRonda: { estado: 'vacio' },
  fedegolf: panelFedegolf({ estado: 'no_vinculado' }, false),
  proximoTorneo: { estado: 'ninguno' },
}

/** Todo caído a la vez: cada bloque dice lo suyo y la página sigue en pie. */
export const todoConError: ResumenVM = {
  enJuego: { estado: 'error' },
  indices: { golfers: { estado: 'error' }, fedegolf: { estado: 'error' } },
  categoria: { estado: 'error' },
  grafico: { estado: 'error' },
  tendencia: { estado: 'error' },
  ultimaRonda: { estado: 'error' },
  fedegolf: { estado: 'error' },
  proximoTorneo: { estado: 'error' },
}

/** La misma ronda con los dos últimos hoyos estimados (WHS): la franja no los cuenta. */
const ESTIMADOS = [16, 17]
export const conHoyosEstimados: ResumenVM = {
  ...conDatos,
  ultimaRonda: {
    ...(conDatos.ultimaRonda as Extract<ResumenVM['ultimaRonda'], { estado: 'ok' }>),
    hoyosEstimados: ESTIMADOS,
    conteo: contarResultadosDeTarjeta(TARJETA, PARES, { estimados: ESTIMADOS }),
  },
}

/**
 * Gráfico cuyo último punto es el mínimo de la serie (la última ronda fue la mejor): la línea
 * llega bajando, el rótulo no cabe debajo (fechas) y no puede quedar cruzado por la línea.
 */
export function conUltimoMinimo(anterior: number, ultimo: number): ResumenVM {
  const serie: [string, number][] = [...DIFERENCIALES.slice(0, -2), ['2026-11-15', anterior], ['2026-12-06', ultimo]]
  return {
    ...conDatos,
    grafico: {
      estado: 'ok',
      puntos: serie.map(([played_at, diferencial], i) => ({ id: `r-${i}`, played_at, diferencial })),
      referencia: 10.4,
      rangoY: rangoYDelGrafico(serie.map(([, d]) => d), 10.4)!,
    },
  }
}

export const ESTADOS_DEL_RESUMEN = {
  'con-datos': conDatos,
  'en-juego': enJuego,
  'sin-vinculo': sinVinculo,
  'requiere-reconexion': requiereReconexion,
  'sin-indice-vigente': sinIndiceVigente,
  'usuario-nuevo': usuarioNuevo,
  'con-errores': todoConError,
} as const
