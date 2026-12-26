import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [app, styles] = await Promise.all([
  readFile(new URL("../src/App.tsx", import.meta.url), "utf8"),
  readFile(new URL("../src/styles.css", import.meta.url), "utf8")
]);

assert.match(app, /function AvatarEditorModal/);
assert.match(app, /type="file"/);
assert.match(app, /accept="image\/png,image\/jpeg,image\/webp"/);
assert.match(app, /indexedDB\.open\(avatarDbName/);
assert.match(app, /avatarUrl=\{avatarUrl\}/);
assert.match(app, /This avatar will be used when your camera is off/);
assert.match(app, /avatarUrl\?: string/);
assert.match(app, /drawAvatarInRect\([^\n]*participant\.avatarUrl/);
assert.match(app, /getAvatarImage\(avatarUrl\)/);
assert.match(app, /<StudioAvatar src=\{avatarUrl\}/);
assert.match(app, /function ReactiveStudioAvatar/);
assert.match(app, /program-live-avatar-wrap/);
assert.match(app, /programMicLevel: media\.programMicLevel/);
assert.match(app, /drawVoiceRing\(/);
assert.match(app, /const preload = new window\.Image\(\)/);
assert.match(app, /setGeneralSettings\(\(current\) => current\.showAudioAvatars \? current : \{ \.\.\.current, showAudioAvatars: true \}\)/);
assert.match(app, /setGeneralSettings\(\(current\) => \(\{ \.\.\.current, showAudioAvatars: true \}\)\)/);
assert.match(app, /media\.userStream\?\.getAudioTracks\(\)/);
assert.match(app, /getProgramAudioInputs/);
assert.match(app, /voiceFx\.processedTrack/);
assert.match(styles, /\.program-live-avatar\.image/);
assert.match(styles, /\.program-live-avatar-wrap\.voice-active::before/);
assert.match(styles, /\.program-live-avatar-wrap\.voice-active::before[\s\S]*?animation: none/);
assert.match(styles, /\.program-live-avatar-wrap\.voice-active::after[\s\S]*?animation: none/);
assert.match(styles, /transition: opacity 80ms linear, transform 80ms linear/);
assert.doesNotMatch(styles, /@keyframes program-avatar-voice-ring/);
assert.match(styles, /\.program-live-avatar-wrap > \.program-live-avatar \{[\s\S]*?border-radius: 999px/);
assert.match(styles, /\.participant-avatar\.image/);
assert.match(styles, /\.owner-participant-card \.scene-menu-trigger[\s\S]*?opacity: 1/);
assert.match(styles, /\.host-participant-action-menu[\s\S]*?position: fixed/);
assert.match(styles, /\.remote-guest-card \.participant-status/);
assert.doesNotMatch(app, /<span className="participant-status">\{media\.micEnabled/);

console.log("Avatar upload and camera-off audio path checks passed.");
