/**
 * Premium Options Toolkit (Phase 7).
 *
 * ## Modification Guide
 * Design: existing Table/Tabs/Badge/Dialog/Button and semantic tokens only.
 * Logic: manages method/preference catalog, status, policy versioning, and rollback.
 * Data: option_catalog, option_policy_versions, option_policy_current, app_settings.
 */

import { useState } from "react";
import { AdminToolkitSkeleton } from "@/components/skeletons/LayoutSkeletons";
import { EmptyState } from "@/components/EmptyState";
import { formatDate } from "@/lib/localeFormat";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, RotateCcw, Loader2, Edit3 } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAdminLanguage } from "@/hooks/useAdminLanguage";
import { useLanguage } from "@/i18n/LanguageContext";
import { supabase } from "@/integrations/supabase/client";

interface OptionRow {
  option_id: string;
  kind: string;
  tier_required: string;
  status: string;
  sort_order: number;
  notes: string;
  updated_at: string;
}

interface PolicyVersionRow {
  version: number;
  policy: {
    premiumIds?: string[];
    freeMaxPrefs?: number;
    retiredIds?: string[];
  };
  reason: string;
  rolled_back_from: number | null;
  created_at: string;
  created_by: string | null;
}

async function loadOptionsData() {
  const [catalogRes, versionsRes, policyRes, settingsRes] = await Promise.all([
    supabase.from("option_catalog").select("*").order("kind").order("option_id"),
    supabase.from("option_policy_versions").select("*").order("version", { ascending: false }),
    supabase.from("option_policy_current").select("*").single(),
    supabase.from("app_settings").select("*").eq("key", "options.free_max_preferences").single(),
  ]);

  if (catalogRes.error) throw catalogRes.error;
  if (versionsRes.error) throw versionsRes.error;
  if (policyRes.error) throw policyRes.error;

  return {
    catalog: (catalogRes.data ?? []) as OptionRow[],
    versions: (versionsRes.data ?? []) as PolicyVersionRow[],
    currentPolicy: policyRes.data as { version: number; policy: Record<string, unknown> },
    capSetting: settingsRes.data,
  };
}

