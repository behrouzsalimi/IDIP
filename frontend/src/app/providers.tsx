import { useEffect, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { ThemeProvider } from './theme-provider'
import { RefreshProvider } from './refresh-provider'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: true,
      retry: 1,
    },
  },
})

function DocumentLanguageSync() {
  const { i18n } = useTranslation()

  useEffect(() => {
    const language = i18n.language.split('-')[0]
    const direction = language === 'en' ? 'ltr' : 'rtl'

    document.documentElement.lang = language
    document.documentElement.dir = direction
    localStorage.setItem('idip-language', language)
  }, [i18n.language])

  return null
}

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <RefreshProvider>
          <DocumentLanguageSync />
          {children}
        </RefreshProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}
