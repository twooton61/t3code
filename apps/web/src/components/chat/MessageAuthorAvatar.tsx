import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { MessagesSquareIcon } from "lucide-react";

import { useAtomValue } from "@effect/atom-react";

import { useProject } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { ProjectFavicon } from "../ProjectFavicon";
import { cn } from "~/lib/utils";

/** Marks the user's own bubbles so they never read like another agent's message. */
export const OWN_MESSAGE_EDGE_CLASS_NAME = "border-e-2 border-primary/60";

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
      className={cn(AVATAR_CLASS_NAME, "object-cover ring-2 ring-primary/60", className)}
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
        "flex items-center justify-center bg-info/10 text-info-foreground ring-1 ring-info/50",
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
