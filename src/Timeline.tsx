import React, {memo, useCallback, useEffect, useRef, useState} from 'react';
import {
  Animated,
  GestureResponderEvent,
  Image,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Svg, {Path} from 'react-native-svg';
import {
  Clip,
  Edit,
  frameMs,
  overlap,
  seconds,
  stepFrame,
  thumbnail,
  timestamp,
} from './media';
import {useReducedMotion} from './Motion';
import {color, font, Text, useStudioSize} from './ui';

type Props = {
  a: Clip;
  b: Clip;
  edit: Edit;
  time: number;
  trimming: boolean;
  onSeek: (ms: number) => void;
  onEdit: (edit: Edit) => void;
  disabled?: boolean;
};

const ruler = 37;
const film = 60;
const gap = 6;
const wave = 36;
const trackHeight = ruler + film + gap + wave;
const height = trackHeight + 12;
const cap = 14;
const handle = 15;
const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(value, high));

type Window = {start: number; span: number; width: number};
const pixel = (view: Window, ms: number) =>
  ((ms - view.start) / view.span) * view.width;

// Pick a readable 1/2/5 tick interval at each zoom level.
const Ruler = memo(function Ruler(view: Window) {
  const target = Math.max(
    100,
    view.span / Math.max(1, Math.floor(view.width / 56))
  );
  const unit = Math.pow(10, Math.floor(Math.log10(target)));
  const interval =
    ([1, 2, 5, 10].find((scale) => scale * unit >= target) ?? 10) * unit;
  const labels = [];
  const steps = (view.width * interval) / view.span >= 80 ? 10 : 5;
  const step = interval / steps;
  const end = view.start + view.span;
  let majors = '';
  let minors = '';
  for (let t = Math.ceil(view.start / step) * step; t <= end; t += step) {
    const x = clamp(Math.round(pixel(view, t)) + 0.5, 0.5, view.width - 0.5);
    if (t % interval !== 0) {
      minors += `M${x} 25v5`;
      continue;
    }
    majors += `M${x} 21v9`;
    const label =
      end < 60000
        ? timestamp(t, interval < 1000).slice(3) + 's'
        : timestamp(t, interval < 1000);
    const width = Math.ceil(label.length * 7.5);
    labels.push(
      <Text
        key={t}
        numberOfLines={1}
        maxFontSizeMultiplier={1.1}
        style={[
          s.tickText,
          {width, left: clamp(x - width / 2, 0, view.width - width)},
        ]}
      >
        {label}
      </Text>
    );
  }
  return (
    <View style={{height: ruler}}>
      <Svg width={view.width} height={ruler}>
        <Path d={minors} stroke={color.low} />
        <Path d={majors} stroke={color.mid} />
      </Svg>
      {labels}
    </View>
  );
});

const Waveform = memo(function Waveform({
  clip,
  offset,
  ...view
}: Window & {
  clip?: Clip;
  offset: number;
}) {
  const samples = clip?.waveform;
  if (!clip || !samples?.length)
    return (
      <View style={[s.wave, s.silent]}>
        <View style={s.silenceLine} />
      </View>
    );
  const count = Math.max(1, Math.floor((view.width - 8) / 3));
  const index = (i: number) =>
    Math.floor(
      ((offset + view.start + (view.span * i) / count) / clip.duration) *
        samples.length
    );
  // One SVG path keeps all the measured peaks cheap to redraw during a pinch.
  let path = '';
  for (let i = 0; i < count; i++) {
    const first = index(i);
    const end = Math.max(first + 1, index(i + 1));
    let peak = 0;
    for (let sample = first; sample < end; sample++)
      peak = Math.max(peak, samples[sample] ?? 0);
    const half = Math.round(1 + Math.sqrt(peak) * 14);
    const x = Math.round(4 + ((i + 0.5) * (view.width - 8)) / count);
    path += `M${x} ${wave / 2 - half}v${half * 2}`;
  }
  return (
    <View style={s.wave}>
      <Svg width={view.width} height={wave}>
        <Path
          d={path}
          stroke={color.mint}
          strokeWidth={1.85}
          strokeLinecap="round"
        />
      </Svg>
    </View>
  );
});

