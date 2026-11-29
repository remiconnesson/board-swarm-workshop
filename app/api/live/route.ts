import { board } from "@vercel/board";
import { buildChannel, decisionsChannel, defaultCampaign, parseCampaignFromChannel, sanitizeCampaign } from "@/lib/campaign";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawCampaign = url.searchParams.get("campaign");
  const threadId = url.searchParams.get("thread");
  const campaign = rawCampaign ? sanitizeCampaign(rawCampaign) : defaultCampaign();

  const team = board();

  try {
    if (threadId) {
      const thread = await team.thread(threadId);
      return Response.json({ thread });
    }

    const [buildRes, decisionsRes, allBuildRes] = await Promise.all([
      team.tasks.list({ channel: buildChannel(campaign), state: "all", limit: 100 }),
      team.tasks.list({ channel: decisionsChannel(campaign), state: "all", limit: 50 }),
      team.tasks.list({ channel: "build/", state: "all", limit: 100 }),
    ]);

    const discoveredCampaigns = Array.from(
      new Set([
        campaign,
        ...allBuildRes.tasks.map((t) => parseCampaignFromChannel(t.message.channel)),
      ]),
    ).sort();

    return Response.json({
      campaign,
      channels: {
        build: buildChannel(campaign),
        decisions: decisionsChannel(campaign),
      },
      campaigns: discoveredCampaigns,
      tasks: buildRes.tasks,
      decisions: decisionsRes.tasks,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to read board";
    return Response.json(
      {
        error: message,
        campaign,
        channels: {
          build: buildChannel(campaign),
          decisions: decisionsChannel(campaign),
        },
        campaigns: [campaign],
        tasks: [],
        decisions: [],
        updatedAt: new Date().toISOString(),
      },
      { status: 502 },
    );
  }
}
