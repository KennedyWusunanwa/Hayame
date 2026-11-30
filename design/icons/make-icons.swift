// Hayame app icon generator.
//
// Builds every launcher asset for iOS and Android from the master logo
// (public/logo-white.png) so both platforms ship the same icon:
//
//   * HayameIOS/HayameIOS/AppIcon.icon/Assets/*.png   – Icon Composer layers (iOS 26 Liquid Glass)
//   * HayameIOS/HayameIOS/Assets.xcassets/AppIcon.appiconset/*.png – flat fallback for iOS 17/18
//   * android-native/app/src/main/res/mipmap-*/ic_launcher_foreground.png / _monochrome.png – adaptive layers
//   * android-native/app/src/main/res/mipmap-*/ic_launcher.png / ic_launcher_round.png – legacy launcher icons
//   * design/icons/*.png – App Store / Play Store exports and previews
//
// Usage:  swiftc -O -o /tmp/make-icons design/icons/make-icons.swift && /tmp/make-icons "<repo root>"
//
// Composition (30 Nov 2026): the look current app icons share. One calm field of brand blue, a
// touch lighter at the top; the mark in plain white, centred, with nothing else on the tile: no
// shine, glow or reflection. The car mark is 78% of the tile width and the wordmark 80%, the range
// that wide marks sit in on a modern home screen. Both are drawn a little heavier than the master
// logo so their thin strokes hold up at icon size. On iOS 26 the system adds the Liquid Glass
// depth itself.

import AppKit
import CoreGraphics
import CoreImage
import Foundation

let root = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : FileManager.default.currentDirectoryPath
let fm = FileManager.default
let srgb = CGColorSpace(name: CGColorSpace.sRGB)!

// MARK: - Brand colours

func rgb(_ hex: UInt32, _ alpha: CGFloat = 1) -> CGColor {
    CGColor(colorSpace: srgb, components: [
        CGFloat((hex >> 16) & 0xFF) / 255, CGFloat((hex >> 8) & 0xFF) / 255, CGFloat(hex & 0xFF) / 255, alpha,
    ])!
}
// Brand blue is #1484D9. The tile runs from a touch lighter at the top to a touch deeper at the
// bottom, so it has shape without looking glossy.
let blueTop = rgb(0x2794E8)
let blueBottom = rgb(0x0F77CB)
let white = rgb(0xFFFFFF)
let black = rgb(0x000000)

// MARK: - Source artwork

// Master logo: 1808x944, white on transparent. The car mark box was measured from the alpha channel.
let logoURL = URL(fileURLWithPath: root).appendingPathComponent("public/logo-white.png")
guard let logoImage = NSImage(contentsOf: logoURL),
      let logo = logoImage.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
    fatalError("Cannot load \(logoURL.path)")
}
let carBox = CGRect(x: 40, y: 35, width: 838, height: 310)   // car mark incl. speed lines
let wordBox = CGRect(x: 41, y: 345, width: 1725, height: 565) // HAYAME incl. the Y tail
let wordCapHeight: CGFloat = 356                              // letter height without the tail

/// A piece of the logo prepared for icon size: its strokes thickened by `pad / 2` source pixels all
/// round (the master logo is drawn for large sizes and goes spindly on a 60-point tile). `image` is
/// `content` grown by `pad` on every side to make room for the extra weight.
struct Mark {
    let image: CGImage
    let content: CGSize
    let pad: CGFloat
}
let ciContext = CIContext()
func mark(_ box: CGRect, heavier radius: CGFloat) -> Mark {
    let source = CIImage(cgImage: logo.cropping(to: box)!)
    let pad = radius * 2
    let grown = CIFilter(name: "CIMorphologyMaximum")!
    // The artwork touches the edge of its box. Outside the box must count as empty, or the
    // strokes that reach the edge would be stretched outwards as flat bars.
    grown.setValue(source, forKey: kCIInputImageKey)
    grown.setValue(radius, forKey: kCIInputRadiusKey)
    // Growing a shape leaves a hard edge: a hair of blur gives it back its smooth outline.
    let smooth = CIFilter(name: "CIGaussianBlur")!
    smooth.setValue(grown.outputImage!, forKey: kCIInputImageKey)
    smooth.setValue(0.6, forKey: kCIInputRadiusKey)
    let extent = source.extent.insetBy(dx: -pad, dy: -pad)
    return Mark(image: ciContext.createCGImage(smooth.outputImage!.cropped(to: extent), from: extent)!, content: box.size, pad: pad)
}
let carMark = mark(carBox, heavier: 3)
let wordMark = mark(wordBox, heavier: 7)
let carImage = carMark.image
let wordImage = wordMark.image

