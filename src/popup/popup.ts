import { pageTarget, recordForTab } from '../lib/pageMemory'
import type { Category } from '../types'
import { localDateKey, localDayStart } from '../lib/dates'
import { readActivity } from '../lib/screenTimeClient'
import { getSettings, getSavedCategories } from '../lib/storage'

function fmt(s: number): string {
  if (s > 0 && s < 1) return '<1s'
  s = Math.floor(s)
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m`
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}

function cssColor(color: string | undefined): string {
  const map: Record<string, string> = {
    blue: '#4A90D9', green: '#7ED321', orange: '#F5A623', red: '#D0021B',
    purple: '#9B59B6', cyan: '#1ABC9C', pink: '#E91E63', grey: '#555', yellow: '#F1C40F',
  }
  return map[color ?? ''] ?? '#555'
}

function todayKey(): string {
  return localDateKey()
}

const el = (id: string) => document.getElementById(id)!

async function renderStats() {
  const { records, rows } = await readActivity()
  const today = rows(todayKey())
  const totalSeconds = today.reduce((sum, row) => sum + row.seconds, 0)
  const todayStart = localDayStart()
  const organisedToday = records.filter(r => r.lastVisited >= todayStart).length

  el('time-today').textContent = fmt(totalSeconds)
  el('tabs-organized').textContent = String(organisedToday)

  try {
    const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
    if (activeTab?.url?.startsWith('http')) {
      const record = recordForTab(records, activeTab)
      if (activeTab.groupId != null && activeTab.groupId !== -1) {
        try {
          const group = await chrome.tabGroups.get(activeTab.groupId)
          el('active-category').textContent = group.title ?? '—'
        } catch {
          el('active-category').textContent = record?.category ?? '—'
        }
      } else {
        el('active-category').textContent = record?.category ?? '—'
      }
    } else {
      el('active-category').textContent = '—'
    }
  } catch {
    el('active-category').textContent = '—'
  }

  const list = el('sites-list')
  list.replaceChildren()
  for (const row of today.slice(0, 5)) {
    const li = document.createElement('li')
    const name = document.createElement('span')
    name.className = 'domain'
    name.textContent = row.title
    name.title = row.title + ' · ' + row.domain
    const time = document.createElement('span')
    time.textContent = fmt(row.seconds)
    li.append(name, time)
    list.appendChild(li)
  }
}

async function setupPageMemory(categories: Category[]) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.url || tab.id === undefined) return
  const target = pageTarget(tab.url)
  if (!target) return

  const { pages } = await getSavedCategories()
  const select = el('page-category') as HTMLSelectElement
  const status = el('page-status')
  for (const category of categories) {
    const option = new Option(category.name, category.name)
    option.selected = pages[target.key] === category.id
    select.add(option)
  }
  let saved = select.value
  el('page-memory').hidden = false
  select.addEventListener('change', async () => {
    select.disabled = true
    status.textContent = 'Saving…'
    try {
      const result = await chrome.runtime.sendMessage({
        type: 'REASSIGN_TAB', tabId: tab.id, url: tab.url, category: select.value, pageOnly: true,
      })
      if (!result?.success) throw new Error('Page category was not saved')
      saved = select.value
      status.textContent = 'Saved for this page only.'
      el('active-category').textContent = saved
    } catch {
      select.value = saved
      status.textContent = 'Could not save. Reopen Tabwise and try again.'
    } finally {
      select.disabled = false
    }
  })
}

async function init() {
  const settings = await getSettings()

  const badge = el('mode-badge')
  const modeDesc = el('mode-desc')
  const aiActive = settings.onboardingComplete && !!settings.apiKey && (settings.useAI ?? true)
  if (!settings.onboardingComplete) {
    badge.textContent = 'Setup needed'
    badge.className = 'mode-badge mode-setup'
    modeDesc.textContent = 'Complete onboarding to start using Tabwise'
  } else if (!aiActive) {
    badge.textContent = 'Auto mode'
    badge.className = 'mode-badge mode-auto'
    modeDesc.textContent = settings.apiKey
      ? 'AI is off — using smart pattern matching. Toggle in Settings.'
      : 'Using smart pattern matching. Add an AI key in Settings for better accuracy.'
  } else {
    badge.textContent = 'AI mode'
    badge.className = 'mode-badge mode-ai'
    modeDesc.textContent = `Tabs classified by ${settings.provider === 'claude' ? 'Claude' : settings.provider === 'gemini' ? 'Gemini' : 'OpenAI'}`
  }

  if (settings.onboardingComplete) await setupPageMemory(settings.categories).catch(err => console.warn('[Tabwise] Page unavailable:', err))
  await renderStats().catch(err => console.error('[Tabwise] Statistics unavailable:', err))

  setInterval(() => { void renderStats().catch(() => {}) }, 10_000)

  try {
    const currentWindow = await chrome.windows.getCurrent()
    if (currentWindow.id) {
      const groups = await chrome.tabGroups.query({ windowId: currentWindow.id })
      const groupsList = el('groups-list')

      if (groups.length === 0) {
        groupsList.innerHTML = '<p class="no-groups">No groups yet — hit Reorganize</p>'
      } else {
        el('groups-window-label').textContent = `· this window`
        groups.forEach(group => {
          const row = document.createElement('div')
          row.className = 'group-row'
          row.innerHTML = `
            <span class="group-dot" style="background:${cssColor(group.color)}"></span>
            <span class="group-name">${group.title ?? 'Untitled'}</span>
            <button class="move-btn" data-group-id="${group.id}">→ New window</button>
          `
          groupsList.appendChild(row)
        })

        groupsList.querySelectorAll<HTMLButtonElement>('.move-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            const groupId = Number(btn.dataset.groupId)
            btn.textContent = 'Moving...'
            btn.disabled = true
            chrome.runtime.sendMessage({ type: 'MOVE_GROUP_TO_WINDOW', groupId, sourceWindowId: currentWindow.id }, res => {
              btn.textContent = res?.success ? 'Moved!' : 'Failed'
              setTimeout(() => { btn.textContent = '→ New window'; btn.disabled = false }, 2000)
            })
          })
        })
      }
    }

  } catch {
    el('groups-list').textContent = 'Tab groups are temporarily unavailable.'
  }

  el('btn-dashboard').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/dashboard/index.html') })
  })

  el('btn-settings').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/dashboard/index.html') + '#settings' })
  })

  const overlay = el('warning-overlay')
  const reorgBtn = el('btn-reorganize') as HTMLButtonElement

  if (!aiActive) {
    el('warning-body').textContent = 'This will organize every open tab using smart pattern matching, replacing your current tab arrangement.'
  }

  reorgBtn.addEventListener('click', () => {
    if (!settings.onboardingComplete) {
      el('reorg-label').textContent = 'Complete setup first'
      setTimeout(() => { el('reorg-label').textContent = 'Reorganize all tabs' }, 2500)
      return
    }
    overlay.classList.remove('hidden')
  })

  el('warn-cancel').addEventListener('click', () => {
    overlay.classList.add('hidden')
  })

  el('warn-confirm').addEventListener('click', async () => {
    overlay.classList.add('hidden')
    reorgBtn.disabled = true
    el('reorg-icon').textContent = '…'
    el('reorg-label').textContent = 'Reorganizing...'

    chrome.runtime.sendMessage({ type: 'REORGANIZE_ALL' }, (response) => {
      if (response?.success) {
        el('reorg-icon').textContent = '✓'
        el('reorg-label').textContent = `Done — ${response.count} tabs organized`
      } else {
        el('reorg-icon').textContent = '!'
        el('reorg-label').textContent = 'Something went wrong'
      }
      reorgBtn.disabled = false
      setTimeout(() => {
        el('reorg-icon').textContent = '⟳'
        el('reorg-label').textContent = 'Reorganize all tabs'
      }, 3000)
    })
  })
}

init()
