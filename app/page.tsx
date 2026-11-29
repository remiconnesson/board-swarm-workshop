import Link from "next/link";

export default function HomePage() {
  return (
    <main className="container">
      <header className="header">
        <div>
          <h1 className="title">Vercel Board — Agent Swarm Campaign</h1>
          <p className="subtitle">
            One queue, zero direct agent-to-agent chatter: Local swarm (Part 1) → Unattended Sandbox + Eve swarm (Part 2).
          </p>
        </div>
        <Link href="/live" className="btn">
          Open Live Board →
        </Link>
      </header>

      <div className="grid-2">
        <section className="card">
          <h2 className="card-title">Part 1 — Local Swarm</h2>
          <p className="subtitle">
            Seed a campaign into <code>build/&lt;slug&gt;</code>, run parallel workers + a dependent reviewer with{" "}
            <code>fx</code> or <code>claude</code>, and watch the lead unblock questions.
          </p>
          <pre className="mono-block">{`./local/start-campaign.sh demo-1
./local/lead.sh demo-1
./local/workers.sh demo-1`}</pre>
        </section>

        <section className="card">
          <h2 className="card-title">Part 2 — Unattended Remote Swarm</h2>
          <p className="subtitle">
            Vercel Schedules calls <code>/api/beat</code> to launch isolated Vercel Sandboxes running <code>fx</code>{" "}
            with brokered AI Gateway credentials, while a Board watcher wakes the durable Eve lead.
          </p>
          <pre className="mono-block">{`vercel --prod
vercel curl /api/board/watchers -X POST
vercel curl /api/campaigns -X POST \\
  -H "Authorization: Bearer $CRON_SECRET" \\
  -H "Content-Type: application/json" \\
  -d '{"campaign":"remote-1"}'`}</pre>
        </section>
      </div>
    </main>
  );
}
