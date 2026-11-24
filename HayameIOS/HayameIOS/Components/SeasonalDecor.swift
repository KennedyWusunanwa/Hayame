import SwiftUI
import UIKit

// MARK: - Seasonal decorations
//
// Everything a seasonal theme draws (see `Theme/SeasonalTheme.swift` for what
// is live and when). All of it is vector work in a `Canvas` or a `Shape`: one
// canvas per effect, never a view per snowflake, so scrolling stays smooth.
// Nothing here takes touches, Reduce Motion holds it still, and animation
// pauses while the app is in the background.
//
// Screens use three entry points:
//   `.seasonalRootDecor()`   on a tab's root screen: lights along the top, light snowfall
//   `SeasonalGreetingBanner` at the top of renter Home and host Home
//   `SeasonalSplashLayer`    on the splash, plus `SeasonalTabBarCap` on the tab bar
// With no theme live each of them draws nothing and takes no space.

// MARK: Snow

struct SeasonalSnowFlake {
    /// Position as a share of the canvas (0...1).
    let x: Double
    let y: Double
    /// Radius in points.
    let radius: CGFloat
    let opacity: Double
    /// Fall speed in points per second.
    let speed: Double
    let swayAmplitude: CGFloat
    let swayFrequency: Double
    let phase: Double
}

enum SeasonalSnow {
    /// The splash: about 60 flakes in three depths, near ones larger, brighter and faster.
    static let splash: [SeasonalSnowFlake] =
        flakes(count: 16, seed: 11, diameter: 3.6...4.5, opacity: 0.75...0.9, speed: 44...60, sway: 10...16)
        + flakes(count: 20, seed: 23, diameter: 2.4...3.6, opacity: 0.5...0.75, speed: 30...44, sway: 7...12)
        + flakes(count: 24, seed: 37, diameter: 1.5...2.4, opacity: 0.35...0.5, speed: 18...30, sway: 4...8)

    /// Root tab screens: sparse, slow, and only over the top of the page.
    static let rootScreen: [SeasonalSnowFlake] =
        flakes(count: 24, seed: 53, diameter: 2.2...4.2, opacity: 0.55...1.0, speed: 14...30, sway: 5...10)

    /// The same flakes on every launch, so the picture never jumps about.
    static func flakes(
        count: Int,
        seed: UInt64,
        diameter: ClosedRange<CGFloat>,
        opacity: ClosedRange<Double>,
        speed: ClosedRange<Double>,
        sway: ClosedRange<CGFloat>
    ) -> [SeasonalSnowFlake] {
        var generator = SeasonalSeededGenerator(state: seed &* 0x9E3779B97F4A7C15)
        return (0..<count).map { _ in
            SeasonalSnowFlake(
                x: Double.random(in: 0...1, using: &generator),
                y: Double.random(in: 0...1, using: &generator),
                radius: CGFloat.random(in: diameter, using: &generator) / 2,
                opacity: Double.random(in: opacity, using: &generator),
                speed: Double.random(in: speed, using: &generator),
                swayAmplitude: CGFloat.random(in: sway, using: &generator),
                swayFrequency: Double.random(in: 0.5...1.1, using: &generator),
                phase: Double.random(in: 0...(2 * .pi), using: &generator)
            )
        }
    }
}

private struct SeasonalSeededGenerator: RandomNumberGenerator {
    var state: UInt64

    mutating func next() -> UInt64 {
        state &+= 0x9E3779B97F4A7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
        z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
        return z ^ (z >> 31)
    }
}

