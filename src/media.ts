import {NativeModules} from 'react-native';

export type Clip = {
  uri: string;
  duration: number;
  clap: number | null;
  fps: number;
  width: number;
  height: number;
  hasAudio: boolean;
  waveform: number[];
  thumbnails: string[];
};

export type Angle = 'A' | 'B';
export type Aspect = 'source' | '16:9' | '1:1' | '9:16';

// Persist all editing decisions on the common timeline, in milliseconds.
export type Edit = {
  first: Angle;
  cuts: number[];
  offset: number;
  trimStart: number;
  trimEnd: number;
  aspect: Aspect;
  resolution: 720 | 1080;
  audio: Angle | '';
};

export type Draft = {
  id: string;
  title: string;
  updatedAt: number;
  a: Clip;
  b: Clip;
  edit: Edit;
};

export function overlap(a: Clip, b: Clip, offset: number) {
  const startA = Math.max(0, -offset);
  const startB = Math.max(0, offset);
  return {
    startA,
    startB,
    duration: Math.min(a.duration - startA, b.duration - startB),
  };
}

export function createEdit(a: Clip, b: Clip): Edit {
  const proposed = a.clap !== null && b.clap !== null ? b.clap - a.clap : 0;
  const offset = overlap(a, b, proposed).duration >= 200 ? proposed : 0;
  return {
    first: 'A',
    cuts: [],
    offset,
    trimStart: 0,
    trimEnd: overlap(a, b, offset).duration,
    aspect: 'source',
    resolution: 1080,
    audio: a.hasAudio ? 'A' : b.hasAudio ? 'B' : '',
  };
}

export function frameMs(a: Clip, b: Clip) {
  return Math.max(1, Math.round(1000 / Math.min(a.fps, b.fps)));
}

export function align(edit: Edit, a: Clip, b: Clip, next: number): Edit {
  const offset = Math.max(200 - a.duration, Math.min(b.duration - 200, next));
  const end = overlap(a, b, offset).duration;
  const fullEnd = edit.trimEnd === overlap(a, b, edit.offset).duration;
  const trimEnd = fullEnd ? end : Math.min(end, edit.trimEnd);
  return {
    ...edit,
    offset,
    trimEnd,
    trimStart: Math.min(edit.trimStart, trimEnd - 200),
    cuts: edit.cuts.filter((t) => t <= end - frameMs(a, b)),
  };
}

export const other = (angle: Angle): Angle => (angle === 'A' ? 'B' : 'A');

export function angleAt(edit: Edit, time: number) {
  let angle = edit.first;
  for (const cut of edit.cuts) {
    if (cut > time) break;
    angle = other(angle);
  }
  return angle;
}

// Switch up to the next existing edit. If the following segment already uses
// that camera, the two join and later camera choices keep their original times.
export function switchAt(
  edit: Edit,
  ms: number,
  angle: Angle,
  frame: number
): Edit {
  if (ms < edit.trimStart || ms > edit.trimEnd - frame) return edit;
  const time = ms - edit.trimStart < frame ? edit.trimStart : Math.round(ms);
  if (angleAt(edit, time) === angle) return edit;
  const previous = edit.cuts.filter((cut) => cut <= time);
  const future = edit.cuts.slice(previous.length + 1);
  const precedingStart = previous[previous.length - 1] ?? 0;
  if (time - precedingStart < frame) {
    if (!previous.length) return {...edit, first: angle, cuts: future};
    previous.pop();
  } else {
    previous.push(time);
  }
  return {...edit, cuts: [...previous, ...future]};
}

export function segmentsOf(edit: Edit) {
  const {trimStart, trimEnd, cuts} = edit;
  const boundaries = [
    trimStart,
    ...cuts.filter((t) => t > trimStart && t < trimEnd),
    trimEnd,
  ];
  let angle = angleAt(edit, trimStart);
  return boundaries.slice(1).map((end, index) => {
    const segment = {start: boundaries[index], end, angle};
    angle = other(angle);
    return segment;
  });
}

export function exportOptions(a: Clip, b: Clip, edit: Edit) {
  const {startA, startB} = overlap(a, b, edit.offset);
  return {
    a: a.uri,
    b: b.uri,
    startA,
    startB,
    width: a.width,
    height: a.height,
    segments: segmentsOf(edit),
    trimStart: edit.trimStart,
    trimEnd: edit.trimEnd,
    aspect: edit.aspect,
    resolution: edit.resolution,
    audio: edit.audio,
  };
}

export const media = NativeModules.DirectorMedia as {
  pick(): Promise<Clip | null>;
  // iOS keeps a private, independent copy per selection. Android reads the original URI.
  sameImport?(first: string, second: string): Promise<boolean>;
  discardImport?(uri: string): void;
  demo(): Promise<[Clip, Clip]>;
  restore(uri: string): Promise<Clip>;
  exportClip(options: ReturnType<typeof exportOptions>): Promise<string>;
  exportProgress(): Promise<number | null>;
  share(uri: string): Promise<void>;
};

export const seconds = (ms: number) => (ms / 1000).toFixed(1);
// Display mm:ss:ff using the nearest nominal frame rate. Time and cuts
// remain on the millisecond clock even when the input rates differ.
function frameIndex(ms: number, rate: number) {
  const whole = Math.floor(ms / 1000);
  const frame = Math.min(
    rate - 1,
    Math.round(((ms - whole * 1000) * rate) / 1000)
  );
  return whole * rate + frame;
}

// Convert the frame index back to milliseconds once per step so rounding
// doesn't accumulate (30 frames are 1000 ms, not 30 x 33 ms).
export function stepFrame(ms: number, fps: number, direction: number) {
  const rate = Math.max(1, Math.round(fps));
  const next = frameIndex(ms, rate) + direction;
  return Math.round((next * 1000) / rate);
}

export function timecode(ms: number, fps: number) {
  const rate = Math.max(1, Math.round(fps));
  const index = frameIndex(Math.max(0, ms), rate);
  return (
    timestamp(Math.floor(index / rate) * 1000, false) +
    ':' +
    String(index % rate).padStart(2, '0')
  );
}
export function timestamp(ms: number, decimals = true) {
  const tenths = Math.max(0, Math.floor(ms / 100));
  const minutes = String(Math.floor(tenths / 600)).padStart(2, '0');
  const sec = String(Math.floor(tenths / 10) % 60).padStart(2, '0');
  return minutes + ':' + sec + (decimals ? '.' + (tenths % 10) : '');
}
export function thumbnail(clip: Clip, ms: number) {
  const index = Math.floor((ms / clip.duration) * clip.thumbnails.length);
  return clip.thumbnails[
    Math.min(clip.thumbnails.length - 1, Math.max(0, index))
  ];
}
