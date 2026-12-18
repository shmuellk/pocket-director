import React, {memo, useEffect, useRef, useState} from 'react';
import {Animated, Image, Pressable, StyleSheet, View} from 'react-native';
import Svg, {Defs, LinearGradient, Rect, Stop} from 'react-native-svg';
import {Angle, Aspect, Clip, Edit, overlap, thumbnail, timecode} from './media';
import {color, font, Icon, Tool, Text} from './ui';
import {useReducedMotion} from './Motion';

// Keep the last decoded image mounted until Android has drawn the next
// sample. Reusing its key avoids a second decode when it becomes the base.
const CameraStill = memo(function CameraStill({uri}: {uri: string}) {
  const [last, setLast] = useState(uri);
  return (
    <>
      {(last === uri ? [last] : [last, uri]).map((source) => (
        <Image
          key={source}
          source={{uri: source}}
          onLoad={source === last ? undefined : () => setLast(source)}
          fadeDuration={0}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      ))}
    </>
  );
});

type CameraProps = {
  angle: Angle;
  selected: boolean;
  uri?: string;
  disabled: boolean;
  choose: (angle: Angle) => void;
};
const Camera = memo(function Camera({
  angle,
  selected,
  uri,
  disabled,
  choose,
}: CameraProps) {
  const reduced = useReducedMotion();
  const value = useRef(new Animated.Value(selected ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) {
      value.setValue(selected ? 1 : 0);
      return;
    }
    const effect = Animated.timing(value, {
      toValue: selected ? 1 : 0,
      duration: 140,
      useNativeDriver: true,
    });
    effect.start();
    return () => effect.stop();
  }, [value, selected, reduced]);
  const gradient = 'camera' + angle;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={'Angle ' + angle}
      accessibilityState={{selected, disabled: disabled || selected}}
      accessibilityHint={
        selected ? 'Active angle' : 'Cuts to this angle at the playhead'
      }
      disabled={disabled || selected}
      onPress={() => choose(angle)}
      style={({pressed}) => [s.camera, pressed && s.pressed]}
    >
      {uri && <CameraStill uri={uri} />}
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        pointerEvents="none"
      >
        <Defs>
          <LinearGradient id={gradient} x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0" stopColor={color.black} stopOpacity={0.05} />
            <Stop offset=".42" stopColor={color.black} stopOpacity={0.04} />
            <Stop offset="1" stopColor={color.black} stopOpacity={0.96} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={'url(#' + gradient + ')'} />
      </Svg>
      {!selected && <View style={s.idleOutline} />}
      <Animated.View style={[s.outline, {opacity: value}]} />
      <View style={[s.badge, selected && s.badgeOn]}>
        <Text style={[s.mono, {color: selected ? color.ink : color.paper}]}>
          {angle}
        </Text>
      </View>
      <Animated.View
        style={[
          s.check,
          {
            opacity: value,
            transform: [
              {
                scale: value.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.7, 1],
                }),
              },
            ],
          },
        ]}
      >
        <Icon name="check" size={15} color={color.ink} />
      </Animated.View>
      <Text numberOfLines={1} style={[s.cameraLabel, selected && s.highlight]}>
        {selected ? 'Active angle' : 'Cut to ' + angle}
      </Text>
    </Pressable>
  );
});
export function Cameras({
  a,
  b,
  angle,
  time,
  offset,
  choose,
  disabled,
  height,
}: {
  a: Clip;
  b: Clip;
  angle: Angle;
  time: number;
  offset: number;
  height: number;
  choose: (angle: Angle) => void;
  disabled: boolean;
}) {
  const {startA, startB} = overlap(a, b, offset);
  return (
    <View style={[s.row, {height}]}>
      <Camera
        angle="A"
        selected={angle === 'A'}
        disabled={disabled}
        uri={thumbnail(a, startA + time)}
        choose={choose}
      />
      <Camera
        angle="B"
        selected={angle === 'B'}
        disabled={disabled}
        uri={thumbnail(b, startB + time)}
        choose={choose}
      />
    </View>
  );
}
type Playback = {play: () => void; playing: boolean; disabled: boolean};
export function PlayButton({
  play,
  playing,
  disabled,
  small = false,
}: Playback & {small?: boolean}) {
  return (
    <Pressable
      onPress={play}
      accessibilityRole="button"
      accessibilityLabel={playing ? 'Pause' : 'Play'}
      disabled={disabled}
      accessibilityState={{disabled}}
      style={({pressed}) => [
        s.play,
        small && s.smallPlay,
        {opacity: disabled ? 0.4 : pressed ? 0.72 : 1},
      ]}
    >
      <Icon
        name={playing ? 'pause' : 'play'}
        color={small ? color.paper : color.ink}
        size={small ? 17 : 22}
      />
    </Pressable>
  );
}
export function Transport({
  step,
  undo,
  redo,
  ...props
}: Playback & {
  step: (direction: number) => void;
  undo?: () => void;
  redo?: () => void;
}) {
  return (
    <View style={s.transport}>
      <Tool
        label="Undo"
        icon="undo"
        onPress={() => undo?.()}
        disabled={!undo}
      />
      <Tool
        label="Previous frame"
        icon="previous"
        onPress={() => step(-1)}
        disabled={props.disabled}
      />
      <PlayButton {...props} />
      <Tool
        label="Next frame"
        icon="next"
        onPress={() => step(1)}
        disabled={props.disabled}
      />
      <Tool
        label="Redo"
        icon="redo"
        onPress={() => redo?.()}
        disabled={!redo}
      />
    </View>
  );
}

