import { readFile } from "node:fs/promises";
import path from "node:path";
import { board } from "@vercel/board";
import { buildChannel, defaultCampaign, sanitizeCampaign } from "@/lib/campaign";

type PlanTask = {
  key: string;
  text: string;
  labels?: Record<string, string>;
  needs?: Array<{ key: string }>;
};

function isAuthorized(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return false;
  return request.headers.get("authorization") === `Bearer ${cronSecret}`;
}

/**
 * Seeds a campaign onto the Board AS the deployment's `lead` profile.
 *
 * Creating remote campaign tasks as the deployment's `lead` actor ensures the
 * unattended Eve lead owns them and can unblock/reopen/manage them directly.
 */
export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    campaign?: string;
    template?: string;
    tasks?: PlanTask[];
  };

  const campaign = sanitizeCampaign(body.campaign ?? defaultCampaign());
  const channel = buildChannel(campaign);

  let tasks: PlanTask[];
  if (Array.isArray(body.tasks) && body.tasks.length > 0) {
    tasks = body.tasks;
  } else {
    const templateName = (body.template || "checkout-hardening").replace(/[^a-z0-9-_]/gi, "");
    const planPath = path.join(process.cwd(), "campaigns", templateName, "plan.json");
    const raw = await readFile(planPath, "utf8");
    tasks = JSON.parse(raw) as PlanTask[];
  }

  const lead = board().as("lead");
  const created = await lead.tasks.createMany(channel, tasks);

  return Response.json(
    {
      campaign,
      channel,
      created: created.map((msg) => ({
        id: msg.id,
        role: msg.labels.role ?? "worker",
        state: msg.task?.state ?? "ready",
      })),
    },
    { status: 201 },
  );
}
