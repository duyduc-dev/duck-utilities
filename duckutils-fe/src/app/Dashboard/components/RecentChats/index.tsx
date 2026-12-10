import { ChatCircleIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { Button, buttonVariants } from "@/components/Button";
import { Skeleton } from "@/components/Skeleton";
import { useChats } from "@/queries/chat/list";
import { relativeTime } from "@/utilities/chat";

const RECENT_COUNT = 5;

export function RecentChats() {
  const { data, error, isPending, refetch, isFetching } = useChats("");
  const chats = data?.slice(0, RECENT_COUNT) ?? [];

  return (
    <section aria-labelledby="recent-heading" className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 id="recent-heading" className="text-base font-medium">
          Recent chats
        </h2>
        <Link
          to="/chat"
          search={{}}
          className="rounded-lg px-1 text-xs font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          View all
        </Link>
      </div>

      {isPending ? (
        <div className="flex flex-col gap-2" aria-label="Loading chats">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-11 w-full" />
          ))}
        </div>
      ) : error && !data ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-destructive px-3 py-2.5 text-destructive"
        >
          <span>Could not load your chats. {error.message}</span>
          <Button variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()}>
            Try again
          </Button>
        </div>
      ) : chats.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-8 text-center text-muted-foreground">
          <p>No chats yet.</p>
          <Link to="/chat" search={{}} className={buttonVariants({ variant: "outline", size: "lg" })}>
            Start a chat
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col divide-y overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          {chats.map((chat) => (
            <li key={chat.id}>
              <Link
                to="/chat"
                search={{ id: chat.id }}
                className="flex items-center gap-3 px-3 py-2.5 outline-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                <ChatCircleIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                <time
                  dateTime={chat.updatedAt}
                  className="shrink-0 text-xs text-muted-foreground"
                >
                  {relativeTime(chat.updatedAt)}
                </time>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
