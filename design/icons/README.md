# Hayame app icon

One icon for both apps, in the plain style current app icons share: the car mark alone, in flat
white, centred at 78% of the tile width on brand blue (#2794E8 at the top to #0F77CB at the bottom,
around the brand's #1484D9). Nothing else is on the tile: no shine, glow or reflection. The mark is
drawn slightly heavier than the master logo so it holds up at icon size. Everything is generated
from the master logo in `public/logo-white.png` by `make-icons.swift`, so the two platforms never
drift apart.

## What ships where

| Platform | Asset | Notes |
| --- | --- | --- |
| iOS 26+ | `HayameIOS/HayameIOS/AppIcon.icon` | Icon Composer package: brand-blue fill plus one `car` glass layer. iOS renders it in Liquid Glass and derives the dark, clear and tinted appearances itself. |
| iOS 17/18 | `HayameIOS/HayameIOS/Assets.xcassets/AppIcon.appiconset` | Flat fallback at every required size, same composition. |
| Android 8+ | `android-native/.../mipmap-*/ic_launcher_foreground.png`, `_monochrome.png`, `drawable/ic_launcher_background.xml` | Adaptive icon: brand-blue background drawable, flat white car foreground sized for the 66 dp safe zone, monochrome layer for themed icons (Android 13+). |
| Android (legacy) | `mipmap-*/ic_launcher.png`, `ic_launcher_round.png` | Not used on minSdk 26 devices, regenerated for consistency. |
| Stores | `app-store-1024.png`, `play-store-512.png` | Full-bleed marketing icons. |

`preview-android-round.png` shows how a round-mask launcher crops the adaptive icon.

## Alternate "Name" icon

Settings > Appearance > App icon lets users switch between the logo and the HAYAME wordmark. The
generator also emits that second icon:

| Platform | Asset |
| --- | --- |
| iOS 26+ | `HayameIOS/HayameIOS/AppIconWordmark.icon` (wired via `ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES`) |
| iOS 17/18 | `Assets.xcassets/AppIconWordmark.appiconset` |
| iOS picker previews | `Assets.xcassets/AppIconPreviewLogo.imageset`, `AppIconPreviewWordmark.imageset` |
| Android | `mipmap-*/ic_launcher_wordmark*.png`, `mipmap-anydpi-v26/ic_launcher_wordmark*.xml`, picker previews in `drawable-nodpi/app_icon_preview_*.png` |

On iOS the switch goes through `UIApplication.setAlternateIconName` (`App/AppIconManager.swift`). On
Android it toggles the `LauncherLogo` / `LauncherWordmark` activity aliases declared in the manifest
(`core/AppIconManager.kt`); launchers refresh the drawer icon on their own and may rebuild home-screen
shortcuts when they do.

## Regenerate

```sh
swiftc -O -o /tmp/make-icons design/icons/make-icons.swift
/tmp/make-icons "$(pwd)"
```

Then rebuild both apps. To tweak the composition edit `carFraction` / `wordFraction` in
`make-icons.swift` (each mark's width as a share of the tile), the `heavier:` values (how much
weight is added to the strokes) or the two blues in `blueTop` / `blueBottom`. Open `AppIcon.icon`
in Icon Composer (bundled with Xcode 26) to adjust glass settings per layer.
