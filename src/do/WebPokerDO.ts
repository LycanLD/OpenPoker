import { DurableObject } from "cloudflare:workers";
// @ts-ignore - legacy CommonJS poker room manager pulled from the poker-web-app branch.
import roomManagerModule from "../../web/server/roomManager.js";

type RoomManager = {
  createRoom(input: {
    playerName?: string;
    socketId: string;
    accountId?: string | null;
    startingChips?: number;
    gameType?: string;
  }): any;
  joinRoom(input: {
    roomCode?: string;
    playerName?: string;
    playerId?: string;
    socketId: string;
    accountId?: string | null;
    startingChips?: number;
  }): any;
  addBot(roomCode: string, requesterId: string): any;
  removeBot(roomCode: string, requesterId: string, botId: string): any;
  startHand(roomCode: string, requesterId: string): any;
  rebuyPlayer(roomCode: string, playerId: string): any;
  handlePlayerAction(
    roomCode: string,
    playerId: string,
    action: string,
    amount?: number,
    options?: { cards?: string[] },
  ): any;
  leaveRoom(roomCode: string, playerId: string): any;
  handleDisconnect(socketId: string): any;
  getRoomCount(): number;
  serializeRoomForPlayer(room: any, playerId: string): any;
  serializeRooms(): string;
  restoreRooms(raw: string): void;
};

const { createRoomManager } = roomManagerModule as {
  createRoomManager: (options: {
    onRoomUpdate: (room: any) => void;
    onRoomsChanged?: () => void;
  }) => RoomManager;
};

type ClientMessage = {
  event?: string;
  data?: Record<string, unknown>;
  requestId?: string;
};

type Identity = {
  userId: string;
  displayName: string;
  guest: boolean;
};

const MAX_MESSAGE_BYTES = 8_192;
const MAX_ROOMS = 100;
const MAX_MESSAGES_PER_WINDOW = 80;
const RATE_WINDOW_MS = 10_000;
const GUEST_STARTING_CHIPS = 500;

