import React from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text as NativeText,
  TextProps,
  View,
  useWindowDimensions,
} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {
  ArrowLeftRight,
  ArrowLeft,
  ArrowUpRight,
  AudioLines,
  Check,
  ChevronRight,
  Crop,
  Download,
  Film,
  Frame,
  Maximize2,
  Minimize2,
  PanelsTopLeft,
  Pause,
  Play,
  Plus,
  Redo2,
  Scissors,
  Share2,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react-native';

export const color = {
  ink: '#0C0F12',
  paper: '#F3F7FB',
  mint: '#68FFD1',
  quiet: '#ABB4C0',
  mid: '#818F9D',
  key: '#1B2128',
  panel: '#13181E',
  divider: '#313942',
  glow: '#10392F',
  graph: '#A7ABFF',
  black: '#030506',
  low: '#46505D',
  sand: '#F4B579',
};
// iOS uses the registered PostScript name. Android resolves the font asset file.
export const font =
  Platform.OS === 'ios'
    ? {
        medium: 'Heebo-Medium',
        semi: 'Heebo-SemiBold',
        bold: 'Heebo-Bold',
        mono: 'IBMPlexMono-Medium',
        brand: 'SpaceGrotesk-Bold',
      }
    : {
        medium: 'HeeboMedium',
        semi: 'HeeboSemiBold',
        bold: 'HeeboBold',
        mono: 'IBMPlexMonoMedium',
        brand: 'SpaceGroteskBold',
      };

// Figma's 400 x 864 device includes 32/24 px of system chrome. Android
// supplies the real insets. Use the remaining height for flexible gaps.
export function useStudioSize() {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const safeWidth = window.width - insets.left - insets.right;
  const safeHeight = window.height - insets.top - insets.bottom;
  const scale = Math.max(0.82, Math.min(1.12, safeWidth / 400));
  return {width: safeWidth / scale, height: safeHeight / scale, scale};
}

export function StudioViewport({children}: {children: React.ReactNode}) {
  const {width, height, scale} = useStudioSize();
  return (
    <View style={styles.viewport}>
      <View style={{width, height, transform: [{scale}]}}>{children}</View>
    </View>
  );
}

const leading: Record<number, number> = {
  11: 16,
  12: 18,
  13: 20,
  14: 20,
  16: 24,
  17: 24,
  18: 24,
  19: 26,
  22: 28,
  24: 34,
  33: 42,
};
// Keep the studio labels and numbers on their designed baseline, without
// Android's extra ascent/descent padding. Native accessibility labels remain.
export function Text({style, ...props}: TextProps) {
  const size = StyleSheet.flatten(style)?.fontSize;
  return (
    <NativeText
      allowFontScaling={false}
      {...props}
      style={[
        {
          includeFontPadding: false,
          lineHeight: size ? leading[size] : undefined,
        },
        style,
      ]}
    />
  );
}

const icons = {
  play: Play,
  plus: Plus,
  trash: Trash2,
  film: Film,
  check: Check,
  swap: ArrowLeftRight,
  back: ArrowLeft,
  undo: Undo2,
  redo: Redo2,
  pause: Pause,
  trim: Scissors,
  sound: Volume2,
  mute: VolumeX,
  frame: Frame,
  crop: Crop,
  sync: AudioLines,
  export: Download,
  share: Share2,
  close: X,
  settings: SlidersHorizontal,
  brand: PanelsTopLeft,
  chevron: ChevronRight,
  previous: SkipBack,
  next: SkipForward,
  expand: Maximize2,
  minimize: Minimize2,
  launch: ArrowUpRight,
};
export type IconName = keyof typeof icons;
export function Icon({
  name,
  size = 22,
  color: tint = color.paper,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  const Glyph = icons[name];
  return (
    <Glyph
      color={tint}
      size={size}
      strokeWidth={1.85}
      fill={name === 'play' || name === 'pause' ? tint : 'none'}
    />
  );
}

export function Tool({
  icon,
  label,
  onPress,
  disabled = false,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{disabled}}
      disabled={disabled}
      style={({pressed}) => [
        styles.tool,
        {opacity: disabled ? 0.38 : pressed ? 0.6 : 1},
      ]}
    >
      <Icon
        name={icon}
        size={icon === 'previous' || icon === 'next' ? 20 : 22}
      />
    </Pressable>
  );
}
export function Button({
  label,
  onPress,
  disabled = false,
  small = false,
  icon,
  secondary = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  small?: boolean;
  icon?: IconName;
  secondary?: boolean;
}) {
  const tint = secondary ? color.paper : color.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{disabled}}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({pressed}) => [
        styles.button,
        small && styles.smallButton,
        secondary && styles.secondary,
        {opacity: disabled ? 0.42 : pressed ? 0.74 : 1},
      ]}
    >
      {icon && <Icon name={icon} color={tint} size={small ? 18 : 21} />}
      <Text
        numberOfLines={1}
        style={[styles.buttonText, {color: tint}, small && styles.launchLabel]}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function Header({
  title,
  back,
  action,
}: {
  title: string;
  back?: () => void;
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.header}>
      {back && <Tool icon="back" label="Back" onPress={back} />}
      <Text numberOfLines={1} style={styles.title}>
        {title}
      </Text>
      {action}
    </View>
  );
}
export const styles = StyleSheet.create({
  root: {flex: 1, backgroundColor: color.ink, direction: 'ltr'},
  viewport: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  body: {paddingHorizontal: 20, paddingVertical: 14, gap: 14, flexGrow: 1},
  header: {
    paddingLeft: 6,
    paddingRight: 16,
    minHeight: 62,
    paddingTop: 6,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    flex: 1,
    fontFamily: font.semi,
    fontSize: 19,
    lineHeight: 26,
    color: color.paper,
    textAlign: 'left',
  },
  text: {
    fontSize: 16,
    lineHeight: 24,
    fontFamily: font.medium,
    color: color.paper,
    textAlign: 'left',
  },
  link: {fontSize: 16, fontFamily: font.semi, color: color.mint},
  tool: {
    height: 48,
    width: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    borderRadius: 16,
    backgroundColor: color.mint,
    minHeight: 56,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  secondary: {
    backgroundColor: color.key,
    borderColor: color.divider,
    borderWidth: 1,
  },
  smallButton: {minHeight: 48, minWidth: 92, paddingHorizontal: 14, gap: 6},
  launchLabel: {fontFamily: font.medium, fontSize: 16},
  buttonText: {fontFamily: font.bold, fontSize: 17, color: color.ink},
});
