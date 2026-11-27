import { Notification } from "@/components/ui/alert";
/**
 * Offers & Prices Tab (Phase 7).
 *
 * ## Modification Guide
 * Design: existing Card/Table/Dialog/Switch/Input and semantic tokens only.
 * Logic: manages offer toggles with subscriber override guard, Menu Pass price, and guided Stripe sync.
 * Data: app_settings, sync-stripe-price edge function, update_setting RPC.
 */

import { useCallback, useEffect, useState } from "react";
import { Loader2, DollarSign, RefreshCw, ShieldCheck } from "lucide-react";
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
import { PADDLE_LIVEMODE } from "@/config/paddle";
import { useAdminLanguage } from "@/hooks/useAdminLanguage";
import { supabase } from "@/integrations/supabase/client";
import { isEditConflict } from "@/lib/monetization/conflicts";
import type { Setting } from "@/lib/monetization/settings";

interface CatalogPriceListRow {
  product_key: "menu_pass" | "subscription.home_chef" | "subscription.pro_host";
  cycle: "one_time" | "monthly" | "annual";
  currency: string;
  amount_cents: number;
  provider_price_id: string;
  active: boolean;
  updated_at: string;
}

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

  // Catalog Price Registration modal state
  const [syncOpen, setSyncOpen] = useState(false);
  const [syncProduct, setSyncProduct] = useState<
    "menu_pass" | "subscription.home_chef" | "subscription.pro_host"
  >("subscription.home_chef");
  const [syncCycle, setSyncCycle] = useState<"one_time" | "monthly" | "annual">("monthly");
  const [syncPriceDollars, setSyncPriceDollars] = useState("");
  const [syncPriceId, setSyncPriceId] = useState("");
  const [syncReason, setSyncReason] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);

  // Catalog Provider + Environment selector (defaults to Paddle + active client environment: sandbox)
  const [catalogProvider, setCatalogProvider] = useState<"paddle" | "stripe">("paddle");
  const [catalogEnvironment, setCatalogEnvironment] = useState<"sandbox" | "live">(
    PADDLE_LIVEMODE ? "live" : "sandbox"
  );
  const catalogLivemode = catalogEnvironment === "live";

  // Neutral catalog_prices rows read via sync-catalog list action
  const [catalogRows, setCatalogRows] = useState<CatalogPriceListRow[]>([]);

  const loadCatalogPrices = useCallback(async () => {
    try {
      const { data, error } = await supabase.functions.invoke("sync-catalog", {
        body: {
          action: "list",
          provider: catalogProvider,
          livemode: catalogLivemode,
        },
      });
      if (!error && Array.isArray(data?.rows)) {
        setCatalogRows(data.rows as CatalogPriceListRow[]);
      }
    } catch {
      // Keep existing catalog rows on transient read failure
    }
  }, [catalogProvider, catalogLivemode]);

  useEffect(() => {
    void loadCatalogPrices();
  }, [loadCatalogPrices]);

  if (!t) return null;

  const menuPassSetting = index.get("offers.menu_pass.enabled");
  const subSetting = index.get("offers.subscription.enabled");

  const isMenuPassEnabled = menuPassSetting?.value === true;
  const isSubEnabled = subSetting?.value === true;
  const activeMenuPassRow = catalogRows.find(
    (r) => r.product_key === "menu_pass" && r.cycle === "one_time" && r.active
  );
  const menuPassPriceCents = activeMenuPassRow?.amount_cents ?? 0;
  const menuPassCurrency = activeMenuPassRow?.currency ?? "USD";
  const menuPassPriceId = activeMenuPassRow?.provider_price_id ?? "—";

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
          toast.error(t.oneOfferRequired);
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

  // Helper for registering a catalog price via sync-catalog
  const handleGuidedSync = async () => {
    const cents = Math.round(parseFloat(syncPriceDollars) * 100);
    if (isNaN(cents) || cents <= 0) {
      toast.error(t.validPriceRequired);
      return;
    }
    if (syncReason.trim().length < 3) {
      toast.error(t.changeReasonRequired || "Reason must be at least 3 characters");
      return;
    }
    if (!syncPriceId.trim()) {
      toast.error(t.validPriceRequired);
      return;
    }

    const effectiveCycle = syncProduct === "menu_pass" ? "one_time" : syncCycle;
    setSyncBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("sync-catalog", {
        body: {
          provider: catalogProvider,
          livemode: catalogLivemode,
          entries: [
            {
              product_key: syncProduct,
              cycle: effectiveCycle,
              currency: "USD",
              amount_cents: cents,
              provider_price_id: syncPriceId.trim(),
              active: true,
            },
          ],
          reason: syncReason.trim(),
        },
      });

      if (error || data?.error) {
        toast.error(
          (typeof data?.message === "string" && data.message) ||
            (typeof data?.error === "string" && data.error) ||
            t.unavailable
        );
        return;
      }

      toast.success(t.synced || "Catalog price registered successfully");
      setSyncOpen(false);
      setSyncPriceDollars("");
      setSyncPriceId("");
      setSyncReason("");
      await Promise.all([loadCatalogPrices(), onRefresh()]);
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

      {/* 2. Catalog Provider & Environment Scope */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-wrap items-end gap-4">
              <div className="space-y-1.5 min-w-[160px]">
                <Label htmlFor="catalog-provider-select">{t.provider || "Provider"}</Label>
                <Select
                  value={catalogProvider}
                  onValueChange={(v) => setCatalogProvider(v as "paddle" | "stripe")}
                >
                  <SelectTrigger id="catalog-provider-select" aria-label="Catalog provider">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="paddle">Paddle</SelectItem>
                    <SelectItem value="stripe">Stripe</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 min-w-[160px]">
                <Label htmlFor="catalog-environment-select">
                  {t.catalogEnvironment || "Environment"}
                </Label>
                <Select
                  value={catalogEnvironment}
                  onValueChange={(v) => setCatalogEnvironment(v as "sandbox" | "live")}
                >
                  <SelectTrigger id="catalog-environment-select" aria-label="Catalog environment">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sandbox">{t.sandbox || "Sandbox"}</SelectItem>
                    <SelectItem value="live">{t.live || "Live"}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Badge variant={catalogLivemode ? "default" : "secondary"}>
              {catalogProvider === "paddle" ? "Paddle" : "Stripe"} ·{" "}
              {catalogLivemode ? t.live || "Live" : t.sandbox || "Sandbox"}
            </Badge>
          </div>
        </CardContent>
      </Card>

      {/* 3. Menu Pass Price (from catalog_prices; edited via sync-catalog) */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-lg font-serif">À la Carte Menu Pass Price</CardTitle>
              <CardDescription>{t.guidedSyncDesc}</CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSyncProduct("menu_pass");
                setSyncCycle("one_time");
                setSyncPriceDollars(
                  activeMenuPassRow ? (activeMenuPassRow.amount_cents / 100).toFixed(2) : ""
                );
                setSyncPriceId(activeMenuPassRow?.provider_price_id ?? "");
                setSyncReason("");
                setSyncOpen(true);
              }}
            >
              <DollarSign className="w-4 h-4 mr-1.5" />
              {t.changePrice}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex items-baseline justify-between gap-4 flex-wrap">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-serif text-charcoal">
                ${(menuPassPriceCents / 100).toFixed(2)}
              </span>
              <span className="text-sm text-muted-foreground">
                {menuPassCurrency} / menu ({menuPassPriceCents} cents)
              </span>
            </div>
            <span className="font-mono text-xs text-muted-foreground">{menuPassPriceId}</span>
          </div>
        </CardContent>
      </Card>

      {/* 3. Subscription Prices & Catalog Price Registration */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-lg font-serif">
                Subscription Prices & Catalog Registration
              </CardTitle>
              <CardDescription>{t.guidedSyncDesc}</CardDescription>
            </div>
            <Button
              variant="hero"
              size="sm"
              onClick={() => {
                const defaultRow = catalogRows.find(
                  (r) =>
                    r.product_key === "subscription.home_chef" && r.cycle === "monthly" && r.active
                );
                setSyncProduct("subscription.home_chef");
                setSyncCycle("monthly");
                setSyncPriceDollars(defaultRow ? (defaultRow.amount_cents / 100).toFixed(2) : "");
                setSyncPriceId(defaultRow?.provider_price_id ?? "");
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
                <TableHead>{t.providerPriceId}</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[
                {
                  tierLabel: t.home_chef,
                  cycle: "monthly" as const,
                  cycleLabel: t.monthly,
                  productKey: "subscription.home_chef" as const,
                },
                {
                  tierLabel: t.home_chef,
                  cycle: "annual" as const,
                  cycleLabel: t.annual,
                  productKey: "subscription.home_chef" as const,
                },
                {
                  tierLabel: t.pro_host,
                  cycle: "monthly" as const,
                  cycleLabel: t.monthly,
                  productKey: "subscription.pro_host" as const,
                },
                {
                  tierLabel: t.pro_host,
                  cycle: "annual" as const,
                  cycleLabel: t.annual,
                  productKey: "subscription.pro_host" as const,
                },
              ].map((row) => {
                const activeRow = catalogRows.find(
                  (r) => r.product_key === row.productKey && r.cycle === row.cycle && r.active
                );
                const cents = activeRow?.amount_cents ?? 0;
                const currency = activeRow?.currency ?? "USD";
                const priceId = activeRow?.provider_price_id ?? "—";

                return (
                  <TableRow key={`${row.productKey}.${row.cycle}`}>
                    <TableCell className="font-medium">{row.tierLabel}</TableCell>
                    <TableCell>{row.cycleLabel}</TableCell>
                    <TableCell className="font-mono text-charcoal">
                      ${(cents / 100).toFixed(2)} {currency}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {priceId}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSyncProduct(row.productKey);
                          setSyncCycle(row.cycle);
                          setSyncPriceDollars((cents / 100).toFixed(2));
                          setSyncPriceId(priceId === "—" ? "" : priceId);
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

      {/* Setting Edit Dialog (for Offer toggles) */}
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
            <div className="flex items-center justify-between p-3 border rounded-lg bg-muted/30">
              <span className="text-sm font-medium">New Status</span>
              <Badge variant={newValue === true ? "default" : "secondary"}>
                {newValue === true ? t.enabled : t.disabled}
              </Badge>
            </div>

            {/* Subscriber override checkbox when disabling subscriptions */}
            {editingKey === "offers.subscription.enabled" && newValue === false && (
              <Notification variant="warning" title={t.overrideSubscribers}>
                <p>{t.overrideSubscribersNote}</p>
                <div className="flex items-center gap-2 pt-1">
                  <Checkbox
                    id="override-subs"
                    checked={overrideSubscribers}
                    onCheckedChange={(c) => setOverrideSubscribers(c === true)}
                  />
                  <Label htmlFor="override-subs" className="text-xs cursor-pointer font-medium">
                    {t.overrideSubscribers}
                  </Label>
                </div>
              </Notification>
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
              {t.saveChanges || "Save changes"}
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
            <div className="flex items-center justify-between p-3 border rounded-lg bg-muted/30">
              <span className="text-sm font-medium">
                {t.provider || "Provider"} / {t.catalogEnvironment || "Environment"}
              </span>
              <Badge variant={catalogLivemode ? "default" : "secondary"}>
                {catalogProvider === "paddle" ? "Paddle" : "Stripe"} ·{" "}
                {catalogLivemode ? t.live || "Live" : t.sandbox || "Sandbox"}
              </Badge>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t.tier}</Label>
                <Select
                  value={syncProduct}
                  onValueChange={(v) => {
                    const next = v as
                      "menu_pass" | "subscription.home_chef" | "subscription.pro_host";
                    setSyncProduct(next);
                    if (next === "menu_pass") {
                      setSyncCycle("one_time");
                    } else if (syncCycle === "one_time") {
                      setSyncCycle("monthly");
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="menu_pass">À la Carte (Menu Pass)</SelectItem>
                    <SelectItem value="subscription.home_chef">{t.home_chef}</SelectItem>
                    <SelectItem value="subscription.pro_host">{t.pro_host}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>{t.cycle}</Label>
                <Select
                  value={syncProduct === "menu_pass" ? "one_time" : syncCycle}
                  disabled={syncProduct === "menu_pass"}
                  onValueChange={(v) => setSyncCycle(v as "one_time" | "monthly" | "annual")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {syncProduct === "menu_pass" ? (
                      <SelectItem value="one_time">One-time</SelectItem>
                    ) : (
                      <>
                        <SelectItem value="monthly">{t.monthly}</SelectItem>
                        <SelectItem value="annual">{t.annual}</SelectItem>
                      </>
                    )}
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
                  placeholder="e.g. 9.99"
                  value={syncPriceDollars}
                  onChange={(e) => setSyncPriceDollars(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>{t.providerPriceId}</Label>
              <Input
                placeholder={t.providerPriceIdPlaceholder}
                value={syncPriceId}
                onChange={(e) => setSyncPriceId(e.target.value)}
              />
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
              disabled={
                syncBusy || syncReason.trim().length < 3 || !syncPriceDollars || !syncPriceId.trim()
              }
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
