'use client'

import type { ReactNode } from 'react'
import { useMotorDeTarjeta, type MotorDeTarjeta } from '../../hooks/useMotorDeTarjeta'
import type { OpcionesDelMotor } from '../../hooks/navegar-del-motor'

/**
 * Un motor (`useMotorDeTarjeta`) por tarjeta de la salida, montados en cadena (render-prop recursivo: un hook por
 * componente, sin efectos para subir estado). `key` = código: cada tarjeta tiene su carga, su cola y su respaldo; una
 * tarjeta que entra o sale no remonta a las otras ni mezcla sus golpes.
 */
export function ConMotores({ codigos, opcionesDe, children }: {
  codigos: readonly string[]
  opcionesDe: (codigo: string) => OpcionesDelMotor
  children: (motores: MotorDeTarjeta[]) => ReactNode
}) {
  return <Eslabon codigos={codigos} i={0} previos={[]} opcionesDe={opcionesDe}>{children}</Eslabon>
}

function Eslabon({ codigos, i, previos, opcionesDe, children }: {
  codigos: readonly string[]
  i: number
  previos: MotorDeTarjeta[]
  opcionesDe: (codigo: string) => OpcionesDelMotor
  children: (motores: MotorDeTarjeta[]) => ReactNode
}) {
  if (i >= codigos.length) return <>{children(previos)}</>
  return (
    <UnMotor key={codigos[i]} codigo={codigos[i]} opciones={opcionesDe(codigos[i])}>
      {(motor) => <Eslabon codigos={codigos} i={i + 1} previos={[...previos, motor]} opcionesDe={opcionesDe}>{children}</Eslabon>}
    </UnMotor>
  )
}

function UnMotor({ codigo, opciones, children }: {
  codigo: string
  opciones: OpcionesDelMotor
  children: (motor: MotorDeTarjeta) => ReactNode
}) {
  const motor = useMotorDeTarjeta(codigo, opciones)
  return <>{children(motor)}</>
}
