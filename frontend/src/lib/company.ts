// The selected company lives in localStorage and rides every API call as X-Company-Id.
// The backend checks access on every request — this is only the user's choice, not a permission.
import { queryClient } from "./queryClient";

const KEY = "b2s.company";

export const getCompanyId = (): string => localStorage.getItem(KEY) ?? "";

/** Switch company: drop every cached response of the previous company first. */
export function selectCompany(id: string): void {
  queryClient.clear();
  if (id) localStorage.setItem(KEY, id);
  else localStorage.removeItem(KEY);
}
