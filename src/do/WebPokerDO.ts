import { DurableObject } from "cloudflare:workers";
// @ts-ignore - legacy CommonJS poker room manager pulled from the poker-web-app branch.
import roomManagerModule from "../../web/server/roomManager.js";

type RoomManager = {
  createRoom(input: { playerName?: string; socketId: string }): any;
  joinRoom(input: {
    roomCode?: string;
    playerName?: string;
    playerId?: string;
    socketId: string;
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
  ): any;
  leaveRoom(roomCode: string, playerId: string): any;
  handleDisconnect(socketId: string): any;
  serializeRoomForPlayer(room: any, playerId: string): any;
};

const { createRoomManager } = roomManagerModule as {
  createRoomManager: (options: { onRoomUpdate: (room: any) => void }) => RoomManager;
};

type ClientMessage = {
  event?: string;
  data?: Record<string, unknown>;
  requestId?: string;
};

export class WebPokerDO extends DurableObject<Env> {
  private readonly sockets = new Map<string, WebSocket>();
  private readonly roomManager: RoomManager;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.roomManager = createRoomManager({
      onRoomUpdate: (room: any) => this.onRoomUpdate(room),
    });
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

  private onRoomUpdate(room: any): void {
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
    try {
      this.roomManager.handleDisconnect(socketId);
    } catch (error) {
      console.error("Web game disconnect failed:", error);
    }
  }

  private handleMessage(socketId: string, raw: string | ArrayBuffer): void {
    const text = typeof raw === "string" ? raw : new TextDecoder().decode(raw);
    let message: ClientMessage;
    try {
      message = JSON.parse(text) as ClientMessage;
    } catch {
      return;
    }
    const event = message.event;
    const data = message.data ?? {};
    const requestId = message.requestId;

    try {
      if (event === "create_room") {
        const res = this.roomManager.createRoom({
          playerName: data.playerName as string | undefined,
          socketId,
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

      if (event === "join_room") {
        const res = this.roomManager.joinRoom({
          roomCode: data.roomCode as string | undefined,
          playerName: data.playerName as string | undefined,
          playerId: data.playerId as string | undefined,
          socketId,
        });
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

      if (event === "reconnect_room") {
        const res = this.roomManager.joinRoom({
          roomCode: data.roomCode as string | undefined,
          playerName: data.playerName as string | undefined,
          playerId: data.playerId as string | undefined,
          socketId,
        });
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
        const res = this.roomManager.handlePlayerAction(
          data.roomCode as string,
          data.playerId as string,
          data.action as string,
          typeof data.amount === "number" ? data.amount : 0,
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

    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    const socketId = `sock_${crypto.randomUUID()}`;
    server.accept();
    this.sockets.set(socketId, server);

    server.addEventListener("message", (event) => {
      this.handleMessage(socketId, event.data as string | ArrayBuffer);
    });
    server.addEventListener("close", () => this.handleClose(socketId));
    server.addEventListener("error", () => this.handleClose(socketId));

    return new Response(null, { status: 101, webSocket: client });
  }
}
