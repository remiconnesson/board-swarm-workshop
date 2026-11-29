import { getVercelOidcToken } from "@vercel/oidc";

export type WakeLeadInput = {
  campaign: string;
  key: string;
  summary: string;
};

function resolveOrigin(): string {
  if (process.env.EVE_BASE_URL) {
    return process.env.EVE_BASE_URL.replace(/\/+$/, "");
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return "http://127.0.0.1:3000";
}

async function postToEve(path: string, body: Record<string, unknown>) {
  const origin = resolveOrigin();
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };

  try {
    const token = await getVercelOidcToken();
    if (token) {
      headers.authorization = `Bearer ${token}`;
      headers["x-vercel-trusted-oidc-idp-token"] = token;
    }
  } catch {
    // Local dev without OIDC token falls back to eve's localDev() authenticator.
  }

  const response = await fetch(`${origin}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    sessionId?: string;
    code?: string;
    message?: string;
  };

  return { ok: response.ok, status: response.status, ...payload };
}

/**
 * Wakes (or starts) the durable Eve lead session for a given campaign.
 *
 * - One persistent session per campaign via `operationId: swarm-lead-<campaign>`.
 * - Exactly-once event delivery via `idempotencyKey: key` (the Board event cursor).
 */
export async function wakeLead({ campaign, key, summary }: WakeLeadInput): Promise<void> {
  const opened = await postToEve("/eve/v1/session", {
    operationId: `swarm-lead-${campaign}`,
  });

  if (!opened.sessionId) {
    throw new Error(
      `Eve failed to open lead session for ${campaign} (status ${opened.status}: ${opened.message ?? opened.code ?? "unknown"})`,
    );
  }

  const prompt = [
    `Campaign: ${campaign} (work channel: build/${campaign}, decisions channel: decisions/${campaign}).`,
    `Trigger: ${summary}`,
    "Inspect build and decisions channels using the board tool, unblock any worker questions, check completed/failed tasks, escalate owner decisions if needed, and end your turn.",
  ].join("\n");

  for (const delay of [0, 250, 500, 1000, 2000]) {
    if (delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    const sent = await postToEve(`/eve/v1/session/${opened.sessionId}`, {
      message: prompt,
      idempotencyKey: key,
    });

    if (sent.ok) return;
    if (sent.code !== "session_not_ready") {
      throw new Error(
        `Eve rejected lead wake-up for ${campaign} (status ${sent.status}: ${sent.message ?? sent.code ?? "unknown"})`,
      );
    }
  }

  throw new Error(`Eve lead session for ${campaign} did not become ready in time`);
}
