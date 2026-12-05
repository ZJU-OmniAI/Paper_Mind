// Edit by recorded frame markers, not by time spent waiting for the browser.
export const FRAME_RATE = 25;
export const SPEECH_LEAD = 6 / FRAME_RATE;
const SHOT_TAIL = 14 / FRAME_RATE;
// Consecutive shots dissolve into each other. The overlap is shorter than the
// tail plus the lead, so one sentence never runs into the next.
export const CROSSFADE = 10 / FRAME_RATE;

// Times on the finished video: each shot starts one crossfade earlier than the last.
export function editedTimes(shot, position) {
  const shift = position * CROSSFADE;
  return { start: shot.start - shift, end: shot.end - shift, speechStart: shot.speechStart - shift };
}

export function shotTiming(audioDuration, index, outputStartFrame) {
  if (!(audioDuration > 0) || !Number.isInteger(index) || index < 0 || index >= 64 || !Number.isInteger(outputStartFrame) || outputStartFrame < 0) throw new Error('Invalid shot timing');
  const frameCount = Math.ceil((SPEECH_LEAD + audioDuration + SHOT_TAIL) * FRAME_RATE);
  const start = outputStartFrame / FRAME_RATE;
  return { frameCount, outputStartFrame, start, end: (outputStartFrame + frameCount) / FRAME_RATE,
    speechStart: start + SPEECH_LEAD, marker: [24 + (index % 8) * 30, 220, 24 + Math.floor(index / 8) * 30] };
}

export function locateShotFrames(rgb, shots) {
  if (rgb.length % 3) throw new Error('Incomplete RGB marker frames');
  // Ready markers have green=220; the idle marker has green=0. Segment by
  // that channel, then identify each take by its median color. A VP8 keyframe
  // can briefly distort a tiny marker's red/blue channels without ending it.
  const runs = [];
  let start = -1;
  for (let frame = 0; frame <= rgb.length / 3; frame++) {
    const ready = frame < rgb.length / 3 && rgb[frame * 3 + 1] > 140;
    if (ready && start < 0) start = frame;
    if (ready || start < 0) continue;
    const color = [0,1,2].map(channel => {
      const values = [];
      for (let i = start; i < frame; i++) values.push(rgb[i * 3 + channel]);
      return values.sort((a,b) => a-b)[Math.floor(values.length / 2)];
    });
    runs.push({ start, length: frame - start, color });
    start = -1;
  }
  const delta = (color, shot) => Math.max(...shot.marker.map((value, channel) => Math.abs(color[channel] - value)));
  const nearest = color => {
    let found = -1, distance = Infinity;
    shots.forEach((shot, index) => {
      const score = shot.marker.reduce((sum, value, channel) => sum + (color[channel] - value) ** 2, 0);
      if (delta(color, shot) <= 35 && score < distance) { found = index; distance = score; }
    });
    return found;
  };
  // Takes are recorded in shot order. Each shot claims the next long-enough run
  // that is nearest to its own marker, or near it when compression shifted the
  // color toward an earlier shot's marker. A run nearest to a later shot never
  // fills an earlier one, so a missing take fails instead of shifting the edit.
  let cursor = 0;
  return shots.map((shot, index) => {
    while (cursor < runs.length) {
      const run = runs[cursor++];
      if (run.length < shot.frameCount) continue;
      const closest = nearest(run.color);
      if (closest === index || (closest < index && delta(run.color, shot) <= 45)) return { ...shot, sourceStartFrame: run.start, sourceEndFrame: run.start + shot.frameCount };
      if (closest > index) break;
    }
    throw new Error(`Shot ${index}: no take with ${shot.frameCount} ready frames`);
  });
}
