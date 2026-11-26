// swiftc -O design/icons/make-favicon.swift -o /tmp/make-favicon && /tmp/make-favicon design/icons/favicon-master.png <outDir>
// Makes the white outside the emblem transparent
// (white inside the circle stays), squares it, and writes PNGs at icon sizes.
import AppKit
let a = CommandLine.arguments
let src = NSImage(contentsOfFile: a[1])!.cgImage(forProposedRect: nil, context: nil, hints: nil)!
let w = src.width, h = src.height
let cs = CGColorSpace(name: CGColorSpace.sRGB)!
var px = [UInt8](repeating: 0, count: w * h * 4)
let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
ctx.setFillColor(CGColor(gray: 1, alpha: 1)); ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
ctx.draw(src, in: CGRect(x: 0, y: 0, width: w, height: h))
func minC(_ i: Int) -> Int { Int(min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2])) }

// 1. Outside = near-white pixels connected to the border.
var outside = [Bool](repeating: false, count: w * h)
var stack: [Int] = []
func seed(_ x: Int, _ y: Int) { let i = y * w + x; if !outside[i] && minC(i) >= 236 { outside[i] = true; stack.append(i) } }
for x in 0..<w { seed(x, 0); seed(x, h - 1) }
for y in 0..<h { seed(0, y); seed(w - 1, y) }
while let i = stack.popLast() {
    let x = i % w, y = i / w
    if x > 0 { seed(x - 1, y) }; if x < w - 1 { seed(x + 1, y) }
    if y > 0 { seed(x, y - 1) }; if y < h - 1 { seed(x, y + 1) }
}
// The emblem is a disc: fit it to the blue pixels, and keep everything inside
// it (the white under the car included), since the blue ring has an opening.
var bMinX = w, bMaxX = 0, bMinY = h, bMaxY = 0
for y in 0..<h { for x in 0..<w {
    let i = (y * w + x) * 4
    if Int(px[i + 2]) > Int(px[i]) + 70 && Int(px[i + 2]) > 120 { bMinX = min(bMinX, x); bMaxX = max(bMaxX, x); bMinY = min(bMinY, y); bMaxY = max(bMaxY, y) }
} }
let R = Double(bMaxY - bMinY + 1) / 2, cy = Double(bMinY + bMaxY) / 2, cx = Double(bMaxX) - R + 0.5
print("disc", cx, cy, R, "blue box", bMinX, bMaxX, bMinY, bMaxY)
func dist(_ x: Int, _ y: Int) -> Double { ((Double(x) - cx) * (Double(x) - cx) + (Double(y) - cy) * (Double(y) - cy)).squareRoot() }
// The real outline: for every direction from the centre, how far the blue
// reaches. Where the ring is open there is no blue, so bridge the gap from the
// directions on either side.
let BINS = 2880
var reach = [Double](repeating: 0, count: BINS)
func bin(_ x: Int, _ y: Int) -> Int {
    let t = atan2(Double(y) - cy, Double(x) - cx)
    return min(BINS - 1, Int((t + .pi) / (2 * .pi) * Double(BINS)))
}
for y in 0..<h { for x in 0..<w {
    let i = (y * w + x) * 4
    if Int(px[i + 2]) > Int(px[i]) + 70 && Int(px[i + 2]) > 120 { let k = bin(x, y); reach[k] = max(reach[k], dist(x, y)) }
} }
// A direction counts as open if its blue stops well short of the disc.
let known = reach.map { $0 > R * 0.9 }
var filled = reach
for k in 0..<BINS where !known[k] {
    var l = 1, r = 1
    while !known[(k - l + BINS * 4) % BINS] && l < BINS { l += 1 }
    while !known[(k + r) % BINS] && r < BINS { r += 1 }
    let a0 = reach[(k - l + BINS * 4) % BINS], a1 = reach[(k + r) % BINS]
    filled[k] = a0 + (a1 - a0) * Double(l) / Double(l + r)
}
/// How much of a white pixel belongs inside the emblem (1 inside, 0 outside).
func inside(_ x: Int, _ y: Int) -> Double { max(0, min(1, filled[bin(x, y)] - 1.0 - dist(x, y))) }
let flooded = outside
for y in 0..<h { for x in 0..<w { let i = y * w + x; if flooded[i] { outside[i] = inside(x, y) <= 0 } } }

// 2. Edge band: pixels within 3 of the outside are a blend with white; un-blend them.
var out = px
var minX = w, minY = h, maxX = 0, maxY = 0
for y in 0..<h { for x in 0..<w {
    let i = y * w + x
    if outside[i] { out[i * 4] = 0; out[i * 4 + 1] = 0; out[i * 4 + 2] = 0; out[i * 4 + 3] = 0; continue }
    var near = false
    scan: for dy in -3...3 { for dx in -3...3 {
        let xx = x + dx, yy = y + dy
        if xx >= 0, yy >= 0, xx < w, yy < h, outside[yy * w + xx] { near = true; break scan }
    } }
    if flooded[i] {
        // White inside the disc stays; soften its rim where the ring is open.
        let alpha = inside(x, y)
        let v = UInt8(alpha * 255)
        out[i * 4] = v; out[i * 4 + 1] = v; out[i * 4 + 2] = v; out[i * 4 + 3] = v
    } else if near {
        let alpha = min(1.0, Double(255 - minC(i)) / 232.0)
        if alpha <= 0.02 { out[i * 4] = 0; out[i * 4 + 1] = 0; out[i * 4 + 2] = 0; out[i * 4 + 3] = 0; continue }
        for c in 0..<3 {
            let f = (Double(px[i * 4 + c]) - 255.0 * (1 - alpha)) / alpha          // colour without the white
            out[i * 4 + c] = UInt8(max(0, min(255, f * alpha)))                     // premultiplied
        }
        out[i * 4 + 3] = UInt8(alpha * 255)
    }
    minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y)
} }
let cut = out.withUnsafeMutableBytes { p -> CGImage in
    CGContext(data: p.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!.makeImage()!
}
let art = cut.cropping(to: CGRect(x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1))!
print("art", art.width, art.height)
func write(_ size: Int, _ name: String, pad: Double) {
    let c = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    c.interpolationQuality = .high
    let box = Double(size) * (1 - 2 * pad)
    let s = min(box / Double(art.width), box / Double(art.height))
    let dw = Double(art.width) * s, dh = Double(art.height) * s
    c.draw(art, in: CGRect(x: (Double(size) - dw) / 2, y: (Double(size) - dh) / 2, width: dw, height: dh))
    let rep = NSBitmapImageRep(cgImage: c.makeImage()!)
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[2] + "/" + name))
}
for s in [16, 24, 32, 48, 64, 96, 128, 256, 512] { write(s, "icon-\(s).png", pad: 0.02) }
