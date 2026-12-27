/** `2997381416` with 6 decimals becomes `2,997.38`. */
export function units(atoms: string | bigint, decimals: number, digits = 2): string {
  const value = BigInt(atoms)
  const abs = value < 0n ? -value : value
  const base = 10n ** BigInt(decimals)
  // Truncates. Rounding up could show an amount nobody ever had.
  const fraction = (abs % base).toString().padStart(decimals, '0').slice(0, digits)
  const whole = (abs / base).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${value < 0n ? '-' : ''}${whole}${digits && fraction ? `.${fraction}` : ''}`
}
