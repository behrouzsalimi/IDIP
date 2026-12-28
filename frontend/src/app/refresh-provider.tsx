import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { RefreshContext } from './refresh-context'
import { REFRESH_OPTIONS, type RefreshInterval } from './refresh-options'

function getInitialInterval(): RefreshInterval {
  const stored = Number(localStorage.getItem('idip-refresh-interval'))
  return REFRESH_OPTIONS.includes(stored as RefreshInterval)
    ? stored as RefreshInterval
    : 1
}

export function RefreshProvider({ children }: { children: ReactNode }) {
  const [interval, setIntervalState] = useState<RefreshInterval>(getInitialInterval)

  const setInterval = useCallback((value: RefreshInterval) => {
    if (!REFRESH_OPTIONS.includes(value)) return
    setIntervalState(value)
    localStorage.setItem('idip-refresh-interval', String(value))
  }, [])

  const value = useMemo(() => ({ interval, setInterval }), [interval, setInterval])

  return (
    <RefreshContext.Provider value={value}>
      {children}
    </RefreshContext.Provider>
  )
}
