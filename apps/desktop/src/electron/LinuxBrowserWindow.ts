import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

const FIELD_CODE = /^%[fFuUdDnNickvm]$/;

/** Splits a desktop entry `Exec=` value and drops its field codes (Desktop Entry spec, "Exec key"). */
export function parseDesktopEntryExec(exec: string): string[] {
  const args: string[] = [];
  let current = "";
  let quoted = false;
  let started = false;
  for (let index = 0; index < exec.length; index += 1) {
    const char = exec[index]!;
    if (quoted && char === "\\" && index + 1 < exec.length) {
      current += exec[(index += 1)];
    } else if (char === '"') {
      quoted = !quoted;
      started = true;
    } else if (!quoted && /\s/.test(char)) {
      if (started) args.push(current);
      current = "";
      started = false;
    } else {
      current += char;
      started = true;
    }
  }
  if (started) args.push(current);
  return args.filter((arg) => !FIELD_CODE.test(arg)).map((arg) => arg.replaceAll("%%", "%"));
}

/** Reads the `Exec=` of the main `[Desktop Entry]` group, ignoring `[Desktop Action ...]` groups. */
export function readDesktopEntryExec(contents: string): string | null {
  let inMainGroup = false;
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("[")) {
      inMainGroup = line === "[Desktop Entry]";
    } else if (inMainGroup && line.startsWith("Exec=")) {
      return line.slice("Exec=".length);
    }
  }
  return null;
}

const resolveDefaultBrowserCommand = Effect.gen(function* () {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const env = yield* HostProcess.Environment;
  const desktopId = (yield* spawner.string(
    ChildProcess.make("xdg-settings", ["get", "default-web-browser"], {
      stdin: "ignore",
      stderr: "ignore",
    }),
  )).trim();
  if (!desktopId.endsWith(".desktop")) return null;
  const dataDirs = [
    env.XDG_DATA_HOME || path.join(env.HOME ?? "", ".local/share"),
    ...(env.XDG_DATA_DIRS || "/usr/local/share:/usr/share").split(":"),
  ];
  for (const dataDir of dataDirs) {
    const contents = yield* fileSystem
      .readFileString(path.join(dataDir, "applications", desktopId))
      .pipe(Effect.orElseSucceed(() => null));
    if (contents === null) continue;
    const exec = readDesktopEntryExec(contents);
    const command = exec === null ? [] : parseDesktopEntryExec(exec);
    return command.length > 0 ? command : null;
  }
  return null;
}).pipe(
  Effect.timeout("2 seconds"),
  Effect.orElseSucceed(() => null),
);

/**
 * xdg-open cannot ask for a window, so launch the default browser directly. Chromium- and
 * Firefox-family browsers both accept `--new-window <url>`.
 */
export const openUrlInNewBrowserWindow = Effect.fn("LinuxBrowserWindow.openUrlInNewBrowserWindow")(
  function* (url: string) {
    const command = yield* resolveDefaultBrowserCommand;
    if (command === null) return false;
    const [executable, ...args] = command;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    return yield* spawner
      .spawn(
        ChildProcess.make(executable!, [...args, "--new-window", url], {
          detached: true,
          stdin: "ignore",
          stdout: "ignore",
          stderr: "ignore",
        }),
      )
      .pipe(
        // Unreferenced, the browser outlives the scope instead of being killed with it.
        Effect.flatMap((handle) => handle.unref),
        Effect.as(true),
        Effect.scoped,
        Effect.orElseSucceed(() => false),
      );
  },
);
