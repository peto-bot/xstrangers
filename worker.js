// xstarangers: one Durable Object relays live messages between sockets. Nothing is stored.
const NAME = /^[A-Za-z0-9_-]{2,20}$/;
const SLUG = /^[a-z0-9][a-z0-9_.-]{0,47}$/;
const MAX_GROUPS = 8, MAX_MEMBERS = 50, MAX_TEXT = 1000;
const J = (o) => JSON.stringify(o);
const send = (ws, o) => { try { ws.send(J(o)); } catch {} };
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, n);

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/ws') {
      const origin = req.headers.get('Origin');
      if (origin && new URL(origin).host !== url.host) return new Response('Forbidden', { status: 403 });
      return env.HUB.get(env.HUB.idFromName('lobby')).fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
};

export class Hub {
  constructor(ctx) {
    this.ctx = ctx;
    this.hits = new WeakMap();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  async fetch(req) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ name: null, g: [] });
    return new Response(null, { status: 101, webSocket: client });
  }
  named(except) {
    const out = [];
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except) continue;
      const a = ws.deserializeAttachment();
      if (a && a.name) out.push({ ws, a });
    }
    return out;
  }
  members(id, except) { return this.named(except).filter((x) => x.a.g.some(([i]) => i === id)); }
  broadcast(except) {
    const users = [], groups = new Map();
    const all = this.named(except);
    for (const { a } of all) {
      users.push(a.name);
      for (const [id, name] of a.g) {
        const v = groups.get(id) || { id, name, n: 0 };
        v.n++; groups.set(id, v);
      }
    }
    const msg = J({ t: 'state', users: users.slice(0, 500), groups: [...groups.values()].slice(0, 200) });
    for (const { ws } of all) { try { ws.send(msg); } catch {} }
  }
  allowed(ws) {
    const now = Date.now();
    let h = this.hits.get(ws);
    if (!h || now - h.t > 3000) { h = { t: now, n: 0 }; this.hits.set(ws, h); }
    return ++h.n <= 15;
  }
  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 4096) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object' || !this.allowed(ws)) return;
    const a = ws.deserializeAttachment() || { name: null, g: [] };

    if (m.t === 'hello') {
      if (a.name) return;
      const taken = (n) => this.named().some((x) => x.a.name.toLowerCase() === n.toLowerCase());
      let name;
      if (m.guest) {
        do { name = 'Guest-' + (1000 + Math.floor(Math.random() * 9000)); } while (taken(name));
      } else {
        name = clean(m.name, 20);
        if (!NAME.test(name) || /^guest-/i.test(name)) return send(ws, { t: 'error', m: 'Use 2–20 letters, numbers, _ or - (not starting with Guest-).' });
        if (taken(name)) return send(ws, { t: 'error', m: 'That username is taken right now.' });
      }
      a.name = name; ws.serializeAttachment(a);
      send(ws, { t: 'welcome', name, guest: !!m.guest });
      return this.broadcast();
    }
    if (!a.name) return;

    if (m.t === 'dm') {
      const x = clean(m.x, MAX_TEXT), to = String(m.to || '').toLowerCase();
      if (!x) return;
      const target = this.named().find((p) => p.a.name.toLowerCase() === to && p.ws !== ws);
      if (!target) return send(ws, { t: 'dmfail', to: clean(m.to, 20) });
      return send(target.ws, { t: 'dm', from: a.name, x });
    }
    if (m.t === 'gjoin') {
      const id = String(m.id || '');
      if (!SLUG.test(id) || a.g.some(([i]) => i === id)) return;
      const mem = this.members(id);
      if (a.g.length >= MAX_GROUPS || mem.length >= MAX_MEMBERS) return send(ws, { t: 'error', m: 'Can’t join that group (it is full, or you are in too many groups).' });
      const name = mem.length ? mem[0].a.g.find(([i]) => i === id)[1] : (clean(m.name, 30) || id);
      a.g.push([id, name]); ws.serializeAttachment(a);
      mem.forEach((p) => send(p.ws, { t: 'gevt', id, who: a.name, ev: 'join' }));
      send(ws, { t: 'joined', id, name });
      return this.broadcast();
    }
    if (m.t === 'gleave') {
      const id = String(m.id || '');
      if (!a.g.some(([i]) => i === id)) return;
      a.g = a.g.filter(([i]) => i !== id); ws.serializeAttachment(a);
      this.members(id).forEach((p) => send(p.ws, { t: 'gevt', id, who: a.name, ev: 'leave' }));
      send(ws, { t: 'left', id });
      return this.broadcast();
    }
    if (m.t === 'gmsg') {
      const id = String(m.id || ''), x = clean(m.x, MAX_TEXT);
      if (!x || !a.g.some(([i]) => i === id)) return;
      this.members(id, ws).forEach((p) => send(p.ws, { t: 'gmsg', id, from: a.name, x }));
    }
  }
  drop(ws) {
    const a = ws.deserializeAttachment();
    if (a && a.name) for (const [id] of a.g) this.members(id, ws).forEach((p) => send(p.ws, { t: 'gevt', id, who: a.name, ev: 'leave' }));
    this.broadcast(ws);
  }
  async webSocketClose(ws) { this.drop(ws); try { ws.close(1000, 'bye'); } catch {} }
  async webSocketError(ws) { this.drop(ws); }
}
