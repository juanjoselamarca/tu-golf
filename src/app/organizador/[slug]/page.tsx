import { redirect } from 'next/navigation'

/**
 * El panel del torneo vive en /organizador/<slug>/jugadores (sus pestañas: Preparar, Inscritos, Grupos…). Un link
 * recortado a /organizador/<slug> caía en «Página no encontrada» (simulación LB Open, 09-dic): lleva al panel, que
 * hace su propio control de sesión y permisos.
 */
export default async function PanelDelTorneoRaiz(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  redirect(`/organizador/${encodeURIComponent(slug)}/jugadores`)
}
