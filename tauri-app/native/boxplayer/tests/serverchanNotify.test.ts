import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, it } from "bun:test";
import {
  createNotifyChannelsFromEnv,
  createServerChanChannel,
  dispatchNotifications,
  resolveServerChanUrl,
  sendPushNotifications,
  type NotifyFetch,
} from "../upstream/notify";

const VALID_MAX_KEY = "scx-12345-AbCdEfGhIjKlMnOpQrStUvWx";
const VALID_SC3_KEY = "sctp12345tAbCdEf";
const VALID_TURBO_KEY = "SCT12345TAbCdEf";

it("routes ServerChan Max, SC3, and Turbo sendKeys with exact case preservation and trimming", () => {
  expect(resolveServerChanUrl(VALID_MAX_KEY)).toBe(
    `https://12345.max.ft07.com/${VALID_MAX_KEY}.send`,
  );
  expect(resolveServerChanUrl(`  ${VALID_MAX_KEY}\n `)).toBe(
    `https://12345.max.ft07.com/${VALID_MAX_KEY}.send`,
  );
  expect(resolveServerChanUrl("scx-12345678901234567890-TokenCase")).toBe(
    "https://12345678901234567890.max.ft07.com/scx-12345678901234567890-TokenCase.send",
  );

  expect(resolveServerChanUrl(VALID_SC3_KEY)).toBe(
    `https://12345.push.ft07.com/send/${VALID_SC3_KEY}.send`,
  );
  expect(resolveServerChanUrl(`  ${VALID_SC3_KEY}  `)).toBe(
    `https://12345.push.ft07.com/send/${VALID_SC3_KEY}.send`,
  );

  expect(resolveServerChanUrl(VALID_TURBO_KEY)).toBe(
    `https://sctapi.ftqq.com/${VALID_TURBO_KEY}.send`,
  );
  expect(resolveServerChanUrl(`  ${VALID_TURBO_KEY}  `)).toBe(
    `https://sctapi.ftqq.com/${VALID_TURBO_KEY}.send`,
  );

  // Prefix matching is strictly case-sensitive: uppercase SCX- is not treated as scx-.
  expect(resolveServerChanUrl("SCX-12345-AbCdEf")).toBe(
    "https://sctapi.ftqq.com/SCX-12345-AbCdEf.send",
  );
});

