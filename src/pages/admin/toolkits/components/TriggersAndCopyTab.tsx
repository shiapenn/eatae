/**
 * Triggers & Copy Tab (Phase 7).
 *
 * ## Modification Guide
 * Design: existing Card/Table/Dialog/Switch/Input and semantic tokens only.
 * Logic: trigger registry editor with live PaywallModal preview and placeholder validation.
 * Data: app_settings, update_setting RPC.
 */

import { useState } from "react";
import { Loader2, Eye, Edit3, Sparkles } from "lucide-react";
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
import { PaywallModal, type PaywallTriggerType } from "@/components/pricing/PaywallModal";
import { useAdminLanguage } from "@/hooks/useAdminLanguage";
import { supabase } from "@/integrations/supabase/client";
import { isEditConflict } from "@/lib/monetization/conflicts";
import { validatePlaceholders } from "@/lib/monetization/health";
import type { Setting } from "@/lib/monetization/settings";

interface TriggersAndCopyTabProps {
  settings: Setting[];
  index: Map<string, Setting>;
  language: string;
  onRefresh: () => Promise<unknown>;
}

const MONETIZATION_TRIGGERS = [
  { id: "recipe_access", labelKey: "recipe_access" },
  { id: "pdf_export", labelKey: "pdf_export" },
  { id: "pdf_limit", labelKey: "pdf_limit" },
  { id: "menu_generation_limit", labelKey: "menu_generation_limit" },
  { id: "premium_equipment", labelKey: "premium_equipment" },
  { id: "complex_preferences", labelKey: "complex_preferences" },
] as const;