const Strip = memo(function Strip({
  a,
  b,
  edit,
  active,
  ...view
}: Window & {
  a: Clip;
  b: Clip;
  edit: Edit;
  active: number;
}) {
  const {startA, startB, duration} = overlap(a, b, edit.offset);
  const edges = [0, ...edit.cuts, duration];
  return (
    <View style={s.strip}>
      {edges.slice(1).map((end, i) => {
        const start = edges[i];
        const left = Math.max(0, pixel(view, start));
        const right = Math.min(view.width, pixel(view, end));
        const width = right - left;
        if (width <= 0) return null;
        const useA = (i % 2 === 0) === (edit.first === 'A');
        const source = useA ? a : b;
        const base = useA ? startA : startB;
        const frames = Math.ceil(width / 60);
        const padLeft = left > 0 ? 2 : 0;
        const padRight = right < view.width ? 2 : 0;
        const selected = i === active;
        return (
          <View
            key={i}
            style={[
              s.segment,
              {
                left: left + padLeft,
                width: Math.max(1, width - padLeft - padRight),
              },
            ]}
          >
            {Array.from({length: frames}, (_, j) => {
              const x = left + (width * (j + 0.5)) / frames;
              const uri = thumbnail(
                source,
                base + view.start + (x * view.span) / view.width
              );
              return uri ? (
                <Image key={j} source={{uri}} style={s.thumb} />
              ) : null;
            })}
            <View style={[s.shade, {opacity: selected ? 0.09 : 0.37}]} />
            {width >= 40 && (
              <View style={[s.label, selected && s.activeLabel]}>
                <Text
                  style={[s.letter, selected && s.activeLetter]}
                  maxFontSizeMultiplier={1.1}
                >
                  {useA ? 'A' : 'B'}
                </Text>
              </View>
            )}
            {selected && <View style={s.selected} />}
          </View>
        );
      })}
    </View>
  );
});

type Drag = {
  mode: 'scrub' | 'pan' | 'trimStart' | 'trimEnd' | 'cut' | 'pinch';
  view: Window;
  pageX: number;
  localX: number;
  time: number;
  index: number;
  distance: number;
  pending?: Edit;
  moved?: boolean;
  held?: boolean;
};

