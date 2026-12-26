import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import type { UserFilter } from "@/api/admin/models";
import { Input } from "@duckutils/ui-kit/components/Input";
import { OptionSelect } from "@/containers/OptionSelect";
import { useT } from "@/i18n";
import { ROLES } from "@/app/Admin/constants";
import { roleLabel } from "@/app/Admin/service";

interface UsersFiltersProps {
  search: string;
  status: UserFilter["active"];
  role: string;
  onSearch: (search: string) => void;
  onStatus: (status: UserFilter["active"]) => void;
  onRole: (role: string) => void;
}

export function UsersFilters({
  search,
  status,
  role,
  onSearch,
  onStatus,
  onRole,
}: UsersFiltersProps) {
  const { t } = useT();

  return (
    <div className="flex flex-wrap gap-2">
      <div className="relative w-full max-w-sm">
        <MagnifyingGlassIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label={t("admin:users.search")}
          placeholder={t("admin:users.searchHint")}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          className="pl-8"
        />
      </div>
      <OptionSelect<UserFilter["active"]>
        label={t("admin:users.status")}
        value={status}
        options={[
          { value: "", label: t("admin:users.anyStatus") },
          { value: "true", label: t("admin:users.active") },
          { value: "false", label: t("admin:users.deactivated") },
        ]}
        onChange={onStatus}
      />
      <OptionSelect
        label={t("admin:users.role")}
        value={role}
        options={[
          { value: "", label: t("admin:users.anyRole") },
          ...ROLES.map((item) => ({ value: item, label: roleLabel(item, t) })),
        ]}
        onChange={onRole}
      />
    </div>
  );
}
