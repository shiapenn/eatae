/** ## Modification Guide: see docs/page-loading-standard.md. One reveal per page identity;
 * late secondary results stay in their reserved error slot until explicit retry. */
import { useEffect, useRef, useState } from "react";
import { PAGE_DATA_TIMEOUT_MS, BILLING_RECOVERY_TIMEOUT_MS } from "@/lib/pageData";

export interface PageResource {
  id: string;
  pending?: boolean;
  error?: boolean;
  source?: string;
  primary?: boolean;
  silent?: boolean;
}

export function usePageDataGate(identity: string, resources: PageResource[], authLoading = false) {
  const [cycle, setCycle] = useState(0);
  const active = useRef({ identity, cycle, opened: false, late: [] as string[] });
  if (active.current.identity !== identity || active.current.cycle !== cycle) {
    active.current = { identity, cycle, opened: false, late: [] };
  }
  const [deadline, setDeadline] = useState(0);
  const latest = useRef(resources);
  latest.current = resources;
  const waiting = resources.some((r) => r.pending);
  useEffect(() => {
    if (authLoading || !waiting || active.current.opened) return;
    const current = active.current;
    const primaryWaiting = latest.current.some((r) => r.primary && r.pending);
    const timer = setTimeout(
      () => {
        if (active.current !== current) return;
        current.late = latest.current.filter((r) => r.pending).map((r) => r.id);
        current.opened = true;
        setDeadline((value) => value + 1);
      },
      primaryWaiting ? BILLING_RECOVERY_TIMEOUT_MS : PAGE_DATA_TIMEOUT_MS * 2 + 500
    );
    return () => clearTimeout(timer);
  }, [identity, cycle, authLoading, waiting, deadline]);
  if (!authLoading && !waiting) active.current.opened = true;
  const unavailable = (id: string) =>
    active.current.late.includes(id) || Boolean(resources.find((r) => r.id === id)?.error);
  const failures = resources.filter((r) => !r.silent && unavailable(r.id));
  const sharedFailure =
    failures.some((r) => r.source === "page") ||
    failures.some((r) => r.source && failures.filter((f) => f.source === r.source).length > 1);
  useEffect(() => {
    for (const resource of resources) {
      if (resource.silent && resource.error)
        console.warn("Optional page notice omitted", { resource: resource.id });
    }
  }, [resources.find((r) => r.silent)?.error]);
  return {
    pending: authLoading || !active.current.opened,
    unavailable,
    sharedFailure,
    failedIds: failures.map((r) => r.id),
    retry: () => setCycle((value) => value + 1),
  };
}
