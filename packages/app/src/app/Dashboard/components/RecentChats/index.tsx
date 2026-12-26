import { Link } from "@tanstack/react-router";
import { Button, buttonVariants } from "@duckutils/ui-kit/components/Button";
import { Skeleton } from "@duckutils/ui-kit/components/Skeleton";
import { useChatPages } from "@/queries/chat/pages";
import { useT } from "@/i18n";
import { messageText } from "@/utilities/message";
import { RecentChatList } from "./RecentChatList";

const RECENT_COUNT = 5;

export function RecentChats() {
  const { t } = useT();
  const { chats: all, error, isPending, refetch, isFetching } = useChatPages("");
  const chats = all?.slice(0, RECENT_COUNT) ?? [];

  return (
    <section aria-labelledby="recent-heading" className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 id="recent-heading" className="text-base font-medium">
          {t("dashboard:recent.title")}
        </h2>
        <Link
          to="/chat"
          search={{}}
          className="rounded-lg px-1 text-xs font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("dashboard:recent.viewAll")}
        </Link>
      </div>

      {isPending ? (
        <div className="flex flex-col gap-2" aria-label={t("chat:list.loading")}>
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-11 w-full" />
          ))}
        </div>
      ) : error && !all ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-destructive px-3 py-2.5 text-destructive"
        >
          <span>
            {t("dashboard:recent.failed")} {messageText(error.message, t)}
          </span>
          <Button variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>
            {t("common:actions.tryAgain")}
          </Button>
        </div>
      ) : chats.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-8 text-center text-muted-foreground">
          <p>{t("dashboard:recent.empty")}</p>
          <Link
            to="/chat"
            search={{}}
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            {t("dashboard:recent.start")}
          </Link>
        </div>
      ) : (
        <RecentChatList chats={chats} />
      )}
    </section>
  );
}
