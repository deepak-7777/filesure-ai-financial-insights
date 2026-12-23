const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function build(year, month, day, format, raw) {
  const date = new Date(Date.UTC(year, month - 1, day))
  const valid = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  if (!valid) return { iso: null, valid: false, format, raw }
  const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return { iso, valid: true, format, raw }
}

/** Accept YYYY-MM-DD and DD/MM/YYYY. Slash dates are day/month/year. */
export function parseFiledDate(value) {
  if (typeof value !== 'string') {
    return { iso: null, valid: false, format: value == null ? 'missing' : 'unrecognised', raw: value ?? null }
  }

  const raw = value.trim()
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw)
  if (iso) return build(Number(iso[1]), Number(iso[2]), Number(iso[3]), 'iso', raw)

  const dmy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw)
  if (dmy) return build(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]), 'dmy', raw)

  return { iso: null, valid: false, format: 'unrecognised', raw }
}

export function formatDisplayDate(iso) {
  if (typeof iso !== 'string') return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return null
  const month = MONTHS[Number(match[2]) - 1]
  if (!month) return null
  return `${Number(match[3])} ${month} ${match[1]}`
}
