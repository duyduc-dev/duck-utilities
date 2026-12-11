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
import { ChatCircleIcon, FilesIcon, HouseIcon, SquaresFourIcon } from "@phosphor-icons/react";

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

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <BrandHeader />
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={data.navMain} />
        <ChatList />
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
