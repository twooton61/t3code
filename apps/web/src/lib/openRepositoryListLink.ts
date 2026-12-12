import type { EnvironmentProject } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";

import { findProjectForRepository } from "../components/pullRequest/pullRequestList.logic";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { readProjects } from "../state/entities";
import { environmentPresentations } from "../state/presentation";
import { useClientSettings } from "../hooks/useSettings";

const LIST_PATH = /^\/([^/]+)\/([^/]+)\/(pulls|issues)\/?$/;

/** A repository's open pull request or issue list, `https://<host>/<owner>/<repo>/pulls` or `/issues`. */
export function parseRepositoryListUrl(url: string): {
  readonly host: string;
  readonly repository: string;
  readonly kind: "pulls" | "issues";
} | null {
  const parsed = URL.parse(url);
  if (parsed === null || (parsed.protocol !== "https:" && parsed.protocol !== "http:")) return null;
  const match = LIST_PATH.exec(parsed.pathname);
  if (match === null) return null;
  const [, owner, name, kind] = match;
  return {
    host: parsed.host.toLowerCase(),
    repository: `${decodeURIComponent(owner!)}/${decodeURIComponent(name!)}`,
    kind: kind as "pulls" | "issues",
  };
}

/**
 * Where a repository's list link opens in T3: its own Pull requests or Issues page, scoped to the
 * project on that repository. The list shows open items for everyone, the way the forge's list
 * does, and leaves the saved filters alone. Null leaves the link for the caller to open as an
 * ordinary link.
 */
export function resolveRepositoryListTarget<
  Project extends Pick<EnvironmentProject, "id" | "environmentId" | "repositoryIdentity">,
>(
  url: string,
  context: {
    readonly projects: ReadonlyArray<Project>;
    readonly selectedEnvironmentId: EnvironmentId;
    readonly pullRequestsInApp: boolean;
    readonly issuesSupported: (environmentId: EnvironmentId) => boolean;
  },
) {
  const link = parseRepositoryListUrl(url);
  if (link === null) return null;
  const { projects } = context;
  const project = findProjectForRepository(projects, {
    repository: link.repository,
    host: link.host,
    selectedEnvironmentId: context.selectedEnvironmentId,
  });
  if (project === undefined) return null;
  if (link.kind === "pulls") {
    if (!context.pullRequestsInApp) return null;
    return {
      to: "/pull-requests",
      search: {
        involvement: "all",
        state: "open",
        environmentId: project.environmentId,
        projectId: project.id,
      },
    } as const;
  }
  if (!context.issuesSupported(project.environmentId)) return null;
  // The Issues page scopes by the projects it leaves out.
  const hideProjects = projects
    .filter((other) => other.environmentId !== project.environmentId || other.id !== project.id)
    .map((other) => [other.environmentId, other.id] as const);
  return {
    to: "/issues",
    search: {
      who: "all",
      status: "open",
      ...(hideProjects.length === 0 ? {} : { hideProjects }),
    },
  } as const;
}

/** Opens a repository's list link in T3 when it can, and says whether it did. */
export function useOpenRepositoryListLink(): (url: string, threadRef: ScopedThreadRef) => boolean {
  const navigate = useNavigate();
  const pullRequestsInApp = useClientSettings((settings) => settings.pullRequestLinksOpenInApp);
  return (url, threadRef) => {
    const target = resolveRepositoryListTarget(url, {
      projects: readProjects(),
      selectedEnvironmentId: threadRef.environmentId,
      pullRequestsInApp,
      issuesSupported: (environmentId) =>
        appAtomRegistry.get(environmentPresentations.serverConfigsAtom).get(environmentId)
          ?.environment.capabilities.issues === true,
    });
    if (target === null) return false;
    void navigate(target);
    return true;
  };
}
