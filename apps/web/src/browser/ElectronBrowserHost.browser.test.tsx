import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  DEFAULT_CLIENT_SETTINGS,
  EnvironmentId,
  ProjectId,
  SourceControlProviderKind,
  ThreadId,
  type ClientSettings,
  type DesktopPreviewBridge,
  type PreviewSessionSnapshot,
  type ServerConfig,
} from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { act, fakeTimers, render, stubGlobal } from "../../test/render";

const mocks = vi.hoisted(() => ({
  getClientSettings: vi.fn<() => Promise<ClientSettings | null>>(),
  setClientSettings: vi.fn<(settings: ClientSettings) => Promise<void>>(),
  createTab: vi.fn<DesktopPreviewBridge["createTab"]>(),
  closeTab: vi.fn<DesktopPreviewBridge["closeTab"]>(),
  registerWebview: vi.fn<DesktopPreviewBridge["registerWebview"]>(),
  getPreviewConfig: vi.fn<DesktopPreviewBridge["getPreviewConfig"]>(),
  openUrlInPreview: vi.fn(async () => undefined),
}));

vi.mock(import("~/env"), async (original) => ({ ...(await original()), isElectron: true }));

vi.mock(import("~/state/session"), async (original) => ({
  ...(await original()),
  useEnvironmentScope: () => true,
}));

vi.mock(import("~/state/entities"), async (original) => ({
  ...(await original()),
  readProjects: () => [project],
}));

vi.mock(import("~/state/server"), async (original) => {
  const { Atom } = await import("effect/reactivity");
  return {
    ...(await original()),
    environmentServerConfigsAtom: Atom.make<ReadonlyMap<EnvironmentId, ServerConfig>>(
      new Map([
        [
          EnvironmentId.make("host-webview-order"),
          { environment: { capabilities: { issues: true } } } as ServerConfig,
        ],
      ]),
    ),
  };
});

vi.mock(import("~/state/presentation"), async (original) => {
  const { environmentServerConfigsAtom } = await import("~/state/server");
  const actual = await original();
  return {
    ...actual,
    environmentPresentations: {
      ...actual.environmentPresentations,
      serverConfigsAtom: environmentServerConfigsAtom,
    },
  };
});

vi.mock(import("./openFileInPreview"), async (original) => ({
  ...(await original()),
  openUrlInPreview: mocks.openUrlInPreview as never,
}));

vi.mock(import("~/localApi"), async (original) => {
  const actual = await original();
  return {
    ...actual,
    ensureLocalApi: () => ({ ...actual.ensureLocalApi(), persistence: mocks as never }),
  };
});

// The Electron desktop bridge; a browser has none.
vi.mock(import("~/components/preview/previewBridge"), async (original) => ({
  ...(await original()),
  previewBridge: {
    createTab: mocks.createTab,
    closeTab: mocks.closeTab,
    registerWebview: mocks.registerWebview,
    getPreviewConfig: mocks.getPreviewConfig,
    onStateChange: () => () => {},
  } as never,
}));

vi.mock(import("~/components/preview/usePreviewBridge"), async (original) => ({
  ...(await original()),
  usePreviewBridge: () => undefined,
}));

import {
  __resetClientSettingsPersistenceForTests,
  __setClientSettingsForTests,
  ensureClientSettingsHydrated,
} from "~/hooks/useSettings";
import { reconcilePreviewServerSessions, resetPreviewStateForTests } from "~/previewStateStore";
import { selectActiveRightPanelSurface, useRightPanelStore } from "~/rightPanelStore";
import { AppAtomRegistryProvider } from "~/rpc/atomRegistry";
import { DesktopPreviewLinkCoordinator, ElectronBrowserHost } from "./ElectronBrowserHost";
import { previewRuntimeTabId } from "./previewRuntimeTabId";

const threadRef = scopeThreadRef(
  EnvironmentId.make("host-webview-order"),
  ThreadId.make("thread-webview-order"),
);

const project: EnvironmentProject = {
  id: ProjectId.make("smartpath"),
  title: "SmartPath",
  workspaceRoot: "/workspace/smartpath",
  environmentId: threadRef.environmentId,
  createdAt: "2026-01-01T00:00:01.000Z",
  updatedAt: "2026-01-01T00:00:01.000Z",
  defaultModelSelection: null,
  scripts: [],
  repositoryIdentity: {
    provider: SourceControlProviderKind.make("github"),
    canonicalKey: "github.com/thinkoodle/smart-path-rails",
    displayName: "ThinkOodle/smart-path-rails",
    locator: {
      source: "git-remote",
      remoteName: "origin",
      remoteUrl: "https://github.com/ThinkOodle/smart-path-rails.git",
    },
  },
};

const pullRequestUrl = "https://github.com/ThinkOodle/smart-path-rails/pull/615";
const issueUrl = "https://github.com/ThinkOodle/smart-path-rails/issues/610";

const snapshot = (tabId: string, updatedAt: string): PreviewSessionSnapshot => ({
  threadId: threadRef.threadId,
  tabId,
  navStatus: { _tag: "Success", url: `https://example.com/${tabId}`, title: tabId },
  canGoBack: false,
  canGoForward: false,
  updatedAt,
});

