// Cifrado del refresh token de Google en reposo (AES-256-GCM).
// Clave: GOOGLE_TOKEN_ENCRYPTION_KEY (32 bytes en base64). Si no está, usa la
// de WhatsApp (WHATSAPP_ENCRYPTION_KEY), que ya está cargada en Vercel.
// Formato: base64( iv[12] | authTag[16] | ciphertext ).

import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const IV_BYTES = 12;
const TAG_BYTES = 16;

function getKey(): Buffer {
  const b64 =
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY?.trim() || process.env.WHATSAPP_ENCRYPTION_KEY?.trim();
  if (!b64) {
    throw new Error("Falta GOOGLE_TOKEN_ENCRYPTION_KEY (o WHATSAPP_ENCRYPTION_KEY) en el servidor");
  }
  const key = Buffer.from(b64, "base64");
  if (key.length !== 32) {
    throw new Error("La clave de cifrado debe ser 32 bytes codificados en base64");
  }
  return key;
}

export function hasEncryptionKey(): boolean {
  return Boolean(
    process.env.GOOGLE_TOKEN_ENCRYPTION_KEY?.trim() || process.env.WHATSAPP_ENCRYPTION_KEY?.trim()
  );
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64");
}

export function decryptSecret(enc: string): string {
  const raw = Buffer.from(enc, "base64");
  if (raw.length <= IV_BYTES + TAG_BYTES) throw new Error("Token cifrado inválido");
  const decipher = createDecipheriv("aes-256-gcm", getKey(), raw.subarray(0, IV_BYTES));
  decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  return Buffer.concat([
    decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)),
    decipher.final(),
  ]).toString("utf8");
}
