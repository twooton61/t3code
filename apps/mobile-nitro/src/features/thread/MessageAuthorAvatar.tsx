import { useAtomValue } from "@effect/atom-react";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { themeColorWithAlpha } from "@t3tools/shared/mobileTheme";
import { Atom } from "effect/reactivity";
import { View } from "nitro-ui-renderer";

import { serverEnvironment } from "../../state/server.ts";
import { environmentThreadShells, projectAtomOrNone } from "../../state/threads.ts";
import { Icon } from "../../ui/Icon.tsx";
import { ProjectFavicon } from "../../ui/ProjectFavicon.tsx";
import { RemoteImage } from "../../ui/RemoteImage.tsx";
import { type Theme, useTheme } from "../../ui/theme.ts";

export const MESSAGE_AVATAR_SIZE = 28;
export const MESSAGE_BUBBLE_RADIUS = 6;
const RING_WIDTH = 2;
const NO_THREAD_SHELL_ATOM = Atom.make<EnvironmentThreadShell | null>(null);
const NO_PROJECT_ATOM = Atom.make<EnvironmentProject | null>(null);
const AVATAR_LAYOUT = {
  width: MESSAGE_AVATAR_SIZE,
  height: MESSAGE_AVATAR_SIZE,
  alignItems: "center",
  justifyContent: "center",
} as const;
const RING_LAYOUT = { ...AVATAR_LAYOUT, borderWidth: RING_WIDTH } as const;
const EDGE_LAYOUT = { position: "absolute", top: 0, bottom: 0, width: 4 } as const;

export function ownerBubbleColors(theme: Theme) {
  const rail = theme.appearance === "dark" ? "#ff3ea5" : "#be185d";
  return { rail, background: themeColorWithAlpha(rail, 0.13) };
}

/** The tinted card and rail that set a message from another thread apart from the owner's. */
export function senderCardColors(theme: Theme) {
  const rail = theme.appearance === "dark" ? "#bd93f9" : "#6d28d9";
  return { rail, background: themeColorWithAlpha(rail, 0.09) };
}

/** A colored strip on one inner edge; the parent clips it to its rounded corners. */
export function MessageEdge(props: { readonly side: "left" | "right"; readonly color: string }) {
  return (
    <View
      isUserInteractionEnabled={false}
      layout={{ ...EDGE_LAYOUT, [props.side]: 0 }}
      style={{ background: props.color }}
    />
  );
}

/** The server owner's avatar; `placeholder` keeps the column when a grouped message omits it. */
export function OwnerAvatar(props: {
  readonly environmentId: EnvironmentId;
  readonly placeholder?: boolean;
  /** Moves it down, e.g. level with a bubble under a label. */
  readonly marginTop?: number;
}) {
  const theme = useTheme();
  const avatar = useAtomValue(serverEnvironment.settingsValueAtom(props.environmentId))?.userAvatar;
  if (!avatar) return null;
  if (props.placeholder) return <View layout={AVATAR_LAYOUT} />;
  return (
    <View
      layout={
        props.marginTop === undefined ? RING_LAYOUT : { ...RING_LAYOUT, marginTop: props.marginTop }
      }
      style={{
        borderColor: ownerBubbleColors(theme).rail,
        cornerRadius: MESSAGE_AVATAR_SIZE / 2,
      }}
    >
      <RemoteImage url={avatar} size={MESSAGE_AVATAR_SIZE - RING_WIDTH * 2} />
    </View>
  );
}

/** The sending thread's project icon, so a thread's message never reads as the owner's. */
export function SenderThreadAvatar(props: { readonly senderRef: ScopedThreadRef | null }) {
  const theme = useTheme();
  const colors = senderCardColors(theme);
  const sender = useAtomValue(
    props.senderRef === null
      ? NO_THREAD_SHELL_ATOM
      : environmentThreadShells.threadShellAtom(props.senderRef),
  );
  const project = useAtomValue(
    sender === null ? NO_PROJECT_ATOM : projectAtomOrNone(sender.environmentId, sender.projectId),
  );
  return (
    <View
      layout={RING_LAYOUT}
      style={{
        background: colors.background,
        borderColor: colors.rail,
        cornerRadius: MESSAGE_AVATAR_SIZE / 2,
      }}
    >
      {project ? (
        <ProjectFavicon
          environmentId={project.environmentId}
          projectTitle={project.title}
          workspaceRoot={project.workspaceRoot}
          faviconPath={project.faviconPath}
          projectIcon={project.projectIcon}
          size={16}
        />
      ) : (
        <Icon name="text.bubble" size={13} color={colors.rail} />
      )}
    </View>
  );
}
