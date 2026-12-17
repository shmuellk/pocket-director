import {previewLayout} from '../src/framing';

const wide = {width: 1920, height: 1080};
const tall = {width: 1080, height: 1920};
const monitor = {width: 360, height: 240};

test('portrait editor shows the actual center crop with black side bars', () => {
  expect(previewLayout('edit', monitor, wide, wide, '9:16')).toEqual({
    video: {width: 135, height: 240, left: 112.5, top: 0},
    resizeMode: 'cover',
    crop: null,
  });
});

test('portrait export guides exclude letterboxing from the available height', () => {
  const layout = previewLayout('export', monitor, wide, wide, '9:16');
  expect(layout.video).toEqual({
    width: 360,
    height: 202.5,
    left: 0,
    top: 18.75,
  });
  expect(layout.crop).toEqual({
    width: 113.90625,
    height: 202.5,
    left: 123.046875,
    top: 0,
  });
});

test('square export handles a cut from landscape A to portrait B', () => {
  const a = previewLayout('export', monitor, wide, wide, '1:1');
  const b = previewLayout('export', monitor, wide, tall, '1:1');
  expect(a.crop).toEqual({width: 202.5, height: 202.5, left: 78.75, top: 0});
  expect(b.crop).toEqual({width: 135, height: 135, left: 0, top: 52.5});
});

test('original format fits B into A in both edit and export modes', () => {
  for (const mode of ['edit', 'export'] as const) {
    expect(previewLayout(mode, monitor, wide, tall, 'source')).toEqual({
      video: {width: 360, height: 202.5, left: 0, top: 18.75},
      resizeMode: 'contain',
      crop: null,
    });
  }
});

test('matching footage has no dimmed edges', () => {
  expect(previewLayout('export', monitor, wide, wide, '16:9').crop).toEqual({
    width: 360,
    height: 202.5,
    left: 0,
    top: 0,
  });
});
