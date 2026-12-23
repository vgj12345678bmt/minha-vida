// Tranca os dados no próprio aparelho antes de sair dele.
// Da senha saem duas coisas: a chave que tranca (nunca sai do aparelho)
// e um token que identifica a caixa dela no servidor (não abre nada).

const SALT = new TextEncoder().encode('farol-sync-v1');
const ITER = 600_000;

const b64 = (u: Uint8Array) => {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (u: Uint8Array) => [...u].map((b) => b.toString(16).padStart(2, '0')).join('');

export interface SyncKeys { token: string; keyRaw: string }

export async function deriveKeys(password: string, iterations = ITER): Promise<SyncKeys> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: SALT, iterations }, base, 512));
  return { keyRaw: b64(bits.slice(0, 32)), token: hex(bits.slice(32, 64)) };
}

async function aesKey(keyRaw: string) {
  return crypto.subtle.importKey('raw', unb64(keyRaw), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

async function pipe(data: Uint8Array, t: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(t);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Texto -> gzip -> AES-GCM -> "v1:" + base64(iv + cifrado) */
export async function seal(text: string, keyRaw: string): Promise<string> {
  const zipped = await pipe(new TextEncoder().encode(text), new CompressionStream('gzip'));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(keyRaw), zipped as BufferSource));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return 'v1:' + b64(out);
}

export async function open(blob: string, keyRaw: string): Promise<string> {
  if (!blob.startsWith('v1:')) throw new Error('formato desconhecido');
  const all = unb64(blob.slice(3));
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await aesKey(keyRaw), all.slice(12)));
  return new TextDecoder().decode(await pipe(plain, new DecompressionStream('gzip')));
}
