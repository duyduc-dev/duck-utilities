import { type PropsWithChildren } from 'react'
import { Separator } from '@/components/ui/separator'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { AppSidebar } from '@/components/app-sidebar'
import { SiteLinks } from '@/components/site-links'
import { ThemeToggle } from '@/components/theme-toggle'
import { TourButton } from '@/components/tour-button'

const Layout = ({ children }: PropsWithChildren) => {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-4">
          <div className="flex items-center gap-2">
            <SidebarTrigger className="-ml-1" />
            <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-5" />
            <span className="font-semibold">DuckUtils</span>
          </div>
          <div className="flex items-center gap-1">
            <SiteLinks showLabels />
            <TourButton kind="home" />
            <ThemeToggle />
          </div>
        </header>
        <main className="flex flex-1 flex-col gap-4 overflow-auto p-4 lg:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  )
}

export default Layout