export function TriggersAndCopyTab({ index, onRefresh }: TriggersAndCopyTabProps) {
  const t = useAdminLanguage();

  // Preview state for PaywallModal
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewTrigger, setPreviewTrigger] = useState<PaywallTriggerType>("recipe_access");

  // Copy Edit Dialog state
  const [editCopyKey, setEditCopyKey] = useState<string | null>(null);
  const [enValue, setEnValue] = useState("");
  const [zhValue, setZhValue] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  // Toggle & offers update state
  const [updateKey, setUpdateKey] = useState<string | null>(null);
  const [updateValue, setUpdateValue] = useState<unknown>(null);
  const [updateReason, setUpdateReason] = useState("");
  const [updateBusy, setUpdateBusy] = useState(false);

  if (!t) return null;

  const handleSaveCopy = async () => {
    if (!editCopyKey) return;
    const current = index.get(editCopyKey);
    if (!current) return;

    if (!enValue.trim() || !zhValue.trim()) {
      toast.error("Both English and Chinese text are required.");
      return;
    }

    if (reason.trim().length < 3) {
      toast.error(t.changeReasonRequired || "Reason must be at least 3 characters");
      return;
    }

    // Validate placeholders against schema constraints
    const constraints = current.constraints as { placeholders?: string[] } | null;
    const allowed = constraints?.placeholders ?? [];

    const enValid = validatePlaceholders(enValue, allowed);
    if (!enValid.valid) {
      toast.error(`English copy error: ${enValid.error}`);
      return;
    }
    const zhValid = validatePlaceholders(zhValue, allowed);
    if (!zhValid.valid) {
      toast.error(`Chinese copy error: ${zhValid.error}`);
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.rpc("update_setting", {
        p_key: editCopyKey,
        p_new_value: { en: enValue.trim(), zh: zhValue.trim() } as never,
        p_expected_version: current.version,
        p_reason: reason.trim(),
        p_override_subscribers: false,
      });

      if (error) {
        toast.error(isEditConflict(error) ? t.conflict : error.message);
        return;
      }

      toast.success(t.saved || "Copy updated successfully");
      setEditCopyKey(null);
      setReason("");
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveUpdate = async () => {
    if (!updateKey) return;
    const current = index.get(updateKey);
    if (!current) return;

    if (updateReason.trim().length < 3) {
      toast.error(t.changeReasonRequired || "Reason must be at least 3 characters");
      return;
    }

    setUpdateBusy(true);
    try {
      const { error } = await supabase.rpc("update_setting", {
        p_key: updateKey,
        p_new_value: updateValue as never,
        p_expected_version: current.version,
        p_reason: updateReason.trim(),
        p_override_subscribers: false,
      });

      if (error) {
        toast.error(isEditConflict(error) ? t.conflict : error.message);
        return;
      }

      toast.success(t.saved || "Setting updated successfully");
      setUpdateKey(null);
      setUpdateReason("");
      await onRefresh();
    } finally {
      setUpdateBusy(false);
    }
  };

  const openCopyEditor = (key: string) => {
    const setting = index.get(key);
    const val = setting?.value as { en?: string; zh?: string } | undefined;
    setEditCopyKey(key);
    setEnValue(val?.en ?? "");
    setZhValue(val?.zh ?? "");
    setReason("");
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-xl font-serif flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-gold" />
                {t.triggersAndCopy}
              </CardTitle>
              <CardDescription>
                Configure the 6 system paywall triggers, assign active offers, and manage localized
                title/description/CTA copy.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-8">
          {MONETIZATION_TRIGGERS.map((trigger) => {
            const enabledKey = `triggers.${trigger.id}.enabled`;
            const offersKey = `triggers.${trigger.id}.offers`;
            const titleKey = `copy.trigger.${trigger.id}.title`;
            const descKey = `copy.trigger.${trigger.id}.description`;
            const ctaKey = `copy.trigger.${trigger.id}.cta`;

            const isEnabled = index.get(enabledKey)?.value === true;
            const offers = (index.get(offersKey)?.value ?? []) as string[];
            const titleVal = index.get(titleKey)?.value as { en?: string; zh?: string } | undefined;
            const descVal = index.get(descKey)?.value as { en?: string; zh?: string } | undefined;
            const ctaVal = index.get(ctaKey)?.value as { en?: string; zh?: string } | undefined;

            return (
              <div
                key={trigger.id}
                className="p-5 border border-border rounded-xl bg-card space-y-4 shadow-sm"
              >
                {/* Trigger Header */}
                <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-border">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-serif text-lg font-medium text-charcoal">
                        {t.triggerLabels?.[trigger.labelKey as keyof typeof t.triggerLabels] ||
                          trigger.id}
                      </span>
                      <Badge variant="outline" className="font-mono text-xs">
                        {trigger.id}
                      </Badge>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    {/* Live Preview Button */}
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => {
                        setPreviewTrigger(trigger.id as PaywallTriggerType);
                        setPreviewOpen(true);
                      }}
                    >
                      <Eye className="w-4 h-4 text-gold" />
                      {t.livePreview}
                    </Button>

                    {/* Enable / Disable Switch */}
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={isEnabled}
                        onCheckedChange={(checked) => {
                          setUpdateKey(enabledKey);
                          setUpdateValue(checked);
                          setUpdateReason("");
                        }}
                      />
                      <span className="text-xs font-medium text-stone">
                        {isEnabled ? t.enabled : t.disabled}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Offer Permutations */}
                <div className="flex items-center gap-6 py-1 text-sm">
                  <span className="text-muted-foreground font-medium">{t.shownOffers}:</span>
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id={`${trigger.id}-menu_pass`}
                        checked={offers.includes("menu_pass")}
                        onCheckedChange={(checked) => {
                          const newOffers = checked
                            ? [...offers, "menu_pass"]
                            : offers.filter((o) => o !== "menu_pass");
                          setUpdateKey(offersKey);
                          setUpdateValue(newOffers);
                          setUpdateReason("");
                        }}
                      />
                      <Label htmlFor={`${trigger.id}-menu_pass`} className="text-xs cursor-pointer">
                        À la Carte (Menu Pass)
                      </Label>
                    </div>

                    <div className="flex items-center gap-2">
                      <Checkbox
                        id={`${trigger.id}-subscription`}
                        checked={offers.includes("subscription")}
                        onCheckedChange={(checked) => {
                          const newOffers = checked
                            ? [...offers, "subscription"]
                            : offers.filter((o) => o !== "subscription");
                          setUpdateKey(offersKey);
                          setUpdateValue(newOffers);
                          setUpdateReason("");
                        }}
                      />
                      <Label
                        htmlFor={`${trigger.id}-subscription`}
                        className="text-xs cursor-pointer"
                      >
                        Subscription (Home Chef / Pro Host)
                      </Label>
                    </div>
                  </div>
                </div>

                {/* Copy Rows: Title, Description, CTA */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
                  {[
                    { label: t.titleLabel || "Title", key: titleKey, val: titleVal },
                    { label: t.descLabel || "Description", key: descKey, val: descVal },
                    { label: t.ctaLabel || "CTA Button", key: ctaKey, val: ctaVal },
                  ].map((field) => (
                    <div
                      key={field.key}
                      className="p-3 border rounded-lg bg-muted/20 flex flex-col justify-between space-y-2"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xs font-semibold uppercase tracking-wider text-stone">
                            {field.label}
                          </span>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            onClick={() => openCopyEditor(field.key)}
                            title={`Edit ${field.label}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                        <p className="text-xs text-charcoal font-medium">
                          EN: {field.val?.en || "—"}
                        </p>
                        <p className="text-xs text-stone mt-1">ZH: {field.val?.zh || "—"}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Copy Edit Dialog with Placeholder Validation */}
      <Dialog
        open={!!editCopyKey}
        onOpenChange={(open) => {
          if (!open && !busy) setEditCopyKey(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t.editCopy || "Edit Copy"}</DialogTitle>
            <DialogDescription className="font-mono text-xs">{editCopyKey}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>English Copy</Label>
              <Input
                value={enValue}
                onChange={(e) => setEnValue(e.target.value)}
                placeholder="English text..."
              />
            </div>

            <div className="space-y-1.5">
              <Label>Chinese Copy (中文)</Label>
              <Input
                value={zhValue}
                onChange={(e) => setZhValue(e.target.value)}
                placeholder="中文文案..."
              />
            </div>

            <div className="space-y-1.5">
              <Label>{t.changeReason}</Label>
              <Input
                placeholder="Reason for copy update (min 3 chars)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setEditCopyKey(null)}>
              {t.cancel}
            </Button>
            <Button
              disabled={busy || reason.trim().length < 3 || !enValue.trim() || !zhValue.trim()}
              onClick={handleSaveCopy}
            >
              {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {t.saveChanges || "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Toggle / Offers Confirmation Dialog */}
      <Dialog
        open={!!updateKey}
        onOpenChange={(open) => {
          if (!open && !updateBusy) setUpdateKey(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.editSetting || "Edit Setting"}</DialogTitle>
            <DialogDescription className="font-mono text-xs">{updateKey}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>{t.changeReason}</Label>
              <Input
                placeholder="Reason for change (min 3 chars)"
                value={updateReason}
                onChange={(e) => setUpdateReason(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" disabled={updateBusy} onClick={() => setUpdateKey(null)}>
              {t.cancel}
            </Button>
            <Button
              disabled={updateBusy || updateReason.trim().length < 3}
              onClick={handleSaveUpdate}
            >
              {updateBusy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {t.saveChanges || "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Live PaywallModal Preview */}
      <PaywallModal open={previewOpen} onOpenChange={setPreviewOpen} triggerId={previewTrigger} />
    </div>
  );
}
