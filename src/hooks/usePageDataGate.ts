/** ## Modification Guide: see docs/page-loading-standard.md. One reveal per page identity;
 * late secondary results stay in their reserved error slot until explicit retry. */
import { useEffect, useState } from "react";
import { PAGE_DATA_TIMEOUT_MS } from "@/lib/pageData";

export interface PageResource {
  id: string;
  pending?: boolean;
  error?: boolean;
}

export function usePageDataGate(identity: string, resources: PageResource[], authLoading = false) {
  const [cycle, setCycle] = useState(0);
  const [deadline, setDeadline] = useState<string | null>(null);
  const [late, setLate] = useState<{ key: string; ids: string[] } | null>(null);
  const key = `${identity}:${cycle}`;
  const waiting = resources.some((r) => r.pending);
  useEffect(() => {
    if (authLoading || !waiting) return;
    const timer = setTimeout(() => setDeadline(key), PAGE_DATA_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [key, authLoading, waiting]);
  const expired = deadline === key;
  const lateIds = late?.key === key ? late.ids : [];
  const pendingIds = resources.filter((r) => r.pending).map((r) => r.id);
  useEffect(() => {
    if (expired && late?.key !== key) setLate({ key, ids: pendingIds });
  }, [expired, key, late?.key, pendingIds.join("|")]);
  const blocked = (id: string) =>
    lateIds.includes(id) || (expired && late?.key !== key && pendingIds.includes(id));
  return {
    pending: authLoading || (waiting && !expired && late?.key !== key),
    unavailable: (id: string) => blocked(id) || Boolean(resources.find((r) => r.id === id)?.error),
    retry: () => setCycle((value) => value + 1),
  };
}
