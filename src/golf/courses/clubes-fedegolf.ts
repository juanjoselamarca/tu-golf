/**
 * Catálogo de clubes federados de FedeGolf (id del club en fedegolf.cl + nombre OFICIAL literal).
 * FUENTE ÚNICA: el nombre que la app muestra de un club sale de aquí (`clubOficial`), nunca recortado.
 * No hay tabla de clubes en la base: `courses.fedegolf_club_id` apunta a estos ids.
 */

export interface FedegolfClub {
  id: number
  nombre: string
}

export const FEDEGOLF_CLUBES: readonly FedegolfClub[] = [
  { id: 31, nombre: 'A.A. Antofagasta' },
  { id: 72, nombre: 'C.C. Bellavista' },
  { id: 41, nombre: 'C.C. Coya' },
  { id: 18, nombre: 'C.C. Granadilla' },
  { id: 43, nombre: 'C.C. La Posada' },
  { id: 49, nombre: 'C.C. Osorno' },
  { id: 23, nombre: 'C.C. Pan De Azucar' },
  { id: 51, nombre: 'C.G. 7 Rios' },
  { id: 57, nombre: 'C.G. Angostura' },
  { id: 79, nombre: 'C.G. Bahia Coique' },
  { id: 36, nombre: 'C.G. Barquito Chanaral' },
  { id: 21, nombre: 'C.G. Cachagua' },
  { id: 27, nombre: 'C.G. Costa Cachagua' },
  { id: 50, nombre: 'C.G. El Alba' },
  { id: 26, nombre: 'C.G. Huinganal' },
  { id: 3, nombre: 'C.G. La Dehesa' },
  { id: 24, nombre: 'C.G. La Serena' },
  { id: 12, nombre: 'C.G. Las Araucarias' },
  { id: 6, nombre: 'C.G. Las Brisas De Chicureo' },
  { id: 16, nombre: 'C.G. Las Brisas De Santo Domingo' },
  { id: 7, nombre: 'C.G. Lomas De La Dehesa' },
  { id: 5, nombre: 'C.G. Los Leones' },
  { id: 14, nombre: 'C.G. Los Lirios Rancagua' },
  { id: 58, nombre: 'C.G. Mapocho' },
  { id: 25, nombre: 'C.G. Papudo' },
  { id: 53, nombre: 'C.G. Rinconada De Chillan' },
  { id: 28, nombre: 'C.G. Rio Blanco' },
  { id: 33, nombre: 'C.G. Rio Lluta' },
  { id: 38, nombre: 'C.G. Rio Loa' },
  { id: 17, nombre: 'C.G. Rocas De Santo Domingo' },
  { id: 22, nombre: 'C.G. Santa Augusta' },
  { id: 2, nombre: 'C.G. Sport Frances' },
  { id: 37, nombre: 'C.G. Tocopilla' },
  { id: 8, nombre: 'C.G. Valle Escondido' },
  { id: 56, nombre: 'C.G.P. El Principal' },
  { id: 19, nombre: 'C.N.C. Las Salinas' },
  { id: 44, nombre: 'C.N.C. Tumbes' },
  { id: 15, nombre: 'Cancha Internacional' },
  { id: 1, nombre: 'Club De Polo y Equitacion S.C.' },
  { id: 9, nombre: 'Hacienda Chicureo C.G.' },
  { id: 10, nombre: 'Hacienda Santa Martina' },
  { id: 35, nombre: 'Iquique C.C.' },
  { id: 54, nombre: 'Magallanes G.C.' },
  { id: 20, nombre: 'Marbella C.C.' },
  { id: 30, nombre: 'Marina Golf Rapel' },
  { id: 75, nombre: 'Nevados de Villarica' },
  { id: 46, nombre: 'Nueva Frontera C.C.' },
  { id: 73, nombre: 'Patagonia Virgin Frutillar' },
  { id: 4, nombre: 'Prince Of Wales C.C.' },
  { id: 34, nombre: 'Quinteros Golf C.C.' },
  { id: 42, nombre: 'Talca C.C.' },
  { id: 48, nombre: 'Valdivia G.C.' },
]
