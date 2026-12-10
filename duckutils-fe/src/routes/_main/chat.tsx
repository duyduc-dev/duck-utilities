import { createFileRoute } from "@tanstack/react-router";
import { ChatPage } from "@/app/Chat";
import { validateChatSearch } from "@/utilities/chat";

export const Route = createFileRoute("/_main/chat")({
  validateSearch: validateChatSearch,
  component: ChatRoute,
});

function ChatRoute() {
  const { id } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <ChatPage
      chatId={id}
      onOpen={(next) => void navigate({ search: { id: next } })}
      onNew={() => void navigate({ search: {} })}
    />
  );
}
