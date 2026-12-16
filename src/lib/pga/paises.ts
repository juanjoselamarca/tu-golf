/* ── Country → ISO 3166-1 alpha-2 (for flagcdn.com images) ── */
export const COUNTRY_ISO: Record<string, string> = {
  'United States': 'us', 'USA': 'us', 'South Korea': 'kr', 'Canada': 'ca',
  'England': 'gb-eng', 'Australia': 'au', 'Spain': 'es',
  'Norway': 'no', 'Sweden': 'se', 'Japan': 'jp',
  'Ireland': 'ie', 'Scotland': 'gb-sct', 'Germany': 'de',
  'France': 'fr', 'Italy': 'it', 'Argentina': 'ar',
  'Chile': 'cl', 'Colombia': 'co', 'Mexico': 'mx',
  'South Africa': 'za', 'Denmark': 'dk', 'Belgium': 'be',
  'Netherlands': 'nl', 'New Zealand': 'nz', 'China': 'cn',
  'Thailand': 'th', 'Brazil': 'br', 'Northern Ireland': 'gb-nir',
  'Wales': 'gb-wls', 'Fiji': 'fj', 'Venezuela': 've',
  'Czech Republic': 'cz', 'Austria': 'at', 'Portugal': 'pt',
  'Philippines': 'ph', 'Singapore': 'sg', 'Taiwan': 'tw',
  'India': 'in', 'Poland': 'pl', 'Switzerland': 'ch',
  'Finland': 'fi', 'Zimbabwe': 'zw', 'Paraguay': 'py',
  'Puerto Rico': 'pr', 'Bermuda': 'bm',
  'Peru': 'pe', 'Uruguay': 'uy', 'Ecuador': 'ec', 'Bolivia': 'bo',
  'Costa Rica': 'cr', 'Dominican Republic': 'do', 'Guatemala': 'gt',
  'Honduras': 'hn', 'Nicaragua': 'ni', 'Panama': 'pa',
  'El Salvador': 'sv', 'Cuba': 'cu',
  'Iceland': 'is', 'Chinese Taipei': 'tw', 'Czechia': 'cz', 'United Arab Emirates': 'ae',
}

/** Países que el widget destaca (código ISO). Cada uno debe existir en COUNTRY_ISO o su bandera no sale. */
export const LATAM = new Set(['cl', 'ar', 'mx', 'co', 've', 'pe', 'uy', 'ec', 'br', 'py', 'pr', 'bo', 'cr', 'do', 'gt', 'hn', 'ni', 'pa', 'sv', 'cu'])
