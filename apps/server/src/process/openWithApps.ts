import type { OpenWithApp } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { isCommandAvailable } from "@t3tools/shared/shell";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

export interface ResolvedOpenWithApp {
  readonly id: string;
  readonly name: string;
  readonly isDefault: boolean;
  readonly desktopPath: string;
  readonly iconName: string | undefined;
}

interface DesktopEntry {
  readonly name: string;
  readonly icon: string | undefined;
  readonly hidden: boolean;
  readonly tryExec: string | undefined;
}

// Linux only: GIO applies mimeapps.list, the mimeinfo cache and type inheritance the way
// GTK file managers do, so its answer matches what they list under "Open With".
export function parseGioContentType(stdout: string): string | undefined {
  return /^\s*standard::content-type:\s*(\S+)\s*$/m.exec(stdout)?.[1];
}

/** Parses `LC_ALL=C gio mime <type>`; the registered list already starts with the default. */
export function parseGioMimeApps(stdout: string): {
  readonly defaultId: string | undefined;
  readonly registered: ReadonlyArray<string>;
} {
  const defaultId = /^Default application for .*:\s*(\S+\.desktop)\s*$/m.exec(stdout)?.[1];
  const registered: string[] = [];
  let inRegistered = false;
  for (const line of stdout.split("\n")) {
    if (!line.startsWith("\t")) {
      inRegistered = line.trim() === "Registered applications:";
      continue;
    }
    const id = line.trim();
    if (inRegistered && id.endsWith(".desktop")) registered.push(id);
  }
  return { defaultId, registered };
}

export function parseDesktopEntry(text: string): DesktopEntry | undefined {
  const values = new Map<string, string>();
  let inMainGroup = false;
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trim();
    if (line.startsWith("[")) {
      inMainGroup = line === "[Desktop Entry]";
      continue;
    }
    if (!inMainGroup || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    if (!values.has(key)) values.set(key, line.slice(separator + 1).trim());
  }
  const name = values.get("Name");
  if (name === undefined || name.length === 0) return undefined;
  return {
    name,
    icon: values.get("Icon") || undefined,
    hidden: values.get("NoDisplay") === "true" || values.get("Hidden") === "true",
    tryExec: values.get("TryExec") || undefined,
  };
}

/** Desktop file IDs map `-` to subdirectories, so `kde-foo.desktop` may live at `kde/foo.desktop`. */
export function desktopFileRelativePaths(id: string): ReadonlyArray<string> {
  const paths = [id];
  for (let index = id.indexOf("-"); index > 0; index = id.indexOf("-", index + 1)) {
    paths.push(`${id.slice(0, index)}/${id.slice(index + 1)}`);
  }
  return paths;
}

function xdgDataDirs(env: NodeJS.ProcessEnv, home: string): ReadonlyArray<string> {
  const dataHome = env.XDG_DATA_HOME?.trim() || `${home}/.local/share`;
  const dataDirs = (env.XDG_DATA_DIRS?.trim() || "/usr/local/share:/usr/share")
    .split(":")
    .filter((dir) => dir.length > 0);
  return [dataHome, ...dataDirs];
}

// Menus draw icons at 16px (32px on HiDPI), so try the closest hicolor sizes first.
const ICON_SIZES = ["32x32", "48x48", "64x64", "128x128", "256x256", "512x512", "24x24", "16x16"];
const MAX_ICON_BYTES = 512 * 1024;

function iconFileCandidates(
  iconName: string,
  dataDirs: ReadonlyArray<string>,
): ReadonlyArray<string> {
  if (iconName.startsWith("/")) return /\.(png|svg)$/i.test(iconName) ? [iconName] : [];
  if (iconName.includes("/")) return [];
  const candidates: string[] = [];
  for (const dir of dataDirs) {
    for (const size of ICON_SIZES)
      candidates.push(`${dir}/icons/hicolor/${size}/apps/${iconName}.png`);
    candidates.push(`${dir}/icons/hicolor/scalable/apps/${iconName}.svg`);
  }
  for (const dir of dataDirs) {
    candidates.push(`${dir}/pixmaps/${iconName}.png`, `${dir}/pixmaps/${iconName}.svg`);
  }
  return candidates;
}

