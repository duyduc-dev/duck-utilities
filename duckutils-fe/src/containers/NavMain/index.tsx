import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/Sidebar";
import { Link, useRouterState } from "@tanstack/react-router";

interface NavItem {
  title: string;
  url: string;
  icon?: React.ReactNode;
  activePrefix?: string;
}

interface NavMainProps {
  items: NavItem[];
}

export function NavMain({ items }: NavMainProps) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return (
    <SidebarGroup>
      <SidebarGroupLabel>Platform</SidebarGroupLabel>
      <SidebarMenu>
        {items.map((item) => (
          <SidebarMenuItem key={item.title}>
            <SidebarMenuButton
              tooltip={item.title}
              render={<Link to={item.url} />}
              isActive={
                (item.url === "/" ? pathname === "/" : pathname.startsWith(item.url)) ||
                (!!item.activePrefix && pathname.startsWith(item.activePrefix))
              }
            >
              {item.icon}
              <span>{item.title}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );
}
