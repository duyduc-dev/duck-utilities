import { createFileRoute } from "@tanstack/react-router";
import { ChatPage } from "@/app/Chat";
import { validateChatSearch } from "@/utilities/chat";

export const Route = createFileRoute("/_main/chat")({
  validateSearch: validateChatSearch,
  component: ChatRoute,
});

function ChatRoute() {
  const { id, artifact } = Route.useSearch();
  const navigate = Route.useNavigate();

  return (
    <ChatPage
      chatId={id}
      artifactId={artifact}
      // a chat made by the first message keeps the document that is open
      onOpen={(next) => void navigate({ search: (prev) => ({ ...prev, id: next }) })}
      onNew={() => void navigate({ search: {} })}
      onOpenArtifact={(next) => void navigate({ search: (prev) => ({ ...prev, artifact: next }) })}
      onCloseArtifact={() => void navigate({ search: (prev) => ({ id: prev.id }) })}
    />
  );
}
