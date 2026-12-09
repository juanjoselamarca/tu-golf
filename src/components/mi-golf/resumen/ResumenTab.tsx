// La pestaña Resumen de Mi Golf. Solo pinta el `ResumenVM` (cada bloque trae su estado:
// error ≠ vacío, y un bloque caído no tumba al resto); no lee nada por su cuenta.
import type { ResumenVM } from '@/lib/mi-golf/view-models'
import { resumenConErrores } from '@/lib/mi-golf/resumen-presentacion'
import { Reintentar } from './Reintentar'
import { FranjaEnJuego } from './FranjaEnJuego'
import { IndicesHero } from './IndicesHero'
import { GraficoDiferenciales } from './GraficoDiferenciales'
import { TusTarjetasResumen } from './TusTarjetasResumen'
import { ProximoTorneo } from './ProximoTorneo'
import { EnlacesResumen } from './EnlacesResumen'

export function ResumenTab({ vm }: { vm: ResumenVM }) {
  return (
    <div style={{ maxWidth: 640, margin: '0 auto', padding: '0 16px 48px' }}>
      {resumenConErrores(vm) && <Reintentar texto="No pudimos cargar todo tu resumen." />}
      <FranjaEnJuego enJuego={vm.enJuego} />
      <IndicesHero golfers={vm.indices.golfers} fedegolf={vm.indices.fedegolf} categoria={vm.categoria} />
      <GraficoDiferenciales grafico={vm.grafico} tendencia={vm.tendencia} />
      <TusTarjetasResumen ultimaRonda={vm.ultimaRonda} fedegolf={vm.fedegolf} indiceFedegolf={vm.indices.fedegolf} />
      <ProximoTorneo torneo={vm.proximoTorneo} />
      <EnlacesResumen />
    </div>
  )
}