/// Snow falling over whatever it is laid on. One canvas, redrawn 30 times a
/// second; still under Reduce Motion and while the app is in the background.
struct SeasonalSnowfall: View {
    let flakes: [SeasonalSnowFlake]
    let color: Color

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase
    @State private var start = Date()

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30.0, paused: reduceMotion || scenePhase != .active)) { timeline in
            let time = reduceMotion ? 0 : timeline.date.timeIntervalSince(start)
            Canvas { context, size in
                let travel = Double(size.height) + 24
                for flake in flakes {
                    let fallen = (flake.y * travel + flake.speed * time).truncatingRemainder(dividingBy: travel)
                    let y = CGFloat(fallen) - 12
                    let x = CGFloat(flake.x) * size.width + CGFloat(sin(time * flake.swayFrequency + flake.phase)) * flake.swayAmplitude
                    let rect = CGRect(x: x - flake.radius, y: y - flake.radius, width: flake.radius * 2, height: flake.radius * 2)
                    context.fill(Path(ellipseIn: rect), with: .color(color.opacity(flake.opacity)))
                }
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

// MARK: String of lights

/// A wire that droops between its fixings, with bulbs that twinkle out of
/// step with one another.
struct SeasonalStringLights: View {
    let bulbs: [Color]
    let wireColor: Color
    var bulbCount: Int = 12
    var swags: Int = 4
    /// 1 suits a 26-point strip; the splash uses a larger string.
    var scale: CGFloat = 1

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase
    @State private var start = Date()

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 20.0, paused: reduceMotion || scenePhase != .active)) { timeline in
            let time = timeline.date.timeIntervalSince(start)
            Canvas { context, size in
                draw(in: &context, size: size, time: time)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func draw(in context: inout GraphicsContext, size: CGSize, time: TimeInterval) {
        guard !bulbs.isEmpty, bulbCount > 0, swags > 0 else { return }
        let top: CGFloat = 2 * scale
        let sag: CGFloat = 8 * scale
        let overhang: CGFloat = 6
        let swagWidth = (size.width + overhang * 2) / CGFloat(swags)

        var wire = Path()
        wire.move(to: CGPoint(x: -overhang, y: top))
        for index in 0..<swags {
            let x0 = -overhang + swagWidth * CGFloat(index)
            wire.addQuadCurve(
                to: CGPoint(x: x0 + swagWidth, y: top),
                control: CGPoint(x: x0 + swagWidth / 2, y: top + sag * 2)
            )
        }
        context.stroke(wire, with: .color(wireColor), style: StrokeStyle(lineWidth: 1.2 * scale, lineCap: .round))

        for index in 0..<bulbCount {
            let x = (CGFloat(index) + 0.5) / CGFloat(bulbCount) * size.width
            // Where on its swag this bulb hangs, and how low the wire is there.
            let along = ((x + overhang).truncatingRemainder(dividingBy: swagWidth)) / swagWidth
            let wireY = top + sag * 4 * along * (1 - along)
            let color = bulbs[index % bulbs.count]
            let glow: Double
            if reduceMotion {
                glow = 1
            } else {
                let wave = sin(time * (1.5 + 0.45 * Double(index % 3)) + Double(index) * 2.1)
                glow = 0.4 + 0.6 * (0.5 + 0.5 * wave)
            }

            let bulbWidth = 6.4 * scale
            let bulbHeight = 8.8 * scale
            let capHeight = 2.8 * scale
            let centre = CGPoint(x: x, y: wireY + capHeight + bulbHeight / 2)

            // Small enough to fade out inside the strip, so the glow is never cut off.
            let halo = bulbHeight * 1.1
            context.fill(
                Path(ellipseIn: CGRect(x: centre.x - halo, y: centre.y - halo, width: halo * 2, height: halo * 2)),
                with: .radialGradient(
                    Gradient(colors: [color.opacity(0.5 * glow), color.opacity(0)]),
                    center: centre,
                    startRadius: 0,
                    endRadius: halo
                )
            )

            let cap = CGRect(x: x - 1.7 * scale, y: wireY - 0.4 * scale, width: 3.4 * scale, height: capHeight + 0.6 * scale)
            context.fill(Path(roundedRect: cap, cornerRadius: 1 * scale), with: .color(wireColor))

            let bulb = CGRect(x: x - bulbWidth / 2, y: wireY + capHeight, width: bulbWidth, height: bulbHeight)
            context.fill(Path(ellipseIn: bulb), with: .color(color.opacity(0.55 + 0.45 * glow)))

            let shine = CGRect(x: x - bulbWidth * 0.28, y: wireY + capHeight + bulbHeight * 0.16, width: bulbWidth * 0.26, height: bulbHeight * 0.3)
            context.fill(Path(ellipseIn: shine), with: .color(Color.white.opacity(0.55 * glow)))
        }
    }
}

// MARK: Snow shapes

/// A bank of snow along the bottom of the splash: three soft humps.
struct SeasonalSnowDrift: Shape {
    func path(in rect: CGRect) -> Path {
        let w = rect.width
        let h = rect.height
        func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x: rect.minX + w * x, y: rect.minY + h * y)
        }
        var path = Path()
        path.move(to: point(0, 1))
        path.addLine(to: point(0, 0.5))
        path.addCurve(to: point(0.36, 0.3), control1: point(0.1, 0.14), control2: point(0.24, 0.1))
        path.addCurve(to: point(0.7, 0.44), control1: point(0.47, 0.48), control2: point(0.58, 0.64))
        path.addCurve(to: point(1, 0.16), control1: point(0.82, 0.24), control2: point(0.92, 0.02))
        path.addLine(to: point(1, 1))
        path.closeSubpath()
        return path
    }
}

