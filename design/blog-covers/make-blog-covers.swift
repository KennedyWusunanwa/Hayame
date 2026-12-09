// Blog cover thumbnails (1600 x 900) in the Hayame design language: one real
// picture, a calm navy field, a two-tone Geist Black headline ending in a full
// stop, the small white logo, nothing else.
//
//   swiftc -O design/blog-covers/make-blog-covers.swift -o /tmp/blog-covers
//   /tmp/blog-covers covers.json
//
// covers.json: [{ "out": "/abs/cover.jpg", "image": "/abs/picture.jpg",
//                 "kicker": "Our story", "line1": "From campus", "line2": "to Hayame.",
//                 "mode": "photo" | "object", "focusX": 0.5, "focusY": 0.5 }]
//   photo:  the picture fills the cover, faded to navy behind the words (landscape photos).
//   object: the picture stands large on the right of a navy field (posts, screenshots, cut-outs).
import AppKit
import SwiftUI

let here = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
let root = here.deletingLastPathComponent().deletingLastPathComponent()
let W: CGFloat = 1600, H: CGFloat = 900

for weight in ["Regular", "Medium", "SemiBold", "Bold", "Black"] {
    CTFontManagerRegisterFontsForURL(root.appendingPathComponent("scripts/assets/geist/Geist-\(weight).woff2") as CFURL, .process, nil)
}
func geist(_ weight: String, _ size: CGFloat) -> Font { .custom("Geist-\(weight)", size: size) }

extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255, opacity: alpha)
    }
}
let navy = Color(hex: 0x0A2B54), deep = Color(hex: 0x06182E), blue = Color(hex: 0x1484D9), sky = Color(hex: 0x5BB8F5)

func loadImage(_ path: String) -> CGImage {
    guard let image = NSImage(contentsOfFile: path), let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
        fatalError("Missing image: \(path)")
    }
    return cg
}
let logoWhite = loadImage(root.appendingPathComponent("public/logo-white.png").path)

struct Spec: Decodable {
    let out: String
    let image: String
    let kicker: String?
    let line1: String
    let line2: String
    let mode: String?
    let focusX: CGFloat?
    let focusY: CGFloat?
}

struct Headline: View {
    let spec: Spec
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let kicker = spec.kicker, !kicker.isEmpty {
                Text(verbatim: kicker.uppercased())
                    .font(geist("Bold", 26)).tracking(4).foregroundStyle(sky)
                    .padding(.bottom, 22)
            }
            Text(verbatim: spec.line1).font(geist("Black", 104)).tracking(-3).foregroundStyle(.white)
            Text(verbatim: spec.line2).font(geist("Black", 104)).tracking(-3).foregroundStyle(sky)
                .padding(.top, -14)
        }
        .lineLimit(1).minimumScaleFactor(0.5)
    }
}

/// Aspect-fill a picture into a box, keeping the chosen focus point in view.
struct Fill: View {
    let image: CGImage
    let size: CGSize
    let focus: CGPoint
    var body: some View {
        let iw = CGFloat(image.width), ih = CGFloat(image.height)
        let scale = max(size.width / iw, size.height / ih)
        let w = iw * scale, h = ih * scale
        let x = min(0, max(size.width - w, size.width / 2 - w * focus.x))
        let y = min(0, max(size.height - h, size.height / 2 - h * focus.y))
        return Image(decorative: image, scale: 1).resizable().interpolation(.high)
            .frame(width: w, height: h).offset(x: x, y: y)
            .frame(width: size.width, height: size.height, alignment: .topLeading).clipped()
    }
}

struct Cover: View {
    let spec: Spec
    let picture: CGImage
    var body: some View {
        ZStack(alignment: .topLeading) {
            if spec.mode == "object" {
                LinearGradient(colors: [deep, navy], startPoint: .bottomLeading, endPoint: .topTrailing)
                RadialGradient(colors: [blue.opacity(0.45), .clear], center: UnitPoint(x: 0.78, y: 0.45), startRadius: 0, endRadius: 620)
                let maxH = H * 0.84, maxW = W * 0.44
                let s = min(maxH / CGFloat(picture.height), maxW / CGFloat(picture.width))
                Image(decorative: picture, scale: 1).resizable().interpolation(.high)
                    .frame(width: CGFloat(picture.width) * s, height: CGFloat(picture.height) * s)
                    .clipShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
                    .shadow(color: .black.opacity(0.45), radius: 40, y: 24)
                    .frame(width: W * 0.47, height: H)
                    .offset(x: W * 0.505)
            } else {
                Fill(image: picture, size: CGSize(width: W, height: H), focus: CGPoint(x: spec.focusX ?? 0.6, y: spec.focusY ?? 0.5))
                    .saturation(0.9)
                LinearGradient(stops: [
                    .init(color: deep.opacity(0.94), location: 0),
                    .init(color: navy.opacity(0.82), location: 0.42),
                    .init(color: navy.opacity(0.25), location: 0.72),
                    .init(color: .clear, location: 1),
                ], startPoint: .leading, endPoint: .trailing)
                LinearGradient(colors: [deep.opacity(0.55), .clear], startPoint: .bottom, endPoint: .center)
            }
            Image(decorative: logoWhite, scale: 1).resizable().interpolation(.high).aspectRatio(contentMode: .fit)
                .frame(height: 54).padding(.leading, 88).padding(.top, 76)
            Headline(spec: spec)
                .frame(width: spec.mode == "object" ? W * 0.50 : W * 0.62, alignment: .leading)
                .padding(.leading, 88)
                .frame(width: W, height: H - 96, alignment: .bottomLeading)
        }
        .frame(width: W, height: H).clipped()
    }
}

let args = CommandLine.arguments
guard args.count > 1, let data = FileManager.default.contents(atPath: args[1]) else {
    fatalError("usage: make-blog-covers covers.json")
}
let specs = try JSONDecoder().decode([Spec].self, from: data)
@MainActor func renderAll(_ specs: [Spec]) throws {
for spec in specs {
    let view = Cover(spec: spec, picture: loadImage(spec.image)).environment(\.colorScheme, .dark)
    let renderer = ImageRenderer(content: view)
    renderer.scale = 1
    renderer.proposedSize = ProposedViewSize(width: W, height: H)
    guard let cg = renderer.cgImage else { fatalError("render failed: \(spec.out)") }
    let rep = NSBitmapImageRep(cgImage: cg)
    let jpg = rep.representation(using: .jpeg, properties: [.compressionFactor: 0.86])!
    try FileManager.default.createDirectory(at: URL(fileURLWithPath: spec.out).deletingLastPathComponent(), withIntermediateDirectories: true)
    try jpg.write(to: URL(fileURLWithPath: spec.out))
    print("wrote \(spec.out)")
}
}
try MainActor.assumeIsolated { try renderAll(specs) }
