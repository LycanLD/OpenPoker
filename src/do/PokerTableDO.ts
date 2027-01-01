import { DurableObject } from "cloudflare:workers";
import {
  act,
  addPlayer,
  autoActForTimeout,
  beginHand,
  closeTable,
  createTableState,
  playerView,
  removePlayerBySession,
  scheduleNextHandIfReady,
  setSittingOut,
  startTable,
  tableSummary,
  PokerError,
  type CashoutResult,
  type JoinResult,
} from "../poker/engine";
import type {
  HandResult,
  PlayerAction,
  PlayerView,
  TableConfig,
  TableState,
  TableSummary,
} from "../poker/types";

type StoredStateRow = { state_json: string };
type CashoutRow = { session_id: string; user_id: string; amount: number; created_at: number };
type Attachment = { userId: string; connectedAt: number };

type ClientMessage =
  | { type: "action"; action: PlayerAction; requestId?: string }
  | { type: "start"; requestId?: string }
  | { type: "sit_out"; sittingOut: boolean; requestId?: string }
  | { type: "resync"; requestId?: string }
  | { type: "ping" };

type ActionResponse = { ok: true } | { ok: false; code: string; message: string };

function errorResponse(error: unknown): ActionResponse {
  if (error instanceof PokerError) return { ok: false, code: error.code, message: error.message };
  console.error("Table action failed:", error);
  return { ok: false, code: "INTERNAL_ERROR", message: "An unexpected error occurred." };
}

