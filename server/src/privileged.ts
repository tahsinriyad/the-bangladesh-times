// Privileged host handlers for the News Portal.
//
// sendBriefingEmail delivers The Morning Briefing from the paper's
// own address — info@thebangladeshtimes.asf.run — through Resend
// (domain verified there), by running the Resend helper
// (~/workspace/custom-connectors/custom.resend/bin/send_resend_email.py)
// on the host. The helper reads the API key from Muse's registered
// custom.resend connection; no key is ever in code, in a file, or in
// a log. Sending runs here, not in the action bundle, because it
// needs a host subprocess.

import { spawn } from "node:child_process";
import {
  definePrivilegedContracts,
  definePrivilegedHandlers,
  z,
} from "@hatch/space-sdk";

const RESEND_HELPER =
  "/home/hatch/workspace/custom-connectors/custom.resend/bin/send_resend_email.py";
const HELPER_TIMEOUT_MS = 55_000;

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
    capabilities: ["process.spawn"],
    timeoutMs: 120_000,
  },
});

type ProcResult = { code: number; stdout: string; stderr: string };

/** Run a command with JSON on stdin, capturing stdout/stderr. */
function runProc(
  cmd: string,
  args: string[],
  stdinData: string,
): Promise<ProcResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("The Resend send command timed out."));
    }, HELPER_TIMEOUT_MS);
    // The helper's replies are small JSON documents; cap what is buffered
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
    child.stdin.on("error", () => {});
    child.stdin.end(stdinData);
  });
}

function procErrorDetail(result: ProcResult): string {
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
  return raw.slice(0, 300) || `Resend command exited with code ${result.code}`;
}

const BRIEFING_FROM = "The Bangladesh Times <info@thebangladeshtimes.asf.run>";

export const privilegedHandlers = definePrivilegedHandlers(privileged, {
  async sendBriefingEmail(args) {
    // Resend takes a `to` address plus BCC: the mail is addressed to
    // the sender itself, with every subscriber in BCC so the list
    // stays private. With an HTML twin, Resend sends a
    // multipart/alternative mail: HTML clients show the logo-headed
    // version, plain-text clients get the text body.
    const result = await runProc(
      "python3",
      [RESEND_HELPER],
      JSON.stringify({
        from: BRIEFING_FROM,
        to: ["info@thebangladeshtimes.asf.run"],
        bcc: args.recipients,
        subject: args.subject,
        text: args.body,
        ...(args.htmlBody ? { html: args.htmlBody } : {}),
      }),
    );
    if (result.code !== 0) {
      return {
        ok: false,
        sentCount: 0,
        error: `The briefing email was not sent: ${procErrorDetail(result)}`,
      };
    }
    return { ok: true, sentCount: args.recipients.length, error: null };
  },
});
