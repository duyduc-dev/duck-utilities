import { type PropsWithChildren } from "react";
import { Separator } from "@/components/Separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/Sidebar";
import { AppSidebar } from "@/containers/AppSidebar";
import { HerdrNotice } from "@/containers/HerdrNotice";
import { ImpersonationBanner } from "@/containers/ImpersonationBanner";
import { ResetTour } from "@/containers/ResetTour";
import { HashRouteOutlet } from "@/hashRoutes/HashRouteOutlet";
import { ThemeToggle } from "@/containers/ThemeToggle";

const Layout = ({ children }: PropsWithChildren) => {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-h-0 min-w-0">
        <ImpersonationBanner />
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b px-4">
          <div className="flex items-center gap-2">
            <SidebarTrigger className="-ml-1" data-tour="sidebarToggle" />
            <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-5" />
            <span className="font-semibold">DuckUtils</span>
          </div>
          <ThemeToggle />
        </header>
        <main className="flex flex-1 flex-col overflow-auto">{children}</main>
      </SidebarInset>
      <HashRouteOutlet />
      <ResetTour />
      <HerdrNotice />
    </SidebarProvider>
  );
};

export default Layout;
