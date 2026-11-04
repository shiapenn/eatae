/**
 * Entitlements & Limits Tab (Phase 7).
 *
 * ## Modification Guide
 * Design: existing Card/Table/Dialog/Input and semantic tokens only.
 * Logic: tier limits editor (weekly menus, weekly PDFs, teaser bounds, clone caps).
 * Data: app_settings, update_setting RPC.
 */

import { useState } from "react";
import { Loader2, Edit3, Sliders } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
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
import { useAdminLanguage } from "@/hooks/useAdminLanguage";
import { supabase } from "@/integrations/supabase/client";
import { isEditConflict } from "@/lib/monetization/conflicts";
import type { Setting } from "@/lib/monetization/settings";

interface EntitlementsAndLimitsTabProps {
  settings: Setting[];
  index: Map<string, Setting>;
  language: string;
  onRefresh: () => Promise<unknown>;
}

export function EntitlementsAndLimitsTab({ index, onRefresh }: EntitlementsAndLimitsTabProps) {
  const t = useAdminLanguage();

  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [newValue, setNewValue] = useState<string>("0");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  if (!t) return null;

  const handleUpdate = async () => {
    if (!editingKey) return;
    const current = index.get(editingKey);
    if (!current) return;

    if (newValue === "" || !Number.isInteger(Number(newValue))) {
      toast.error(t.validPriceRequired);
      return;
    }
    if (reason.trim().length < 3) {
      toast.error(t.changeReasonRequired || "Reason must be at least 3 characters");
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.rpc("update_setting", {
        p_key: editingKey,
        p_new_value: Number(newValue) as never,
        p_expected_version: current.version,
        p_reason: reason.trim(),
        p_override_subscribers: false,
      });

      if (error) {
        toast.error(isEditConflict(error) ? t.conflict : error.message);
        return;
      }

      toast.success(t.saved || "Setting updated successfully");
      setEditingKey(null);
      setReason("");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const openEditor = (key: string, currentVal: number) => {
    setEditingKey(key);
    setNewValue(String(currentVal));
    setReason("");
  };

  return (
    <div className="space-y-6">
      {/* 1. Weekly Tier Limits */}
      <Card>
        <CardHeader>
          <CardTitle className="text-xl font-serif flex items-center gap-2">
            <Sliders className="w-5 h-5 text-gold" />
            {t.entitlementsAndLimits}
          </CardTitle>
          <CardDescription>
            Configures weekly menu generation allowances and vector PDF export quotas across
            subscription tiers.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.tier}</TableHead>
                <TableHead>{t.generate} (Weekly Allowance)</TableHead>
                <TableHead>{t.pdf} (Weekly Quota)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[
                {
                  tier: "free" as const,
                  label: t.free,
                  menuKey: "limits.free.weekly_menus",
                  pdfKey: "limits.free.weekly_pdfs",
                },
                {
                  tier: "home_chef" as const,
                  label: t.home_chef,
                  menuKey: "limits.home_chef.weekly_menus",
                  pdfKey: "limits.home_chef.weekly_pdfs",
                },
                {
                  tier: "pro_host" as const,
                  label: t.pro_host,
                  menuKey: "limits.pro_host.weekly_menus",
                  pdfKey: "limits.pro_host.weekly_pdfs",
                },
              ].map((row) => {
                const menus = Number(index.get(row.menuKey)?.value ?? 0);
                const pdfs = Number(index.get(row.pdfKey)?.value ?? 0);

                return (
                  <TableRow key={row.tier}>
                    <TableCell className="font-medium text-charcoal">{row.label}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm">{menus}</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => openEditor(row.menuKey, menus)}
                          title={`Edit ${row.menuKey}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm">{pdfs}</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => openEditor(row.pdfKey, pdfs)}
                          title={`Edit ${row.pdfKey}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* 2. Teaser Bounds & Rate Limits */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Teaser Bounds */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-serif">Recipe Teaser Bounds</CardTitle>
            <CardDescription>
              Controls server-truncated recipe preview content for unentitled cooks.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {[
              {
                key: "teaser.ingredient_count",
                label: "Max Visible Ingredients",
                desc: "Number of ingredients shown in teaser preview",
              },
              {
                key: "teaser.step_count",
                label: "Max Visible Steps",
                desc: "Number of instruction steps shown in teaser preview",
              },
            ].map((item) => {
              const val = Number(index.get(item.key)?.value ?? 0);
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between p-3 border rounded-lg bg-card"
                >
                  <div>
                    <p className="text-sm font-medium text-charcoal">{item.label}</p>
                    <p className="text-xs text-muted-foreground">{item.desc}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-medium">{val}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => openEditor(item.key, val)}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Sharing & Expiry Limits */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg font-serif">Protection & Rate Limits</CardTitle>
            <CardDescription>
              Abuse thresholds for public sharing and generation request lifecycle.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {[
              {
                key: "share.clone_rate_limit",
                label: "Clone Rate Limit",
                desc: "Max shared menu clones allowed per 10 minutes",
              },
              {
                key: "share.clone_daily_cap",
                label: "Clone Daily Cap",
                desc: "Max shared menu clones allowed per 24 hours",
              },
              {
                key: "generation.request_pending_expiry_minutes",
                label: "Pending Expiry",
                desc: "Minutes before an unfulfilled generation claim expires",
              },
            ].map((item) => {
              const val = Number(index.get(item.key)?.value ?? 0);
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between p-3 border rounded-lg bg-card"
                >
                  <div>
                    <p className="text-sm font-medium text-charcoal">{item.label}</p>
                    <p className="text-xs text-muted-foreground">{item.desc}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-medium">{val}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => openEditor(item.key, val)}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* Edit Limit Dialog */}
      <Dialog
        open={!!editingKey}
        onOpenChange={(open) => {
          if (!open && !busy) setEditingKey(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.editLimit || "Edit Quota / Limit"}</DialogTitle>
            <DialogDescription className="font-mono text-xs">{editingKey}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Numeric Value</Label>
              <Input
                type="number"
                min="0"
                max="1000000"
                value={newValue}
                inputMode="numeric"
                onChange={(e) => setNewValue(e.target.value.replace(/\D/g, ""))}
              />
            </div>

            <div className="space-y-1.5">
              <Label>{t.changeReason}</Label>
              <Input
                placeholder="Reason for change (min 3 chars)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setEditingKey(null)}>
              {t.cancel}
            </Button>
            <Button disabled={busy || reason.trim().length < 3} onClick={handleUpdate}>
              {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {t.saveChanges || "Save changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
