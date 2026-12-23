import { queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Ratings } from "@/lib/filters";
import { PREVIEW } from "@/lib/mode";

/** What GameLarp's own reviews gave each game. Games without a review aren't in it. */
export const ratingsQueryOptions = queryOptions({
  queryKey: ["ratings"],
  queryFn: () => api<Ratings>("/ratings"),
  staleTime: 60_000,
  retry: 1,
  enabled: !PREVIEW,
});
