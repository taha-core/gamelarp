import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { notify } from "@/lib/notify";
import { submitContactMessage } from "@/lib/reviews";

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
      notify.success("Message sent!");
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
    <>
      <section className="page-head">
        <div className="wrap">
          <h1 className="gl-h1">
            Say <span className="hl">hi</span>
          </h1>
          <p className="lead">Game suggestions, fixes or collabs? Send a message.</p>
        </div>
      </section>

      <section className="gl-section">
        <div className="wrap narrow">
          <form className="review glass" onSubmit={handleSubmit} noValidate>
            <label className="fld">
              <span>Name</span>
              <input
                name="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={100}
              />
            </label>
            <label className="fld">
              <span>Email</span>
              <input
                name="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                maxLength={200}
              />
            </label>
            <label className="fld wide">
              <span>Message</span>
              <textarea
                name="message"
                rows={6}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                required
                maxLength={4000}
              />
            </label>

            {error && (
              <div className="form-error" role="alert">
                {error}
              </div>
            )}
            {sent && (
              <div className="form-success" role="status">
                <strong>Message received!</strong>
                <span>Thanks for reaching out — your note was saved.</span>
              </div>
            )}

            <button className="btn" type="submit" disabled={submitting}>
              {submitting ? "Sending…" : "Send ✉️"}
            </button>
            <p className="muted note">Your message is saved privately for the GameLarp team.</p>
          </form>
        </div>
      </section>
    </>
  );
}
