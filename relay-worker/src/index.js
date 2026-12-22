export class RemoteRelayDO {
  constructor(state) {
    this.state = state;
    this.hostSocket = null;
    this.viewerSockets = new Set();
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Tay-Audit WebSocket Relay Active', { status: 200 });
    }

    const url = new URL(request.url);
    const role = url.searchParams.get('role') === 'host' ? 'host' : 'viewer';
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    if (role === 'host') {
      if (this.hostSocket) {
        try { this.hostSocket.close(1000, 'Replaced'); } catch {}
      }
      this.hostSocket = server;

      server.addEventListener('message', (event) => {
        const size = typeof event.data === 'string' ? event.data.length : (event.data?.byteLength || 0);
        if (size > 2 * 1024 * 1024) return;
        for (const v of this.viewerSockets) {
          try {
            v.send(event.data);
          } catch {
            this.viewerSockets.delete(v);
          }
        }
      });

      const cleanupHost = () => {
        if (this.hostSocket === server) this.hostSocket = null;
        for (const v of this.viewerSockets) {
          try { v.send(JSON.stringify({ type: 'host_disconnected' })); } catch {}
        }
      };
      server.addEventListener('close', cleanupHost);
      server.addEventListener('error', cleanupHost);
    } else {
      this.viewerSockets.add(server);
      if (this.hostSocket) {
        try {
          this.hostSocket.send(JSON.stringify({ type: 'viewer_connected' }));
        } catch {}
      }

      server.addEventListener('message', (event) => {
        const size = typeof event.data === 'string' ? event.data.length : (event.data?.byteLength || 0);
        if (size > 65536) return;
        if (this.hostSocket) {
          try {
            this.hostSocket.send(event.data);
          } catch {}
        }
      });

      const cleanupViewer = () => {
        this.viewerSockets.delete(server);
      };
      server.addEventListener('close', cleanupViewer);
      server.addEventListener('error', cleanupViewer);
    }

    return new Response(null, { status: 101, webSocket: client });
  }
}

export class MonitorRoomDO {
  constructor() {
    this.thumbs = new Map();
  }

  async fetch(request) {
    const url = new URL(request.url);
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === '/monitor/thumb' && request.method === 'POST') {
      const host = (url.searchParams.get('host') || '').trim().toUpperCase();
      if (!host || !/^[A-Z0-9._-]{1,64}$/.test(host)) {
        return new Response('Invalid host', { status: 400, headers: cors });
      }

      const buf = await request.arrayBuffer();
      if (!buf || buf.byteLength === 0 || buf.byteLength > 120000) {
        return new Response('Invalid thumbnail', { status: 400, headers: cors });
      }
      const bytes = new Uint8Array(buf);
      let bin = '';
      const chunk = 8192;
      for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      const dataUrl = `data:image/jpeg;base64,${btoa(bin)}`;
      this.thumbs.set(host, { img: dataUrl, ts: Date.now() });

      // Limpieza de miniaturas antiguas (> 25s)
      const now = Date.now();
      for (const [k, v] of this.thumbs.entries()) {
        if (now - v.ts > 25000) this.thumbs.delete(k);
      }

      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...cors, 'Content-Type': 'application/json' }
      });
    }

    if (url.pathname === '/monitor/room' && request.method === 'GET') {
      const now = Date.now();
      const out = {};
      for (const [k, v] of this.thumbs.entries()) {
        if (now - v.ts <= 25000) {
          out[k] = v;
        } else {
          this.thumbs.delete(k);
        }
      }
      return new Response(JSON.stringify({ thumbs: out, ts: now }), {
        headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
      });
    }

    return new Response('Not found', { status: 404, headers: cors });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const secHeaders = {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow, noarchive'
    };
    if (url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true, service: 'tay-audit-relay' }), {
        headers: secHeaders
      });
    }
    if (url.pathname.startsWith('/monitor/')) {
      const room = (url.searchParams.get('room') || 'all').trim();
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(room)) {
        return new Response('Invalid room', { status: 400 });
      }
      const id = env.MONITOR.idFromName(room);
      const stub = env.MONITOR.get(id);
      return stub.fetch(request);
    }
    const session = (url.searchParams.get('session') || '').trim();
    if (!session || !/^[a-zA-Z0-9_-]{8,96}$/.test(session)) {
      return new Response('Invalid session', { status: 400 });
    }
    const id = env.RELAY.idFromName(session);
    const stub = env.RELAY.get(id);
    return stub.fetch(request);
  }
};
