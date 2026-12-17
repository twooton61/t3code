import { DEFAULT_UNIFIED_SETTINGS, USER_AVATAR_MAX_LENGTH } from "@t3tools/contracts/settings";
import { useGT } from "gt-react";
import { ImageUpIcon } from "lucide-react";
import { useRef } from "react";

import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { SettingResetButton, SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useScopedSettings, useUpdateScopedSettings } from "./useScopedSettings";

const AVATAR_SIZE_PX = 96;
const AVATAR_ENCODINGS = [
  ["image/webp", 0.85],
  ["image/jpeg", 0.85],
  ["image/jpeg", 0.6],
] as const;

/** Center-crops the image to a small square that fits the setting's size limit. */
async function encodeAvatar(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (bitmap === null) return null;
  const canvas = document.createElement("canvas");
  canvas.width = AVATAR_SIZE_PX;
  canvas.height = AVATAR_SIZE_PX;
  const context = canvas.getContext("2d");
  const side = Math.min(bitmap.width, bitmap.height);
  context?.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    AVATAR_SIZE_PX,
    AVATAR_SIZE_PX,
  );
  bitmap.close();
  if (!context) return null;
  for (const [type, quality] of AVATAR_ENCODINGS) {
    const url = canvas.toDataURL(type, quality);
    // Browsers that cannot encode a type fall back to PNG, which may be too large.
    if (url.startsWith(`data:${type};`) && url.length <= USER_AVATAR_MAX_LENGTH) return url;
  }
  return null;
}

export function UserAvatarSettingsRow() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const avatar = useScopedSettings((settings) => settings.userAvatar);
  const updateSettings = useUpdateScopedSettings();
  const inputRef = useRef<HTMLInputElement>(null);

  const chooseFile = async (file: File | undefined) => {
    if (file === undefined) return;
    const encoded = await encodeAvatar(file);
    if (encoded === null) {
      toastManager.add({
        type: "error",
        title: gt`Could not use that image`,
        description: gt`Choose a PNG, JPEG, or WebP image.`,
      });
      return;
    }
    updateSettings({ userAvatar: encoded });
  };

  return (
    <SettingsRow
      serverScoped
      settingKeys={["userAvatar"]}
      {...searchableSetting("user-avatar")}
      description={gt`Shown beside your messages and answers, so they stand apart from messages other agents send.`}
      resetAction={
        avatar !== DEFAULT_UNIFIED_SETTINGS.userAvatar ? (
          <SettingResetButton
            ariaLabel={gt`Remove your avatar`}
            onClick={() => updateSettings({ userAvatar: DEFAULT_UNIFIED_SETTINGS.userAvatar })}
          />
        ) : null
      }
      control={
        <div className="flex items-center gap-2">
          {avatar ? (
            <img
              src={avatar}
              alt=""
              className="size-7 rounded-full object-cover ring-2 ring-primary/60"
            />
          ) : null}
          <Button size="xs" variant="outline" onClick={() => inputRef.current?.click()}>
            <ImageUpIcon aria-hidden />
            {avatar ? gt`Change` : gt`Choose image`}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            hidden
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              void chooseFile(file);
            }}
          />
        </div>
      }
    />
  );
}
