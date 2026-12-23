// Farol: sincronização cifrada e avisos (Web Push) num Worker gratuito.
// Cada pessoa tem uma "caixa" (Durable Object) identificada pelo hash do token
// derivado da senha dela. O servidor nunca vê a senha nem os dados abertos:
// recebe um bloco já cifrado no aparelho. Só o texto dos avisos fica legível,
// porque precisa ser enviado na hora certa.
import { buildPushPayload, type PushSubscription } from '@block65/webcrypto-web-push';
import { DurableObject } from 'cloudflare:workers';

interface Env {
  BOX: DurableObjectNamespace<Box>;
  ALLOWED_ORIGINS: string;
}

interface PushItem { at: number; title: string; body: string; tag?: string }

const CHUNK = 900_000; // caracteres por pedaço (limite de 2 MB por valor)
const MAX_TOTAL = 20_000_000;
const MAX_ITEMS = 200;

function cors(env: Env, req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const ok = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).includes(origin);
  return ok ? {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, PUT, DELETE, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  } : { Vary: 'Origin' };
}

async function sha256hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const h = cors(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const url = new URL(req.url);
    if (url.pathname === '/' || url.pathname === '/v1/ping') return Response.json({ ok: true, app: 'farol' }, { headers: h });
    const auth = req.headers.get('Authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!/^[0-9a-f]{64}$/.test(token)) return Response.json({ error: 'sem token' }, { status: 401, headers: h });
    const name = await sha256hex('farol-box:' + token);
    const stub = env.BOX.get(env.BOX.idFromName(name));
    const res = await stub.fetch(req);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(h)) out.headers.set(k, v);
    return out;
  },
} satisfies ExportedHandler<Env>;

export class Box extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const p = url.pathname;
    const s = this.ctx.storage;
    try {
      if (p === '/v1/data' && req.method === 'GET') {
        const version = (await s.get<number>('version')) ?? 0;
        if (!version) return Response.json({ version: 0 });
        const n = (await s.get<number>('chunks')) ?? 0;
        const keys = Array.from({ length: n }, (_, i) => `data:${i}`);
        const map = await s.get<string>(keys);
        const blob = keys.map((k) => map.get(k) ?? '').join('');
        return Response.json({ version, blob, savedAt: await s.get<number>('savedAt') });
      }
      if (p === '/v1/data' && req.method === 'PUT') {
        const body = await req.json<{ base: number; blob: string }>();
        if (typeof body.blob !== 'string' || typeof body.base !== 'number') return Response.json({ error: 'formato' }, { status: 400 });
        if (body.blob.length > MAX_TOTAL) return Response.json({ error: 'grande demais' }, { status: 413 });
        const version = (await s.get<number>('version')) ?? 0;
        if (body.base !== version) return Response.json({ version }, { status: 409 });
        const old = (await s.get<number>('chunks')) ?? 0;
        const parts: Record<string, string> = {};
        let n = 0;
        for (let i = 0; i < body.blob.length; i += CHUNK) parts[`data:${n++}`] = body.blob.slice(i, i + CHUNK);
        const next = version + 1;
        const now = Date.now();
        await s.transaction(async (tx) => {
          const entries = Object.entries(parts);
          for (let i = 0; i < entries.length; i += 100) await tx.put(Object.fromEntries(entries.slice(i, i + 100)));
          for (let i = n; i < old; i++) await tx.delete(`data:${i}`);
          await tx.put({ chunks: n, version: next, savedAt: now });
        });
        return Response.json({ version: next, savedAt: now });
      }
      if (p === '/v1/vapid' && req.method === 'GET') {
        return Response.json({ publicKey: (await this.vapid()).publicKey });
      }
      if (p === '/v1/push' && req.method === 'PUT') {
        const body = await req.json<{ device: string; subscription: PushSubscription; items: PushItem[] }>();
        if (!body.device || !/^[\w-]{4,64}$/.test(body.device)) return Response.json({ error: 'aparelho' }, { status: 400 });
        if (!body.subscription?.endpoint?.startsWith('https://')) return Response.json({ error: 'inscrição' }, { status: 400 });
        const now = Date.now();
        const items = (body.items ?? [])
          .filter((i) => typeof i.at === 'number' && i.at > now - 60_000 && i.at < now + 3 * 86_400_000 && typeof i.title === 'string')
          .map((i) => ({ at: i.at, title: i.title.slice(0, 120), body: String(i.body ?? '').slice(0, 300), tag: i.tag ? String(i.tag).slice(0, 64) : undefined }))
          .sort((a, b) => a.at - b.at)
          .slice(0, MAX_ITEMS);
        await s.put(`push:${body.device}`, { subscription: body.subscription, items });
        await this.rearm();
        return Response.json({ ok: true, count: items.length, next: items[0]?.at ?? null });
      }
      if (p === '/v1/push' && req.method === 'DELETE') {
        const device = url.searchParams.get('device') ?? '';
        await s.delete(`push:${device}`);
        await this.rearm();
        return Response.json({ ok: true });
      }
      return Response.json({ error: 'não encontrado' }, { status: 404 });
    } catch (e) {
      return Response.json({ error: e instanceof Error ? e.message : 'erro' }, { status: 500 });
    }
  }

  private async vapid(): Promise<{ publicKey: string; privateKey: string }> {
    const s = this.ctx.storage;
    const have = await s.get<{ publicKey: string; privateKey: string }>('vapid');
    if (have) return have;
    const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const jwk = (await crypto.subtle.exportKey('jwk', kp.privateKey)) as JsonWebKey;
    const raw = new Uint8Array((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer);
    const b64u = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const keys = { publicKey: b64u(raw), privateKey: jwk.d! };
    await s.put('vapid', keys);
    return keys;
  }

  private async rearm() {
    const all = await this.ctx.storage.list<{ items: PushItem[] }>({ prefix: 'push:' });
    let next = Infinity;
    for (const v of all.values()) for (const i of v.items) if (i.at < next) next = i.at;
    if (next === Infinity) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(Math.max(next, Date.now() + 1000));
  }

  async alarm() {
    const s = this.ctx.storage;
    const now = Date.now();
    const keys = await this.vapid();
    const vapid = { subject: 'https://vgj12345678bmt.github.io/minha-vida/', publicKey: keys.publicKey, privateKey: keys.privateKey };
    const all = await s.list<{ subscription: PushSubscription; items: PushItem[] }>({ prefix: 'push:' });
    for (const [k, v] of all) {
      const due = v.items.filter((i) => i.at <= now + 5000);
      if (!due.length) continue;
      // Se o aparelho ficou sem internet e vários avisos venceram, manda só o mais recente.
      const send = due.filter((i) => i.at > now - 30 * 60_000).slice(-1);
      let gone = false;
      for (const i of send) {
        try {
          const payload = await buildPushPayload({ data: JSON.stringify({ title: i.title, body: i.body, tag: i.tag }), options: { ttl: 1800, urgency: 'high', topic: (i.tag ?? 'farol').replace(/[^\w-]/g, '').slice(0, 32) || 'farol' } }, v.subscription, vapid);
          const r = await fetch(v.subscription.endpoint, payload);
          if (r.status === 404 || r.status === 410) gone = true;
        } catch { /* tenta de novo no próximo aviso */ }
      }
      if (gone) await s.delete(k);
      else await s.put(k, { ...v, items: v.items.filter((i) => i.at > now + 5000) });
    }
    await this.rearm();
  }
}
