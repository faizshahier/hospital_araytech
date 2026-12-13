import { Readable } from "node:stream";
import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../config/env";

/**
 * S3-compatible object storage (Versity S3 Gateway locally; AWS S3, R2, MinIO… in production).
 * The bucket is private: public website images are streamed through the API (or a CDN in front of it),
 * patient documents will only ever be served through signed URLs.
 */
@Injectable()
export class StorageService implements OnModuleDestroy {
  private readonly client = new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
  });

  /** Signs links with the address browsers can reach. */
  private readonly publicClient = new S3Client({
    endpoint: env.S3_PUBLIC_ENDPOINT || env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
  });

  /** Short-lived download link for a private file (patient documents). */
  signedDownloadUrl(key: string, fileName: string, seconds = 300): Promise<string> {
    const safe = fileName.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "document";
    return getSignedUrl(
      this.publicClient,
      new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key, ResponseContentDisposition: `attachment; filename="${safe}"` }),
      { expiresIn: seconds },
    );
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({ Bucket: env.S3_BUCKET, Key: key, Body: body, ContentType: contentType, ContentLength: body.length }),
    );
  }

  async get(key: string): Promise<{ stream: Readable; contentType?: string; length?: number }> {
    const res = await this.client.send(new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
    return { stream: res.Body as Readable, contentType: res.ContentType, length: res.ContentLength };
  }

  async getBuffer(key: string): Promise<Buffer> {
    const { stream } = await this.get(key);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk as Uint8Array));
    return Buffer.concat(chunks);
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
  }

  onModuleDestroy() {
    this.client.destroy();
    this.publicClient.destroy();
  }
}
