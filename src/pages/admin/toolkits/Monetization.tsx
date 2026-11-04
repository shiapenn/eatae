import { Notification } from "@/components/ui/alert";
import { EmptyState } from "@/components/EmptyState";
import { AdminToolkitSkeleton } from "@/components/skeletons/LayoutSkeletons";
/**
 * ## Modification Guide
 * Design: existing Table/Tabs/Badge/Dialog/Button and semantic tokens only.
 * Logic: read-only settings map; history rollback uses the protected RPC.
 * Data: loadConsole reads settings/history/resolved policy, never local defaults.
 */
import { useState } from "react";
import { formatDate } from "@/lib/localeFormat";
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
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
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
  if (!t) return <AdminToolkitSkeleton />;
  const settings = query.data?.settings ?? [];
  const filteredSettings = settings.filter((row) => row.key.includes(filter));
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
            <Notification variant="error">{t.unavailable}</Notification>
          ) : (
            <>
              <TabsContent value="overview" className="space-y-6">
                {/* 1. At-a-Glance Executive KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <Card className="p-4 bg-card border-border">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                      Active Offers
                    </p>
                    <div className="mt-2 space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-charcoal font-medium">À la Carte:</span>
                        <Badge
                          variant={
                            index.get("offers.menu_pass.enabled")?.value === true
                              ? "default"
                              : "secondary"
                          }
                        >
                          {index.get("offers.menu_pass.enabled")?.value === true
                            ? `$${(Number(index.get("offers.menu_pass.price_cents")?.value ?? 499) / 100).toFixed(2)}`
                            : t.disabled}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-charcoal font-medium">Subscriptions:</span>
                        <Badge
                          variant={
                            index.get("offers.subscription.enabled")?.value === true
                              ? "default"
                              : "secondary"
                          }
                        >
                          {index.get("offers.subscription.enabled")?.value === true
                            ? t.enabled
                            : t.disabled}
                        </Badge>
                      </div>
                    </div>
                  </Card>

                  <Card className="p-4 bg-card border-border">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                      Free Tier Policy
                    </p>
                    <div className="mt-2 space-y-1">
                      <p className="text-2xl font-serif text-charcoal">
                        {String(index.get("limits.free.weekly_menus")?.value ?? 5)}{" "}
                        <span className="text-xs text-muted-foreground font-sans">menus/wk</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        PDF Exports: {String(index.get("limits.free.weekly_pdfs")?.value ?? 0)}/wk •
                        Teasers active
                      </p>
                    </div>
                  </Card>

                  <Card className="p-4 bg-card border-border">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                      Paid Tier Allowances
                    </p>
                    <div className="mt-2 space-y-1 text-sm">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">{t.home_chef}:</span>
                        <span className="font-mono text-xs">
                          {String(index.get("limits.home_chef.weekly_menus")?.value ?? 20)}m /{" "}
                          {String(index.get("limits.home_chef.weekly_pdfs")?.value ?? 10)}pdf
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">{t.pro_host}:</span>
                        <span className="font-mono text-xs">
                          {String(index.get("limits.pro_host.weekly_menus")?.value ?? 50)}m /{" "}
                          {String(index.get("limits.pro_host.weekly_pdfs")?.value ?? 20)}pdf
                        </span>
                      </div>
                    </div>
                  </Card>

                  <Card className="p-4 bg-card border-border">
                    <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                      Options Policy
                    </p>
                    <div className="mt-2 space-y-1">
                      <p className="text-2xl font-serif text-charcoal">
                        v{query.data?.policy.version}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {policy?.premiumIds?.length ?? 0} premium options • Max{" "}
                        {policy?.freeMaxPrefs ?? 1} free prefs
                      </p>
                    </div>
                  </Card>
                </div>

                {/* 2. Primary Decision Matrix: Tier Entitlements */}
                <Card className="border-border">
                  <CardHeader className="pb-3">
                    <CardTitle className="text-lg font-serif">{t.map}</CardTitle>
                    <CardDescription>
                      Effective operational entitlements resolved across active subscription tiers.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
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
                            index.get("offers.subscription.enabled")?.value === false
                              ? "free"
                              : tier;
                          return (
                            <TableRow key={tier}>
                              <TableCell className="font-medium text-charcoal">{t[tier]}</TableCell>
                              <TableCell>
                                <span className="font-mono text-sm">
                                  {display(
                                    index.get(`limits.${effective}.weekly_menus`)?.value,
                                    language
                                  )}{" "}
                                  menus/wk
                                </span>
                              </TableCell>
                              <TableCell>
                                <span className="font-mono text-sm">
                                  {display(
                                    index.get(`limits.${effective}.weekly_pdfs`)?.value,
                                    language
                                  )}{" "}
                                  PDFs/wk
                                </span>
                              </TableCell>
                              <TableCell>
                                {effective === "free"
                                  ? `${t.locked} · max ${policy?.freeMaxPrefs ?? "—"} prefs`
                                  : t.unlimited}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>

                {/* 3. Deep Reference & Raw Details (Collapsible Accordion) */}
                <Accordion type="multiple" className="w-full space-y-2">
                  <AccordionItem value="launch-map" className="border rounded-lg px-4 bg-card">
                    <AccordionTrigger className="hover:no-underline py-3">
                      <div className="text-left">
                        <span className="font-medium text-sm text-charcoal">{t.plannedMap}</span>
                        <p className="text-xs text-muted-foreground font-normal mt-0.5">
                          Architectural reference: Runtime-independent resolver access matrix across
                          user states and surfaces
                        </p>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent className="pt-2 pb-4">
                      <div className="overflow-x-auto">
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
                                <TableCell className="align-top whitespace-nowrap font-medium">
                                  {t.stateLabels[state]}
                                </TableCell>
                                {OVERVIEW_SURFACES.map((surface) => {
                                  const cell = overviewCell(
                                    state,
                                    surface,
                                    index.get("offers.subscription.enabled")?.value === true
                                  );
                                  return (
                                    <TableCell
                                      key={surface}
                                      className="align-top min-w-44 max-w-64"
                                    >
                                      <p className="font-medium mb-1 text-xs">
                                        {t.actionLabels[cell.action as keyof typeof t.actionLabels]}
                                      </p>
                                      {cell.keys.map((key) => (
                                        <p
                                          key={key}
                                          className="font-mono text-xs text-muted-foreground truncate mb-0.5"
                                        >
                                          {key}: {display(index.get(key)?.value, language)}
                                        </p>
                                      ))}
                                    </TableCell>
                                  );
                                })}
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </AccordionContent>
                  </AccordionItem>

                  <AccordionItem value="raw-settings" className="border rounded-lg px-4 bg-card">
                    <AccordionTrigger className="hover:no-underline py-3">
                      <div className="text-left">
                        <span className="font-medium text-sm text-charcoal">
                          All Raw System Settings
                        </span>
                        <p className="text-xs text-muted-foreground font-normal mt-0.5">
                          Searchable inspection view of all underlying key-value pairs, scopes, and
                          schemas ({settings.length} total)
                        </p>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent className="pt-2 pb-4 space-y-4">
                      <Input
                        aria-label={t.filters}
                        placeholder={t.filters}
                        value={filter}
                        onChange={(event) => setFilter(event.target.value)}
                        className="max-w-sm"
                      />
                      <div className="overflow-x-auto">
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
                            {filteredSettings.map((row) => (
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
                            {!filteredSettings.length && (
                              <TableRow>
                                <TableCell colSpan={6}>
                                  <EmptyState>
                                    {settings.length ? t.emptyResults : t.emptySettings}
                                  </EmptyState>
                                </TableCell>
                              </TableRow>
                            )}
                          </TableBody>
                        </Table>
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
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
                          {formatDate(row.changed_at, language, "datetime")}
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
                {!query.data?.history.length && <EmptyState>{t.emptyHistory}</EmptyState>}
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
              <Notification variant="warning">{t.conflict}</Notification>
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
