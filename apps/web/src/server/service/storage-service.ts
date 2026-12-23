import {
  DeleteObjectCommand,
  GetObjectCommand,
  S3Client,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "~/env";

let S3: S3Client | null = null;
export const DEFAULT_BUCKET = env.S3_COMPATIBLE_BUCKET || "unsend";
export const MAILBOX_ATTACHMENTS_BUCKET =
  env.MAILBOX_ATTACHMENTS_BUCKET || `${DEFAULT_BUCKET}-private`;
export const DEFAULT_DOCUMENT_UPLOAD_URL_TTL_SECONDS = 3600;
export const MAILBOX_ATTACHMENT_UPLOAD_URL_TTL_SECONDS = 60;

export function bucketForStorageKey(key: string, bucket = DEFAULT_BUCKET) {
  return key.startsWith("mailbox-attachments/")
    ? MAILBOX_ATTACHMENTS_BUCKET
    : bucket;
}

export const isStorageConfigured = () =>
  !!(
    env.S3_COMPATIBLE_ACCESS_KEY &&
    env.S3_COMPATIBLE_API_URL &&
    env.S3_COMPATIBLE_PUBLIC_URL &&
    env.S3_COMPATIBLE_SECRET_KEY
  );

const getClient = () => {
  if (
    !S3 &&
    env.S3_COMPATIBLE_ACCESS_KEY &&
    env.S3_COMPATIBLE_API_URL &&
    env.S3_COMPATIBLE_PUBLIC_URL &&
    env.S3_COMPATIBLE_SECRET_KEY
  ) {
    S3 = new S3Client({
      region: "auto",
      endpoint: env.S3_COMPATIBLE_API_URL,
      credentials: {
        accessKeyId: env.S3_COMPATIBLE_ACCESS_KEY,
        secretAccessKey: env.S3_COMPATIBLE_SECRET_KEY,
      },
      forcePathStyle: true, // needed for minio
    });
  }

  return S3;
};

export const getDocumentUploadUrl = async (
  key: string,
  fileType: string,
  bucket: string = DEFAULT_BUCKET,
  options: { expiresIn?: number } = {},
) => {
  const s3Client = getClient();

  if (!s3Client) {
    throw new Error("R2 is not configured");
  }

  const url = await getSignedUrl(
    s3Client,
    new PutObjectCommand({
      Bucket: bucketForStorageKey(key, bucket),
      Key: key,
      ContentType: fileType,
    }),
    {
      expiresIn: options.expiresIn ?? DEFAULT_DOCUMENT_UPLOAD_URL_TTL_SECONDS,
      signableHeaders: new Set(["content-type"]),
    },
  );

  return url;
};

export const getDocumentDownloadUrl = async (
  key: string,
  bucket: string = DEFAULT_BUCKET,
) => {
  const s3Client = getClient();

  if (!s3Client) {
    throw new Error("R2 is not configured");
  }

  return getSignedUrl(
    s3Client,
    new GetObjectCommand({
      Bucket: bucketForStorageKey(key, bucket),
      Key: key,
    }),
    { expiresIn: 60 },
  );
};

export const getDocumentBytes = async (
  key: string,
  bucket: string = DEFAULT_BUCKET,
) => {
  const s3Client = getClient();
  if (!s3Client) throw new Error("R2 is not configured");
  const response = await s3Client.send(
    new GetObjectCommand({
      Bucket: bucketForStorageKey(key, bucket),
      Key: key,
    }),
  );
  if (!response.Body) throw new Error("Attachment object is empty");
  return Buffer.from(await response.Body.transformToByteArray());
};

export const deleteDocumentObject = async (
  key: string,
  bucket: string = DEFAULT_BUCKET,
) => {
  const s3Client = getClient();
  if (!s3Client) throw new Error("R2 is not configured");
  await s3Client.send(
    new DeleteObjectCommand({
      Bucket: bucketForStorageKey(key, bucket),
      Key: key,
    }),
  );
};
