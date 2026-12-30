import { beforeEach, expect, it } from 'vitest'
import { pageTarget, recordForTab, savedCategory } from '../src/lib/pageMemory'
import { getSavedCategories, saveLearnedPage, saveLearnedSite, updateTabRecords } from '../src/lib/storage'
import { buildRAGContext } from '../src/lib/rag'
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS } from '../src/types'
import { resetChromeStorage } from './setup'

beforeEach(resetChromeStorage)

it('keeps simultaneous conversations separate even with an old site pick', async () => {
  const conversations = ['school', 'work', 'personal'].map(id => pageTarget('https://chatgpt.com/c/' + id)!)
  await Promise.all([
    saveLearnedSite('chatgpt.com', 'Work'),
    ...conversations.map(chat => saveLearnedPage(chat.key, chat.key.split(':').pop()!)),
  ])
  const saved = await getSavedCategories()
  expect(conversations.map(c => savedCategory(c, saved, DEFAULT_CATEGORIES)?.name)).toEqual(['School', 'Work', 'Personal'])
  expect(savedCategory(pageTarget('https://chatgpt.com/c/new-id')!, saved, DEFAULT_CATEGORIES)).toBeUndefined()
  expect(savedCategory(conversations[0], saved, [{ ...DEFAULT_CATEGORIES[2], name: 'Uni' }])?.name).toBe('Uni')
  expect(savedCategory(conversations[0], saved, [DEFAULT_CATEGORIES[0]])).toBeUndefined()
})

it.each([
  ['https://chatgpt.com/g/example/c/abc-123?model=model#section', 'https://chat.openai.com/c/abc-123'],
  ['https://app.notion.com/Notes-0123456789abcdef0123456789abcdef?v=view', 'https://team.notion.site/Renamed-01234567-89ab-cdef-0123-456789abcdef'],
  ['https://notion.so/db?p=0123456789abcdef0123456789abcdef', 'https://www.notion.so/0123456789abcdef0123456789abcdef'],
  ['https://docs.google.com/document/u/0/d/xyz/edit?usp=sharing', 'https://drive.google.com/open?id=xyz'],
  ['https://www.youtube.com/watch?v=xyz&t=60', 'https://youtu.be/xyz'],
  ['https://figma.com/design/abc/Old', 'https://figma.com/file/abc/New'],
])('recognizes equivalent content at %s', (a, b) => {
  expect(pageTarget(a)?.pageByDefault).toBe(true)
  expect(pageTarget(a)?.key).toBe(pageTarget(b)?.key)
})

it.each([
  'https://google.com/', 'https://www.google.ca/search?q=quick', 'https://www.google.co.uk/url?q=abc',
  'https://google.com.au/search?tbm=isch', 'https://www.bing.com/search?q=a', 'https://duckduckgo.com/?q=a',
  'https://search.brave.com/search?q=b', 'https://chatgpt.com/?model=model', 'chrome://newtab/',
])('leaves transient navigation alone at %s', url => expect(pageTarget(url)).toBeNull())

it('keeps Google services and similarly named hosts eligible', () => {
  for (const url of ['https://www.google.com/maps', 'https://scholar.google.com/search', 'https://google.com.example.com/search']) {
    expect(pageTarget(url)).not.toBeNull()
  }
})

it('supports a per-path override without changing other paths or including parameters', async () => {
  const target = pageTarget('https://example.com/notes/?token=secret#1')!
  expect(target.key).toBe('https://example.com/notes')
  await saveLearnedSite(target.domain, 'Work')
  await saveLearnedPage(target.key, 'school')
  const saved = await getSavedCategories()
  expect(savedCategory(target, saved, DEFAULT_CATEGORIES)?.name).toBe('School')
  expect(savedCategory(pageTarget('https://example.com/blog')!, saved, DEFAULT_CATEGORIES)?.name).toBe('Work')
})

it('does not use a sibling conversation as the tab record or a site-wide AI example', async () => {
  const record = { tabId: 7, title: 'Private', url: 'https://chatgpt.com/c/secret', domain: 'chatgpt.com', category: 'School', lastVisited: 10 }
  await updateTabRecords(() => [record])
  await saveLearnedPage(pageTarget(record.url)!.key, 'school')
  expect(recordForTab([record], { id: 7, url: 'https://chatgpt.com/c/different' } as chrome.tabs.Tab)).toBeUndefined()
  expect(recordForTab([record], { id: 8, url: record.url } as chrome.tabs.Tab)).toBeUndefined()
  expect((await buildRAGContext(DEFAULT_SETTINGS)).userExamples).toBe('')
})
