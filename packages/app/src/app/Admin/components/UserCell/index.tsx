import { Avatar, AvatarFallback, AvatarImage } from "@duckutils/ui-kit/components/Avatar";
import { avatarSrc } from "@/utilities/avatar";
import type { AdminUser } from "@/api/admin/models";
import { fullName, initialsOf } from "@/app/Admin/service";

export function UserCell({ user }: { user: AdminUser }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Avatar>
        {user.avatarUrl ? (
          <AvatarImage src={avatarSrc(user.avatarUrl)} alt="" referrerPolicy="no-referrer" />
        ) : null}
        <AvatarFallback>{initialsOf(user)}</AvatarFallback>
      </Avatar>
      <div className="grid min-w-0 leading-tight">
        <span className="truncate font-medium">{fullName(user)}</span>
        <span className="truncate text-xs text-muted-foreground">{user.email}</span>
      </div>
    </div>
  );
}
