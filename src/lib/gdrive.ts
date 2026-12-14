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

export function getDriveFolderId(mimeType: string): string | null {
  const isImage = mimeType.startsWith("image/");
  if (isImage && process.env.GOOGLE_DRIVE_FOTO_FOLDER_ID) {
    return process.env.GOOGLE_DRIVE_FOTO_FOLDER_ID;
  }
  return process.env.GOOGLE_DRIVE_FOLDER_ID ?? null;
}

/** Upload buffer ke folder Drive. Foto → folder foto, PDF → folder dokumen. */
export async function uploadToDrive(
  name: string,
  mimeType: string,
  buffer: Buffer
): Promise<{ fileId: string; webViewLink: string | null }> {
  const auth = getAuth();
  const folderId = getDriveFolderId(mimeType);
  if (!auth || !folderId) throw new Error("Google Drive belum dikonfigurasi");
  const drive = google.drive({ version: "v3", auth });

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

/** URL gambar mentah (untuk <img>). Pakai endpoint thumbnail resmi Google
 *  (uc?export=view sering ditolak untuk file baru) — butuh file "anyone with link". */
export function driveDirectUrl(fileId: string): string {
  return `https://drive.google.com/thumbnail?id=${fileId}&sz=w1600`;
}
