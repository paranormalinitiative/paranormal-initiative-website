import { resolve } from "node:path";

// One canonical source location for all source-level checks. STUDIOFLOW_ROOT
// remains an explicit fixture override for isolated tests, but the default is
// always the source checked into this repository.
export const creatorStudioRoot = process.env.STUDIOFLOW_ROOT || resolve(import.meta.dirname, "../../creator-studio");
export const creatorStudioFile = (...parts) => resolve(creatorStudioRoot, ...parts);
