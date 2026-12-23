import { formatDisplayDate, parseFiledDate } from './dates.js'
import { formatCount, formatInr, formatLakhs } from './format.js'
import { roundMoney, toLakhs } from './money.js'

function stableStringify(value) {
  if (value === undefined) return '"__undefined__"'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`
  return `{${Object.keys(value)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
    .join(',')}}`
}

function contentSignature(record) {
  const copy = { ...record }
  delete copy.filed
  delete copy.id
  return stableStringify(copy)
}

export function isRevisedNote(note) {
  return String(note ?? '').trim().toLowerCase() === 'revised'
}

export function fyParts(value) {
  if (typeof value !== 'string') return null
  const match = /^(\d{4})-(\d{2})$/.exec(value.trim())
  if (!match) return null
  const start = Number(match[1])
  const end = Number(match[2])
  return {
    label: `${start}-${String(end).padStart(2, '0')}`,
    start,
    end,
    wellFormed: end === (start + 1) % 100,
  }
}

function fyLabelFromStart(start) {
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}

function moneyStatus(result) {
  return result.status === 'ok' ? result.lakhs : null
}

function figuresKey(row) {
  return [row.revenueStatus, row.revenueLakhs, row.profitStatus, row.profitLakhs].join('|')
}

function sameFigures(rows) {
  if (rows.length === 0) return true
  const first = figuresKey(rows[0])
  return rows.every((row) => figuresKey(row) === first)
}

function pickCanonical(rows) {
  const iso = rows.filter((row) => row.dateFormat === 'iso' && row.filedValid)
  const dated = rows.filter((row) => row.filedValid)
  const pool = iso.length ? iso : dated.length ? dated : rows
  return [...pool].sort((a, b) => a.index - b.index)[0]
}

function buildSummary(row) {
  if (row.invalid) return 'This entry is not a filing object, so none of its fields are shown as facts.'

  if (row.form === 'Accounts') {
    if (row.revenueStatus === 'ok' || row.profitStatus === 'ok') {
      return `Revenue ${formatLakhs(row.revenueLakhs)} · Profit ${formatLakhs(row.profitLakhs)}`
    }
    return 'Revenue and profit could not be converted into lakhs.'
  }

  if (row.form === 'Annual return') {
    const count = row.source.shareholders
    return typeof count === 'number' ? `${formatCount(count)} shareholders` : 'Shareholder count was not reported.'
  }

  if (row.form === 'Incorporation') {
    const names = Array.isArray(row.source.directors) ? row.source.directors.filter((name) => typeof name === 'string') : []
    const capital = typeof row.source.capital_inr === 'number' ? `${formatInr(row.source.capital_inr)} (${formatLakhs(row.capitalLakhs)})` : null
    return [names.length ? `Directors named: ${names.join(', ')}` : null, capital ? `Capital ${capital}` : null]
      .filter(Boolean)
      .join(' · ')
  }

  if (row.form === 'Share allotment') {
    const shares = typeof row.source.shares === 'number' ? `${formatCount(row.source.shares)} shares` : null
    const raised = typeof row.source.raised_inr === 'number' ? `${formatInr(row.source.raised_inr)} raised (${formatLakhs(row.raisedLakhs)})` : null
    return [shares, raised].filter(Boolean).join(' · ')
  }

  if (row.form === 'Loan registered' || row.form === 'Loan repaid') {
    const lender = typeof row.source.lender === 'string' ? row.source.lender : 'Lender not named'
    const amount = typeof row.source.amount_inr === 'number' ? `${formatInr(row.source.amount_inr)} (${formatLakhs(row.amountLakhs)})` : 'Amount not reported'
    return `${lender} · ${amount}`
  }

  if (row.form === 'Director left' || row.form === 'Director joined') {
    return typeof row.source.name === 'string' ? row.source.name : 'Name was not reported.'
  }

  return row.form || 'Filing'
}

function marginPct(revenue, profit) {
  if (typeof revenue !== 'number' || typeof profit !== 'number' || revenue === 0) return null
  return (profit / revenue) * 100
}

function hasAnyKey(rows, keys) {
  return rows.some((row) => keys.some((key) => row.source && row.source[key] != null))
}

export function processFilings(data) {
  const sourceFilings = Array.isArray(data?.filings) ? data.filings : []
  const companyName = typeof data?.company === 'string' && data.company.trim() ? data.company.trim() : null
  const datasetNote = typeof data?.note === 'string' && data.note.trim() ? data.note.trim() : null

  const filings = sourceFilings.map((record, index) => {
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      return {
        invalid: true,
        index,
        source: record,
        id: null,
        form: null,
        financialYear: null,
        filedRaw: null,
        filedIso: null,
        filedValid: false,
        filedDisplay: null,
        dateFormat: 'unrecognised',
        note: null,
        revised: false,
        unit: null,
        revenueLakhs: null,
        profitLakhs: null,
        revenueStatus: 'missing',
        profitStatus: 'missing',
        amountLakhs: null,
        capitalLakhs: null,
        raisedLakhs: null,
        summary: '',
        flags: ['Unreadable'],
        isDuplicate: false,
        usedInPrimarySeries: false,
      }
    }

    const filed = parseFiledDate(record.filed)
    const revenue = Object.prototype.hasOwnProperty.call(record, 'revenue') ? toLakhs(record.revenue, record.unit) : { lakhs: null, status: 'missing' }
    const profit = Object.prototype.hasOwnProperty.call(record, 'profit') ? toLakhs(record.profit, record.unit) : { lakhs: null, status: 'missing' }
    const amount = Object.prototype.hasOwnProperty.call(record, 'amount_inr') ? toLakhs(record.amount_inr, 'rupees') : { lakhs: null, status: 'missing' }
    const capital = Object.prototype.hasOwnProperty.call(record, 'capital_inr') ? toLakhs(record.capital_inr, 'rupees') : { lakhs: null, status: 'missing' }
    const raised = Object.prototype.hasOwnProperty.call(record, 'raised_inr') ? toLakhs(record.raised_inr, 'rupees') : { lakhs: null, status: 'missing' }

    const row = {
      invalid: false,
      index,
      source: record,
      id: record.id == null ? null : String(record.id),
      form: record.form == null ? null : String(record.form),
      financialYear: record.financial_year == null ? null : String(record.financial_year),
      filedRaw: record.filed == null ? null : String(record.filed),
      filedIso: filed.iso,
      filedValid: filed.valid,
      filedDisplay: filed.iso ? formatDisplayDate(filed.iso) : null,
      dateFormat: filed.format,
      note: record.note == null ? null : String(record.note),
      revised: isRevisedNote(record.note),
      unit: record.unit == null ? null : String(record.unit),
      revenueLakhs: moneyStatus(revenue),
      profitLakhs: moneyStatus(profit),
      revenueStatus: revenue.status,
      profitStatus: profit.status,
      amountLakhs: moneyStatus(amount),
      capitalLakhs: moneyStatus(capital),
      raisedLakhs: moneyStatus(raised),
      summary: '',
      flags: [],
      isDuplicate: false,
      usedInPrimarySeries: false,
    }
    row.summary = buildSummary(row)
    return row
  })

  const valid = filings.filter((row) => !row.invalid)

  const idGroups = new Map()
  const contentGroups = new Map()
  for (const row of valid) {
    const idKey = row.id == null ? `missing-id-${row.index}` : row.id
    const contentKey = contentSignature(row.source)
    row.contentKey = contentKey
    if (!idGroups.has(idKey)) idGroups.set(idKey, [])
    if (!contentGroups.has(contentKey)) contentGroups.set(contentKey, [])
    idGroups.get(idKey).push(row)
    contentGroups.get(contentKey).push(row)
  }

  for (const row of valid) {
    const idKey = row.id == null ? `missing-id-${row.index}` : row.id
    row.idTwins = idGroups.get(idKey).length
    row.contentTwins = contentGroups.get(row.contentKey).length
    row.isDuplicate = row.idTwins > 1 || row.contentTwins > 1
    if (row.isDuplicate) row.flags.push('Duplicate')
    if (row.revised) row.flags.push('Revised')
  }

  const accountsByYear = new Map()
  for (const row of valid) {
    if (row.form !== 'Accounts' || !row.financialYear) continue
    if (!accountsByYear.has(row.financialYear)) accountsByYear.set(row.financialYear, [])
    accountsByYear.get(row.financialYear).push(row)
  }

  const yearDecisions = new Map()
  const conflictYears = []

  for (const [year, rows] of accountsByYear) {
    const revised = rows.filter((row) => row.revised)
    const originals = rows.filter((row) => !row.revised)
    let decision

    if (revised.length >= 1 && sameFigures(revised)) {
      decision = { kind: 'revised', primary: pickCanonical(revised), originals, rows }
    } else if (revised.length > 1) {
      decision = { kind: 'conflict', primary: null, originals: rows, rows }
    } else if (sameFigures(rows)) {
      decision = { kind: 'single', primary: pickCanonical(rows), originals: [], rows }
    } else {
      decision = { kind: 'conflict', primary: null, originals: rows, rows }
    }

    if (decision.kind === 'conflict') conflictYears.push(year)
    else decision.primary.usedInPrimarySeries = true

    if (decision.kind === 'revised') {
      for (const original of originals) {
        if (!original.flags.includes('Original')) original.flags.push('Original')
      }
    }

    yearDecisions.set(year, decision)
  }

  for (const row of valid) {
    if (row.usedInPrimarySeries) row.flags.push('Used in charts')
  }

  const wellFormedStarts = [...accountsByYear.keys()]
    .map((year) => fyParts(year))
    .filter((parts) => parts?.wellFormed)
    .map((parts) => parts.start)

  const labels = []
  if (wellFormedStarts.length) {
    const min = Math.min(...wellFormedStarts)
    const max = Math.max(...wellFormedStarts)
    for (let start = min; start <= max; start += 1) labels.push(fyLabelFromStart(start))
  }
  for (const year of accountsByYear.keys()) {
    if (!labels.includes(year)) labels.push(year)
  }

  const series = labels.map((year) => {
    const decision = yearDecisions.get(year)
    if (!decision) {
      return {
        financialYear: year,
        missing: true,
        conflict: false,
        revenueLakhs: null,
        profitLakhs: null,
        marginPct: null,
        filingId: null,
        filedDisplay: null,
        filedRaw: null,
        unit: null,
        rawRevenue: null,
        rawProfit: null,
        revised: false,
        duplicateCount: 0,
        anomaly: null,
        changePct: null,
        changeFromYear: null,
        changeSkips: [],
        originalFilingId: null,
        originalRevenueLakhs: null,
        originalProfitLakhs: null,
        sourceFilingIds: [],
      }
    }

    if (decision.kind === 'conflict') {
      return {
        financialYear: year,
        missing: false,
        conflict: true,
        revenueLakhs: null,
        profitLakhs: null,
        marginPct: null,
        filingId: null,
        filedDisplay: null,
        filedRaw: null,
        unit: null,
        rawRevenue: null,
        rawProfit: null,
        revised: false,
        duplicateCount: decision.rows.length,
        anomaly: null,
        changePct: null,
        changeFromYear: null,
        changeSkips: [],
        originalFilingId: null,
        originalRevenueLakhs: null,
        originalProfitLakhs: null,
        sourceFilingIds: decision.rows.map((row) => row.id),
      }
    }

    const primary = decision.primary
    const original = decision.originals.length === 1 ? decision.originals[0] : null
    return {
      financialYear: year,
      missing: false,
      conflict: false,
      revenueLakhs: primary.revenueLakhs,
      profitLakhs: primary.profitLakhs,
      marginPct: marginPct(primary.revenueLakhs, primary.profitLakhs),
      filingId: primary.id,
      filedDisplay: primary.filedDisplay,
      filedRaw: primary.filedRaw,
      unit: primary.unit,
      rawRevenue: primary.source.revenue ?? null,
      rawProfit: primary.source.profit ?? null,
      revised: decision.kind === 'revised',
      duplicateCount: decision.rows.length,
      anomaly: null,
      changePct: null,
      changeFromYear: null,
      changeSkips: [],
      originalFilingId: original?.id ?? null,
      originalRevenueLakhs: original?.revenueLakhs ?? null,
      originalProfitLakhs: original?.profitLakhs ?? null,
      sourceFilingIds: decision.rows.map((row) => row.id),
    }
  })

  let previous = null
  for (const point of series) {
    if (point.missing || point.conflict || point.revenueLakhs == null) continue
    if (previous?.revenueLakhs != null) {
      const fromStart = fyParts(previous.financialYear)?.start
      const toStart = fyParts(point.financialYear)?.start
      const skipped = []
      if (fromStart != null && toStart != null) {
        for (let year = fromStart + 1; year < toStart; year += 1) skipped.push(fyLabelFromStart(year))
      }
      point.changeFromYear = previous.financialYear
      point.changeSkips = skipped
      point.changePct = ((point.revenueLakhs - previous.revenueLakhs) / Math.abs(previous.revenueLakhs)) * 100
    }
    previous = point
  }

  const comparisons = []
  for (const [year, decision] of yearDecisions) {
    if (decision.kind !== 'revised' || !decision.primary) continue
    const comparable = decision.originals.length === 1 ? decision.originals[0] : null
    comparisons.push({
      financialYear: year,
      revised: decision.primary,
      originals: decision.originals,
      revenueDelta: comparable ? roundMoney(decision.primary.revenueLakhs - comparable.revenueLakhs) : null,
      profitDelta: comparable ? roundMoney(decision.primary.profitLakhs - comparable.profitLakhs) : null,
    })
  }

  const anomalies = []

  for (const [id, rows] of idGroups) {
    if (rows.length < 2 || String(id).startsWith('missing-id-')) continue
    const dates = rows.map((row) => row.filedRaw)
    const sameContent = sameFigures(rows) && new Set(rows.map((row) => row.contentKey)).size === 1
    const canonical = pickCanonical(rows)
    const facts = [
      `Filing ID ${id} is on ${rows.length} rows in the extract.`,
      `Forms: ${rows.map((row) => row.form || 'Unknown form').join(', ')}.`,
      `Filed text on those rows: ${dates.map((date) => `"${date}"`).join(' and ')}.`,
    ]
    if (sameContent) {
      facts.push('Aside from the date text, the rows carry the same content, including the same revenue and profit.')
    } else {
      facts.push('The rows share an ID, but the other fields are not identical. They are not merged into one figure.')
    }
    const slash = rows.find((row) => row.dateFormat === 'dmy' && row.filedValid)
    const iso = rows.find((row) => row.dateFormat === 'iso' && row.filedValid)
    if (slash && iso && slash.filedIso === iso.filedIso) {
      facts.push(`Read as day/month/year, ${slash.filedRaw} is ${slash.filedDisplay}, the same calendar day as ${iso.filedRaw}. The ISO row confirms that reading.`)
    }
    anomalies.push({
      id: `duplicate-${id}`,
      severity: sameContent ? 'review' : 'attention',
      order: 3,
      title: `Filing ${id} appears twice`,
      facts,
      interpretation: sameContent ? null : 'The extract does not say which copy should replace the other.',
      filingIds: [id],
      handling: sameContent
        ? `Both rows stay in the filing table and are marked Duplicate. Charts use the figures once. The row filed as "${canonical.filedRaw}" is marked "Used in charts" because its date is written as YYYY-MM-DD.`
        : 'Both rows stay in the filing table. Neither row is used as the only chart figure for that year.',
    })
  }

  for (const rows of contentGroups.values()) {
    if (rows.length < 2) continue
    const ids = [...new Set(rows.map((row) => row.id))]
    if (ids.length < 2) continue
    anomalies.push({
      id: `content-duplicate-${rows.map((row) => row.index).join('-')}`,
      severity: 'review',
      order: 3.5,
      title: `Different filing IDs repeat the same content`,
      facts: [`Filing IDs ${ids.join(', ')} match once the ID and the date text are set aside.`],
      interpretation: null,
      filingIds: ids,
      handling: 'Each row stays in the filing table and is marked Duplicate. Chart selection still follows the financial-year rules below.',
    })
  }

  for (const comparison of comparisons) {
    const revised = comparison.revised
    const original = comparison.originals.length === 1 ? comparison.originals[0] : null
    const facts = [
      `${revised.id} is the revised accounts for FY ${comparison.financialYear}. It was filed on ${revised.filedDisplay || revised.filedRaw}. The note on that row is "${revised.note}".`,
      `Revised revenue is ${formatLakhs(revised.revenueLakhs)}. Revised profit is ${formatLakhs(revised.profitLakhs)}.`,
    ]
    if (original) {
      facts.push(`${original.id} is the earlier accounts for the same year, filed on ${original.filedDisplay || original.filedRaw}. It has no revision note.`)
      facts.push(`Original revenue is ${formatLakhs(original.revenueLakhs)}. Original profit is ${formatLakhs(original.profitLakhs)}.`)
      facts.push(`Revised minus original: revenue ${formatLakhs(comparison.revenueDelta)}, profit ${formatLakhs(comparison.profitDelta)}.`)
    } else {
      facts.push(`This year has ${comparison.originals.length} non-revised account rows, so a single original-to-revised difference is not calculated.`)
    }
    anomalies.push({
      id: `revised-${comparison.financialYear}`,
      severity: 'context',
      order: 5,
      title: `FY ${comparison.financialYear} was filed, then revised`,
      facts,
      interpretation: 'The extract marks the later row as revised. It does not say why the figures moved.',
      filingIds: [revised.id, ...comparison.originals.map((row) => row.id)].filter(Boolean),
      handling: `Charts use ${revised.id} only and label it Revised. ${original ? original.id : 'The earlier row'} is not drawn as a second financial year. A comparison chart keeps both figures visible, and both rows stay in the filing table.`,
    })
  }

  for (const year of conflictYears) {
    const rows = accountsByYear.get(year)
    anomalies.push({
      id: `conflicting-accounts-${year}`,
      severity: 'attention',
      order: 2.5,
      title: `FY ${year} has accounts that do not agree`,
      facts: rows.map((row) => `${row.id || 'Row ' + (row.index + 1)} filed ${row.filedRaw}: revenue ${formatLakhs(row.revenueLakhs)}, profit ${formatLakhs(row.profitLakhs)}.`),
      interpretation: 'The extract does not say which row is the one to keep.',
      filingIds: rows.map((row) => row.id).filter(Boolean),
      handling: 'The year is left blank on the charts. Every source row remains in the filing table.',
    })
  }

  const missingYears = series.filter((point) => point.missing).map((point) => point.financialYear)
  if (missingYears.length) {
    const present = series.filter((point) => !point.missing).map((point) => point.financialYear)
    anomalies.push({
      id: 'missing-years',
      severity: 'review',
      order: 4,
      title: missingYears.length === 1 ? `FY ${missingYears[0]} has no financial filing` : 'Some financial years have no accounts',
      facts: [
        `Accounts in this extract cover ${present.join(', ')}.`,
        `${missingYears.join(', ')} ${missingYears.length === 1 ? 'has' : 'have'} no accounts row.`,
        'No number was invented for the gap.',
      ],
      interpretation: 'A missing row means this extract does not contain the filing. It does not, by itself, prove that the company never filed.',
      filingIds: [],
      handling: 'The missing year is shown as a gap on the timeline of years and on the charts. The line does not connect across it. A percentage that reaches across the gap is labelled with the skipped year.',
    })
  }

  const registrations = valid.filter((row) => row.form === 'Loan registered')
  const repayments = valid.filter((row) => row.form === 'Loan repaid')
  const flaggedLoanIds = []
  for (const repayment of repayments) {
    const matches = registrations.filter((row) => row.source.lender === repayment.source.lender && row.source.amount_inr === repayment.source.amount_inr)
    for (const registration of matches) {
      if (!repayment.filedIso || !registration.filedIso || repayment.filedIso >= registration.filedIso) continue
      flaggedLoanIds.push(repayment.id, registration.id)
      anomalies.push({
        id: `loan-chronology-${repayment.id}-${registration.id}`,
        severity: 'attention',
        order: 1,
        title: 'The loan repayment is filed before the loan registration',
        facts: [
          `${repayment.id} is "${repayment.form}", filed ${repayment.filedDisplay}. Lender: ${repayment.source.lender}. Amount: ${formatInr(repayment.source.amount_inr)} (${formatLakhs(repayment.amountLakhs)}).`,
          `${registration.id} is "${registration.form}", filed ${registration.filedDisplay}. Lender: ${registration.source.lender}. Amount: ${formatInr(registration.source.amount_inr)} (${formatLakhs(registration.amountLakhs)}).`,
          'The repayment date is earlier than the registration date. The lender name and the amount match.',
        ],
        interpretation: 'The file does not say these rows are the same loan. It does not say why the repayment filing date comes first. The field is "filed", so these are the dates stored on the rows, not a separate event-date field.',
        filingIds: [repayment.id, registration.id].filter(Boolean),
        handling: 'Both events stay on the timeline in filed-date order, so the repayment appears first. The dashboard does not turn the pair into an outstanding balance of zero.',
      })
    }
  }

  const plotted = series.filter((point) => !point.missing && !point.conflict && point.revenueLakhs != null)
  for (let index = 1; index < plotted.length - 1; index += 1) {
    const previousPoint = plotted[index - 1]
    const current = plotted[index]
    const next = plotted[index + 1]
    if (previousPoint.revenueLakhs <= 0 || current.revenueLakhs <= 0 || next.revenueLakhs <= 0) continue
    const floor = Math.min(previousPoint.revenueLakhs, next.revenueLakhs)
    const cap = Math.max(previousPoint.revenueLakhs, next.revenueLakhs)
    if (current.revenueLakhs >= floor * 0.1 && current.revenueLakhs <= cap * 10) continue
    current.anomaly = 'scale'
    const margins = [previousPoint, current, next].map((point) => point.marginPct)
    const marginsClose = margins.every((value) => value != null) && Math.max(...margins) - Math.min(...margins) <= 2
    const asCrores = current.unit?.toLowerCase() === 'lakhs' && typeof current.rawRevenue === 'number'
      ? toLakhs(current.rawRevenue, 'crores').lakhs
      : null
    const facts = [
      `FY ${previousPoint.financialYear} (${previousPoint.filingId}): revenue ${formatLakhs(previousPoint.revenueLakhs)}, profit ${formatLakhs(previousPoint.profitLakhs)}, margin ${previousPoint.marginPct == null ? '—' : `${previousPoint.marginPct.toFixed(2)}%`}. Filed unit: ${previousPoint.unit}.`,
      `FY ${current.financialYear} (${current.filingId}): revenue ${formatLakhs(current.revenueLakhs)}, profit ${formatLakhs(current.profitLakhs)}, margin ${current.marginPct == null ? '—' : `${current.marginPct.toFixed(2)}%`}. Filed unit: ${current.unit}. Raw revenue: ${current.rawRevenue}.`,
      `FY ${next.financialYear} (${next.filingId}): revenue ${formatLakhs(next.revenueLakhs)}, profit ${formatLakhs(next.profitLakhs)}, margin ${next.marginPct == null ? '—' : `${next.marginPct.toFixed(2)}%`}. Filed unit: ${next.unit}.`,
    ]
    anomalies.push({
      id: `scale-${current.financialYear}`,
      severity: 'attention',
      order: 2,
      title: `FY ${current.financialYear} revenue is far below the years on either side`,
      facts,
      interpretation: marginsClose
        ? `The profit margins of these three years sit close together. If the FY ${current.financialYear} unit had been crores instead of ${current.unit}, ${current.rawRevenue} would be ${formatLakhs(asCrores)}. That would sit between the neighbouring revenues. The file says "${current.unit}". The crore reading is a possibility, not a correction.`
        : 'The file does not explain the swing. It is not automatically an error.',
      filingIds: [previousPoint.filingId, current.filingId, next.filingId].filter(Boolean),
      handling: `Charts plot ${formatLakhs(current.revenueLakhs)}, the figure produced from the filed unit. The bar uses a separate colour so the small amount is visible. The raw unit stays in the table and the tooltip.`,
    })
  }

  const returns = valid
    .filter((row) => row.form === 'Annual return')
    .map((row) => ({
      id: row.id,
      financialYear: row.financialYear,
      filedDisplay: row.filedDisplay,
      filedIso: row.filedIso,
      shareholders: typeof row.source.shareholders === 'number' ? row.source.shareholders : null,
    }))
    .sort((a, b) => String(a.financialYear).localeCompare(String(b.financialYear)) || String(a.filedIso).localeCompare(String(b.filedIso)))

  const allotments = valid
    .filter((row) => row.form === 'Share allotment')
    .map((row) => {
      const shares = typeof row.source.shares === 'number' ? row.source.shares : null
      const raised = typeof row.source.raised_inr === 'number' ? row.source.raised_inr : null
      return {
        id: row.id,
        filedDisplay: row.filedDisplay,
        filedIso: row.filedIso,
        shares,
        raisedInr: raised,
        raisedLakhs: row.raisedLakhs,
        pricePerShare: shares && raised != null && shares !== 0 ? raised / shares : null,
      }
    })

  const counted = returns.filter((row) => row.shareholders != null && row.filedIso)
  for (let index = 1; index < counted.length; index += 1) {
    const earlier = counted[index - 1]
    const later = counted[index]
    if (earlier.shareholders === later.shareholders) continue
    const between = allotments.filter((row) => row.filedIso && row.filedIso > earlier.filedIso && row.filedIso < later.filedIso)
    const facts = [
      `${earlier.id}, the FY ${earlier.financialYear} annual return filed ${earlier.filedDisplay}, reports ${formatCount(earlier.shareholders)} shareholders.`,
      `${later.id}, the FY ${later.financialYear} annual return filed ${later.filedDisplay}, reports ${formatCount(later.shareholders)} shareholders.`,
    ]
    if (between.length) {
      for (const allotment of between) {
        facts.push(`${allotment.id}, filed ${allotment.filedDisplay}, allots ${formatCount(allotment.shares)} shares and raises ${formatInr(allotment.raisedInr)} (${formatLakhs(allotment.raisedLakhs)}). It does not give a shareholder count or any names.`)
      }
    } else {
      facts.push('No share-allotment filing sits between these two returns.')
    }
    anomalies.push({
      id: `shareholders-${earlier.id}-${later.id}`,
      severity: 'context',
      order: 6,
      title: `The shareholder count changes from ${formatCount(earlier.shareholders)} to ${formatCount(later.shareholders)}`,
      facts,
      interpretation: 'The allotment is the only share event between the two counts. The extract does not say it caused the change, and it names no shareholder.',
      filingIds: [earlier.id, later.id, ...between.map((row) => row.id)].filter(Boolean),
      handling: 'The dashboard shows the counts on the returns that report them, and shows the allotment as its own event. It does not fill in names or a count for the years in between.',
    })
  }

  const unknownUnitRows = valid.filter((row) => row.form === 'Accounts' && (row.revenueStatus === 'unknown-unit' || row.profitStatus === 'unknown-unit' || row.revenueStatus === 'invalid' || row.profitStatus === 'invalid'))
  if (unknownUnitRows.length) {
    anomalies.push({
      id: 'unconverted-accounts',
      severity: 'attention',
      order: 2.2,
      title: 'Some account figures were not converted',
      facts: unknownUnitRows.map((row) => `${row.id || 'Row ' + (row.index + 1)} has unit "${row.unit ?? ''}" and conversion status revenue ${row.revenueStatus}, profit ${row.profitStatus}.`),
      interpretation: null,
      filingIds: unknownUnitRows.map((row) => row.id).filter(Boolean),
      handling: 'Unconverted figures stay blank. They are not plotted as zero.',
    })
  }

  const badDates = valid.filter((row) => row.filedRaw != null && !row.filedValid)
  if (badDates.length) {
    anomalies.push({
      id: 'unparsed-dates',
      severity: 'review',
      order: 4.5,
      title: 'Some filing dates could not be read',
      facts: badDates.map((row) => `${row.id || 'Row ' + (row.index + 1)} has filed value "${row.filedRaw}".`),
      interpretation: 'Recognised formats are YYYY-MM-DD and DD/MM/YYYY.',
      filingIds: badDates.map((row) => row.id).filter(Boolean),
      handling: 'The original text is still shown. The row is placed after the dated events.',
    })
  }

  const accountYears = [...accountsByYear.keys()]
  const returnYears = returns.map((row) => row.financialYear).filter(Boolean)
  const accountYearsWithoutReturn = accountYears.filter((year) => !returnYears.includes(year))
  const filingKeys = new Set(valid.flatMap((row) => Object.keys(row.source)))
  const topKeys = data && typeof data === 'object' ? Object.keys(data) : []
  const identityChecks = [
    ['CIN', ['cin', 'CIN']],
    ['Company status', ['status', 'company_status']],
    ['Registered address', ['address', 'registered_address']],
    ['ROC', ['roc', 'roc_code']],
  ]
  const missingIdentity = identityChecks
    .filter(([, keys]) => !keys.some((key) => topKeys.includes(key) || filingKeys.has(key)))
    .map(([label]) => label)

  const accountRows = valid.filter((row) => row.form === 'Accounts')
  const statementGaps = []
  if (!hasAnyKey(accountRows, ['assets', 'total_assets'])) statementGaps.push('assets')
  if (!hasAnyKey(accountRows, ['liabilities', 'total_liabilities'])) statementGaps.push('liabilities')
  if (!hasAnyKey(accountRows, ['borrowings', 'total_borrowings'])) statementGaps.push('borrowings')

  anomalies.push({
    id: 'incomplete-extract',
    severity: 'context',
    order: 7,
    title: 'Several company facts are not in this extract',
    facts: [
      missingIdentity.length ? `There is no field for ${missingIdentity.join(', ')}.` : 'The identity fields checked here are present.',
      statementGaps.length ? `No accounts row includes ${statementGaps.join(', ')}.` : 'Accounts rows include the statement fields checked here.',
      accountYearsWithoutReturn.length
        ? `Annual returns are on file for ${returnYears.join(', ') || 'no year'}. Account years without an annual return in this extract: ${accountYearsWithoutReturn.join(', ')}.`
        : 'Every account year in this extract also has an annual return.',
    ],
    interpretation: 'Absence from this file is not the same as absence from the company record.',
    filingIds: [],
    handling: 'The overview lists only the facts that exist. Assets, liabilities, and an outstanding-borrowing total are not given cards. Missing annual returns are named here and are not created.',
  })

  if (datasetNote) {
    anomalies.push({
      id: 'dataset-note',
      severity: 'context',
      order: 8,
      title: 'The source file says these figures are made up',
      facts: [`The note on the file says: "${datasetNote}"`],
      interpretation: null,
      filingIds: [],
      handling: 'The note is shown at the top of the page. The figures are still plotted, because they are the figures in the file. Nothing is replaced with outside information.',
    })
  }

  const unreadable = filings.filter((row) => row.invalid)
  if (unreadable.length) {
    anomalies.push({
      id: 'unreadable-rows',
      severity: 'attention',
      order: 0,
      title: 'Some entries are not filing records',
      facts: [`${unreadable.length} ${unreadable.length === 1 ? 'entry is not' : 'entries are not'} an object, so it cannot be read as a filing.`],
      interpretation: null,
      filingIds: [],
      handling: 'The entry stays in the filing list as unreadable. Its contents are not turned into company facts.',
    })
  }

  anomalies.sort((a, b) => a.order - b.order || a.severity.localeCompare(b.severity))

  const directorEvents = []
  for (const row of valid) {
    if (row.form === 'Incorporation' && Array.isArray(row.source.directors)) {
      for (const name of row.source.directors) {
        if (typeof name !== 'string') continue
        directorEvents.push({
          name,
          event: 'Named on the incorporation filing',
          filedDisplay: row.filedDisplay,
          filedIso: row.filedIso,
          id: row.id,
          index: row.index,
        })
      }
    }
    if (row.form === 'Director left' || row.form === 'Director joined') {
      directorEvents.push({
        name: typeof row.source.name === 'string' ? row.source.name : 'Name not in the filing',
        event: row.form,
        filedDisplay: row.filedDisplay,
        filedIso: row.filedIso,
        id: row.id,
        index: row.index,
      })
    }
  }
  directorEvents.sort((a, b) => String(a.filedIso).localeCompare(String(b.filedIso)) || a.index - b.index)

  const incorporation = valid.find((row) => row.form === 'Incorporation') ?? null
  const latest = [...series].reverse().find((point) => !point.missing && !point.conflict && (point.revenueLakhs != null || point.profitLakhs != null)) ?? null

  const loanEvents = [...registrations, ...repayments].sort((a, b) => String(a.filedIso).localeCompare(String(b.filedIso)) || a.index - b.index)

  return {
    companyName,
    datasetNote,
    filings,
    series,
    comparisons,
    anomalies,
    directorEvents,
    shareholderReturns: returns,
    allotments,
    loans: {
      events: loanEvents,
      flaggedIds: [...new Set(flaggedLoanIds)],
    },
    incorporation,
    latest,
    missingYears,
    missingIdentity,
    statementGaps,
    accountYearsWithoutReturn,
  }
}

export function filingSearchText(row) {
  return [row.id, row.form, row.financialYear, row.filedRaw, row.note, row.summary, row.flags.join(' '), JSON.stringify(row.source ?? null)]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
}
