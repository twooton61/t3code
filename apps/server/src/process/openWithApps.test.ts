import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as HostProcess from "@t3tools/shared/HostProcess";

import * as ExternalLauncher from "./externalLauncher.ts";

import {
  desktopFileRelativePaths,
  parseDesktopEntry,
  parseGioContentType,
  parseGioMimeApps,
  resolveOpenWithApps,
} from "./openWithApps.ts";

const GIO_MIME_OUTPUT = `Default application for "text/markdown": typora.desktop
Registered applications:
\ttypora.desktop
\tfolio.desktop
\tnvim.desktop
\tmissing.desktop
Recommended applications:
\ttypora.desktop
\tfolio.desktop
`;

describe("open with parsing", () => {
  it("reads the content type from gio info", () => {
    assert.strictEqual(
      parseGioContentType(
        "uri: file:///x.md\nattributes:\n  standard::content-type: text/markdown\n",
      ),
      "text/markdown",
    );
    assert.strictEqual(parseGioContentType("attributes:\n"), undefined);
  });

  it("reads the default and registered apps, not the recommended ones", () => {
    assert.deepStrictEqual(parseGioMimeApps(GIO_MIME_OUTPUT), {
      defaultId: "typora.desktop",
      registered: ["typora.desktop", "folio.desktop", "nvim.desktop", "missing.desktop"],
    });
    assert.deepStrictEqual(parseGioMimeApps('No default applications for "x/y"\n'), {
      defaultId: undefined,
      registered: [],
    });
  });

  it("reads only the main desktop entry group", () => {
    const entry = parseDesktopEntry(
      "[Desktop Entry]\nName=LibreOffice Writer\nIcon=libreoffice-writer\n\n[Desktop Action new]\nName=New Document\nIcon=document-new\n",
    );
    assert.deepStrictEqual(entry, {
      name: "LibreOffice Writer",
      icon: "libreoffice-writer",
      hidden: false,
      tryExec: undefined,
    });
    assert.strictEqual(
      parseDesktopEntry("[Desktop Entry]\nName=Folio\nNoDisplay=true\n")?.hidden,
      true,
    );
  });

  it("maps dashed IDs to subdirectories", () => {
    assert.deepStrictEqual(desktopFileRelativePaths("kde-foo-bar.desktop"), [
      "kde-foo-bar.desktop",
      "kde/foo-bar.desktop",
      "kde-foo/bar.desktop",
    ]);
  });
});

describe.skipIf(HostProcess.Platform.defaultValue() !== "linux")("resolveOpenWithApps", () => {
  const makeFakeHost = Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const root = yield* fileSystem.makeTempDirectoryScoped();
    yield* fileSystem.makeDirectory(`${root}/bin`);
    yield* fileSystem.makeDirectory(`${root}/data/applications`, { recursive: true });
    yield* fileSystem.writeFileString(
      `${root}/bin/gio`,
      `#!/bin/sh\nif [ "$1" = info ]; then echo "  standard::content-type: text/markdown"; else cat <<'EOF'\n${GIO_MIME_OUTPUT}EOF\nfi\n`,
    );
    yield* fileSystem.chmod(`${root}/bin/gio`, 0o755);
    const write = (id: string, body: string) =>
      fileSystem.writeFileString(`${root}/data/applications/${id}`, `[Desktop Entry]\n${body}`);
    yield* write("typora.desktop", "Name=Typora\nIcon=typora\n");
    yield* write("folio.desktop", "Name=Folio\nNoDisplay=true\n");
    yield* write("nvim.desktop", "Name=Neovim\nTryExec=definitely-not-installed-t3\n");
    return root;
  });

  const onFakeHost =
    (root: string) =>
    <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      effect.pipe(
        Effect.provideService(HostProcess.Platform, "linux"),
        Effect.provideService(HostProcess.HomeDirectory, root),
        Effect.provideService(HostProcess.Environment, {
          PATH: `${root}/bin:/usr/bin:/bin`,
          XDG_DATA_HOME: `${root}/data`,
          XDG_DATA_DIRS: `${root}/none`,
          WAYLAND_DISPLAY: "wayland-test",
        }),
      );

  it.effect("lists visible registered apps with the default marked", () =>
    Effect.gen(function* () {
      const root = yield* makeFakeHost;
      const apps = yield* resolveOpenWithApps(`${root}/notes.md`).pipe(onFakeHost(root));

      assert.deepStrictEqual(apps, [
        {
          id: "typora.desktop",
          name: "Typora",
          isDefault: true,
          desktopPath: `${root}/data/applications/typora.desktop`,
          iconName: "typora",
        },
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.effect("refuses an app the host does not register for the file", () =>
    Effect.gen(function* () {
      const root = yield* makeFakeHost;
      const launcher = yield* ExternalLauncher.make;
      const error = yield* launcher
        .launchWithApp({ path: `${root}/notes.md`, appId: "folio.desktop" })
        .pipe(onFakeHost(root), Effect.flip);
      assert.strictEqual(error._tag, "ExternalLauncherAppUnavailableError");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.effect("returns nothing off Linux", () =>
    resolveOpenWithApps("/tmp/notes.md").pipe(
      Effect.provideService(HostProcess.Platform, "darwin"),
      Effect.map((apps) => assert.deepStrictEqual(apps, [])),
      Effect.provide(NodeServices.layer),
    ),
  );
});
