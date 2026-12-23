import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Page } from "@/components/Page";
import { accountQueryOptions, verifyEmail } from "@/lib/account";
import { sessionQueryOptions } from "@/lib/auth";

export const Route = createFileRoute("/verify")({
  validateSearch: (search: Record<string, unknown>) => ({ token: String(search["token"] ?? "") }),
  head: () => ({
    meta: [
      { title: "Confirm your email — GameLarp" },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: VerifyPage,
});

/** A click, not the visit, uses the link up: mail programs open links to check them. */
function VerifyPage() {
  const { token } = Route.useSearch();
  const queryClient = useQueryClient();
  const verify = useMutation({
    mutationFn: () => verifyEmail(token),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: sessionQueryOptions.queryKey });
      void queryClient.invalidateQueries({ queryKey: accountQueryOptions.queryKey });
    },
  });
  return (
    <Page className="wrap narrow">
      <header className="page-head">
        <h1 className="display">{verify.isSuccess ? "Confirmed" : "Confirm your email"}</h1>
        <p className="lead">
          {verify.isSuccess ? verify.data.message : "One click, and the address is yours"}
        </p>
      </header>
      {verify.isError && (
        <div className="form-error" role="alert">
          {verify.error.message}
        </div>
      )}
      <div className="btns">
        {verify.isSuccess ? (
          <Link className="btn" to="/account">
            Go to your account
          </Link>
        ) : (
          <button
            type="button"
            className="btn"
            disabled={verify.isPending}
            onClick={() => verify.mutate()}
          >
            Confirm it
          </button>
        )}
      </div>
    </Page>
  );
}
