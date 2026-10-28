/**
 * ## Modification Guide
 * Design: existing Table/Tabs/Badge/Dialog/Button and semantic tokens only.
 * Logic: read-only settings map; history rollback uses the protected RPC.
 * Data: loadConsole reads settings/history/resolved policy, never local defaults.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, RotateCcw, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { useAdminLanguage } from "@/hooks/useAdminLanguage";
import { useLanguage } from "@/i18n/LanguageContext";
import { loadConsole, type SettingHistory } from "@/lib/monetization/settings";
import { isEditConflict } from "@/lib/monetization/conflicts";
import { supabase } from "@/integrations/supabase/client";
import { OVERVIEW_STATES, OVERVIEW_SURFACES, overviewCell } from "@/lib/monetization/overview";
import { OffersAndPricesTab } from "./components/OffersAndPricesTab";
import { EntitlementsAndLimitsTab } from "./components/EntitlementsAndLimitsTab";
import { TriggersAndCopyTab } from "./components/TriggersAndCopyTab";
import { HealthChecksTab } from "./components/HealthChecksTab";
const display = (value: unknown, language: string): string => {
  if (value && typeof value === "object" && !Array.isArray(value) && language in value)
    return String((value as Record<string, unknown>)[language]);
  return typeof value === "string" ? value : JSON.stringify(value);
};
export default function Monetization() {
  const t = useAdminLanguage();
  const { language } = useLanguage();
  const query = useQuery({
    queryKey: ["monetization-console"],
    queryFn: loadConsole,
    retry: false,
  });
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<SettingHistory | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [expectedVersion, setExpectedVersion] = useState<number | null>(null);
  const [conflicted, setConflicted] = useState(false);
  if (!t) return <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />;
  const settings = query.data?.settings ?? [];
  const index = new Map(settings.map((row) => [row.key, row]));
  const policy = query.data?.policy.policy as
    { premiumIds?: string[]; freeMaxPrefs?: number } | undefined;
  const rollback = async () => {
    if (!selected) return;
    const current = index.get(selected.key);
    if (!current || expectedVersion === null || conflicted) return;
    setBusy(true);
    const { error } = await supabase.rpc("rollback_setting", {
      p_history_id: selected.id,
      p_expected_version: expectedVersion,
      p_reason: reason,
    });
    setBusy(false);
    if (error) {
      setConflicted(isEditConflict(error));
      toast.error(isEditConflict(error) ? t.conflict : t.unavailable);
      return;
    }
    toast.success(t.restored);
    setSelected(null);
    setReason("");
    await query.refetch();
  };
  return (
    <AdminLayout title={t.title}>
      <div className="flex items-center justify-between gap-4 mb-6">
        <Tabs defaultValue="overview" className="w-full min-w-0">
          <div className="flex items-center justify-between gap-4 mb-4">
            <TabsList className="flex flex-wrap h-auto gap-1">
              <TabsTrigger value="overview">{t.overview}</TabsTrigger>
              <TabsTrigger value="offersAndPrices">{t.offersAndPrices}</TabsTrigger>
              <TabsTrigger value="entitlementsAndLimits">{t.entitlementsAndLimits}</TabsTrigger>
              <TabsTrigger value="triggersAndCopy">{t.triggersAndCopy}</TabsTrigger>
              <TabsTrigger value="healthChecks">{t.healthChecks}</TabsTrigger>
              <TabsTrigger value="history">{t.history}</TabsTrigger>
            </TabsList>
            <Button
              variant="outline"
              size="icon"
              aria-label={t.refresh}
              title={t.refresh}
              onClick={() => query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
          {query.isPending ? (
            <p role="status">{t.loading}</p>
          ) : query.isError ? (
            <p role="alert" className="text-destructive">
              {t.unavailable}
            </p>
          ) : (
            <>
              <TabsContent value="overview" className="space-y-8">
                <section className="space-y-4">
                  <h2 className="font-serif text-xl">{t.plannedMap}</h2>
                  <p className="text-sm text-muted-foreground">{t.activationPending}</p>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t.state}</TableHead>
                        {OVERVIEW_SURFACES.map((surface) => (
                          <TableHead key={surface}>{t.surfaceLabels[surface]}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {OVERVIEW_STATES.map((state) => (
                        <TableRow key={state}>
                          <TableCell className="align-top whitespace-nowrap">
                            {t.stateLabels[state]}
                          </TableCell>
                          {OVERVIEW_SURFACES.map((surface) => {
                            const cell = overviewCell(
                              state,
                              surface,
                              index.get("offers.subscription.enabled")?.value === true
                            );
                            return (
                              <TableCell key={surface} className="align-top min-w-44 max-w-64">
                                <p className="font-medium mb-2">
                                  {t.actionLabels[cell.action as keyof typeof t.actionLabels]}
                                </p>
                                {cell.keys.map((key) => (
                                  <a
                                    key={key}
                                    className="block text-primary underline font-mono text-xs break-words mb-1"
                                    href={`#${key}`}
                                  >
                                    {key}: {display(index.get(key)?.value, language)}
                                  </a>
                                ))}
                                {cell.triggers.map((trigger) => {
                                  const enabled =
                                    index.get(`triggers.${trigger}.enabled`)?.value === true;
                                  const configured = index.get(`triggers.${trigger}.offers`)?.value;
                                  const offers = Array.isArray(configured)
                                    ? configured.filter(
                                        (offer) =>
                                          index.get(`offers.${offer}.enabled`)?.value === true
                                      )
                                    : [];
                                  return (
                                    <div key={trigger} className="text-xs mt-3">
                                      <a
                                        href={`#triggers.${trigger}.enabled`}
                                        className="text-primary underline"
                                      >
                                        {t.triggerLabels[trigger]} ·{" "}
                                        {enabled ? t.enabled : t.disabled}
                                      </a>
                                      <p>
                                        {t.shownOffers}:{" "}
                                        {enabled
                                          ? offers
                                              .map(
                                                (offer) =>
                                                  t.offerLabels[offer as keyof typeof t.offerLabels]
                                              )
                                              .join(", ") || t.none
                                          : t.none}
                                      </p>
                                    </div>
                                  );
                                })}
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </section>
                <section className="space-y-4">
                  <h2 className="font-serif text-xl">{t.map}</h2>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {[t.state, t.generate, t.pdf, t.options].map((label) => (
                          <TableHead key={label}>{label}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(["free", "home_chef", "pro_host"] as const).map((tier) => {
                        const effective =
                          index.get("offers.subscription.enabled")?.value === false ? "free" : tier;
                        return (
                          <TableRow key={tier}>
                            <TableCell>{t[tier]}</TableCell>
                            <TableCell>
                              <a
                                className="text-primary underline"
                                href={`#limits.${effective}.weekly_menus`}
                              >
                                {display(
                                  index.get(`limits.${effective}.weekly_menus`)?.value,
                                  language
                                )}
                              </a>
                            </TableCell>
                            <TableCell>
                              <a
                                className="text-primary underline"
                                href={`#limits.${effective}.weekly_pdfs`}
                              >
                                {display(
                                  index.get(`limits.${effective}.weekly_pdfs`)?.value,
                                  language
                                )}
                              </a>
                            </TableCell>
                            <TableCell>
                              {effective === "free"
                                ? `${t.locked} · ${policy?.freeMaxPrefs ?? "—"}`
                                : t.unlimited}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                    <span>
                      {t.policy}: {query.data?.policy.version}
                    </span>
                    <span>
                      {t.premiumOptions}: {policy?.premiumIds?.length ?? "—"}
                    </span>
                    <span>
                      {t.preferenceCap}: {policy?.freeMaxPrefs ?? "—"}
                    </span>
                  </div>
                </section>
                <section className="space-y-4">
                  <Input
                    aria-label={t.filters}
                    placeholder={t.filters}
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                    className="max-w-sm"
                  />
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {[t.setting, t.value, t.surfaces, t.rules, t.scope, t.version].map(
                          (label) => (
                            <TableHead key={label}>{label}</TableHead>
                          )
                        )}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {settings
                        .filter((row) => row.key.includes(filter))
                        .map((row) => (
                          <TableRow key={row.key} id={row.key}>
                            <TableCell className="font-mono text-xs max-w-64 break-words">
                              {row.key}
                            </TableCell>
                            <TableCell className="min-w-40 max-w-96 break-words">
                              {display(row.value, language)}
                            </TableCell>
                            <TableCell>{row.affects.join(", ")}</TableCell>
                            <TableCell className="max-w-64 break-words text-xs text-muted-foreground">
                              {display(row.constraints, language)}
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline">
                                {row.is_public ? t.public : t.private}
                              </Badge>
                            </TableCell>
                            <TableCell>{row.version}</TableCell>
                          </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                </section>
              </TabsContent>
              <TabsContent value="offersAndPrices">
                <OffersAndPricesTab
                  settings={settings}
                  index={index}
                  language={language}
                  onRefresh={() => query.refetch()}
                />
              </TabsContent>
              <TabsContent value="entitlementsAndLimits">
                <EntitlementsAndLimitsTab
                  settings={settings}
                  index={index}
                  language={language}
                  onRefresh={() => query.refetch()}
                />
              </TabsContent>
              <TabsContent value="triggersAndCopy">
                <TriggersAndCopyTab
                  settings={settings}
                  index={index}
                  language={language}
                  onRefresh={() => query.refetch()}
                />
              </TabsContent>
              <TabsContent value="healthChecks">
                <HealthChecksTab settings={settings} onRefresh={() => query.refetch()} />
              </TabsContent>
              <TabsContent value="history">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {[t.when, t.setting, t.who, t.before, t.after, t.reason, t.rollback].map(
                        (label) => (
                          <TableHead key={label}>{label}</TableHead>
                        )
                      )}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {query.data?.history.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap">
                          {new Intl.DateTimeFormat(language, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          }).format(new Date(row.changed_at))}
                        </TableCell>
                        <TableCell className="font-mono text-xs max-w-64 break-words">
                          {row.key}
                        </TableCell>
                        <TableCell className="max-w-40 break-words text-xs">
                          {row.changed_by ?? t.actorUnknown}
                        </TableCell>
                        <TableCell className="max-w-64 break-words">
                          {display(row.old_value, language)}
                        </TableCell>
                        <TableCell className="max-w-64 break-words">
                          {display(row.new_value, language)}
                        </TableCell>
                        <TableCell className="max-w-64 break-words">{row.reason}</TableCell>
                        <TableCell>
                          {index.get(row.key)?.audit_only ? (
                            <Badge variant="outline">{t.auditOnly}</Badge>
                          ) : (
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={
                                !!(index.get(row.key)?.constraints as { read_only?: boolean })
                                  ?.read_only
                              }
                              aria-label={`${t.rollback} ${row.key}`}
                              title={t.rollback}
                              onClick={() => {
                                setSelected(row);
                                setExpectedVersion(index.get(row.key)?.version ?? null);
                                setConflicted(false);
                                setReason("");
                              }}
                            >
                              <RotateCcw className="h-4 w-4" />
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {!query.data?.history.length && (
                  <p className="py-8 text-muted-foreground">{t.emptyHistory}</p>
                )}
              </TabsContent>
            </>
          )}
        </Tabs>
      </div>
      <AlertDialog
        open={!!selected}
        onOpenChange={(open) => {
          if (!open && !busy) setSelected(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.rollbackTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.rollbackDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <p className="font-mono text-xs break-words">{selected?.key}</p>
          {conflicted && (
            <div className="space-y-3">
              <p role="alert" className="text-destructive">
                {t.conflict}
              </p>
              <Button
                variant="outline"
                disabled={query.isFetching}
                onClick={async () => {
                  const result = await query.refetch();
                  const latest = result.data?.settings.find((row) => row.key === selected?.key);
                  if (!latest || result.isError) return;
                  setExpectedVersion(latest.version);
                  setConflicted(false);
                }}
              >
                <RefreshCw className="h-4 w-4" />
                {t.reloadLatest}
              </Button>
            </div>
          )}
          <Input
            aria-label={t.rollbackReason}
            placeholder={t.rollbackReason}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>{t.cancel}</AlertDialogCancel>
            <Button
              disabled={busy || conflicted || expectedVersion === null || reason.trim().length < 3}
              onClick={rollback}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {t.confirm}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminLayout>
  );
}
