import { env } from '@shared/config'

export function sanitizeAmountInput(raw: string, maxDecimals = env.assetDecimals): string {
  let result = ''
  let seenDot = false
  let fractionDigits = 0

  for (const char of raw.replace(',', '.')) {
    if (char >= '0' && char <= '9') {
      if (seenDot) {
        if (fractionDigits >= maxDecimals) {
          continue
        }
        fractionDigits += 1
      }
      result += char
      continue
    }
    if (char === '.' && !seenDot) {
      seenDot = true
      result += '.'
    }
  }

  return result
}

function parseUnsignedAmount(raw: string): bigint {
  const trimmed = sanitizeAmountInput(raw.trim())
  if (!trimmed || trimmed === '.') {
    throw new Error('Enter an amount.')
  }
  const [wholeRaw, fraction = ''] = trimmed.split('.')
  const whole = wholeRaw === '' ? '0' : wholeRaw
  if (!/^\d+$/.test(whole) || (fraction && !/^\d+$/.test(fraction))) {
    throw new Error('Amount must be a positive number.')
  }
  if (fraction.length > env.assetDecimals) {
    throw new Error(`Amount supports at most ${env.assetDecimals} decimal places.`)
  }
  const padded = (fraction + '0'.repeat(env.assetDecimals)).slice(0, env.assetDecimals)
  return BigInt(whole) * 10n ** BigInt(env.assetDecimals) + BigInt(padded || '0')
}

export function parseAmount(raw: string): bigint {
  const value = parseUnsignedAmount(raw)
  if (value === 0n) {
    throw new Error('Amount must be greater than zero.')
  }
  return value
}

export function formatAmount(value: bigint, decimals = env.assetDecimals): string {
  const negative = value < 0n
  const abs = negative ? -value : value
  const base = 10n ** BigInt(decimals)
  const whole = abs / base
  const fraction = (abs % base).toString().padStart(decimals, '0').replace(/0+$/, '')
  const rendered = fraction ? `${whole.toString()}.${fraction}` : whole.toString()
  return negative ? `-${rendered}` : rendered
}

export function formatXlm(value: bigint, decimals = env.assetDecimals): string {
  return `${formatAmount(value, decimals)} XLM`
}

export function amountToNumber(value: bigint, decimals = env.assetDecimals): number {
  return Number(formatAmount(value, decimals))
}

export function formatUsdFromXlm(xlmAmount: number, price = env.xlmUsdPrice): string {
  const usd = Number.isFinite(xlmAmount) ? xlmAmount * price : 0
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 2,
  }).format(usd)
}

export function parseHorizonXlm(raw: string | undefined): bigint {
  if (!raw || raw === '—') {
    return 0n
  }
  try {
    return parseUnsignedAmount(raw.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, ''))
  } catch {
    return 0n
  }
}
