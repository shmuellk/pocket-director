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
import {isDemo, SavedDraft} from './drafts';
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
  if (today.getTime() - updatedAt < 60_000) return 'עכשיו';
  if (today.toDateString() === date.toDateString()) return 'היום';
  today.setDate(today.getDate() - 1);
  if (today.toDateString() === date.toDateString()) return 'אתמול';
  return [date.getDate(), date.getMonth() + 1, date.getFullYear()].join('.');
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
  const demo = !draft || isDemo(draft);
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
          draft ? 'המשך עריכה של ' + draft.title : 'התנסות בדמו'
        }
        accessibilityHint={draft ? 'לחיצה ארוכה למחיקת הטיוטה' : undefined}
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
            style={[demo ? s.demoCover : s.coverImage, {transform: [{scale}]}]}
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
        <Text style={s.duration}>{draft ? duration(draft) : '00:10'}</Text>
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
              {draft?.title ?? 'קפיצה בטיילת'}
            </Text>
            <Text style={s.coverMeta} numberOfLines={1}>
              {draft ? 'נערך ' + lastEdit(draft.updatedAt) : 'התנסות בדמו'}
              {'  ·  שתי זוויות'}
            </Text>
          </View>
        </View>
      </Pressable>
      {managing && draft && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={'מחיקת הטיוטה ' + draft.title}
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
          accessibilityLabel="תצוגה ותנועה"
          disabled={busy}
          onPress={settings}
          style={({pressed}) => [s.settings, pressed && s.pressed]}
        >
          <Icon name="settings" color={color.paper} />
        </Pressable>
      </View>
      <Text style={s.pageTitle}>הפרויקטים שלי</Text>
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
        label="פרויקט חדש"
        icon="plus"
        disabled={busy}
        onPress={newProject}
      />
      <Text style={[s.subtitle, s.section]}>טיוטות</Text>
      {!others.length && pending !== 'load' && (
        <Text style={s.meta}>
          {latest
            ? 'טיוטות נוספות יופיעו כאן.'
            : 'הפרויקטים שתתחילו יישמרו כאן אוטומטית.'}
        </Text>
      )}
      {others.map((item, i) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={
            (managing ? 'מחיקת הטיוטה ' : 'המשך עריכה של ') + item.title
          }
          accessibilityHint={managing ? undefined : 'לחיצה ארוכה למחיקת הטיוטה'}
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
            accessibilityLabel="התנסות בדמו"
            disabled={busy}
            style={({pressed}) => [s.linkButton, pressed && s.pressed]}
            onPress={() => open()}
          >
            {pending === 'demo' ? (
              <ActivityIndicator color={color.mint} />
            ) : (
              <Icon name="film" size={17} color={color.mint} />
            )}
            <Text style={s.link}>התנסות בדמו</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={managing ? 'סיום ניהול טיוטות' : 'ניהול טיוטות'}
            style={({pressed}) => [s.linkButton, pressed && s.pressed]}
            disabled={busy}
            onPress={() => setManaging(!managing)}
          >
            <Text style={managing ? s.link : s.meta}>
              {managing ? 'סיום' : 'ניהול טיוטות'}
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
      if (clip.uri === clips[1 - i]?.uri) {
        Alert.alert('זה אותו סרטון', 'בחרו את הצילום מהזווית השנייה.');
        return;
      }
      if (clip.duration < 300) {
        Alert.alert('הסרטון קצר מדי');
        return;
      }
      setClips(i === 0 ? [clip, b] : [a, clip]);
    } catch {
      Alert.alert('הייבוא נכשל', 'אפשר לנסות שוב או לבחור סרטון מקומי אחר.');
    } finally {
      setPending(null);
    }
  }

  return (
    <View style={s.page}>
      <View style={styles.header}>
        <Tool
          icon="back"
          label="חזרה"
          onPress={back}
          disabled={pending !== null}
        />
        <TextInput
          value={title}
          maxLength={44}
          onChangeText={setTitle}
          style={[styles.title, s.titleField]}
          allowFontScaling={false}
          accessibilityLabel="שם הפרויקט"
          accessibilityHint="אפשר להזין כאן שם לפרויקט"
          placeholder="פרויקט חדש"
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
        <Text style={s.heading}>שני צילומים, רגע אחד</Text>
        <Text style={s.instruction}>בחרו שתי זוויות של אותה פעולה.</Text>
        {clips.map((clip, i) => {
          const name = i === 0 ? 'A' : 'B';
          const poster = clip?.thumbnails[0];
          return (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityLabel={'בחירת זווית ' + name}
              accessibilityState={{
                busy: pending === i,
                disabled: pending !== null,
              }}
              accessibilityHint={clip ? 'החלפת סרטון' : 'בחירה מהגלריה'}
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
                <Text style={s.subtitle}>{'זווית ' + name}</Text>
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
                    ? 'פותח סרטון…'
                    : clip
                    ? 'החלפת סרטון'
                    : 'בחירה מהגלריה'}
                </Text>
              </View>
            </Pressable>
          );
        })}
        <Text style={s.hint}>סנכרון אוטומטי</Text>
        <Text style={[s.instruction, s.syncInstruction]}>
          מחיאת כף אחת בתחילת שני הצילומים עוזרת לזהות את הפרש הזמן ביניהם.
        </Text>
      </ScrollView>
      <View style={s.footer}>
        <Button
          label="סנכרון הזוויות"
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
    textAlign: 'right',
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
  // Figma keeps the skater (45% across the 500 × 345 photo) centered.
  demoCover: {
    position: 'absolute',
    top: '-4%',
    left: '-0.47826%',
    width: '112.174%',
    height: '108%',
  },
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
    textAlign: 'right',
  },
  coverMeta: {
    fontFamily: font.medium,
    fontSize: 14,
    lineHeight: 20,
    color: color.paper,
    textAlign: 'right',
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
    textAlign: 'right',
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
    textAlign: 'right',
  },
  meta: {
    fontFamily: font.medium,
    fontSize: 14,
    lineHeight: 20,
    color: color.quiet,
    textAlign: 'right',
  },
  pressed: {opacity: 0.72},
  row: {
    paddingTop: 9,
    paddingBottom: 21,
    paddingLeft: 2,
    flexDirection: 'row-reverse',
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
    textAlign: 'right',
    marginTop: 7,
    marginBottom: 10,
  },
  picker: {
    flexDirection: 'row-reverse',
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
    right: 16,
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
    textAlign: 'right',
    direction: 'ltr',
    marginBottom: 6,
  },
  titleField: {
    height: 48,
    padding: 0,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  syncInstruction: {marginTop: 16, marginLeft: 12},
  hint: {
    fontFamily: font.bold,
    fontSize: 17,
    lineHeight: 24,
    color: color.paper,
    textAlign: 'right',
    marginTop: 56,
  },
  footer: {paddingHorizontal: 20, paddingTop: 12, paddingBottom: 18},
});
