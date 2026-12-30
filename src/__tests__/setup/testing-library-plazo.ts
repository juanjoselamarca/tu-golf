import { vi } from 'vitest'

// waitFor/findBy de testing-library se rinden a los 1000 ms (su default), aunque el test tenga 30 s. Con la suite
// completa en paralelo, una cadena MutationObserver → requestAnimationFrame correcta pasó del segundo y el test
// falló sin bug (FollowRoundButton, 29-dic). 5 s da margen; waitFor sale apenas la condición se cumple, así que un
// test que pasa no tarda más. Va como vi.mock para que solo pague el import el archivo que usa testing-library.
export const PLAZO_TESTING_LIBRARY_MS = 5000

vi.mock('@testing-library/react', async importOriginal => {
  const original = await importOriginal<typeof import('@testing-library/react')>()
  original.configure({ asyncUtilTimeout: PLAZO_TESTING_LIBRARY_MS })
  return original
})
