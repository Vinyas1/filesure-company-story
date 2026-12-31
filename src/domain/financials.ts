import type {
  Calculation, ComparisonReason, Money, Observation, ProfitChange, SourceRef, StoryClaim, AuditIssue,
  YearComparison,
} from './types'

function unavailable<T>(reason: ComparisonReason, sources: readonly SourceRef[]): Calculation<T> {
  return { status: 'unavailable', reason, sources }
}

function available<T>(value: T, inputs: readonly Money[]): Calculation<T> {
  const sources = [...new Map(inputs.map(({ source }) => [source.pointer, source])).values()]
  return { status: 'available', value, inputs, sources }
}

export function compareYears(observations: readonly Observation[]): YearComparison[] {
  return observations.map((current, index) => {
    const prior = observations[index - 1]
    const cautions = [...(prior?.cautions ?? []), ...current.cautions]
    const refs = [...(prior?.sources ?? []), ...current.sources, ...cautions.flatMap(({ sources }) => sources)]
    const sources = [...new Map(refs.map((source) => [source.pointer, source])).values()]
    const base = { fy: current.fy, priorFy: prior?.fy ?? null }
    const skip = (reason: ComparisonReason): YearComparison => ({
      ...base,
      revenueGrowthPercent: unavailable(reason, sources),
      profitChange: unavailable(reason, sources),
    })
    if (!prior) return skip('no-prior-year')
    if (current.fy.startYear !== prior.fy.startYear + 1) return skip('missing-prior-year')
    if (current.status === 'unresolved' || prior.status === 'unresolved') return skip('unresolved-year')
    if (cautions.length) return skip('flagged-year')

    const revenue = current.revenue
    const priorRevenue = prior.revenue
    let revenueGrowthPercent: Calculation<number>
    if (!revenue || !priorRevenue) revenueGrowthPercent = unavailable('missing-value', sources)
    else if (priorRevenue.paise <= 0) revenueGrowthPercent = unavailable('nonpositive-prior-revenue', sources)
    else {
      const delta = BigInt(revenue.paise) - BigInt(priorRevenue.paise)
      revenueGrowthPercent = available(Number(delta) / priorRevenue.paise * 100, [priorRevenue, revenue])
    }

    const profit = current.profit
    const priorProfit = prior.profit
    let profitChange: Calculation<ProfitChange> = unavailable('missing-value', sources)
    if (profit && priorProfit) {
      let transition: ProfitChange['transition'] = null
      if (priorProfit.paise < 0 && profit.paise > 0) transition = 'loss-to-profit'
      if (priorProfit.paise > 0 && profit.paise < 0) transition = 'profit-to-loss'
      profitChange = available({ paise: BigInt(profit.paise) - BigInt(priorProfit.paise), transition }, [priorProfit, profit])
    }
    return { ...base, revenueGrowthPercent, profitChange }
  })
}

export function profitMargin(observation: Observation): Calculation<number> {
  const { revenue, profit, sources } = observation
  if (observation.status === 'unresolved') return unavailable('unresolved-year', sources)
  if (!revenue || !profit) return unavailable('missing-value', sources)
  if (revenue.paise <= 0) return unavailable('nonpositive-revenue', sources)
  return available(profit.paise / revenue.paise * 100, [revenue, profit])
}

const indianDigits = new Intl.NumberFormat('en-IN')

export function formatPaise(amount: number | bigint): string {
  const paise = BigInt(amount)
  const absolute = paise < 0n ? -paise : paise
  const fraction = absolute % 100n
  return `${paise < 0n ? '−' : ''}₹${indianDigits.format(absolute / 100n)}${fraction ? `.${String(fraction).padStart(2, '0')}` : ''}`
}

export function buildStory(
  observations: readonly Observation[],
  latest: Observation | null,
  margin: Calculation<number> | null,
  issues: readonly AuditIssue[],
): StoryClaim[] {
  const claims: StoryClaim[] = []
  if (latest?.revenue || latest?.profit) {
    const amounts = []
    if (latest.revenue) amounts.push(`revenue of ${formatPaise(latest.revenue.paise)}`)
    if (latest.profit) {
      const amount = BigInt(latest.profit.paise)
      amounts.push(`${amount < 0n ? 'a loss' : 'profit'} of ${formatPaise(amount < 0n ? -amount : amount)}`)
    }
    claims.push({
      kind: 'fact', sources: latest.selected ? [latest.selected] : latest.sources,
      text: `For FY ${latest.fy.label}, the most recent year with usable accounts, the company reported ${amounts.join(' and ')}.`,
    })
  }
  if (margin?.status === 'available' && latest) {
    claims.push({
      kind: 'calculation', sources: margin.sources,
      text: `Calculated profit margin for FY ${latest.fy.label} was ${margin.value.toFixed(1)}%.`,
    })
  }

  const loss = observations.findLast((row) => row.profit && row.profit.paise < 0 && !row.cautions.length)
  const laterProfit = loss && observations.find((row) =>
    row.fy.startYear > loss.fy.startYear && row.profit && row.profit.paise > 0 && !row.cautions.length)
  if (loss?.profit && laterProfit?.profit) {
    claims.push({
      kind: 'fact', sources: [loss.profit.source, laterProfit.profit.source],
      text: `The accounts show a loss for FY ${loss.fy.label} and a profit for FY ${laterProfit.fy.label}.`,
    })
  }

  for (const code of ['missing-fy', 'revenue-outlier', 'ambiguous-accounts', 'loan-date-conflict'] as const) {
    const issue = issues.findLast((item) => item.code === code)
    if (!issue) continue
    const text = code === 'revenue-outlier'
      ? `FY ${issue.years?.[0]} revenue is flagged for review. The reported value remains visible and year-over-year comparisons involving it are withheld.`
      : issue.message + (code === 'ambiguous-accounts' ? ` The affected period is FY ${issue.years?.[0]}.` : '')
    claims.push({ kind: 'caution', sources: issue.sources, text })
  }
  return claims
}
