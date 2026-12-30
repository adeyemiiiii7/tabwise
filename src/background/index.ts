import { removeActivity } from '../lib/activity'
import { getSettings, getSavedCategories, saveLearnedPage, saveLearnedSite, saveSiteMemoryHint } from '../lib/storage'
import { getProvider, QuotaExceededError } from '../lib/ai'
import { tabToRecord, getDomain } from '../lib/tabs'
import { moveTabToCategory, moveGroupToNewWindow, invalidateGroupCache, colorFromHex } from '../lib/groups'
import { getActiveTime } from '../lib/screentime'
import { setupScreenTimeTracking } from '../lib/trackingEvents'
import { setupAlarm, onAlarm } from '../lib/scheduler'
import { getTabRecords, updateTabRecords, updateScreenTime, getStaleTabIds, saveStaleTabIds, getQuotaBlock, setQuotaBlock, clearQuotaBlock, isQuotaBlockedToday } from '../lib/storage'
import { matchCategory, CategoryNotFoundError } from '../lib/categorizer'
import { buildRAGContext, recordAPICall } from '../lib/rag'
import { offlineCategorize, NoCategoryDecisionError } from '../lib/offlineCategorizer'
import { isAmbiguous } from '../lib/knownSites'
import { pageTarget, PageTarget, savedCategory, recordForTab } from '../lib/pageMemory'
import { PageMetadata, Category, TabRecord, Settings } from '../types'

let cachedRAGContext: Awaited<ReturnType<typeof buildRAGContext>> | null = null

async function getRAGContext(settings: Parameters<typeof buildRAGContext>[0]) {
  if (!cachedRAGContext) {
    cachedRAGContext = await buildRAGContext(settings)
  }
  return cachedRAGContext
}

function invalidateRAGCache() {
  cachedRAGContext = null
}

const lastHandled = new Map<number, PageTarget>()

// Held during settings sync so handleTab skips and avoids creating race duplicates.
let syncLock = false

const screenTimeTracking = setupScreenTimeTracking()

chrome.runtime.onInstalled.addListener(async () => {
  const settings = await getSettings()
  if (!settings.onboardingComplete) {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/onboarding/index.html') })
  }
  setupAlarm(settings.inactivityThresholdHours)
})

async function fetchPageMetadata(tabId: number): Promise<PageMetadata | null> {
  try {
    const reply = chrome.tabs.sendMessage(tabId, { type: 'GET_PAGE_METADATA' })
    const timeout = new Promise<null>(resolve => setTimeout(() => resolve(null), 1500))
    const result = await Promise.race([reply, timeout])
    if (!result || typeof result !== 'object') return null
    return result as PageMetadata
  } catch {
    return null
  }
}

interface Decision {
  category: Category | null
  mode: 'ask' | 'confirm'
}

async function suggestCategory(tabId: number, url: string, title: string, settings: Settings, target: PageTarget): Promise<Decision> {
  const names = settings.categories.map(c => c.name)
  const ask = target.pageByDefault || isAmbiguous(target.domain)

  if (settings.apiKey && settings.useAI !== false) {
    const block = await getQuotaBlock()
    if (!block || !isQuotaBlockedToday(block)) {
      const context = await getRAGContext(settings)
      const provider = getProvider(settings.provider, settings.apiKey)
      try {
        const result = await provider.categorize(url, title, names, context.systemPrompt)
        await recordAPICall(result.inputTokens, result.outputTokens)
        if (block) await clearQuotaBlock()
        return { category: matchCategory(result.category, settings.categories), mode: ask ? 'ask' : 'confirm' }
      } catch (err) {
        if (err instanceof QuotaExceededError) {
          await handleQuotaExceeded(err.provider)
        } else {
          console.warn('[Tabwise] AI categorization failed, using offline matching:', err)
          await recordAPICall(0, 0)
        }
      }
    }
  }

  const metadata = await fetchPageMetadata(tabId)
  try {
    const result = offlineCategorize(url, title, names, metadata)
    return {
      category: matchCategory(result.category, settings.categories),
      mode: ask || result.confidence !== 'high' ? 'ask' : 'confirm',
    }
  } catch (err) {
    if (err instanceof NoCategoryDecisionError || err instanceof CategoryNotFoundError) {
      return { category: null, mode: 'ask' }
    }
    throw err
  }
}

