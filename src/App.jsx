import { useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  CircleHelp,
  FileClock,
  FileSearch,
  IndianRupee,
  Search,
  ShieldAlert,
  Users,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import filingData from './data/filings.json'
import { formatCount, formatInr, formatLakhs, formatPct } from './lib/format.js'
import { filingSearchText, processFilings } from './lib/processFilings.js'
import './App.css'

const model = processFilings(filingData)

const formLabels = {
  Accounts: 'Accounts',
  'Annual return': 'Annual return',
  Incorporation: 'Incorporation',
  'Share allotment': 'Share allotment',
  'Loan registered': 'Loan registered',
  'Loan repaid': 'Loan repaid',
  'Director joined': 'Director joined',
  'Director left': 'Director left',
}

function MetricCard({ icon: Icon, label, value, detail, tone = 'blue' }) {
  return (
    <article className="metric-card">
      <div className={`metric-icon metric-icon-${tone}`} aria-hidden="true">
        <Icon size={19} strokeWidth={1.8} />
      </div>
      <p className="metric-label">{label}</p>
      <p className="metric-value">{value}</p>
      <p className="metric-detail">{detail}</p>
    </article>
  )
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const point = payload[0]?.payload
  if (!point) return null
  const values = payload.filter((item) => typeof item.value === 'number')

  return (
    <div className="chart-tooltip">
      <strong>FY {label}</strong>
      {values.map((item) => (
        <p key={item.dataKey} style={{ color: item.color }}>
          <span>{item.name}</span>
          <strong>{formatLakhs(item.value)}</strong>
        </p>
      ))}
      {point.missing && <small>No accounts filing in this extract.</small>}
      {point.conflict && <small>Conflicting accounts; no figure is plotted.</small>}
      {point.revised && <small>Revised filing used for this year.</small>}
      {point.anomaly === 'scale' && <small>Filed figure flagged for review.</small>}
    </div>
  )
}

function FinancialChart({ title, description, data, dataKey, color, anomalyColor, icon: Icon, profit = false }) {
  return (
    <article className="panel chart-panel">
      <div className="panel-heading">
        <div>
          <div className="eyebrow"><Icon size={15} /> Financial performance</div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        <span className="chart-unit">₹ lakhs</span>
      </div>
      <div className="chart-wrap">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 12, right: 8, left: -12, bottom: 30 }} barCategoryGap="34%">
            <CartesianGrid vertical={false} stroke="#e8edf3" strokeDasharray="3 5" />
            <XAxis
              dataKey="financialYear"
              axisLine={false}
              tickLine={false}
              interval={0}
              angle={-28}
              textAnchor="end"
              height={48}
              tick={{ fill: '#758398', fontSize: 10 }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fill: '#758398', fontSize: 10 }}
              tickFormatter={(value) => formatCount(value)}
              width={52}
            />
            {profit && <ReferenceLine y={0} stroke="#aeb9c7" />}
            <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f1f5fa' }} />
            <Bar dataKey={dataKey} name={title} fill={color} radius={[5, 5, 0, 0]} maxBarSize={36}>
              {data.map((point) => (
                <Cell
                  key={point.financialYear}
                  fill={point.anomaly === 'scale' ? anomalyColor : color}
                  radius={[5, 5, 0, 0]}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="chart-footnote">
        <span className="chart-legend-dot" style={{ backgroundColor: color }} />
        <span>Reported figures</span>
        <span className="chart-legend-dot chart-legend-anomaly" />
        <span>Flagged for review</span>
        <span className="chart-gap-note">Gaps are not treated as zero.</span>
      </div>
    </article>
  )
}

function SeverityBadge({ severity }) {
  const labels = {
    attention: 'Needs attention',
    review: 'Review',
    context: 'Context',
  }

  return <span className={`severity-badge severity-${severity}`}>{labels[severity] || 'Information'}</span>
}

function FilingDetails({ row }) {
  const entries = Object.entries(row.source || {}).filter(([, value]) => value !== null && value !== undefined)
  return (
    <details className="filing-details">
      <summary>Source fields <ChevronDown size={14} /></summary>
      <dl>
        {entries.map(([key, value]) => (
          <div key={key}>
            <dt>{key.replaceAll('_', ' ')}</dt>
            <dd>{Array.isArray(value) ? value.join(', ') : String(value)}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}

function App() {
  const [query, setQuery] = useState('')
  const [formFilter, setFormFilter] = useState('All filings')

  const latest = model.latest
  const incorporation = model.incorporation
  const directorNames = Array.isArray(incorporation?.source?.directors)
    ? incorporation.source.directors.filter((name) => typeof name === 'string')
    : []
  const capitalAtIncorporation = typeof incorporation?.source?.capital_inr === 'number'
    ? formatInr(incorporation.source.capital_inr)
    : 'Not in extract'
  const accountYears = model.series.filter((point) => !point.missing && !point.conflict).length
  const forms = [...new Set(model.filings.map((row) => row.form).filter(Boolean))]
  const normalizedQuery = query.trim().toLowerCase()
  const filteredFilings = model.filings.filter((row) => {
    const matchesQuery = !normalizedQuery || filingSearchText(row).includes(normalizedQuery)
    const matchesForm = formFilter === 'All filings' || row.form === formFilter
    return matchesQuery && matchesForm
  })

  const timeline = [...model.filings]
    .sort((a, b) => String(b.filedIso || '').localeCompare(String(a.filedIso || '')) || b.index - a.index)
    .slice(0, 6)

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#overview" aria-label="FileSure dashboard home">
          <span className="brand-mark"><Check size={18} strokeWidth={2.7} /></span>
          <span>File<span>Sure</span></span>
        </a>
        <nav className="top-nav" aria-label="Dashboard navigation">
          <a className="nav-link nav-link-active" href="#overview">Overview</a>
          <a className="nav-link" href="#financials">Financials</a>
          <a className="nav-link" href="#filings">Filings</a>
        </nav>
        <div className="topbar-status"><span /> Filing-based profile</div>
      </header>

      <main className="dashboard" id="overview">
        <div className="page-kicker"><span>COMPANY DASHBOARD</span><span className="kicker-line" /></div>
        <section className="company-header" aria-labelledby="company-name">
          <div className="company-identity">
            <div className="company-avatar" aria-hidden="true"><Building2 size={24} /></div>
            <div>
              <p className="section-overline">Company overview</p>
              <h1 id="company-name">{model.companyName || 'Company name not in extract'}</h1>
              <p className="company-subtitle">A clear view of the filings and figures present in this extract.</p>
            </div>
          </div>
          <div className="company-facts">
            <div className="company-fact">
              <CalendarDays size={16} />
              <span><small>Incorporation filing</small><strong>{incorporation?.filedDisplay || 'Not in extract'}</strong></span>
            </div>
            <div className="company-fact">
              <FileClock size={16} />
              <span><small>Latest accounts filed</small><strong>{latest?.filedDisplay || 'Not in extract'}</strong></span>
            </div>
            <div className="company-fact">
              <IndianRupee size={16} />
              <span><small>Capital at incorporation</small><strong>{capitalAtIncorporation}</strong></span>
            </div>
          </div>
        </section>

        {model.datasetNote && (
          <div className="sample-notice" role="note">
            <CircleHelp size={18} />
            <p><strong>Sample data notice</strong>{model.datasetNote}</p>
          </div>
        )}

        <section className="metrics-grid" aria-label="Financial summary">
          <MetricCard
            icon={IndianRupee}
            label="Latest reported revenue"
            value={formatLakhs(latest?.revenueLakhs)}
            detail={latest ? `FY ${latest.financialYear} · ${latest.filingId}` : 'No account figure in extract'}
          />
          <MetricCard
            icon={Activity}
            label="Latest reported profit"
            value={formatLakhs(latest?.profitLakhs)}
            detail={latest ? `FY ${latest.financialYear} · ${latest.filingId}` : 'No account figure in extract'}
            tone={latest?.profitLakhs < 0 ? 'rose' : 'green'}
          />
          <MetricCard
            icon={ArrowUpRight}
            label="Latest profit margin"
            value={formatPct(latest?.marginPct)}
            detail="Calculated from latest reported revenue and profit"
            tone="green"
          />
          <MetricCard
            icon={FileSearch}
            label="Financial years represented"
            value={`${accountYears} / ${model.series.length}`}
            detail={model.missingYears.length ? `${model.missingYears.join(', ')} has no accounts row` : 'No missing years in this extract'}
            tone="amber"
          />
        </section>

        <section id="financials" className="section-block">
          <div className="section-heading">
            <div>
              <p className="section-overline">THE NUMBERS</p>
              <h2>Financial performance</h2>
            </div>
            <p className="section-caption">Figures normalized to Indian rupee lakhs using each filing’s stated unit.</p>
          </div>
          <div className="charts-grid">
            <FinancialChart
              title="Revenue"
              description="Reported revenue by financial year"
              data={model.series}
              dataKey="revenueLakhs"
              color="#3767a8"
              anomalyColor="#c78430"
              icon={ArrowUpRight}
            />
            <FinancialChart
              title="Profit"
              description="Reported profit or loss by financial year"
              data={model.series}
              dataKey="profitLakhs"
              color="#27836c"
              anomalyColor="#c78430"
              icon={ArrowDownRight}
              profit
            />
          </div>
          {model.missingYears.length > 0 && (
            <div className="gap-explainer">
              <span className="gap-icon"><AlertTriangle size={17} /></span>
              <p><strong>Missing financial year: {model.missingYears.join(', ')}</strong> No accounts filing for this year appears in the extract. It is shown as a gap; no value has been estimated or treated as zero.</p>
            </div>
          )}
        </section>

        <section className="insights-grid">
          <div className="panel quality-panel">
            <div className="panel-heading">
              <div>
                <div className="eyebrow"><ShieldAlert size={15} /> Read with context</div>
                <h2>Data quality &amp; notes</h2>
                <p>Review the filing-level context before drawing conclusions.</p>
              </div>
              <span className="issue-count">{model.anomalies.length} notes</span>
            </div>
            <div className="anomaly-list">
              {model.anomalies.map((anomaly, index) => (
                <details className={`anomaly-item anomaly-${anomaly.severity}`} key={anomaly.id} open={index === 0}>
                  <summary>
                    <span className="anomaly-marker"><AlertTriangle size={15} /></span>
                    <span className="anomaly-title">{anomaly.title}</span>
                    <SeverityBadge severity={anomaly.severity} />
                    <ChevronDown className="anomaly-chevron" size={16} />
                  </summary>
                  <div className="anomaly-content">
                    <ul>{anomaly.facts.map((fact, factIndex) => <li key={`${anomaly.id}-${factIndex}`}>{fact}</li>)}</ul>
                    {anomaly.interpretation && <p><strong>What it means:</strong> {anomaly.interpretation}</p>}
                    {anomaly.handling && <p className="handling-note"><strong>Dashboard treatment:</strong> {anomaly.handling}</p>}
                  </div>
                </details>
              ))}
            </div>
          </div>

          <div className="panel timeline-panel">
            <div className="panel-heading">
              <div>
                <div className="eyebrow"><FileClock size={15} /> Filing activity</div>
                <h2>Recent filings</h2>
                <p>Sorted by the filed date in the source.</p>
              </div>
              <span className="timeline-count">{formatCount(model.filings.length)} total</span>
            </div>
            <ol className="timeline-list">
              {timeline.map((row) => (
                <li key={`${row.id || 'row'}-${row.index}`}>
                  <span className={`timeline-point ${row.flags.includes('Revised') ? 'timeline-point-revised' : ''}`} />
                  <div className="timeline-entry">
                    <div className="timeline-meta">
                      <time dateTime={row.filedIso || undefined}>{row.filedDisplay || row.filedRaw || 'Date not reported'}</time>
                      {row.financialYear && <span>FY {row.financialYear}</span>}
                    </div>
                    <strong>{row.form || 'Filing'}</strong>
                    <p>{row.summary}</p>
                    {row.revised && <span className="inline-tag">Revised</span>}
                  </div>
                </li>
              ))}
            </ol>
            <a className="text-link" href="#filings">Explore all filings <span aria-hidden="true">→</span></a>
            {directorNames.length > 0 && (
              <div className="directors-note">
                <Users size={16} />
                <p><strong>Directors named at incorporation</strong>{directorNames.join(' · ')}</p>
              </div>
            )}
          </div>
        </section>

        <section id="filings" className="section-block filing-section">
          <div className="section-heading filing-heading">
            <div>
              <p className="section-overline">SOURCE RECORD</p>
              <h2>Filing history</h2>
              <p className="filing-subtitle">Every source row is retained, including duplicate and revised filings.</p>
            </div>
            <span className="filing-total">{formatCount(model.filings.length)} filings in extract</span>
          </div>
          <div className="panel filing-panel">
            <div className="filing-tools">
              <label className="search-box">
                <Search size={17} aria-hidden="true" />
                <span className="sr-only">Search filing history</span>
                <input
                  type="search"
                  placeholder="Search filings, IDs, notes..."
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <label className="filter-select">
                <span className="sr-only">Filter by filing type</span>
                <select value={formFilter} onChange={(event) => setFormFilter(event.target.value)}>
                  <option>All filings</option>
                  {forms.map((form) => <option key={form} value={form}>{formLabels[form] || form}</option>)}
                </select>
                <ChevronDown size={15} aria-hidden="true" />
              </label>
              <span className="result-count">Showing {filteredFilings.length} of {model.filings.length}</span>
            </div>
            {filteredFilings.length > 0 ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Filing</th>
                      <th scope="col">Type</th>
                      <th scope="col">Financial year</th>
                      <th scope="col">Filed</th>
                      <th scope="col">Summary</th>
                      <th scope="col">Source details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredFilings.map((row) => (
                      <tr key={`${row.id || 'row'}-${row.index}`} className={row.invalid ? 'invalid-filing-row' : ''}>
                        <td>
                          <strong className="filing-id">{row.id || `Row ${row.index + 1}`}</strong>
                          {row.flags.length > 0 && (
                            <div className="row-tags">
                              {row.flags.map((flag) => <span className={`row-tag row-tag-${flag.toLowerCase().replaceAll(' ', '-')}`} key={flag}>{flag}</span>)}
                            </div>
                          )}
                        </td>
                        <td>{row.form || 'Unreadable'}</td>
                        <td>{row.financialYear ? `FY ${row.financialYear}` : '—'}</td>
                        <td><time dateTime={row.filedIso || undefined}>{row.filedDisplay || row.filedRaw || '—'}</time></td>
                        <td className="summary-cell">{row.summary || 'No summary available.'}</td>
                        <td><FilingDetails row={row} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="empty-state">
                <FileSearch size={24} />
                <strong>No matching filings</strong>
                <p>Try another search or choose a different filing type.</p>
                <button type="button" onClick={() => { setQuery(''); setFormFilter('All filings') }}>Clear filters</button>
              </div>
            )}
          </div>
          <p className="source-footnote">Source: the bundled filings extract. Missing fields are left unreported; no external company information is added.</p>
        </section>

        <footer className="page-footer">
          <span className="footer-brand"><span className="brand-mark"><Check size={13} strokeWidth={2.7} /></span> FileSure</span>
          <span>Built from the records provided · For review, not financial advice</span>
        </footer>
      </main>
    </div>
  )
}

export default App
