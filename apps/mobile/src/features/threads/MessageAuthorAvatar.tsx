import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { Image } from "expo-image";
import { View } from "react-native";

import { ProjectFavicon } from "../../components/ProjectFavicon";
import { cn } from "../../lib/cn";
import { SymbolView } from "../../components/ui/AppSymbol";
import { useProject, useQuietThreadShell } from "../../state/entities";
import { serverEnvironment } from "../../state/server";

export const MESSAGE_AVATAR_SIZE = 28;
export const OWN_MESSAGE_EDGE_CLASS_NAME = "border-r-2 border-primary/60";

/** The server owner's avatar; `placeholder` keeps the column when a grouped message omits it. */
export function OwnerAvatar(props: {
  readonly environmentId: EnvironmentId;
  readonly placeholder?: boolean;
  readonly className?: string;
}) {
  const avatar = useAtomValue(serverEnvironment.settingsValueAtom(props.environmentId))?.userAvatar;
  if (!avatar) return null;
  if (props.placeholder) {
    return <View className={props.className} style={{ width: MESSAGE_AVATAR_SIZE }} />;
  }
  return (
    <View
      className={cn("overflow-hidden rounded-full border-2 border-primary/60", props.className)}
      style={{ width: MESSAGE_AVATAR_SIZE, height: MESSAGE_AVATAR_SIZE }}
    >
      <Image
        accessibilityIgnoresInvertColors
        source={{ uri: avatar }}
        contentFit="cover"
        style={{ width: "100%", height: "100%" }}
      />
    </View>
  );
}

/** The sending thread's project icon, so a thread's message never reads as the owner's. */
export function SenderThreadAvatar(props: { readonly senderRef: ScopedThreadRef | null }) {
  const sender = useQuietThreadShell(props.senderRef);
  const project = useProject(
    sender ? scopeProjectRef(sender.environmentId, sender.projectId) : null,
  );
  return (
    <View
      className="items-center justify-center rounded-full border border-adaptive-sky-600-400 bg-adaptive-sky-500-a10-400-a10"
      style={{ width: MESSAGE_AVATAR_SIZE, height: MESSAGE_AVATAR_SIZE }}
    >
      {project ? (
        <ProjectFavicon
          environmentId={project.environmentId}
          faviconPath={project.faviconPath}
          projectIcon={project.projectIcon}
          projectTitle={project.title}
          size={16}
          workspaceRoot={project.workspaceRoot}
        />
      ) : (
        <SymbolView
          name="bubble.left.and.bubble.right"
          size={13}
          weight="medium"
          tintColorClassName="accent-adaptive-sky-600-400"
          type="monochrome"
        />
      )}
    </View>
  );
}
