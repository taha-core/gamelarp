import { queryOptions, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { early } from "@/lib/early";
import { PREVIEW } from "@/lib/mode";

/** The switches in backend/src/main/resources/application.properties (gamelarp.features.*). */
export type FeatureName =
  | "library"
  | "discovery"
  | "history"
  | "picks"
  | "account"
  | "community"
  | "achievements"
  | "admin"
  | "connections"
  | "prices";
type Features = Partial<Record<FeatureName, boolean>>;

/** What works without a server: the parts that only need the catalog. */
const PREVIEW_FEATURES: Features = { discovery: true, picks: true };

/** Known before the first page is drawn. Undefined without an answer; then the query below asks again. */
const atStart = PREVIEW ? PREVIEW_FEATURES : await early<Features>("/features");

export const featuresQueryOptions = queryOptions({
  queryKey: ["features"],
  queryFn: () => api<Features>("/features"),
  staleTime: Infinity,
  retry: 1,
  ...(atStart ? { initialData: atStart } : {}),
});

/** Whether a part of the site is switched on. False until the server has answered. */
export function useFeature(name: FeatureName): boolean {
  return useQuery(featuresQueryOptions).data?.[name] ?? false;
}
