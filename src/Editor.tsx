import React, {useEffect, useRef, useState} from 'react';
import {
  Animated,
  AppState,
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {ExportSettings, Exporting, Saved} from './Delivery';
import {useReducedMotion} from './Motion';
import {SyncPanel, SyncScan} from './Sync';
import {
  Angle,
  Clip,
  Edit,
  align,
  angleAt,
  exportOptions,
  frameMs,
  media,
  overlap,
  stepFrame,
  switchAt,
  timecode,
  thumbnail,
} from './media';
import {
  AudioRow,
  AspectRow,
  Cameras,
  Panel,
  TimeRow,
  ToolRow,
  Transport,
} from './Controls';
import {Preview, PreviewRef} from './Preview';
import {Timeline} from './Timeline';
import {
  Button,
  color,
  font,
  Header,
  Icon,
  Text,
  Tool,
  styles,
  useStudioSize,
} from './ui';

type Props = {
  title: string;
  a: Clip;
  b: Clip;
  initial: Edit;
  initialTime?: number;
  startInSync: boolean;
  onChange: (edit: Edit) => void;
  close: () => void;
};
type Screen = 'edit' | 'sync' | 'export' | 'saving' | 'done';
const titles = {
  edit: 'Edit',
  sync: 'Sync angles',
  export: 'Export',
  saving: 'Exporting video',
  done: 'Video ready',
};
const panelTitles = {
  trim: 'Trim clip',
  frame: 'Frame',
  sound: 'Audio source',
  sync: 'Sync',
};

export function Editor({
  title,
  a,
  b,
  initial,
  initialTime,
  startInSync,
  onChange,
  close,
}: Props) {
  const [edit, setEdit] = useState(initial);
  const [time, setTime] = useState(initialTime ?? initial.trimStart);
  const [screen, setScreen] = useState<Screen>(startInSync ? 'sync' : 'edit');
  const [panel, setPanel] = useState<Panel | null>(null);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  const history = useRef<{past: Edit[]; future: Edit[]}>({
    past: [],
    future: [],
  }).current;
  const exporting = useRef(false);
  const preview = useRef<PreviewRef>(null);
  const syncFromHome = useRef(startInSync);
  const motion = useRef(new Animated.Value(0)).current;
  const {width: windowWidth, height: available} = useStudioSize();
  const width = Math.min(windowWidth, 600);
  const sync = screen === 'sync';
  const output = screen === 'export';
  const trimming = panel === 'trim';
  const camera = angleAt(edit, time);
  const {duration} = overlap(a, b, edit.offset);
  const frame = frameMs(a, b);
  const length = edit.trimEnd - edit.trimStart;

  const reduced = useReducedMotion();
  const [full, setFull] = useState(false);
  const [enteringSync, setEnteringSync] = useState(
    startInSync && a.clap !== null && b.clap !== null
  );
  useEffect(() => {
    if (!enteringSync) return;
    if (reduced) {
      setEnteringSync(false);
      return;
    }
    const timer = setTimeout(() => setEnteringSync(false), 1200);
    return () => clearTimeout(timer);
  }, [enteringSync, reduced]);
  const compact = available < 765;
  const contentWidth = full ? windowWidth : width - (sync || output ? 40 : 24);
  // On the 400 x 808 workspace, the monitor ends at y=274 and the
  // timeline starts at y=520. Consume spare space before shrinking the video.
  const monitor = full
    ? Math.max(118, available - 317)
    : sync
    ? 130
    : output
    ? Math.max(140, Math.min(204, available - 540))
    : Math.max(
        130,
        Math.min(
          Math.round((contentWidth * 9) / 16),
          available - (panel ? 580 : 551)
        )
      );
  const cameraHeight = Math.min(102, Math.max(78, available - monitor - 450));
  const fps = Math.round(Math.min(a.fps, b.fps));
  const {startA, startB} = overlap(a, b, edit.offset);
  function seek(ms: number, next = edit, allowOutside = trimming || sync) {
    const start = allowOutside ? 0 : next.trimStart;
    const end = allowOutside
      ? overlap(a, b, next.offset).duration
      : next.trimEnd;
    const at = Math.max(start, Math.min(end - 1, Math.round(ms)));
    setTime(at);
    preview.current?.seek(at, next.offset);
  }
  function scrub(ms: number) {
    setPlaying(false);
    seek(ms);
  }
  function apply(next: Edit) {
    setEdit(next);
    onChange(next);
    if (
      edit.offset !== next.offset ||
      time < next.trimStart ||
      time >= next.trimEnd
    ) {
      setPlaying(false);
      seek(time, next, false);
    }
  }
  function update(next: Edit) {
    if (next === edit || JSON.stringify(next) === JSON.stringify(edit)) return;
    history.future = [];
    history.past.push(edit);
    apply(next);
  }
  function undo(forward: boolean) {
    const from = forward ? history.future : history.past;
    const to = forward ? history.past : history.future;
    const next = from.pop();
    if (!next) return;
    setPlaying(false);
    to.push(edit);
    apply(next);
  }
  function choose(angle: Angle) {
    if (!ready) return;
    update(switchAt(edit, time, angle, frame));
  }
  function play() {
    if (!ready) return;
    if (!playing)
      seek(
        time >= edit.trimEnd - frame || time < edit.trimStart
          ? edit.trimStart
          : time,
        edit,
        false
      );
    setPlaying(!playing);
  }
  function end() {
    setPlaying(false);
    seek(edit.trimEnd - 1, edit, false);
  }
  function go(destination: Screen) {
    setPlaying(false);
    setPanel(null);
    setScreen(destination);
    if (screen === 'sync' || trimming) seek(time, edit, false);
  }
  function back() {
    if (exporting.current) return;
    if (full) {
      setFull(false);
      return;
    }
    if (panel) {
      go('edit');
      return;
    }
    if (screen === 'edit' || (sync && syncFromHome.current)) close();
    else go('edit');
  }
  function open(tool: Panel) {
    setPlaying(false);
    if (tool === 'sync') {
      syncFromHome.current = false;
      go('sync');
    } else setPanel(tool);
  }
  useEffect(() => {
    if (reduced) {
      motion.setValue(1);
      return;
    }
    motion.setValue(0);
    Animated.spring(motion, {
      toValue: 1,
      speed: 26,
      bounciness: 2,
      useNativeDriver: true,
    }).start();
  }, [motion, panel, screen, reduced]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => sub.remove();
  });
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') setPlaying(false);
    });
    return () => sub.remove();
  }, []);

  async function save() {
    if (exporting.current) return;
    exporting.current = true;
    setError('');
    setReady(false);
    go('saving');
    try {
      const uri = await media.exportClip(exportOptions(a, b, edit));
      setSaved(uri);
      setScreen('done');
    } catch (e) {
      const saving = (e as {code?: string}).code === 'SAVE';
      setError(
        saving
          ? Platform.OS === 'ios'
            ? 'Couldn’t save to Photos. Check Photos access and available storage.'
            : 'Couldn’t save to your gallery. Check the available storage on your device.'
          : 'Export failed. Try another resolution or adjust the trim.'
      );
      setScreen('export');
    } finally {
      exporting.current = false;
    }
  }

  if (screen === 'saving')
    return (
      <Exporting
        edit={edit}
        poster={thumbnail(
          camera === 'A' ? a : b,
          time + (camera === 'A' ? startA : startB)
        )}
      />
    );
  if (screen === 'done')
    return (
      <Saved
        compact={compact}
        edit={edit}
        uri={saved}
        back={back}
        close={close}
      />
    );
  const animation = {
    opacity: motion,
    transform: [
      {
        translateY: motion.interpolate({
          inputRange: [0, 1],
          outputRange: [12, 0],
        }),
      },
    ],
  };
  const transport = (
    <Transport
      play={play}
      playing={playing}
      disabled={!ready}
      step={(direction) => scrub(stepFrame(time, fps, direction))}
      undo={history.past.length ? () => undo(false) : undefined}
      redo={history.future.length ? () => undo(true) : undefined}
    />
  );
  return (
    <View
      style={[
        styles.root,
        {width: full ? windowWidth : width, alignSelf: 'center'},
      ]}
    >
      <View>
        {full ? (
          <View style={s.fullHeader}>
            <Text style={s.clock}>{timecode(time, fps)}</Text>
            <Tool
              icon="minimize"
              label="Exit full screen"
              onPress={() => setFull(false)}
            />
          </View>
        ) : (
          <Header
            title={screen === 'edit' ? title : titles[screen]}
            back={back}
            action={
              screen === 'edit' ? (
                <Button
                  label="Export"
                  small
                  icon="launch"
                  disabled={!ready}
                  onPress={() => go('export')}
                />
              ) : undefined
            }
          />
        )}
      </View>
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.content, full && s.full]}
      >
        <View
          style={[
            s.monitor,
            {width: contentWidth},
            sync && s.syncMonitor,
            output && s.outputMonitor,
            full && s.cinema,
          ]}
        >
          {output && <View style={{height: 41}} />}
          <Preview
            ref={preview}
            a={a}
            b={b}
            mode={screen}
            edit={edit}
            time={time}
            playing={playing}
            width={contentWidth}
            height={monitor}
            onPause={() => setPlaying(false)}
            onReady={setReady}
            onEnd={end}
            onProgress={setTime}
            onSwitch={choose}
            onExpand={
              screen === 'edit' && !full ? () => setFull(true) : undefined
            }
          />
          {output && (
            <View style={s.previewBar}>
              <Text style={s.previewTime}>
                {timecode(time - edit.trimStart, fps)}
              </Text>
              <Text style={[s.previewTime, s.right]}>
                {edit.aspect === 'source' ? 'Original' : edit.aspect}
              </Text>
            </View>
          )}
          {(output || sync) && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={playing ? 'Pause' : 'Play'}
              onPress={play}
              disabled={!ready}
              style={s.previewTap}
            >
              {playing && (
                <View style={s.pause}>
                  <Icon name="pause" size={17} />
                </View>
              )}
            </Pressable>
          )}
        </View>
        {full ? (
          <View style={s.fullControls}>
            <View style={s.track}>
              <View
                style={[
                  s.fill,
                  {
                    width: `${Math.max(
                      0,
                      Math.min(100, ((time - edit.trimStart) / length) * 100)
                    )}%`,
                  },
                ]}
              >
                <View style={s.knob} />
              </View>
            </View>
            {transport}
            <Pressable
              style={s.fullBack}
              accessibilityRole="button"
              onPress={() => setFull(false)}
            >
              <Text style={styles.link}>Back to editor</Text>
            </Pressable>
          </View>
        ) : output ? (
          <Animated.View style={[s.expand, animation]}>
            <ExportSettings
              compact={compact}
              edit={edit}
              save={save}
              update={update}
              error={error}
              disabled={!ready}
            />
          </Animated.View>
        ) : sync ? (
          <View style={[s.expand, s.pad]}>
            <SyncPanel
              a={a}
              b={b}
              edit={edit}
              time={time}
              seek={scrub}
              disabled={!ready}
              go={() => go('edit')}
              adjust={(offset) => {
                setPlaying(false);
                update(align(edit, a, b, offset));
              }}
            />
          </View>
        ) : (
          <View style={s.controls}>
            <View
              style={[s.pad, {paddingTop: 11, paddingBottom: panel ? 12 : 15}]}
            >
              {transport}
            </View>
            <View style={s.pad}>
              {!panel && (
                <Cameras
                  a={a}
                  b={b}
                  offset={edit.offset}
                  height={cameraHeight}
                  time={time}
                  angle={camera}
                  choose={choose}
                  disabled={!ready || time > edit.trimEnd - frame}
                />
              )}
              {!panel && <View style={{height: 8}} />}
              <TimeRow
                time={time}
                end={duration}
                fps={fps}
                audio={edit.audio}
                sound={() => open('sound')}
              />
              <View style={{height: panel ? 4 : 6}} />
              <Timeline
                a={a}
                b={b}
                edit={edit}
                time={time}
                trimming={trimming}
                onSeek={scrub}
                onEdit={update}
                disabled={!ready}
              />
            </View>
            <View style={{flexGrow: 1, minHeight: panel ? 8 : 4}} />
            <Animated.View style={animation}>
              {!panel ? (
                <View style={s.toolbar}>
                  <View
                    style={[
                      s.toolDivider,
                      {marginBottom: available < 800 ? 10 : 18},
                    ]}
                  />
                  <ToolRow open={open} />
                </View>
              ) : (
                <View style={s.panel}>
                  <View style={s.panelTitle}>
                    <Text style={s.heading}>{panelTitles[panel]}</Text>
                    <Pressable
                      accessibilityRole="button"
                      style={s.done}
                      onPress={() => go('edit')}
                    >
                      <Text style={styles.link}>Done</Text>
                    </Pressable>
                  </View>
                  {panel === 'sound' && (
                    <>
                      <AudioRow
                        a={a}
                        b={b}
                        edit={edit}
                        choose={(audio) => update({...edit, audio})}
                      />
                      <Text style={s.hint}>
                        {edit.audio
                          ? 'The same audio plays across every cut.'
                          : 'Your video will have no sound.'}
                      </Text>
                    </>
                  )}
                  {panel === 'frame' && (
                    <>
                      <AspectRow
                        inspector
                        aspect={edit.aspect}
                        choose={(aspect) => update({...edit, aspect})}
                      />
                      <Text style={s.hint}>
                        Check the crop before you export.
                      </Text>
                    </>
                  )}
                  {trimming && (
                    <>
                      <View style={s.row}>
                        <Text style={styles.text}>Start</Text>
                        <Text style={s.clock}>
                          {timecode(edit.trimStart, fps)}
                        </Text>
                      </View>
                      <View style={s.row}>
                        <Text style={styles.text}>End</Text>
                        <Text style={s.clock}>
                          {timecode(edit.trimEnd, fps)}
                        </Text>
                      </View>
                      <View style={s.row}>
                        <Text style={s.hint}>Drag the handles to trim.</Text>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() =>
                            update({...edit, trimStart: 0, trimEnd: duration})
                          }
                          hitSlop={10}
                        >
                          <Text style={styles.link}>Reset</Text>
                        </Pressable>
                      </View>
                    </>
                  )}
                </View>
              )}
            </Animated.View>
          </View>
        )}
      </ScrollView>
      {sync && enteringSync && !reduced && (
        <View style={s.matching}>
          <SyncScan a={a} b={b} edit={edit} back={back} />
        </View>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  content: {flexGrow: 1},
  expand: {flexGrow: 1},
  pad: {paddingHorizontal: 20},
  controls: {flexGrow: 1, paddingBottom: 8},
  monitor: {
    alignSelf: 'center',
    overflow: 'hidden',
    borderRadius: 14,
    backgroundColor: color.black,
  },
  cinema: {borderRadius: 0, marginTop: 50},
  syncMonitor: {marginTop: 22, marginBottom: 22, backgroundColor: color.ink},
  outputMonitor: {marginTop: 25, borderRadius: 16},
  previewTap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 5,
  },
  pause: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(3,5,6,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewBar: {
    height: 41,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  previewTime: {
    flex: 1,
    fontFamily: font.mono,
    fontSize: 13,
    color: color.paper,
  },
  right: {textAlign: 'right', color: color.mint},
  panel: {
    backgroundColor: color.panel,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingBottom: 19,
    paddingTop: 8,
    minHeight: 226,
    marginHorizontal: 8,
    gap: 18,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  panelTitle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderColor: color.divider,
    paddingBottom: 9,
  },
  done: {
    minHeight: 48,
    minWidth: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: {
    fontFamily: font.semi,
    fontSize: 19,
    color: color.paper,
    textAlign: 'left',
  },
  hint: {
    fontFamily: font.medium,
    fontSize: 14,
    color: color.quiet,
    textAlign: 'left',
  },
  clock: {fontFamily: font.mono, fontSize: 18, color: color.paper},
  toolbar: {
    marginHorizontal: 12,
  },
  toolDivider: {
    height: 1,
    backgroundColor: color.divider,
    marginHorizontal: 8,
  },
  full: {justifyContent: 'space-between'},
  fullHeader: {
    height: 76,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  fullControls: {
    paddingHorizontal: 20,
    gap: 20,
    paddingTop: 4,
    paddingBottom: 11,
  },
  fullBack: {height: 48, alignItems: 'center', justifyContent: 'center'},
  track: {
    height: 3,
    marginHorizontal: 4,
    marginBottom: 29,
    borderRadius: 2,
    backgroundColor: color.divider,
  },
  fill: {backgroundColor: color.mint, height: 3},
  knob: {
    position: 'absolute',
    right: -6,
    top: -5,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: color.mint,
  },
  matching: {...StyleSheet.absoluteFillObject, backgroundColor: color.ink},
});
