import { Notification } from "@/components/ui/alert";
/**
 * Menu & Dish Review Admin Tool
 *
 * ## Modification Guide
 * - **Smart Input Logic**: Modify extractMenuId regex patterns
 * - **Data Display**: Customize the menu preview section
 * - **Export Options**: Extend AdminExportDialog component
 *
 * ## Data Source
 * - Fetches from: admin-menu-content, verified JWT and protected role RPC
 * - Recipes: server-only repository; never direct client table reads
 */

import { useState } from "react";
import { AdminToolkitSkeleton } from "@/components/skeletons/LayoutSkeletons";
import { fillCopy, formatDate } from "@/lib/localeFormat";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { AdminExportDialog } from "@/components/admin/AdminExportDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Search,
  Download,
  Loader2,
  Calendar,
  MapPin,
  Users,
  DollarSign,
  ChefHat,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { GeneratedMenu, MenuInput } from "@/types/menu";
import { useLanguage } from "@/i18n/LanguageContext";
import { useAdminLanguage } from "@/hooks/useAdminLanguage";

interface MenuRecord {
  id: string;
  menu_name: string;
  location: string;
  dining_date: string;
  budget: number;
  currency: string;
  diners: number;
  status: string;
  created_at: string;
  menu_data: GeneratedMenu;
  input_data: MenuInput;
}

/**
 * Extract menuId from URL or raw input
 * Supports: full URLs, paths, or raw UUIDs
 */
function extractMenuId(input: string): string {
  const trimmed = input.trim();

  // Pattern 1: Full URL with /menu/:id
  const urlMatch = trimmed.match(/\/menu\/([a-f0-9-]{36})/i);
  if (urlMatch) return urlMatch[1];

  // Pattern 2: Just the UUID
  const uuidMatch = trimmed.match(
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
  );
  if (uuidMatch) return uuidMatch[0];

  // Pattern 3: UUID anywhere in string
  const uuidInString = trimmed.match(
    /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}/i
  );
  if (uuidInString) return uuidInString[0];

  return trimmed;
}

