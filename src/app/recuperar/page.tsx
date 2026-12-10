import { RecuperarForm } from './RecuperarForm'

/**
 * Server Component: lee `?email` en el servidor para que la tarjeta venga completa en el HTML
 * (con `useSearchParams` en el cliente quedaba en blanco hasta hidratar, justo con mala señal).
 */
export default async function RecuperarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { email } = await searchParams
  return <RecuperarForm emailInicial={typeof email === 'string' ? email.slice(0, 320) : ''} />
}
