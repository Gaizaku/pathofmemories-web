import { runMonitor } from "../redeem/monitor.mjs";
import {sendRegistrationReminder} from "../guild-war-v2/discord-announcement.mjs";
import {discordInteractionApi} from "../guild-war-v2/discord-interactions.mjs";
import {teamPublicationApi} from "../guild-war-v2/team-publication-api.mjs";
import {teamDraftApi} from "../guild-war-v2/team-draft-api.mjs";
import { readApi } from "../guild-war-v2/read-api.mjs";
import { registrationApi } from "../guild-war-v2/registration-api.mjs";
import { organizerAuthApi } from "../guild-war-v2/organizer-auth.mjs";
import { regularsApi } from "../guild-war-v2/regulars-api.mjs";
import { memberRegistration } from "../guild-war-v2/member-registration.mjs";
import { playerManagementApi } from "../guild-war-v2/player-management-api.mjs";
import {teamCollaborationApi} from "../guild-war-v2/team-collaboration-api.mjs";
import {warScheduleApi} from "../guild-war-v2/war-schedule-api.mjs";
export interface Env {
  REDEEM_MODE?: string;
  SUPABASE_URL?: string;
  SUPABASE_SECRET_KEY?: string;
  YOUTUBE_API_KEY?: string;
  GUILD_WAR_DB: D1Database;
  DISCORD_CLIENT_ID: string;
  DISCORD_CLIENT_SECRET: string;
  DISCORD_WEBHOOK_URL?: string;
  DISCORD_PUBLIC_KEY?: string;
  DISCORD_BOT_TOKEN?: string;
  DISCORD_CHANNEL_ID?: string;
  PUBLIC_ORIGIN?: string;
}

export default {
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    if (controller.cron === "7,37 * * * *" && env.REDEEM_MODE === "shadow") {
      await runMonitor(env);
      return;
    }
    if (controller.cron === "0 11 * * FRI") {
      await sendRegistrationReminder(env, controller.scheduledTime);
    }
  },

  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/discord-v6") {
      return Response.redirect(
        "https://pathofmemories.com/games/where-winds-meet/guild-war/register",
        302,
      );
    }

    const discordInteractionResponse = await discordInteractionApi(request, env);
    if (discordInteractionResponse) return discordInteractionResponse;

    if (url.pathname === "/api/health") {
      return Response.json({ service: "pathofmemories-web", status: "ok" });
    }

    const authResponse = await organizerAuthApi(request, env);
    if (authResponse) return authResponse;

    const scheduleResponse = await warScheduleApi(request, env);
    if (scheduleResponse) return scheduleResponse;

    const collaborationResponse = await teamCollaborationApi(request, env);
    if (collaborationResponse) return collaborationResponse;

    const publicationResponse = await teamPublicationApi(request, env);
    if (publicationResponse) return publicationResponse;

    const draftResponse = await teamDraftApi(request, env, ctx);
    if (draftResponse) return draftResponse;

    const regularsResponse = await regularsApi(request, env);
    if (regularsResponse) return regularsResponse;

    const playerManagementResponse = await playerManagementApi(request, env);
    if (playerManagementResponse) return playerManagementResponse;

    const memberResponse = await memberRegistration(request, env);
    if (memberResponse) return memberResponse;
    const registrationResponse = await registrationApi(request, env);
    if (registrationResponse) return registrationResponse;

    if (url.pathname.startsWith("/api/v2/")) {
      return readApi(request, env);
    }

    return new Response(null, { status: 404 });
  },
};
