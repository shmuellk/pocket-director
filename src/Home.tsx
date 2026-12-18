import React, {useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  BackHandler,
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Svg, {Defs, LinearGradient, Rect, Stop} from 'react-native-svg';
import {isRampDemo, SavedDraft, rampDemo} from './drafts';
import {Clip, media, timestamp} from './media';
import {useReducedMotion} from './Motion';
import {Button, color, font, Icon, styles, Text, Tool} from './ui';

type HomeProps = {
  drafts: SavedDraft[];
  pending: string | null;
  open: (item?: SavedDraft) => void;
  newProject: () => void;
  onDelete: (item: SavedDraft) => void;
  settings: () => void;
};

function lastEdit(updatedAt: number) {
  const date = new Date(updatedAt);
  const today = new Date();
  if (today.getTime() - updatedAt < 60_000) return 'Just now';
  if (today.toDateString() === date.toDateString()) return 'Today';
  today.setDate(today.getDate() - 1);
  if (today.toDateString() === date.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function duration(item: SavedDraft) {
  return timestamp(item.edit.trimEnd - item.edit.trimStart, false);
}

function Cover({
  draft,
  pending,
  open,
  onDelete,
  managing,
}: Pick<HomeProps, 'pending' | 'open' | 'onDelete'> & {
  draft?: SavedDraft;
  managing: boolean;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const reduce = useReducedMotion();
  const demo = !draft || isRampDemo(draft);
  const loading = pending === (draft?.id ?? 'demo');
  function zoom(toValue: number) {
    if (reduce) return;
    Animated.spring(scale, {
      toValue,
      speed: 25,
      bounciness: 3,
      useNativeDriver: true,
    }).start();
  }

  return (
    <View style={s.cover}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          draft ? 'Resume editing ' + draft.title : 'Try the demo'
        }
        accessibilityHint={
          draft ? 'Long press to delete this draft' : 'Two synced takes'
        }
        style={s.coverButton}
        disabled={pending !== null}
        onPress={() => open(draft)}
        onLongPress={draft ? () => onDelete(draft) : undefined}
        onPressIn={() => zoom(1.05)}
        onPressOut={() => zoom(1)}
      >
        {demo || draft.poster ? (
          <Animated.Image
            source={
              demo ? require('../assets/session.jpg') : {uri: draft.poster}
            }
            fadeDuration={reduce ? 0 : 160}
            resizeMode="cover"
            style={[s.coverImage, {transform: [{scale}]}]}
          />
        ) : (
          <Icon name="film" color={color.mid} size={44} />
        )}
        <Svg
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          width="100%"
          height="100%"
        >
          <Defs>
            <LinearGradient id="shade" x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0" stopColor={color.black} stopOpacity={0} />
              <Stop offset="0.48" stopColor={color.black} stopOpacity={0.06} />
              <Stop offset="1" stopColor={color.black} stopOpacity={0.98} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#shade)" />
        </Svg>
        <Text style={s.duration}>
          {draft ? duration(draft) : timestamp(rampDemo.duration, false)}
        </Text>
        <View style={s.coverCaption}>
          <View style={s.play}>
            {loading ? (
              <ActivityIndicator color={color.ink} />
            ) : (
              <Icon name="play" size={18} color={color.ink} />
            )}
          </View>
          <View style={s.coverText}>
            <Text style={s.heading} numberOfLines={1}>
              {draft?.title ?? rampDemo.title}
            </Text>
            <Text style={s.coverMeta} numberOfLines={1} adjustsFontSizeToFit>
              {draft ? lastEdit(draft.updatedAt) : 'Try the demo'}
              {demo ? '  ·  Two synced takes' : '  ·  Two angles'}
            </Text>
          </View>
        </View>
      </Pressable>
      {managing && draft && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'Delete draft ' + draft.title}
          disabled={pending !== null}
          onPress={() => onDelete(draft)}
          style={({pressed}) => [s.delete, pressed && s.pressed]}
        >
          <Icon name="trash" size={21} color={color.paper} />
        </Pressable>
      )}
    </View>
  );
}

export function Home({
  drafts,
  pending,
  open,
  newProject,
  onDelete,
  settings,
}: HomeProps) {
  const busy = pending !== null;
  const [managing, setManaging] = useState(false);
  const [latest, ...others] = drafts;
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!managing) return;
    if (!drafts.length) {
      setManaging(false);
      return;
    }
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      setManaging(false);
      return true;
    });
    return () => handler.remove();
  }, [managing, drafts.length]);

  return (
    <ScrollView style={s.page} contentContainerStyle={s.list}>
      <View style={s.brand}>
        <View style={s.mark}>
          <Icon name="brand" size={24} color={color.ink} />
        </View>
        <Text style={s.name} numberOfLines={1} adjustsFontSizeToFit>
          Pocket Director
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Display & motion"
          disabled={busy}
          onPress={settings}
          style={({pressed}) => [s.settings, pressed && s.pressed]}
        >
          <Icon name="settings" color={color.paper} />
        </Pressable>
      </View>
      <Text style={s.pageTitle}>My projects</Text>
      {pending === 'load' ? (
        <View style={s.cover}>
          <ActivityIndicator color={color.mint} />
        </View>
      ) : (
        <Cover
          draft={latest}
          pending={pending}
          open={open}
          onDelete={onDelete}
          managing={managing}
        />
      )}
      <Button
        label="New project"
        icon="plus"
        disabled={busy}
        onPress={newProject}
      />
      <Text style={[s.subtitle, s.section]}>Drafts</Text>
      {!others.length && pending !== 'load' && (
        <Text style={s.meta}>
          {latest
            ? 'Your other drafts will appear here.'
            : 'New projects save here automatically.'}
        </Text>
      )}
      {others.map((item, i) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={
            (managing ? 'Delete draft ' : 'Resume editing ') + item.title
          }
          accessibilityHint={
            managing ? undefined : 'Long press to delete this draft'
          }
          style={({pressed}) => [
            s.row,
            i > 0 && s.divider,
            pressed && s.pressed,
          ]}
          disabled={busy}
          onPress={() => (managing ? onDelete(item) : open(item))}
          onLongPress={() => onDelete(item)}
        >
          <View style={s.poster}>
            {item.poster ? (
              <Image
                source={{uri: item.poster}}
                fadeDuration={reduce ? 0 : 160}
                style={s.coverImage}
              />
            ) : (
              <Icon name="film" size={25} color={color.mid} />
            )}
          </View>
          <View style={s.info}>
            <Text style={s.subtitle} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={s.meta} numberOfLines={1}>
              {lastEdit(item.updatedAt)}
              {'   ·   '}
              {duration(item)}
            </Text>
          </View>
          {pending === item.id ? (
            <ActivityIndicator color={color.mint} />
          ) : (
            <Icon
              name={managing ? 'trash' : 'chevron'}
              size={21}
              color={color.quiet}
            />
          )}
        </Pressable>
      ))}
      {latest && (
        <View style={s.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Try the demo"
            accessibilityHint="Two synced takes"
            disabled={busy}
            style={({pressed}) => [s.linkButton, pressed && s.pressed]}
            onPress={() => open()}
          >
            {pending === 'demo' ? (
              <ActivityIndicator color={color.mint} />
            ) : (
              <Icon name="film" size={17} color={color.mint} />
            )}
            <Text style={s.link}>Try the demo</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              managing ? 'Finish managing drafts' : 'Manage drafts'
            }
            style={({pressed}) => [s.linkButton, pressed && s.pressed]}
            disabled={busy}
            onPress={() => setManaging(!managing)}
          >
            <Text style={managing ? s.link : s.meta}>
              {managing ? 'Done' : 'Manage drafts'}
            </Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}

type ImportProps = {
  start: (a: Clip, b: Clip, title: string) => void;
  back: () => void;
};

export function ImportProject({start, back}: ImportProps) {
  const [clips, setClips] = useState<[Clip | null, Clip | null]>([null, null]);
  const [pending, setPending] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const reduce = useReducedMotion();
  const [a, b] = clips;
  function cancel() {
    for (const clip of clips) if (clip) media.discardImport?.(clip.uri);
    back();
  }
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (pending === null) back();
      return true;
    });
    return () => handler.remove();
  }, [back, pending]);

  async function pick(i: number) {
    if (pending !== null) return;
    Keyboard.dismiss();
    setPending(i);
    try {
      const clip = await media.pick();
      if (!clip) return;
      const other = clips[1 - i];
      if (
        other &&
        (clip.uri === other.uri ||
          (await media.sameImport?.(clip.uri, other.uri)))
      ) {
        if (clip.uri !== other.uri) media.discardImport?.(clip.uri);
        Alert.alert(
          'Video already selected',
          'Choose a different video for the second angle.'
        );
        return;
      }
      if (clip.duration < 300) {
        media.discardImport?.(clip.uri);
        Alert.alert('Video too short');
        return;
      }
      const previous = clips[i];
      if (previous && previous.uri !== clip.uri)
        media.discardImport?.(previous.uri);
      setClips(i === 0 ? [clip, b] : [a, clip]);
    } catch {
      Alert.alert(
        'Couldn’t import the video',
        'Try again or choose another video on this device.'
      );
    } finally {
      setPending(null);
    }
  }

  return (
    <View style={s.page}>
      <View style={styles.header}>
        <Tool
          icon="back"
          label="Back"
          onPress={cancel}
          disabled={pending !== null}
        />
        <TextInput
          value={title}
          maxLength={44}
          onChangeText={setTitle}
          style={[styles.title, s.titleField]}
          allowFontScaling={false}
          accessibilityLabel="Project name"
          accessibilityHint="Enter a name for this project"
          placeholder="New project"
          placeholderTextColor={color.paper}
          selectionColor={color.mint}
          returnKeyType="done"
          editable={pending === null}
        />
      </View>
      <ScrollView
        contentContainerStyle={s.importBody}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <Text style={s.heading}>Two angles, one moment</Text>
        <Text style={s.instruction}>Choose two videos of the same action.</Text>
        {clips.map((clip, i) => {
          const name = i === 0 ? 'A' : 'B';
          const poster = clip?.thumbnails[0];
          return (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityLabel={'Choose angle ' + name}
              accessibilityState={{
                busy: pending === i,
                disabled: pending !== null,
              }}
              accessibilityHint={clip ? 'Replace video' : 'Choose video'}
              disabled={pending !== null}
              style={({pressed}) => [s.picker, pressed && s.pressed]}
              onPress={() => pick(i)}
            >
              <View style={s.clip}>
                {pending === i ? (
                  <ActivityIndicator color={color.mint} />
                ) : poster ? (
                  <Image
                    source={{uri: poster}}
                    fadeDuration={reduce ? 0 : 160}
                    style={s.coverImage}
                  />
                ) : (
                  <Icon
                    name={clip ? 'film' : 'plus'}
                    size={32}
                    color={color.mint}
                  />
                )}
                <Text style={s.letter}>{name}</Text>
              </View>
              <View style={s.clipInfo}>
                <Text style={s.subtitle}>{'Angle ' + name}</Text>
                {clip && (
                  <Text numberOfLines={1} adjustsFontSizeToFit style={s.time}>
                    {timestamp(clip.duration, false) +
                      '  ·  ' +
                      Math.round(clip.fps) +
                      ' fps'}
                  </Text>
                )}
                <Text style={s.link}>
                  {pending === i
                    ? 'Opening video…'
                    : clip
                    ? 'Replace video'
                    : 'Choose video'}
                </Text>
              </View>
            </Pressable>
          );
        })}
        <Text style={s.hint}>Automatic sync</Text>
        <Text style={[s.instruction, s.syncInstruction]}>
          Clap once while both cameras are recording. Pocket Director uses the
          sound to line up your clips.
        </Text>
      </ScrollView>
      <View style={s.footer}>
        <Button
          label="Sync angles"
          disabled={!a || !b || pending !== null}
          onPress={() => {
            if (a && b) {
              Keyboard.dismiss();
              start(a, b, title.trim());
            }
          }}
        />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  page: {width: '100%', maxWidth: 590, alignSelf: 'center', flex: 1},
  list: {paddingHorizontal: 20, paddingBottom: 20},
  brand: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  mark: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: color.mint,
    justifyContent: 'center',
    alignItems: 'center',
  },
  name: {
    flex: 1,
    fontFamily: font.brand,
    fontSize: 22,
    lineHeight: 28,
    color: color.paper,
  },
  settings: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 48,
    height: 48,
    marginRight: -8,
  },
  pageTitle: {
    fontFamily: font.bold,
    fontSize: 33,
    lineHeight: 42,
    color: color.paper,
    textAlign: 'left',
    marginTop: 26,
    marginBottom: 22,
  },
  cover: {
    width: '100%',
    aspectRatio: 360 / 258,
    backgroundColor: color.panel,
    borderRadius: 20,
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 20,
  },
  coverButton: {flex: 1, alignItems: 'center', justifyContent: 'center'},
  coverImage: {width: '100%', height: '100%', position: 'absolute'},
  coverCaption: {
    position: 'absolute',
    left: 18,
    right: 20,
    bottom: 21,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 16,
  },
  coverText: {flex: 1, gap: 5},
  play: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: color.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  duration: {
    position: 'absolute',
    top: 16,
    left: 16,
    color: color.paper,
    backgroundColor: '#030506BD',
    borderRadius: 8,
    width: 58,
    textAlign: 'center',
    paddingVertical: 5,
    fontFamily: font.mono,
    fontSize: 11,
    lineHeight: 16,
    overflow: 'hidden',
  },
  heading: {
    fontFamily: font.bold,
    fontSize: 24,
    lineHeight: 34,
    color: color.paper,
    textAlign: 'left',
  },
  coverMeta: {
    fontFamily: font.medium,
    fontSize: 14,
    lineHeight: 20,
    color: color.paper,
    textAlign: 'left',
  },
  info: {flex: 1, gap: 4},
  delete: {
    position: 'absolute',
    right: 10,
    top: 8,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#030506BD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {marginTop: 42, marginBottom: 13},
  actions: {
    marginTop: 30,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  subtitle: {
    fontFamily: font.semi,
    fontSize: 19,
    lineHeight: 26,
    color: color.paper,
    textAlign: 'left',
  },
  linkButton: {
    minHeight: 48,
    minWidth: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  link: {
    fontFamily: font.medium,
    fontSize: 14,
    lineHeight: 20,
    color: color.mint,
    textAlign: 'left',
  },
  meta: {
    fontFamily: font.medium,
    fontSize: 14,
    lineHeight: 20,
    color: color.quiet,
    textAlign: 'left',
  },
  pressed: {opacity: 0.72},
  row: {
    paddingTop: 9,
    paddingBottom: 21,
    paddingRight: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  divider: {borderTopWidth: 1, borderTopColor: color.divider, paddingTop: 20},
  poster: {
    width: 104,
    height: 66,
    borderRadius: 12,
    backgroundColor: color.key,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  importBody: {paddingHorizontal: 20, paddingTop: 27, paddingBottom: 14},
  instruction: {
    fontFamily: font.medium,
    fontSize: 16,
    lineHeight: 24,
    color: color.quiet,
    textAlign: 'left',
    marginTop: 7,
    marginBottom: 10,
  },
  picker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: color.divider,
    backgroundColor: color.panel,
    padding: 7,
    minHeight: 156,
    marginTop: 18,
  },
  clip: {
    width: '50.58%',
    height: 140,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.key,
  },
  clipInfo: {flex: 1, gap: 12, paddingBottom: 6},
  letter: {
    position: 'absolute',
    top: 10,
    left: 16,
    textAlign: 'center',
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: color.mint,
    fontFamily: font.mono,
    fontSize: 13,
    color: color.ink,
    lineHeight: 24,
    width: 26,
  },
  time: {
    fontFamily: font.mono,
    fontSize: 13,
    lineHeight: 20,
    color: color.quiet,
    textAlign: 'left',
    direction: 'ltr',
    marginBottom: 6,
  },
  titleField: {
    height: 48,
    padding: 0,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  syncInstruction: {marginTop: 16, marginRight: 12},
  hint: {
    fontFamily: font.bold,
    fontSize: 17,
    lineHeight: 24,
    color: color.paper,
    textAlign: 'left',
    marginTop: 56,
  },
  footer: {paddingHorizontal: 20, paddingTop: 12, paddingBottom: 18},
});