export class PokerTableDO extends DurableObject<Env> {
  private state: TableState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS table_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          state_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS hand_history (
          id TEXT PRIMARY KEY NOT NULL,
          hand_number INTEGER NOT NULL,
          ended_at INTEGER NOT NULL,
          summary_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS cashout_outbox (
          session_id TEXT PRIMARY KEY NOT NULL,
          user_id TEXT NOT NULL,
          amount INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        );
      `);
      const rows = this.ctx.storage.sql
        .exec<StoredStateRow>("SELECT state_json FROM table_state WHERE id = 1")
        .toArray();
      if (rows[0]) {
        this.state = JSON.parse(rows[0].state_json) as TableState;
      }
    });
  }

  private requireState(): TableState {
    if (!this.state) throw new PokerError("TABLE_NOT_INITIALIZED", "Table has not been initialized.");
    return this.state;
  }

  private saveState(state: TableState): void {
    this.state = state;
    this.ctx.storage.sql.exec(
      `INSERT INTO table_state (id, state_json, updated_at) VALUES (1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`,
      JSON.stringify(state),
      state.updatedAt,
    );
  }

  private recordHistory(state: TableState): void {
    const result = state.lastResult;
    if (!result) return;
    this.ctx.storage.sql.exec(
      `INSERT INTO hand_history (id, hand_number, ended_at, summary_json)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         hand_number = excluded.hand_number,
         ended_at = excluded.ended_at,
         summary_json = excluded.summary_json`,
      `${state.config.id}:${result.handNumber}`,
      result.handNumber,
      result.endedAt,
      JSON.stringify(result),
    );
    this.ctx.storage.sql.exec(
      `DELETE FROM hand_history WHERE id NOT IN (
        SELECT id FROM hand_history ORDER BY ended_at DESC LIMIT 200
      )`,
    );
  }

  private async syncAlarm(state: TableState): Promise<void> {
    if (state.phase === "in_hand" && state.actionDeadline !== null) {
      await this.ctx.storage.setAlarm(state.actionDeadline);
    } else if (state.phase === "between_hands" && state.nextHandAt !== null) {
      await this.ctx.storage.setAlarm(state.nextHandAt);
    } else {
      await this.ctx.storage.deleteAlarm();
    }
  }

  private async persistAndSync(state: TableState, options: { broadcast?: boolean } = {}): Promise<void> {
    this.saveState(state);
    if (state.lastResult) this.recordHistory(state);
    await this.syncAlarm(state);
    if (options.broadcast !== false) this.broadcast();
  }

  private sendTo(ws: WebSocket, payload: unknown): void {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // The socket may already be closing.
    }
  }

  private sendState(ws: WebSocket): void {
    const state = this.state;
    if (!state) return;
    try {
      const attachment = ws.deserializeAttachment() as Attachment | null;
      if (!attachment?.userId) return;
      if (!state.players.some((player) => player.userId === attachment.userId)) return;
      const view = playerView(state, attachment.userId);
      this.sendTo(ws, { type: "state", serverTime: Date.now(), state: view });
    } catch {
      // Ignore sockets that closed during the send.
    }
  }

  private broadcast(except?: WebSocket): void {
    for (const ws of this.ctx.getWebSockets()) {
      if (except && ws === except) continue;
      this.sendState(ws);
    }
  }

  private sendError(ws: WebSocket, code: string, message: string, requestId?: string): void {
    this.sendTo(ws, { type: "error", code, message, requestId });
  }

  private sendAck(ws: WebSocket, requestId?: string): void {
    if (requestId) this.sendTo(ws, { type: "ack", requestId });
  }

  private closeUserSockets(userId: string, code: number, reason: string): void {
    for (const ws of this.ctx.getWebSockets()) {
      try {
        const attachment = ws.deserializeAttachment() as Attachment | null;
        if (attachment?.userId === userId) ws.close(code, reason);
      } catch {
        // Ignore.
      }
    }
  }

  async initTable(config: TableConfig): Promise<TableSummary> {
    if (this.state) return tableSummary(this.state);
    const state = createTableState(config, Date.now());
    this.saveState(state);
    return tableSummary(state);
  }

  async getSummary(): Promise<TableSummary | null> {
    return this.state ? tableSummary(this.state) : null;
  }

  async getPlayerView(userId: string): Promise<PlayerView> {
    return playerView(this.requireState(), userId);
  }

  async joinTable(input: {
    sessionId: string;
    userId: string;
    displayName: string;
    amount: number;
    seat?: number;
  }): Promise<JoinResult> {
    const state = this.requireState();
    const now = Date.now();

    const cashout = this.ctx.storage.sql
      .exec<CashoutRow>("SELECT session_id, user_id, amount, created_at FROM cashout_outbox WHERE session_id = ?", input.sessionId)
      .toArray()[0];
    if (cashout) {
      return { ok: false, code: "SESSION_CLOSED", message: "This buy-in has already been cashed out." };
    }

    const result = addPlayer(
      state,
      {
        userId: input.userId,
        displayName: input.displayName,
        sessionId: input.sessionId,
        stack: input.amount,
        seat: input.seat,
      },
      now,
    );
    if (!result.ok) return result;
    if (!result.alreadySeated) {
      scheduleNextHandIfReady(state, now);
      await this.persistAndSync(state);
    }
    return result;
  }

  async startByUser(userId: string): Promise<ActionResponse> {
    const state = this.requireState();
    try {
      startTable(state, userId, Date.now());
      await this.persistAndSync(state);
      return { ok: true };
    } catch (error) {
      return errorResponse(error);
    }
  }

  async setSitOut(userId: string, sittingOut: boolean): Promise<ActionResponse> {
    const state = this.requireState();
    try {
      setSittingOut(state, userId, sittingOut, Date.now());
      await this.persistAndSync(state);
      return { ok: true };
    } catch (error) {
      return errorResponse(error);
    }
  }

  async closeByUser(userId: string): Promise<ActionResponse> {
    const state = this.requireState();
    try {
      closeTable(state, userId, Date.now());
      await this.persistAndSync(state);
      return { ok: true };
    } catch (error) {
      return errorResponse(error);
    }
  }

  async cashOut(sessionId: string): Promise<CashoutResult> {
    const state = this.requireState();
    const existing = this.ctx.storage.sql
      .exec<CashoutRow>(
        "SELECT session_id, user_id, amount, created_at FROM cashout_outbox WHERE session_id = ?",
        sessionId,
      )
      .toArray()[0];
    if (existing) {
      return { ok: true, sessionId: existing.session_id, userId: existing.user_id, amount: existing.amount };
    }
    if (state.phase === "in_hand") {
      return { ok: false, code: "HAND_IN_PROGRESS", message: "Finish the current hand before leaving." };
    }
    const player = state.players.find((candidate) => candidate.sessionId === sessionId);
    if (!player) {
      return { ok: false, code: "NOT_SEATED", message: "No active seat exists for this buy-in." };
    }
    const now = Date.now();
    const amount = player.stack;
    const userId = player.userId;
    this.ctx.storage.sql.exec(
      `INSERT INTO cashout_outbox (session_id, user_id, amount, created_at) VALUES (?, ?, ?, ?)`,
      sessionId,
      userId,
      amount,
      now,
    );
    removePlayerBySession(state, sessionId, now);
    await this.persistAndSync(state);
    this.closeUserSockets(userId, 4001, "Left table");
    return { ok: true, sessionId, userId, amount };
  }

  async ackCashout(sessionId: string): Promise<void> {
    this.ctx.storage.sql.exec("DELETE FROM cashout_outbox WHERE session_id = ?", sessionId);
  }

  async getCashout(sessionId: string): Promise<{ sessionId: string; userId: string; amount: number; createdAt: number } | null> {
    const row = this.ctx.storage.sql
      .exec<CashoutRow>(
        "SELECT session_id, user_id, amount, created_at FROM cashout_outbox WHERE session_id = ?",
        sessionId,
      )
      .toArray()[0];
    if (!row) return null;
    return { sessionId: row.session_id, userId: row.user_id, amount: row.amount, createdAt: row.created_at };
  }

  async getHistory(limit = 50): Promise<HandResult[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const rows = this.ctx.storage.sql
      .exec<{ summary_json: string }>(
        "SELECT summary_json FROM hand_history ORDER BY ended_at DESC LIMIT ?",
        safeLimit,
      )
      .toArray();
    return rows.map((row) => JSON.parse(row.summary_json) as HandResult);
  }

  override async fetch(request: Request): Promise<Response> {
    const upgrade = request.headers.get("Upgrade");
    if (!upgrade || upgrade.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket upgrade request.", { status: 426 });
    }
    const state = this.requireState();
    if (state.phase === "closed") {
      return new Response("This table is closed.", { status: 410 });
    }
    const userId = request.headers.get("x-openpoker-user-id");
    if (!userId) return new Response("Missing user identity.", { status: 401 });
    const player = state.players.find((candidate) => candidate.userId === userId);
    if (!player) return new Response("You are not seated at this table.", { status: 403 });

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ userId, connectedAt: Date.now() } satisfies Attachment);

    if (!player.connected) {
      player.connected = true;
      this.saveState(state);
    }
    this.sendState(server);
    this.broadcast(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") {
      this.sendError(ws, "INVALID_MESSAGE", "Messages must be JSON text.");
      return;
    }
    let parsed: ClientMessage;
    try {
      parsed = JSON.parse(message) as ClientMessage;
    } catch {
      this.sendError(ws, "INVALID_JSON", "Message must be valid JSON.");
      return;
    }
    const attachment = ws.deserializeAttachment() as Attachment | null;
    if (!attachment?.userId) {
      this.sendError(ws, "UNAUTHENTICATED", "Connection has no identity.");
      return;
    }
    const userId = attachment.userId;
    const requestId = "requestId" in parsed && typeof parsed.requestId === "string" ? parsed.requestId : undefined;

    if (parsed.type === "ping") {
      this.sendTo(ws, { type: "pong", serverTime: Date.now() });
      return;
    }
    if (parsed.type === "resync") {
      this.sendState(ws);
      this.sendAck(ws, requestId);
      return;
    }

    const state = this.requireState();
    const now = Date.now();

    try {
      if (parsed.type === "action") {
        if (!parsed.action || typeof parsed.action !== "object" || typeof parsed.action.type !== "string") {
          this.sendError(ws, "INVALID_ACTION", "Action payload is invalid.", requestId);
          return;
        }
        act(state, userId, parsed.action, now);
        await this.persistAndSync(state);
        this.sendAck(ws, requestId);
        return;
      }

      if (parsed.type === "start") {
        startTable(state, userId, now);
        await this.persistAndSync(state);
        this.sendAck(ws, requestId);
        return;
      }

      if (parsed.type === "sit_out") {
        if (typeof parsed.sittingOut !== "boolean") {
          this.sendError(ws, "INVALID_INPUT", "sittingOut must be a boolean.", requestId);
          return;
        }
        setSittingOut(state, userId, parsed.sittingOut, now);
        await this.persistAndSync(state);
        this.sendAck(ws, requestId);
        return;
      }

      this.sendError(ws, "UNKNOWN_MESSAGE", "Unknown message type.", requestId);
    } catch (error) {
      if (error instanceof PokerError) {
        this.sendError(ws, error.code, error.message, requestId);
      } else {
        console.error("WebSocket action failed:", error);
        this.sendError(ws, "INTERNAL_ERROR", "An unexpected error occurred.", requestId);
      }
    }
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string, wasClean: boolean): Promise<void> {
    void wasClean;
    let userId: string | null = null;
    try {
      const attachment = ws.deserializeAttachment() as Attachment | null;
      userId = attachment?.userId ?? null;
      if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
        ws.close(code, reason);
      }
    } catch {
      // The socket may already be closed.
    }
    if (!userId || !this.state) return;
    const stillConnected = this.ctx.getWebSockets().some((candidate) => {
      if (candidate === ws) return false;
      try {
        const attachment = candidate.deserializeAttachment() as Attachment | null;
        return attachment?.userId === userId;
      } catch {
        return false;
      }
    });
    if (stillConnected) return;
    const player = this.state.players.find((candidate) => candidate.userId === userId);
    if (player && player.connected) {
      player.connected = false;
      this.saveState(this.state);
      this.broadcast();
    }
  }

  override async webSocketError(ws: WebSocket, error: unknown): Promise<void> {
    console.error("Table WebSocket error:", error);
    try {
      const attachment = ws.deserializeAttachment() as Attachment | null;
      const userId = attachment?.userId;
      if (!userId || !this.state) return;
      const player = this.state.players.find((candidate) => candidate.userId === userId);
      if (player && player.connected) {
        player.connected = false;
        this.saveState(this.state);
        this.broadcast();
      }
    } catch {
      // Ignore.
    }
  }

  override async alarm(): Promise<void> {
    const state = this.requireState();
    const now = Date.now();
    try {
      if (state.phase === "in_hand" && state.actionDeadline !== null) {
        if (now < state.actionDeadline) {
          await this.ctx.storage.setAlarm(state.actionDeadline);
          return;
        }
        autoActForTimeout(state, now);
        await this.persistAndSync(state);
        return;
      }

      if (state.phase === "between_hands" && state.nextHandAt !== null) {
        if (now < state.nextHandAt) {
          await this.ctx.storage.setAlarm(state.nextHandAt);
          return;
        }
        try {
          beginHand(state, now);
        } catch (error) {
          if (error instanceof PokerError && error.code === "NOT_ENOUGH_PLAYERS") {
            state.phase = "waiting";
            state.nextHandAt = null;
          } else {
            throw error;
          }
        }
        await this.persistAndSync(state);
        return;
      }

      await this.syncAlarm(state);
    } catch (error) {
      console.error("Table alarm failed:", error);
      // Best effort: try again shortly so a transient bug doesn't freeze the table.
      await this.ctx.storage.setAlarm(Date.now() + 5_000);
    }
  }
}
