export const XLM_TOKEN = {
  id: 'xlm',
  ticker: 'XLM',
  name: 'Stellar Lumens',
  icon: '/assets/xlm.svg',
  decimals: 7,
} as const

export type TokenCatalogItem = typeof XLM_TOKEN
