import { board } from "@vercel/board";
import { parseCampaignFromChannel } from "@/lib/campaign";
import { wakeLead } from "@/lib/lead";

const team = board({
  watch: {
    // Wake the durable Eve lead whenever a worker finishes, fails, or asks a question.
    tasks: {
      tail: "build/",
      run: async ({ event }) => {
        if (
          event.type === "task.completed" ||
          event.type === "task.failed" ||
          event.type === "task.blocked"
        ) {
          const campaign = parseCampaignFromChannel(event.message?.channel);
          const taskId = event.message?.id ?? "unknown";
          await wakeLead({
            campaign,
            key: event.cursor,
            summary: `${event.type} on task ${taskId} in ${event.message?.channel ?? `build/${campaign}`}`,
          });
        }
      },
    },
    // Wake the lead when the human Owner replies to a decision thread.
    decisions: {
      tail: "decisions/",
      run: async ({ event }) => {
        if (event.type !== "message.posted" || !event.message?.re) return;
        const author = event.message.by as { profile?: string | null; handle?: string | null };
        if (author.profile === "lead") return;

        const campaign = parseCampaignFromChannel(event.message.channel);
        await wakeLead({
          campaign,
          key: event.cursor,
          summary: `Owner replied in decision thread ${event.message.re} (${event.message.channel})`,
        });
      },
    },
  },
});

export const GET = team.fetch;
export const POST = team.fetch;
