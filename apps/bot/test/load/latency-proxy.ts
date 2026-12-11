/**
 * TCP proxy in front of PostgreSQL that adds a fixed network delay in each direction and counts round trips.
 * It reproduces what the bot lives with in production (Render to Supabase): every query pays the network latency.
 */
export type ProxyStats = { syncs: number; simpleQueries: number; bytesUp: number; bytesDown: number; connections: number };

export type LatencyProxy = Readonly<{
  port: number;
  stats: ProxyStats;
  /** Round trips the client has waited for so far (extended-protocol Sync + simple queries). */
  roundTrips: () => number;
  setRttMs: (rttMs: number) => void;
  stop: () => void;
}>;

type Pipe = { upstream: ReturnType<typeof Bun.connect> extends Promise<infer S> ? S : never };

export function startLatencyProxy(options: { listenPort: number; targetPort: number; rttMs: number }): LatencyProxy {
  const stats: ProxyStats = { syncs: 0, simpleQueries: 0, bytesUp: 0, bytesDown: 0, connections: 0 };
  let oneWayMs = options.rttMs / 2;

  const delayed = (action: () => void) => {
    if (oneWayMs <= 0) {
      action();
    } else {
      setTimeout(action, oneWayMs);
    }
  };

  type ClientData = { upstream: Pipe["upstream"] | null; pending: Uint8Array[]; framing: Framing };
  type Framing = { buffer: Uint8Array; started: boolean };

  /** Counts frontend messages without keeping them: Sync ('S') ends an extended-protocol cycle, 'Q' is a simple query. */
  const countFrames = (framing: Framing, chunk: Uint8Array) => {
    const joined = new Uint8Array(framing.buffer.length + chunk.length);
    joined.set(framing.buffer);
    joined.set(chunk, framing.buffer.length);
    let offset = 0;

    for (;;) {
      if (!framing.started) {
        if (joined.length - offset < 4) break;
        const length = new DataView(joined.buffer, joined.byteOffset + offset).getInt32(0);
        if (joined.length - offset < length) break;
        offset += length;
        framing.started = true;
        continue;
      }

      if (joined.length - offset < 5) break;
      const type = joined[offset];
      const length = new DataView(joined.buffer, joined.byteOffset + offset + 1).getInt32(0);
      if (joined.length - offset < length + 1) break;
      if (type === 0x53) stats.syncs += 1;
      if (type === 0x51) stats.simpleQueries += 1;
      offset += length + 1;
    }

    framing.buffer = joined.slice(offset);
  };

  const server = Bun.listen<ClientData>({
    hostname: "127.0.0.1",
    port: options.listenPort,
    socket: {
      async open(socket) {
        stats.connections += 1;
        socket.data = { upstream: null, pending: [], framing: { buffer: new Uint8Array(0), started: false } };
        const upstream = await Bun.connect({
          hostname: "127.0.0.1",
          port: options.targetPort,
          socket: {
            data(_upstream, data) {
              stats.bytesDown += data.length;
              const copy = new Uint8Array(data);
              delayed(() => socket.write(copy));
            },
            close() {
              socket.end();
            },
            error() {
              socket.end();
            },
          },
        });
        socket.data.upstream = upstream;

        for (const chunk of socket.data.pending) {
          delayed(() => upstream.write(chunk));
        }

        socket.data.pending = [];
      },
      data(socket, data) {
        stats.bytesUp += data.length;
        const copy = new Uint8Array(data);
        countFrames(socket.data.framing, copy);
        const { upstream } = socket.data;

        if (!upstream) {
          socket.data.pending.push(copy);
          return;
        }

        delayed(() => upstream.write(copy));
      },
      close(socket) {
        socket.data.upstream?.end();
      },
      error(socket) {
        socket.data.upstream?.end();
      },
    },
  });

  return {
    port: server.port,
    stats,
    roundTrips: () => stats.syncs + stats.simpleQueries,
    setRttMs: (rttMs) => {
      oneWayMs = rttMs / 2;
    },
    stop: () => server.stop(true),
  };
}
