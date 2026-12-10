import type { Server } from 'bun';
import type { Database } from 'bun:sqlite';

export interface WsData {
  userId: string;
  sessionId: string;
}

export type AppServer = Server<WsData>;

export interface AppContext {
  db: Database;
  sessionTtlDays: number;
  publicDir: string;
  ownerBootstrapSecret?: string;
}
