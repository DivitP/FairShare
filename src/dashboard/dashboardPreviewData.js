const usdFormatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
export function formatUSD(cents = 0) {
  return usdFormatter.format(cents / 100)
}
