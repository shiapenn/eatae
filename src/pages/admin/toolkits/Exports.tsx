import { Notification } from "@/components/ui/alert";
/**
 * ## Modification Guide
 * Design: existing admin shell and semantic tokens.
 * Data: production has no export telemetry; never query an absent ledger.
 * Export rendering remains available from menu review and menu pages.
 */
import { Loader2 } from "lucide-react";
import { AdminToolkitSkeleton } from "@/components/skeletons/LayoutSkeletons";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { useAdminLanguage } from "@/hooks/useAdminLanguage";

export default function ExportsToolkit() {
  const t = useAdminLanguage();
  if (!t) return <AdminToolkitSkeleton />;
  return (
    <AdminLayout title={t.exportsToolkit}>
      <Notification variant="info">{t.exportHistoryUnavailable}</Notification>
    </AdminLayout>
  );
}