export function Timeline({
  a,
  b,
  edit,
  time,
  trimming,
  onSeek,
  onEdit,
  disabled,
}: Props) {
  const {startA, startB, duration} = overlap(a, b, edit.offset);
  const {scale} = useStudioSize();
  const reducedMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  // Open the demo at the jump. Projects starting at the first frame show the full clip.
  const [zoom, setZoom] = useState(() =>
    !trimming && time > edit.trimStart ? clamp(duration / 4000, 1, 64) : 1
  );
  const [start, setStart] = useState(() => time - duration / zoom / 2);
  const [preview, setPreview] = useState<Edit | null>(null);
  const [zoomVisible, setZoomVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const drag = useRef<Drag | null>(null);
  const [gripScale] = useState(() => new Animated.Value(1));
  const shown = preview ?? edit;
  const minFrame = frameMs(a, b);
  const maxZoom = clamp(duration / Math.max(500, minFrame * 10), 1, 64);
  const span = duration / Math.min(zoom, maxZoom);
  const view = {width, span, start: clamp(start, 0, duration - span)};
  const nextCut = shown.cuts.findIndex((cut) => cut > time);
  const active = nextCut < 0 ? shown.cuts.length : nextCut;
  const from = pixel(view, shown.trimStart);
  const to = pixel(view, shown.trimEnd);
  const head = clamp(pixel(view, time), 1, Math.max(1, width - 1));

  const cancelTimer = useCallback(() => {
    if (timer.current !== undefined) {
      clearTimeout(timer.current);
      timer.current = undefined;
    }
  }, []);

  // Both trim handles must be in reach even when the previous view was tightly zoomed.
  useEffect(() => {
    if (trimming) {
      setZoom(1);
      setStart(0);
    }
    setZoomVisible(false);
    return cancelTimer;
  }, [trimming, cancelTimer]);

  // Page the viewport only when the playhead would leave it during playback.
  useEffect(() => {
    if (drag.current || span >= duration) return;
    if (time < view.start || time > view.start + span) {
      setStart(clamp(time - 0.25 * span, 0, duration - span));
    }
  }, [duration, span, time, view.start]);

  function zoomAt(next: number, anchor: number, fraction: number) {
    const factor = clamp(next, 1, maxZoom);
    const window = duration / factor;
    setZoom(factor);
    setStart(clamp(anchor - window * fraction, 0, duration - window));
  }
  function showZoom() {
    cancelTimer();
    setZoomVisible(true);
    timer.current = setTimeout(() => setZoomVisible(false), 3500);
  }
  function changeZoom(factor: number) {
    zoomAt(Math.min(zoom, maxZoom) * factor, time, 0.5);
    showZoom();
  }
  function pressGrip(pressed: boolean) {
    if (reducedMotion) {
      gripScale.setValue(1);
      return;
    }
    Animated.spring(gripScale, {
      toValue: pressed ? 1.5 : 1,
      speed: 25,
      bounciness: 2,
      useNativeDriver: true,
    }).start();
  }
  function begin({nativeEvent: e}: GestureResponderEvent) {
    const x = e.locationX;
    let mode: Drag['mode'] = 'scrub';
    let index = -1;
    const onFilm = e.locationY >= ruler && e.locationY < ruler + film;
    if (onFilm || (trimming && e.locationY >= ruler)) {
      if (zoom > 1 && Math.abs(head - x) > 12) mode = 'pan';
      if (trimming) {
        const left = Math.abs(from - x);
        const right = Math.abs(to - x);
        if (Math.min(left, right) < 22)
          mode = left <= right ? 'trimStart' : 'trimEnd';
      } else {
        let nearest = 18;
        edit.cuts.forEach((cut, i) => {
          const distance = Math.abs(pixel(view, cut) - x);
          if (
            distance < nearest &&
            cut > edit.trimStart &&
            cut < edit.trimEnd
          ) {
            nearest = distance;
            mode = 'cut';
            index = i;
          }
        });
      }
    }
    const action: Drag = {
      mode,
      view,
      pageX: e.pageX,
      localX: x,
      time,
      index,
      distance: 0,
    };
    drag.current = action;
    cancelTimer();
    setZoomVisible(false);
    timer.current = setTimeout(() => {
      if (drag.current !== action || action.moved) return;
      action.held = true;
      showZoom();
    }, 500);
    pressGrip(true);
    onSeek(time);
  }

  function move({nativeEvent: e}: GestureResponderEvent) {
    const d = drag.current;
    if (!d || disabled) return;
    if (e.touches.length >= 2) {
      const [one, two] = e.touches;
      const distance = Math.max(
        8,
        Math.hypot(one.pageX - two.pageX, one.pageY - two.pageY)
      );
      const midpoint =
        ((one.pageX + two.pageX) / 2 - d.pageX) / scale + d.localX;
      if (d.mode !== 'pinch') {
        d.mode = 'pinch';
        d.moved = true;
        cancelTimer();
        setZoomVisible(true);
        d.distance = distance;
        d.time = d.view.start + (midpoint * d.view.span) / width;
        d.pending = undefined;
        setPreview(null);
      }
      zoomAt(
        ((duration / d.view.span) * distance) / d.distance,
        d.time,
        midpoint / width
      );
      return;
    }
    if (d.mode === 'pinch') return;
    const dx = (e.pageX - d.pageX) / scale;
    if (!d.moved && Math.abs(dx) < 3) return;
    if (!d.moved) {
      cancelTimer();
      setZoomVisible(false);
    }
    d.moved = true;
    const delta = Math.round((dx * d.view.span) / width);
    if (d.mode === 'pan') {
      const next = clamp(d.view.start - delta, 0, duration - span);
      setStart(next);
      onSeek(Math.round(d.time + next - d.view.start));
      return;
    }
    if (d.mode === 'scrub') {
      onSeek(
        Math.round(
          clamp(
            d.view.start + ((d.localX + dx) * d.view.span) / width,
            0,
            duration
          )
        )
      );
      return;
    }
    let position: number;
    if (d.mode === 'cut') {
      const cuts = [...edit.cuts];
      const min = Math.max(edit.trimStart, cuts[d.index - 1] ?? 0) + minFrame;
      const max =
        Math.min(edit.trimEnd, cuts[d.index + 1] ?? duration) - minFrame;
      if (min > max) return;
      position = clamp(cuts[d.index] + delta, min, max);
      cuts[d.index] = position;
      d.pending = {...edit, cuts};
    } else {
      const startHandle = d.mode === 'trimStart';
      const min = startHandle ? 0 : edit.trimStart + 200;
      const max = startHandle ? edit.trimEnd - 200 : duration;
      const target = clamp(edit[d.mode] + delta, min, max);
      // Snap either trim handle to a nearby splice instead of leaving a sub-frame clip.
      const adjacent = edit.cuts.find(
        (cut) => cut >= min && cut <= max && Math.abs(cut - target) < minFrame
      );
      position = adjacent ?? target;
      d.pending = {...edit, [d.mode]: position};
    }
    setPreview(d.pending);
    onSeek(position);
  }

  function finish(cancelled: boolean) {
    const d = drag.current;
    drag.current = null;
    pressGrip(false);
    setPreview(null);
    if (!d || disabled || cancelled) {
      cancelTimer();
      setZoomVisible(false);
      return;
    }
    if (!d.held) cancelTimer();
    if (d.pending) onEdit(d.pending);
    else if (d.mode === 'pinch') {
      showZoom();
      if (time < view.start || time > view.start + span)
        onSeek(Math.round(view.start + span / 2));
    } else if (!d.moved && !d.held)
      onSeek(Math.round(d.view.start + (d.localX * d.view.span) / width));
  }

  return (
    <View style={s.root}>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Timeline"
        accessibilityHint="Drag a cut to move it. Long press for zoom controls."
        accessibilityState={{disabled}}
        accessibilityValue={{text: seconds(time) + ' seconds'}}
        accessibilityActions={[
          {name: 'increment'},
          {name: 'decrement'},
          {name: 'zoomIn', label: 'Zoom in on timeline'},
          {name: 'zoomOut', label: 'Zoom out on timeline'},
          {name: 'fit', label: 'Fit entire clip'},
        ]}
        onAccessibilityAction={(e) => {
          if (disabled) return;
          const action = e.nativeEvent.actionName;
          if (action === 'zoomIn') return changeZoom(2);
          if (action === 'zoomOut') return changeZoom(0.5);
          if (action === 'fit') return changeZoom(0);
          onSeek(
            clamp(
              stepFrame(
                time,
                Math.min(a.fps, b.fps),
                action === 'increment' ? 1 : -1
              ),
              0,
              duration
            )
          );
        }}
        style={s.tracks}
        onStartShouldSetResponder={() => !disabled && width > 0 && duration > 0}
        onResponderGrant={begin}
        onResponderMove={move}
        onResponderTerminationRequest={() => false}
        onResponderRelease={() => finish(false)}
        onResponderTerminate={() => finish(true)}
      >
        {width > 0 && duration > 0 && (
          <View pointerEvents="none" style={{height}}>
            <Ruler {...view} />
            <Strip {...view} a={a} b={b} edit={shown} active={active} />
            <Waveform
              {...view}
              clip={
                shown.audio === 'A' ? a : shown.audio === 'B' ? b : undefined
              }
              offset={shown.audio === 'B' ? startB : startA}
            />
            <View style={[s.dim, {left: 0, width: clamp(from, 0, width)}]} />
            <View
              style={[s.dim, {right: 0, width: clamp(width - to, 0, width)}]}
            />
            {!trimming &&
              shown.cuts.map((cut, i) => {
                const x = pixel(view, cut);
                if (
                  x < 0 ||
                  x > width ||
                  cut <= shown.trimStart ||
                  cut >= shown.trimEnd
                )
                  return null;
                return <View key={i} style={[s.grip, {left: x - 1}]} />;
              })}
            <View style={[s.playhead, {left: head - 1}]} />
            <Animated.View
              style={[
                s.dot,
                {
                  left: clamp(head - cap / 2, 0, width - cap),
                  transform: [{scale: gripScale}],
                },
              ]}
            />
            {trimming &&
              [from, to].map((x, i) =>
                x >= 0 && x <= width ? (
                  <View
                    key={i}
                    style={[
                      s.handle,
                      {left: clamp(x - handle / 2, 0, width - handle)},
                    ]}
                  >
                    <View style={s.line} />
                  </View>
                ) : null
              )}
          </View>
        )}
      </View>
      {zoomVisible && (
        <View style={s.controls}>
          {[-1, 1].map((direction) => {
            const plus = direction === 1;
            const locked = disabled || (plus ? zoom >= maxZoom : zoom <= 1);
            return (
              <React.Fragment key={direction}>
                {plus && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Fit entire clip"
                    disabled={disabled}
                    style={s.fit}
                    onPress={() => changeZoom(0)}
                  >
                    <Text style={s.zoom} maxFontSizeMultiplier={1.1}>
                      {Number(Math.min(zoom, maxZoom).toFixed(1))}×
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    plus ? 'Zoom in on timeline' : 'Zoom out on timeline'
                  }
                  disabled={locked}
                  onPress={() => changeZoom(plus ? 2 : 0.5)}
                  style={({pressed}) => [
                    s.button,
                    {opacity: locked ? 0.35 : pressed ? 0.65 : 1},
                  ]}
                >
                  <Text style={s.sign}>{plus ? '+' : '−'}</Text>
                </Pressable>
              </React.Fragment>
            );
          })}
          <Text numberOfLines={1} adjustsFontSizeToFit style={s.hint}>
            {trimming
              ? 'Drag the clip edges'
              : edit.cuts.length
              ? 'Drag a cut to move it'
              : zoom > 1
              ? 'Drag the strip to scroll'
              : 'Drag to scrub'}
          </Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root: {direction: 'ltr'},
  tracks: {height, overflow: 'hidden'},
  tickText: {
    position: 'absolute',
    textAlign: 'center',
    fontFamily: font.mono,
    fontSize: 11,
    lineHeight: 16,
    includeFontPadding: false,
    color: color.quiet,
  },
  strip: {height: film},
  segment: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    overflow: 'hidden',
    backgroundColor: color.panel,
    borderRadius: 7,
  },
  selected: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 2,
    borderColor: color.mint,
    borderRadius: 7,
  },
  thumb: {flex: 1, height: '100%'},
  shade: {...StyleSheet.absoluteFillObject, backgroundColor: color.ink},
  label: {
    position: 'absolute',
    left: 6,
    top: 6,
    width: 26,
    height: 24,
    borderRadius: 6,
    backgroundColor: color.ink,
    justifyContent: 'center',
    alignItems: 'center',
  },
  activeLabel: {backgroundColor: color.mint},
  letter: {
    color: color.paper,
    fontFamily: font.mono,
    fontSize: 13,
    includeFontPadding: false,
  },
  activeLetter: {color: color.ink},
  wave: {
    height: wave,
    marginTop: gap,
    borderRadius: 7,
    overflow: 'hidden',
    backgroundColor: color.glow,
    justifyContent: 'center',
  },
  silent: {backgroundColor: color.panel, paddingHorizontal: 6},
  silenceLine: {height: 1, backgroundColor: color.low},
  dim: {
    position: 'absolute',
    top: ruler,
    bottom: height - trackHeight,
    backgroundColor: color.ink,
    opacity: 0.68,
  },
  grip: {
    position: 'absolute',
    top: ruler + 23,
    width: 2,
    height: 14,
    borderRadius: 1,
    backgroundColor: color.mid,
  },
  line: {width: 3, height: 18, borderRadius: 2, backgroundColor: color.ink},
  playhead: {
    position: 'absolute',
    width: 2,
    top: ruler - 14,
    bottom: 0,
    backgroundColor: color.paper,
  },
  dot: {
    position: 'absolute',
    width: cap,
    height: 10,
    top: ruler - 20,
    borderRadius: 4,
    backgroundColor: color.paper,
  },
  handle: {
    position: 'absolute',
    top: ruler - 3,
    width: handle,
    height: film + gap + wave + 6,
    borderRadius: 5,
    backgroundColor: color.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controls: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 48,
    backgroundColor: color.panel,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  hint: {
    flex: 1,
    textAlign: 'left',
    color: color.quiet,
    fontFamily: font.medium,
    fontSize: 13,
    marginHorizontal: 8,
  },
  button: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: color.key,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sign: {
    color: color.mint,
    fontSize: 21,
    fontFamily: font.medium,
    includeFontPadding: false,
  },
  fit: {minWidth: 48, height: 48, justifyContent: 'center'},
  zoom: {
    textAlign: 'center',
    color: color.paper,
    fontSize: 13,
    fontFamily: font.mono,
  },
});