export class WebPokerDO extends DurableObject<Env> {
  private readonly sockets = new Map<string, WebSocket>();
  private readonly identities = new Map<string, Identity>();
  private readonly messageBuckets = new Map<string, { count: number; resetAt: number }>();
  private readonly recordedHands = new Set<string>();
  private readonly roomManager: RoomManager;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.roomManager = createRoomManager({
      onRoomUpdate: (room: any) => this.onRoomUpdate(room),
      onRoomsChanged: () => this.persistRooms(),
    });

    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS web_game_state (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          state_json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `);
      const rows = this.ctx.storage.sql
        .exec<{ state_json: string }>("SELECT state_json FROM web_game_state WHERE id = 1")
        .toArray();
      if (rows[0]?.state_json) {
        try {
          this.roomManager.restoreRooms(rows[0].state_json);
        } catch (error) {
          console.error("Web game state restore failed:", error);
        }
      }
    });
  }

  private persistRooms(): void {
    try {
      const snapshot = this.roomManager.serializeRooms();
      this.ctx.storage.sql.exec(
        `INSERT INTO web_game_state (id, state_json, updated_at) VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`,
        snapshot,
        Date.now(),
      );
    } catch (error) {
      console.error("Web game state persist failed:", error);
    }
  }

  private send(ws: WebSocket, payload: unknown): void {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Socket may already be closing.
    }
  }

  private respond(socketId: string, requestId: string | undefined, data: unknown): void {
    if (!requestId) return;
    const ws = this.sockets.get(socketId);
    if (ws) this.send(ws, { event: "response", requestId, data });
  }

  private allowMessage(socketId: string): boolean {
    const now = Date.now();
    const bucket = this.messageBuckets.get(socketId);
    if (!bucket || now >= bucket.resetAt) {
      this.messageBuckets.set(socketId, { count: 1, resetAt: now + RATE_WINDOW_MS });
      return true;
    }
    if (bucket.count >= MAX_MESSAGES_PER_WINDOW) return false;
    bucket.count += 1;
    return true;
  }

  private recordHandStats(room: any): void {
    const game = room.game;
    if (game.stage !== "SHOWDOWN" || !game.showdownResult) return;
    const payouts = game.showdownResult.payouts || {};
    for (const player of game.seats) {
      if (!player || player.isBot || !player.accountId || player.accountId.startsWith("guest_")) continue;
      const key = `${room.code}:${game.handNumber}:${player.accountId}`;
      if (this.recordedHands.has(key)) continue;
      this.recordedHands.add(key);
      const payout = Number(payouts[player.id] || 0);
      const net = game.showdownResult.net?.[player.id] ?? payout - Number(player.totalContribution || 0);
      const won = net > 0 ? 1 : 0;
      const id = `wg_${key}`;
      this.ctx.waitUntil(
        this.env.DB.prepare(
          `INSERT OR IGNORE INTO web_game_hand_results
            (id, user_id, room_code, hand_number, net, won, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
          .bind(id, player.accountId, room.code, game.handNumber, net, won, Date.now())
          .run()
          .catch((error: unknown) => console.error("Web game stats write failed:", error)),
      );
    }
  }

  private onRoomUpdate(room: any): void {
    this.recordHandStats(room);
    for (const player of room.game.seats) {
      if (!player || player.isBot || !player.socketId || !player.connected) continue;
      const ws = this.sockets.get(player.socketId);
      if (!ws) continue;
      const state = this.roomManager.serializeRoomForPlayer(room, player.id);
      this.send(ws, { event: "game_state", data: state });
    }
  }

  private handleClose(socketId: string): void {
    if (!this.sockets.delete(socketId)) return;
    this.identities.delete(socketId);
    this.messageBuckets.delete(socketId);
    try {
      this.roomManager.handleDisconnect(socketId);
    } catch (error) {
      console.error("Web game disconnect failed:", error);
    }
  }

  private handleMessage(socketId: string, raw: string | ArrayBuffer): void {
    const text = typeof raw === "string" ? raw : new TextDecoder().decode(raw);
    if (text.length > MAX_MESSAGE_BYTES) {
      this.respond(socketId, undefined, { ok: false, error: "Tin nhắn quá lớn." });
      return;
    }

    let message: ClientMessage;
    try {
      message = JSON.parse(text) as ClientMessage;
    } catch {
      return;
    }
    const event = message.event;
    const requestId = message.requestId;
    if (!this.allowMessage(socketId)) {
      this.respond(socketId, requestId, { ok: false, error: "Thao tác quá nhanh, hãy thử lại sau." });
      return;
    }

    const identity = this.identities.get(socketId);
    if (!identity) {
      this.respond(socketId, requestId, { ok: false, error: "Phiên đăng nhập không hợp lệ." });
      return;
    }
    const data = message.data ?? {};

    try {
      if (event === "create_room") {
        if (this.roomManager.getRoomCount() >= MAX_ROOMS) {
          this.respond(socketId, requestId, {
            ok: false,
            error: "Máy chủ đang có quá nhiều phòng, hãy thử lại sau.",
          });
          return;
        }
        const res = this.roomManager.createRoom({
          playerName: identity.displayName,
          socketId,
          accountId: identity.userId,
          startingChips: identity.guest ? GUEST_STARTING_CHIPS : undefined,
          gameType: typeof data.gameType === "string" ? data.gameType : "holdem",
        });
        this.respond(
          socketId,
          requestId,
          res.ok
            ? {
                ok: true,
                roomCode: res.room.code,
                playerId: res.player.id,
                state: this.roomManager.serializeRoomForPlayer(res.room, res.player.id),
              }
            : res,
        );
        return;
      }

      if (event === "join_room" || event === "reconnect_room") {
        const res = this.roomManager.joinRoom({
          roomCode: data.roomCode as string | undefined,
          playerName: identity.displayName,
          playerId: data.playerId as string | undefined,
          socketId,
          accountId: identity.userId,
          startingChips: identity.guest ? GUEST_STARTING_CHIPS : undefined,
        });
        if (event === "reconnect_room") {
          if (res.ok && res.reconnected) {
            this.respond(socketId, requestId, {
              ok: true,
              roomCode: res.room.code,
              playerId: res.player.id,
              state: this.roomManager.serializeRoomForPlayer(res.room, res.player.id),
            });
          } else {
            if (res.ok && res.room && res.player) {
              this.roomManager.leaveRoom(res.room.code, res.player.id);
            }
            this.respond(socketId, requestId, {
              ok: false,
              error: res.error || "Phiên chơi cũ không còn tồn tại.",
            });
          }
          return;
        }
        this.respond(
          socketId,
          requestId,
          res.ok
            ? {
                ok: true,
                roomCode: res.room.code,
                playerId: res.player.id,
                reconnected: Boolean(res.reconnected),
                state: this.roomManager.serializeRoomForPlayer(res.room, res.player.id),
              }
            : res,
        );
        return;
      }

      if (event === "add_bot") {
        const res = this.roomManager.addBot(data.roomCode as string, data.playerId as string);
        this.respond(socketId, requestId, { ok: res.ok, error: res.error });
        return;
      }

      if (event === "remove_bot") {
        const res = this.roomManager.removeBot(
          data.roomCode as string,
          data.playerId as string,
          data.botId as string,
        );
        this.respond(socketId, requestId, { ok: res.ok, error: res.error });
        return;
      }

      if (event === "start_game") {
        const res = this.roomManager.startHand(data.roomCode as string, data.playerId as string);
        this.respond(socketId, requestId, { ok: res.ok, error: res.error });
        return;
      }

      if (event === "rebuy") {
        const res = this.roomManager.rebuyPlayer(
          data.roomCode as string,
          data.playerId as string,
        );
        this.respond(socketId, requestId, { ok: res.ok, error: res.error });
        return;
      }

      if (event === "player_action") {
        const cards = Array.isArray(data.cards) ? (data.cards as unknown[]).filter((c): c is string => typeof c === "string") : [];
        const res = this.roomManager.handlePlayerAction(
          data.roomCode as string,
          data.playerId as string,
          data.action as string,
          typeof data.amount === "number" ? data.amount : 0,
          { cards },
        );
        this.respond(socketId, requestId, { ok: res.ok, error: res.error });
        return;
      }

      if (event === "leave_room") {
        const res = this.roomManager.leaveRoom(data.roomCode as string, data.playerId as string);
        this.respond(socketId, requestId, { ok: Boolean(res.ok) });
        return;
      }

      this.respond(socketId, requestId, { ok: false, error: "Sự kiện không hợp lệ." });
    } catch (error) {
      console.error("Web game event failed:", event, error);
      this.respond(socketId, requestId, {
        ok: false,
        error: "Máy chủ gặp lỗi khi xử lý yêu cầu.",
      });
    }
  }

  override async fetch(request: Request): Promise<Response> {
    const upgrade = request.headers.get("Upgrade");
    if (!upgrade || upgrade.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket upgrade request.", { status: 426 });
    }
    const userId = request.headers.get("x-openpoker-user-id");
    const displayName = request.headers.get("x-openpoker-display-name");
    const guest = request.headers.get("x-openpoker-guest") === "1";
    if (!userId || !displayName) {
      return new Response("Missing user identity.", { status: 401 });
    }

    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    const socketId = `sock_${crypto.randomUUID()}`;
    this.sockets.set(socketId, server);
    this.identities.set(socketId, { userId, displayName, guest });
    server.accept();

    server.addEventListener("message", (event) => {
      this.handleMessage(socketId, event.data as string | ArrayBuffer);
    });
    server.addEventListener("close", () => this.handleClose(socketId));
    server.addEventListener("error", () => this.handleClose(socketId));

    return new Response(null, { status: 101, webSocket: client });
  }
}
