import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { wsUrl } from '../lib/api';
import type { Metrics, SystemEvent } from '../lib/types';

export type LiveStatus = 'connecting' | 'open' | 'closed';

interface LiveRaceAttempt extends SystemEvent {
  run_no?: string;
  bot_id?: string;
  user_name?: string;
  status?: string;
  quantity?: number;
  order_no?: string | null;
  failure_reason?: string | null;
  latency_ms?: number;
  queue_wait_ms?: number;
  resulting_stock?: number | null;
}

interface LiveContextValue {
  status: LiveStatus;
  events: SystemEvent[];
  raceAttempts: LiveRaceAttempt[];
  metrics: Metrics | null;
  latencyMs: number | null;
  lastMessageAt: number | null;
  wsClients: number;
  reconnect: () => void;
}

const LiveContext = createContext<LiveContextValue | null>(null);

function appendUnique(current: SystemEvent[], incoming: SystemEvent): SystemEvent[] {
  const key = String(incoming.id);
  if (current.some((event) => String(event.id) === key)) return current;
  return [incoming, ...current].slice(0, 260);
}

export function LiveProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const [events, setEvents] = useState<SystemEvent[]>([]);
  const [raceAttempts, setRaceAttempts] = useState<LiveRaceAttempt[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [lastMessageAt, setLastMessageAt] = useState<number | null>(null);
  const [wsClients, setWsClients] = useState(0);
  const [connectionEpoch, setConnectionEpoch] = useState(0);
  const pingSentRef = useRef<number | null>(null);

  const reconnect = useCallback(() => {
    setConnectionEpoch((value) => value + 1);
  }, []);

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    let retry = 0;

    const clearHeartbeat = () => {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    };

    const connect = () => {
      if (disposed) return;
      setStatus('connecting');
      try {
        socket = new WebSocket(wsUrl());
      } catch {
        setStatus('closed');
        return;
      }
      socket.onopen = () => {
        if (disposed) return;
        retry = 0;
        setStatus('open');
        if (socket?.readyState === WebSocket.OPEN) {
          pingSentRef.current = performance.now();
          socket.send(JSON.stringify({ type: 'ping', echo: Date.now() }));
        }
        clearHeartbeat();
        heartbeatTimer = setInterval(() => {
          if (socket?.readyState === WebSocket.OPEN) {
            pingSentRef.current = performance.now();
            socket.send(JSON.stringify({ type: 'ping', echo: Date.now() }));
          }
        }, 15000);
      };
      socket.onmessage = (message) => {
        if (disposed) return;
        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(String(message.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = String(payload.type || '');
        const receivedAt = Date.now();
        setLastMessageAt(receivedAt);
        if (type === 'hello') {
          const data = (payload.data || {}) as Record<string, unknown>;
          if (data.metrics) setMetrics(data.metrics as Metrics);
          const initialEvents = (data.recent_events as SystemEvent[] | undefined) || [];
          setEvents(
            initialEvents
              .map((event) => ({ ...event, received_at: receivedAt }))
              .reverse(),
          );
          const count = Number(data.ws_connections || 0);
          setWsClients(count);
        } else if (type === 'event') {
          const data = payload.data as SystemEvent | undefined;
          if (data) {
            setEvents((current) =>
              appendUnique(current, { ...data, received_at: receivedAt }),
            );
          }
        } else if (type === 'race.attempt') {
          const data = payload.data as LiveRaceAttempt | undefined;
          if (data) {
            const success = data.status === 'success';
            const enriched: LiveRaceAttempt = {
              ...data,
              id: data.id ?? `live-${data.run_no ?? 'race'}-${data.bot_id ?? Date.now()}`,
              event_type: 'race.attempt',
              category: 'race',
              level: success ? 'success' : 'warning',
              message: `${data.bot_id ?? 'BOT'} ${
                success ? '抢购成功' : '抢购失败'
              }${data.order_no ? ` · ${data.order_no}` : ''}${
                data.failure_reason ? ` · ${data.failure_reason}` : ''
              }`,
              source: 'race-lab',
              payload: { ...data },
              created_at: data.created_at || new Date().toISOString(),
              received_at: receivedAt,
            };
            setEvents((current) => appendUnique(current, enriched));
            setRaceAttempts((current) => [enriched, ...current].slice(0, 220));
          }
        } else if (type === 'metrics') {
          const data = payload.data as Metrics | undefined;
          if (data) setMetrics(data);
        } else if (type === 'presence') {
          const data = (payload.data || {}) as Record<string, unknown>;
          const count = Number(data.ws_connections || 0);
          setWsClients(count);
          setMetrics((current) =>
            current ? { ...current, ws_connections: count } : current,
          );
        } else if (type === 'pong') {
          if (pingSentRef.current !== null) {
            setLatencyMs(Math.round(performance.now() - pingSentRef.current));
            pingSentRef.current = null;
          }
        }
      };
      socket.onerror = () => {
        if (!disposed) setStatus('closed');
      };
      socket.onclose = () => {
        if (disposed) return;
        clearHeartbeat();
        setStatus('closed');
        const delay = Math.min(15000, 900 * 2 ** retry);
        retry += 1;
        retryTimer = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      clearHeartbeat();
      if (socket) {
        socket.onclose = null;
        socket.close();
      }
    };
  }, [connectionEpoch]);

  const value = useMemo(
    () => ({
      status,
      events,
      raceAttempts,
      metrics,
      latencyMs,
      lastMessageAt,
      wsClients,
      reconnect,
    }),
    [
      status,
      events,
      raceAttempts,
      metrics,
      latencyMs,
      lastMessageAt,
      wsClients,
      reconnect,
    ],
  );

  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLive(): LiveContextValue {
  const context = useContext(LiveContext);
  if (!context) throw new Error('useLive must be used inside LiveProvider');
  return context;
}
