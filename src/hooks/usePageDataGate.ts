/** ## Modification Guide: see docs/page-loading-standard.md. One reveal per page identity;
 * late secondary results stay in their reserved error slot until explicit retry. */
import { useEffect, useRef, useState } from "react";
import { PAGE_DATA_TIMEOUT_MS } from "@/lib/pageData";

export interface PageResource {
  id: string;
  pending?: boolean;
  error?: boolean;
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
    const timer = setTimeout(() => {
      if (active.current !== current) return;
      current.late = latest.current.filter((r) => r.pending).map((r) => r.id);
      current.opened = true;
      setDeadline((value) => value + 1);
    }, PAGE_DATA_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [identity, cycle, authLoading, waiting, deadline]);
  if (!authLoading && !waiting) active.current.opened = true;
  return {
    pending: authLoading || !active.current.opened,
    unavailable: (id: string) =>
      active.current.late.includes(id) || Boolean(resources.find((r) => r.id === id)?.error),
    retry: () => setCycle((value) => value + 1),
  };
}
