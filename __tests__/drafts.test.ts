import {
  demoInitialTime,
  isRampDemo,
  loadDrafts,
  rampDemo,
  SavedDraft,
  storeDraft,
} from '../src/drafts';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

const ramp: SavedDraft = {
  id: 'test',
  title: 'Renamed draft',
  updatedAt: 0,
  a: 'file:///files/Ramp-A-Wide.mp4',
  b: 'file:///files/Ramp-B-Low.mp4',
  edit: {
    first: 'A',
    cuts: [2000, 3120],
    offset: 1000,
    trimStart: 0,
    trimEnd: 5000,
    aspect: 'source',
    resolution: 1080,
    audio: 'A',
  },
};

test('the English demo opens at the jump without renaming saved drafts', async () => {
  const original = {...ramp, title: 'הפרויקט שלי'};
  await storeDraft(original);
  const [restored] = await loadDrafts();
  expect(restored).toEqual(original);
  expect(rampDemo.title).toBe('Rail Jump');
  expect(demoInitialTime(restored)).toBe(rampDemo.jump);
});

test('demo drafts use the jump and cover from their own source files', () => {
  const legacy = {
    ...ramp,
    a: 'file:///files/Skate-A-Wide.mp4',
    b: 'file:///files/Skate-B-Low.mp4',
    edit: {...ramp.edit, cuts: [4000, 5000], trimEnd: 10000},
  };
  expect(isRampDemo(ramp)).toBe(true);
  expect(demoInitialTime(ramp)).toBe(3200);
  expect(isRampDemo(legacy)).toBe(false);
  expect(demoInitialTime(legacy)).toBe(5000);
  const sunset = {
    ...ramp,
    a: 'file:///files/Sunset-A-Wide.mp4',
    b: 'file:///files/Sunset-B-Detail.mp4',
  };
  expect(isRampDemo(sunset)).toBe(false);
  expect(demoInitialTime(sunset)).toBe(3000);
});

test('an imported file with the same name keeps its own poster and time', () => {
  const imported = {...ramp, b: 'content://media/Ramp-B-Low.mp4'};
  expect(isRampDemo(imported)).toBe(false);
  expect(demoInitialTime(imported)).toBeUndefined();
});

test('a trimmed demo opens at the jump only if it is still in the edit', () => {
  const at = (trimStart: number, trimEnd: number) =>
    demoInitialTime({...ramp, edit: {...ramp.edit, trimStart, trimEnd}});
  expect(at(3200, 5500)).toBe(3200);
  expect(at(0, 3200)).toBeUndefined();
  expect(at(3400, 5000)).toBeUndefined();
});
