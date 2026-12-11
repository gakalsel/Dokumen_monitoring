import { google } from "googleapis";
import { Readable } from "node:stream";

function getAuth() {
  const b64 = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64;
  if (!b64 || !process.env.GOOGLE_DRIVE_FOLDER_ID) return null;
  const credentials = JSON.parse(
    Buffer.from(b64, "base64").toString("utf8")
  );
  return new google.auth.GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/drive.file"],
  });
}

export function isDriveConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64 &&
      process.env.GOOGLE_DRIVE_FOLDER_ID
  );
}

/** Upload buffer ke folder Drive. Return fileId. */
export async function uploadToDrive(
  name: string,
  mimeType: string,
  buffer: Buffer
): Promise<{ fileId: string; webViewLink: string | null }> {
  const auth = getAuth();
  if (!auth) throw new Error("Google Drive belum dikonfigurasi");
  const drive = google.drive({ version: "v3", auth });
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID!;

  const created = await drive.files.create({
    requestBody: { name, parents: [folderId] },
    media: { mimeType, body: Readable.from(buffer) },
    fields: "id, webViewLink",
    supportsAllDrives: true,
  });
  const fileId = created.data.id;
  if (!fileId) throw new Error("Drive tidak mengembalikan file ID");

  // Bisa dibuka siapa pun yang punya link (setara signed URL 1 jam versi lama)
  await drive.permissions.create({
    fileId,
    requestBody: { type: "anyone", role: "reader" },
    supportsAllDrives: true,
  });

  return { fileId, webViewLink: created.data.webViewLink ?? null };
}

export function drivePreviewUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${fileId}/preview`;
}

export function driveDownloadUrl(fileId: string): string {
  return `https://drive.google.com/uc?export=download&id=${fileId}`;
}
