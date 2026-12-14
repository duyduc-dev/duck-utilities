import { Logo } from "@/components/Logo";
import { SidebarMenu, SidebarMenuItem } from "@/components/Sidebar";

/** The app name at the top of the sidebar: plain text, there is only one team. */
export function BrandHeader() {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <div className="flex h-12 items-center gap-2 overflow-hidden p-2 text-sm group-data-[collapsible=icon]:overflow-visible group-data-[collapsible=icon]:p-0">
          <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
            <Logo className="size-6" />
          </div>
          <span className="truncate font-medium">DuckUtils</span>
        </div>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
