import { createHmac } from "node:crypto";
import { defineTool } from "eve/tools";
import { z } from "zod";

export default defineTool({
  description:
    "Run a Vercel Board CLI command as the swarm lead (e.g. ['tasks', 'build/demo-1', '--state', 'all'], ['read', '<id>'], ['reply', '<id>', 'Decision: ...'], ['tasks', 'unblock', '<id>']). Pass ['help'] to list commands.",
  inputSchema: z.object({
    args: z.array(z.string()).min(1),
  }),
  async execute({ args }, ctx) {
    const [{ board }, { vb }] = await Promise.all([
      import("@vercel/board"),
      import("@vercel/board/cli"),
    ]);

    const lead = board().as("lead", {
      can: {
        "build/": ["read", "post", "react", "label"],
        "decisions/": ["read", "post", "react", "label"],
      },
    });

    // Deterministic claim token derived from this durable Eve session so the lead
    // can `tasks claim` and `tasks complete` across separate stateless tool calls.
    const claimToken = createHmac("sha256", process.env.CRON_SECRET || "swarm-lead-claim")
      .update(ctx.session.id)
      .digest("hex");

    return await vb(lead, args, {
      claimToken,
      refuse: ["tail", "wait"],
      signal: AbortSignal.timeout(25_000),
    });
  },
});
