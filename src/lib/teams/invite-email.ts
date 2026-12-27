import { connect, type Socket } from "node:net";

const subject = "Join my team for the Tech Club at Ross Hackathon";
const timeoutMs = 5_000;

export type InviteEmailStatus = "sent" | "unconfigured" | "sender-unverified" | "failed";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}

async function* responseLines(socket: Socket) {
  let buffer = "";
  for await (const chunk of socket.setEncoding("utf8")) {
    buffer += chunk;
    let end: number;
    while ((end = buffer.indexOf("\r\n")) >= 0) {
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      yield line;
    }
  }
}

function encodePart(content: string) {
  return Buffer.from(content, "utf8").toString("base64").match(/.{1,76}/g)?.join("\r\n") ?? "";
}

async function sendLocalSmtp(
  host: string,
  port: number,
  from: string,
  to: string,
  message: { text: string; html: string }
) {
  const fromAddress = from.match(/<([^<>]+)>$/)?.[1] ?? from;
  const address = /^[^\s<>@]+@[^\s<>@]+$/;
  if (/[\r\n]/.test(from) || !address.test(fromAddress) || !address.test(to)) {
    throw new Error("Invalid SMTP address");
  }

  const boundary = "ross-team-invitation";
  const data = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    ...(["text", "html"] as const).flatMap((format) => [
      `--${boundary}`,
      `Content-Type: text/${format === "text" ? "plain" : "html"}; charset=UTF-8`,
      "Content-Transfer-Encoding: base64",
      "",
      encodePart(message[format]),
    ]),
    `--${boundary}--`,
    ".",
  ].join("\r\n");

  const socket = connect({ host, port });
  const timeout = setTimeout(() => socket.destroy(new Error("SMTP timed out")), timeoutMs);
  const lines = responseLines(socket);

  async function expectReply(...codes: string[]) {
    for (let reply = await lines.next(); !reply.done; reply = await lines.next()) {
      const match = /^(\d{3})([ -]|$)/.exec(reply.value);
      if (!match || !codes.includes(match[1] ?? "")) throw new Error("Unexpected SMTP response");
      if (match[2] !== "-") return;
    }
    throw new Error("SMTP connection closed before replying");
  }

  async function command(line: string, ...codes: string[]) {
    socket.write(`${line}\r\n`);
    await expectReply(...codes);
  }

  try {
    await expectReply("220");
    await command("EHLO localhost", "250");
    await command(`MAIL FROM:<${fromAddress}>`, "250");
    await command(`RCPT TO:<${to}>`, "250", "251");
    await command("DATA", "354");
    await command(data, "250");
    socket.write("QUIT\r\n");
    socket.destroySoon();
  } catch (error) {
    socket.destroy();
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendTeamInviteEmail(
  to: string,
  teamName: string,
  env: Record<string, string | undefined> = process.env
): Promise<InviteEmailStatus> {
  const key = env.RESEND_API_KEY || env.RESEND_SMTP_API_KEY;
  const from = env.AUTH_FROM_EMAIL || env.RESEND_FROM_EMAIL;
  const host = env.SMTP_HOST;
  if (!host && !key) return "unconfigured";
  if (!host && !from) {
    console.warn("Team invitation email skipped: Resend sender is not configured.");
    return "sender-unverified";
  }

  try {
    const site = env.NEXT_PUBLIC_SITE_URL ||
      (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : "http://localhost:3000");
    const url = new URL("/team", site);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Invalid site URL");
    const intro = `You've been invited to join ${teamName} for the Tech Club at Ross Hackathon.`;
    const text = `${intro}\n\nSign in with your @umich.edu email to respond within 7 days: ${url}`;
    const html = `<p>${escapeHtml(intro)}</p><p>Sign in with your @umich.edu email to <a href="${escapeHtml(url.href)}">respond in the team portal</a> within 7 days.</p>`;

    if (host) {
      await sendLocalSmtp(host, Number(env.SMTP_PORT || 54325), from || "invites@ross.local", to, { text, html });
    } else {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [to], subject, text, html }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        console.warn(`Team invitation email rejected by Resend (HTTP ${response.status}).`);
        const detail = await response.json().catch(() => null);
        if ((response.status === 403 || response.status === 422) &&
            typeof detail?.message === "string" && /domain|sender/i.test(detail.message)) {
          return "sender-unverified";
        }
        return "failed";
      }
    }
    return "sent";
  } catch {
    console.warn(`Team invitation email could not be sent via ${host ? "local SMTP" : "Resend"}.`);
    return "failed";
  }
}
