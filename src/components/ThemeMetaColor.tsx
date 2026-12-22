'use client'

import { useEffect } from 'react'
import { useTheme } from '@/contexts/ThemeContext'

/** The page --bg of each theme (globals.css), for code that cannot read the CSS variable. */
export const PAGE_BG = {
  light: '#fafaf7',
  dark: '#070d18',
} as const

export function ThemeMetaColor() {
  const { theme } = useTheme()

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) {
      meta.setAttribute('content', PAGE_BG[theme])
    }
  }, [theme])

  return null
}
