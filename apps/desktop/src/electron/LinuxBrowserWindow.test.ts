import { assert, describe, it } from "@effect/vitest";

import { parseDesktopEntryExec, readDesktopEntryExec } from "./LinuxBrowserWindow.ts";

describe("LinuxBrowserWindow", () => {
  it("splits Exec values and drops field codes", () => {
    const cases = [
      ["chromium %U", ["chromium"]],
      ["omarchy-launch-browser %U", ["omarchy-launch-browser"]],
      [
        "/usr/bin/flatpak run --branch=stable org.mozilla.firefox @@u %u @@",
        ["/usr/bin/flatpak", "run", "--branch=stable", "org.mozilla.firefox", "@@u", "@@"],
      ],
      ['"/opt/My Browser/browser" --flag=100%% %U', ["/opt/My Browser/browser", "--flag=100%"]],
      ['env "A=b \\"c\\"" browser', ["env", 'A=b "c"', "browser"]],
    ] as const;
    for (const [exec, expected] of cases) {
      assert.deepEqual(parseDesktopEntryExec(exec), [...expected], exec);
    }
  });

  it("reads Exec from the main group, not desktop actions", () => {
    const entry = [
      "[Desktop Action new-window]",
      "Exec=chromium --new-window",
      "[Desktop Entry]",
      "Name=Chromium",
      "Exec=chromium %U",
      "[Desktop Action incognito]",
      "Exec=chromium --incognito",
    ].join("\n");
    assert.equal(readDesktopEntryExec(entry), "chromium %U");
    assert.equal(readDesktopEntryExec("[Desktop Entry]\nName=None"), null);
  });
});
