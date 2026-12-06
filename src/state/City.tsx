'use client'

import {
   createContext,
   useCallback,
   useContext,
   useMemo,
   useState,
   useSyncExternalStore,
} from 'react'

/**
 * Selected city, kept in global state (not just localStorage) so the header
 * picker, address modal and delivery estimates all read one source of truth.
 */

export const IRANIAN_CITIES = [
   'تهران',
   'مشهد',
   'اصفهان',
   'کرج',
   'شیراز',
   'تبریز',
   'قم',
   'اهواز',
   'کرمانشاه',
   'ارومیه',
   'رشت',
   'کرمان',
   'یزد',
   'همدان',
   'زنجان',
   'قزوین',
   'ساری',
   'بوشهر',
   'سنندج',
   'بندرعباس',
] as const

const STORAGE_KEY = 'avalunashop:city'
const DEFAULT_CITY = 'تهران'

/* localStorage is the cross-mount source of truth; useSyncExternalStore reads
   it after hydration (server snapshot stays null so SSR markup matches the
   first client render). */
function unsubscribeNoop() {
   /* localStorage never changes behind our back in-tab; nothing to unsubscribe. */
}

const subscribeNoop = () => unsubscribeNoop

function getSnapshot(): string | null {
   try {
      return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null
   } catch {
      /* Private mode — the default city stays. */
      return null
   }
}

function getServerSnapshot(): string | null {
   return null
}

interface CityContextValue {
   city: string
   setCity: (city: string) => void
}

const CityContext = createContext<CityContextValue>({
   city: DEFAULT_CITY,
   setCity: () => {
      /* provider overwrites this */
   },
})

export function CityProvider({
   children,
}: Readonly<{ children: React.ReactNode }>) {
   const [selected, setSelected] = useState<string | null>(null)
   const storedCity = useSyncExternalStore(
      subscribeNoop,
      getSnapshot,
      getServerSnapshot
   )
   const city = selected ?? storedCity ?? DEFAULT_CITY

   const setCity = useCallback((next: string) => {
      const trimmed = next.trim()
      if (!trimmed) return
      setSelected(trimmed)
      try {
         globalThis.localStorage?.setItem(STORAGE_KEY, trimmed)
      } catch {
         /* Non-persistent, still works for the session. */
      }
   }, [])

   const value = useMemo(() => ({ city, setCity }), [city, setCity])

   return <CityContext.Provider value={value}>{children}</CityContext.Provider>
}

export function useCity() {
   return useContext(CityContext)
}
