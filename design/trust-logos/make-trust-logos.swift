// One-colour versions of the logos of the companies that check Hayame's security, and
// of Paystack, so they sit quietly in our own colours on the website and
// in artwork (the same idea as a "worked with" logo wall).
//
// Each logo becomes a white picture whose transparency carries the drawing. Tint it
// to any ink: on the website with a CSS mask, in the post builders by filling it.
//
//   swiftc -O design/trust-logos/make-trust-logos.swift -o /tmp/trust-logos && /tmp/trust-logos
//
// Sources (design/trust-logos/src) are the companies' own files:
//   trustedsite.svg  cdn.trustedsite.com/meter/trustedsite.com/202.svg (their trustmark)
//   immuniweb.svg    www.immuniweb.com/images/logo-immuniweb.svg
//   scorifya.png     www.scorifya.com/icon.png (the mark; their wordmark is plain text)
//   fortifynet.png   fortifynet.com/media/brand/logo-1200x630.png (the mark)
//   paystack.png     Wikimedia Commons "Paystack Logo.png"
// Output: public/trust/<name>.png (for the site), social/assets/trust/<name>.png (large).

import AppKit

let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
let src = root.appendingPathComponent("design/trust-logos/src")

enum Mode {
    /// The logo has a transparent background: keep its outline as it is.
    case outline
    /// The logo sits on white: the darker a point, the more ink it gets.
    case dark(floor: Double, gain: Double)
    /// The logo sits on a dark tile: the lighter a point, the more ink it gets.
    case light(floor: Double, gain: Double)
}

struct Logo {
    let name: String, file: String, mode: Mode
    /// Part of the picture to keep, as fractions of its width and height (top-left origin).
    var crop = CGRect(x: 0, y: 0, width: 1, height: 1)
}

let logos = [
    Logo(name: "trustedsite", file: "trustedsite.svg", mode: .dark(floor: 0.10, gain: 1.7)),
    Logo(name: "immuniweb", file: "immuniweb.svg", mode: .dark(floor: 0.04, gain: 1.6)),
    Logo(name: "scorifya", file: "scorifya.png", mode: .dark(floor: 0.16, gain: 1.5)),
    Logo(name: "fortifynet", file: "fortifynet.png", mode: .light(floor: 0.22, gain: 1.45)),
    Logo(name: "paystack", file: "paystack.png", mode: .outline),
]

func bitmap(_ w: Int, _ h: Int) -> NSBitmapImageRep {
    NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h, bitsPerSample: 8, samplesPerPixel: 4,
                     hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: w * 4, bitsPerPixel: 32)!
}

/// Draws the source big, turns it into white ink with transparency, trims the empty edge.
func ink(_ logo: Logo, working: Int = 1800) -> NSBitmapImageRep {
    guard let image = NSImage(contentsOf: src.appendingPathComponent(logo.file)) else { fatalError("Missing \(logo.file)") }
    let scale = CGFloat(working) / max(image.size.width, image.size.height)
    let w = Int(image.size.width * scale), h = Int(image.size.height * scale)
    let rep = bitmap(w, h)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    NSGraphicsContext.current?.imageInterpolation = .high
    if case .dark = logo.mode { NSColor.white.setFill(); NSRect(x: 0, y: 0, width: w, height: h).fill() }
    image.draw(in: NSRect(x: 0, y: 0, width: w, height: h))
    NSGraphicsContext.restoreGraphicsState()

    let px = rep.bitmapData!
    let x0 = Int(logo.crop.minX * CGFloat(w)), x1 = Int(logo.crop.maxX * CGFloat(w))
    let y0 = Int(logo.crop.minY * CGFloat(h)), y1 = Int(logo.crop.maxY * CGFloat(h))
    var minX = w, minY = h, maxX = -1, maxY = -1
    var alpha = [UInt8](repeating: 0, count: w * h)
    for y in y0..<y1 {
        for x in x0..<x1 {
            let i = (y * w + x) * 4
            let a = Double(px[i + 3]) / 255
            // Stored colour is premultiplied; undo that before reading how light it is.
            let r = a > 0 ? Double(px[i]) / 255 / a : 0, g = a > 0 ? Double(px[i + 1]) / 255 / a : 0, b = a > 0 ? Double(px[i + 2]) / 255 / a : 0
            let luma = 0.299 * r + 0.587 * g + 0.114 * b
            var out: Double
            switch logo.mode {
            case .outline: out = a
            case .dark(let floor, let gain): out = (1 - luma - floor) * gain
            case .light(let floor, let gain): out = (luma - floor) * gain * a
            }
            out = min(1, max(0, out))
            let v = UInt8((out * 255).rounded())
            alpha[y * w + x] = v
            if v > 10 { minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y) }
        }
    }
    let tw = maxX - minX + 1, th = maxY - minY + 1
    let out = bitmap(tw, th)
    let op = out.bitmapData!
    for y in 0..<th {
        for x in 0..<tw {
            let v = alpha[(y + minY) * w + (x + minX)]
            let o = (y * tw + x) * 4
            op[o] = v; op[o + 1] = v; op[o + 2] = v; op[o + 3] = v      // white, premultiplied
        }
    }
    return out
}

func write(_ rep: NSBitmapImageRep, height: Int, to url: URL) {
    let width = Int((CGFloat(height) * CGFloat(rep.pixelsWide) / CGFloat(rep.pixelsHigh)).rounded())
    let out = bitmap(width, height)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: out)
    NSGraphicsContext.current?.imageInterpolation = .high
    NSImage(cgImage: rep.cgImage!, size: NSSize(width: width, height: height)).draw(in: NSRect(x: 0, y: 0, width: width, height: height))
    NSGraphicsContext.restoreGraphicsState()
    try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
    try! out.representation(using: .png, properties: [:])!.write(to: url)
    print(url.lastPathComponent, "\(width)x\(height)")
}

for logo in logos {
    let rep = ink(logo)
    write(rep, height: 120, to: root.appendingPathComponent("public/trust/\(logo.name).png"))
    write(rep, height: 600, to: root.appendingPathComponent("social/assets/trust/\(logo.name).png"))
}
