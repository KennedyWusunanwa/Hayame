import SwiftUI

struct SplashScreen: View {
    var darkMode: Bool = false

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var appeared = false
    @State private var animateRings = false
    @State private var animateField = false
    @State private var breathing = false
    @State private var sweep = false
    @State private var revealStart = Date()
    /// The seasonal theme live when the splash opened, if any. Held for the
    /// life of the splash so nothing pops in half-way through.
    @State private var seasonalTheme = SeasonalThemeStore.shared.active
    @State private var showSeasonalGreeting = false

    // Deterministic decorative "bokeh" pattern so the layout never jitters
    // between launches. Values are relative to the screen size.
    private let bokeh: [BokehDot] = [
        BokehDot(x: 0.16, y: 0.18, size: 0.32, opacity: 0.07, drift: 22, phase: 0.0),
        BokehDot(x: 0.84, y: 0.12, size: 0.24, opacity: 0.08, drift: 18, phase: 0.6),
        BokehDot(x: 0.90, y: 0.46, size: 0.42, opacity: 0.05, drift: 28, phase: 1.2),
        BokehDot(x: 0.10, y: 0.62, size: 0.36, opacity: 0.06, drift: 24, phase: 1.8),
        BokehDot(x: 0.74, y: 0.82, size: 0.28, opacity: 0.07, drift: 20, phase: 2.4),
        BokehDot(x: 0.30, y: 0.88, size: 0.22, opacity: 0.06, drift: 16, phase: 3.0),
        BokehDot(x: 0.50, y: 0.30, size: 0.18, opacity: 0.06, drift: 14, phase: 3.6)
    ]

    var body: some View {
        GeometryReader { geo in
            let logoWidth = min(max(geo.size.width * 0.62, 230), 300)

            ZStack {
                animatedBackground(size: geo.size)
                bokehLayer(size: geo.size)
                SplashPalms(size: geo.size, startDate: revealStart, darkMode: darkMode)

                if let seasonalTheme {
                    SeasonalSplashLayer(theme: seasonalTheme, size: geo.size, darkMode: darkMode)
                }

                VStack(spacing: 34) {
                    ZStack {
                        logoGlow
                        rippleRings
                        HayameLogoReveal(width: logoWidth, startDate: revealStart, darkMode: darkMode)
                            .scaleEffect(breathing ? 1.02 : 0.995)
                            .shadow(color: logoShadow, radius: 20, x: 0, y: 6)
                    }
                    .frame(height: logoWidth * 0.9)
                    // The season's greeting sits in the clear band under the
                    // wordmark, so the logo stays exactly where it always is.
                    .overlay(alignment: .bottom) {
                        if let seasonalTheme {
                            Text(seasonalTheme.greeting)
                                .font(.hayame(size: 20, weight: .bold))
                                .foregroundStyle(.white)
                                .lineLimit(1)
                                .minimumScaleFactor(0.7)
                                .shadow(color: logoShadow, radius: 8, x: 0, y: 2)
                                .opacity(showSeasonalGreeting ? 1 : 0)
                                .offset(y: showSeasonalGreeting ? 0 : 8)
                                .accessibilityHidden(!showSeasonalGreeting)
                        }
                    }

                    loaderDots
                        .opacity(appeared ? 1 : 0)
                }
                .frame(width: geo.size.width, height: geo.size.height)
            }
            .ignoresSafeArea()
        }
        .ignoresSafeArea()
        .onAppear {
            logSplash("view appeared")
            revealStart = Date()
            // The loader dots join once the logo has landed.
            withAnimation(.easeOut(duration: 0.5).delay(reduceMotion ? 0.2 : 2.2)) {
                appeared = true
            }
            // The greeting follows the logo in, once the word and the car are home.
            withAnimation(.easeOut(duration: 0.55).delay(reduceMotion ? 0.2 : 2.0)) {
                showSeasonalGreeting = true
            }
            withAnimation(.easeInOut(duration: 2.8).repeatForever(autoreverses: true).delay(2.6)) {
                breathing = true
            }
            withAnimation(.easeInOut(duration: 8).repeatForever(autoreverses: true)) {
                animateField = true
            }
            withAnimation(.linear(duration: 2.8).repeatForever(autoreverses: false)) {
                sweep = true
            }
            animateRings = true
        }
        .onDisappear {
            logSplash("view disappeared")
        }
    }

