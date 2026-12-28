import { createContext } from 'react'
import type { RefreshInterval } from './refresh-options'

export interface RefreshContextValue {
  interval: RefreshInterval
  setInterval: (value: RefreshInterval) => void
}

export const RefreshContext = createContext<RefreshContextValue | null>(null)
