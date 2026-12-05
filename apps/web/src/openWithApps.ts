import type { ContextMenuItem, EnvironmentId, OpenWithApp } from "@t3tools/contracts";
import { msg } from "gt-react";

import type { MessageResolver } from "./i18n/messages";

const MENU_ICON_PIXELS = 32;
const menuIcons = new Map<string, Promise<string | undefined>>();

// Native menus only take PNG bitmaps, and host app icons arrive as large PNGs or SVGs.
async function rasterizeMenuIcon(source: string): Promise<string | undefined> {
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = MENU_ICON_PIXELS;
    canvas.height = MENU_ICON_PIXELS;
    const context = canvas.getContext("2d");
    if (context === null) return undefined;
    context.drawImage(image, 0, 0, MENU_ICON_PIXELS, MENU_ICON_PIXELS);
    return canvas.toDataURL("image/png");
  } catch {
    return undefined;
  }
}

function menuIconFor(environmentId: EnvironmentId, app: OpenWithApp) {
  if (app.icon === undefined) return Promise.resolve(undefined);
  const key = `${environmentId}\u0000${app.id}`;
  let icon = menuIcons.get(key);
  if (icon === undefined) {
    icon = rasterizeMenuIcon(app.icon);
    menuIcons.set(key, icon);
  }
  return icon;
}

/** Host apps for a file's type, as a file manager's "Open With" submenu lists them. */
export async function openWithAppMenuItems<T extends string>(input: {
  readonly environmentId: EnvironmentId;
  readonly apps: ReadonlyArray<OpenWithApp>;
  readonly idFor: (appId: string) => T;
  readonly resolve: MessageResolver;
}): Promise<ContextMenuItem<T>[]> {
  const icons = await Promise.all(input.apps.map((app) => menuIconFor(input.environmentId, app)));
  return input.apps.map((app, index) => {
    const iconImage = icons[index];
    return {
      id: input.idFor(app.id),
      label: app.name,
      ...(app.isDefault
        ? // Reuses the existing translated "default" key; the wording is the same badge.
          { detail: input.resolve(msg({ context: "marks the default font" })`default`) }
        : {}),
      ...(index === 1 && input.apps[0]?.isDefault === true ? { separatorBefore: true } : {}),
      ...(iconImage === undefined ? {} : { iconImage }),
    };
  });
}

export const OPEN_WITH_APP_ACTION_PREFIX = "app:";