    // MARK: - Palette

    private var backgroundColors: [Color] {
        darkMode
            ? [
                Color(red: 0.05, green: 0.16, blue: 0.29),
                Color(red: 0.03, green: 0.10, blue: 0.19),
                Color(red: 0.01, green: 0.05, blue: 0.11)
              ]
            : [
                Color(red: 0.16, green: 0.64, blue: 0.96),
                Color(red: 0.08, green: 0.54, blue: 0.90),
                Color(red: 0.05, green: 0.44, blue: 0.80)
              ]
    }

    private var accent: Color {
        // Brand blue glow used for rings/halo in dark mode; soft white in light.
        darkMode ? Color(red: 0.30, green: 0.70, blue: 1.0) : .white
    }

    // Gentle, blue-tinted depth shadow instead of a harsh black drop shadow.
    private var logoShadow: Color {
        darkMode
            ? Color(red: 0.20, green: 0.58, blue: 1.0).opacity(0.45)
            : Color(red: 0.02, green: 0.20, blue: 0.42).opacity(0.18)
    }

    // MARK: - Background

    private func animatedBackground(size: CGSize) -> some View {
        ZStack {
            LinearGradient(
                colors: backgroundColors,
                startPoint: animateField ? .topLeading : .top,
                endPoint: animateField ? .bottomTrailing : .bottom
            )

            // Soft off-center light so the gradient feels smooth, not flat.
            RadialGradient(
                colors: [Color.white.opacity(darkMode ? 0.05 : 0.14), Color.clear],
                center: UnitPoint(x: 0.5, y: 0.38),
                startRadius: 0,
                endRadius: size.width * (animateField ? 0.95 : 0.78)
            )
        }
    }

    private func bokehLayer(size: CGSize) -> some View {
        ZStack {
            ForEach(bokeh.indices, id: \.self) { index in
                let dot = bokeh[index]
                Circle()
                    .fill(Color.white.opacity(dot.opacity))
                    .frame(width: size.width * dot.size, height: size.width * dot.size)
                    .blur(radius: 14)
                    .position(
                        x: size.width * dot.x,
                        y: size.height * dot.y + (animateField ? -dot.drift : dot.drift)
                    )
                    .scaleEffect(breathing ? 1.06 : 0.94)
                    .animation(
                        .easeInOut(duration: 3.2 + dot.phase)
                            .repeatForever(autoreverses: true)
                            .delay(dot.phase * 0.2),
                        value: breathing
                    )
            }
        }
    }

    // MARK: - Center decorations

    // Gentle, large, diffuse glow that adds depth behind the logo without a hard
    // bright disc (which previously washed the white logo out).
    private var logoGlow: some View {
        Circle()
            .fill(
                RadialGradient(
                    colors: [
                        accent.opacity(darkMode ? 0.26 : 0.16),
                        accent.opacity(0.0)
                    ],
                    center: .center,
                    startRadius: 6,
                    endRadius: 170
                )
            )
            .frame(width: 360, height: 360)
            .blur(radius: 12)
            .scaleEffect(breathing ? 1.06 : 0.96)
    }

