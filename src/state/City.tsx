'use client'

import {
   createContext,
   useCallback,
   useContext,
   useEffect,
   useMemo,
   useState,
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

const STORAGE_KEY = 'avaluashop:city'

interface CityContextValue {
   city: string
   setCity: (city: string) => void
}

const CityContext = createContext<CityContextValue>({
   city: 'تهران',
   setCity: () => {
      /* provider overwrites this */
   },
})

export function CityProvider({
   children,
}: Readonly<{ children: React.ReactNode }>) {
   const [city, setCityState] = useState<string>('تهران')

   useEffect(() => {
      try {
         const stored = globalThis.localStorage?.getItem(STORAGE_KEY)
         if (stored && typeof stored === 'string') setCityState(stored)
      } catch {
         /* Private mode — the default city stays. */
      }
   }, [])

   const setCity = useCallback((next: string) => {
      const trimmed = next.trim()
      if (!trimmed) return
      setCityState(trimmed)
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