export default function MenuDishReview() {
  const { language, t } = useLanguage();
  const copy = useAdminLanguage();
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [menuRecord, setMenuRecord] = useState<MenuRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);

  const handleSearch = async () => {
    if (!inputValue.trim()) {
      toast.error(t.menuView.notFoundDescription);
      return;
    }

    setIsLoading(true);
    setError(null);
    setMenuRecord(null);

    const menuId = extractMenuId(inputValue);

    // Validate UUID format
    const isValidUuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      menuId
    );
    if (!isValidUuid) {
      setError(t.messages.somethingWentWrong);
      setIsLoading(false);
      return;
    }

    try {
      const { data: response, error: fetchError } = await supabase.functions.invoke(
        "admin-menu-content",
        {
          body: { menuId },
        }
      );
      const data = response?.menu as MenuRecord | undefined;

      if (fetchError) {
        if (fetchError.code === "PGRST116") {
          setError(t.messages.somethingWentWrong);
        } else {
          setError(t.messages.somethingWentWrong);
        }
        return;
      }

      if (!data) {
        setError(t.messages.somethingWentWrong);
        return;
      }
      setMenuRecord({
        ...data,
        menu_data: data.menu_data as unknown as GeneratedMenu,
        input_data: data.input_data as unknown as MenuInput,
      });
    } catch (err) {
      console.error("Search error:", err);
      setError(t.messages.somethingWentWrong);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleSearch();
    }
  };

  if (!copy) return <AdminToolkitSkeleton />;
  return (
    <AdminLayout title={copy.dishReview}>
      <div className="max-w-4xl space-y-6">
        {/* Search Section */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Search className="h-5 w-5" />
              {copy.findMenu}
            </CardTitle>
            <CardDescription>{copy.findDescription}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-3">
              <div className="flex-1">
                <Label htmlFor="menu-input" className="sr-only">
                  {copy.menuIdLabel}
                </Label>
                <Input
                  id="menu-input"
                  placeholder={copy.menuIdPlaceholder}
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyDown={handleKeyDown}
                  className="font-mono text-sm"
                />
              </div>
              <Button aria-label={copy.search} onClick={handleSearch} disabled={isLoading}>
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                <span className="ml-2 hidden sm:inline">{copy.search}</span>
              </Button>
            </div>

            {error && <Notification variant="error">{error}</Notification>}
          </CardContent>
        </Card>

        {/* Menu Results */}
        {menuRecord && (
          <Card>
            <CardHeader className="flex flex-col sm:flex-row items-start justify-between gap-4">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2">
                  <ChefHat className="h-5 w-5" />
                  {menuRecord.menu_data.carteBlanche.phrase}
                </CardTitle>
                {menuRecord.menu_data.carteBlanche.phraseCn && (
                  <p className="text-muted-foreground">
                    {menuRecord.menu_data.carteBlanche.phraseCn}
                  </p>
                )}
                <div className="flex items-center gap-2 pt-2">
                  <Badge variant={menuRecord.status === "saved" ? "default" : "secondary"}>
                    {menuRecord.status}
                  </Badge>
                  <span className="text-xs text-muted-foreground font-mono">{menuRecord.id}</span>
                </div>
              </div>
              <Button onClick={() => setExportDialogOpen(true)}>
                <Download className="h-4 w-4 mr-2" />
                {copy.export}
              </Button>
            </CardHeader>

            <CardContent className="space-y-6">
              {/* Meta Info */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="flex items-center gap-2 text-sm">
                  <MapPin className="h-4 w-4 text-muted-foreground" />
                  <span>{menuRecord.location}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <Calendar className="h-4 w-4 text-muted-foreground" />
                  <span>{formatDate(menuRecord.dining_date, language)}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <Users className="h-4 w-4 text-muted-foreground" />
                  <span>{fillCopy(copy.diners, { count: menuRecord.diners })}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <DollarSign className="h-4 w-4 text-muted-foreground" />
                  <span>
                    {menuRecord.currency} {menuRecord.budget}
                    {copy.perPerson}
                  </span>
                </div>
              </div>

              <Separator />

              {/* Manifesto */}
              {menuRecord.menu_data.manifesto && menuRecord.menu_data.manifesto.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-sm font-medium text-muted-foreground">{copy.manifesto}</h4>
                  <div className="text-sm italic text-muted-foreground">
                    {menuRecord.menu_data.manifesto.map((line, i) => (
                      <p key={i}>{line}</p>
                    ))}
                  </div>
                </div>
              )}

              <Separator />

              {/* Dishes */}
              <div className="space-y-4">
                <h4 className="text-sm font-medium text-muted-foreground">
                  {fillCopy(copy.dishes, { count: menuRecord.menu_data.dishes.length })}
                </h4>
                <div className="space-y-3">
                  {menuRecord.menu_data.dishes.map((dish, index) => (
                    <div key={index} className="p-4 rounded-lg border border-border bg-muted/30">
                      <div className="flex justify-between items-start gap-4">
                        <div className="flex-1">
                          <h5 className="font-medium">{dish.name}</h5>
                          {dish.nameCn && (
                            <p className="text-sm text-muted-foreground">{dish.nameCn}</p>
                          )}
                          <p className="text-sm text-muted-foreground mt-1">{dish.intro}</p>
                          {(dish.harvestCoords || dish.harvestTime || dish.flavorMolecule) && (
                            <div className="flex flex-wrap gap-2 mt-2">
                              {dish.harvestCoords && (
                                <Badge variant="outline" className="text-xs">
                                  📍 {dish.harvestCoords}
                                </Badge>
                              )}
                              {dish.harvestTime && (
                                <Badge variant="outline" className="text-xs">
                                  🌱 {dish.harvestTime}
                                </Badge>
                              )}
                              {dish.flavorMolecule && (
                                <Badge variant="outline" className="text-xs">
                                  🧪 {dish.flavorMolecule}
                                </Badge>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="text-right">
                          <span className="font-medium">
                            {menuRecord.currency} {dish.cost.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <Separator />

              {/* Total & Chef's Notes */}
              <div className="flex justify-between items-center">
                <span className="font-medium">{t.menuOutput.totalPerPerson}</span>
                <span className="text-lg font-bold">
                  {menuRecord.currency} {menuRecord.menu_data.totalCost.toFixed(2)}
                </span>
              </div>

              {menuRecord.menu_data.chefsNotes && (
                <div className="p-4 rounded-lg bg-muted/50">
                  <h4 className="text-sm font-medium mb-2">{t.menuOutput.chefsNotes}</h4>
                  <p className="text-sm text-muted-foreground italic">
                    {menuRecord.menu_data.chefsNotes}
                  </p>
                </div>
              )}

              {/* Debug: Raw Data */}
              <details className="text-xs">
                <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                  {copy.rawInput}
                </summary>
                <pre className="mt-2 p-3 rounded bg-muted overflow-auto max-h-48">
                  {JSON.stringify(menuRecord.input_data, null, 2)}
                </pre>
              </details>
            </CardContent>
          </Card>
        )}

        {/* Export Dialog */}
        {menuRecord && (
          <AdminExportDialog
            open={exportDialogOpen}
            onOpenChange={setExportDialogOpen}
            menuData={menuRecord.menu_data}
            inputData={menuRecord.input_data}
            menuId={menuRecord.id}
          />
        )}
      </div>
    </AdminLayout>
  );
}