    // Subtle rings — present for a touch of depth, but quiet rather than busy.
    private var rippleRings: some View {
        ZStack {
            ForEach(0..<2, id: \.self) { i in
                Circle()
                    .stroke(accent.opacity(darkMode ? 0.26 : 0.20), lineWidth: 1.2)
                    .frame(width: 168, height: 168)
                    .scaleEffect(animateRings ? 2.3 : 0.8)
                    .opacity(animateRings ? 0 : (darkMode ? 0.34 : 0.26))
                    .animation(
                        .easeOut(duration: 3.4)
                            .repeatForever(autoreverses: false)
                            .delay(Double(i) * 1.5),
                        value: animateRings
                    )
            }
        }
    }

    private var loaderDots: some View {
        HStack(spacing: 10) {
            ForEach(0..<3, id: \.self) { i in
                Circle()
                    .fill(Color.white)
                    .frame(width: 7, height: 7)
                    .opacity(sweep ? 0.95 : 0.32)
                    .scaleEffect(sweep ? 1 : 0.82)
                    .animation(
                        .easeInOut(duration: 0.7)
                            .repeatForever(autoreverses: true)
                            .delay(Double(i) * 0.2),
                        value: sweep
                    )
            }
        }
    }

    private func logSplash(_ message: String) {
        #if DEBUG
        print("[HayameSplash] \(message)")
        #endif
    }
}

// MARK: - Palms

/// A palm tree: a gently curved trunk and drooping fronds. Drawn on a
/// 1240-wide grid (see `SplashPalms`), where a frond of about 300 suits the
/// fixed trunk width.
private struct SplashPalmShape: Shape {
    let base: CGPoint
    let crown: CGPoint
    let frond: CGFloat

    func path(in rect: CGRect) -> Path {
        var path = Path()
        // Trunk: tapered, bowed sideways.
        let bow = CGPoint(x: (base.x + crown.x) / 2 + (crown.x - base.x) * 0.6 - 40, y: (base.y + crown.y) / 2)
        let baseHalf: CGFloat = 34
        let topHalf: CGFloat = 14
        path.move(to: CGPoint(x: base.x - baseHalf, y: base.y))
        path.addQuadCurve(to: CGPoint(x: crown.x - topHalf, y: crown.y), control: CGPoint(x: bow.x - (baseHalf + topHalf) / 2, y: bow.y))
        path.addLine(to: CGPoint(x: crown.x + topHalf, y: crown.y))
        path.addQuadCurve(to: CGPoint(x: base.x + baseHalf, y: base.y), control: CGPoint(x: bow.x + (baseHalf + topHalf) / 2, y: bow.y))
        path.closeSubpath()

        // Fronds: arching leaves that rise from the crown and droop at the tips.
        let fronds: [(CGFloat, CGFloat)] = [
            (-1.0, 0.62), (-0.86, 0.22), (-0.58, -0.22), (-0.2, -0.46),
            (0.24, -0.44), (0.6, -0.2), (0.88, 0.24), (1.0, 0.6)
        ]
        for shape in fronds {
            let tip = CGPoint(x: crown.x + shape.0 * frond, y: crown.y + shape.1 * frond)
            let lift = min(shape.1, 0) * frond
            let upper = CGPoint(x: crown.x + shape.0 * frond * 0.5, y: crown.y + lift * 0.6 - frond * 0.34)
            let lower = CGPoint(x: crown.x + shape.0 * frond * 0.56, y: crown.y + lift * 0.5 - frond * 0.12)
            path.move(to: crown)
            path.addQuadCurve(to: tip, control: upper)
            path.addQuadCurve(to: crown, control: lower)
            path.closeSubpath()
        }
        path.addEllipse(in: CGRect(x: crown.x - 26, y: crown.y - 20, width: 52, height: 44))
        return path
    }
}

