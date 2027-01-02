import { swatchDeTee } from '@/golf/courses/tee-colors'

/** El punto de color del tee. */
export function MuestraDeTee({ tee, lado = 14 }: { tee: string; lado?: number }) {
  const muestra = swatchDeTee(tee)
  return (
    <span
      aria-hidden="true"
      style={{
        flex: 'none', width: lado, height: lado, borderRadius: '50%', background: muestra?.swatch ?? 'var(--text-3)',
        border: muestra?.border ? `1px solid ${muestra.border}` : 'none',
      }}
    />
  )
}
