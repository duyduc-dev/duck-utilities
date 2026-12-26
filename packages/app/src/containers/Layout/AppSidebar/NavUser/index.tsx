import { Avatar, AvatarFallback, AvatarImage } from "@duckutils/ui-kit/components/Avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@duckutils/ui-kit/components/DropdownMenu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@duckutils/ui-kit/components/Sidebar";
import {
  CaretUpDownIcon,
  // SparkleIcon,
  // CheckCircleIcon,
  // CreditCardIcon,
  // BellIcon,
  SignOutIcon,
  GearSixIcon,
  TranslateIcon,
  DownloadSimpleIcon,
} from "@phosphor-icons/react";
import { useCurrentUser } from "@/queries/auth/authUser";
import { useLogout } from "@/queries/auth/logout";
import { useHashRoute } from "@/hooks/useHashRoute";
import { displayNameOf } from "@/app/Auth/service";
import { LanguageOptions } from "@/containers/LanguageOptions";
import { useT } from "@/i18n";
import { ModalId } from "@/containers/ModalRoot/models";
import { selectOpenModal } from "@/containers/ModalRoot/selectors";
import { useModalStore } from "@/hooks/useModalStore";

export function NavUser() {
  const { isMobile, setOpenMobile } = useSidebar();
  const { data: user } = useCurrentUser();
  const logout = useLogout();
  const openModal = useModalStore(selectOpenModal);
  const { t } = useT();

  const { open } = useHashRoute();
  const { name, email, initials, avatarUrl } = displayNameOf(user, t("nav:user.account"));

  function handleOpenSettings() {
    // on a phone the menu is in the sidebar's sheet, which would lie over the settings
    setOpenMobile(false);
    void open("settings");
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<SidebarMenuButton size="lg" className="aria-expanded:bg-muted" />}
            data-tour="userMenu"
          >
            <Avatar>
              {avatarUrl && <AvatarImage src={avatarUrl} alt={name} referrerPolicy="no-referrer" />}
              <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{name}</span>
              <span className="truncate text-xs">{email}</span>
            </div>
            <CaretUpDownIcon className="ml-auto size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-fit"
            side={isMobile ? "bottom" : "right"}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="p-0 font-normal">
                <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                  <Avatar>
                    {avatarUrl && (
                      <AvatarImage src={avatarUrl} alt={name} referrerPolicy="no-referrer" />
                    )}
                    <AvatarFallback>{initials}</AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">{name}</span>
                    <span className="truncate text-xs">{email}</span>
                  </div>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            {/* not offered yet
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem>
                <SparkleIcon />
                {t("nav:user.upgrade")}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem>
                <CheckCircleIcon />
                {t("nav:user.account")}
              </DropdownMenuItem>
              <DropdownMenuItem>
                <CreditCardIcon />
                {t("nav:user.billing")}
              </DropdownMenuItem>
              <DropdownMenuItem>
                <BellIcon />
                {t("nav:user.notifications")}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            */}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleOpenSettings}>
              <GearSixIcon />
              {t("settings:title")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => openModal(ModalId.IMPORT_CHATS, {})}>
              <DownloadSimpleIcon />
              {t("chat:import.open")}
            </DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <TranslateIcon />
                {t("common:language.label")}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-44">
                <LanguageOptions />
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => logout.mutate()}>
              <SignOutIcon />
              {t("nav:user.logOut")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