/// Palm trees standing in from both sides of the splash, low in the frame so
/// the logo keeps clear space. They grow up from the ground as the splash
/// opens, then sway. Pale and quiet in both appearances: soft white on the
/// blue of light mode, a dim sky blue on the navy of dark mode. Reduce Motion
/// shows them standing still.
private struct SplashPalms: View {
    let size: CGSize
    let startDate: Date
    let darkMode: Bool

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private static let grid = CGSize(width: 1240, height: 2200)
    /// base x, crown x, crown y, frond length, sway phase, grow delay
    private static let palms: [(CGFloat, CGFloat, CGFloat, CGFloat, Double, Double)] = [
        (-10, 60, 1790, 230, 0.9, 0.30),
        (150, 235, 1440, 310, 0.0, 0.10),
        (1250, 1180, 1730, 240, 2.1, 0.40),
        (1100, 1025, 1330, 330, 1.3, 0.20)
    ]

    private var tint: Color {
        darkMode ? Color(red: 0.30, green: 0.70, blue: 1.0) : .white
    }

    var body: some View {
        Group {
            if reduceMotion {
                palms(at: 60)
            } else {
                TimelineView(.animation(minimumInterval: 1.0 / 30.0)) { context in
                    palms(at: context.date.timeIntervalSince(startDate))
                }
            }
        }
        .frame(width: size.width, height: size.height)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func palms(at time: TimeInterval) -> some View {
        let grid = Self.grid
        // Fill the width; keep the trees' feet on the bottom edge on any screen shape.
        let scale = size.width / grid.width
        return ZStack {
            ForEach(Self.palms.indices, id: \.self) { index in
                let palm = Self.palms[index]
                let grown = reduceMotion ? 1 : easeOutCubic(min(max((time - palm.5) / 1.1, 0), 1))
                let sway = reduceMotion ? 0 : sin(time * 1.1 + palm.4) * 1.3 * grown
                let anchor = UnitPoint(x: palm.0 / grid.width, y: 1)
                SplashPalmShape(base: CGPoint(x: palm.0, y: grid.height + 20), crown: CGPoint(x: palm.1, y: palm.2), frond: palm.3)
                    .fill(tint)
                    .rotationEffect(.degrees(sway), anchor: anchor)
                    .scaleEffect(grown, anchor: anchor)
            }
        }
        .frame(width: grid.width, height: grid.height)
        // One flat layer, so overlapping fronds do not double up.
        .compositingGroup()
        .opacity(darkMode ? 0.10 : 0.13)
        .scaleEffect(scale, anchor: .bottom)
        .frame(width: size.width, height: size.height, alignment: .bottom)
    }

    private func easeOutCubic(_ x: Double) -> Double { 1 - pow(1 - x, 3) }
}

private struct BokehDot {
    let x: CGFloat
    let y: CGFloat
    let size: CGFloat
    let opacity: Double
    let drift: CGFloat
    let phase: Double
}

// MARK: - Wordmark centerline

/// The single-stroke centerline of the HAYAME wordmark, authored in the logo
/// PNG's own 1808x944 pixel space so it lines up exactly under the bitmap.
/// Subpaths are ordered the way a pen would write the word, so trimming the
/// path from 0 to 1 "draws" it left to right.
struct HayameWordmarkShape: Shape {
    static let designSize = CGSize(width: 1808, height: 944)
    /// Everything above this design-space y is the car silhouette.
    static let carSplitY: CGFloat = 344
    /// Stroke thickness of the bitmap letterforms, in design pixels.
    static let strokeWidth: CGFloat = 47

    func path(in rect: CGRect) -> Path {
        let scale = rect.width / Self.designSize.width
        let transform = CGAffineTransform(translationX: rect.minX, y: rect.minY)
            .scaledBy(x: scale, y: scale)
        return Self.designPath.applying(transform)
    }

