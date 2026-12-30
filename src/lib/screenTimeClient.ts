import { activityRows } from './activity'
import { getScreenTime, getActivityData, getSavedCategories, getSettings } from './storage'
import type { ScreenTimeData } from '../types'

export async function readScreenTime(): Promise<ScreenTimeData> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const snapshot = await Promise.race([
      chrome.runtime.sendMessage({ type: 'GET_SCREEN_TIME' }),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 3000) }),
    ])
    if (snapshot && typeof snapshot === 'object') return snapshot as ScreenTimeData
  } catch { /* Keep saved statistics available while the worker restarts. */ }
  finally { clearTimeout(timer) }
  return getScreenTime()
}

export async function readActivity() {
  // Flush the active session before reading the totals and breakdown together.
  await readScreenTime()
  const [data, saved, settings] = await Promise.all([getActivityData(), getSavedCategories(), getSettings()])
  return {
    records: data.records,
    settings,
    rows: (date: string) => activityRows(date, data.totals, data.history, saved, settings.categories, data.records),
  }
}
