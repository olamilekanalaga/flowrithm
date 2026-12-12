const rounds = 600_000;
const saltBytes = 16;
const verifierBytes = 32;

export type GuidedCredential = { version: 1; salt: string; verifier: string };

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

function fromHex(value: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index++) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

async function deriveVerifier(password: string, salt: Uint8Array<ArrayBuffer>) {
  const crypto = window.crypto;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds }, key, verifierBytes * 8));
}

export function parseGuidedCredential(value: unknown): GuidedCredential | null {
  if (!value || typeof value !== "object") return null;
  const { version, salt, verifier } = value as Record<string, unknown>;
  if (version !== 1 || typeof salt !== "string" || !/^[0-9a-f]{32}$/.test(salt)
    || typeof verifier !== "string" || !/^[0-9a-f]{64}$/.test(verifier)) return null;
  return { version, salt, verifier };
}

export async function createGuidedCredential(password: string): Promise<GuidedCredential> {
  const salt = window.crypto.getRandomValues(new Uint8Array(saltBytes));
  const verifier = await deriveVerifier(password, salt);
  return { version: 1, salt: hex(salt), verifier: hex(verifier) };
}

export async function verifyGuidedCredential(password: string, credential: GuidedCredential) {
  const actual = await deriveVerifier(password, fromHex(credential.salt));
  const expected = fromHex(credential.verifier);
  let difference = 0;
  for (let index = 0; index < actual.length; index++) difference |= actual[index] ^ expected[index];
  return difference === 0;
}

// In the preview these controls have IDs, but no names that the browser could submit.
export function readGuidedPassword(form: HTMLFormElement, id: string) {
  const input = form.elements.namedItem(id);
  return input instanceof HTMLInputElement ? input.value : "";
}