    static let designPath: Path = {
        var p = Path()
        let top: CGFloat = 374
        let bottom: CGFloat = 675
        let bar: CGFloat = 522

        // In SwiftUI's y-down space, increasing angles run visually clockwise.
        // `visuallyClockwise` keeps the authoring readable.
        func arc(_ center: CGPoint, _ radius: CGFloat, from: Double, to: Double, visuallyClockwise: Bool) {
            p.addArc(
                center: center,
                radius: radius,
                startAngle: .degrees(from),
                endAngle: .degrees(to),
                clockwise: !visuallyClockwise
            )
        }

        // H
        p.move(to: CGPoint(x: 64.5, y: top)); p.addLine(to: CGPoint(x: 64.5, y: bottom))
        p.move(to: CGPoint(x: 64.5, y: bar)); p.addLine(to: CGPoint(x: 269, y: bar))
        p.move(to: CGPoint(x: 269, y: top)); p.addLine(to: CGPoint(x: 269, y: bottom))

        // A, Y and the second A share one continuous stroke.
        p.move(to: CGPoint(x: 341, y: bottom)); p.addLine(to: CGPoint(x: 341, y: 477))
        arc(CGPoint(x: 449, y: 477), 108, from: 180, to: 360, visuallyClockwise: true)      // first arch
        p.addLine(to: CGPoint(x: 557, y: 565))
        arc(CGPoint(x: 663.5, y: 565), 106.5, from: 180, to: 0, visuallyClockwise: false)   // Y bowl
        p.addLine(to: CGPoint(x: 770, y: 475.5))
        arc(CGPoint(x: 877.5, y: 475.5), 107.5, from: 180, to: 360, visuallyClockwise: true) // second arch
        p.addLine(to: CGPoint(x: 985, y: bottom))

        // Y descender
        p.move(to: CGPoint(x: 770, y: 565)); p.addLine(to: CGPoint(x: 770, y: 883))

        // A crossbars
        p.move(to: CGPoint(x: 341, y: bar)); p.addLine(to: CGPoint(x: 557, y: bar))
        p.move(to: CGPoint(x: 770, y: bar)); p.addLine(to: CGPoint(x: 985, y: bar))

        // M: two flat-topped arches
        let mR: CGFloat = 72
        p.move(to: CGPoint(x: 1058, y: bottom)); p.addLine(to: CGPoint(x: 1058, y: 368 + mR))
        arc(CGPoint(x: 1058 + mR, y: 368 + mR), mR, from: 180, to: 270, visuallyClockwise: true)
        p.addLine(to: CGPoint(x: 1231.5 - mR, y: 368))
        arc(CGPoint(x: 1231.5 - mR, y: 368 + mR), mR, from: 270, to: 360, visuallyClockwise: true)
        p.addLine(to: CGPoint(x: 1231.5, y: 657))
        p.move(to: CGPoint(x: 1231.5, y: 368 + mR))
        arc(CGPoint(x: 1231.5 + mR, y: 368 + mR), mR, from: 180, to: 270, visuallyClockwise: true)
        p.addLine(to: CGPoint(x: 1404.5 - mR, y: 368))
        arc(CGPoint(x: 1404.5 - mR, y: 368 + mR), mR, from: 270, to: 360, visuallyClockwise: true)
        p.addLine(to: CGPoint(x: 1404.5, y: bottom))

        // E
        let eR: CGFloat = 80
        p.move(to: CGPoint(x: 1741, y: 366.5)); p.addLine(to: CGPoint(x: 1472.5 + eR, y: 366.5))
        arc(CGPoint(x: 1472.5 + eR, y: 366.5 + eR), eR, from: 270, to: 180, visuallyClockwise: false)
        p.addLine(to: CGPoint(x: 1472.5, y: 673 - eR))
        arc(CGPoint(x: 1472.5 + eR, y: 673 - eR), eR, from: 180, to: 90, visuallyClockwise: false)
        p.addLine(to: CGPoint(x: 1741, y: 673))
        p.move(to: CGPoint(x: 1472.5, y: bar)); p.addLine(to: CGPoint(x: 1724, y: bar))

        return p
    }()
}

// MARK: - Logo reveal

/// The logo arriving at speed, the same move as Hayame's video ident: streaks of
/// light race across, the word flies in from the left with the last letter
/// leading and each piece trailing a smear, the car glides in over the top and
/// eases to a stop, and a glint crosses the finished mark.
/// Time-driven, so every launch plays the same choreography. Reduce Motion
/// shows the finished logo immediately.
struct HayameLogoReveal: View {
    let width: CGFloat
    let startDate: Date
    var darkMode: Bool = false

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    // Choreography, in seconds from `startDate`.
    private let wordStart = 0.25
    private let wordStagger = 0.075
    private let wordDuration = 0.7
    private let carStart = 0.45
    private let carDuration = 1.35
    private let glintStart = 1.75
    private let glintDuration = 0.7

