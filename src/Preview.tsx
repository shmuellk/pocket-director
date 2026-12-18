import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Video, {VideoRef, ViewType} from 'react-native-video';
import {previewLayout} from './framing';
import {Angle, Clip, Edit, angleAt, other, overlap} from './media';
import {useReducedMotion} from './Motion';
import {color, font, Icon, Text, useStudioSize} from './ui';

export type PreviewRef = {seek: (at: number, offset: number) => void};
type Props = {
  a: Clip;
  b: Clip;
  edit: Edit;
  mode: 'edit' | 'sync' | 'export';
  time: number;
  playing: boolean;
  width: number;
  height: number;
  onSwitch: (angle: Angle) => void;
  onExpand?: () => void;
  onReady: (ready: boolean) => void;
  onProgress: (ms: number) => void;
  onEnd: () => void;
  onPause: () => void;
};

function CropGuides({left, top}: {left: number; top: number}) {
  const reduced = useReducedMotion();
  const inset = useRef(new Animated.ValueXY({x: left, y: top})).current;
  useEffect(() => {
    const target = {x: left, y: top};
    if (reduced) {
      inset.setValue(target);
      return;
    }
    const transition = Animated.timing(inset, {
      toValue: target,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    transition.start();
    return () => transition.stop();
  }, [inset, left, top, reduced]);

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[s.shade, {height: inset.y}]} />
      <View style={s.cropRow}>
        <Animated.View style={[s.shade, {width: inset.x}]} />
        <View style={s.crop}>
          {(left > 0.5 || top > 0.5) && (
            <View style={s.frame}>
              <View style={s.verticalThirds} />
              <View style={s.horizontalThirds} />
            </View>
          )}
        </View>
        <Animated.View style={[s.shade, {width: inset.x}]} />
      </View>
      <Animated.View style={[s.shade, {height: inset.y}]} />
    </View>
  );
}

