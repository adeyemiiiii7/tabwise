import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { resetChromeStorage } from './setup'
import { activityRows, removeActivity } from '../src/lib/activity'
import { getActivityData, getSavedCategories, saveLearnedPage, updateScreenTime } from '../src/lib/storage'
import { startTracking, pauseTracking, flushCurrent, resumeTracking } from '../src/lib/screentime'
import { DEFAULT_CATEGORIES } from '../src/types'
import { pageTarget } from '../src/lib/pageMemory'

const date = '2026-07-23'
const school = 'https://chatgpt.com/c/one'
const work = 'https://chatgpt.com/c/two'

beforeEach(async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(date + 'T10:00:00'))
  await pauseTracking()
  resetChromeStorage()
})
afterEach(() => vi.useRealTimers())

async function rows(day = date) {
  const { totals, history, records } = await getActivityData()
  return activityRows(day, totals, history, await getSavedCategories(), DEFAULT_CATEGORIES, records)
}

it('splits time by conversation, honors late titles and leaves prior domain totals intact', async () => {
  await updateScreenTime(() => ({ [date]: { 'chatgpt.com': 17 } }))
  await startTracking(school, 'New chat')
  vi.advanceTimersByTime(5000)
  await startTracking(school, 'Math notes')
  vi.advanceTimersByTime(4000)
  await startTracking(work, 'Meeting notes')
  vi.advanceTimersByTime(7000)
  await startTracking(school + '?model=test', 'Math notes')
  vi.advanceTimersByTime(3000)
  await pauseTracking()
  await saveLearnedPage(pageTarget(school)!.key, 'school')
  await saveLearnedPage(pageTarget(work)!.key, 'work')
  expect((await rows()).map(r => [r.title, r.category, r.seconds])).toEqual([
    ['chatgpt.com', undefined, 17], ['Math notes', 'School', 12], ['Meeting notes', 'Work', 7],
  ])
  expect((await getActivityData()).totals[date]['chatgpt.com']).toBe(36)
  const id = (await rows())[1].id
  await updateScreenTime((data, history) => removeActivity(data, history, date, 'chatgpt.com', id))
  expect((await rows()).map(r => r.seconds)).toEqual([17, 7])
  await updateScreenTime((data, history) => removeActivity(data, history, date, 'chatgpt.com'))
  expect((await rows()).map(r => r.seconds)).toEqual([7])
})

it('preserves page durations through worker restarts and day changes, expiring detail after a week', async () => {
  vi.setSystemTime(new Date(date + 'T23:59:50'))
  await startTracking(school, 'Homework')
  vi.advanceTimersByTime(15000)
  await resumeTracking(school, 'Homework')
  await flushCurrent()
  expect((await rows())[0].seconds).toBe(10)
  expect((await rows('2026-07-24'))[0].seconds).toBe(5)
  vi.setSystemTime(new Date('2026-07-30T12:00:00'))
  await pauseTracking()
  expect((await rows())[0]).toMatchObject({ title: 'chatgpt.com', seconds: 10 })
  expect((await rows('2026-07-24'))[0].title).toBe('Homework')
})

it('omits search titles and arbitrary query parameters from page history', async () => {
  await startTracking('https://www.google.com/search?q=private', 'private search')
  vi.advanceTimersByTime(3000)
  await pauseTracking()
  expect((await rows())[0]).toMatchObject({ title: 'google.com', seconds: 3 })
  expect((await getActivityData()).history).toEqual({})
  expect(pageTarget('https://example.com/a?auth=private#abc')?.link).toBe('https://example.com/a')
  expect(pageTarget('https://www.youtube.com/watch?v=abc&t=10')?.link).toBe('https://www.youtube.com/watch?v=abc')
  expect(pageTarget('https://app.notion.com/db?p=0123456789abcdef0123456789abcdef&view=abc')?.link).toBe('https://app.notion.com/db?p=0123456789abcdef0123456789abcdef')
})

it('distinguishes conversations even when the site gives both tabs the same generic title', async () => {
  await startTracking(school, 'ChatGPT')
  vi.advanceTimersByTime(6000)
  await startTracking(work, 'ChatGPT')
  vi.advanceTimersByTime(5000)
  await pauseTracking()
  expect((await rows()).map(r => r.title)).toEqual(['ChatGPT · one', 'ChatGPT · two'])
})