    /// Total time until the logo is fully assembled and at rest.
    static let settleTime = 2.5

    /// The word, cut by column in the bitmap's own 1808-wide space: H, AYA, M, E.
    private static let wordColumns: [ClosedRange<CGFloat>] = [0...305, 305...1021, 1021...1438, 1438...1808]

    /// Light streaks: height above (-) or below the logo's middle as a share of
    /// its height, length as a share of its width, thickness in points, delay.
    private static let streaks: [(y: CGFloat, length: CGFloat, weight: CGFloat, delay: Double)] = [
        (-0.42, 0.5, 1.4, 0.0), (-0.16, 0.8, 2.4, 0.08), (0.1, 0.4, 1.2, 0.16), (0.32, 0.65, 1.9, 0.05),
        (0.52, 0.45, 1.2, 0.22), (-0.6, 0.35, 1.0, 0.3), (0.7, 0.6, 1.6, 0.36)
    ]

    private var height: CGFloat { width * HayameWordmarkShape.designSize.height / HayameWordmarkShape.designSize.width }
    private var scale: CGFloat { width / HayameWordmarkShape.designSize.width }
    private var carSplit: CGFloat { HayameWordmarkShape.carSplitY * scale }

    var body: some View {
        Group {
            if reduceMotion {
                logoImage
            } else {
                TimelineView(.animation(minimumInterval: 1.0 / 60.0)) { context in
                    animatedLogo(at: context.date.timeIntervalSince(startDate))
                }
            }
        }
        .frame(width: width, height: height)
    }

    private var logoImage: some View {
        Image("Logo")
            .renderingMode(.template)
            .resizable()
            .scaledToFit()
            .foregroundStyle(.white)
            .frame(width: width, height: height)
    }

    /// One piece of the logo: the whole bitmap, showing only `rect`.
    private func piece(_ rect: CGRect) -> some View {
        logoImage.mask(alignment: .topLeading) {
            Rectangle()
                .frame(width: rect.width, height: rect.height)
                .offset(x: rect.minX, y: rect.minY)
        }
    }

    /// A piece on its way in: `progress` 0 is far out to the left, 1 is home.
    /// While it is moving it is stretched along its path and leaves a trail.
    @ViewBuilder
    private func flying(_ rect: CGRect, progress: Double, travel: CGFloat, overshoot: Bool) -> some View {
        if progress >= 1 {
            piece(rect)
        } else if progress > 0 {
            // The car glides: one long, even slow-down with no bounce at the end.
            let eased = overshoot ? easeOutQuint(progress) : easeOutExpo(progress)
            // How fast it is still moving, taken from the same curve so the smear dies away with the motion.
            let speed = overshoot ? pow(1 - progress, 4) : pow(1 - progress, 1.6)
            let x = -(1 - eased) * travel
            // Stretch about the piece's own leading edge of travel (its right side).
            let anchor = UnitPoint(x: rect.maxX / width, y: 0.5)
            ZStack {
                ForEach(1..<9, id: \.self) { index in
                    piece(rect)
                        .scaleEffect(x: 1 + 0.9 * speed, y: 1, anchor: anchor)
                        .offset(x: x - CGFloat(index) * 0.045 * travel * speed)
                        .opacity(0.2 * min(1, speed * 3) * (1 - Double(index) / 9))
                }
                piece(rect)
                    .scaleEffect(x: 1 + 0.9 * speed, y: 1, anchor: anchor)
                    .offset(x: x)
                    .opacity(clamp01(progress * 6))
            }
        }
    }