async function currentTab(tabId: number, target: PageTarget): Promise<chrome.tabs.Tab | null> {
  const tab = await chrome.tabs.get(tabId)
  if (lastHandled.get(tabId) !== target || !tab.url || tab.pendingUrl) return null
  return pageTarget(tab.url)?.key === target.key ? tab : null
}

async function handleTab(tab: chrome.tabs.Tab, bulk = false): Promise<boolean> {
  const { id, url, windowId } = tab
  if (id === undefined || !url || syncLock) return false
  const target = pageTarget(url)
  if (!target) {
    lastHandled.delete(id)
    return false
  }

  if (!bulk && lastHandled.get(id)?.key === target.key) return false
  // Each navigation owns its decision, including A → B → A in the same tab.
  lastHandled.set(id, target)
  try {
    const [win, settings, saved] = await Promise.all([chrome.windows.get(windowId), getSettings(), getSavedCategories()])
    if (win.type !== 'normal' || !settings.onboardingComplete || syncLock || lastHandled.get(id) !== target) return false

    const learned = savedCategory(target, saved, settings.categories)
    const decision = learned ? null : await suggestCategory(id, url, tab.title ?? '', settings, target)
    const category = learned ?? decision?.category
    const live = await currentTab(id, target)
    if (!live || live.windowId !== windowId) return false
    if (category) {
      await moveTabToCategory(id, windowId, category, target.key)
      if (lastHandled.get(id) !== target) return false
      await updateRecord(live, category.name)
    }
    if (!bulk && decision && live.active && win.focused) {
      sendToast(id, target, decision, settings.categories.map(c => c.name))
    }
    return !!category
  } catch (err) {
    if (lastHandled.get(id) === target) lastHandled.delete(id)
    throw err
  }
}

async function handleQuotaExceeded(providerName: string): Promise<void> {
  const existing = await getQuotaBlock()
  if (existing && isQuotaBlockedToday(existing)) return // already notified today
  await setQuotaBlock(providerName)
  chrome.notifications.create('tabwise-quota-exceeded', {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('icons/48.png'),
    title: 'Tabwise: API quota reached',
    message: `Your ${providerName} daily quota is used up. Tabwise will keep organising your tabs using smart pattern matching until your quota resets at midnight UTC. Check AI Usage in the dashboard.`,
  })
}

function sendToast(tabId: number, target: PageTarget, decision: Decision, categories: string[]) {
  // Let redirects and short visits settle. Never retry against a different page.
  setTimeout(async () => {
    try {
      const tab = await currentTab(tabId, target)
      if (!tab?.active || !(await chrome.windows.get(tab.windowId)).focused) return
      await chrome.tabs.sendMessage(tabId, {
        type: 'SHOW_TOAST', tabId, url: tab.url, domain: target.domain,
        pageOnly: target.pageByDefault, category: decision.category?.name ?? null, categories, mode: decision.mode,
      })
    } catch { /* Tab closed or its content script was unloaded during navigation. */ }
  }, 1500)
}

async function updateRecord(tab: chrome.tabs.Tab, categoryName: string) {
  const record = tabToRecord(tab, categoryName)
  await updateTabRecords(records => [...records.filter(r => r.tabId !== tab.id), record])
}

chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if (change.url !== undefined) {
    const next = pageTarget(change.url)
    const previous = lastHandled.get(id)
    const samePage = previous !== undefined && previous.key === next?.key
    if (!samePage) lastHandled.delete(id)
    chrome.tabs.sendMessage(id, { type: 'NAVIGATED', url: change.url, samePage })
      .catch(() => { /* A full navigation may have already unloaded the content script. */ })
  }
  // History API navigations can change the URL without another load event.
  if (change.status !== 'complete' && !(change.url !== undefined && tab.status === 'complete')) return
  handleTab(tab).catch(err => console.warn('[Tabwise] Could not organize tab:', err))
})

