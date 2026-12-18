import React, {createContext, useContext, useState, useEffect} from 'react';
import {
  AccessibilityInfo,
  Alert,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import LottieView from 'lottie-react-native';
import SyncIcon from '../docs/motion/sync.svg';
import SavedIcon from '../docs/motion/saved.svg';
import {Button, Header, Text, color, font, styles, useStudioSize} from './ui';

const STORAGE_KEY = 'director.reduceMotion';
const assets = {
  sync: require('../docs/motion/sync.json'),
  saved: require('../docs/motion/saved.json'),
};
const Preferences = createContext({
  reduced: true,
  system: false,
  change: (_v: boolean) => {},
});

export function MotionProvider({children}: {children: React.ReactNode}) {
  const [system, setSystem] = useState(false);
  const [manual, setManual] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    const listener = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setSystem
    );
    Promise.all([
      AccessibilityInfo.isReduceMotionEnabled().catch(() => false),
      AsyncStorage.getItem(STORAGE_KEY).catch(() => null),
    ]).then(([value, setting]) => {
      if (active) {
        setSystem(value);
        setManual(setting === '1');
      }
    });
    return () => {
      active = false;
      listener.remove();
    };
  }, []);
  const change = (value: boolean) => {
    setManual(value);
    AsyncStorage.setItem(STORAGE_KEY, value ? '1' : '0').catch(() =>
      Alert.alert(
        'Couldn’t save your preference',
        'This setting applies until you close the app.'
      )
    );
  };
  return (
    <Preferences.Provider
      value={{system, reduced: system || manual !== false, change}}
    >
      {children}
    </Preferences.Provider>
  );
}
export function useReducedMotion() {
  return useContext(Preferences).reduced;
}

export function MotionMark({
  kind,
  size = 150,
}: {
  kind: keyof typeof assets;
  size?: number;
}) {
  const reduced = useReducedMotion();
  const [failed, setFailed] = useState(false);
  const Still = kind === 'sync' ? SyncIcon : SavedIcon;
  return reduced || failed ? (
    <Still width={size} height={size} />
  ) : (
    <LottieView
      source={assets[kind]}
      autoPlay
      loop={false}
      style={{width: size, height: size}}
      onAnimationFailure={() => setFailed(true)}
    />
  );
}
export function MotionSettings({back}: {back: () => void}) {
  const {system, reduced, change} = useContext(Preferences);
  const {width} = useStudioSize();
  const markSize = Math.min(175, (width - 48) / 2);
  useEffect(() => {
    const s = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => s.remove();
  }, [back]);
  return (
    <View style={styles.root}>
      <Header title="Display & motion" back={back} />
      <ScrollView contentContainerStyle={s.body}>
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel="Reduce motion"
          accessibilityState={{checked: reduced, disabled: system}}
          onPress={() => change(!reduced)}
          disabled={system}
          style={s.toggle}
        >
          <Text style={s.heading}>Reduce motion</Text>
          <View style={[s.rail, reduced && s.activeRail]}>
            <View style={[s.thumb, reduced && s.activeThumb]} />
          </View>
        </Pressable>
        <Text style={[s.explainer, s.description]}>
          {system
            ? 'Reduce motion is on in your device settings.'
            : 'Skip transitions and use still icons for sync and save.'}
        </Text>
        <View style={s.sep} />
        <Text style={s.heading}>Animation previews</Text>
        <View style={s.samples}>
          {(['sync', 'saved'] as const).map((kind) => (
            <View key={kind} style={s.example}>
              <View style={s.card}>
                <MotionMark kind={kind} size={markSize} />
              </View>
              <Text style={s.explainer}>
                {kind === 'sync' ? 'Sync' : 'Save'}
              </Text>
            </View>
          ))}
        </View>
        <View style={{flex: 1, minHeight: 24}} />
        <Button label="Back to projects" onPress={back} />
      </ScrollView>
    </View>
  );
}
const s = StyleSheet.create({
  body: {padding: 20, paddingTop: 43, flexGrow: 1},
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingRight: 4,
  },
  rail: {
    backgroundColor: color.low,
    width: 56,
    height: 32,
    padding: 5,
    borderRadius: 16,
  },
  activeRail: {backgroundColor: color.mint},
  thumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: color.paper,
  },
  activeThumb: {marginLeft: 22, backgroundColor: color.ink},
  heading: {
    color: color.paper,
    fontSize: 19,
    lineHeight: 26,
    fontFamily: font.semi,
    textAlign: 'left',
  },
  explainer: {...styles.text, color: color.quiet},
  description: {marginTop: 25, marginRight: 12, minHeight: 48},
  sep: {
    height: 1,
    backgroundColor: color.divider,
    marginTop: 50,
    marginBottom: 36,
  },
  samples: {flexDirection: 'row', gap: 8, marginTop: 26},
  example: {flex: 1, alignItems: 'center', gap: 22},
  card: {
    backgroundColor: color.panel,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    overflow: 'hidden',
  },
});
