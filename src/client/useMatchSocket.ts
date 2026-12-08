import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, ServerMessage } from '../shared/social';

export type SocketStatus = 'connecting' | 'open' | 'closed';

/**
 * One live connection to `/ws`, kept alive with backoff while the screen is mounted.
 * The server restores an in-progress match on reconnect, so callers only need to
 * replay their queue request when appropriate.
 */
export function useMatchSocket(onMessage: (message: ServerMessage) => void): {
  status: SocketStatus;
  send: (message: ClientMessage) => boolean;
} {
  const handlerRef = useRef(onMessage);
  handlerRef.current = onMessage;
  const socketRef = useRef<WebSocket | null>(null);
  const [status, setStatus] = useState<SocketStatus>('connecting');

  useEffect(() => {
    let disposed = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    function connect() {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      socketRef.current = socket;
      setStatus('connecting');

      socket.onopen = () => {
        attempt = 0;
        if (!disposed) setStatus('open');
      };
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data)) as ServerMessage;
          if (message && typeof message === 'object' && typeof message.type === 'string') {
            handlerRef.current(message);
          }
        } catch {
          // Ignore malformed frames; the server only sends JSON.
        }
      };
      socket.onclose = () => {
        if (socketRef.current === socket) socketRef.current = null;
        if (disposed) return;
        setStatus('closed');
        const delay = Math.min(8000, 500 * 2 ** attempt);
        attempt += 1;
        retryTimer = setTimeout(connect, delay);
      };
      socket.onerror = () => socket.close();
    }

    connect();
    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      const socket = socketRef.current;
      socketRef.current = null;
      socket?.close();
    };
  }, []);

  const send = useCallback((message: ClientMessage): boolean => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(message));
    return true;
  }, []);

  return { status, send };
}
