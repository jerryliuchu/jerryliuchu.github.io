import { HOBBIES } from '../content'
import { NOTEBOOK_KEY_PREFIX } from '../state/gameStore'
import { readStored, writeStored } from '../state/persistence'

/**
 * The language notebook's pages: one per language, each with a drawing and some typed text, kept in the visitor's
 * browser. The 3D notebook on the desk shows the most recently drawn page.
 */
export interface NotebookPage {
  drawing: string | null
  text: string
}

export interface StarterWord {
  word: string
  reading: string
  meaning: string
}

/** A few everyday words per language, to give visitors something to copy. Keyed by HOBBIES.languages names. */
export const STARTER_WORDS: Record<string, StarterWord[]> = {
  English: [
    { word: 'hello', reading: '', meaning: '' },
    { word: 'thank you', reading: '', meaning: '' },
    { word: 'good morning', reading: '', meaning: '' },
    { word: 'friend', reading: '', meaning: '' },
  ],
  Chinese: [
    { word: '你好', reading: 'nǐ hǎo', meaning: 'hello' },
    { word: '谢谢', reading: 'xièxie', meaning: 'thank you' },
    { word: '早上好', reading: 'zǎoshang hǎo', meaning: 'good morning' },
    { word: '朋友', reading: 'péngyou', meaning: 'friend' },
  ],
  Japanese: [
    { word: 'こんにちは', reading: 'konnichiwa', meaning: 'hello' },
    { word: 'ありがとう', reading: 'arigatō', meaning: 'thank you' },
    { word: 'おはよう', reading: 'ohayō', meaning: 'good morning' },
    { word: '友達', reading: 'tomodachi', meaning: 'friend' },
  ],
  Korean: [
    { word: '안녕하세요', reading: 'annyeonghaseyo', meaning: 'hello' },
    { word: '감사합니다', reading: 'gamsahamnida', meaning: 'thank you' },
    { word: '좋은 아침', reading: 'joeun achim', meaning: 'good morning' },
    { word: '친구', reading: 'chingu', meaning: 'friend' },
  ],
}

/** BCP 47 tags, so typed text gets the right fonts and input methods. */
export const LANGUAGE_TAGS: Record<string, string> = { English: 'en', Chinese: 'zh', Japanese: 'ja', Korean: 'ko' }

function isNotebookPage(value: unknown): value is NotebookPage {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const page = value as Partial<NotebookPage>
  return (page.drawing === null || typeof page.drawing === 'string') && typeof page.text === 'string'
}

const EMPTY_PAGE: NotebookPage = { drawing: null, text: '' }

export function readPage(language: string): NotebookPage {
  return readStored(`${NOTEBOOK_KEY_PREFIX}${language}`, EMPTY_PAGE, isNotebookPage)
}

type Listener = () => void
const listeners = new Set<Listener>()
/** React's useSyncExternalStore needs the same object back until something changes, so the snapshot is replaced only on save. */
let snapshot: { version: number; language: string } = { version: 0, language: HOBBIES.languages[0]?.name ?? 'English' }

export function savePage(language: string, page: NotebookPage): void {
  writeStored(`${NOTEBOOK_KEY_PREFIX}${language}`, page)
  snapshot = { version: snapshot.version + 1, language: page.drawing !== null ? language : snapshot.language }
  for (const listener of listeners) {
    listener()
  }
}

export function subscribeNotebook(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function notebookSnapshot(): { version: number; language: string } {
  return snapshot
}
