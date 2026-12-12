import { useSyncExternalStore } from 'react'
import { completeChain, emptyProgress, type Progress, recordGrade } from './progress'
import type { Grade } from './srs'

const KEY = 'deep-eng-trainer:v1'

function load(): Progress {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const p = JSON.parse(raw) as Progress
      if (p && p.cards && p.chains && p.streak) return p
    }
  } catch {
    // Corrupt or unavailable storage: start fresh rather than crash the app.
  }
  return emptyProgress()
}

let state = load()
const listeners = new Set<() => void>()

function set(next: Progress) {
  state = next
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // Private mode or quota: progress still works for this session.
  }
  listeners.forEach((l) => l())
}

export const useProgress = (): Progress =>
  useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state,
  )

export const actions = {
  grade: (chainId: string, stepId: string, g: Grade) => set(recordGrade(state, chainId, stepId, g, Date.now())),
  complete: (chainId: string) => set(completeChain(state, chainId, Date.now())),
  reset: () => set(emptyProgress()),
}
