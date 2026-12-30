/**
 * Application-level field encryption (master prompt B2).
 * AES-256-GCM with a random 96-bit IV per value. Stored format: "v1:<iv>:<tag>:<ciphertext>" (base64url parts).
 * The key comes from FIELD_ENCRYPTION_KEY (32 bytes, base64). National IDs also get an HMAC-SHA256 hash
 * (NATIONAL_ID_HMAC_KEY) so they can be matched exactly without decrypting every row.
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { toLatinDigits } from "@arya-hms/shared";

const VERSION = "v1";

export interface FieldCryptoKeys {
  encryptionKey: Buffer;
  hmacKey: Buffer;
}

function decodeKey(name: string, value: string | undefined): Buffer {
  if (!value) throw new Error(`${name} is not set`);
  const key = Buffer.from(value, "base64");
  if (key.length !== 32) throw new Error(`${name} must be 32 bytes encoded as base64 (got ${key.length} bytes)`);
  return key;
}

export function loadFieldCryptoKeys(env: NodeJS.ProcessEnv = process.env): FieldCryptoKeys {
  return {
    encryptionKey: decodeKey("FIELD_ENCRYPTION_KEY", env.FIELD_ENCRYPTION_KEY),
    hmacKey: decodeKey("NATIONAL_ID_HMAC_KEY", env.NATIONAL_ID_HMAC_KEY),
  };
}

export class FieldCrypto {
  constructor(private readonly keys: FieldCryptoKeys) {}

  encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.keys.encryptionKey, iv);
    const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [VERSION, iv.toString("base64url"), tag.toString("base64url"), ct.toString("base64url")].join(":");
  }

  decrypt(payload: string): string {
    const [version, iv, tag, ct] = payload.split(":");
    if (version !== VERSION || !iv || !tag || ct === undefined) throw new Error("Unsupported ciphertext format");
    const decipher = createDecipheriv("aes-256-gcm", this.keys.encryptionKey, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
  }

  encryptNullable(value: string | null | undefined): string | null {
    return value === null || value === undefined || value === "" ? null : this.encrypt(value);
  }

  decryptNullable(value: string | null | undefined): string | null {
    return value ? this.decrypt(value) : null;
  }

  /** Normalize (digits, spaces, dashes, case) then HMAC, so "۱۲۳-۴۵" and "12345" match. */
  hashNationalId(nationalId: string): string {
    const normalized = toLatinDigits(nationalId).replace(/[\s\-/]/g, "").toUpperCase();
    return createHmac("sha256", this.keys.hmacKey).update(normalized).digest("hex");
  }

  /** Columns to write for a patient's national ID. */
  nationalIdColumns(nationalId: string | null | undefined): { nationalIdEnc: string | null; nationalIdHash: string | null } {
    if (!nationalId) return { nationalIdEnc: null, nationalIdHash: null };
    return { nationalIdEnc: this.encrypt(nationalId), nationalIdHash: this.hashNationalId(nationalId) };
  }
}