// MARK: - Drawing helpers

final class Canvas {
    let size: Int
    let ctx: CGContext
    init(_ size: Int) {
        self.size = size
        ctx = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
                        space: srgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        ctx.interpolationQuality = .high
        // Flip so that y grows downwards like image coordinates.
        ctx.translateBy(x: 0, y: CGFloat(size))
        ctx.scaleBy(x: 1, y: -1)
    }
    var n: CGFloat { CGFloat(size) }

    func draw(_ image: CGImage, in rect: CGRect, alpha: CGFloat = 1) {
        ctx.saveGState()
        ctx.setAlpha(alpha)
        ctx.translateBy(x: rect.minX, y: rect.maxY)
        ctx.scaleBy(x: 1, y: -1)
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: rect.width, height: rect.height))
        ctx.restoreGState()
    }

    /// Fills `image`'s silhouette (its alpha) with a vertical gradient. `stops` run top -> bottom.
    /// `flipped` mirrors the artwork vertically (used for the floor reflection).
    func drawTinted(_ image: CGImage, in rect: CGRect, stops: [(CGFloat, CGColor)], flipped: Bool = false) {
        ctx.saveGState()
        ctx.translateBy(x: rect.minX, y: rect.maxY)
        ctx.scaleBy(x: 1, y: -1)
        let local = CGRect(x: 0, y: 0, width: rect.width, height: rect.height)
        if flipped {
            ctx.translateBy(x: 0, y: rect.height)
            ctx.scaleBy(x: 1, y: -1)
        }
        ctx.clip(to: local, mask: alphaMask(of: image))
        if flipped {   // undo the flip so the gradient still runs top -> bottom on the canvas
            ctx.translateBy(x: 0, y: rect.height)
            ctx.scaleBy(x: 1, y: -1)
        }
        let g = CGGradient(colorsSpace: srgb, colors: stops.map { $0.1 } as CFArray, locations: stops.map { $0.0 })!
        ctx.drawLinearGradient(g, start: CGPoint(x: 0, y: local.maxY), end: CGPoint(x: 0, y: local.minY), options: [])
        ctx.restoreGState()
    }

    func shadow(_ offsetY: CGFloat, blur: CGFloat, color: CGColor, _ body: () -> Void) {
        ctx.saveGState()
        // Shadow offsets are in base space (y up), so a negative y casts downwards.
        ctx.setShadow(offset: CGSize(width: 0, height: -offsetY), blur: blur, color: color)
        body()
        ctx.restoreGState()
    }

    func linear(_ stops: [(CGFloat, CGColor)], from: CGPoint, to: CGPoint) {
        let g = CGGradient(colorsSpace: srgb, colors: stops.map { $0.1 } as CFArray, locations: stops.map { $0.0 })!
        ctx.drawLinearGradient(g, start: from, end: to, options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
    }

    func radial(_ stops: [(CGFloat, CGColor)], center: CGPoint, radius: CGFloat) {
        let g = CGGradient(colorsSpace: srgb, colors: stops.map { $0.1 } as CFArray, locations: stops.map { $0.0 })!
        ctx.drawRadialGradient(g, startCenter: center, startRadius: 0, endCenter: center, endRadius: radius, options: [])
    }

    /// The tile: brand blue, a touch lighter at the top.
    func fillBackground() {
        linear([(0, blueTop), (1, blueBottom)], from: CGPoint(x: 0, y: 0), to: CGPoint(x: 0, y: n))
    }

    /// A mark in one flat colour. `rect` is where its artwork (without the room left for the
    /// heavier strokes) goes.
    func drawMark(_ mark: Mark, in rect: CGRect, color: CGColor = white) {
        let scale = rect.width / mark.content.width
        let full = rect.insetBy(dx: -mark.pad * scale, dy: -mark.pad * scale)
        drawTinted(mark.image, in: full, stops: [(0, color), (1, color)])
    }

    func clipRoundedSquare(inset: CGFloat, radius: CGFloat) {
        let r = CGRect(x: inset, y: inset, width: n - 2 * inset, height: n - 2 * inset)
        ctx.addPath(CGPath(roundedRect: r, cornerWidth: radius, cornerHeight: radius, transform: nil))
        ctx.clip()
    }

    func clipCircle(inset: CGFloat) {
        ctx.addEllipse(in: CGRect(x: inset, y: inset, width: n - 2 * inset, height: n - 2 * inset))
        ctx.clip()
    }

    func write(_ relativePath: String) {
        let url = URL(fileURLWithPath: root).appendingPathComponent(relativePath)
        try! fm.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        let rep = NSBitmapImageRep(cgImage: ctx.makeImage()!)
        try! rep.representation(using: .png, properties: [:])!.write(to: url)
        print("wrote \(relativePath)")
    }
}