/// Snow lying along a top edge: lumps above the edge, a few soft drips below.
/// The edge itself runs through the shape at 55% of its height.
struct SeasonalSnowCap: Shape {
    func path(in rect: CGRect) -> Path {
        let edge = rect.minY + rect.height * 0.55
        let above = rect.height * 0.55
        let below = rect.height * 0.45
        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: edge))

        let lumps: [CGFloat] = [0.7, 1, 0.6, 0.9, 0.65, 1, 0.75, 0.55]
        let lumpWidth = rect.width / CGFloat(lumps.count)
        for (index, lift) in lumps.enumerated() {
            let x0 = rect.minX + lumpWidth * CGFloat(index)
            path.addQuadCurve(
                to: CGPoint(x: x0 + lumpWidth, y: edge),
                control: CGPoint(x: x0 + lumpWidth / 2, y: edge - above * lift * 2)
            )
        }

        let drips: [CGFloat] = [0.45, 1, 0.3, 0.8, 0.5, 0.9]
        let dripWidth = rect.width / CGFloat(drips.count)
        for (index, drop) in drips.enumerated().reversed() {
            let x1 = rect.minX + dripWidth * CGFloat(index)
            path.addQuadCurve(
                to: CGPoint(x: x1, y: edge),
                control: CGPoint(x: x1 + dripWidth / 2, y: edge + below * drop * 2)
            )
        }
        path.closeSubpath()
        return path
    }
}

/// The snow cap for the floating tab bar. Lay it over the bar's capsule,
/// aligned to the top; it draws nothing when no winter theme is live.
struct SeasonalTabBarCap: View {
    @ObservedObject private var store = SeasonalThemeStore.shared
    @Environment(\.colorScheme) private var colorScheme

    private static let height: CGFloat = 10

    var body: some View {
        if let theme = store.active, theme.style.ornaments == .winterLights {
            let dark = colorScheme == .dark
            SeasonalSnowCap()
                .fill(dark ? Color(seasonalHex: 0xE8F1FA) : Color.white)
                .overlay(
                    // White snow on a white bar needs an edge to be seen at all.
                    SeasonalSnowCap()
                        .stroke(Color(seasonalHex: 0x9CC4E4).opacity(dark ? 0 : 0.9), lineWidth: 0.8)
                )
                .shadow(color: Color(seasonalHex: 0x3F78A8).opacity(dark ? 0 : 0.22), radius: 1.5, x: 0, y: 0.5)
                .frame(height: Self.height)
                // Keep clear of the capsule's rounded ends.
                .padding(.horizontal, 26)
                // The cap's edge line sits on the bar's top edge.
                .offset(y: -Self.height * 0.55)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
                .transition(.opacity)
        }
    }
}

// MARK: Holly

/// A sprig of holly: two leaves and three berries.
struct SeasonalHolly: View {
    let leaf: Color
    let berry: Color

