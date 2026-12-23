import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { parseFiledDate } from '../src/lib/dates.js'
import { toLakhs } from '../src/lib/money.js'
import { processFilings } from '../src/lib/processFilings.js'

const root = dirname(fileURLToPath(import.meta.url))
const actual = JSON.parse(readFileSync(join(root, '../src/data/filings.json'), 'utf8'))

function close(actualValue, expected, tolerance = 0.02) {
  assert.ok(Math.abs(actualValue - expected) < tolerance, `${actualValue} is not within ${tolerance} of ${expected}`)
}

describe('toLakhs', () => {
  it('converts rupees, lakhs, and crores', () => {
    assert.equal(toLakhs(1840000, 'rupees').lakhs, 18.4)
    assert.equal(toLakhs(96.4, 'lakhs').lakhs, 96.4)
    assert.equal(toLakhs(6.38, 'crores').lakhs, 638)
    assert.equal(toLakhs(0.54, 'crores').lakhs, 54)
    assert.equal(toLakhs(12000000, 'rupees').lakhs, 120)
  })

  it('does not turn missing or unknown units into zero', () => {
    assert.equal(toLakhs(null, 'lakhs').status, 'missing')
    assert.equal(toLakhs(null, 'lakhs').lakhs, null)
    assert.equal(toLakhs(5, 'widgets').status, 'unknown-unit')
    assert.equal(toLakhs(5, 'widgets').lakhs, null)
    assert.equal(toLakhs('not-a-number', 'lakhs').status, 'invalid')
  })
})

describe('parseFiledDate', () => {
  it('reads both formats used in the extract', () => {
    assert.equal(parseFiledDate('2019-10-29').iso, '2019-10-29')
    assert.equal(parseFiledDate('29/10/2019').iso, '2019-10-29')
    assert.equal(parseFiledDate('29/10/2019').format, 'dmy')
  })

  it('rejects impossible dates', () => {
    assert.equal(parseFiledDate('31/02/2019').valid, false)
    assert.equal(parseFiledDate('not a date').valid, false)
  })
})

describe('Tarangini extract', () => {
  const model = processFilings(actual)

  it('keeps every source row', () => {
    assert.equal(actual.filings.length, 19)
    assert.equal(model.filings.length, 19)
    assert.equal(model.companyName, 'Tarangini Packaging Private Limited')
  })

  it('uses the revised FY 2021-22 figures once', () => {
    const year = model.series.find((point) => point.financialYear === '2021-22')
    assert.equal(year.filingId, 'S1171')
    assert.equal(year.revised, true)
    assert.equal(year.revenueLakhs, 412.9)
    assert.equal(year.profitLakhs, 29.8)
    assert.equal(year.originalFilingId, 'S1166')
    assert.equal(year.originalRevenueLakhs, 402.9)
    assert.equal(year.originalProfitLakhs, 31.5)
    assert.equal(model.series.filter((point) => point.financialYear === '2021-22').length, 1)
    assert.equal(model.comparisons[0].revenueDelta, 10)
    assert.equal(model.comparisons[0].profitDelta, -1.7)
    assert.equal(model.filings.find((row) => row.id === 'S1166').usedInPrimarySeries, false)
  })

  it('collapses the S1081 duplicate without deleting it', () => {
    const twins = model.filings.filter((row) => row.id === 'S1081')
    assert.equal(twins.length, 2)
    assert.equal(twins.filter((row) => row.isDuplicate).length, 2)
    assert.equal(twins.filter((row) => row.usedInPrimarySeries).length, 1)
    assert.equal(twins.find((row) => row.usedInPrimarySeries).filedRaw, '2019-10-29')
    const year = model.series.find((point) => point.financialYear === '2018-19')
    assert.equal(year.revenueLakhs, 214.7)
    assert.equal(year.duplicateCount, 2)
  })

  it('leaves FY 2020-21 empty and labels the jump across it', () => {
    const gap = model.series.find((point) => point.financialYear === '2020-21')
    assert.equal(gap.missing, true)
    assert.equal(gap.revenueLakhs, null)
    assert.notEqual(gap.revenueLakhs, 0)
    const next = model.series.find((point) => point.financialYear === '2021-22')
    assert.deepEqual(next.changeSkips, ['2020-21'])
    close(next.changePct, 108.22)
    assert.equal(model.series.length, 9)
  })

  it('records the loan order and the FY 2023-24 scale break', () => {
    assert.ok(model.anomalies.some((item) => item.id === 'loan-chronology-S1190-S1102'))
    assert.ok(model.anomalies.some((item) => item.id === 'scale-2023-24'))
    const odd = model.series.find((point) => point.financialYear === '2023-24')
    assert.equal(odd.revenueLakhs, 8.91)
    assert.equal(odd.profitLakhs, 0.77)
    assert.equal(odd.anomaly, 'scale')
    const rebound = model.series.find((point) => point.financialYear === '2024-25')
    close(rebound.changePct, 12521.77, 0.1)
    assert.equal(model.latest.filingId, 'S1266')
    assert.equal(model.latest.revenueLakhs, 1124.6)
    assert.equal(model.latest.profitLakhs, 102.3)
  })
})

describe('edge cases', () => {
  it('does not plot conflicting duplicates', () => {
    const model = processFilings({
      company: 'Example',
      filings: [
        { id: 'B', form: 'Accounts', filed: '2020-10-01', financial_year: '2019-20', unit: 'lakhs', revenue: 10, profit: 1 },
        { id: 'B', form: 'Accounts', filed: '2020-10-02', financial_year: '2019-20', unit: 'lakhs', revenue: 12, profit: 1 },
      ],
    })
    const point = model.series.find((item) => item.financialYear === '2019-20')
    assert.equal(point.conflict, true)
    assert.equal(point.revenueLakhs, null)
    assert.equal(model.filings.length, 2)
    assert.ok(model.anomalies.some((item) => item.id === 'conflicting-accounts-2019-20'))
  })

  it('keeps a null revenue null', () => {
    const model = processFilings({
      company: 'Example',
      filings: [
        { id: 'C', form: 'Accounts', filed: '2020-10-01', financial_year: '2019-20', unit: 'lakhs', revenue: null, profit: 1 },
      ],
    })
    assert.equal(model.series[0].revenueLakhs, null)
    assert.equal(model.series[0].profitLakhs, 1)
  })
})
