import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { MessagesSquareIcon } from "lucide-react";

import { useAtomValue } from "@effect/atom-react";

import { useProject } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { ProjectFavicon } from "../ProjectFavicon";
import { cn } from "~/lib/utils";

export const OWN_MESSAGE_BUBBLE_CLASS_NAME =
  "rounded-md border-e-4 border-message-owner-accent bg-message-owner-accent/13 text-foreground";
export const SENDER_THREAD_CARD_CLASS_NAME =
  "rounded-md border-s-4 border-message-thread-accent bg-message-thread-accent/9 text-foreground";

const AVATAR_CLASS_NAME = "size-7 shrink-0 rounded-full";

/**
 * The server owner's avatar from settings. Renders nothing when none is set, and an empty
 * slot of the same size for a message grouped under one that already shows it.
 */
export function OwnerAvatar({
  environmentId,
  placeholder = false,
  className,
}: {
  readonly environmentId: EnvironmentId;
  readonly placeholder?: boolean;
  readonly className?: string;
}) {
  const avatar = useAtomValue(serverEnvironment.settingsValueAtom(environmentId))?.userAvatar;
  if (!avatar) return null;
  if (placeholder) return <span aria-hidden className={cn(AVATAR_CLASS_NAME, className)} />;
  return (
    <img
      src={avatar}
      alt=""
      aria-hidden
      className={cn(AVATAR_CLASS_NAME, "object-cover ring-2 ring-message-owner-accent", className)}
    />
  );
}

/** The sending thread's project icon, so a message from another agent shows where it came from. */
export function SenderThreadAvatar({
  environmentId,
  projectId,
}: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId | null;
}) {
  const project = useProject(projectId === null ? null : scopeProjectRef(environmentId, projectId));
  return (
    <span
      aria-hidden
      className={cn(
        AVATAR_CLASS_NAME,
        "flex items-center justify-center bg-message-thread-accent/9 text-message-thread-accent ring-2 ring-message-thread-accent",
      )}
    >
      {project ? (
        <ProjectFavicon project={project} className="size-4" />
      ) : (
        <MessagesSquareIcon className="size-3.5" />
      )}
    </span>
  );
}