    @ViewBuilder
    private func animatedLogo(at time: TimeInterval) -> some View {
        let glowColor = darkMode ? Color(red: 0.45, green: 0.78, blue: 1.0) : Color.white
        let glint = clamp01((time - glintStart) / glintDuration)
        let columns = Self.wordColumns

        ZStack {
            ZStack {
                // The word, last letter leading, each piece chasing the one ahead.
                ForEach(columns.indices, id: \.self) { index in
                    let column = columns[index]
                    let start = wordStart + Double(columns.count - 1 - index) * wordStagger
                    flying(
                        CGRect(x: column.lowerBound * scale, y: carSplit, width: (column.upperBound - column.lowerBound) * scale, height: height - carSplit),
                        progress: clamp01((time - start) / wordDuration),
                        travel: width * 1.1,
                        overshoot: false
                    )
                }
                // The car comes over the top and eases to a stop.
                flying(
                    CGRect(x: 0, y: 0, width: width, height: carSplit),
                    progress: clamp01((time - carStart) / carDuration),
                    travel: width * 1.5,
                    overshoot: true
                )
            }
            .frame(width: width, height: height)
            // A glint crosses the finished logo, only where it has ink.
            .overlay {
                LinearGradient(colors: [.clear, glowColor, .clear], startPoint: .leading, endPoint: .trailing)
                    .frame(width: width * 0.22, height: height * 1.8)
                    .rotationEffect(.degrees(22))
                    .offset(x: (-0.7 + 1.4 * easeInOutCubic(glint)) * width)
                    .blendMode(.sourceAtop)
                    .opacity(glint > 0 && glint < 1 ? (darkMode ? 0.9 : 0.55) : 0)
            }
            .compositingGroup()

            // Thin lines of light that race across just ahead of the logo.
            ForEach(Self.streaks.indices, id: \.self) { index in
                let streak = Self.streaks[index]
                let progress = clamp01((time - 0.05 - streak.delay) / 0.55)
                let length = streak.length * width
                Capsule()
                    .fill(LinearGradient(colors: [glowColor.opacity(0), glowColor], startPoint: .leading, endPoint: .trailing))
                    .frame(width: length, height: streak.weight)
                    .offset(x: -(width + length) + CGFloat(easeInOutCubic(progress)) * 2 * (width + length), y: streak.y * height)
                    .opacity(progress > 0 && progress < 1 ? 0.85 : 0)
            }
        }
        .frame(width: width, height: height)
    }

    private func clamp01(_ value: Double) -> Double { min(max(value, 0), 1) }

    private func easeInOutCubic(_ x: Double) -> Double {
        x < 0.5 ? 4 * x * x * x : 1 - pow(-2 * x + 2, 3) / 2
    }

    private func easeOutCubic(_ x: Double) -> Double {
        1 - pow(1 - x, 3)
    }

    /// Normalised so it lands exactly on 1: no last-frame jump.
    private func easeOutExpo(_ x: Double) -> Double {
        x >= 1 ? 1 : (1 - pow(2, -10 * x)) / (1 - pow(2, -10))
    }

    private func easeOutQuint(_ x: Double) -> Double {
        1 - pow(1 - x, 5)
    }
}

/// Zoom-through exit used when the splash hands off to the app, echoing the
/// logo flying toward the viewer. Drive `progress` from 0 to 1 with an
/// animation; the app flips `showSplash` off once it reaches 1.
struct SplashZoomOutModifier: ViewModifier {
    let progress: Double

    func body(content: Content) -> some View {
        content
            .scaleEffect(1 + progress * 6)
            .opacity(1 - progress)
            .allowsHitTesting(progress == 0)
    }
}
