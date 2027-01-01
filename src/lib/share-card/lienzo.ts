// Formas sobre el canvas.
export type Ctx = CanvasRenderingContext2D

export function rect(ctx: Ctx, x: number, y: number, ancho: number, alto: number, color: string) {
  ctx.fillStyle = color
  ctx.fillRect(x, y, ancho, alto)
}

/** Cuadrado de puntas redondas. Con `arcTo`: `roundRect` no está en los Safari más viejos que soportamos. */
export function cuadrado(ctx: Ctx, x: number, y: number, lado: number, radio: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x + radio, y)
  ctx.arcTo(x + lado, y, x + lado, y + lado, radio)
  ctx.arcTo(x + lado, y + lado, x, y + lado, radio)
  ctx.arcTo(x, y + lado, x, y, radio)
  ctx.arcTo(x, y, x + lado, y, radio)
  ctx.closePath()
  ctx.fill()
}