var maskCache: [ObjectIdentifier: CGImage] = [:]
func alphaMask(of image: CGImage) -> CGImage {
    if let m = maskCache[ObjectIdentifier(image)] { return m }
    let w = image.width, h = image.height
    var rgba = [UInt8](repeating: 0, count: w * h * 4)
    let c = CGContext(data: &rgba, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                      space: srgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    c.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
    var gray = [UInt8](repeating: 0, count: w * h)
    for i in 0..<(w * h) { gray[i] = rgba[i * 4 + 3] }
    let data = Data(gray) as CFData
    let provider = CGDataProvider(data: data)!
    let mask = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 8, bytesPerRow: w,
                       space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGBitmapInfo(rawValue: 0),
                       provider: provider, decode: nil, shouldInterpolate: true, intent: .defaultIntent)!
    maskCache[ObjectIdentifier(image)] = mask
    return mask
}

/// Car rect on a canvas of `size`: `fraction` of the width, native aspect ratio, centred on `centerY`.
func carRect(size: Int, fraction: CGFloat, centerY: CGFloat = 0.5) -> CGRect {
    let n = CGFloat(size)
    let w = fraction * n, h = w * carBox.height / carBox.width
    return CGRect(x: (n - w) / 2, y: centerY * n - h / 2, width: w, height: h)
}

/// Wordmark rect: `fraction` of the width, native aspect ratio, with the letters (not the tail)
/// centred on `centerY`.
func wordRect(size: Int, fraction: CGFloat, centerY: CGFloat = 0.5) -> CGRect {
    let n = CGFloat(size)
    let w = fraction * n, h = w * wordBox.height / wordBox.width
    let capCenter = (wordCapHeight / 2) / wordBox.height * h
    return CGRect(x: (n - w) / 2, y: centerY * n - capCenter, width: w, height: h)
}

// The share of the tile each mark takes, on a full square tile.
let carFraction: CGFloat = 0.78
let wordFraction: CGFloat = 0.80

/// The whole "Name" tile (alternate icon): wordmark on blue.
func drawWordIcon(on c: Canvas, fraction: CGFloat = wordFraction, centerY: CGFloat = 0.5) {
    c.fillBackground()
    c.drawMark(wordMark, in: wordRect(size: c.size, fraction: fraction, centerY: centerY))
}

/// The whole tile: car mark on blue. Used wherever the OS cannot render layers itself.
func drawIcon(on c: Canvas, fraction: CGFloat = carFraction, centerY: CGFloat = 0.5) {
    c.fillBackground()
    c.drawMark(carMark, in: carRect(size: c.size, fraction: fraction, centerY: centerY))
}

// MARK: - iOS: Icon Composer layers (iOS 26+) --------------------------------------------------

// One layer each: the white mark on a full transparent canvas. The blue comes from the .icon's
// own fill and the glass from the system, so there is nothing else to draw.
let iconLayers = "HayameIOS/HayameIOS/AppIcon.icon/Assets"
do {
    let car = Canvas(1024)
    car.drawMark(carMark, in: carRect(size: 1024, fraction: carFraction))
    car.write("\(iconLayers)/car.png")
    for stale in ["glow.png", "sheen.png", "wordmark.png"] {
        try? fm.removeItem(at: URL(fileURLWithPath: root).appendingPathComponent("\(iconLayers)/\(stale)"))
    }
}

// MARK: - iOS: flat fallback for the asset catalogue (iOS 17/18) -----------------------------

let iosSizes = [20, 29, 40, 50, 57, 58, 60, 72, 76, 80, 87, 100, 114, 120, 144, 152, 167, 180, 1024]
let appiconset = "HayameIOS/HayameIOS/Assets.xcassets/AppIcon.appiconset"
for px in iosSizes {
    let c = Canvas(px); drawIcon(on: c); c.write("\(appiconset)/\(px).png")
}

// MARK: - Android --------------------------------------------------------------------------------

