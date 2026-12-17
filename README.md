# Pocket Director

**A two-camera video editor for Android.** Film a skateboard jump from two angles, clap once to sync the recordings, then tap between cameras to cut the scene. The editor keeps one soundtrack running across every cut and renders the MP4 on the phone.

[**Watch the 38-second walkthrough**](docs/demo/pocket-director.mp4) · [Download MP4](https://raw.githubusercontent.com/shmuellk/pocket-director/feature/android-video-editor/docs/demo/pocket-director.mp4) · [Try the Figma prototype](https://www.figma.com/proto/IGkzPeMJiAbcua5v3eSmII/Pocket-Director?page-id=0%3A1&node-id=3-220&starting-point-node-id=3%3A220&scaling=scale-down) · [Open the design file](https://www.figma.com/design/IGkzPeMJiAbcua5v3eSmII/Pocket-Director?node-id=3-455)

[![Two synchronized views of a skate jump, a camera switch in the Android editor and a vertical crop preview](docs/demo/preview.gif)](docs/demo/pocket-director.mp4)

The walkthrough uses Android emulator recordings. Jump to **0:04** for audio sync, **0:10** for live cutting, **0:22** for framing, or **0:28** to see the full ten-second export with its original audio.

## Run on Android

Use Node.js 20.19.4 or newer, a JDK compatible with Gradle 8.14.3, Android SDK 36 with Build Tools 36.0.0, and an Android 10+ device or emulator. Set `ANDROID_HOME` to your SDK directory and add `platform-tools` to your path. The test build used JDK 21 and the ARM64 Android emulator.

```sh
git clone https://github.com/shmuellk/pocket-director.git
cd pocket-director
npm ci
npm start
```

Leave Metro running. In a second terminal, from the project directory, start an emulator or connect a phone with USB debugging enabled. Confirm that `adb devices` lists it as a device, then run the app.

```sh
adb devices
npm run android
```

Both demo videos are included. All editing and export run on the device. The standalone APK works offline without an account, backend, or API keys.

## Try the skate demo

The app has a Hebrew, right-to-left interface. Time runs left to right.

1. **Open the demo** by tapping **התנסות בדמו**. On first launch this is the large project card. If you already have drafts, scroll below them. The editor opens at the jump, five seconds into the clip.
2. **Check the sync** under **סנכרון**. The clap occurs one second later in camera B. Tap the previews to play, or adjust the offset by one frame or half a second. Tap **מעבר לעריכה** to return.
3. **Make a cut** by tapping B at the jump. The third shot now starts at five seconds instead of six. Undo the change, start playback and try switching live. You can also swipe across the monitor, drag a cut boundary, pinch to zoom or long-press the timeline for zoom controls.
4. **Shape the result** with **קיצור** to trim, **שמע** to choose A, B or mute, and **מסגרת** to set the aspect ratio. Original framing fits both cameras inside A’s aspect ratio. Fixed formats center-crop each source independently.
5. **Export** with **ייצוא**. Preview the crop, select 720p or 1080p and tap **שמירה למכשיר**. Play the result from the confirmation screen or open the Android share sheet. The MP4 is saved in `Movies/PocketDirector`.

To use your own videos, choose **פרויקט חדש**, tap the title to name your project and pick two recordings of the same action. A clear clap in the first 15 seconds of both recordings helps automatic sync. If the room is noisy or one track is silent, align a visible event manually.

<p align="center">
  <img src="docs/screenshots/sync.png" width="30%" alt="Aligned audio waveforms and frame-level sync controls" />
  <img src="docs/screenshots/editor.png" width="30%" alt="Live monitor, camera selectors and editable timeline at the jump" />
  <img src="docs/screenshots/export.png" width="30%" alt="Portrait crop guides and 1080p output settings" />
</p>

## How the edit works

The central problem is keeping cuts in the right place when two cameras start recording at different times. Pocket Director stores each edit in milliseconds on **one shared timeline**. It applies the source offsets when seeking and rendering.

The bundled clips run for 10 and 11 seconds. Camera B starts recording one second before A, so time zero on the shared timeline maps to second one in B. The usable overlap is ten seconds.

| Timeline | Picture | Source range | Continuous audio |
| --- | --- | --- | --- |
| 0–4 s | B · low | 1–5 s | A · 0–4 s |
| 4–6 s | A · wide | 4–6 s | A · 4–6 s |
| 6–10 s | B · low | 7–11 s | A · 6–10 s |

- **Import and sync.** The [Kotlin media bridge](android/app/src/main/java/com/pocketdirector/DirectorMedia.kt) opens Android documents and samples thumbnails. [AudioClap](android/app/src/main/java/com/pocketdirector/AudioClap.kt) decodes audio with MediaCodec, measures peaks in 10 ms windows and compares sharp transients against their surroundings. A separate amplitude envelope drives the SVG waveform.
- **Playback.** [Preview](src/Preview.tsx) keeps two video players running, follows the audio source’s clock and corrects drift after seeks or buffering. The camera cards use sampled frames so the editor only needs two video decoders.
- **Editing.** [TypeScript timeline logic](src/media.ts) calculates overlap, merges adjacent shots from the same camera and turns trim boundaries and cuts into ordered segments. [Timeline](src/Timeline.tsx) handles scrubbing, zoom and cut gestures. [Framing](src/framing.ts) maps the output crop onto the visible source pixels.
- **Export.** [ClipComposition](android/app/src/main/java/com/pocketdirector/ClipComposition.kt) builds an AndroidX Media3 composition from those segments. It renders the picture separately from the continuous audio track. Transformer encodes H.264 video and optional AAC audio. MediaStore publishes the finished file to the gallery.
- **Drafts.** [AsyncStorage](src/drafts.ts) holds edit decisions, a poster and references to the source videos. Keep the originals accessible. Moving them or revoking access can prevent a draft from reopening.

## Design and motion

The [Figma project](https://www.figma.com/design/IGkzPeMJiAbcua5v3eSmII/Pocket-Director?node-id=3-455) covers the flow from import to sharing. The app uses Heebo, Space Grotesk and IBM Plex Mono, SVG controls and Lottie feedback for sync and save. Select **תצוגה ותנועה** to preview the animations or enable reduced motion. Android’s reduced motion setting also activates the static SVGs.

The [design captures](docs/motion/figma) and [Android screenshots](docs/screenshots) are available directly on GitHub. After cloning, open [compare.html](docs/screenshots/compare.html) locally for a side-by-side comparison or [overview.html](docs/motion/overview.html) for the motion study.

## Verify or build a standalone demo

```sh
npm run typecheck
npm test -- --runInBand
```

The tests exercise offset handling, cut order, trimming, frame stepping and crop geometry. For a standalone ARM64 test APK with the JavaScript bundle included, run the following from the project root.

```sh
cd android
./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Windows users can run `gradlew.bat`. The APK is written to `android/app/build/outputs/apk/release/app-release.apk`. This build uses a local Android debug key for testing. A store release needs its own signing configuration.

**Scope.** The native media pipeline currently targets Android. The app accepts two clips per project. Automatic sync is a clap detector and can pick the wrong peak, especially with music or repeated impacts. The manual controls are available for these cases.
