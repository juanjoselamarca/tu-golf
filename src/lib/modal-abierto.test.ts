import { describe, it, expect, afterEach } from 'vitest'
import { hayModalAbierto } from './modal-abierto'

afterEach(() => { document.body.innerHTML = '' })

describe('hayModalAbierto', () => {
  it.each(['dialog', 'alertdialog'])('un %s con aria-modal cuenta', (role) => {
    document.body.innerHTML = `<div role="${role}" aria-modal="true"></div>`
    expect(hayModalAbierto()).toBe(true)
  })

  it('un diálogo no modal, o nada, no cuenta', () => {
    expect(hayModalAbierto()).toBe(false)
    document.body.innerHTML = '<div role="dialog"></div><div aria-modal="true"></div>'
    expect(hayModalAbierto()).toBe(false)
  })
})
