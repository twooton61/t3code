import { RegistryContext } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { useGT } from "gt-react";
import { useContext, useRef, useState } from "react";

import { toastManager } from "../components/ui/toast";
import { useConnectedEnvironmentIds } from "../state/environments";
import { serverEnvironment } from "../state/server";
import { useAtomCommand } from "../state/use-atom-command";

/** Rescans skills on every connected environment so open composers show edits on disk. */
export function useRefreshSkills(): { readonly refreshing: boolean; readonly refresh: () => void } {
  const gt = useGT();
  const registry = useContext(RegistryContext);
  const connectedEnvironmentIds = useConnectedEnvironmentIds();
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const inFlight = useRef(false);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setRefreshing(true);
    const environmentIds = connectedEnvironmentIds.filter((environmentId) =>
      registry.get(serverEnvironment.refreshProviders.permissionAtom(environmentId)),
    );
    void Promise.all(
      environmentIds.map((environmentId) =>
        refreshProviders({ environmentId, input: { rescanSkills: true } }),
      ),
    ).then((results) => {
      inFlight.current = false;
      setRefreshing(false);
      const failure = results.find(
        (result) => result._tag === "Failure" && !isAtomCommandInterrupted(result),
      );
      if (failure?._tag === "Failure") {
        const error = squashAtomCommandFailure(failure);
        toastManager.add({
          type: "error",
          title: gt`Could not refresh skills`,
          ...(error instanceof Error ? { description: error.message } : {}),
        });
        return;
      }
      toastManager.add({ type: "success", title: gt`Skills refreshed` });
    });
  };

  return { refreshing, refresh };
}
