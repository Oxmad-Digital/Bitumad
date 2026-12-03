import "server-only";
import { DeleteObjectsCommand, GetObjectCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { createHash, randomUUID } from "node:crypto";
import { appendToBuffer, type Entry } from "./stats-buffer";

/**
 * TRANSITION (December 2026): the audience beacons used to be batched in a private R2 bucket. The nightly flush
 * first moves any batch left there into the Redis buffer, so the day of the switch isn't lost. Once R2 is empty
 * (the first night after the deploy), delete this file, its call in lib/stats-flush.ts, the R2_* variables and
 * the @aws-sdk/client-s3 dependency.
 */

const PENDING = "analytics/pending/";

type LegacyEvent =
  | { type: "view"; at: string; path: string; visitor: string; viewId: string | null; referrer: string | null; utm: string | null; country: string | null; device: string; browser: string }
  | { type: "duration"; at: string; path: string; visitor: string; viewId: string | null; seconds: number }
  | { type: "vital"; at: string; path: string; id: string; name: string; value: number; rating: string | null; navigation: string | null; device: string };

function toEntry(event: LegacyEvent): Entry | null {
  const t = Date.parse(event.at);
  if (event.type === "vital") {
    return { kind: "vital", id: event.id, vital: { t, path: event.path, name: event.name, value: event.value, rating: event.rating, navigation: event.navigation, device: event.device } };
  }
  if (event.type === "duration") return event.viewId ? { kind: "duration", id: event.viewId, seconds: event.seconds } : null;
  return {
    kind: "view",
    id: event.viewId ?? randomUUID(),
    view: { t, path: event.path, referrer: event.referrer, utm: event.utm, visitor: event.visitor, country: event.country, device: event.device, browser: event.browser },
  };
}

/** Moves the R2 batches of finished days (before `today`) into the Redis buffer, then deletes them. */
export async function moveLegacyR2(today: string) {
  const bucket = process.env.R2_ANALYTICS_BUCKET;
  const endpoint = process.env.R2_ENDPOINT;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!bucket || !endpoint || !accessKeyId || !secretAccessKey) return 0;

  const storage = new S3Client({
    endpoint, region: "auto", forcePathStyle: true, maxAttempts: 2,
    credentials: { accessKeyId, secretAccessKey },
    requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED",
  });

  const keys: string[] = [];
  let token: string | undefined;
  do {
    const page = await storage.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: PENDING, ContinuationToken: token }));
    for (const { Key } of page.Contents ?? []) {
      const day = Key?.slice(PENDING.length, PENDING.length + 10) ?? "";
      if (Key && /^\d{4}-\d{2}-\d{2}$/.test(day) && day < today) keys.push(Key);
    }
    token = page.NextContinuationToken;
  } while (token);
  if (keys.length === 0) return 0;

  const days = new Map<string, Entry[]>();
  for (let offset = 0; offset < keys.length; offset += 32) {
    const chunk = keys.slice(offset, offset + 32);
    await Promise.all(chunk.map(async (key) => {
      let events: LegacyEvent[] = [];
      try {
        const { Body } = await storage.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        const parsed = Body ? JSON.parse(await Body.transformToString()) : [];
        if (Array.isArray(parsed)) events = parsed;
      } catch (error) {
        if (!(error instanceof Error && error.name === "NoSuchKey")) throw error;
      }
      const day = key.slice(PENDING.length, PENDING.length + 10);
      const entries = days.get(day) ?? [];
      for (const event of events) {
        const entry = toEntry(event);
        if (entry) entries.push(entry);
      }
      days.set(day, entries);
    }));
  }
  for (const [day, entries] of days) await appendToBuffer(day, entries);

  for (let offset = 0; offset < keys.length; offset += 1_000) {
    const command = new DeleteObjectsCommand({
      Bucket: bucket, Delete: { Objects: keys.slice(offset, offset + 1_000).map((Key) => ({ Key })), Quiet: true },
    });
    // R2 requires the multi-object delete digest, added before the request is signed.
    command.middlewareStack.add((next) => async (args) => {
      const request = args.request as { body: string; headers: Record<string, string> };
      request.headers["content-md5"] = createHash("md5").update(request.body).digest("base64");
      return next(args);
    }, { step: "build", name: "analyticsDeleteDigest" });
    await storage.send(command);
  }
  return keys.length;
}
