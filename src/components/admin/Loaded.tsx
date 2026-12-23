import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";

/** The data of a query, or what to show until it is there. */
export function Loaded<T>({
  query,
  children,
}: {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) return <div className="ghost-box" role="status" aria-label="Loading" />;
  if (query.isError) {
    return (
      <div className="form-error" role="alert">
        <p>{query.error.message}</p>
        <button type="button" className="btn sm ghost" onClick={() => void query.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  return children(query.data);
}
