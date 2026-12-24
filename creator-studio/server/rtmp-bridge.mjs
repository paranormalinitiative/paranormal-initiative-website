import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const host = process.env.STUDIOFLOW_RTMP_HOST ?? "127.0.0.1";
const port = Number(process.env.STUDIOFLOW_RTMP_PORT ?? 8789);
const ffmpegBin = process.env.FFMPEG_PATH ?? "ffmpeg";
const sessions = new Map();

function json(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "access-control-allow-headers": "content-type",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-origin": "*",
    "content-type": "application/json"
  });
  res.end(JSON.stringify(payload));
}

function isFfmpegAvailable() {
  const result = spawnSync(ffmpegBin, ["-version"], { stdio: "ignore" });
  return result.status === 0;
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function sanitizeDestination({ destinationName, streamKey, title, rtmpUrl }) {
  const cleanName = String(destinationName ?? "Custom RTMP").trim() || "Custom RTMP";
  const cleanTitle = String(title ?? "StudioFlow stream").trim() || "StudioFlow stream";
  const cleanUrl = String(rtmpUrl ?? "").trim();
  const cleanKey = String(streamKey ?? "").trim();

  if (!/^rtmps?:\/\//i.test(cleanUrl)) {
    throw new Error("RTMP server URL must start with rtmp:// or rtmps://.");
  }
  if (!cleanKey) {
    throw new Error("Stream key is required.");
  }

  return {
    destinationName: cleanName,
    rtmpUrl: cleanUrl.replace(/\/+$/, ""),
    startedAt: null,
    status: "ready",
    streamKey: cleanKey,
    title: cleanTitle
  };
}

function publicSession(session) {
  return {
    bytesReceived: session.bytesReceived,
    destinationName: session.destinationName,
    destinations: (session.destinations ?? [session]).map((destination) => destination.destinationName),
    error: session.error,
    id: session.id,
    startedAt: session.startedAt,
    status: session.status,
    title: session.title
  };
}

function startFfmpeg(session) {
  if (session.process) return;

  const destinations = Array.isArray(session.destinations) && session.destinations.length > 0
    ? session.destinations
    : [session];
  const args = [
    "-hide_banner",
    "-loglevel",
    "warning",
    "-fflags",
    "+genpts",
    "-f",
    "webm",
    "-i",
    "pipe:0"
  ];
  // One output per destination: the same incoming webm is re-encoded once per
  // RTMP target, so one show can stream to several platforms simultaneously.
  for (const destination of destinations) {
    args.push(
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-tune",
      "zerolatency",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "160k",
      "-f",
      "flv",
      `${destination.rtmpUrl}/${destination.streamKey}`
    );
  }

  const child = spawn(ffmpegBin, args, { stdio: ["pipe", "ignore", "pipe"] });
  session.process = child;
  session.startedAt = new Date().toISOString();
  session.status = "streaming";
  session.error = "";

  child.stderr.on("data", (chunk) => {
    session.lastLog = chunk.toString("utf8").slice(-2000);
  });

  // A destination can close the RTMP connection while the browser is still
  // uploading WebM chunks. Handle that pipe close as a session failure instead
  // of allowing an unhandled EPIPE to terminate the local bridge process.
  child.stdin.on("error", (error) => {
    session.error = error.code === "EPIPE"
      ? "The RTMP output destination closed the media pipe."
      : error.message;
    session.status = "error";
  });

  child.on("error", (error) => {
    session.error = error.message;
    session.status = "error";
  });

  child.on("exit", (code, signal) => {
    if (session.status === "stopping") {
      session.status = "stopped";
      return;
    }
    session.status = code === 0 ? "stopped" : "error";
    if (code !== 0) {
      // Keep ffmpeg's diagnostic output in the bridge process only. The
      // browser status surface should not expose raw parser/endpoint logs.
      session.error = "The RTMP output process stopped unexpectedly.";
    }
  });
}

async function handleChunk(req, res, session) {
  if (!session.process || session.status !== "streaming") {
    json(res, 409, { error: "Session is not streaming." });
    return;
  }

  try {
    for await (const chunk of req) {
      session.bytesReceived += chunk.length;
      if (session.process.stdin.destroyed || session.process.stdin.writableEnded) {
        throw new Error("The RTMP output process is no longer accepting media.");
      }
      if (!session.process.stdin.write(chunk)) {
        await new Promise((resolve) => session.process.stdin.once("drain", resolve));
      }
    }
    json(res, 200, publicSession(session));
  } catch (error) {
    session.status = "error";
    session.error = error instanceof Error ? error.message : "Could not write media chunk.";
    json(res, 500, publicSession(session));
  }
}

const server = createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    json(res, 204, {});
    return;
  }

  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? `${host}:${port}`}`);
  const parts = url.pathname.split("/").filter(Boolean);

  try {
    if (req.method === "GET" && url.pathname === "/api/rtmp/health") {
      json(res, 200, { ffmpegAvailable: isFfmpegAvailable(), ok: true });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/rtmp/sessions") {
      const payload = await readJson(req);
      const list = Array.isArray(payload.destinations) && payload.destinations.length > 0
        ? payload.destinations.map(sanitizeDestination)
        : [sanitizeDestination(payload)];
      const session = {
        ...list[0],
        destinations: list,
        bytesReceived: 0,
        error: "",
        id: randomUUID(),
        lastLog: "",
        process: null
      };
      sessions.set(session.id, session);
      json(res, 201, publicSession(session));
      return;
    }

    if (parts[0] === "api" && parts[1] === "rtmp" && parts[2] === "sessions" && parts[3]) {
      const session = sessions.get(parts[3]);
      if (!session) {
        json(res, 404, { error: "Session not found." });
        return;
      }

      if (req.method === "GET" && parts.length === 4) {
        json(res, 200, publicSession(session));
        return;
      }

      if (req.method === "POST" && parts[4] === "start") {
        if (!isFfmpegAvailable()) {
          session.status = "error";
          session.error = "ffmpeg is not available. Install ffmpeg or set FFMPEG_PATH.";
          json(res, 500, publicSession(session));
          return;
        }
        startFfmpeg(session);
        json(res, 200, publicSession(session));
        return;
      }

      if (req.method === "POST" && parts[4] === "chunk") {
        await handleChunk(req, res, session);
        return;
      }

      if (req.method === "POST" && parts[4] === "stop") {
        session.status = "stopping";
        const child = session.process;
        child?.stdin.end();
        if (child) {
          setTimeout(() => {
            if (session.status === "stopping") child.kill("SIGTERM");
          }, 3500).unref();
        } else {
          session.status = "stopped";
        }
        json(res, 200, publicSession(session));
        return;
      }
    }

    json(res, 404, { error: "Not found." });
  } catch (error) {
    json(res, 400, { error: error instanceof Error ? error.message : "Bad request." });
  }
});

server.listen(port, host, () => {
  console.log(`StudioFlow RTMP bridge listening at http://${host}:${port}`);
});