function setup(): Disposable {
  __resetClientSettingsPersistenceForTests();
  mocks.getClientSettings.mockReset().mockResolvedValue(DEFAULT_CLIENT_SETTINGS);
  mocks.setClientSettings.mockReset().mockResolvedValue(undefined);
  mocks.createTab.mockReset().mockResolvedValue(undefined);
  mocks.closeTab.mockReset().mockResolvedValue(undefined);
  mocks.registerWebview.mockReset().mockResolvedValue(undefined);
  mocks.openUrlInPreview.mockClear();
  mocks.getPreviewConfig.mockReset().mockResolvedValue({
    partition: "persist:t3-preview-default",
    webPreferences: "contextIsolation=yes",
    preloadUrl: null,
  });
  return {
    [Symbol.dispose]() {
      resetPreviewStateForTests();
      useRightPanelStore.setState({ byThreadKey: {}, userActionRevisionByThreadKey: {} });
      __resetClientSettingsPersistenceForTests();
    },
  };
}

async function renderHost() {
  await using stack = new AsyncDisposableStack();
  const screen = stack.use(
    await render(
      <AppAtomRegistryProvider>
        <ElectronBrowserHost />
      </AppAtomRegistryProvider>,
    ),
  );
  // Unmounting releases each tab on a close timer; run it now so it never fires in a later test.
  stack.defer(async () => {
    using _timers = fakeTimers();
    await screen.unmount();
    await vi.advanceTimersByTimeAsync(0);
  });
  await act(() => ensureClientSettingsHydrated());
  const environment = stack.move();
  return { container: screen.container, [Symbol.asyncDispose]: () => environment.disposeAsync() };
}

describe("ElectronBrowserHost", () => {
  it("never moves a tab's webview when the server reorders tabs by last update", async () => {
    using _state = setup();
    reconcilePreviewServerSessions(threadRef, {
      sessions: [
        snapshot("tab_7", "2026-01-01T00:00:01.000Z"),
        snapshot("tab_8", "2026-01-01T00:00:02.000Z"),
      ],
      serverEpoch: "server-a",
      revision: 1,
    });
    await using screen = await renderHost();

    const host = screen.container.querySelector("[data-electron-browser-host]")!;
    const webviews = () => [...host.querySelectorAll("webview")];
    const before = webviews();
    expect(before.map((node) => node.getAttribute("data-preview-server-tab")).toSorted()).toEqual([
      "tab_7",
      "tab_8",
    ]);

    // Electron destroys a webview's guest when its element leaves the DOM, so a reorder that
    // detaches and re-inserts the element blanks the tab.
    const detached: Node[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) detached.push(...record.removedNodes);
    });
    observer.observe(host, { childList: true, subtree: true });

    await act(async () => {
      reconcilePreviewServerSessions(threadRef, {
        sessions: [
          snapshot("tab_8", "2026-01-01T00:00:02.000Z"),
          snapshot("tab_7", "2026-01-01T00:00:03.000Z"),
        ],
        serverEpoch: "server-a",
        revision: 2,
      });
    });
    observer.takeRecords().forEach((record) => detached.push(...record.removedNodes));
    observer.disconnect();

    expect(detached).toEqual([]);
    const after = webviews();
    expect(after).toHaveLength(2);
    expect(after.every((node, index) => node.isSameNode(before[index]!))).toBe(true);
  });
});

describe("DesktopPreviewLinkCoordinator", () => {
  it.each([
    {
      label: "opens a foreground PR in its thread",
      url: pullRequestUrl,
      enabled: true,
      background: false,
      expectedSurface: { kind: "pull-request", number: 615 },
    },
    {
      label: "keeps background PR links in the browser",
      url: pullRequestUrl,
      enabled: true,
      background: true,
      expectedSurface: null,
    },
    {
      label: "honors the PR link preference",
      url: pullRequestUrl,
      enabled: false,
      background: false,
      expectedSurface: null,
    },
    {
      label: "opens a foreground issue beside its source tab",
      url: issueUrl,
      enabled: false,
      background: false,
      expectedSurface: {
        kind: "issue",
        projectId: project.id,
        tracker: "github",
        scope: "thinkoodle/smart-path-rails",
        key: "610",
      },
    },
    {
      label: "keeps background issue links in the browser",
      url: issueUrl,
      enabled: true,
      background: true,
      expectedSurface: null,
    },
    {
      label: "keeps ordinary foreground links in the browser",
      url: "https://example.com/ThinkOodle/smart-path-rails/issues/610",
      enabled: true,
      background: false,
      expectedSurface: null,
    },
  ])("$label", async ({ url, enabled, background, expectedSurface }) => {
    using _state = setup();
    __setClientSettingsForTests({ ...DEFAULT_CLIENT_SETTINGS, pullRequestLinksOpenInApp: enabled });
    const tab = snapshot("tab_7", "2026-01-01T00:00:01.000Z");
    reconcilePreviewServerSessions(threadRef, {
      sessions: [tab],
      serverEpoch: "server-a",
      revision: 1,
    });
    const onOpenLink = vi.fn<DesktopPreviewBridge["onOpenLink"]>().mockReturnValue(() => {});
    using _desktop = stubGlobal("desktopBridge", { preview: { onOpenLink } });
    await using _screen = await render(
      <AppAtomRegistryProvider>
        <DesktopPreviewLinkCoordinator />
      </AppAtomRegistryProvider>,
    );
    const [receiveLink] = onOpenLink.mock.calls[0]!;
    await act(() =>
      receiveLink({
        tabId: previewRuntimeTabId(threadRef, "server-a", tab.tabId),
        url,
        background,
      }),
    );

    const surface = selectActiveRightPanelSurface(
      useRightPanelStore.getState().byThreadKey,
      threadRef,
    );
    if (expectedSurface) {
      expect(surface).toMatchObject({ ...expectedSurface, url });
      expect(mocks.openUrlInPreview).not.toHaveBeenCalled();
    } else {
      expect(surface).toBeNull();
      expect(mocks.openUrlInPreview).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ threadRef, url, background }),
      );
    }
  });
});
