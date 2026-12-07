"use client";

import * as React from "react";

import { NavMain } from "@/components/nav-main";
import { NavUser } from "@/components/nav-user";
import { TeamSwitcher } from "@/components/team-switcher";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from "@/components/ui/sidebar";
import { RowsIcon, SquaresFourIcon } from "@phosphor-icons/react";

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
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
