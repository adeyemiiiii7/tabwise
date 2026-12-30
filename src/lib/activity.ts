import { pageTarget, savedCategory, type SavedCategories } from './pageMemory'
import { getDomain } from './tabs'
import type { Category, PageHistory, ScreenTimeData, TabRecord } from '../types'

export interface ActivityRow {
  id?: string
  domain: string
  title: string
  url: string
  category?: string
  seconds: number
}

export function addVisit(
  history: PageHistory, date: string, url: string, title: string, seconds: number, records: TabRecord[],
) {
  const target = pageTarget(url)
  if (!target || target.link.length > 1024) return
  if (/\/(?:login|signin|auth|oauth|reset-password|callback)(?:\/|$)/i.test(new URL(target.link).pathname)) return
  const id = target.domain + '|' + target.key
  const day = history[date] ??= {}
  const prev = day[id]
  let record: TabRecord | undefined
  for (let i = records.length - 1; i >= 0; i--) {
    const candidate = records[i]
    if (candidate.domain === target.domain && pageTarget(candidate.url)?.key === target.key) {
      record = candidate
      break
    }
  }
  day[id] = {
    url: target.link,
    title: (title.trim() || prev?.title || record?.title || '').slice(0, 200),
    seconds: (prev?.seconds ?? 0) + seconds,
    category: record?.category ?? prev?.category,
  }
}

export function activityRows(
  date: string, totals: ScreenTimeData, history: PageHistory, saved: SavedCategories,
  categories: Category[], records: TabRecord[],
): ActivityRow[] {
  const remaining = { ...totals[date] }
  const rows: ActivityRow[] = []
  const byPage = new Map<string, TabRecord>()
  const byDomain = new Map<string, TabRecord>()
  for (const record of records) {
    const target = pageTarget(record.url)
    if (target && !target.pageByDefault && !saved.pages[target.key] &&
        (byDomain.get(record.domain)?.lastVisited ?? -1) < record.lastVisited) byDomain.set(record.domain, record)
    if (target && (byPage.get(target.key)?.lastVisited ?? -1) < record.lastVisited) byPage.set(target.key, record)
  }
  for (const [id, visit] of Object.entries(history[date] ?? {})) {
    const target = pageTarget(visit.url)
    if (!target) continue
    const { domain, key } = target
    const record = byPage.get(key)
    const seconds = Math.min(visit.seconds, remaining[domain] ?? 0)
    if (seconds <= 0) continue
    remaining[domain] -= seconds
    const title = visit.title || record?.title
    rows.push({
      id, domain, seconds, url: visit.url,
      title: title && title !== domain ? title : new URL(visit.url).pathname.slice(1) || domain,
      category: savedCategory(target, saved, categories)?.name ?? record?.category ?? visit.category,
    })
  }
  // Older installs only know the domain total. Never assign that time to a
  // particular page or count it a second time alongside the new breakdown.
  for (const [domain, seconds] of Object.entries(remaining)) {
    if (seconds < 0.000001) continue
    rows.push({ domain, title: domain, seconds, url: 'https://' + domain, category: saved.sites[domain] ?? byDomain.get(domain)?.category })
  }
  // Some apps give several open documents the same generic title.
  const labels = new Set<string>()
  const duplicates = new Set<string>()
  for (const row of rows) {
    const label = row.domain + '|' + row.title
    if (labels.has(label)) duplicates.add(label)
    labels.add(label)
  }
  for (const row of rows) {
    if (row.id && duplicates.has(row.domain + '|' + row.title)) {
      const suffix = row.id.split(/[:/]/).pop()!
      row.title += ' · ' + suffix.slice(-12)
    }
  }
  return rows.sort((a, b) => b.seconds - a.seconds)
}

export function removeActivity(data: ScreenTimeData, history: PageHistory, date: string, domain: string, id?: string) {
  const day = { ...data[date] }
  const visits = { ...history[date] }
  if (id !== undefined) {
    const visit = visits[id]
    if (!visit || getDomain(visit.url) !== domain) throw new Error('Page visit unavailable')
    day[domain] -= visit.seconds
    delete visits[id]
  } else {
    day[domain] = Object.values(visits).reduce((sum, visit) =>
      getDomain(visit.url) === domain ? sum + visit.seconds : sum, 0)
  }
  if (day[domain] < 0.000001) delete day[domain]
  history[date] = visits
  return { ...data, [date]: day }
}
