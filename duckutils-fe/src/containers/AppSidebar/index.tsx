"use client";

import * as React from "react";

import { ChatList } from "@/containers/ChatList";
import { NavMain } from "@/containers/NavMain";
import { NavUser } from "@/containers/NavUser";
import { TeamSwitcher } from "@/containers/TeamSwitcher";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/components/Sidebar";
import { ChatCircleIcon, RowsIcon, SquaresFourIcon } from "@phosphor-icons/react";

const data = {
  teams: [
    {
      name: "DuckUtils",
      logo: <RowsIcon />,
      plan: "Free",
    },
  ],
  navMain: [
    {
      title: "Chat",
      url: "/chat",
      icon: <ChatCircleIcon />,
    },
    {
      title: "Tools",
      url: "/",
      // Tools are reached from this page only, so it stays highlighted inside them.
      activePrefix: "/tools",
      icon: <SquaresFourIcon />,
    },
  ],
};

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <TeamSwitcher teams={data.teams} />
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
