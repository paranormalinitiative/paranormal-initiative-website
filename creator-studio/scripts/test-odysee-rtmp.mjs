#!/usr/bin/env node

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";

const root = new URL("..", import.meta.url).pathname;
const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
const ffprobe = process.env.FFPROBE_PATH || "ffprobe";
const bridgePort = Number(process.env.STUDIOFLOW_QA_BRIDGE_PORT || 8797);
const receiverPort = Number(process.env.STUDIOFLOW_QA_RECEIVER_PORT || 19370);
const work = mkdtempSync(join(tmpdir(), "studioflow-odysee-qa-"));
const input = join(work, "synthetic.webm");
const captured = join(work, "received.mkv");
let bridge;
let receiver;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function start(command, args, env = {}) {
  return spawn(command, args, { cwd: root, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
}

async function waitFor(url, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The local process is still starting.
    }
    await wait(100);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function stop(process) {
  if (process && process.exitCode === null) process.kill("SIGTERM");
}

try {
  const generated = spawnSync(ffmpeg, [
    "-y", "-hide_banner", "-loglevel", "error",
    "-f", "lavfi", "-i", "testsrc=size=640x360:rate=30",
    "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
    "-t", "6", "-c:v", "libvpx-vp9", "-b:v", "700k", "-c:a", "libopus", "-b:a", "96k", input
  ], { encoding: "utf8" });
  if (generated.status !== 0) throw new Error(`Could not generate synthetic WebM: ${generated.stderr}`);
  console.log(`PASS generated synthetic audio/video: ${input}`);

  receiver = start(ffmpeg, [
    "-hide_banner", "-loglevel", "warning", "-listen", "1",
    "-i", `rtmp://127.0.0.1:${receiverPort}/odysee-test/qa-odysee-key`,
    "-t", "10", "-c", "copy", "-y", captured
  ]);
  await wait(250);
  bridge = start(process.execPath, ["server/rtmp-bridge.mjs"], { STUDIOFLOW_RTMP_PORT: String(bridgePort) });
  await waitFor(`http://127.0.0.1:${bridgePort}/api/rtmp/health`);

  const create = await fetch(`http://127.0.0.1:${bridgePort}/api/rtmp/sessions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: "Odysee local receiver QA",
      destinations: [{
        destinationName: "Odysee QA Receiver",
        rtmpUrl: `rtmp://127.0.0.1:${receiverPort}/odysee-test`,
        streamKey: "qa-odysee-key"
      }]
    })
  });
  if (create.status !== 201) throw new Error(`Session creation failed: ${create.status}`);
  const session = await create.json();
  console.log("PASS created sanitized Odysee-shaped manual RTMP destination");

  const startResponse = await fetch(`http://127.0.0.1:${bridgePort}/api/rtmp/sessions/${session.id}/start`, { method: "POST" });
  if (startResponse.status !== 200) throw new Error(`Session start failed: ${startResponse.status}`);
  const chunkResponse = await fetch(`http://127.0.0.1:${bridgePort}/api/rtmp/sessions/${session.id}/chunk`, {
    method: "POST",
    headers: { "content-type": "video/webm" },
    body: readFileSync(input)
  });
  if (chunkResponse.status !== 200) throw new Error(`Media chunk failed: ${chunkResponse.status}`);
  const stopResponse = await fetch(`http://127.0.0.1:${bridgePort}/api/rtmp/sessions/${session.id}/stop`, { method: "POST" });
  if (stopResponse.status !== 200) throw new Error(`Session stop failed: ${stopResponse.status}`);
  await wait(1500);
  stop(receiver);
  await wait(500);

  const probe = spawnSync(ffprobe, [
    "-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height",
    "-show_entries", "format=duration", "-of", "json", captured
  ], { encoding: "utf8" });
  if (probe.status !== 0) throw new Error(`Captured output was not probeable: ${probe.stderr}`);
  const metadata = JSON.parse(probe.stdout);
  const streams = metadata.streams || [];
  const video = streams.find((stream) => stream.codec_type === "video");
  const audio = streams.find((stream) => stream.codec_type === "audio");
  if (video?.codec_name !== "h264" || audio?.codec_name !== "aac") {
    throw new Error(`Unexpected captured codecs: ${JSON.stringify(streams)}`);
  }
  console.log(`PASS captured decodable H.264/AAC output (${metadata.format?.duration || "unknown"}s)`);
  console.log(JSON.stringify({ receiver: "local RTMP", video, audio, format: metadata.format }, null, 2));
} finally {
  stop(bridge);
  stop(receiver);
  rmSync(work, { recursive: true, force: true });
}
