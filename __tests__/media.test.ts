import {
  align,
  angleAt,
  Clip,
  createEdit,
  exportOptions,
  frameMs,
  overlap,
  segmentsOf,
  stepFrame,
  switchAt,
  thumbnail,
  timecode,
} from '../src/media';

const a: Clip = {
  uri: 'a',
  duration: 6000,
  fps: 30,
  width: 640,
  height: 360,
  hasAudio: true,
  clap: 1000,
  waveform: [0.1, 0.9, 0.3],
  thumbnails: ['a0', 'a1'],
};
const b: Clip = {...a, uri: 'b', duration: 7000, clap: 2000};
const frame = frameMs(a, b);

test.each([24, 25, 30, 60])('frame steps reach exact cuts at %i fps', (fps) => {
  const edit = {...createEdit(a, b), cuts: [5000]};
  let time = 4000;
  for (let i = 0; i < fps; i++) time = stepFrame(time, fps, 1);
  expect(time).toBe(5000);
  expect(timecode(time, fps)).toBe('00:05:00');
  expect(angleAt(edit, time)).toBe('B');
  for (let i = 0; i < fps; i++) time = stepFrame(time, fps, -1);
  expect(time).toBe(4000);
});

test('stepping back from the end skips the already visible last frame', () => {
  expect(timecode(stepFrame(9999, 30, -1), 30)).toBe('00:09:28');
  expect(stepFrame(-33, 30, 1)).toBe(0);
  expect(stepFrame(-33, 30, -1)).toBe(-67);
});

test('transport displays nominal frames even at fractional input rates', () => {
  expect(timecode(5033, 29.97)).toBe('00:05:01');
  expect(timecode(59999, 30)).toBe('00:59:29');
  expect(timecode(60000, 24)).toBe('01:00:00');
  expect(timecode(60500, 60)).toBe('01:00:30');
});

test('a cut on the jump shortens the middle shot without changing sound or framing', () => {
  const before = {...createEdit(a, b), first: 'B' as const, cuts: [2000, 4000]};
  const after = switchAt(before, 3000, 'B', frame);
  expect(after.cuts).toEqual([2000, 3000]);
  expect(segmentsOf(after).map((s) => s.angle)).toEqual(['B', 'A', 'B']);
  expect(after.audio).toBe(before.audio);
  expect(after.aspect).toBe(before.aspect);
});

test('clips that started a second apart use one shared six-second timeline', () => {
  expect(overlap(a, b, createEdit(a, b).offset)).toEqual({
    startA: 0,
    startB: 1000,
    duration: 6000,
  });
  expect(overlap(b, a, createEdit(b, a).offset)).toEqual({
    startA: 1000,
    startB: 0,
    duration: 6000,
  });
});

test('different endings trim the timeline to the shorter overlap', () => {
  expect(overlap(a, {...b, duration: 4200}, 1000).duration).toBe(3200);
});

test('successive switches use the same A–B–A boundaries for playback and export', () => {
  const first = switchAt(createEdit(a, b), 2000, 'B', frame);
  const edit = switchAt(first, 4000, 'A', frame);
  expect([1999, 2000, 4000].map((t) => angleAt(edit, t))).toEqual([
    'A',
    'B',
    'A',
  ]);
  expect(exportOptions(a, b, edit)).toMatchObject({
    startA: 0,
    startB: 1000,
    audio: 'A',
    segments: [
      {start: 0, end: 2000, angle: 'A'},
      {start: 2000, end: 4000, angle: 'B'},
      {start: 4000, end: 6000, angle: 'A'},
    ],
  });
});

test('trimming past a cut keeps its active angle and absolute source times', () => {
  const edit = {
    ...createEdit(a, b),
    cuts: [2000, 4000],
    trimStart: 2500,
    trimEnd: 5000,
  };
  expect(segmentsOf(edit)).toEqual([
    {start: 2500, end: 4000, angle: 'B'},
    {start: 4000, end: 5000, angle: 'A'},
  ]);
});

test('an earlier switch merges into the same angle and preserves later cuts', () => {
  const original = {...createEdit(a, b), cuts: [2000, 4000]};
  expect(switchAt(original, 900, 'B', frame).cuts).toEqual([900, 4000]);
  expect(original.cuts).toEqual([2000, 4000]);
});

test('realigning clamps the clip to 200 ms and removes out-of-range cuts', () => {
  const edit = {...createEdit(a, b), cuts: [100, 3000], trimStart: 500};
  expect(align(edit, a, b, 9000)).toMatchObject({
    offset: 6800,
    trimStart: 0,
    trimEnd: 200,
    cuts: [100],
  });
  expect(align(edit, a, b, -9000)).toMatchObject({
    offset: -5800,
    trimStart: 0,
    trimEnd: 200,
    cuts: [100],
  });
});

test('filmstrip samples stay inside the available frames at the right edge', () => {
  expect(thumbnail(a, 4500)).toBe('a1');
  expect(thumbnail(a, 6000)).toBe('a1');
});

test('switching on the first trimmed frame never creates a sub-frame segment', () => {
  const edit = {...createEdit(a, b), trimStart: 1500};
  const switched = switchAt(edit, 1501, 'B', frame);
  expect(segmentsOf(switched)).toEqual([{start: 1500, end: 6000, angle: 'B'}]);
});
