import { createServer } from "node:http";

const host = process.env.STUDIOFLOW_ROOM_HOST ?? "127.0.0.1";
const port = Number(process.env.STUDIOFLOW_ROOM_PORT ?? 8788);
const rooms = new Map();

// Per-show invite codes (mirror of the production D1 relay): one active code
// at a time; a fresh code is minted once the previous show is closed.
const ROOM_CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const roomCodes = new Map(); // code -> { code, roomId, status, createdAt }

function generateRoomCode(length = 8) {
  let code = "";
  for (let index = 0; index < length; index += 1) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

function ensureActiveRoomCode() {
  for (const entry of roomCodes.values()) {
    if (entry.status === "active") return entry;
  }
  const code = generateRoomCode();
  const entry = { code, roomId: `show-${code}`, status: "active", createdAt: Date.now() };
  roomCodes.set(code, entry);
  return entry;
}

function getRoom(roomId) {
  const key = String(roomId || "studio");
  const existingRoom = rooms.get(key);
  if (existingRoom) return existingRoom;
  const room = {
    clients: new Set(),
    guests: new Map(),
    signals: []
  };
  rooms.set(key, room);
  return room;
}

function json(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "access-control-allow-headers": "content-type",
    "access-control-allow-methods": "GET,POST,DELETE,OPTIONS",
    "access-control-allow-origin": "*",
    "content-type": "application/json"
  });
  res.end(JSON.stringify(payload));
}

function sendEvent(res, eventName, payload) {
  res.write(`event: ${eventName}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function broadcast(room, eventName, payload) {
  room.clients.forEach((client) => sendEvent(client, eventName, payload));
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function cleanGuests(room) {
  const now = Date.now();
  room.guests.forEach((guest, guestId) => {
    if (!guest.waiting || now - guest.lastSeen > 15000) room.guests.delete(guestId);
  });
}

function publicGuests(room) {
  cleanGuests(room);
  return Array.from(room.guests.values()).sort((a, b) => b.joinedAt - a.joinedAt);
}

function publicRoomStatus(roomId, room) {
  const guests = publicGuests(room);
  return {
    clientCount: room.clients.size,
    guestCount: guests.length,
    guests,
    roomId,
    signalCount: room.signals.length,
    recentSignals: room.signals.slice(-12).map((signal) => ({
      guestId: signal.guestId ?? "",
      type: signal.type
    }))
  };
}

const server = createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    json(res, 204, {});
    return;
  }

  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? `${host}:${port}`}`);
  const parts = url.pathname.split("/").filter(Boolean);

  try {
    if (req.method === "GET" && url.pathname === "/api/room/health") {
      json(res, 200, { ok: true });
      return;
    }

    // Per-show invite codes: unique guest code per show, expires when the
    // host closes the show (same API shape as the production D1 relay).
    if (url.pathname === "/api/room-codes/current" && req.method === "GET") {
      const entry = ensureActiveRoomCode();
      json(res, 200, { code: entry.code, roomId: entry.roomId, status: entry.status, createdAt: entry.createdAt });
      return;
    }
    if (url.pathname === "/api/room-codes/current/close" && req.method === "POST") {
      let closed = 0;
      roomCodes.forEach((entry) => {
        if (entry.status === "active") {
          entry.status = "ended";
          closed += 1;
        }
      });
      json(res, 200, { ok: true, closed });
      return;
    }
    const roomCodeMatch = url.pathname.match(/^\/api\/room-codes\/([^/]+)$/);
    if (roomCodeMatch && req.method === "GET") {
      const code = decodeURIComponent(roomCodeMatch[1]);
      const entry = roomCodes.get(code);
      if (!entry || entry.status !== "active") {
        json(res, 200, { valid: false, reason: entry ? "show-ended" : "not-found" });
        return;
      }
      json(res, 200, { valid: true, code: entry.code, roomId: entry.roomId });
      return;
    }

    if (parts[0] === "api" && parts[1] === "rooms" && parts[2]) {
      const roomId = decodeURIComponent(parts[2]);
      const room = getRoom(roomId);

      if (req.method === "GET" && parts[3] === "status") {
        json(res, 200, publicRoomStatus(roomId, room));
        return;
      }

      if (req.method === "GET" && parts[3] === "events") {
        res.writeHead(200, {
          "access-control-allow-origin": "*",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
          "content-type": "text/event-stream"
        });
        room.clients.add(res);
        sendEvent(res, "guests", { guests: publicGuests(room) });
        req.on("close", () => room.clients.delete(res));
        return;
      }

      if (req.method === "GET" && parts[3] === "guests") {
        json(res, 200, { guests: publicGuests(room) });
        return;
      }

      if (req.method === "POST" && parts[3] === "guests") {
        const guest = await readJson(req);
        if (!guest.id) {
          json(res, 400, { error: "Guest id is required." });
          return;
        }
        room.guests.set(String(guest.id), {
          cameraEnabled: Boolean(guest.cameraEnabled),
          displayName: String(guest.displayName ?? "Guest"),
          headline: String(guest.headline ?? ""),
          id: String(guest.id),
          joinedAt: Number(guest.joinedAt ?? Date.now()),
          lastSeen: Number(guest.lastSeen ?? Date.now()),
          micEnabled: Boolean(guest.micEnabled),
          screenSharing: Boolean(guest.screenSharing),
          waiting: Boolean(guest.waiting)
        });
        const guests = publicGuests(room);
        broadcast(room, "guests", { guests });
        json(res, 200, { guests });
        return;
      }

      if (req.method === "DELETE" && parts[3] === "guests" && parts[4]) {
        room.guests.delete(decodeURIComponent(parts[4]));
        const guests = publicGuests(room);
        broadcast(room, "guests", { guests });
        json(res, 200, { guests });
        return;
      }

      if (req.method === "POST" && parts[3] === "signals") {
        const message = await readJson(req);
        const signal = { ...message, roomId };
        room.signals.push(signal);
        if (room.signals.length > 200) room.signals.splice(0, room.signals.length - 200);
        broadcast(room, "signal", signal);
        broadcast(room, "status", publicRoomStatus(roomId, room));
        json(res, 200, { ok: true });
        return;
      }
    }

    json(res, 404, { error: "Not found." });
  } catch (error) {
    json(res, 400, { error: error instanceof Error ? error.message : "Bad request." });
  }
});

server.listen(port, host, () => {
  console.log(`StudioFlow room server listening at http://${host}:${port}`);
});