export function audioLabel(audio: Edit['audio']) {
  return audio ? 'Audio from ' + audio : 'Muted';
}
export function TimeRow({
  time,
  end,
  fps,
  audio,
  sound,
}: {
  time: number;
  end: number;
  fps: number;
  audio: Edit['audio'];
  sound?: () => void;
}) {
  return (
    <View style={s.timeRow}>
      <View style={s.clock}>
        <Text maxFontSizeMultiplier={1.08} style={s.time}>
          {timecode(time, fps)}
        </Text>
        <Text maxFontSizeMultiplier={1.08} style={s.duration}>
          / {timecode(end, fps)}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={audioLabel(audio)}
        disabled={!sound}
        onPress={sound}
        style={({pressed}) => [s.audioTag, pressed && s.pressed]}
      >
        <Icon name={audio ? 'sound' : 'mute'} color={color.mint} size={16} />
        <Text numberOfLines={1} adjustsFontSizeToFit style={s.audioLabel}>
          {audioLabel(audio)}
        </Text>
      </Pressable>
    </View>
  );
}

export type Panel = 'trim' | 'sound' | 'frame' | 'sync';
const tools = [
  {id: 'trim', label: 'Trim', icon: 'trim'},
  {id: 'sound', label: 'Audio', icon: 'sound'},
  {id: 'frame', label: 'Frame', icon: 'crop'},
  {id: 'sync', label: 'Sync', icon: 'sync'},
] as const;
export function ToolRow({open}: {open: (tool: Panel) => void}) {
  return (
    <View style={s.tools}>
      {tools.map(({id, label, icon}) => (
        <Pressable
          key={id}
          accessibilityLabel={label}
          accessibilityRole="button"
          onPress={() => open(id)}
          style={({pressed}) => [s.tool, pressed && s.pressed]}
        >
          <Icon name={icon} />
          <Text style={s.label}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
const aspects: Aspect[] = ['source', '16:9', '1:1', '9:16'];
const dimensions = [
  [18, 18],
  [27, 15],
  [17, 17],
  [12, 21],
];
export function AspectRow({
  inspector = false,
  aspect,
  choose,
}: {
  inspector?: boolean;
  aspect: Aspect;
  choose: (a: Aspect) => void;
}) {
  return (
    <View style={s.row}>
      {(inspector ? [...aspects.slice(1), aspects[0]] : aspects).map((a) => {
        const i = aspects.indexOf(a),
          active = aspect === a,
          label = i ? a : 'Original',
          tint = active ? color.mint : color.paper;
        const [width, height] = dimensions[i];
        return (
          <Pressable
            key={a}
            accessibilityLabel={label}
            accessibilityRole="button"
            accessibilityState={{selected: active}}
            onPress={() => choose(a)}
            style={({pressed}) => [
              s.choice,
              inspector ? s.inspector : s.aspect,
              active && s.active,
              pressed && s.pressed,
            ]}
          >
            {!inspector && (
              <View style={s.ratioSymbol}>
                {i ? (
                  <View
                    style={{
                      width,
                      height,
                      borderWidth: 1.6,
                      borderColor: tint,
                      borderRadius: 3,
                    }}
                  />
                ) : (
                  <Icon name="frame" color={tint} size={19} />
                )}
              </View>
            )}
            <Text style={[i ? s.mono : s.label, {color: tint}]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
export function ResolutionRow({
  edit,
  onEdit,
}: {
  edit: Edit;
  onEdit: (next: Edit) => void;
}) {
  return (
    <View style={s.row}>
      {([720, 1080] as const).map((r) => {
        const active = edit.resolution === r;
        return (
          <Pressable
            key={r}
            accessibilityRole="button"
            accessibilityLabel={r + 'p'}
            accessibilityState={{selected: active}}
            onPress={() => onEdit({...edit, resolution: r})}
            style={({pressed}) => [
              s.choice,
              active && s.active,
              pressed && s.pressed,
            ]}
          >
            <Text style={[s.mono, active && s.highlight]}>{r}p</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
export function AudioRow({
  edit,
  a,
  b,
  choose,
}: {
  edit: Edit;
  a: Clip;
  b: Clip;
  choose: (angle: Edit['audio']) => void;
}) {
  return (
    <View style={s.row}>
      {(['A', 'B', ''] as const).map((k) => {
        const active = edit.audio === k,
          disabled = k === 'A' ? !a.hasAudio : k === 'B' && !b.hasAudio;
        const label = k ? 'Angle ' + k : 'Mute';
        return (
          <Pressable
            key={k || 'muted'}
            accessibilityRole="button"
            accessibilityLabel={label}
            disabled={disabled}
            accessibilityState={{selected: active, disabled}}
            onPress={() => choose(k)}
            style={({pressed}) => [
              s.choice,
              s.audio,
              active && s.active,
              disabled && s.locked,
              pressed && s.pressed,
            ]}
          >
            <Icon
              name={k ? 'sound' : 'mute'}
              size={18}
              color={active ? color.mint : color.paper}
            />
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={[s.label, active && s.highlight]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
const s = StyleSheet.create({
  row: {flexDirection: 'row', gap: 8},
  camera: {
    flex: 1,
    overflow: 'hidden',
    borderRadius: 14,
    backgroundColor: color.panel,
  },
  check: {
    position: 'absolute',
    right: 10,
    top: 10,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: color.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  idleOutline: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 1,
    borderRadius: 14,
    borderColor: color.divider,
  },
  outline: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 2,
    borderRadius: 14,
    borderColor: color.mint,
  },
  cameraLabel: {
    position: 'absolute',
    bottom: 11,
    left: 12,
    color: color.paper,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: font.medium,
  },
  badge: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: color.ink,
    borderRadius: 6,
    width: 26,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeOn: {backgroundColor: color.mint},
  mono: {fontFamily: font.mono, fontSize: 13, color: color.paper},
  highlight: {color: color.mint},
  label: {color: color.paper, fontSize: 14, fontFamily: font.medium},
  transport: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 56,
    justifyContent: 'space-between',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    gap: 8,
  },
  clock: {flexDirection: 'row', alignItems: 'center', gap: 8},
  time: {color: color.paper, fontFamily: font.mono, fontSize: 18},
  duration: {color: color.quiet, fontFamily: font.mono, fontSize: 11},
  play: {
    backgroundColor: color.paper,
    borderRadius: 27,
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallPlay: {width: 48, height: 48, backgroundColor: 'transparent'},
  audioTag: {
    minHeight: 48,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    flexShrink: 1,
  },
  audioLabel: {
    color: color.quiet,
    fontSize: 14,
    fontFamily: font.medium,
    flexShrink: 1,
  },
  tools: {
    borderRadius: 20,
    backgroundColor: color.key,
    flexDirection: 'row',
    minHeight: 82,
  },
  tool: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6},
  pressed: {opacity: 0.62},
  locked: {opacity: 0.38},
  choice: {
    flex: 1,
    borderWidth: 1.4,
    borderColor: 'transparent',
    borderRadius: 12,
    backgroundColor: color.key,
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 52,
    gap: 5,
  },
  active: {
    borderColor: color.mint,
    backgroundColor: color.glow,
  },
  aspect: {height: 64},
  inspector: {height: 58},
  ratioSymbol: {height: 21, justifyContent: 'center'},
  audio: {flexDirection: 'row', minHeight: 56, gap: 5},
});