export default function OptionsToolkit() {
  const t = useAdminLanguage();
  const { language } = useLanguage();
  const [filter, setFilter] = useState("");
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [editingOption, setEditingOption] = useState<OptionRow | null>(null);
  const [editTier, setEditTier] = useState<string>("free");
  const [editStatus, setEditStatus] = useState<string>("active");
  const [editReason, setEditReason] = useState<string>("");
  const [saving, setSaving] = useState(false);

  // Rollback state
  const [rollbackTarget, setRollbackTarget] = useState<PolicyVersionRow | null>(null);
  const [rollbackReason, setRollbackReason] = useState<string>("");
  const [rollingBack, setRollingBack] = useState(false);

  // Free cap editing
  const [editingCap, setEditingCap] = useState(false);
  const [newCap, setNewCap] = useState<string>("3");
  const [capReason, setCapReason] = useState<string>("");

  const query = useQuery({
    queryKey: ["admin-options-toolkit"],
    queryFn: loadOptionsData,
    retry: false,
  });

  if (!t) return <AdminToolkitSkeleton />;

  const catalog = query.data?.catalog ?? [];
  const versions = query.data?.versions ?? [];
  const currentVersion = query.data?.currentPolicy?.version ?? 0;
  const cap = (query.data?.capSetting?.value as number) ?? 3;

  const filteredCatalog = catalog.filter((row) => {
    const matchesText =
      row.option_id.toLowerCase().includes(filter.toLowerCase()) ||
      row.notes?.toLowerCase().includes(filter.toLowerCase());
    const matchesKind = kindFilter === "all" || row.kind === kindFilter;
    return matchesText && matchesKind;
  });

  const handleSaveOption = async () => {
    if (!editingOption || editReason.trim().length < 3) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc("update_option", {
        p_option_id: editingOption.option_id,
        p_tier: editTier,
        p_status: editStatus,
        p_expected_version: currentVersion,
        p_reason: editReason.trim(),
      });

      if (error) {
        toast.error(error.message || t.unavailable);
      } else {
        toast.success(t.saveChanges);
        setEditingOption(null);
        setEditReason("");
        await query.refetch();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.unavailable);
    } finally {
      setSaving(false);
    }
  };

  const handleRollback = async () => {
    if (!rollbackTarget || rollbackReason.trim().length < 3) return;
    setRollingBack(true);
    try {
      const { error } = await supabase.rpc("rollback_option_policy", {
        p_version: rollbackTarget.version,
        p_expected_version: currentVersion,
        p_reason: rollbackReason.trim(),
      });

      if (error) {
        toast.error(error.message || t.unavailable);
      } else {
        toast.success(t.restored);
        setRollbackTarget(null);
        setRollbackReason("");
        await query.refetch();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.unavailable);
    } finally {
      setRollingBack(false);
    }
  };

  const handleSaveCap = async () => {
    if (!query.data?.capSetting || capReason.trim().length < 3 || newCap === "") return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc("update_setting", {
        p_key: "options.free_max_preferences",
        p_new_value: Number(newCap),
        p_expected_version: query.data.capSetting.version,
        p_reason: capReason.trim(),
      });

      if (error) {
        toast.error(error.message || t.unavailable);
      } else {
        toast.success(t.saveChanges);
        setEditingCap(false);
        setCapReason("");
        await query.refetch();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.unavailable);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout title={t.optionsToolkit}>
      <div className="space-y-6 max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Badge variant="outline" className="text-sm px-3 py-1">
              {t.policyVersion}: {currentVersion}
            </Badge>
            <Badge variant="secondary" className="text-sm px-3 py-1">
              {t.preferenceCap}: {cap}
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setNewCap(String(cap));
                setCapReason("");
                setEditingCap(true);
              }}
            >
              <Edit3 className="h-3.5 w-3.5 mr-1" />
              {t.editSetting}
            </Button>
          </div>
          <Button
            variant="outline"
            size="icon"
            aria-label={t.refresh}
            onClick={() => query.refetch()}
            disabled={query.isFetching}
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>

        <Tabs defaultValue="catalog" className="w-full">
          <TabsList className="mb-4">
            <TabsTrigger value="catalog">{t.options}</TabsTrigger>
            <TabsTrigger value="history">{t.history}</TabsTrigger>
          </TabsList>

          <TabsContent value="catalog" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 max-w-sm flex-1">
                <Input
                  placeholder={t.search}
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  className="w-full"
                />
              </div>
              <div className="flex items-center gap-2">
                <Select value={kindFilter} onValueChange={setKindFilter}>
                  <SelectTrigger className="w-36">
                    <SelectValue placeholder={t.type} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t.all}</SelectItem>
                    <SelectItem value="method">{t.method}</SelectItem>
                    <SelectItem value="preference">{t.preference}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="rounded-md border border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t.setting}</TableHead>
                    <TableHead>{t.type}</TableHead>
                    <TableHead>{t.tierRequired}</TableHead>
                    <TableHead>{t.status}</TableHead>
                    <TableHead>{t.notes}</TableHead>
                    <TableHead className="text-right">{t.actionLabels.available}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!query.isPending && !query.isError && !filteredCatalog.length && (
                    <TableRow>
                      <TableCell colSpan={6}>
                        <EmptyState>{catalog.length ? t.emptyResults : t.emptyOptions}</EmptyState>
                      </TableCell>
                    </TableRow>
                  )}
                  {filteredCatalog.map((row) => (
                    <TableRow key={row.option_id}>
                      <TableCell className="font-mono text-xs font-semibold">
                        {row.option_id}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {row.kind === "method" ? t.method : t.preference}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={row.tier_required === "subscription" ? "default" : "secondary"}
                        >
                          {row.tier_required === "subscription" ? t.subscription : t.free}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            row.status === "active"
                              ? "outline"
                              : row.status === "hidden"
                                ? "secondary"
                                : "destructive"
                          }
                        >
                          {row.status === "active"
                            ? t.active
                            : row.status === "hidden"
                              ? t.hidden
                              : t.retired}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-xs truncate">
                        {row.notes || "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingOption(row);
                            setEditTier(row.tier_required);
                            setEditStatus(row.status);
                            setEditReason("");
                          }}
                        >
                          <Edit3 className="h-3.5 w-3.5 mr-1" />
                          {t.editSetting}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </TabsContent>

          <TabsContent value="history" className="space-y-4">
            <div className="rounded-md border border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t.version}</TableHead>
                    <TableHead>{t.date}</TableHead>
                    <TableHead>{t.who}</TableHead>
                    <TableHead>{t.premiumOptions}</TableHead>
                    <TableHead>{t.preferenceCap}</TableHead>
                    <TableHead>{t.reason}</TableHead>
                    <TableHead className="text-right">{t.rollback}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!query.isPending && !query.isError && !versions.length && (
                    <TableRow>
                      <TableCell colSpan={7}>
                        <EmptyState>{t.emptyPolicyHistory}</EmptyState>
                      </TableCell>
                    </TableRow>
                  )}
                  {versions.map((ver) => (
                    <TableRow key={ver.version}>
                      <TableCell className="font-mono font-bold">
                        v{ver.version}
                        {ver.version === currentVersion && (
                          <Badge variant="secondary" className="ml-2 text-xs">
                            Current
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        {formatDate(ver.created_at, language, "datetime")}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground truncate max-w-xs">
                        {ver.created_by ?? t.actorUnknown}
                      </TableCell>
                      <TableCell className="text-xs">
                        {ver.policy?.premiumIds?.length ?? 0}
                      </TableCell>
                      <TableCell className="text-xs">{ver.policy?.freeMaxPrefs ?? "—"}</TableCell>
                      <TableCell className="text-xs max-w-sm truncate">{ver.reason}</TableCell>
                      <TableCell className="text-right">
                        {ver.version !== currentVersion && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title={t.rollbackPolicy}
                            onClick={() => {
                              setRollbackTarget(ver);
                              setRollbackReason("");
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
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* Edit Option Dialog */}
      <Dialog open={!!editingOption} onOpenChange={(open) => !open && setEditingOption(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.editSetting}</DialogTitle>
            <DialogDescription className="font-mono text-xs">
              {editingOption?.option_id}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>{t.tierRequired}</Label>
              <Select value={editTier} onValueChange={setEditTier}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="free">{t.free}</SelectItem>
                  <SelectItem value="subscription">{t.subscription}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>{t.status}</Label>
              <Select value={editStatus} onValueChange={setEditStatus}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">{t.active}</SelectItem>
                  <SelectItem value="hidden">{t.hidden}</SelectItem>
                  <SelectItem value="retired">{t.retired}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>{t.reason}</Label>
              <Input
                placeholder={t.rollbackReason}
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingOption(null)} disabled={saving}>
              {t.cancel}
            </Button>
            <Button
              onClick={handleSaveOption}
              disabled={saving || editReason.trim().length < 3}
              className="bg-primary text-primary-foreground"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              {t.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Cap Dialog */}
      <Dialog open={editingCap} onOpenChange={setEditingCap}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.editSetting}</DialogTitle>
            <DialogDescription>options.free_max_preferences</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>{t.preferenceCap}</Label>
              <Input
                type="number"
                min={0}
                max={100}
                value={newCap}
                inputMode="numeric"
                onChange={(e) => setNewCap(e.target.value.replace(/\D/g, ""))}
              />
            </div>

            <div className="space-y-2">
              <Label>{t.reason}</Label>
              <Input
                placeholder={t.rollbackReason}
                value={capReason}
                onChange={(e) => setCapReason(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingCap(false)} disabled={saving}>
              {t.cancel}
            </Button>
            <Button
              onClick={handleSaveCap}
              disabled={saving || capReason.trim().length < 3}
              className="bg-primary text-primary-foreground"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              {t.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rollback Confirmation Dialog */}
      <AlertDialog
        open={!!rollbackTarget}
        onOpenChange={(open) => !open && setRollbackTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.policyRollbackTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.policyRollbackDesc}</AlertDialogDescription>
          </AlertDialogHeader>
          <p className="font-mono text-sm font-semibold">
            Target Version: v{rollbackTarget?.version}
          </p>
          <div className="space-y-2">
            <Label>{t.reason}</Label>
            <Input
              placeholder={t.rollbackReason}
              value={rollbackReason}
              onChange={(e) => setRollbackReason(e.target.value)}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={rollingBack}>{t.cancel}</AlertDialogCancel>
            <Button
              disabled={rollingBack || rollbackReason.trim().length < 3}
              onClick={handleRollback}
              variant="destructive"
            >
              {rollingBack && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
              {t.rollback}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminLayout>
  );
}
