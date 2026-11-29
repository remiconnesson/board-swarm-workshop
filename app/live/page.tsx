import { defaultCampaign, sanitizeCampaign } from "@/lib/campaign";
import { LiveBoard } from "./live-board";

export const dynamic = "force-dynamic";

export default async function LivePage({
  searchParams,
}: {
  searchParams: Promise<{ campaign?: string }>;
}) {
  const params = await searchParams;
  const initialCampaign = params.campaign
    ? sanitizeCampaign(params.campaign)
    : defaultCampaign();

  return <LiveBoard initialCampaign={initialCampaign} />;
}
