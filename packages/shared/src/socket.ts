import type {
  Conversation,
  Message,
  MessageDeletedPayload,
  PresencePayload,
  ReadReceiptPayload,
  TypingPayload,
  WSEvent,
} from './types';

export type SocketStatus = 'disconnected' | 'connecting' | 'connected';

type EventMap = {
  status: SocketStatus;
  'message.created': Message;
  'message.updated': Message;
  'message.deleted': MessageDeletedPayload;
  'message.read': ReadReceiptPayload;
  'typing.start': TypingPayload;
  'typing.stop': TypingPayload;
  'user.online': PresencePayload;
  'user.offline': PresencePayload;
  'conversation.updated': Conversation;
  'conversation.removed': { conversation_id: number };
};

type Listener<K extends keyof EventMap> = (payload: EventMap[K]) => void;

export class FuntimeSocket {
  private baseUrl: string;
  private token: string | null = null;
  private ws: WebSocket | null = null;
  private stopped = false;
  private retryCount = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Map<keyof EventMap, Set<Listener<never>>>();

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  setBaseUrl(url: string) {
    this.baseUrl = url.replace(/\/+$/, '');
  }

  connect(token: string) {
    this.token = token;
    this.stopped = false;
    this.openSocket();
  }

  disconnect() {
    this.stopped = true;
    this.clearTimers();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.emit('status', 'disconnected');
  }

  on<K extends keyof EventMap>(event: K, fn: Listener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn as Listener<never>);
    return () => {
      set?.delete(fn as Listener<never>);
    };
  }

  sendTypingStart(conversationId: number) {
    this.send({ type: 'typing.start', conversation_id: conversationId });
  }

  sendTypingStop(conversationId: number) {
    this.send({ type: 'typing.stop', conversation_id: conversationId });
  }

  sendMarkRead(conversationId: number, messageId: number) {
    this.send({ type: 'message.read', conversation_id: conversationId, message_id: messageId });
  }

  private send(data: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    }
  }

  private emit<K extends keyof EventMap>(event: K, payload: EventMap[K]) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      (fn as Listener<K>)(payload);
    }
  }

  private openSocket() {
    if (!this.token || this.stopped) return;
    this.clearTimers();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }

    const wsBase = this.baseUrl.replace(/^http/i, 'ws');
    const url = `${wsBase}/v1/ws?token=${encodeURIComponent(this.token)}`;
    this.emit('status', 'connecting');

    const socket = new WebSocket(url);
    this.ws = socket;

    socket.onopen = () => {
      this.retryCount = 0;
      this.emit('status', 'connected');
      this.pingTimer = setInterval(() => {
        this.send({ type: 'ping' });
      }, 25000);
    };

    socket.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as WSEvent<unknown>;
        switch (parsed.type) {
          case 'message.created':
            this.emit('message.created', parsed.payload as Message);
            break;
          case 'message.updated':
            this.emit('message.updated', parsed.payload as Message);
            break;
          case 'message.deleted':
            this.emit('message.deleted', parsed.payload as MessageDeletedPayload);
            break;
          case 'message.read':
            this.emit('message.read', parsed.payload as ReadReceiptPayload);
            break;
          case 'typing.start':
            this.emit('typing.start', parsed.payload as TypingPayload);
            break;
          case 'typing.stop':
            this.emit('typing.stop', parsed.payload as TypingPayload);
            break;
          case 'user.online':
            this.emit('user.online', parsed.payload as PresencePayload);
            break;
          case 'user.offline':
            this.emit('user.offline', parsed.payload as PresencePayload);
            break;
          case 'conversation.updated':
            this.emit('conversation.updated', parsed.payload as Conversation);
            break;
          case 'conversation.removed':
            this.emit('conversation.removed', parsed.payload as { conversation_id: number });
            break;
        }
      } catch {
        // Ignore malformed frames
      }
    };

    socket.onclose = () => {
      this.clearTimers();
      this.emit('status', 'disconnected');
      if (!this.stopped) {
        const delayMs = Math.min(1000 * 2 ** this.retryCount, 15000);
        this.retryCount += 1;
        this.reconnectTimer = setTimeout(() => this.openSocket(), delayMs);
      }
    };
  }

  private clearTimers() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}
