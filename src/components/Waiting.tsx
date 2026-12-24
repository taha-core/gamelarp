/** In place of a page that takes a while, mostly because the server was asleep and has to wake up. */
export function Waiting() {
  return (
    <div className="lost wrap" role="status">
      <p className="lead">Still loading, this can take up to ten seconds</p>
      <div className="ghost-box" />
    </div>
  );
}
