import { Logo } from "@/components/Logo";
import { SidebarMenu, SidebarMenuItem } from "@/components/Sidebar";

/** The app name and plan at the top of the sidebar: plain text, there is only one team. */
export function BrandHeader() {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <div className="flex h-12 items-center gap-2 overflow-hidden p-2 text-sm">
          <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
            <Logo className="size-6" />
          </div>
          <div className="grid flex-1 text-left leading-tight">
            <span className="truncate font-medium">DuckUtils</span>
            <span className="truncate text-xs">Free</span>
          </div>
        </div>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
