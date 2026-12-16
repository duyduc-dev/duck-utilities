import type { ArtifactRef } from "@/api/artifacts/models";
import type { ChatModel } from "@/api/chat/models";
import type { AssistantEdit } from "@/containers/ArtifactView/models";
import { sayError } from "@/utilities/errorText";
import type { Message } from "@/utilities/message";

/** Runs a task and returns its error message (a text key), or an empty string when it worked. */
export async function failureOf(task: () => Promise<void>): Promise<Message> {
  try {
    await task();
    return "";
  } catch (error) {
    return sayError(error);
  }
}

/** The model to use: the one the user picked, else the default, else the first normal one. */
export function pickModel(models: ChatModel[], storedId: string | null) {
  // a stored id that is not in the list any more (a Claude agent while its flag is off) is not found here
  return (
    models.find((model) => model.id === storedId) ??
    models.find((model) => model.isDefault) ??
    models.find((model) => !model.provider) ??
    models[0]
  );
}

/** What Undo takes back after the assistant changed a document from `versionBefore`. */
export function buildAssistantEdit(
  previous: AssistantEdit | null,
  artifact: ArtifactRef,
  versionBefore: number,
): AssistantEdit {
  // changed twice in one reply is one change to undo: it goes back to where the reply started
  const continued = previous?.artifactId === artifact.id && previous.versionAfter === versionBefore;
  return {
    artifactId: artifact.id,
    versionBefore: continued ? previous.versionBefore : versionBefore,
    versionAfter: artifact.version,
  };
}
