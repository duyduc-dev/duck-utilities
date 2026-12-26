import { type PropsWithChildren } from "react";
import { Separator } from "@duckutils/ui-kit/components/Separator";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@duckutils/ui-kit/components/Sidebar";
import { AppSidebar } from "@/containers/Layout/AppSidebar";
import { HerdrNotice } from "@/containers/Layout/HerdrNotice";
import { ImpersonationBanner } from "@/containers/Layout/ImpersonationBanner";
import { ResetTour } from "@/containers/ResetTour";
import { HashRouteOutlet } from "@/containers/Layout/HashRouteOutlet";
import { ThemeToggle } from "@/containers/ThemeToggle";

const Layout = ({ children }: PropsWithChildren) => {
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="min-h-0 min-w-0">
        <ImpersonationBanner />
        <header className="glass mx-3 mt-3 flex h-[52px] shrink-0 items-center justify-between gap-2 rounded-full px-4 md:mx-4 md:mt-4">
          <div className="flex items-center gap-2">
            <SidebarTrigger className="-ml-1" data-tour="sidebarToggle" />
            <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-5" />
            <span className="text-title font-semibold">DuckAI</span>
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