it("rejects invalid scx- and sctp sendKeys without falling back or leaking the raw key", async () => {
  const invalidKeys = [
    "scx-0-abc",
    "scx-abc-def",
    "scx-1-",
    "scx-1",
    "scx-123456789012345678901-tooLongUid",
    "sctp",
    "sctp-bad",
    "sctp12345",
    "sctpabctdef",
    "   ",
  ];

  for (const invalidKey of invalidKeys) {
    let caught: unknown;
    try {
      resolveServerChanUrl(invalidKey);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(Error);
    const message = (caught as Error).message;
    const trimmed = invalidKey.trim();
    if (trimmed) {
      expect(message).not.toContain(trimmed);
    }
    expect(message).not.toContain("sctapi.ftqq.com");

    const calls: string[] = [];
    const fetchImpl: NotifyFetch = async (url) => {
      calls.push(url);
      return { ok: true, status: 200 };
    };
    const channel = createServerChanChannel({ sendKey: invalidKey, fetchImpl });
    let sendError: unknown;
    try {
      await channel.send({ title: "Test", text: "Body" });
    } catch (error) {
      sendError = error;
    }
    expect(sendError).toBeInstanceOf(Error);
    if (trimmed) {
      expect((sendError as Error).message).not.toContain(trimmed);
    }
    expect(calls).toEqual([]);
  }
});

it("sends form-urlencoded POST requests to the resolved endpoint and handles dispatch failures cleanly", async () => {
  const requests: Array<{ url: string; method: string; headers?: Record<string, string>; body?: string }> = [];
  const fetchImpl: NotifyFetch = async (url, init) => {
    requests.push({ url, ...init });
    return { ok: true, status: 200 };
  };

  for (const [sendKey, expectedUrl] of [
    [VALID_MAX_KEY, `https://12345.max.ft07.com/${VALID_MAX_KEY}.send`],
    [VALID_SC3_KEY, `https://12345.push.ft07.com/send/${VALID_SC3_KEY}.send`],
    [VALID_TURBO_KEY, `https://sctapi.ftqq.com/${VALID_TURBO_KEY}.send`],
  ] as const) {
    const channel = createServerChanChannel({ sendKey, fetchImpl });
    await channel.send({ title: "Update", text: "Plain body", markdown: "- Line 1" });
    const req = requests.at(-1);
    expect(req?.url).toBe(expectedUrl);
    expect(req?.method).toBe("POST");
    expect(req?.headers?.["Content-Type"]).toBe("application/x-www-form-urlencoded;charset=UTF-8");
    const params = new URLSearchParams(req?.body);
    expect(params.get("title")).toBe("Update");
    expect(params.get("desp")).toBe("- Line 1");
  }

  // Env factory routes Max keys cleanly.
  const envChannels = createNotifyChannelsFromEnv(
    { MEDIA_TRACK_PUSH_SERVERCHAN_SENDKEY: ` ${VALID_MAX_KEY} ` },
    fetchImpl,
  );
  expect(envChannels).toHaveLength(1);
  await envChannels[0]!.send({ title: "Env Title", text: "Env Body" });
  expect(requests.at(-1)?.url).toBe(`https://12345.max.ft07.com/${VALID_MAX_KEY}.send`);

  // Invalid scx- key in dispatchNotifications records a redacted failure without blocking other channels.
  const badKey = "scx-0-secretBadToken";
  const dispatchResult = await dispatchNotifications({
    channels: [createServerChanChannel({ sendKey: badKey, fetchImpl })],
    notifications: [
      {
        id: "notif-1",
        workflowRunId: "run-1",
        kind: "acquired",
        title: "Notice",
        body: "Details",
        createdAt: "2026-01-01T00:00:00Z",
      },
    ],
  });
  expect(dispatchResult.sent).toBe(0);
  expect(dispatchResult.failures).toHaveLength(1);
  expect(dispatchResult.failures[0]!.channelId).toBe("serverchan");
  expect(dispatchResult.failures[0]!.error).not.toContain(badKey);

  // sendPushNotifications routes valid Max keys from overrideConfig.
  const sentChannels = await sendPushNotifications({
    repository: { async getSetting() { return null; } },
    notification: {
      id: "notif-2",
      workflowRunId: "run-2",
      kind: "acquired",
      title: "Push Title",
      body: "Push Body",
      createdAt: "2026-01-01T00:00:00Z",
    },
    overrideConfig: { serverchan: VALID_MAX_KEY },
    fetchImpl,
  });
  expect(sentChannels).toEqual(["serverchan"]);
});

it("delivers actual HTTP POST payload against a local mock ServerChan Max server", async () => {
  const received: Array<{
    method: string | undefined;
    url: string | undefined;
    contentType: string | undefined;
    targetHost: string | undefined;
    body: string;
  }> = [];

  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      received.push({
        method: req.method,
        url: req.url,
        contentType: req.headers["content-type"],
        targetHost: req.headers["x-target-host"] as string | undefined,
        body: Buffer.concat(chunks).toString("utf8"),
      });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ code: 0, message: "", data: { pushid: "mock-1" } }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  try {
    const forwardedUrls: string[] = [];
    const localFetch: NotifyFetch = async (url, init) => {
      forwardedUrls.push(url);
      const parsed = new URL(url);
      const response = await fetch(`http://127.0.0.1:${port}${parsed.pathname}`, {
        method: init.method,
        headers: {
          ...(init.headers ?? {}),
          "x-target-host": parsed.host,
        },
        body: init.body,
      });
      return { ok: response.ok, status: response.status };
    };

    const channel = createServerChanChannel({ sendKey: VALID_MAX_KEY, fetchImpl: localFetch });
    await channel.send({
      title: "BoxPlayer Max Alert",
      text: "Fallback text",
      markdown: "- Downloaded **Episode 01**",
    });

    expect(forwardedUrls).toEqual([`https://12345.max.ft07.com/${VALID_MAX_KEY}.send`]);
    expect(received).toHaveLength(1);
    expect(received[0]!.method).toBe("POST");
    expect(received[0]!.targetHost).toBe("12345.max.ft07.com");
    expect(received[0]!.url).toBe(`/${VALID_MAX_KEY}.send`);
    expect(received[0]!.contentType).toBe("application/x-www-form-urlencoded;charset=UTF-8");
    const params = new URLSearchParams(received[0]!.body);
    expect(params.get("title")).toBe("BoxPlayer Max Alert");
    expect(params.get("desp")).toBe("- Downloaded **Episode 01**");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