const runGio = Effect.fn("openWithApps.runGio")(function* (args: ReadonlyArray<string>) {
  const env = yield* HostProcess.Environment;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  // Headers are translated; the C locale keeps them parseable.
  return yield* spawner.string(
    ChildProcess.make("gio", args, {
      env: { ...env, LC_ALL: "C" },
      extendEnv: false,
      stdin: "ignore",
      stderr: "ignore",
    }),
  );
});

export const resolveOpenWithApps = Effect.fn("openWithApps.resolve")(
  function* (target: string) {
    if ((yield* HostProcess.Platform) !== "linux") return [];
    const env = yield* HostProcess.Environment;
    if (!(yield* isCommandAvailable("gio", { env }))) return [];

    const contentType = parseGioContentType(
      yield* runGio(["info", "-a", "standard::content-type", "--", target]),
    );
    if (contentType === undefined) return [];
    const { defaultId, registered } = parseGioMimeApps(yield* runGio(["mime", contentType]));

    const fileSystem = yield* FileSystem.FileSystem;
    const dataDirs = xdgDataDirs(env, yield* HostProcess.HomeDirectory);
    const apps: ResolvedOpenWithApp[] = [];
    for (const id of registered) {
      const app = yield* resolveDesktopEntry(id, dataDirs, env).pipe(
        Effect.provideService(FileSystem.FileSystem, fileSystem),
      );
      if (app !== undefined) apps.push({ ...app, isDefault: id === defaultId });
    }
    // File managers list the default first, then the rest by name.
    return apps.toSorted(
      (left, right) =>
        Number(right.isDefault) - Number(left.isDefault) || left.name.localeCompare(right.name),
    );
  },
  Effect.timeout("5 seconds"),
  Effect.orElseSucceed((): ReadonlyArray<ResolvedOpenWithApp> => []),
);

const resolveDesktopEntry = Effect.fn("openWithApps.resolveDesktopEntry")(function* (
  id: string,
  dataDirs: ReadonlyArray<string>,
  env: NodeJS.ProcessEnv,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  for (const dir of dataDirs) {
    for (const relativePath of desktopFileRelativePaths(id)) {
      const desktopPath = `${dir}/applications/${relativePath}`;
      const text = yield* fileSystem
        .readFileString(desktopPath)
        .pipe(Effect.orElseSucceed(() => undefined));
      if (text === undefined) continue;
      // The first file for an ID shadows later data dirs, even when it hides the app.
      const entry = parseDesktopEntry(text);
      if (entry === undefined || entry.hidden) return undefined;
      if (entry.tryExec !== undefined && !(yield* isCommandAvailable(entry.tryExec, { env }))) {
        return undefined;
      }
      return { id, name: entry.name, desktopPath, iconName: entry.icon };
    }
  }
  return undefined;
});

export const readOpenWithAppIcon = Effect.fn("openWithApps.readIcon")(function* (iconName: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const env = yield* HostProcess.Environment;
  const dataDirs = xdgDataDirs(env, yield* HostProcess.HomeDirectory);
  for (const candidate of iconFileCandidates(iconName, dataDirs)) {
    const info = yield* fileSystem.stat(candidate).pipe(Effect.orElseSucceed(() => undefined));
    if (info === undefined || info.type !== "File" || Number(info.size) > MAX_ICON_BYTES) continue;
    const bytes = yield* fileSystem.readFile(candidate).pipe(Effect.orElseSucceed(() => undefined));
    if (bytes === undefined) continue;
    const mimeType = candidate.toLowerCase().endsWith(".svg") ? "image/svg+xml" : "image/png";
    return `data:${mimeType};base64,${Buffer.from(bytes).toString("base64")}`;
  }
  return undefined;
});

export function toOpenWithApp(app: ResolvedOpenWithApp, icon: string | undefined): OpenWithApp {
  return {
    id: app.id,
    name: app.name,
    isDefault: app.isDefault,
    ...(icon === undefined ? {} : { icon }),
  };
}
