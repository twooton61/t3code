import { EnvironmentId, ProjectId, SourceControlProviderKind } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { parseRepositoryListUrl, resolveRepositoryListTarget } from "./openRepositoryListLink";

const environmentId = EnvironmentId.make("env");
const project = (id: string, owner: string, name: string) => ({
  id: ProjectId.make(id),
  environmentId,
  repositoryIdentity: {
    canonicalKey: `github.com/${owner}/${name}`,
    provider: SourceControlProviderKind.make("github"),
    displayName: `${owner}/${name}`,
    owner,
    name,
    locator: {
      source: "git-remote" as const,
      remoteName: "origin",
      remoteUrl: `https://github.com/${owner}/${name}.git`,
    },
  },
});
const context = {
  projects: [project("cremer", "Owner", "cremer"), project("other", "owner", "other")],
  selectedEnvironmentId: environmentId,
  pullRequestsInApp: true,
  issuesSupported: () => true,
};

describe("parseRepositoryListUrl", () => {
  it("reads a repository's pull request and issue lists", () => {
    expect(parseRepositoryListUrl("https://github.com/owner/repo/pulls")).toEqual({
      host: "github.com",
      repository: "owner/repo",
      kind: "pulls",
    });
    expect(parseRepositoryListUrl("https://github.com/owner/repo/issues/")?.kind).toBe("issues");
  });

  it("leaves single items and other pages alone", () => {
    expect(parseRepositoryListUrl("https://github.com/owner/repo/issues/1")).toBeNull();
    expect(parseRepositoryListUrl("https://github.com/owner/repo")).toBeNull();
    expect(parseRepositoryListUrl("file:///owner/repo/pulls")).toBeNull();
  });
});

describe("resolveRepositoryListTarget", () => {
  it("opens the project's open pull requests", () => {
    expect(resolveRepositoryListTarget("https://github.com/owner/cremer/pulls", context)).toEqual({
      to: "/pull-requests",
      search: {
        involvement: "all",
        state: "open",
        environmentId,
        projectId: ProjectId.make("cremer"),
      },
    });
  });

  it("opens the project's open issues by leaving the other projects out", () => {
    expect(resolveRepositoryListTarget("https://github.com/owner/cremer/issues", context)).toEqual({
      to: "/issues",
      search: { who: "all", status: "open", hideProjects: [[environmentId, "other"]] },
    });
  });

  it("leaves a repository no project is on, or in-app pull requests turned off, to the browser", () => {
    expect(
      resolveRepositoryListTarget("https://github.com/owner/unknown/pulls", context),
    ).toBeNull();
    expect(
      resolveRepositoryListTarget("https://github.com/owner/cremer/pulls", {
        ...context,
        pullRequestsInApp: false,
      }),
    ).toBeNull();
    expect(
      resolveRepositoryListTarget("https://github.com/owner/cremer/issues", {
        ...context,
        issuesSupported: () => false,
      }),
    ).toBeNull();
  });
});
