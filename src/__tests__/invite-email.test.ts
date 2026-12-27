// @vitest-environment node
import { createServer, type Socket } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sendTeamInviteEmail } from "@/lib/teams/invite-email";

const email = "teammate@umich.edu";
const subject = "Join my team for the Tech Club at Ross Hackathon";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sendTeamInviteEmail", () => {
  it("sends a team invitation through Resend with escaped HTML and a /team link", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ id: "email-id" }));
    vi.stubGlobal("fetch", fetch);

    await expect(sendTeamInviteEmail(email, "Team <Ross>", {
      RESEND_API_KEY: "test-key",
      AUTH_FROM_EMAIL: "invites@example.test",
      NEXT_PUBLIC_SITE_URL: "https://competition.example.test",
    })).resolves.toBe("sent");

    expect(fetch).toHaveBeenCalledOnce();
    const [endpoint, request] = fetch.mock.calls[0] ?? [];
    expect(endpoint).toBe("https://api.resend.com/emails");
    expect(request.headers.Authorization).toBe("Bearer test-key");
    expect(JSON.parse(request.body)).toEqual({
      from: "invites@example.test",
      to: [email],
      subject,
      text: expect.stringContaining("Team <Ross>"),
      html: expect.stringContaining("Team &lt;Ross&gt;"),
    });
    expect(JSON.parse(request.body).html).toContain('href="https://competition.example.test/team"');
  });

  it.each([403, 422])("handles Resend HTTP %s for an unverified sender", async (status) => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetch = vi.fn().mockResolvedValue(Response.json({ message: "Sender domain is not verified" }, { status }));
    vi.stubGlobal("fetch", fetch);

    await expect(sendTeamInviteEmail(email, "Team Ross", {
      RESEND_SMTP_API_KEY: "test-key",
      RESEND_FROM_EMAIL: "invites@example.test",
      RAILWAY_PUBLIC_DOMAIN: "portal.example.test",
    })).resolves.toBe("sender-unverified");
    expect(JSON.parse(fetch.mock.calls[0]?.[1].body).text).toContain("https://portal.example.test/team");
    expect(warning).toHaveBeenCalledWith(expect.stringContaining(`HTTP ${status}`));
  });

  it("does not try to send without a configured transport", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(sendTeamInviteEmail(email, "Team Ross", {})).resolves.toBe("unconfigured");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("uses local SMTP before Resend and delivers a multipart message", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const sockets = new Set<Socket>();
    const commands: string[] = [];
    const message: string[] = [];
    const server = createServer((socket) => {
      sockets.add(socket);
      socket.on("close", () => sockets.delete(socket));
      socket.write("220 mailpit.test ESMTP ready\r\n");
      let buffer = "";
      let inData = false;
      socket.setEncoding("utf8").on("data", (chunk: string) => {
        buffer += chunk;
        let end: number;
        while ((end = buffer.indexOf("\r\n")) >= 0) {
          const line = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          if (inData) {
            if (line === ".") {
              inData = false;
              socket.write("250 Message accepted\r\n");
            } else {
              message.push(line);
            }
          } else {
            commands.push(line);
            if (line.startsWith("EHLO ")) socket.write("250-mailpit.test\r\n250 PIPELINING\r\n");
            else if (line.startsWith("MAIL FROM:") || line.startsWith("RCPT TO:")) socket.write("250 OK\r\n");
            else if (line === "DATA") {
              inData = true;
              socket.write("354 Send data\r\n");
            } else if (line === "QUIT") socket.end("221 Bye\r\n");
            else socket.write("500 Unexpected command\r\n");
          }
        }
      });
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("SMTP test server failed to bind");
      await expect(sendTeamInviteEmail(email, "Team Ross", {
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: String(address.port),
        RESEND_API_KEY: "unused-test-key",
      })).resolves.toBe("sent");
      expect(fetch).not.toHaveBeenCalled();
      expect(commands.slice(0, 4)).toEqual([
        "EHLO localhost", "MAIL FROM:<invites@ross.local>", `RCPT TO:<${email}>`, "DATA",
      ]);
      expect(message).toContain(`Subject: ${subject}`);
      const parts = message.join("\r\n").matchAll(/Content-Transfer-Encoding: base64\r\n\r\n([\s\S]*?)\r\n--/g);
      const decoded = [...parts].map(([, part]) => Buffer.from(part ?? "", "base64").toString("utf8"));
      expect(decoded).toEqual([
        expect.stringContaining("Team Ross"),
        expect.stringContaining('href="http://localhost:3000/team"'),
      ]);
    } finally {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