chrome.tabs.onRemoved.addListener(tabId => {
  lastHandled.delete(tabId)
})

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'INVALIDATE_CACHE') {
    lastHandled.clear()
    invalidateRAGCache()
    sendResponse({ success: true })
    return true
  }

  if (message.type === 'GET_SCREEN_TIME') {
    screenTimeTracking.snapshot().then(sendResponse).catch(() => sendResponse(null))
    return true
  }

  if (message.type === 'GET_ACTIVE_TIME') {
    sendResponse(getActiveTime())
    return true
  }

  if (message.type === 'DELETE_SITE_TIME') {
    ;(async () => {
      try {
        await updateScreenTime((data, history) =>
          removeActivity(data, history, message.date, message.domain, message.id))
        sendResponse({ success: true })
      } catch { sendResponse({ success: false }) }
    })()
    return true
  }

  if (message.type === 'PAGE_MEMORY_SIGNALS') {
    saveSiteMemoryHint(message.domain, {
      heapMB: message.heapMB,
      hasVideo: message.hasVideo,
      hasCanvas: message.hasCanvas,
      recordedAt: Date.now(),
    }).catch(() => {})
    return false
  }

  if (message.type === 'REASSIGN_TAB') {
    ;(async () => {
      const settings = await getSettings()
      const category = settings.categories.find(c => c.name === message.category)
      const tabId = message.tabId
      const fromPopup = sender.url === chrome.runtime.getURL('src/popup/index.html')
      if (!category || !Number.isInteger(tabId) || (!fromPopup && sender.tab?.id !== tabId)) return false

      const tab = await chrome.tabs.get(tabId)
      if (!tab.url || tab.pendingUrl || typeof message.url !== 'string') return false
      const target = pageTarget(tab.url)
      if (!target || pageTarget(message.url)?.key !== target.key) return false

      lastHandled.set(tabId, target)
      await moveTabToCategory(tabId, tab.windowId, category, target.key)
      if (!await currentTab(tabId, target)) return false
      if (target.pageByDefault || message.pageOnly === true) {
        await saveLearnedPage(target.key, category.id)
      } else {
        await saveLearnedSite(target.domain, category.name)
      }
      invalidateRAGCache()
      await updateRecord(tab, category.name)
      if (fromPopup) {
        chrome.tabs.sendMessage(tabId, { type: 'DISMISS_TOAST', url: tab.url })
          .catch(() => { /* The tab may lack a content script, e.g. a PDF. */ })
      }
      return true
    })().then(success => sendResponse({ success })).catch(err => {
      console.warn('[Tabwise] Could not save category:', err)
      sendResponse({ success: false })
    })
    return true
  }

  if (message.type === 'MOVE_GROUP_TO_WINDOW') {
    ;(async () => {
      try {
        if (!Number.isInteger(message.groupId) || !Number.isInteger(message.sourceWindowId)) {
          sendResponse({ success: false }); return
        }
        await moveGroupToNewWindow(message.groupId, message.sourceWindowId)
        sendResponse({ success: true })
      } catch { sendResponse({ success: false }) }
    })()
    return true
  }

  if (message.type === 'SYNC_GROUPS') {
    ;(async () => {
      syncLock = true
      try {
        const [settings, tabRecords, saved, allTabs, allGroups] = await Promise.all([
          getSettings(),
          getTabRecords(),
          getSavedCategories(),
          chrome.tabs.query({}),
          chrome.tabGroups.query({}),
        ])

        function catTitle(cat: { name: string; emoji?: string }) {
          return cat.emoji ? `${cat.emoji} ${cat.name}` : cat.name
        }

        for (const group of allGroups) {
          const tabsInGroup = allTabs.filter(t => t.groupId === group.id && t.url?.startsWith('http'))
          const catCount = new Map<string, number>()
          for (const tab of tabsInGroup) {
            const target = pageTarget(tab.url!)
            if (!target) continue
            const name = savedCategory(target, saved, settings.categories)?.name ?? recordForTab(tabRecords, tab)?.category
            if (name) catCount.set(name, (catCount.get(name) ?? 0) + 1)
          }
          let winCat = '', winCount = 0
          for (const [cat, n] of catCount) { if (n > winCount) { winCat = cat; winCount = n } }
          const newCat = settings.categories.find(c => c.name === winCat)
          if (!newCat) continue
          await chrome.tabGroups.update(group.id, {
            title: catTitle(newCat),
            color: colorFromHex(newCat.color),
          })
        }

        invalidateGroupCache()
        const freshGroups = await chrome.tabGroups.query({})
        const freshTabs  = await chrome.tabs.query({})
        const byWindow = new Map<number, Map<string, number[]>>()
        for (const g of freshGroups) {
          if (!g.title || !g.windowId) continue
          if (!byWindow.has(g.windowId)) byWindow.set(g.windowId, new Map())
          const m = byWindow.get(g.windowId)!
          m.set(g.title, [...(m.get(g.title) ?? []), g.id])
        }
        for (const titleMap of byWindow.values()) {
          for (const [, ids] of titleMap) {
            if (ids.length <= 1) continue
            const keepId = ids[0]
            for (const dupId of ids.slice(1)) {
              const toMove = freshTabs.filter(t => t.groupId === dupId && t.id).map(t => t.id!)
              if (toMove.length > 0) {
                await chrome.tabs.group({ tabIds: toMove as [number, ...number[]], groupId: keepId })
              }
            }
          }
        }

        sendResponse({ success: true })
      } catch {
        sendResponse({ success: false })
      } finally {
        syncLock = false
      }
    })()
    return true
  }

  if (message.type === 'REORGANIZE_ALL') {
    ;(async () => {
      const settings = await getSettings()
      if (!settings.onboardingComplete) {
        sendResponse({ success: false, count: 0 }); return
      }
      const tabs = await chrome.tabs.query({})
      let count = 0
      for (const tab of tabs) {
        try {
          if (!tab.url || !pageTarget(tab.url) || tab.id === undefined) continue
          const live = await chrome.tabs.get(tab.id)
          if (live.url === tab.url && await handleTab(live, true)) count++
        } catch (err) {
          console.warn('[Tabwise] Skipping unavailable tab:', err)
        }
      }

      sendResponse({ success: true, count })
    })().catch(() => sendResponse({ success: false, count: 0 }))
    return true
  }

  return false
})

