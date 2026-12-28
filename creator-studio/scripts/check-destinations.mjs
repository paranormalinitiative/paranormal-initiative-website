#!/usr/bin/env node

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const source = readFileSync(join(root, "src/App.tsx"), "utf8");
const builtFiles = readdirSync(join(root, "dist/assets"));
const builtJavaScript = builtFiles
  .filter((file) => file.endsWith(".js"))
  .map((file) => readFileSync(join(root, "dist/assets", file), "utf8"))
  .join("\n");

function assert(condition, message) {
  if (!condition) throw new Error(message);
  console.log(`PASS ${message}`);
}

assert(!/hopin|brightcove/i.test(source), "source contains no Hopin or Brightcove selector references");
assert(source.includes('platform: "Odysee"'), "source contains Odysee destination catalog entry");
assert(source.includes("siOdysee"), "source uses the locally installed Odysee brand path");
assert(source.includes("https://help.odysee.tv/category-livestreaming/streamingdestination/"), "source links official Odysee livestream setup instructions");
assert(source.includes("streamLabel"), "source persists the optional Odysee stream label");
assert(source.includes("providerManaged"), "source supports provider-managed destinations");
assert(!source.includes("destination-connected-account"), "destination setup does not present the removed account-connection panel");
assert(source.includes("/api/social/destinations/"), "source resolves provider ingest details at stream start");
assert(!source.includes("Connect account"), "source removes automatic account connection controls from destination setup");
assert(source.includes("CheckCircle2"), "saved destinations expose a visible configured check mark");
assert(source.includes('className="saved-destination-status"'), "saved destinations label the configured state");
assert(source.includes("maskDestinationServerUrl"), "saved destinations mask stream server details without exposing the stream key");
assert(source.includes("destination-platform-configured"), "destination setup cards show which platforms are already configured");
assert(source.includes("savedDestinations.some((destination) => destination.platform === entry.platform)"), "destination setup cards hydrate configured platform state");
assert(source.includes("a.rtmps.youtube.com/live2"), "YouTube uses a YouTube-specific server URL placeholder");
const relayReadinessCheck = source.indexOf("const bridgeBaseUrl = await requireRtmpDeliveryReady();");
const providerIngestRequest = source.indexOf("const ingestResponse = await fetch", relayReadinessCheck);
assert(relayReadinessCheck >= 0 && providerIngestRequest > relayReadinessCheck, "streaming checks relay readiness before creating provider ingests");
assert(source.includes("orphaned YouTube/Facebook broadcast"), "streaming documents the provider-ingest safety boundary");
assert(source.includes('{ platform: "Custom RTMP", label: "Other Platforms"'), "custom RTMP selector uses the Other Platforms display label");
assert(!source.includes("Other Platforms / RTMP"), "removed Other Platforms / RTMP display label is absent");
const order = ["YouTube", "Facebook", "Rumble", "LinkedIn", "X", "Twitch", "Instagram", "Kick", "Odysee", "Vimeo", "Custom RTMP"];
const positions = order.map((platform) => source.indexOf(`platform: "${platform}"`));
assert(positions.every((position, index) => position >= 0 && (index === 0 || position > positions[index - 1])), "selector catalog follows the requested platform order");
assert(!builtJavaScript.includes("Hopin") && !builtJavaScript.includes("Brightcove"), "production bundle contains no removed platform labels");
assert(builtJavaScript.includes("Odysee"), "production bundle contains Odysee");
assert(!builtFiles.some((file) => /hopin|brightcove/i.test(file)), "production assets contain no removed platform logos");
assert(!source.includes("127.0.0.1:8787/api/rtmp"), "RTMP bridge does not collide with the official 8787 local Worker");
assert(source.includes("127.0.0.1:8789"), "local RTMP bridge uses its dedicated companion port");
assert(source.includes("/api/rtmp/health"), "destination settings checks RTMP relay health");
assert(source.includes("Hosted delivery needs setup"), "hosted relay configuration is explicit in destination settings");
assert(builtJavaScript.includes("Delivery ready") && builtJavaScript.includes("Refresh status"), "production bundle includes destination readiness status");
