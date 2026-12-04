// Privileged host handlers for the News Portal.
//
// sendBriefingEmail delivers The Morning Briefing through the user's
// connected Gmail account by running the Gmail connector CLI
// (/opt/hatch/bin/hatch_gws_cli) on the host. That is the free sending
// route: no paid email provider, no API key, no per-message cost — the
// mail simply goes out from the Gmail account the user connected to
// Muse. Sending runs here, not in the action bundle, because it needs a
// host subprocess.

import { spawn } from "node:child_process";
import {
  definePrivilegedContracts,
  definePrivilegedHandlers,
  z,
} from "@hatch/space-sdk";

const GMAIL_CLI = "/opt/hatch/bin/hatch_gws_cli";
const CLI_TIMEOUT_MS = 55_000;

export const privileged = definePrivilegedContracts({
  sendBriefingEmail: {
    request: z.object({
      recipients: z.array(z.string().email()).min(1).max(500),
      subject: z.string().min(1).max(300),
      body: z.string().min(1).max(100_000),
      htmlBody: z.string().min(1).max(200_000).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      sentCount: z.number(),
      error: z.string().nullable(),
    }),
    capabilities: ["process.spawn", "gmail.send"],
    timeoutMs: 120_000,
  },
});

type CliResult = { code: number; stdout: string; stderr: string };

function runCli(args: string[]): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(GMAIL_CLI, args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("The Gmail command timed out."));
    }, CLI_TIMEOUT_MS);
    // The CLI's replies are small JSON documents; cap what is buffered
    // so a malfunctioning command cannot grow the handler's memory
    // without bound while it runs.
    const OUTPUT_CAP = 1_000_000;
    child.stdout.on("data", (chunk: Buffer) => {
      if (stdout.length < OUTPUT_CAP) {
        stdout = (stdout + chunk.toString()).slice(0, OUTPUT_CAP);
      }
    });
    child.stderr.on("data", (chunk: Buffer) => {
      if (stderr.length < OUTPUT_CAP) {
        stderr = (stderr + chunk.toString()).slice(0, OUTPUT_CAP);
      }
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

// The address the briefing is sent from (and addressed to, with every
// subscriber in BCC so the list stays private): the connected Gmail
// account's own address, read from the connector — never hard-coded.
async function senderAddress(): Promise<string | null> {
  const result = await runCli(["gmail", "accounts"]);
  if (result.code !== 0) return null;
  try {
    const parsed = JSON.parse(result.stdout) as {
      accounts?: { display_name?: string; is_default?: boolean }[];
    };
    const accounts = parsed.accounts ?? [];
    const chosen =
      accounts.find((a) => a.is_default) ?? accounts[0];
    const name = chosen?.display_name ?? "";
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(name) ? name : null;
  } catch {
    return null;
  }
}

function cliErrorDetail(result: CliResult): string {
  const raw = (result.stderr || result.stdout || "").trim();
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } | string };
    if (typeof parsed.error === "string" && parsed.error) return parsed.error;
    if (
      parsed.error &&
      typeof parsed.error === "object" &&
      typeof parsed.error.message === "string" &&
      parsed.error.message
    ) {
      return parsed.error.message;
    }
  } catch {
    // Not JSON — fall through to the raw text.
  }
  return raw.slice(0, 300) || `Gmail command exited with code ${result.code}`;
}

export const privilegedHandlers = definePrivilegedHandlers(privileged, {
  async sendBriefingEmail(args) {
    const from = await senderAddress();
    if (!from) {
      return {
        ok: false,
        sentCount: 0,
        error:
          "Gmail is not connected, so the briefing cannot be sent yet. Connect Gmail and try again.",
      };
    }
    // With an HTML twin, send it as the body with --html: Gmail
    // renders the logo header, and plain-text clients get Gmail's
    // own text rendering of the same content. Without it, send the
    // plain-text body as before.
    const sendArgs = args.htmlBody
      ? [
          "gmail",
          "+send",
          "--to",
          from,
          "--bcc",
          args.recipients.join(","),
          "--subject",
          args.subject,
          "--body",
          args.htmlBody,
          "--html",
        ]
      : [
          "gmail",
          "+send",
          "--to",
          from,
          "--bcc",
          args.recipients.join(","),
          "--subject",
          args.subject,
          "--body",
          args.body,
        ];
    const result = await runCli(sendArgs);
    if (result.code !== 0) {
      return {
        ok: false,
        sentCount: 0,
        error: `The briefing email was not sent: ${cliErrorDetail(result)}`,
      };
    }
    return { ok: true, sentCount: args.recipients.length, error: null };
  },
});
