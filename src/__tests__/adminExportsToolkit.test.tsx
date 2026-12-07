// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import adminEn from "@/i18n/admin/en.json";
import { formatDate } from "@/lib/localeFormat";

const rpcMock = vi.fn();
const fromMock = vi.fn();

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
    from: (...args: unknown[]) => fromMock(...args),
  },
}));

vi.mock("@/hooks/useAdminLanguage", () => ({
  useAdminLanguage: () => adminEn,
}));

vi.mock("@/i18n/LanguageContext", () => ({
  useLanguage: () => ({ language: "en" }),
}));

vi.mock("@/components/admin/AdminLayout", () => ({
  AdminLayout: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

import ExportsToolkit from "@/pages/admin/toolkits/Exports";

describe("ExportsToolkit (Task AK)", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    rpcMock.mockReset();
    fromMock.mockReset();
  });

  afterEach(() => {
    container.remove();
  });

  async function renderExports() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <ExportsToolkit />
          </MemoryRouter>
        </QueryClientProvider>
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    return root;
  }

  it("calls admin_list_pdf_exports RPC with p_limit 100, renders summary and rows, and never queries table directly", async () => {
    const iso1 = "2026-12-06T14:30:00.000Z";
    const iso2 = "2026-12-05T09:15:00.000Z";
    rpcMock.mockResolvedValueOnce({
      data: [
        {
          exported_at: iso1,
          menu_pass_at_export: true,
          menu_id_prefix: "d0000001",
          has_subscription: false,
        },
        {
          exported_at: iso2,
          menu_pass_at_export: false,
          menu_id_prefix: "d0000002",
          has_subscription: true,
        },
      ],
      error: null,
    });

    const root = await renderExports();

    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith("admin_list_pdf_exports", { p_limit: 100 });
    expect(fromMock).not.toHaveBeenCalled();

    expect(container.textContent).toContain("Showing 2 exports (1 with Menu Pass)");
    expect(container.textContent).toContain(formatDate(iso1, "en", "datetime")!);
    expect(container.textContent).toContain(formatDate(iso2, "en", "datetime")!);
    expect(container.textContent).toContain("d0000001");
    expect(container.textContent).toContain("d0000002");

    const cells = Array.from(container.querySelectorAll("tbody td")).map((td) =>
      td.textContent?.trim()
    );
    expect(cells).toEqual([
      formatDate(iso1, "en", "datetime"),
      "Yes",
      "d0000001",
      "No",
      formatDate(iso2, "en", "datetime"),
      "No",
      "d0000002",
      "Yes",
    ]);

    await act(async () => {
      root.unmount();
    });
  });

  it("renders EmptyState when admin_list_pdf_exports returns no rows", async () => {
    rpcMock.mockResolvedValueOnce({ data: [], error: null });

    const root = await renderExports();

    expect(container.textContent).toContain("Showing 0 exports (0 with Menu Pass)");
    expect(container.textContent).toContain(adminEn.emptyExports);

    await act(async () => {
      root.unmount();
    });
  });

  it("renders unauthorized error notification on 42501", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "admin_required" },
    });

    const root = await renderExports();

    expect(container.textContent).toContain(adminEn.refundCheckUnauthorized);

    await act(async () => {
      root.unmount();
    });
  });
});
