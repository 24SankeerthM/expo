import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Storage } from "./types";

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name} (required when STORAGE_DRIVER=r2)`);
  return v;
}

export function createR2Storage(): Storage {
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${need("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: need("R2_ACCESS_KEY_ID"),
      secretAccessKey: need("R2_SECRET_ACCESS_KEY"),
    },
  });
  const bucket = need("R2_BUCKET");
  const base = need("NEXT_PUBLIC_STORAGE_BASE_URL").replace(/\/$/, "");
  return {
    async presignPut({ key, contentType, size }) {
      // ContentLength is signed, so the upload must match the size we validated.
      const cmd = new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        ContentType: contentType,
        ContentLength: size,
      });
      return { url: await getSignedUrl(client, cmd, { expiresIn: 300 }) };
    },
    publicUrl: (key) => `${base}/${key}`,
    async head(key) {
      try {
        const r = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
        return { size: r.ContentLength ?? 0, contentType: r.ContentType ?? "" };
      } catch {
        return null;
      }
    },
    async remove(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    async getRange(key, start, length) {
      const r = await client.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
          Range: `bytes=${start}-${start + length - 1}`,
        }),
      );
      return (await r.Body?.transformToByteArray()) ?? new Uint8Array();
    },
  };
}
