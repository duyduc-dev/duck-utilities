import type { UsageUser } from "@/api/admin/models";
import { Button } from "@duckutils/ui-kit/components/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@duckutils/ui-kit/components/Dialog";
import { useModalStore } from "@/hooks/useModalStore";
import { useT } from "@/i18n";
import { useRemoveUserLimits, useSetUserLimits } from "@/queries/admin/usage-change";
import { messageText } from "@/utilities/message";
import { LimitsForm } from "@/app/Admin/UsageLimits/components/LimitsForm";
import { UserResets } from "./UserResets";

interface ManageUsageProps {
  user: UsageUser;
  onClose: () => void;
}

/** One user's own limits and resets. */
export function ManageUsage({ user, onClose }: ManageUsageProps) {
  const { t } = useT();
  const save = useSetUserLimits();
  const remove = useRemoveUserLimits();
  const failure = save.error ?? remove.error;

  function handleOpenChange(open: boolean) {
    // while a question is asked over this, keys and clicks are its own
    if (!open && !useModalStore.getState().stack.length) onClose();
  }

  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-(--dialog-h) max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{user.name || user.email}</DialogTitle>
          <DialogDescription>{user.email}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-5 p-5 pt-0">
          <div>
            <h3 className="font-semibold">{t("admin:limits.own")}</h3>
            <p className="mb-2 text-muted-foreground">
              {user.hasOverride ? t("admin:limits.ownSet") : t("admin:limits.ownUnset")}
            </p>
            <LimitsForm
              key={`${user.sessionLimit} ${user.weekLimit} ${user.hasOverride}`}
              initial={{ sessionTokenLimit: user.sessionLimit, weeklyTokenLimit: user.weekLimit }}
              saving={save.isPending}
              onSave={(limits) => save.mutate({ id: user.userId, limits })}
            >
              {user.hasOverride ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(user.userId)}
                >
                  {t("admin:limits.useDefaults")}
                </Button>
              ) : null}
            </LimitsForm>
            {failure ? (
              <p role="alert" className="mt-2 text-destructive">
                {messageText(failure.message, t)}
              </p>
            ) : null}
          </div>
          <UserResets user={user} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
