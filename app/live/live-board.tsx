"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type Actor = {
  handle?: string | null;
  name?: string | null;
  profile?: string | null;
  via?: string | null;
};

type TaskMeta = {
  state: "waiting" | "ready" | "claimed" | "blocked" | "completed" | "failed" | "canceled";
  needs?: string[];
  block?: { reason?: string; kind?: string } | null;
  claim?: { by?: Actor; until?: string } | null;
  result?: string | null;
};

type BoardMessage = {
  id: string;
  channel: string;
  text: string;
  createdAt: string;
  by?: Actor;
  labels?: Record<string, string>;
  task?: TaskMeta | null;
};

type TaskSummary = {
  message: BoardMessage;
  replies: number;
  last: BoardMessage | null;
};

type Snapshot = {
  campaign: string;
  channels: { build: string; decisions: string };
  campaigns: string[];
  tasks: TaskSummary[];
  decisions: TaskSummary[];
  updatedAt: string;
  error?: string;
};

type ThreadData = {
  message: BoardMessage;
  replies: BoardMessage[];
};

const STATES: Array<TaskMeta["state"]> = [
  "ready",
  "claimed",
  "blocked",
  "waiting",
  "completed",
  "failed",
];

function authorLabel(by?: Actor): string {
  if (!by) return "unknown";
  if (by.profile && by.handle) return `${by.profile} via ${by.handle}`;
  return by.profile || by.name || by.handle || "unknown";
}

function firstLine(text: string): string {
  const line = text.split("\n")[0]?.trim() || "(no title)";
  return line.length > 110 ? `${line.slice(0, 107)}...` : line;
}

