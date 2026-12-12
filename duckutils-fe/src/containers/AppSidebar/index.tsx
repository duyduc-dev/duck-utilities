"use client";

import * as React from "react";

import { ChatList } from "@/containers/ChatList";
import { NavMain } from "@/containers/NavMain";
import { NavUser } from "@/containers/NavUser";
import { BrandHeader } from "@/containers/BrandHeader";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/components/Sidebar";
import {
  ChatCircleIcon,
  FilesIcon,
  HouseIcon,
  ShieldCheckIcon,
  SquaresFourIcon,
} from "@phosphor-icons/react";
import { ADMIN_ROLE } from "@/app/Admin/constants";
import { useCurrentUser } from "@/queries/auth/authUser";

const data = {
  navMain: [
    {
      title: "Dashboard",
      url: "/",
      icon: <HouseIcon />,
    },
    {
      title: "Chat",
      url: "/chat",
      icon: <ChatCircleIcon />,
    },
    {
      title: "Library",
      url: "/artifacts",
      icon: <FilesIcon />,
    },
    {
      title: "Tools",
      url: "/tools",
      icon: <SquaresFourIcon />,
    },
  ],
};

const adminItem = {
  title: "Admin",
  url: "/admin/users",
  activePrefix: "/admin",
  icon: <ShieldCheckIcon />,
};

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { data: user } = useCurrentUser();
  const items = user?.roles.includes(ADMIN_ROLE) ? [...data.navMain, adminItem] : data.navMain;

  return (
    <Sidebar collapsible="icon" {...props}>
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
