import type { Category, TabRecord } from '../types'
import { isValidTab } from './tabs'

export interface PageTarget {
  domain: string
  key: string
  link: string
  // Stable content IDs take precedence even over old site-wide picks.
  pageByDefault: boolean
}

export interface SavedCategories {
  sites: Record<string, string>
  pages: Record<string, string>
}

function isSearch(domain: string, path: string): boolean {
  if (/^(?:m\.)?google\.(?:[a-z]{2,3}|(?:co|com)\.[a-z]{2})$/.test(domain)) {
    return /^\/(?:$|(?:search|webhp|url|imgres|images|aclk|sorry|complete)(?:\/|$))/.test(path)
  }
  if (domain === 'bing.com') return /^\/(?:$|(?:search|images\/search|videos\/search|ck\/a)(?:\/|$))/.test(path)
  if (domain === 'duckduckgo.com' || domain === 'html.duckduckgo.com') return /^\/(?:html|lite|l)?\/?$/.test(path)
  return (domain === 'search.yahoo.com' || domain === 'search.brave.com') && /^\/(?:search)?\/?$/.test(path)
}

function notionId(value: string): string | undefined {
  const id = value.match(/(?:^|[-/])([a-f\d]{8}-?[a-f\d]{4}-?[a-f\d]{4}-?[a-f\d]{4}-?[a-f\d]{12})$/i)?.[1]
  return id?.replace(/-/g, '').toLowerCase()
}

export function pageTarget(url: string): PageTarget | null {
  if (!isValidTab(url)) return null
  const { origin, hostname, pathname, searchParams } = new URL(url)
  const domain = hostname.replace(/^www\./, '')
  const path = pathname.replace(/\/+$/, '') || '/'
  if (isSearch(domain, path)) return null

  // Only carry query parameters that identify content into dashboard links.
  function page(key: string, param?: string): PageTarget {
    const link = new URL(origin + pathname)
    if (param) link.searchParams.set(param, searchParams.get(param)!)
    return { domain, key, link: link.href, pageByDefault: true }
  }

  if (domain === 'chatgpt.com' || domain === 'chat.openai.com') {
    const chat = path.match(/\/(c|share)\/([\w-]+)$/)
    if (chat) return page(`chatgpt:${chat[1]}:${chat[2]}`)
    if (path === '/' || /^\/g\/[^/]+$/.test(path)) return null
  }
  if (domain === 'claude.ai' || domain === 'gemini.google.com') {
    const chat = path.match(/^\/(?:u\/\d+\/)?(?:chat|app)\/([\w-]+)$/)
    if (chat) return page(`${domain}:${chat[1]}`)
    if (['/', '/new', '/app'].includes(path)) return null
  }
  if (/(^|\.)notion\.(so|site|com)$/.test(domain)) {
    // A database row opened in a side panel has its own page ID in ?p=.
    const panel = notionId(searchParams.get('p') ?? '')
    if (panel) return page(`notion:${panel}`, 'p')
    const id = notionId(path)
    if (id) return page(`notion:${id}`)
    if (path !== '/' && domain !== 'notion.com') return page(origin + path)
  }
  if (['docs.google.com', 'drive.google.com', 'sheets.google.com', 'slides.google.com'].includes(domain)) {
    const id = path.match(/\/(?:d\/(?:e\/)?|folders\/)([\w-]+)/)?.[1]
    if (id) return page(`drive:${id}`)
    const file = searchParams.get('id')
    if (path === '/open' && file && /^[\w-]+$/.test(file)) return page(`drive:${file}`, 'id')
  }
  if (['youtube.com', 'm.youtube.com', 'youtu.be'].includes(domain)) {
    const id = domain === 'youtu.be' ? path.slice(1)
      : path === '/watch' ? searchParams.get('v') : path.match(/^\/(?:shorts|live|embed)\/([\w-]+)$/)?.[1]
    if (id && /^[\w-]+$/.test(id)) return page(`youtube:${id}`, path === '/watch' && domain !== 'youtu.be' ? 'v' : undefined)
  }
  if (domain === 'figma.com') {
    const id = path.match(/^\/(?:file|design|board|proto|slides)\/([\w-]+)/)?.[1]
    if (id) return page(`figma:${id}`)
  }

  // Other sites can opt into path-specific memory from the toolbar. Do not
  // persist arbitrary query strings, credentials, or fragments as rules.
  return { domain, key: origin + path, link: origin + pathname, pageByDefault: false }
}

export function savedCategory(target: PageTarget, saved: SavedCategories, categories: Category[]): Category | undefined {
  const page = categories.find(c => c.id === saved.pages[target.key])
  if (page || target.pageByDefault) return page
  return categories.find(c => c.name === saved.sites[target.domain])
}

export function recordForTab(records: TabRecord[], tab: chrome.tabs.Tab): TabRecord | undefined {
  const record = records.find(r => r.tabId === tab.id)
  if (!record || !tab.url) return undefined
  const target = pageTarget(tab.url)
  if (target && pageTarget(record.url)?.key === target.key) return record
}