    var body: some View {
        Canvas { context, size in
            let unit = min(size.width, size.height)
            let centre = CGPoint(x: size.width / 2, y: size.height * 0.56)

            for angle in [-38.0, 38.0] {
                var leafContext = context
                leafContext.translateBy(x: centre.x, y: centre.y)
                leafContext.rotate(by: .degrees(angle - 90))
                let path = Self.leafPath(length: unit * 0.56, width: unit * 0.3)
                leafContext.fill(path, with: .color(leaf))
                var rib = Path()
                rib.move(to: CGPoint(x: unit * 0.04, y: 0))
                rib.addLine(to: CGPoint(x: unit * 0.5, y: 0))
                leafContext.stroke(rib, with: .color(Color.black.opacity(0.18)), lineWidth: max(1, unit * 0.025))
            }

            let radius = unit * 0.105
            let berries = [
                CGPoint(x: centre.x - radius * 1.05, y: centre.y + radius * 0.5),
                CGPoint(x: centre.x + radius * 1.05, y: centre.y + radius * 0.5),
                CGPoint(x: centre.x, y: centre.y - radius * 0.95)
            ]
            for point in berries {
                let rect = CGRect(x: point.x - radius, y: point.y - radius, width: radius * 2, height: radius * 2)
                context.fill(Path(ellipseIn: rect), with: .color(berry))
                let shine = CGRect(x: point.x - radius * 0.5, y: point.y - radius * 0.55, width: radius * 0.5, height: radius * 0.5)
                context.fill(Path(ellipseIn: shine), with: .color(Color.white.opacity(0.7)))
            }
        }
        .accessibilityHidden(true)
    }

    /// A holly leaf lying along +x from the origin: pointed spikes with the
    /// edge scooped in between them.
    private static func leafPath(length: CGFloat, width: CGFloat) -> Path {
        let spikes: [(CGFloat, CGFloat)] = [(0.2, 0.78), (0.48, 1), (0.76, 0.7)]
        var upper: [CGPoint] = [CGPoint(x: 0, y: 0)]
        for (along, reach) in spikes {
            upper.append(CGPoint(x: length * along, y: -width / 2 * reach))
        }
        upper.append(CGPoint(x: length, y: 0))

        // The edge is scooped in towards the midrib between one spike and the next.
        func scoop(_ from: CGPoint, _ to: CGPoint) -> CGPoint {
            CGPoint(x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 * 0.3)
        }
        let lower = upper.map { CGPoint(x: $0.x, y: -$0.y) }
        var path = Path()
        path.move(to: upper[0])
        for index in 1..<upper.count {
            path.addQuadCurve(to: upper[index], control: scoop(upper[index - 1], upper[index]))
        }
        for index in stride(from: lower.count - 2, through: 0, by: -1) {
            path.addQuadCurve(to: lower[index], control: scoop(lower[index + 1], lower[index]))
        }
        path.closeSubpath()
        return path
    }
}

// MARK: Greeting card

/// The season's greeting, for the top of renter Home and host Home. Closing
/// it is remembered for that theme and year. Draws nothing when no theme is live.
struct SeasonalGreetingBanner: View {
    @ObservedObject private var store = SeasonalThemeStore.shared

    var body: some View {
        if let theme = store.active, !store.isGreetingDismissed(theme) {
            SeasonalGreetingCard(theme: theme) {
                HayameHaptics.select()
                withAnimation(HayameMotion.respecting(HayameMotion.settle)) {
                    store.dismissGreeting(theme)
                }
            }
            .transition(.move(edge: .top).combined(with: .opacity))
        }
    }
}

private struct SeasonalGreetingCard: View {
    let theme: ActiveSeasonalTheme
    let onClose: () -> Void

    var body: some View {
        let palette = theme.style.palette
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text(theme.greeting)
                    .font(.hayame(size: 18, weight: .bold))
                    .foregroundStyle(.white)
                    .fixedSize(horizontal: false, vertical: true)
                Text(theme.message)
                    .font(.hayame(size: 13, weight: .medium))
                    .foregroundStyle(Color.white.opacity(0.9))
                    .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 4)
            SeasonalHolly(leaf: palette.leaf, berry: palette.berry)
                .frame(width: 54, height: 54)
                .padding(.trailing, 22)
        }
        .padding(.leading, 16)
        .padding(.trailing, 12)
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(palette.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(alignment: .topTrailing) {
            Button(action: onClose) {
                Image(systemName: "xmark")
                    .font(.hayame(size: 10, weight: .bold))
                    .foregroundStyle(.white)
                    .frame(width: 26, height: 26)
                    .background(Color.white.opacity(0.2), in: Circle())
                    // A comfortable touch area around a small button.
                    .padding(8)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Close greeting")
        }
        .accessibilityElement(children: .contain)
    }
}

