import { board } from "@vercel/board";
import { getVercelOidcToken } from "@vercel/oidc";
import { Sandbox, type NetworkPolicyRule } from "@vercel/sandbox";
import { parseCampaignFromChannel } from "@/lib/campaign";

const team = board();
const worker = team.as("worker");

const POOL_SIZE = Number(process.env.POOL_SIZE || 3);
const WORKER_TIMEOUT_MS = 20 * 60 * 1000;

export const maxDuration = 300;

function isAuthorized(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return false;
  return request.headers.get("authorization") === `Bearer ${cronSecret}`;
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const targetRepoUrl = process.env.TARGET_REPO_URL;
  if (!targetRepoUrl) {
    return Response.json(
      { error: "TARGET_REPO_URL environment variable is required" },
      { status: 500 },
    );
  }

  const aiGatewayCredential =
    process.env.AI_GATEWAY_API_KEY || (await getVercelOidcToken().catch(() => ""));
  if (!aiGatewayCredential) {
    return Response.json(
      { error: "AI_GATEWAY_API_KEY or Vercel OIDC token is required" },
      { status: 500 },
    );
  }

  const [{ tasks: claimed }, { tasks: ready }] = await Promise.all([
    team.tasks.list({ channel: "build/", state: "claimed" }),
    team.tasks.list({ channel: "build/", state: "ready" }),
  ]);

  const free = Math.max(0, POOL_SIZE - claimed.length);
  if (free === 0 || ready.length === 0) {
    return Response.json({
      claimed: claimed.length,
      ready: ready.length,
      poolSize: POOL_SIZE,
      started: [],
    });
  }

  // Hand the sandbox scoped access to `build/` as the `worker` profile without putting credentials in the VM.
  const { allow: boardAllow, env: boardEnv } = await worker.sandboxPolicy({
    can: { "build/": ["read", "post", "react", "label"] },
  });

  const githubToken = process.env.GITHUB_TOKEN;
  const allow: Record<string, NetworkPolicyRule[]> = {
    ...(boardAllow as Record<string, NetworkPolicyRule[]>),
    "registry.npmjs.org": [],
    "github.com": githubToken
      ? [{ transform: [{ headers: { authorization: `Bearer ${githubToken}` } }] }]
      : [],
    "fx.sh": [],
    "releases.fx.sh": [],
    // The real AI Gateway credential stays in this function. The sandbox proxy injects it on every request.
    "ai-gateway.vercel.sh": [
      {
        transform: [{ headers: { authorization: `Bearer ${aiGatewayCredential}` } }],
      },
    ],
  };

  if (githubToken) {
    allow["api.github.com"] = [
      {
        transform: [{ headers: { authorization: `Bearer ${githubToken}` } }],
      },
    ];
  }

  const results = await Promise.allSettled(
    ready.slice(0, free).map(async ({ message }) => {
      const role = message.labels.role === "reviewer" ? "reviewer" : "worker";
      const promptFile = role === "reviewer" ? "prompts/reviewer.md" : "prompts/worker.md";
      const campaign = parseCampaignFromChannel(message.channel);

      const sandbox = await Sandbox.create({
        source: { type: "git", url: targetRepoUrl },
        timeout: WORKER_TIMEOUT_MS,
        persistent: false,
        env: {
          ...boardEnv,
          BOARD_CLI: "vb",
          CAMPAIGN: campaign,
          FX_PROVIDER: "gateway",
          FX_AUTO_UPGRADE: "0",
          // Placeholder value so fx sends requests to ai-gateway.vercel.sh; the proxy replaces the header.
          AI_GATEWAY_API_KEY: "brokered-by-sandbox-proxy",
          ...(process.env.FX_MODEL ? { FX_MODEL: process.env.FX_MODEL } : {}),
          ...(githubToken ? { GITHUB_PR_ENABLED: "1" } : {}),
        },
        networkPolicy: { allow },
      });

      // Install Board CLI (`vb`) and `fx` inside the isolated sandbox.
      const installBoard = await sandbox.runCommand("npm", ["install", "--global", "@vercel/board"]);
      if (installBoard.exitCode !== 0) {
        const output = await installBoard.output();
        await sandbox.stop();
        throw new Error(`Failed to install @vercel/board in ${sandbox.name}: ${output}`);
      }

      const installFx = await sandbox.runCommand("bash", [
        "-c",
        "curl -fsSL https://fx.sh/setup.sh | FX_INSTALL_DIR=/usr/local/bin bash",
      ]);
      if (installFx.exitCode !== 0) {
        const output = await installFx.output();
        await sandbox.stop();
        throw new Error(`Failed to install fx in ${sandbox.name}: ${output}`);
      }

      // Locate the cloned repository directory (default `/vercel/sandbox`, or `sandbox.cwd`).
      const locateRepo = await sandbox.runCommand("bash", [
        "-c",
        `if [ -f "${sandbox.cwd}/package.json" ]; then echo "${sandbox.cwd}"; elif [ -f /vercel/sandbox/package.json ]; then echo /vercel/sandbox; else find /vercel /workspace /home -maxdepth 3 -name package.json 2>/dev/null | head -n1 | xargs -r dirname; fi`,
      ]);
      const repoDir = (await locateRepo.stdout()).trim();
      if (!repoDir) {
        const ls = await sandbox.runCommand("bash", ["-c", `echo "cwd=$(pwd) sandbox.cwd=${sandbox.cwd}"; ls -la /vercel /vercel/sandbox 2>&1 || true`]);
        const info = await ls.output();
        await sandbox.stop();
        throw new Error(`Cloned repo not found in ${sandbox.name}: ${info}`);
      }

      // Install project dependencies so worker tests & typechecks can run cleanly.
      const installDeps = await sandbox.runCommand({
        cmd: "bash",
        args: ["-c", "npm install --global pnpm@10.28.0 && pnpm install --frozen-lockfile"],
        cwd: repoDir,
      });
      if (installDeps.exitCode !== 0) {
        const output = await installDeps.output();
        await sandbox.stop();
        throw new Error(`Failed to install deps in ${sandbox.name} (${repoDir}): ${output}`);
      }

      const modelFlag = process.env.FX_MODEL ? `--model "${process.env.FX_MODEL}"` : "";
      const runnerCmd = [
        "set -euo pipefail",
        `{ printf 'Runtime context:\\n- BOARD_PROFILE=worker\\n- BOARD_TASK=%s\\n- BOARD_CLI=vb\\n- CAMPAIGN=%s\\n- Work channel: build/%s\\n- Decisions channel: decisions/%s\\n\\n' "$BOARD_TASK" "$CAMPAIGN" "$CAMPAIGN" "$CAMPAIGN"; cat ${promptFile}; } | /usr/local/bin/fx ask --full-access --no-save --provider gateway ${modelFlag}`,
      ].join("; ");

      await sandbox.runCommand({
        cmd: "vb",
        args: ["tasks", "run", message.id, "--", "bash", "-c", runnerCmd],
        cwd: repoDir,
        detached: true,
      });

      return {
        taskId: message.id,
        channel: message.channel,
        role,
        sandbox: sandbox.name,
      };
    }),
  );

  const started = results
    .filter((r): r is PromiseFulfilledResult<{ taskId: string; channel: string; role: string; sandbox: string }> => r.status === "fulfilled")
    .map((r) => r.value);
  const errors = results
    .filter((r): r is PromiseRejectedResult => r.status === "rejected")
    .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));

  return Response.json(
    {
      claimed: claimed.length,
      ready: ready.length,
      poolSize: POOL_SIZE,
      started,
      ...(errors.length > 0 ? { errors } : {}),
    },
    { status: errors.length > 0 && started.length === 0 ? 500 : 200 },
  );
}
