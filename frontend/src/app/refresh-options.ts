export const REFRESH_OPTIONS = [1, 15, 60, 300, 900] as const
export type RefreshInterval = typeof REFRESH_OPTIONS[number]
