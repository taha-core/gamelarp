import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Page } from "@/components/Page";
import { PREVIEW, PREVIEW_MESSAGE } from "@/lib/mode";
import { notify } from "@/lib/notify";
import { submitContactMessage } from "@/lib/reviews";

/** Also in application.properties, where contact messages are sent to it. */
const TEAM_EMAIL = "gamelarpteam@gmail.com";

const TITLE = "Contact — GameLarp";
const DESCRIPTION = "Game suggestions, fixes or collabs? Send a message to GameLarp.";

export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ContactPage,
});

function ContactPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSent(false);
    setSubmitting(true);
    try {
      await submitContactMessage({ name, email, message });
      notify.success("Message sent");
      setSent(true);
      setName("");
      setEmail("");
      setMessage("");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not send message.";
      setError(msg);
      notify.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Page className="contact wrap">
      <h1 className="display" data-split="">
        Say hi
      </h1>
      <p className="lead">Game suggestions, fixes or collabs</p>
      <p className="contact-mail">
        Or write to{" "}
        <a className="text-link" href={`mailto:${TEAM_EMAIL}`}>
          {TEAM_EMAIL}
        </a>
      </p>
      {PREVIEW ? (
        <p className="form-note">{PREVIEW_MESSAGE}</p>
      ) : (
        // A letter with the blanks left open, instead of a stack of boxes.
        <form className="letter" onSubmit={handleSubmit} onInput={() => setError(null)} noValidate>
          <p>
            <label htmlFor="contact-name">Hi, I&apos;m</label>{" "}
            <input
              id="contact-name"
              name="name"
              placeholder="your name"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={100}
            />{" "}
            <label htmlFor="contact-email">and you can reach me at</label>{" "}
            <input
              id="contact-email"
              name="email"
              type="email"
              placeholder="you@example.com"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              maxLength={200}
            />
          </p>
          <p>
            <label htmlFor="contact-message">I wanted to tell you</label>
            <textarea
              id="contact-message"
              name="message"
              rows={4}
              placeholder="which game is missing, what broke, what you want to build"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              required
              maxLength={4000}
            />
          </p>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          {sent && (
            <div className="form-success" role="status">
              <strong>Got it. Your note is saved</strong>
            </div>
          )}

          <div className="form-end">
            <button className="btn" type="submit" disabled={submitting} aria-busy={submitting}>
              {submitting ? "Sending" : "Send it"}
            </button>
            <p className="meta">Saved privately for the GameLarp team</p>
          </div>
        </form>
      )}
    </Page>
  );
}
