import React, {memo, useEffect, useRef, useState} from 'react';
import {
  Animated,
  GestureResponderEvent,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Svg, {Path} from 'react-native-svg';
import {Clip, Edit, overlap, stepFrame, timestamp} from './media';
import {MotionMark, useReducedMotion} from './Motion';
import {Button, color, font, Header, Text, useStudioSize} from './ui';

type Props = {
  a: Clip;
  b: Clip;
  edit: Edit;
  time: number;
  adjust: (offset: number) => void;
  go: () => void;
  disabled: boolean;
  seek: (ms: number) => void;
};

// Both lanes use the same time scale, but each starts at its own source
// offset. Preserve transient peaks such as the clap when downsampling.
const Lane = memo(function Lane({
  clip,
  start,
  duration,
  width,
  tint,
}: {
  clip: Clip;
  start: number;
  duration: number;
  width: number;
  tint: string;
}) {
  const samples = clip.waveform;
  const bars = Math.max(1, Math.floor(width / 3));
  const index = (i: number) =>
    Math.floor(
      ((start + (duration * i) / bars) / clip.duration) * samples.length
    );
  let path = '';
  for (let i = 0; i < bars; i++) {
    const first = index(i);
    const end = Math.max(first + 1, index(i + 1));
    let peak = 0;
    for (let j = first; j < end; j++) peak = Math.max(peak, samples[j] ?? 0);
    if (peak === 0) continue;
    const half = Math.max(1, Math.round(Math.sqrt(peak) * 28));
    const x = Math.round(1 + (i * width) / bars);
    path += `M${x} ${29 - half}v${half * 2}`;
  }
  return (
    <View style={[s.lane, !path && s.silentLane]}>
      {!clip.hasAudio || !path ? (
        <Text style={s.silent}>
          {!clip.hasAudio
            ? 'ללא שמע'
            : samples.length
            ? 'שקט'
            : 'גל השמע אינו זמין'}
        </Text>
      ) : (
        <Svg height={58} width={width}>
          <Path
            d={path}
            strokeWidth={1.85}
            stroke={tint}
            strokeLinecap="round"
          />
        </Svg>
      )}
    </View>
  );
});

type GraphProps = Pick<Props, 'a' | 'b' | 'edit'> & {
  time?: number;
  disabled?: boolean;
  seek?: Props['seek'];
};

function AlignmentGraph({a, b, edit, time, disabled, seek}: GraphProps) {
  const [width, setWidth] = useState(0);
  const scanning = time === undefined;
  const {startA, startB, duration} = overlap(a, b, edit.offset);
  const reduced = useReducedMotion();
  const shift = useRef(
    new Animated.Value(scanning && !reduced ? 1 : 0)
  ).current;
  useEffect(() => {
    if (!scanning || reduced || !width) return;
    const slide = Animated.timing(shift, {
      toValue: 0,
      delay: 140,
      duration: 680,
      useNativeDriver: true,
    });
    slide.start();
    return () => slide.stop();
  }, [shift, scanning, reduced, width]);
  function lane(clip: Clip, start: number, tint: string) {
    const props = {clip, start, duration, width, tint};
    if (!scanning || reduced || !start) return <Lane {...props} />;
    // Show the actual lead-in sliding away. Cap the overscan at one screen
    // for clips with little overlap.
    const lead = Math.min(start, duration);
    const distance = (width * lead) / duration;
    const translateX = shift.interpolate({
      inputRange: [0, 1],
      outputRange: [-distance, 0],
    });
    return (
      <View style={s.mask}>
        <Animated.View
          style={{width: width + distance, transform: [{translateX}]}}
        >
          <Lane
            {...props}
            start={start - lead}
            duration={duration + lead}
            width={width + distance}
          />
        </Animated.View>
      </View>
    );
  }
  const canSeek = !!seek && !disabled && width > 0;
  const initialTime = useRef(time);
  const [tracking, setTracking] = useState(false);
  useEffect(() => {
    if (time !== initialTime.current) setTracking(true);
  }, [time]);

  function seekInside(at: number) {
    if (canSeek) {
      setTracking(true);
      seek(Math.max(0, Math.min(Math.round(at), duration - 1)));
    }
  }
  function scrub({nativeEvent}: GestureResponderEvent) {
    if (canSeek) seekInside((nativeEvent.locationX / width) * duration);
  }
  // The center guide becomes a playhead as soon as playback or scrubbing starts.
  const cursor =
    tracking && time !== undefined ? (width * time) / duration : width / 2 - 19;
  return (
    <View style={s.card}>
      <View style={s.letters}>
        <Text style={[s.letter, s.a]}>A</Text>
        <Text style={s.letter}>B</Text>
      </View>
      <View
        style={s.track}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible={!scanning}
        accessibilityRole="adjustable"
        accessibilityLabel="מיקום בשתי הזוויות"
        accessibilityState={{disabled}}
        accessibilityValue={{
          min: 0,
          max: duration,
          now: time,
          text: timestamp(time ?? 0),
        }}
        accessibilityActions={[{name: 'increment'}, {name: 'decrement'}]}
        onAccessibilityAction={({nativeEvent}) =>
          seekInside(
            stepFrame(
              time ?? 0,
              b.fps,
              nativeEvent.actionName === 'increment' ? 1 : -1
            )
          )
        }
        onStartShouldSetResponder={() => canSeek}
        onResponderGrant={scrub}
        onResponderMove={scrub}
        onResponderTerminationRequest={() => false}
      >
        <View pointerEvents="none" style={s.lanes}>
          {width > 0 && (
            <>
              {lane(a, startA, color.mint)}
              {lane(b, startB, color.graph)}
              <View style={[s.cursor, {left: cursor - 1}]}>
                <View style={s.knob} />
                {scanning && (
                  // Only the pulse is composited over the measured audio levels.
                  <View style={s.pulse}>
                    <MotionMark kind="sync" size={182} />
                  </View>
                )}
              </View>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

export function SyncScan({
  a,
  b,
  edit,
  back,
}: Pick<Props, 'a' | 'b' | 'edit'> & {back: () => void}) {
  const {height} = useStudioSize();
  return (
    <View style={s.scan} accessibilityViewIsModal>
      <Header title="סנכרון" back={back} />
      <View
        style={[
          s.scanGraph,
          {marginTop: Math.min(169, Math.max(22, (height - 470) / 2))},
        ]}
      >
        <AlignmentGraph a={a} b={b} edit={edit} />
      </View>
      <Text style={s.scanHeading}>מחפשים את מחיאת הכף</Text>
      <Text style={[s.hint, s.scanNote]}>
        משווים בין רצועות השמע של שתי הזוויות
      </Text>
    </View>
  );
}

const steps = ['−0.5s', '−1f', '+1f', '+0.5s'];
const descriptions = [
  'חצי שנייה אחורה',
  'פריים אחורה',
  'פריים קדימה',
  'חצי שנייה קדימה',
];

export function SyncPanel({
  a,
  b,
  edit,
  time,
  adjust,
  go,
  disabled,
  seek,
}: Props) {
  const reduced = useReducedMotion();
  const indicator = useRef(new Animated.Value(1)).current;
  const {offset} = edit;
  const clap = a.clap !== null && b.clap !== null ? b.clap - a.clap : null;
  const automatic =
    clap !== null && overlap(a, b, clap).duration >= 200 ? clap : null;
  const matched = automatic === offset;
  const reset = automatic ?? 0;
  const relative = offset - reset;
  const deltas = [
    -500,
    stepFrame(relative, b.fps, -1) - relative,
    stepFrame(relative, b.fps, 1) - relative,
    500,
  ];
  const [selected, setSelected] = useState(() =>
    [-500, stepFrame(0, b.fps, -1), stepFrame(0, b.fps, 1), 500].indexOf(
      relative
    )
  );
  useEffect(() => {
    indicator.setValue(reduced ? 1 : 0);
    if (reduced) return;
    const transition = Animated.timing(indicator, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    });
    transition.start();
    return () => transition.stop();
  }, [indicator, matched, reduced]);

  return (
    <View style={s.root}>
      <AlignmentGraph
        a={a}
        b={b}
        edit={edit}
        time={time}
        disabled={disabled}
        seek={seek}
      />
      <Animated.View style={[s.status, {opacity: indicator}]}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={s.heading}>
          {matched ? 'מחיאת הכף זוהתה' : 'כוונון ידני'}
        </Text>
        <View style={s.dot} />
      </Animated.View>
      <View style={[s.row, s.offsetRow]}>
        <Text style={s.offset}>
          {(offset > 0 ? '+' : '') + (offset / 1000).toFixed(3) + ' s'}
        </Text>
        <Text style={s.caption}>הפרש בין הזוויות</Text>
      </View>
      <View style={[s.row, s.adjustments]}>
        {deltas.map((delta, i) => {
          const blocked =
            disabled ||
            (delta < 0
              ? offset <= 200 - a.duration
              : offset >= b.duration - 200);
          const active = relative !== 0 && selected === i;
          return (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={descriptions[i]}
              accessibilityState={{selected: active, disabled: blocked}}
              disabled={blocked}
              onPress={() => {
                setSelected(i);
                adjust(offset + delta);
              }}
              style={({pressed}) => [
                s.step,
                active && s.selected,
                (pressed || blocked) && s.dim,
              ]}
            >
              <Text style={[s.stepText, active && s.highlight]}>
                {steps[i]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {offset !== reset ? (
        <Pressable
          style={s.reset}
          accessibilityRole="button"
          accessibilityLabel={
            automatic === null ? 'איפוס ההפרש' : 'חזרה לסנכרון האוטומטי'
          }
          disabled={disabled}
          onPress={() => adjust(reset)}
        >
          {({pressed}) => (
            <Text style={[s.hint, pressed && s.highlight]}>
              {automatic === null
                ? 'איפוס ההפרש'
                : 'אפשר לחזור לסנכרון האוטומטי'}
            </Text>
          )}
        </Pressable>
      ) : (
        <View style={s.reset}>
          <Text style={s.hint}>
            {matched
              ? 'אפשר לדייק את ההתאמה עד לרמת הפריים'
              : 'בחרו רגע משותף בשני הצילומים וכוונו את ההפרש'}
          </Text>
        </View>
      )}
      <View style={{flexGrow: 1, minHeight: 12}} />
      <Button label="מעבר לעריכה" disabled={disabled} onPress={go} />
    </View>
  );
}

const s = StyleSheet.create({
  root: {flexGrow: 1, direction: 'ltr', paddingBottom: 18},
  scan: {flex: 1, backgroundColor: color.ink},
  scanGraph: {marginHorizontal: 20},
  scanHeading: {
    marginTop: 52,
    fontFamily: font.bold,
    fontSize: 24,
    lineHeight: 34,
    textAlign: 'center',
    color: color.paper,
  },
  scanNote: {marginTop: 15, textAlign: 'center'},
  card: {
    height: 166,
    backgroundColor: color.panel,
    borderWidth: 1,
    borderColor: color.divider,
    borderRadius: 20,
    flexDirection: 'row',
    padding: 12,
    paddingRight: 16,
    gap: 16,
  },
  letters: {paddingTop: 21, gap: 49},
  letter: {
    fontFamily: font.mono,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 24,
    width: 26,
    height: 24,
    borderRadius: 6,
    backgroundColor: color.ink,
    color: color.paper,
  },
  a: {backgroundColor: color.mint, color: color.ink},
  track: {flex: 1},
  lanes: {height: 140, paddingTop: 4, gap: 14},
  mask: {overflow: 'hidden'},
  lane: {height: 58, justifyContent: 'center', alignItems: 'center'},
  silentLane: {zIndex: 2},
  silent: {
    backgroundColor: color.panel,
    fontFamily: font.medium,
    color: color.quiet,
    fontSize: 14,
    paddingHorizontal: 8,
  },
  cursor: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: color.paper,
    justifyContent: 'center',
    alignItems: 'center',
  },
  knob: {width: 8, height: 8, borderRadius: 4, backgroundColor: color.paper},
  pulse: {
    position: 'absolute',
    width: 54,
    height: 26,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dim: {opacity: 0.45},
  status: {
    marginTop: 26,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingRight: 5,
    justifyContent: 'flex-end',
  },
  heading: {
    fontFamily: font.semi,
    fontSize: 19,
    lineHeight: 26,
    color: color.paper,
    textAlign: 'right',
    flexShrink: 1,
  },
  dot: {
    height: 7,
    width: 7,
    borderRadius: 4,
    marginTop: 5,
    backgroundColor: color.mint,
    boxShadow: '0px 0px 8px rgba(104,255,209,0.5)',
  },
  offsetRow: {marginTop: 30, alignItems: 'flex-start'},
  offset: {
    fontFamily: font.mono,
    fontSize: 18,
    lineHeight: 24,
    color: color.mint,
    writingDirection: 'ltr',
  },
  caption: {
    fontFamily: font.medium,
    fontSize: 16,
    lineHeight: 24,
    marginTop: 5,
    color: color.quiet,
    textAlign: 'right',
  },
  adjustments: {marginTop: 31},
  step: {
    flex: 1,
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: color.key,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selected: {
    backgroundColor: color.glow,
    borderColor: color.mint,
    borderWidth: 1.35,
  },
  highlight: {color: color.mint},
  stepText: {
    fontFamily: font.mono,
    fontSize: 13,
    lineHeight: 20,
    color: color.paper,
  },
  reset: {
    minHeight: 48,
    marginTop: 9,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  hint: {
    fontFamily: font.medium,
    fontSize: 14,
    lineHeight: 20,
    color: color.quiet,
    textAlign: 'right',
  },
});
