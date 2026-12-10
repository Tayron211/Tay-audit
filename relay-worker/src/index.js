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
    const role = url.searchParams.get('role') || 'viewer';
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    if (role === 'host') {
      if (this.hostSocket) {
        try { this.hostSocket.close(1000, 'Replaced'); } catch {}
      }
      this.hostSocket = server;

      server.addEventListener('message', (event) => {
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true, service: 'tay-audit-relay' }), {
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }
    const session = url.searchParams.get('session');
    if (!session) {
      return new Response('Missing session', { status: 400 });
    }
    const id = env.RELAY.idFromName(session);
    const stub = env.RELAY.get(id);
    return stub.fetch(request);
  }
};
