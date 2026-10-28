/**
 * Health Checks Tab (Phase 7).
 *
 * ## Modification Guide
 * Design: existing Card/Table/Badge/Button and semantic tokens only.
 * Logic: automated diagnostics for missing translations, invalid placeholders, both offers disabled, price drift.
 * Data: app_settings snapshot evaluated via runHealthDiagnostics.
 */

import { useState } from "react";
import { CheckCircle2, AlertTriangle, AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { useAdminLanguage } from "@/hooks/useAdminLanguage";
import { runHealthDiagnostics, type HealthCheckItem } from "@/lib/monetization/health";
import type { Setting } from "@/lib/monetization/settings";

interface HealthChecksTabProps {
  settings: Setting[];
  onRefresh: () => Promise<unknown>;
}

export function HealthChecksTab({ settings, onRefresh }: HealthChecksTabProps) {
  const t = useAdminLanguage();
  const [results, setResults] = useState<HealthCheckItem[]>(() => runHealthDiagnostics(settings));
  const [running, setRunning] = useState(false);

  if (!t) return null;

  const handleRunChecks = async () => {
    setRunning(true);
    try {
      await onRefresh();
      setResults(runHealthDiagnostics(settings));
    } finally {
      setRunning(false);
    }
  };

  const hasErrors = results.some((r) => r.status === "error");
  const hasWarnings = results.some((r) => r.status === "warning");

  const overallStatus = hasErrors ? "error" : hasWarnings ? "warning" : "pass";
  const overallBadge =
    overallStatus === "pass"
      ? { label: t.healthStatus?.pass || "Healthy", color: "text-foreground bg-card border-border" }
      : overallStatus === "warning"
        ? {
            label: t.healthStatus?.warning || "Warning",
            color: "text-muted-foreground bg-muted border-border",
          }
        : {
            label: t.healthStatus?.error || "Issue Detected",
            color: "text-destructive bg-destructive/10 border-destructive/30",
          };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <CardTitle className="text-xl font-serif">{t.healthChecks}</CardTitle>
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${overallBadge.color}`}
                >
                  {overallStatus === "pass" && <CheckCircle2 className="w-4 h-4 text-primary" />}
                  {overallStatus === "warning" && (
                    <AlertTriangle className="w-4 h-4 text-muted-foreground" />
                  )}
                  {overallStatus === "error" && (
                    <AlertCircle className="w-4 h-4 text-destructive" />
                  )}
                  {overallBadge.label}
                </span>
              </div>
              <CardDescription className="mt-1">
                Automated consistency checks for monetization rules, translation completeness,
                placeholder syntax, and quota bounds.
              </CardDescription>
            </div>

            <Button variant="outline" size="sm" onClick={handleRunChecks} disabled={running}>
              <RefreshCw className={`w-4 h-4 mr-2 ${running ? "animate-spin" : ""}`} />
              {t.runHealthChecks}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.status}</TableHead>
                <TableHead>Diagnostic Test</TableHead>
                <TableHead>Evaluation Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {results.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="w-32">
                    {item.status === "pass" && (
                      <Badge variant="outline" className="text-primary border-primary/30 gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
                        Pass
                      </Badge>
                    )}
                    {item.status === "warning" && (
                      <Badge
                        variant="outline"
                        className="text-muted-foreground border-border gap-1"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-muted-foreground" />
                        Warning
                      </Badge>
                    )}
                    {item.status === "error" && (
                      <Badge variant="destructive" className="gap-1">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Fail
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="font-medium text-charcoal whitespace-nowrap">
                    {item.defaultName}
                  </TableCell>
                  <TableCell className="text-sm text-stone">{item.details}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
