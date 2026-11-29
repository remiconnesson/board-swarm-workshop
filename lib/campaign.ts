export function defaultCampaign(): string {
  return sanitizeCampaign(process.env.CAMPAIGN || "demo-1");
}

export function sanitizeCampaign(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return cleaned || "demo-1";
}

export function buildChannel(campaign: string): string {
  return `build/${sanitizeCampaign(campaign)}`;
}

export function decisionsChannel(campaign: string): string {
  return `decisions/${sanitizeCampaign(campaign)}`;
}

/**
 * Extracts the campaign slug from a channel path like `build/demo-1` or `decisions/demo-1`.
 */
export function parseCampaignFromChannel(channel: string | undefined): string {
  if (!channel) return defaultCampaign();
  const parts = channel.split("/").filter(Boolean);
  if (parts.length >= 2 && (parts[0] === "build" || parts[0] === "decisions")) {
    return sanitizeCampaign(parts[1]);
  }
  return defaultCampaign();
}
