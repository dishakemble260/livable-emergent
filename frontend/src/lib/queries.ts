import { useQuery } from "@tanstack/react-query";
import { apiGet } from "./api";
import { queryClient } from "./queryClient";
import { DEFAULT_SETTINGS } from "./pricing";
import type { CustomerSummary, Expense, InsightRun, Order, PnlReport, ProductionBatch, Sale, ServiceJob, Settings, StockRow, Summary, Today } from "./types";

export const keys = {
  me: ["me"] as const,
  settings: ["settings"] as const,
  products: ["products"] as const,
  summary: ["summary"] as const,
  sales: ["sales"] as const,
  today: ["today"] as const,
  services: ["services"] as const,
  production: ["production"] as const,
  expenses: ["expenses"] as const,
  pnl: ["pnl"] as const,
  insights: ["insights"] as const,
  orders: ["orders"] as const,
  customers: ["customers"] as const,
};

export const useSettings = () => {
  const q = useQuery({ queryKey: keys.settings, queryFn: () => apiGet<Settings>("/settings") });
  return { ...q, settings: q.data ?? DEFAULT_SETTINGS };
};
export const useProducts = () => useQuery({ queryKey: keys.products, queryFn: () => apiGet<StockRow[]>("/products") });
export const useSummary = () => useQuery({ queryKey: keys.summary, queryFn: () => apiGet<Summary>("/summary") });
export const useSales = () => useQuery({ queryKey: keys.sales, queryFn: () => apiGet<Sale[]>("/sales") });
export const useToday = () => useQuery({ queryKey: keys.today, queryFn: () => apiGet<Today>("/today"), staleTime: 60_000 });
export const useServices = () => useQuery({ queryKey: keys.services, queryFn: () => apiGet<ServiceJob[]>("/services") });
export const useProduction = () => useQuery({ queryKey: keys.production, queryFn: () => apiGet<ProductionBatch[]>("/production") });
export const useExpenses = () => useQuery({ queryKey: keys.expenses, queryFn: () => apiGet<Expense[]>("/expenses") });
export const usePnl = (period: "month" | "year", year: number | null, division: string) =>
  useQuery({
    queryKey: [...keys.pnl, period, year, division],
    queryFn: () =>
      apiGet<PnlReport>(`/reports/pnl?period=${period}&division=${division}${period === "month" && year ? `&year=${year}` : ""}`),
  });
export const useInsightHistory = () => useQuery({ queryKey: keys.insights, queryFn: () => apiGet<InsightRun[]>("/insights") });
export const useOrders = () => useQuery({ queryKey: keys.orders, queryFn: () => apiGet<Order[]>("/orders") });
export const useCustomers = () => useQuery({ queryKey: keys.customers, queryFn: () => apiGet<CustomerSummary[]>("/customers") });

/** Anything that changes products, sales, services, production or expenses moves every stock / P&L figure. */
export function invalidateStock(): Promise<void> {
  return Promise.all(
    [keys.products, keys.summary, keys.sales, keys.services, keys.production, keys.expenses, keys.pnl, keys.orders, keys.customers].map((k) =>
      queryClient.invalidateQueries({ queryKey: k }),
    ),
  ).then(() => undefined);
}
