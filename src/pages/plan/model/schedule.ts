export interface ScheduledPayout {
  readonly at: number
}

export function payoutIntervals(payouts: readonly ScheduledPayout[], now: number): bigint[] {
  return payouts.map((payout, index) => {
    const previous = index === 0 ? now : payouts[index - 1]?.at
    if (previous === undefined || payout.at < previous) {
      throw new Error('Payout time must be in the future.')
    }
    return BigInt(payout.at - previous)
  })
}