// MARK: Root tab screens

extension View {
    /// Seasonal dress for a tab's root screen: the string of lights along the
    /// top, under the status bar, and a light snowfall over the upper part of
    /// the page. Adds nothing, and moves nothing, when no theme is live.
    func seasonalRootDecor() -> some View {
        modifier(SeasonalRootDecorModifier())
    }
}

private struct SeasonalRootDecorModifier: ViewModifier {
    @ObservedObject private var store = SeasonalThemeStore.shared
    @Environment(\.colorScheme) private var colorScheme

    private static let lightsHeight: CGFloat = 26

    func body(content: Content) -> some View {
        let theme = store.active
        content
            .safeAreaInset(edge: .top, spacing: 0) {
                if let theme, theme.style.ornaments == .winterLights {
                    SeasonalStringLights(
                        bulbs: theme.style.palette.bulbs,
                        wireColor: colorScheme == .dark
                            ? Color.white.opacity(0.38)
                            : Color(seasonalHex: 0x24493A).opacity(0.6)
                    )
                    .frame(height: Self.lightsHeight)
                    .frame(maxWidth: .infinity)
                    .transition(.opacity)
                }
            }
            .overlay(alignment: .top) {
                if let theme, theme.style.particles == .snow {
                    GeometryReader { proxy in
                        SeasonalSnowfall(
                            flakes: SeasonalSnow.rootScreen,
                            color: colorScheme == .dark ? theme.style.palette.particleOnDark : theme.style.palette.particleOnLight
                        )
                        // The upper part of the screen only, thinning out downwards.
                        .frame(height: proxy.size.height * 0.45)
                        .mask(
                            LinearGradient(
                                stops: [
                                    .init(color: .black, location: 0),
                                    .init(color: .black, location: 0.55),
                                    .init(color: .clear, location: 1)
                                ],
                                startPoint: .top,
                                endPoint: .bottom
                            )
                        )
                        .frame(maxHeight: .infinity, alignment: .top)
                    }
                    .ignoresSafeArea()
                    .allowsHitTesting(false)
                    .transition(.opacity)
                }
            }
    }
}

// MARK: Splash

/// What a theme adds to the splash, behind the logo: a snow drift along the
/// bottom, falling snow and the string of lights across the top.
struct SeasonalSplashLayer: View {
    let theme: ActiveSeasonalTheme
    let size: CGSize
    let darkMode: Bool

    private var snowColor: Color {
        darkMode ? Color(seasonalHex: 0xDCE9F8) : .white
    }

    /// Below the status bar and the Dynamic Island.
    private var topInset: CGFloat {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        let inset = scene?.windows.first(where: \.isKeyWindow)?.safeAreaInsets.top ?? scene?.windows.first?.safeAreaInsets.top ?? 54
        return max(inset, 24)
    }

    var body: some View {
        ZStack {
            if theme.style.ornaments == .winterLights {
                ZStack(alignment: .bottom) {
                    SeasonalSnowDrift()
                        .fill(snowColor.opacity(darkMode ? 0.3 : 0.42))
                        .frame(height: 104)
                        .scaleEffect(x: -1, y: 1)
                    SeasonalSnowDrift()
                        .fill(snowColor.opacity(darkMode ? 0.86 : 0.95))
                        .frame(height: 70)
                }
                .frame(width: size.width, height: size.height, alignment: .bottom)
            }

            if theme.style.particles == .snow {
                SeasonalSnowfall(flakes: SeasonalSnow.splash, color: snowColor)
                    .frame(width: size.width, height: size.height)
            }

            if theme.style.ornaments == .winterLights {
                SeasonalStringLights(
                    bulbs: theme.style.palette.bulbs,
                    wireColor: Color.white.opacity(darkMode ? 0.45 : 0.6),
                    scale: 1.5
                )
                .frame(width: size.width, height: 40)
                .frame(width: size.width, height: size.height, alignment: .top)
                .offset(y: topInset + 4)
            }
        }
        .frame(width: size.width, height: size.height)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
