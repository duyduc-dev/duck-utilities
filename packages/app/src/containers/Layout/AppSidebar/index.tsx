"use client";

import * as React from "react";

import { ChatList } from "@/containers/Layout/AppSidebar/ChatList";
import { NavMain } from "@/containers/Layout/AppSidebar/NavMain";
import { NavUser } from "@/containers/Layout/AppSidebar/NavUser";
import { BrandHeader } from "@/containers/Layout/AppSidebar/BrandHeader";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@duckutils/ui-kit/components/Sidebar";
import {
  ChatCircleIcon,
  FilesIcon,
  HouseIcon,
  ShieldCheckIcon,
  SquaresFourIcon,
} from "@phosphor-icons/react";
import { ADMIN_ROLE } from "@/app/Admin/constants";
import { useCurrentUser } from "@/queries/auth/authUser";
import { useT } from "@/i18n";
import type { TextKey } from "@/i18n/models";

const data: { navMain: { titleKey: TextKey; url: string; icon: React.ReactNode }[] } = {
  navMain: [
    {
      titleKey: "nav:dashboard",
      url: "/",
      icon: <HouseIcon />,
    },
    {
      titleKey: "nav:chat",
      url: "/chat",
      icon: <ChatCircleIcon />,
    },
    {
      titleKey: "nav:library",
      url: "/artifacts",
      icon: <FilesIcon />,
    },
    {
      titleKey: "nav:tools",
      url: "/tools",
      icon: <SquaresFourIcon />,
    },
  ],
};

const adminItem = {
  titleKey: "nav:admin" as const,
  url: "/admin/users",
  activePrefix: "/admin",
  icon: <ShieldCheckIcon />,
};

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { data: user } = useCurrentUser();
  const { t } = useT();
  const entries = user?.roles.includes(ADMIN_ROLE) ? [...data.navMain, adminItem] : data.navMain;
  const items = entries.map(({ titleKey, ...entry }) => ({ ...entry, title: String(t(titleKey)) }));

  return (
    <Sidebar collapsible="icon" variant="floating" {...props}>
      <SidebarHeader>
        <BrandHeader />
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={items} />
        <ChatList />
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