// Both clips run continuously. Only their layout changes when a cut is crossed.
export const Preview = forwardRef<PreviewRef, Props>(function Preview(
  {
    a,
    b,
    edit,
    time,
    mode,
    playing,
    width,
    height,
    onReady,
    onSwitch,
    onExpand,
    onProgress,
    onEnd,
    onPause,
  },
  ref
) {
  const {scale} = useStudioSize();
  const players = useRef<[VideoRef | null, VideoRef | null]>([null, null]);
  const loaded = useRef([false, false]);
  const [error, setError] = useState(false);
  const [reveal, setReveal] = useState<number | null>(null);
  const drag = useRef({x: 0, y: 0});
  const lastSeek = useRef(0);
  const clocks = useRef([0, 0]);
  const main = edit.audio === 'B' ? 1 : 0;
  const {startA, startB} = overlap(a, b, edit.offset);
  const active = angleAt(edit, time);
  const sync = mode === 'sync';
  const editor = mode === 'edit';
  const ready = loaded.current.every(Boolean);
  const interactive = ready && editor && !error;
  const reduced = useReducedMotion();
  const sources = React.useMemo(
    () => [{uri: a.uri}, {uri: b.uri}],
    [a.uri, b.uri]
  );

  function seek(at: number, offset: number) {
    const range = overlap(a, b, offset);
    lastSeek.current = Date.now();
    clocks.current = [at, at];
    if (loaded.current[0]) players.current[0]?.seek((range.startA + at) / 1000);
    if (loaded.current[1]) players.current[1]?.seek((range.startB + at) / 1000);
  }
  useImperativeHandle(ref, () => ({seek}));
  useEffect(() => {
    setReveal(null);
  }, [mode]);

  function progress(index: number, seconds: number) {
    if (!playing || !ready) return;
    const ms = Math.round(seconds * 1000) - (index === 0 ? startA : startB);
    if (
      Date.now() - lastSeek.current < 170 &&
      Math.abs(ms - clocks.current[index]) > 320
    )
      return;
    clocks.current[index] = ms;
    if (index !== main) return;
    if (ms >= edit.trimEnd) {
      onEnd();
      return;
    }
    // Correct a decoder that fell behind after seeking or buffering.
    if (
      Math.abs(ms - clocks.current[1 - main]) > 180 &&
      Date.now() - lastSeek.current > 700
    ) {
      lastSeek.current = Date.now();
      players.current[1 - main]?.seek(
        (ms + (main === 0 ? startB : startA)) / 1000
      );
    }
    onProgress(Math.max(edit.trimStart, ms));
  }

  return (
    <View
      style={[s.preview, {height, width}, sync && s.sync]}
      onMoveShouldSetResponder={({nativeEvent: e}) => {
        const dx = Math.abs(e.pageX - drag.current.x);
        const dy = Math.abs(e.pageY - drag.current.y);
        return interactive && e.touches.length === 1 && dx > 6 && dx > dy;
      }}
      onTouchStart={(e) => {
        drag.current = {x: e.nativeEvent.pageX, y: e.nativeEvent.pageY};
      }}
      onResponderGrant={() => {
        onPause();
        setReveal(0);
      }}
      onResponderMove={(e) => {
        if (reduced) return;
        const fraction =
          (e.nativeEvent.pageX - drag.current.x) / (0.65 * width * scale);
        setReveal(Math.max(-1, Math.min(1, fraction)));
      }}
      onResponderRelease={(e) => {
        if (
          Math.abs(e.nativeEvent.pageX - drag.current.x) >
          0.2 * width * scale
        )
          onSwitch(other(active));
        setReveal(null);
      }}
      onResponderTerminate={() => setReveal(null)}
    >
      {([a, b] as const).map((clip, i) => {
        const angle = i === 0 ? 'A' : 'B';
        const alternate = angle !== active;
        const half = (width - 8) / 2;
        const {video, resizeMode, crop} =
          mode === 'sync'
            ? {
                video: {left: i * (half + 8), top: 0, width: half, height},
                resizeMode: 'cover' as const,
                crop: null,
              }
            : previewLayout(mode, {width, height}, a, clip, edit.aspect);
        const wipe = editor && alternate && reveal !== null && reveal !== 0;
        const visible = sync || !alternate || wipe;
        // Clip the parent during a swipe. Each Android texture keeps its
        // dimensions and position even when the video is paused.
        const shown = wipe ? video.width * Math.abs(reveal) : video.width;
        const fromRight = wipe && reveal < 0;
        const shift = fromRight ? video.width - shown : 0;
        return (
          <View
            key={clip.uri}
            pointerEvents="none"
            style={[
              s.player,
              {
                ...video,
                left: video.left + shift,
                width: shown,
                opacity: visible ? 1 : 0,
                zIndex: wipe ? 2 : 1,
                borderRadius: sync ? 12 : 0,
              },
            ]}
          >
            <Video
              ref={(player) => {
                players.current[i] = player;
              }}
              source={sources[i]}
              viewType={ViewType.TEXTURE}
              style={{width: video.width, height: video.height, left: -shift}}
              paused={!playing || !ready}
              muted={edit.audio !== angle}
              disableFocus={i !== main || !edit.audio}
              progressUpdateInterval={50}
              resizeMode={resizeMode}
              onLoad={() => {
                loaded.current[i] = true;
                players.current[i]?.seek(
                  (time + (i === 0 ? startA : startB)) / 1000
                );
                if (loaded.current.every(Boolean)) onReady(true);
              }}
              onError={() => {
                setError(true);
                onReady(false);
                onPause();
              }}
              onProgress={(e) => progress(i, e.currentTime)}
              onEnd={() => {
                if (playing && i === main) onEnd();
              }}
            />
            {crop && <CropGuides left={crop.left} top={crop.top} />}
            {wipe && (
              <View style={[s.edge, fromRight ? {left: 0} : {right: 0}]} />
            )}
            {sync && (
              <View style={[s.tag, s.syncTag, !alternate && s.activeTag]}>
                <Text style={[s.syncLabel, !alternate && s.activeLabel]}>
                  {angle}
                </Text>
              </View>
            )}
          </View>
        );
      })}
      {editor && onExpand && (
        <View pointerEvents="none" style={s.tag}>
          <Text style={s.tagLabel}>{'CAM ' + active}</Text>
        </View>
      )}
      {editor && onExpand && (
        <Pressable
          onPress={onExpand}
          accessibilityRole="button"
          accessibilityLabel="Full screen"
          disabled={!interactive}
          style={s.expand}
        >
          {({pressed}) => (
            <View style={[s.expandIcon, pressed && s.pressed]}>
              <Icon name="expand" size={18} />
            </View>
          )}
        </Pressable>
      )}
      {(!ready || error) && (
        <View style={s.overlay}>
          {error ? (
            <Text style={s.error}>This device can’t play these videos.</Text>
          ) : (
            <ActivityIndicator color={color.mint} />
          )}
        </View>
      )}
    </View>
  );
});
const s = StyleSheet.create({
  preview: {
    alignSelf: 'center',
    direction: 'ltr',
    backgroundColor: color.black,
    overflow: 'hidden',
  },
  sync: {backgroundColor: color.ink},
  player: {
    position: 'absolute',
    overflow: 'hidden',
    backgroundColor: color.black,
  },
  shade: {backgroundColor: 'rgba(3, 5, 6, 0.74)'},
  cropRow: {flex: 1, flexDirection: 'row'},
  crop: {flex: 1},
  frame: {
    ...StyleSheet.absoluteFillObject,
    borderColor: color.mint,
    borderWidth: 1.5,
  },
  verticalThirds: {
    ...StyleSheet.absoluteFillObject,
    left: '33.33%',
    right: '33.33%',
    borderColor: 'rgba(243, 247, 251, 0.26)',
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
  horizontalThirds: {
    ...StyleSheet.absoluteFillObject,
    top: '33.33%',
    bottom: '33.33%',
    borderColor: 'rgba(243, 247, 251, 0.26)',
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  tag: {
    position: 'absolute',
    zIndex: 3,
    top: 12,
    left: 12,
    width: 62,
    height: 26,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(3, 5, 6, 0.74)',
    borderRadius: 8,
  },
  tagLabel: {fontFamily: font.mono, fontSize: 11, color: color.paper},
  syncTag: {
    width: 26,
    height: 24,
    borderRadius: 6,
    top: 11,
    left: 11,
    backgroundColor: color.ink,
  },
  syncLabel: {fontFamily: font.mono, fontSize: 13, color: color.paper},
  activeTag: {backgroundColor: color.mint},
  activeLabel: {color: color.ink},
  expand: {
    position: 'absolute',
    bottom: 11,
    right: 12,
    width: 48,
    height: 48,
    zIndex: 3,
    justifyContent: 'center',
    alignItems: 'center',
  },
  expandIcon: {
    borderRadius: 12,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(3, 5, 6, 0.5)',
  },
  pressed: {backgroundColor: color.ink},
  edge: {
    position: 'absolute',
    width: 2,
    top: 0,
    bottom: 0,
    backgroundColor: color.mint,
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 5,
    backgroundColor: color.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: {
    color: color.paper,
    fontFamily: font.medium,
    fontSize: 16,
    textAlign: 'center',
    padding: 16,
  },
});
