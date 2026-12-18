import React, {useState, useEffect} from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import Video, {ViewType} from 'react-native-video';
import {audioLabel, AspectRow, ResolutionRow} from './Controls';
import {Edit, media, timestamp} from './media';
import {MotionMark} from './Motion';
import {Button, Text, Tool, color, font, styles, useStudioSize} from './ui';

export function ExportSettings({
  compact,
  edit,
  update,
  save,
  disabled,
  error,
}: {
  compact: boolean;
  edit: Edit;
  update: (next: Edit) => void;
  save: () => void;
  disabled: boolean;
  error: string;
}) {
  const {height} = useStudioSize();
  const dense = compact && height < 760;
  // The 808-unit workspace has a 32-unit gap and a 72-unit summary. Let
  // these absorb shorter Android safe areas before reducing row spacing.
  const summaryHeight = Math.max(44, Math.min(72, height - 725));
  return (
    <View style={s.export}>
      <Text style={[s.section, dense && s.denseSection]}>Aspect ratio</Text>
      <AspectRow
        aspect={edit.aspect}
        choose={(aspect) => update({...edit, aspect})}
      />
      <Text style={[s.section, s.resolution, dense && s.denseSection]}>
        Resolution
      </Text>
      <ResolutionRow edit={edit} onEdit={update} />
      <View style={s.space} />
      <View
        style={[
          s.details,
          {
            height: summaryHeight,
            paddingTop: Math.round((summaryHeight - 32) / 2),
          },
        ]}
      >
        <Text style={s.mono}>
          {'MP4    •    ' + timestamp(edit.trimEnd - edit.trimStart, false)}
        </Text>
        <Text style={s.note}>{audioLabel(edit.audio)}</Text>
      </View>
      {!!error && (
        <Text accessibilityRole="alert" style={[s.note, s.error]}>
          {error}
        </Text>
      )}
      <Button label="Save to device" disabled={disabled} onPress={save} />
    </View>
  );
}

export function Exporting({poster, edit}: {poster?: string; edit: Edit}) {
  const [percent, setPercent] = useState<number | null>(null);
  const {height} = useStudioSize();
  useEffect(() => {
    let mounted = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      const current = await media.exportProgress().catch(() => null);
      if (!mounted) return;
      setPercent(current);
      timer = setTimeout(poll, 300);
    }
    poll();
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, []);
  return (
    <ScrollView
      contentContainerStyle={[
        s.saving,
        {paddingTop: Math.max(18, (height - 386) / 2)},
      ]}
    >
      <Text style={s.title}>Exporting video</Text>
      <View style={s.poster}>
        {poster && (
          <Image source={{uri: poster}} style={StyleSheet.absoluteFill} />
        )}
      </View>
      <View style={s.progress}>
        {percent === null ? (
          <ActivityIndicator
            accessibilityLabel="Exporting video"
            color={color.mint}
          />
        ) : (
          <View
            style={s.track}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={
              'Exporting video, ' +
              edit.resolution +
              'p, ' +
              timestamp(edit.trimEnd - edit.trimStart, false)
            }
            accessibilityValue={{min: 0, max: 100, now: percent}}
          >
            <View style={[s.fill, {width: `${percent}%`}]} />
          </View>
        )}
      </View>
      <Text style={s.savingNote}>
        {Platform.OS === 'ios'
          ? 'Your video will appear in Photos.'
          : 'Your video will appear in your gallery.'}
      </Text>
    </ScrollView>
  );
}