let res = "android-native/app/src/main/res"
let densities: [(String, CGFloat)] = [("mdpi", 1), ("hdpi", 1.5), ("xhdpi", 2), ("xxhdpi", 3), ("xxxhdpi", 4)]
// Adaptive icon: 108 dp canvas of which 72 dp shows, so a mark that takes a share of the tile on
// iOS takes two thirds of that share of the canvas here. Both stay inside the 66 dp safe circle.
let adaptiveFraction = carFraction * 72 / 108
let wordAdaptiveFraction = wordFraction * 72 / 108
for (name, scale) in densities {
    let px = Int(108 * scale)
    let r = carRect(size: px, fraction: adaptiveFraction)
    let fg = Canvas(px)
    fg.drawMark(carMark, in: r)
    fg.write("\(res)/mipmap-\(name)/ic_launcher_foreground.png")

    let mono = Canvas(px)
    mono.drawMark(carMark, in: r, color: black)
    mono.write("\(res)/mipmap-\(name)/ic_launcher_monochrome.png")
}
// Legacy launcher bitmaps (48 dp). Unused on minSdk 26 devices but kept consistent.
for (name, scale) in densities + [("ldpi", 0.75)] {
    let px = Int(48 * scale)
    let square = Canvas(px)
    square.clipRoundedSquare(inset: square.n * 0.04, radius: square.n * 0.2)
    drawIcon(on: square, fraction: 0.74)
    square.write("\(res)/mipmap-\(name)/ic_launcher.png")

    let round = Canvas(px)
    round.clipCircle(inset: round.n * 0.04)
    drawIcon(on: round, fraction: 0.68)
    round.write("\(res)/mipmap-\(name)/ic_launcher_round.png")
}

// MARK: - Store exports and previews -------------------------------------------------------------

do {
    let appStore = Canvas(1024); drawIcon(on: appStore); appStore.write("design/icons/app-store-1024.png")
    let play = Canvas(512); drawIcon(on: play); play.write("design/icons/play-store-512.png")
    // How a round-mask launcher shows the adaptive icon (72 dp of the 108 dp canvas).
    let preview = Canvas(432)
    preview.clipCircle(inset: 72)
    preview.fillBackground()
    preview.drawMark(carMark, in: carRect(size: 432, fraction: adaptiveFraction))
    preview.write("design/icons/preview-android-round.png")
}

// MARK: - Alternate "Name" icon (wordmark) --------------------------------------------------------

let wordLayers = "HayameIOS/HayameIOS/AppIconWordmark.icon/Assets"
do {
    let word = Canvas(1024)
    word.drawMark(wordMark, in: wordRect(size: 1024, fraction: wordFraction))
    word.write("\(wordLayers)/wordmark.png")
    for stale in ["glow.png", "sheen.png"] {
        try? fm.removeItem(at: URL(fileURLWithPath: root).appendingPathComponent("\(wordLayers)/\(stale)"))
    }
}
let wordAppiconset = "HayameIOS/HayameIOS/Assets.xcassets/AppIconWordmark.appiconset"
for px in iosSizes {
    let c = Canvas(px); drawWordIcon(on: c); c.write("\(wordAppiconset)/\(px).png")
}
// In-app previews for the icon picker (Settings > Appearance > App icon).
for (name, draw) in [("AppIconPreviewLogo", { (c: Canvas) in drawIcon(on: c) }),
                     ("AppIconPreviewWordmark", { (c: Canvas) in drawWordIcon(on: c) })] {
    for (scale, px) in [("1x", 72), ("2x", 144), ("3x", 216)] {
        let c = Canvas(px); draw(c); c.write("HayameIOS/HayameIOS/Assets.xcassets/\(name).imageset/\(name)@\(scale).png")
    }
}
for (name, scale) in densities {
    let px = Int(108 * scale)
    let r = wordRect(size: px, fraction: wordAdaptiveFraction)
    let fg = Canvas(px); fg.drawMark(wordMark, in: r); fg.write("\(res)/mipmap-\(name)/ic_launcher_wordmark_foreground.png")
    let mono = Canvas(px)
    mono.drawMark(wordMark, in: r, color: black)
    mono.write("\(res)/mipmap-\(name)/ic_launcher_wordmark_monochrome.png")
}
for (name, scale) in densities + [("ldpi", 0.75)] {
    let px = Int(48 * scale)
    let square = Canvas(px)
    square.clipRoundedSquare(inset: square.n * 0.04, radius: square.n * 0.2)
    drawWordIcon(on: square, fraction: 0.76)
    square.write("\(res)/mipmap-\(name)/ic_launcher_wordmark.png")
    let round = Canvas(px)
    round.clipCircle(inset: round.n * 0.04)
    drawWordIcon(on: round, fraction: 0.70)
    round.write("\(res)/mipmap-\(name)/ic_launcher_wordmark_round.png")
}
do {
    let logoPreview = Canvas(320); drawIcon(on: logoPreview)
    logoPreview.write("\(res)/drawable-nodpi/app_icon_preview_logo.png")
    let wordPreview = Canvas(320); drawWordIcon(on: wordPreview)
    wordPreview.write("\(res)/drawable-nodpi/app_icon_preview_wordmark.png")
    let store = Canvas(1024); drawWordIcon(on: store); store.write("design/icons/app-store-1024-wordmark.png")
}
print("done")
