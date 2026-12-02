'use client'

import {
   createContext,
   useCallback,
   useContext,
   useMemo,
   useState,
} from 'react'

/**
 * Shared open-state for the mobile category drawer so the header hamburger
 * and the bottom-navigation «دسته‌بندی» tab drive one drawer.
 */

interface MobileMenuContextValue {
   isOpen: boolean
   open: () => void
   close: () => void
   toggle: () => void
}

const MobileMenuContext = createContext<MobileMenuContextValue>({
   isOpen: false,
   open: () => {
      /* provider overwrites this */
   },
   close: () => {
      /* provider overwrites this */
   },
   toggle: () => {
      /* provider overwrites this */
   },
})

export function MobileMenuProvider({
   children,
}: Readonly<{ children: React.ReactNode }>) {
   const [isOpen, setIsOpen] = useState(false)

   const open = useCallback(() => {
      setIsOpen(true)
   }, [])
   const close = useCallback(() => {
      setIsOpen(false)
   }, [])
   const toggle = useCallback(() => {
      setIsOpen((current) => !current)
   }, [])

   const value = useMemo(
      () => ({ isOpen, open, close, toggle }),
      [isOpen, open, close, toggle]
   )

   return (
      <MobileMenuContext.Provider value={value}>
         {children}
      </MobileMenuContext.Provider>
   )
}

export function useMobileMenu() {
   return useContext(MobileMenuContext)
}