export function LiveBoard({ initialCampaign }: { initialCampaign: string }) {
  const [campaign, setCampaign] = useState(initialCampaign);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [thread, setThread] = useState<ThreadData | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);

  const loadSnapshot = useCallback(async (slug: string) => {
    const res = await fetch(`/api/live?campaign=${encodeURIComponent(slug)}`, {
      cache: "no-store",
    });
    const data = (await res.json()) as Snapshot;
    setSnapshot(data);
  }, []);

  const loadThread = useCallback(async (id: string) => {
    setLoadingThread(true);
    try {
      const res = await fetch(`/api/live?thread=${encodeURIComponent(id)}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as { thread?: ThreadData };
      if (data.thread) setThread(data.thread);
    } finally {
      setLoadingThread(false);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot(campaign);
    const timer = setInterval(() => {
      void loadSnapshot(campaign);
    }, 3000);
    return () => clearInterval(timer);
  }, [campaign, loadSnapshot]);

  useEffect(() => {
    if (!selectedId) {
      setThread(null);
      return;
    }
    void loadThread(selectedId);
    const timer = setInterval(() => {
      void loadThread(selectedId);
    }, 3000);
    return () => clearInterval(timer);
  }, [selectedId, loadThread]);

  const counts = useMemo(() => {
    const map: Record<string, number> = {
      waiting: 0,
      ready: 0,
      claimed: 0,
      blocked: 0,
      completed: 0,
      failed: 0,
    };
    for (const item of snapshot?.tasks ?? []) {
      const state = item.message.task?.state ?? "ready";
      map[state] = (map[state] ?? 0) + 1;
    }
    return map;
  }, [snapshot]);

  const openDecisions = useMemo(
    () =>
      (snapshot?.decisions ?? []).filter(
        (d) => d.message.task?.state !== "completed" && d.message.task?.state !== "canceled",
      ),
    [snapshot],
  );

  return (
    <main className="container">
      <header className="header">
        <div>
          <h1 className="title">Swarm Live Board</h1>
          <p className="subtitle">
            <code>{snapshot?.channels.build ?? `build/${campaign}`}</code> ·{" "}
            <code>{snapshot?.channels.decisions ?? `decisions/${campaign}`}</code>
            {snapshot?.updatedAt ? ` · updated ${new Date(snapshot.updatedAt).toLocaleTimeString()}` : ""}
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <select
            aria-label="Select campaign"
            className="select"
            value={campaign}
            onChange={(e) => {
              const next = e.target.value;
              setCampaign(next);
              setSelectedId(null);
              window.history.replaceState(null, "", `/live?campaign=${encodeURIComponent(next)}`);
            }}
          >
            {(snapshot?.campaigns ?? [campaign]).map((slug) => (
              <option key={slug} value={slug}>
                campaign: {slug}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              void loadSnapshot(campaign);
              if (selectedId) void loadThread(selectedId);
            }}
          >
            Refresh
          </button>
          <Link href="/" className="btn btn-ghost">
            Guide
          </Link>
        </div>
      </header>

      {snapshot?.error ? (
        <div className="decision-banner">
          <strong>Board connection issue:</strong>{" "}
          <span style={{ color: "#fca5a5" }}>{snapshot.error}</span>
        </div>
      ) : null}

      {openDecisions.length > 0 ? (
        <section className="decision-banner">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <strong style={{ color: "#fecaca" }}>
              Owner Decisions Waiting ({openDecisions.length})
            </strong>
            <code style={{ fontSize: 12, color: "#fca5a5" }}>
              vercel board reply &lt;id&gt; &quot;...&quot;
            </code>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {openDecisions.map((item) => (
              <button
                key={item.message.id}
                type="button"
                className={`task-item ${selectedId === item.message.id ? "active" : ""}`}
                onClick={() => setSelectedId(item.message.id)}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 500 }}>{firstLine(item.message.text)}</span>
                  <span className="badge state-blocked">#{item.message.id}</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <div className="pill-row">
        {STATES.map((state) => (
          <div key={state} className="pill">
            <span className={`dot bg-${state}`} />
            <span>{state}</span>
            <strong>{counts[state] ?? 0}</strong>
          </div>
        ))}
      </div>

      <div className="board-layout">
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {(snapshot?.tasks ?? []).length === 0 ? (
            <div className="card">
              <div className="card-title">No tasks in build/{campaign} yet</div>
              <p className="subtitle">
                Seed this campaign locally with <code>./local/start-campaign.sh {campaign}</code> or remotely via{" "}
                <code>POST /api/campaigns</code>.
              </p>
            </div>
          ) : (
            (snapshot?.tasks ?? []).map((item) => {
              const state = item.message.task?.state ?? "ready";
              const role = item.message.labels?.role ?? "worker";
              const blockReason = item.message.task?.block?.reason;
              return (
                <button
                  key={item.message.id}
                  type="button"
                  className={`task-item ${selectedId === item.message.id ? "active" : ""}`}
                  onClick={() => setSelectedId(item.message.id)}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className={`badge state-${state}`}>
                        <span className={`dot bg-${state}`} />
                        {state}
                      </span>
                      <span className="badge">{role}</span>
                      <code style={{ fontSize: 12, color: "var(--muted)" }}>#{item.message.id}</code>
                    </div>
                    <span style={{ fontSize: 12, color: "var(--muted)" }}>
                      {item.replies} {item.replies === 1 ? "reply" : "replies"}
                    </span>
                  </div>

                  <div style={{ fontSize: 14, fontWeight: 500, marginTop: 10 }}>
                    {firstLine(item.message.text)}
                  </div>

                  {blockReason ? (
                    <div style={{ fontSize: 12, color: "#fca5a5", marginTop: 6 }}>
                      Blocked: {blockReason}
                    </div>
                  ) : null}

                  {item.last ? (
                    <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 8 }}>
                      Latest ({authorLabel(item.last.by)}): {firstLine(item.last.text)}
                    </div>
                  ) : null}
                </button>
              );
            })
          )}
        </section>

        <aside className="card" style={{ position: "sticky", top: 20 }}>
          {!selectedId ? (
            <div>
              <div className="card-title">Thread Inspector</div>
              <p className="subtitle">
                Click any task or Owner decision on the left to inspect its brief, agent progress log, questions, and
                verification proof.
              </p>
            </div>
          ) : loadingThread && !thread ? (
            <p className="subtitle">Loading thread #{selectedId}...</p>
          ) : thread ? (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <div className="card-title" style={{ marginBottom: 0 }}>
                  Thread #{thread.message.id}
                </div>
                <span className="badge">{thread.message.channel}</span>
              </div>

              <div className="thread-msg">
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  <strong>{authorLabel(thread.message.by)}</strong> ·{" "}
                  {new Date(thread.message.createdAt).toLocaleTimeString()}
                </div>
                <div className="thread-text">{thread.message.text}</div>
              </div>

              {thread.replies.map((reply) => (
                <div key={reply.id} className="thread-msg">
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    <strong>{authorLabel(reply.by)}</strong> ·{" "}
                    {new Date(reply.createdAt).toLocaleTimeString()}
                  </div>
                  <div className="thread-text">{reply.text}</div>
                </div>
              ))}
            </div>
          ) : null}
        </aside>
      </div>
    </main>
  );
}