const STALE_TABS_NOTIFICATION_ID = 'tabwise-stale-tabs'

onAlarm(async () => {
  const [settings, openTabs] = await Promise.all([
    getSettings(),
    chrome.tabs.query({}),
  ])

  const thresholdMs = settings.inactivityThresholdHours * 60 * 60 * 1000
  const httpTabs = openTabs.filter(t => t.url?.startsWith('http') && t.id)
  const openTabIds = new Set(httpTabs.map(t => t.id!))

  // Prune records for tabs no longer open — prevents the list growing unboundedly
  let pruned: TabRecord[] = []
  await updateTabRecords(records => {
    pruned = records.filter(r => openTabIds.has(r.tabId))
    return pruned
  })

  const stale = httpTabs.filter(tab => {
    const record = recordForTab(pruned, tab)
    return record !== undefined && Date.now() - record.lastVisited > thresholdMs
  })

  if (stale.length === 0) return

  await saveStaleTabIds(stale.map(t => t.id!))
  const staleDomains = [...new Set(stale.map(t => getDomain(t.url!)))]
  chrome.notifications.create(STALE_TABS_NOTIFICATION_ID, {
    type: 'basic',
    iconUrl: 'icons/48.png',
    title: `${stale.length} inactive tab${stale.length !== 1 ? 's' : ''}`,
    message: staleDomains.join(', '),
    buttons: [{ title: 'Close all' }, { title: 'Ignore' }],
  })
})

chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
  if (notificationId !== STALE_TABS_NOTIFICATION_ID) return
  chrome.notifications.clear(notificationId)
  if (buttonIndex !== 0) return
  ;(async () => {
    const [staleIds, openTabs] = await Promise.all([getStaleTabIds(), chrome.tabs.query({})])
    const openIds = new Set(openTabs.map(t => t.id).filter((id): id is number => id !== undefined))
    const closable = staleIds.filter(id => openIds.has(id))
    if (closable.length > 0) await chrome.tabs.remove(closable)
    await saveStaleTabIds([])
  })().catch(err => console.error('[Tabwise] Failed to close stale tabs:', err))
})
