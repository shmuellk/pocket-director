import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Alert, StatusBar} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {Clip, createEdit, Draft, Edit, media} from './src/media';
import {
  SavedDraft,
  isDemo,
  loadDrafts,
  removeDraft,
  resume,
  snapshot,
  storeDraft,
} from './src/drafts';
import {color, styles, StudioViewport} from './src/ui';
import {Editor} from './src/Editor';
import {Home, ImportProject} from './src/Home';
import {MotionProvider, MotionSettings} from './src/Motion';

function Project() {
  const [drafts, setDrafts] = useState<SavedDraft[]>([]);
  const [session, setSession] = useState<{
    draft: Draft;
    startInSync: boolean;
    initialTime?: number;
  } | null>(null);
  const [importing, setImporting] = useState(false);
  const [settings, setSettings] = useState(false);
  const [pending, setPending] = useState<string | null>('load');
  const writes = useRef(Promise.resolve());

  useEffect(() => {
    loadDrafts()
      .then(setDrafts)
      .catch(() =>
        Alert.alert('טעינת הטיוטות נכשלה', 'נסו לפתוח מחדש את האפליקציה.')
      )
      .finally(() => setPending(null));
  }, []);

  // Preserve edit order even when the user closes the editor or deletes a draft immediately.
  const save = useCallback((draft: Draft) => {
    const item = snapshot(draft);
    setDrafts((list) => [item, ...list.filter((row) => row.id !== item.id)]);
    writes.current = writes.current
      .then(() => storeDraft(item))
      .catch(() => {
        Alert.alert(
          'השמירה נכשלה',
          'השינויים האחרונים זמינים כעת רק עד סגירת האפליקציה. בדקו שיש מקום פנוי במכשיר.'
        );
      });
  }, []);

  const edited = useCallback(
    (edit: Edit) => {
      if (session) save({...session.draft, edit, updatedAt: Date.now()});
    },
    [session, save]
  );

  function start(a: Clip, b: Clip, name: string, fromDemo = false) {
    const updatedAt = Date.now();
    const base = name.trim() || 'קליפ חדש';
    let title = base;
    for (let num = 2; drafts.some((item) => item.title === title); num++) {
      title = base + ' ' + num;
    }
    const draft: Draft = {
      id: String(updatedAt),
      title,
      updatedAt,
      a,
      b,
      edit: createEdit(a, b),
    };
    if (fromDemo) draft.edit = {...draft.edit, first: 'B', cuts: [4000, 6000]};
    save(draft);
    setImporting(false);
    setSession({
      draft,
      initialTime: fromDemo ? 5000 : undefined,
      startInSync: !fromDemo || a.clap === null || b.clap === null,
    });
  }

  async function open(item?: SavedDraft) {
    if (pending) return;
    setPending(item?.id ?? 'demo');
    try {
      if (item) {
        const draft = await resume(item);
        const {trimStart, trimEnd} = draft.edit;
        const showJump = isDemo(item) && trimStart <= 5000 && trimEnd > 5000;
        setSession({
          draft,
          startInSync: false,
          initialTime: showJump ? 5000 : undefined,
        });
      } else {
        const [a, b] = await media.demo();
        start(a, b, 'קפיצה בטיילת', true);
      }
    } catch {
      if (item) {
        Alert.alert(
          'לא ניתן לפתוח את הטיוטה',
          'בדקו ששני סרטוני המקור עדיין זמינים במכשיר ושיש גישה אליהם.'
        );
      } else {
        Alert.alert('פתיחת הדמו נכשלה', 'בדקו שיש מקום פנוי במכשיר ונסו שוב.');
      }
    } finally {
      setPending(null);
    }
  }

  function confirmDelete(item: SavedDraft) {
    Alert.alert(
      'מחיקת טיוטה',
      'למחוק את הטיוטה ״' + item.title + '״? סרטוני המקור יישארו במכשיר.',
      [
        {text: 'ביטול', style: 'cancel'},
        {
          text: 'מחיקה',
          style: 'destructive',
          onPress: () => {
            setPending(item.id);
            writes.current = writes.current
              .then(() => removeDraft(item.id))
              .then(() =>
                setDrafts((rows) => rows.filter((row) => row.id !== item.id))
              )
              .catch(() => Alert.alert('מחיקת הטיוטה נכשלה'))
              .finally(() => setPending(null));
          },
        },
      ]
    );
  }

  if (settings) return <MotionSettings back={() => setSettings(false)} />;
  if (session) {
    const {draft, startInSync} = session;
    return (
      <Editor
        title={draft.title}
        a={draft.a}
        b={draft.b}
        initial={draft.edit}
        initialTime={session.initialTime}
        startInSync={startInSync}
        onChange={edited}
        close={() => setSession(null)}
      />
    );
  }
  if (importing)
    return <ImportProject start={start} back={() => setImporting(false)} />;
  return (
    <Home
      settings={() => setSettings(true)}
      drafts={drafts}
      pending={pending}
      open={open}
      newProject={() => setImporting(true)}
      onDelete={confirmDelete}
    />
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root}>
        <StatusBar barStyle="light-content" backgroundColor={color.ink} />
        <StudioViewport>
          <MotionProvider>
            <Project />
          </MotionProvider>
        </StudioViewport>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
