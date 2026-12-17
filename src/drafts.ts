import AsyncStorage from '@react-native-async-storage/async-storage';
import {angleAt, Draft, media, overlap, thumbnail} from './media';

// Keep only one small poster per draft. The original videos stay in place.
export type SavedDraft = Omit<Draft, 'a' | 'b'> & {
  a: string;
  b: string;
  poster?: string;
};

const prefix = 'director.draft.v1.';

export const rampDemo = {
  title: 'קפיצה מעל המעקה',
  duration: 5000,
  jump: 3200,
  cuts: [2000, 3120],
};

function hasDemoClips(item: SavedDraft, wide: string, second: string) {
  return (
    item.a.startsWith('file:') &&
    item.b.startsWith('file:') &&
    item.a.endsWith('/' + wide + '.mp4') &&
    item.b.endsWith('/' + second + '.mp4')
  );
}

export function isRampDemo(item: SavedDraft) {
  return hasDemoClips(item, 'Ramp-A-Wide', 'Ramp-B-Low');
}

export function demoInitialTime(item: SavedDraft) {
  const {trimStart, trimEnd} = item.edit;
  // Existing drafts still refer to the original clips in private app storage.
  let jump: number;
  if (isRampDemo(item)) {
    jump = rampDemo.jump;
  } else if (hasDemoClips(item, 'Sunset-A-Wide', 'Sunset-B-Detail')) {
    jump = 3000;
  } else if (hasDemoClips(item, 'Skate-A-Wide', 'Skate-B-Low')) {
    jump = 5000;
  } else {
    return undefined;
  }
  return trimStart <= jump && jump < trimEnd ? jump : undefined;
}

export function snapshot({a, b, ...project}: Draft): SavedDraft {
  const {edit} = project;
  const middle = (edit.trimStart + edit.trimEnd) / 2;
  const {startA, startB} = overlap(a, b, edit.offset);
  const fromA = angleAt(edit, middle) === 'A';
  return {
    ...project,
    a: a.uri,
    b: b.uri,
    poster: thumbnail(fromA ? a : b, middle + (fromA ? startA : startB)),
  };
}

export async function resume({
  a,
  b,
  poster: _poster,
  ...project
}: SavedDraft): Promise<Draft> {
  const [first, second] = await Promise.all([
    media.restore(a),
    media.restore(b),
  ]);
  return {...project, a: first, b: second};
}

export async function loadDrafts(): Promise<SavedDraft[]> {
  const keys = (await AsyncStorage.getAllKeys()).filter((key) =>
    key.startsWith(prefix)
  );
  if (!keys.length) return [];
  const entries = await AsyncStorage.multiGet(keys);
  const drafts: SavedDraft[] = [];
  for (const [key, value] of entries) {
    if (!value) continue;
    try {
      const item: SavedDraft = JSON.parse(value);
      if (key === prefix + item.id && item.a && item.b && item.edit) {
        drafts.push(item);
      }
    } catch {
      // An unreadable record must not hide all other projects.
    }
  }
  return drafts.sort((a, b) => b.updatedAt - a.updatedAt);
}

export const storeDraft = (draft: SavedDraft) =>
  AsyncStorage.setItem(prefix + draft.id, JSON.stringify(draft));

export const removeDraft = (id: string) => AsyncStorage.removeItem(prefix + id);
