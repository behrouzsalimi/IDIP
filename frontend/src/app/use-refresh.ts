import { useContext } from 'react'
import { RefreshContext } from './refresh-context'

export function useRefresh() {
  const context = useContext(RefreshContext)
  if (!context) throw new Error('useRefresh must be used within RefreshProvider')
  return context
}
