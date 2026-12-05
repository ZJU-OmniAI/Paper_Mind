import test from 'node:test';
import assert from 'node:assert/strict';
import { FRAME_RATE, SPEECH_LEAD, CROSSFADE, shotTiming, editedTimes, locateShotFrames } from '../scripts/demo/timing.mjs';

test('video cuts, narration and subtitles share one frame-based timeline', () => {
  let next = 0;
  for (const [index, duration] of [3.713, 6.811, 4.007, 8.122].entries()) {
    const shot = shotTiming(duration, index, next);
    assert.equal(shot.start, next / FRAME_RATE);
    assert.equal(shot.speechStart, shot.start + SPEECH_LEAD);
    assert.ok(shot.speechStart + duration <= shot.end);
    next += shot.frameCount;
    assert.equal(shot.end, next / FRAME_RATE);
  }
});

test('frame markers exclude arbitrary navigation waits and tolerate compression noise', () => {
  const shots = [shotTiming(1, 0, 0), shotTiming(2, 1, 37)];
  const frames = [], idle = [220, 0, 220];
  const add = (color, count) => { for (let i = 0; i < count; i++) frames.push(...color); };
  add(idle, 83);
  add(shots[0].marker.map(v => v + 2), 20);
  add([47,199,66], 1); // A single distorted VP8 keyframe stays in the same take.
  add(shots[0].marker.map(v => v - 2), shots[0].frameCount + 10 - 21);
  add(idle, 212);
  add(shots[1].marker.map(v => v - 2), shots[1].frameCount + 10);
  const result = locateShotFrames(Buffer.from(frames), shots);
  assert.equal(result[0].sourceStartFrame, 83);
  assert.equal(result[1].sourceStartFrame, 83 + shots[0].frameCount + 10 + 212);
  assert.equal(result[1].sourceEndFrame - result[1].sourceStartFrame, shots[1].frameCount);
});

test('missing or truncated ready footage fails instead of silently desynchronizing', () => {
  const shot = shotTiming(2, 0, 0);
  assert.throws(() => locateShotFrames(Buffer.from([220, 0, 220]), [shot]), /ready frames/);
  assert.throws(() => locateShotFrames(Buffer.from(shot.marker), [shot]), /ready frames/);
  assert.throws(() => shotTiming(0, 0, 0), /Invalid/);
});

test('takes are matched in shot order even when compression shifts a marker toward an earlier one', () => {
  const shots = [];
  let next = 0;
  for (let index = 0; index < 15; index++) { const shot = shotTiming(1, index, next); shots.push(shot); next += shot.frameCount; }
  const frames = [], idle = [220, 0, 220];
  const add = (color, count) => { for (let i = 0; i < count; i++) frames.push(...color); };
  const starts = [];
  for (const [index, shot] of shots.entries()) {
    add(idle, 30);
    starts.push(frames.length / 3);
    // Shot 14's blue channel drifts by 19, closer to shot 6's marker (same red, blue 30 lower).
    add(index === 14 ? [shot.marker[0] - 2, shot.marker[1] + 3, shot.marker[2] - 19] : shot.marker, shot.frameCount + 5);
  }
  const result = locateShotFrames(Buffer.from(frames), shots);
  assert.deepEqual(result.map(shot => shot.sourceStartFrame), starts);
});

test('crossfades overlap shots without overlapping narration', () => {
  let next = 0;
  const shots = [3.2, 1.4, 5.0].map((duration, index) => { const shot = shotTiming(duration, index, next); next += shot.frameCount; return { ...shot, duration }; });
  for (let index = 1; index < shots.length; index++) {
    const previous = editedTimes(shots[index - 1], index - 1), current = editedTimes(shots[index], index);
    assert.ok(Math.abs(current.start - (previous.end - CROSSFADE)) < 1e-9);
    assert.ok(current.speechStart - (previous.speechStart + shots[index - 1].duration) >= 0.3);
  }
});
