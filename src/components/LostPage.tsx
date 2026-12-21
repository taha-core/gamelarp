import { Link } from "@tanstack/react-router";
import { FitTitle, PainBar } from "@/components/GameArt";
import { Page } from "@/components/Page";

/** Missing pages, missing games and crashes. */
export function LostPage({
  title,
  text,
  onRetry,
}: {
  title: string;
  text: string;
  onRetry?: () => void;
}) {
  return (
    <Page className="lost wrap">
      <h1 className="display">
        <FitTitle>{title}</FitTitle>
      </h1>
      <div aria-hidden="true">
        <PainBar pain={0} />
      </div>
      <p className="lead">{text}</p>
      <div className="btns">
        {onRetry && (
          <button type="button" className="btn" onClick={onRetry}>
            Try again
          </button>
        )}
        <Link
          className={onRetry ? "btn ghost" : "btn"}
          to="/library"
          search={{ genre: "all", pain: "all", sort: "featured" }}
        >
          Browse the library
        </Link>
        <Link className="btn ghost" to="/">
          Go home
        </Link>
      </div>
    </Page>
  );
}
