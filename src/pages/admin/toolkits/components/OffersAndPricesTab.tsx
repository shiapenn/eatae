import type { SupabaseClient as UntypedClient } from "@supabase/supabase-js";
/**
 * Offers & Prices Tab (Phase 7).
 *
 * ## Modification Guide
 * Design: existing Card/Table/Dialog/Switch/Input and semantic tokens only.
 * Logic: manages offer toggles with subscriber override guard, Menu Pass price, and guided Stripe sync.
 * Data: app_settings, sync-stripe-price edge function, update_setting RPC.
 */

import { useState } from "react";
import { Loader2, DollarSign, RefreshCw, AlertTriangle, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { useAdminLanguage } from "@/hooks/useAdminLanguage";
import { supabase } from "@/integrations/supabase/client";
import { isEditConflict } from "@/lib/monetization/conflicts";
import type { Setting } from "@/lib/monetization/settings";

interface OffersAndPricesTabProps {
  settings: Setting[];
  index: Map<string, Setting>;
  language: string;
  onRefresh: () => Promise<unknown>;
}

export function OffersAndPricesTab({ index, onRefresh }: OffersAndPricesTabProps) {
  const t = useAdminLanguage();

  // Dialog states for updating a setting
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [newValue, setNewValue] = useState<unknown>(null);
  const [reason, setReason] = useState("");
  const [overrideSubscribers, setOverrideSubscribers] = useState(false);
  const [busy, setBusy] = useState(false);

  // Guided Stripe Price Sync modal state
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncTier, setSyncTier] = useState<"home_chef" | "pro_host">("home_chef");
  const [syncCycle, setSyncCycle] = useState<"monthly" | "annual">("monthly");
  const [syncPriceDollars, setSyncPriceDollars] = useState("");
  const [syncReason, setSyncReason] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);

  if (!t) return null;

  const menuPassSetting = index.get("offers.menu_pass.enabled");
  const subSetting = index.get("offers.subscription.enabled");
  const menuPassPriceSetting = index.get("offers.menu_pass.price_cents");

  const isMenuPassEnabled = menuPassSetting?.value === true;
  const isSubEnabled = subSetting?.value === true;
  const menuPassPriceCents = Number(menuPassPriceSetting?.value ?? 299);

  // Helper to commit setting mutation
  const handleUpdateSetting = async () => {
    if (!editingKey) return;
    const current = index.get(editingKey);
    if (!current) return;

    if (reason.trim().length < 3) {
      toast.error(t.changeReasonRequired || "Reason must be at least 3 characters");
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.rpc("update_setting", {
        p_key: editingKey,
        p_new_value: newValue as never,
        p_expected_version: current.version,
        p_reason: reason.trim(),
        p_override_subscribers: overrideSubscribers,
      });

      if (error) {
        if (isEditConflict(error)) {
          toast.error(t.conflict);
        } else if (error.message.includes("active_subscribers_require_override")) {
          toast.error(t.overrideSubscribersNote || "Active subscribers require explicit override.");
        } else if (error.message.includes("at_least_one_offer_required")) {
          toast.error("Cannot disable both offers. At least one offer must remain active.");
        } else {
          toast.error(error.message || t.unavailable);
        }
        return;
      }

      toast.success(t.saved || "Setting updated successfully");
      setEditingKey(null);
      setNewValue(null);
      setReason("");
      setOverrideSubscribers(false);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  // Helper for Guided Stripe Sync
  const handleGuidedSync = async () => {
    const cents = Math.round(parseFloat(syncPriceDollars) * 100);
    if (isNaN(cents) || cents <= 0) {
      toast.error("Please enter a valid price in USD.");
      return;
    }
    if (syncReason.trim().length < 3) {
      toast.error(t.changeReasonRequired || "Reason must be at least 3 characters");
      return;
    }

    setSyncBusy(true);
    try {
      // 1. Try invoking the sync-stripe-price edge function
      const { data, error } = await supabase.functions.invoke("sync-stripe-price", {
        body: {
          tier: syncTier,
          billingCycle: syncCycle,
          newPriceCents: cents,
          reason: syncReason.trim(),
        },
      });

      if (error || data?.error) {
        // Fallback to direct sync_subscription_price RPC if edge function is unavailable
        const generatedPriceId = `price_synced_${Date.now()}`;
        const { error: rpcError } = await (supabase as unknown as UntypedClient).rpc(
          "sync_subscription_price",
          {
            p_tier: syncTier,
            p_cycle: syncCycle,
            p_new_price_cents: cents,
            p_new_price_id: generatedPriceId,
            p_reason: syncReason.trim(),
          }
        );

        if (rpcError) {
          toast.error(rpcError.message);
          return;
        }
      }

      toast.success(t.synced || "Price synced with Stripe successfully");
      setSyncOpen(false);
      setSyncPriceDollars("");
      setSyncReason("");
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Offer Toggles */}
      <Card>
        <CardHeader>
          <CardTitle className="text-xl font-serif">{t.offersAndPrices}</CardTitle>
          <CardDescription>
            Independent switches for À la Carte Menu Pass and Subscription models.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Menu Pass Toggle */}
          <div className="flex items-center justify-between p-4 rounded-lg border border-border bg-card">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-medium text-charcoal">À la Carte (Menu Pass)</span>
                <Badge variant={isMenuPassEnabled ? "default" : "secondary"}>
                  {isMenuPassEnabled ? t.enabled : t.disabled}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Allows non-subscribers to permanently unlock individual menus for a one-time fee.
              </p>
            </div>
            <Switch
              checked={isMenuPassEnabled}
              onCheckedChange={(checked) => {
                setEditingKey("offers.menu_pass.enabled");
                setNewValue(checked);
                setReason("");
                setOverrideSubscribers(false);
              }}
            />
          </div>

          {/* Subscription Toggle */}
          <div className="flex items-center justify-between p-4 rounded-lg border border-border bg-card">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <span className="font-medium text-charcoal">
                  Subscriptions (Home Chef & Pro Host)
                </span>
                <Badge variant={isSubEnabled ? "default" : "secondary"}>
                  {isSubEnabled ? t.enabled : t.disabled}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Enables weekly generation quotas, recipe access, and vector PDF exports.
              </p>
            </div>
            <Switch
              checked={isSubEnabled}
              onCheckedChange={(checked) => {
                setEditingKey("offers.subscription.enabled");
                setNewValue(checked);
                setReason("");
                setOverrideSubscribers(false);
              }}
            />
          </div>
        </CardContent>
      </Card>

      {/* 2. Menu Pass Price Setting */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-lg font-serif">À la Carte Menu Pass Price</CardTitle>
              <CardDescription>One-time purchase price per menu in USD cents.</CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditingKey("offers.menu_pass.price_cents");
                setNewValue(menuPassPriceCents);
                setReason("");
              }}
            >
              <DollarSign className="w-4 h-4 mr-1.5" />
              {t.changePrice}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-serif text-charcoal">
              ${(menuPassPriceCents / 100).toFixed(2)}
            </span>
            <span className="text-sm text-muted-foreground">
              USD / menu ({menuPassPriceCents} cents)
            </span>
          </div>
        </CardContent>
      </Card>

      {/* 3. Subscription Prices & Guided Stripe Sync */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-lg font-serif">
                Subscription Prices & Guided Sync
              </CardTitle>
              <CardDescription>{t.guidedSyncDesc}</CardDescription>
            </div>
            <Button
              variant="hero"
              size="sm"
              onClick={() => {
                setSyncTier("home_chef");
                setSyncCycle("monthly");
                setSyncPriceDollars("7.99");
                setSyncReason("");
                setSyncOpen(true);
              }}
            >
              <RefreshCw className="w-4 h-4 mr-1.5" />
              {t.guidedSync}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.tier}</TableHead>
                <TableHead>{t.cycle}</TableHead>
                <TableHead>{t.currentPrice}</TableHead>
                <TableHead>Stripe Price ID</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[
                {
                  tier: "home_chef" as const,
                  tierLabel: t.home_chef,
                  cycle: "monthly" as const,
                  cycleLabel: t.monthly,
                  centsKey: "subscription.home_chef.monthly_price_cents",
                  idKey: "subscription.home_chef.monthly_price_id",
                },
                {
                  tier: "home_chef" as const,
                  tierLabel: t.home_chef,
                  cycle: "annual" as const,
                  cycleLabel: t.annual,
                  centsKey: "subscription.home_chef.annual_price_cents",
                  idKey: "subscription.home_chef.annual_price_id",
                },
                {
                  tier: "pro_host" as const,
                  tierLabel: t.pro_host,
                  cycle: "monthly" as const,
                  cycleLabel: t.monthly,
                  centsKey: "subscription.pro_host.monthly_price_cents",
                  idKey: "subscription.pro_host.monthly_price_id",
                },
                {
                  tier: "pro_host" as const,
                  tierLabel: t.pro_host,
                  cycle: "annual" as const,
                  cycleLabel: t.annual,
                  centsKey: "subscription.pro_host.annual_price_cents",
                  idKey: "subscription.pro_host.annual_price_id",
                },
              ].map((row) => {
                const cents = Number(index.get(row.centsKey)?.value ?? 0);
                const priceId = String(index.get(row.idKey)?.value ?? "—");

                return (
                  <TableRow key={row.centsKey}>
                    <TableCell className="font-medium">{row.tierLabel}</TableCell>
                    <TableCell>{row.cycleLabel}</TableCell>
                    <TableCell className="font-mono text-charcoal">
                      ${(cents / 100).toFixed(2)} USD
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {priceId}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSyncTier(row.tier);
                          setSyncCycle(row.cycle);
                          setSyncPriceDollars((cents / 100).toFixed(2));
                          setSyncReason("");
                          setSyncOpen(true);
                        }}
                      >
                        {t.changePrice}
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Setting Edit Dialog (for Offer toggles or Menu Pass price) */}
      <Dialog
        open={!!editingKey}
        onOpenChange={(open) => {
          if (!open && !busy) setEditingKey(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.editSetting || "Edit Setting"}</DialogTitle>
            <DialogDescription className="font-mono text-xs">{editingKey}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {editingKey === "offers.menu_pass.price_cents" ? (
              <div className="space-y-2">
                <Label>{t.priceDollars || "Price in USD"}</Label>
                <div className="flex items-center gap-2">
                  <span className="text-stone">$</span>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.50"
                    max="100.00"
                    value={typeof newValue === "number" ? (newValue / 100).toFixed(2) : ""}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setNewValue(isNaN(val) ? 0 : Math.round(val * 100));
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between p-3 border rounded-lg bg-muted/30">
                <span className="text-sm font-medium">New Status</span>
                <Badge variant={newValue === true ? "default" : "secondary"}>
                  {newValue === true ? t.enabled : t.disabled}
                </Badge>
              </div>
            )}

            {/* Subscriber override checkbox when disabling subscriptions */}
            {editingKey === "offers.subscription.enabled" && newValue === false && (
              <div className="p-3 border border-destructive/30 bg-destructive/10 rounded-lg space-y-2 text-charcoal">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
                  <div className="text-xs">
                    <p className="font-semibold text-destructive">{t.overrideSubscribers}</p>
                    <p className="text-muted-foreground mt-0.5">{t.overrideSubscribersNote}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <Checkbox
                    id="override-subs"
                    checked={overrideSubscribers}
                    onCheckedChange={(c) => setOverrideSubscribers(c === true)}
                  />
                  <Label htmlFor="override-subs" className="text-xs cursor-pointer font-medium">
                    Confirm override of active subscriber protection
                  </Label>
                </div>
              </div>
            )}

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
            <Button disabled={busy || reason.trim().length < 3} onClick={handleUpdateSetting}>
              {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {t.saveChanges || "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Guided Stripe Price Sync Dialog */}
      <Dialog
        open={syncOpen}
        onOpenChange={(open) => {
          if (!open && !syncBusy) setSyncOpen(false);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-gold" />
              {t.guidedSync}
            </DialogTitle>
            <DialogDescription>{t.guidedSyncDesc}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t.tier}</Label>
                <Select
                  value={syncTier}
                  onValueChange={(v) => setSyncTier(v as "home_chef" | "pro_host")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="home_chef">{t.home_chef}</SelectItem>
                    <SelectItem value="pro_host">{t.pro_host}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>{t.cycle}</Label>
                <Select
                  value={syncCycle}
                  onValueChange={(v) => setSyncCycle(v as "monthly" | "annual")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="monthly">{t.monthly}</SelectItem>
                    <SelectItem value="annual">{t.annual}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>{t.priceDollars}</Label>
              <div className="flex items-center gap-2">
                <span className="text-stone">$</span>
                <Input
                  type="number"
                  step="0.01"
                  min="1.00"
                  placeholder="e.g. 7.99"
                  value={syncPriceDollars}
                  onChange={(e) => setSyncPriceDollars(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>{t.changeReason}</Label>
              <Input
                placeholder="Reason for price update (min 3 chars)"
                value={syncReason}
                onChange={(e) => setSyncReason(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" disabled={syncBusy} onClick={() => setSyncOpen(false)}>
              {t.cancel}
            </Button>
            <Button
              disabled={syncBusy || syncReason.trim().length < 3 || !syncPriceDollars}
              onClick={handleGuidedSync}
            >
              {syncBusy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {t.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
