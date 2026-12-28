import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

import en from './locales/en.json'
import fa from './locales/fa.json'
import ckb from './locales/ckb.json'

export const supportedLanguages = ['en', 'ckb', 'fa'] as const

export type AppLanguage = (typeof supportedLanguages)[number]

export const languageMetadata: Record<
  AppLanguage,
  { label: string; nativeLabel: string; direction: 'ltr' | 'rtl' }
> = {
  en: {
    label: 'English',
    nativeLabel: 'English',
    direction: 'ltr',
  },
  ckb: {
    label: 'Kurdish (Sorani)',
    nativeLabel: 'کوردی',
    direction: 'rtl',
  },
  fa: {
    label: 'Persian',
    nativeLabel: 'فارسی',
    direction: 'rtl',
  },
}

const storedLanguage = localStorage.getItem('idip-language')

const initialLanguage: AppLanguage = supportedLanguages.includes(
  storedLanguage as AppLanguage,
)
  ? (storedLanguage as AppLanguage)
  : 'en'

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    fa: { translation: fa },
    ckb: { translation: ckb },
  },
  lng: initialLanguage,
  fallbackLng: 'en',
  supportedLngs: [...supportedLanguages],
  interpolation: {
    escapeValue: false,
  },
  returnNull: false,
})

export default i18n
