import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Segmented } from "@/components/Segmented";
import { Loaded } from "@/components/admin/Loaded";
import { useFailure } from "@/hooks/use-account";
import { adminApi, messagesQueryOptions, type Message, type MessageState } from "@/lib/admin";
import { showAgo } from "@/lib/days";

/** What each state leads to next. */
const NEXT: Record<MessageState, [MessageState, string][]> = {
  NEW: [
    ["READ", "Mark as read"],
    ["RESOLVED", "Resolved"],
  ],
  READ: [
    ["RESOLVED", "Resolved"],
    ["ARCHIVED", "Archive"],
    ["NEW", "Mark as new"],
  ],
  RESOLVED: [
    ["ARCHIVED", "Archive"],
    ["READ", "Open again"],
  ],
  ARCHIVED: [["READ", "Open again"]],
};

export default function MessagesTab() {
  const [state, setState] = useState("OPEN");
  const messages = useQuery(messagesQueryOptions(state));
  return (
    <div className="stack-s">
      <p className="lead">From the contact page. Only administrators can read them</p>
      <Segmented
        label="Which messages"
        options={[
          { value: "OPEN", label: "Open" },
          { value: "RESOLVED", label: "Resolved" },
          { value: "ARCHIVED", label: "Archived" },
        ]}
        value={state}
        onChange={setState}
      />
      <Loaded query={messages}>
        {(items) =>
          items.length === 0 ? (
            <div className="empty small">
              <h2>No messages here</h2>
            </div>
          ) : (
            <ul className="cases">
              {items.map((message) => (
                <MessageRow key={message.id} message={message} />
              ))}
            </ul>
          )
        }
      </Loaded>
    </div>
  );
}

function MessageRow({ message }: { message: Message }) {
  const queryClient = useQueryClient();
  const fail = useFailure();
  async function move(state: MessageState) {
    try {
      await adminApi.moveMessage(message.id, state);
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
    } catch (err) {
      fail(err);
    }
  }
  return (
    <li>
      <header>
        <h3>{message.name}</h3>
        <p className="meta">
          {message.state === "NEW" && <b>New</b>}
          <a href={`mailto:${message.email}`}>{message.email}</a>
          <time dateTime={message.createdAt}>{showAgo(message.createdAt)}</time>
          {message.handledBy && <span>Last touched by {message.handledBy}</span>}
        </p>
      </header>
      <blockquote>{message.message}</blockquote>
      <div className="btns">
        {NEXT[message.state].map(([state, label]) => (
          <button
            key={state}
            type="button"
            className="btn sm ghost"
            onClick={() => void move(state)}
          >
            {label}
          </button>
        ))}
      </div>
    </li>
  );
}
