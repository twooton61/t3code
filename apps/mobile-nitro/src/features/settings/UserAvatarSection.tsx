import { useAtomValue } from "@effect/atom-react";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import {
  AuthSettingsWriteScope,
  type EnvironmentId,
  USER_AVATAR_MAX_LENGTH,
} from "@t3tools/contracts";
import { T3UIKit } from "app-t3uikit";
import * as Base64 from "effect/encoding/Base64";
import { msg } from "gt-i18n";

import { m as mNow, useMessages } from "../../i18n/messages.ts";
import { t3Platform } from "../../platform/native.ts";
import { environmentPresentations } from "../../state/environments.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { serverEnvironment, useEnvironmentScope } from "../../state/server.ts";
import { GroupedSection } from "../../ui/Grouped.tsx";
import { showAlert } from "../../ui/uikit.ts";
import { ActionRow } from "./controls.tsx";

const AVATAR_EDGE = 96;
// Base64 grows bytes by a third; this leaves room for the data URL prefix.
const AVATAR_MAX_BYTES = Math.floor(((USER_AVATAR_MAX_LENGTH - 32) * 3) / 4);

let picker: T3UIKit | undefined;

/** Picks a photo, fitted by the native picker to a small JPEG, as a data URL. */
async function pickAvatar(): Promise<string | null> {
  picker ??= new T3UIKit();
  const result = await picker.pickMedia({
    selectionLimit: 1,
    includeVideos: false,
    maxImageBytes: AVATAR_MAX_BYTES,
    maxImageEdge: AVATAR_EDGE,
    imageMimeTypes: ["image/jpeg"],
  });
  const picked = result.attachments[0];
  if (picked === undefined) return null;
  try {
    if (picked.kind !== "image") throw new Error(mNow(msg("Choose a photo.")));
    const bytes = new Uint8Array(await t3Platform().readCacheFileBytes(picked.path));
    const dataUrl = `data:image/jpeg;base64,${Base64.encode(bytes)}`;
    if (dataUrl.length > USER_AVATAR_MAX_LENGTH) {
      throw new Error(mNow(msg("That photo is too large.")));
    }
    return dataUrl;
  } finally {
    void t3Platform()
      .removeCacheFiles(picked.path)
      .catch(() => undefined);
  }
}

function saveAvatar(environmentId: EnvironmentId, userAvatar: string) {
  void runAtomCommand(appAtomRegistry, serverEnvironment.updateSettings, {
    environmentId,
    input: { patch: { userAvatar } },
  });
}

function AvatarRows(props: {
  readonly environmentId: EnvironmentId;
  readonly label: string | null;
  readonly avatar: string;
}) {
  const m = useMessages();
  const writable = useEnvironmentScope(props.environmentId, AuthSettingsWriteScope);
  if (!writable) return null;
  const choose = async () => {
    try {
      const avatar = await pickAvatar();
      if (avatar !== null) saveAvatar(props.environmentId, avatar);
    } catch (error) {
      void showAlert(
        m(msg("Could not use that image")),
        error instanceof Error ? error.message : String(error),
      );
    }
  };
  const chooseTitle = props.avatar ? m(msg("Change avatar")) : m(msg("Choose avatar"));
  return (
    <>
      <ActionRow
        icon="person.crop.circle"
        title={props.label === null ? chooseTitle : `${chooseTitle} · ${props.label}`}
        onPress={() => void choose()}
      />
      {props.avatar ? (
        <ActionRow
          icon="trash"
          title={m(msg("Remove avatar"))}
          onPress={() => saveAvatar(props.environmentId, "")}
        />
      ) : null}
    </>
  );
}

/** One avatar per connected machine, since each machine shows its own owner's avatar. */
export function UserAvatarSection() {
  const m = useMessages();
  const presentations = useAtomValue(environmentPresentations.presentationsAtom);
  const connected = [...presentations].filter(
    ([, presentation]) =>
      presentation.connection.phase === "connected" && presentation.serverConfig !== null,
  );
  if (connected.length === 0) return null;
  return (
    <GroupedSection
      title={m(msg("Your avatar"))}
      footer={m(
        msg(
          "Shown beside your messages and answers, so they stand apart from messages other threads send.",
        ),
      )}
    >
      {connected.map(([environmentId, presentation]) => (
        <AvatarRows
          key={environmentId}
          environmentId={environmentId}
          label={connected.length === 1 ? null : presentation.entry.target.label}
          avatar={presentation.serverConfig?.settings.userAvatar ?? ""}
        />
      ))}
    </GroupedSection>
  );
}
