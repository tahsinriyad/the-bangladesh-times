// Resend / Morning Briefing status for the Admin Panel (email module).
//
// Why this file exists: the Newsletter page used to show the briefing
// sender as "Not configured" with no way to tell why, and there was no
// way to prove the sending path actually works from this deployment.
// This module gives the panel a REAL, live status instead of a
// hardcoded one:
//
//   adminResendStatus — reports what is true right now on THIS
//     deployment: whether RESEND_API_KEY is set, the sender address,
//     the last briefing that went out (from briefing_sends), the
//     subscriber count, and whether a real test email has ever been
//     sent successfully through this deployment's Resend path
//     (resend_confirmed_at, set only by adminSendResendTest).
//   adminSendResendTest — sends one real test email to the requesting
//     admin's own address through the privileged sendBriefingEmail
//     contract (Resend, from info@thebangladeshtimes.asf.run). On
//     success it stamps resend_confirmed_at; on failure it returns
//     the real error (e.g. the key is not set in Vercel) instead of
//     throwing, so the panel can show the exact fix.
//
// Honesty rules, enforced here, not just in the UI:
//   - Nothing is ever marked confirmed without a real test email
//     going out through this deployment. A missing key stays
//     "Not configured" with the exact Vercel step to fix it.
//   - The Resend API key here is sending-only, so this deployment
//     cannot re-query domain verification through the Resend API
//     (GET /domains answers 401 restricted_api_key for a sending-only
//     key). Domain verification is therefore NOT claimed from an API
//     call: the domain thebangladeshtimes.asf.run was verified in the
//     Resend dashboard (DKIM + SPF) when it was added, and the panel
//     says exactly that, while the live sending path is what gets
//     verified by the test email.
//   - The API key value is never read, returned or logged.
//
// The daily 07:00 briefing runs from the Muse space, not from here,
// and is untouched by this module. The sender is unchanged:
// info@thebangladeshtimes.asf.run.

import { z } from "zod";
import { desc, sql } from "drizzle-orm";
import {
  definePortalAction,
  type PortalActionDef,
} from "./portal-context.js";
import {
  auditLog,
  getSetting,
  requireAdmin,
  setSetting,
} from "./admin-auth.js";
import * as schema from "./schema.js";

const SENDER = "The Bangladesh Times <info@thebangladeshtimes.asf.run>";
const DOMAIN = "thebangladeshtimes.asf.run";

const tokenRequest = { token: z.string().min(1) };

function keyPresent(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export const emailAdminActions: Record<string, PortalActionDef> = {
  adminResendStatus: definePortalAction({
    description:
      "Live Morning Briefing sending status for this deployment: whether RESEND_API_KEY is set, the sender and domain, the last briefing sent (from briefing_sends), the subscriber count, and whether a real test email has ever been sent successfully through this deployment (resend_confirmed_at). Nothing here is hardcoded: a missing key reports Not configured.",
    request: z.object({ ...tokenRequest }),
    response: z.object({
      keyPresent: z.boolean(),
      sender: z.string(),
      domain: z.string(),
      domainNote: z.string(),
      subscribers: z.number(),
      lastBriefing: z
        .object({
          dateKey: z.string(),
          recipients: z.number(),
          sentAt: z.string(),
        })
        .nullable(),
      confirmedAt: z.string().nullable(),
      checkedAt: z.string(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.token, "newsletter.*");
      const db = ctx.db();
      let subscribers = 0;
      try {
        const rows = await db
          .select({ n: sql<number>`count(*)` })
          .from(schema.newsletterSubscribers);
        subscribers = rows[0]?.n ?? 0;
      } catch {
        subscribers = 0;
      }
      let lastBriefing: {
        dateKey: string;
        recipients: number;
        sentAt: string;
      } | null = null;
      try {
        const rows = await db
          .select()
          .from(schema.briefingSends)
          .orderBy(desc(schema.briefingSends.sentAt))
          .limit(1);
        const row = rows[0];
        if (row) {
          lastBriefing = {
            dateKey: row.dateKey,
            recipients: row.recipients,
            sentAt: row.sentAt.toISOString(),
          };
        }
      } catch {
        lastBriefing = null;
      }
      const confirmedAt = await getSetting(ctx, "resend_confirmed_at");
      return {
        keyPresent: keyPresent(),
        sender: SENDER,
        domain: DOMAIN,
        domainNote:
          "Domain verified in the Resend dashboard (DKIM + SPF) when it was added. This deployment's Resend key is sending-only, so the panel cannot re-query domain status through the Resend API — instead it verifies the live sending path with a real test email (see Send test email).",
        subscribers,
        lastBriefing,
        confirmedAt,
        checkedAt: new Date().toISOString(),
      };
    },
  }),

  adminSendResendTest: definePortalAction({
    description:
      "Sends one real test email to the requesting admin's own address through this deployment's Resend path (from info@thebangladeshtimes.asf.run). On success it stamps resend_confirmed_at so the Newsletter page shows Confirmed with a real timestamp. On failure (e.g. RESEND_API_KEY not set in Vercel) it returns sent:false with the real error instead of throwing, so the panel can show the exact fix.",
    request: z.object({ ...tokenRequest }),
    response: z.object({
      sent: z.boolean(),
      error: z.string().nullable(),
      confirmedAt: z.string().nullable(),
    }),
    privileged: ["sendBriefingEmail"],
    async handler(ctx, args) {
      const admin = await requireAdmin(ctx, args.token, "newsletter.*");
      const to = admin.user.email;
      let result: { ok: boolean; error: string | null };
      try {
        result = await ctx.executePrivileged("sendBriefingEmail", {
          recipients: [to],
          subject: "Resend test — The Bangladesh Times admin panel",
          body:
            `Hello ${admin.user.name},\n\n` +
            `This is a test email from The Bangladesh Times admin panel to confirm the Morning Briefing sending path works from this deployment.\n\n` +
            `Sender: info@thebangladeshtimes.asf.run (Resend, domain thebangladeshtimes.asf.run).\n\n` +
            `If you can read this, the briefing sender is confirmed working.\n\n— The Bangladesh Times`,
        });
      } catch (err) {
        result = {
          ok: false,
          error: err instanceof Error ? err.message : "Email send failed",
        };
      }
      if (!result.ok) {
        return {
          sent: false,
          error: result.error ?? "Email send failed",
          confirmedAt: await getSetting(ctx, "resend_confirmed_at"),
        };
      }
      const confirmedAt = new Date().toISOString();
      await setSetting(ctx, "resend_confirmed_at", confirmedAt);
      await auditLog(ctx, admin.user.id, "resend.test", null, null, {
        to,
        confirmedAt,
      });
      return { sent: true, error: null, confirmedAt };
    },
  }),
};
