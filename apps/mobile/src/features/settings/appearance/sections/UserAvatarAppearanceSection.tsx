import { AuthSettingsWriteScope, USER_AVATAR_MAX_LENGTH } from "@t3tools/contracts";
import type { EnvironmentId } from "@t3tools/contracts";
import { Image } from "expo-image";
import { useGT } from "gt-react-native";
import { Alert, View } from "react-native";

import { ListRow } from "../../../../components/ui/ListRow";
import { useEnvironments } from "../../../../state/environments";
import { serverEnvironment } from "../../../../state/server";
import { useEnvironmentsWithScope } from "../../../../state/session";
import { useAtomCommand } from "../../../../state/use-atom-command";
import { SettingsSection } from "../../components/SettingsSection";

const AVATAR_PIXELS = 96;

/** Picks a photo and shrinks it to a small square data URL that fits the server setting. */
async function pickAvatar(): Promise<string | null> {
  const picker = await import("expo-image-picker");
  const result = await picker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
    base64: false,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return null;
  const { ImageManipulator, SaveFormat } = await import("expo-image-manipulator");
  const side = Math.min(asset.width, asset.height);
  const image = await ImageManipulator.manipulate(asset.uri)
    .crop({
      originX: Math.floor((asset.width - side) / 2),
      originY: Math.floor((asset.height - side) / 2),
      width: side,
      height: side,
    })
    .resize({ width: AVATAR_PIXELS, height: AVATAR_PIXELS })
    .renderAsync();
  try {
    for (const compress of [0.85, 0.6]) {
      const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
      const dataUrl = `data:image/jpeg;base64,${saved.base64 ?? ""}`;
      if (saved.base64 && dataUrl.length <= USER_AVATAR_MAX_LENGTH) return dataUrl;
    }
    throw new Error("The avatar is too large.");
  } finally {
    image.release();
  }
}

/** One row per machine you can change, since each machine shows its own owner's avatar. */
export function UserAvatarAppearanceSection() {
  const gt = useGT();
  const { environments } = useEnvironments();
  const connected = environments.filter(
    (environment) =>
      environment.connection.phase === "connected" && environment.serverConfig != null,
  );
  const writable = useEnvironmentsWithScope(connected, AuthSettingsWriteScope);
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, {
    label: "userAvatar update",
    reportFailure: true,
  });
  const editable = connected.filter((environment) => writable.has(environment.environmentId));
  if (editable.length === 0) return null;
  const save = (environmentId: EnvironmentId, userAvatar: string) =>
    void updateSettings({ environmentId, input: { patch: { userAvatar } } });
  const choose = async (environmentId: EnvironmentId) => {
    try {
      const avatar = await pickAvatar();
      if (avatar !== null) save(environmentId, avatar);
    } catch (error) {
      Alert.alert(
        gt`Could not use that image`,
        error instanceof Error ? error.message : String(error),
      );
    }
  };
  return (
    <SettingsSection
      title={gt`Your avatar`}
      footer={gt`Shown beside your messages and answers, so they stand apart from messages other threads send.`}
    >
      {editable.flatMap((environment) => {
        const avatar = environment.serverConfig?.settings.userAvatar ?? "";
        const label = editable.length === 1 ? gt`Avatar` : environment.label;
        return [
          <ListRow
            key={environment.environmentId}
            {...(avatar
              ? {
                  leading: (
                    <View className="size-7 overflow-hidden rounded-full">
                      <Image
                        accessibilityIgnoresInvertColors
                        source={{ uri: avatar }}
                        contentFit="cover"
                        style={{ width: "100%", height: "100%" }}
                      />
                    </View>
                  ),
                }
              : { icon: "person.crop.circle" as const })}
            label={label}
            detail={avatar ? gt`Change` : gt`Choose image`}
            onPress={() => void choose(environment.environmentId)}
          />,
          ...(avatar
            ? [
                <ListRow
                  key={`${environment.environmentId}:remove`}
                  icon="trash"
                  label={gt`Remove avatar`}
                  onPress={() => save(environment.environmentId, "")}
                />,
              ]
            : []),
        ];
      })}
    </SettingsSection>
  );
}
