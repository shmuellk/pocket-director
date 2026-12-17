import type {Aspect} from './media';

type Size = {width: number; height: number};
type Rect = Size & {left: number; top: number};
type Layout = {
  video: Rect;
  resizeMode: 'contain' | 'cover';
  crop: Rect | null;
};

const ratios = {'16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1};

function fit({width, height}: Size, aspect: number): Rect {
  const w = Math.min(width, height * aspect);
  const h = Math.min(height, width / aspect);
  return {left: (width - w) / 2, top: (height - h) / 2, width: w, height: h};
}

// Media3 fits both cameras inside A's original aspect, or center-crops each
// camera independently to the selected fixed aspect.
export function previewLayout(
  mode: 'edit' | 'export',
  monitor: Size,
  first: Size,
  source: Size,
  aspect: Aspect
): Layout {
  if (aspect === 'source') {
    return {
      video: fit(monitor, first.width / first.height),
      resizeMode: 'contain',
      crop: null,
    };
  }
  if (mode === 'edit') {
    return {
      video: fit(monitor, ratios[aspect]),
      resizeMode: 'cover',
      crop: null,
    };
  }
  // Show the complete source behind the guides. The crop is relative to its
  // visible pixels, excluding any letterboxing around the monitor.
  const video = fit(monitor, source.width / source.height);
  return {video, resizeMode: 'contain', crop: fit(video, ratios[aspect])};
}