export function Saved({
  compact,
  edit,
  uri,
  back,
  close,
}: {
  compact: boolean;
  edit: Edit;
  uri: string;
  back: () => void;
  close: () => void;
}) {
  const [started, setStarted] = useState(false);
  const {height} = useStudioSize();
  const dense = compact && height < 760;
  return (
    <ScrollView contentContainerStyle={s.done}>
      <View style={s.close}>
        <Tool icon="close" label="Back to editor" onPress={back} />
      </View>
      <View style={s.center}>
        <MotionMark kind="saved" size={dense ? 138 : 192} />
      </View>
      <Text accessibilityLiveRegion="polite" style={[s.title, {marginTop: 1}]}>
        {Platform.OS === 'ios' ? 'Saved to Photos' : 'Saved to gallery'}
      </Text>
      <View style={[s.output, dense && s.compactOutput]}>
        <Video
          controls={started}
          source={{uri}}
          paused={!started}
          resizeMode="contain"
          viewType={ViewType.TEXTURE}
          style={StyleSheet.absoluteFill}
        />
        {!started && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Play saved video"
            onPress={() => setStarted(true)}
            style={StyleSheet.absoluteFill}
          >
            <View style={s.duration}>
              <Text style={s.durationText}>
                {timestamp(edit.trimEnd - edit.trimStart, false)}
              </Text>
            </View>
          </Pressable>
        )}
      </View>
      <View style={s.summary}>
        <Text style={s.mono}>MP4</Text>
        <Text style={edit.aspect === 'source' ? s.note : s.mono}>
          {edit.aspect === 'source' ? 'Original' : edit.aspect}
        </Text>
        <Text style={s.mono}>{edit.resolution}p</Text>
      </View>
      <Text style={s.note}>{audioLabel(edit.audio)}</Text>
      <View style={s.space} />
      <Button
        label="Share video"
        onPress={() =>
          media
            .share(uri)
            .catch(() => Alert.alert('Couldn’t open sharing options'))
        }
      />
      <View style={{height: 15}} />
      <Button label="Back to projects" secondary onPress={close} />
    </ScrollView>
  );
}
const s = StyleSheet.create({
  export: {flexGrow: 1, paddingHorizontal: 20, paddingBottom: 18},
  section: {
    ...styles.text,
    fontFamily: font.bold,
    fontSize: 17,
    lineHeight: 24,
    marginTop: 25,
    marginBottom: 17,
  },
  resolution: {marginTop: 30, marginBottom: 21},
  denseSection: {marginTop: 16, marginBottom: 12},
  space: {flexGrow: 1, minHeight: 12},
  details: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderTopWidth: 1,
    borderColor: color.divider,
  },
  error: {textAlign: 'left', color: color.sand, marginBottom: 12},
  mono: {
    fontFamily: font.mono,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    color: color.quiet,
  },
  note: {
    ...styles.text,
    color: color.quiet,
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 20,
  },
  saving: {
    flexGrow: 1,
    alignItems: 'center',
    paddingBottom: 18,
  },
  savingNote: {...styles.text, color: color.quiet, textAlign: 'center'},
  title: {
    fontFamily: font.bold,
    color: color.paper,
    fontSize: 24,
    lineHeight: 34,
    textAlign: 'center',
  },
  progress: {
    width: 280,
    maxWidth: '85%',
    height: 45,
    marginTop: 56,
  },
  track: {
    backgroundColor: color.divider,
    borderRadius: 3,
    overflow: 'hidden',
    height: 5,
  },
  fill: {backgroundColor: color.mint, height: 5, borderRadius: 3},
  poster: {
    width: 196,
    height: 124,
    borderRadius: 16,
    marginTop: 37,
    overflow: 'hidden',
    backgroundColor: color.panel,
  },
  done: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 400,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingBottom: 22,
    paddingTop: 56,
  },
  close: {position: 'absolute', top: 12, right: 16},
  center: {
    alignSelf: 'center',
    borderRadius: 18,
    backgroundColor: color.panel,
  },
  output: {
    width: 284,
    maxWidth: '100%',
    aspectRatio: 284 / 174,
    marginTop: 48,
    backgroundColor: color.black,
    borderRadius: 16,
    alignSelf: 'center',
    overflow: 'hidden',
  },
  compactOutput: {marginTop: 24},
  duration: {
    position: 'absolute',
    bottom: 14,
    left: 12,
    width: 60,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#030506BD',
    justifyContent: 'center',
    alignItems: 'center',
  },
  durationText: {
    fontFamily: font.mono,
    fontSize: 11,
    lineHeight: 16,
    color: color.paper,
  },
  summary: {
    marginTop: 22,
    marginBottom: 12,
    height: 32,
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
