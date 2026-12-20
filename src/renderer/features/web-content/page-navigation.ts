import { createContext } from 'react'

export interface PageNavigation {
  navigate: (url: string) => void
  openInNewTab: (url: string) => void
}

export const PageNavigationContext = createContext<PageNavigation>({ navigate: () => {}, openInNewTab: () => {} })
