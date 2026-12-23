const LAKH = 100000

function roundLakhs(value) {
  return Math.round(value * 1e6) / 1e6
}

/**
 * Convert a filed amount into INR lakhs.
 * Missing, blank, and invalid values stay null. They are never treated as zero.
 * Unknown units stay null so a guess cannot enter a chart.
 */
export function toLakhs(value, unit) {
  if (value === null || value === undefined || value === '') {
    return { lakhs: null, status: 'missing' }
  }

  const numeric = typeof value === 'number' ? value : Number(String(value).replace(/,/g, '').trim())
  if (!Number.isFinite(numeric)) {
    return { lakhs: null, status: 'invalid' }
  }

  const name = String(unit ?? '').trim().toLowerCase()
  let lakhs
  if (name === 'rupees' || name === 'rupee' || name === 'inr') lakhs = numeric / LAKH
  else if (name === 'lakhs' || name === 'lakh' || name === 'lac' || name === 'lacs') lakhs = numeric
  else if (name === 'crores' || name === 'crore' || name === 'cr') lakhs = numeric * 100
  else return { lakhs: null, status: 'unknown-unit' }

  return { lakhs: roundLakhs(lakhs), status: 'ok' }
}

export function roundMoney(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return roundLakhs(value)
}
