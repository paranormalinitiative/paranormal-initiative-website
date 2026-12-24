#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const source = readFileSync(join(root, "src/App.tsx"), "utf8");

function assert(condition, message) {
  if (!condition) throw new Error(message);
  console.log(`PASS ${message}`);
}

const entryMarker = 'get("entry") === "creator-studio"';
const storedRouteRead = 'readStoredValue<Route>(storageKeys.route, "home")';
const entryIndex = source.indexOf(entryMarker);
const storedRouteIndex = source.indexOf(storedRouteRead);

assert(entryIndex >= 0, "Creator Studio entry intent is recognized");
assert(storedRouteIndex >= 0, "stored route restoration remains present");
assert(entryIndex < storedRouteIndex, "Creator Studio entry intent takes precedence over the stored child route");
assert(source.includes('return "home";'), "Creator Studio entry intent opens the Home route");
