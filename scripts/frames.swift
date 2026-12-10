// Picks a good freeze frame from inside a video and saves it as a JPEG.
// Uses only Apple's AVFoundation (built into macOS), so it needs no ffmpeg.
//
//   swiftc -O scripts/frames.swift -o scripts/frames      (once)
//   scripts/frames <video> <out.jpg> [maxWidth=1280] [seconds|auto] [from=0.12] [to=0.88]
//
// With no [seconds] it samples 24 moments between 12% and 88% of the video,
// skips near-black / blown-out / blurry frames and keeps the one with the most
// contrast, detail and colour. Give [seconds] to force a specific moment, or [from] [to] (fractions of
// the running time) to search a different stretch, e.g. for extra stills.
// Black bars burned into the picture (letterbox / pillarbox) are trimmed off the saved frame.
// Prints one line of JSON: duration, display width/height (after phone rotation), fps, codec, chosen time.

import AVFoundation
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

func fail(_ msg: String) -> Never {
    FileHandle.standardError.write((msg + "\n").data(using: .utf8)!)
    exit(1)
}

let args = CommandLine.arguments
guard args.count >= 3 else { fail("usage: frames <video> <out.jpg> [maxWidth] [seconds]") }
let input = URL(fileURLWithPath: args[1])
let output = URL(fileURLWithPath: args[2])
let maxWidth = args.count > 3 ? (Double(args[3]) ?? 1280) : 1280
let forcedTime = args.count > 4 ? Double(args[4]) : nil    // "auto" (or anything not a number) = search
let from = args.count > 5 ? (Double(args[5]) ?? 0.12) : 0.12
let to = args.count > 6 ? (Double(args[6]) ?? 0.88) : 0.88

let asset = AVURLAsset(url: input)
let duration = try await asset.load(.duration).seconds
guard let track = try await asset.loadTracks(withMediaType: .video).first else { fail("no video track in \(input.path)") }
let natural = try await track.load(.naturalSize)
let transform = try await track.load(.preferredTransform)
let fps = try await track.load(.nominalFrameRate)
let formats = try await track.load(.formatDescriptions)
let display = natural.applying(transform)
let W = abs(display.width), H = abs(display.height)

var codec = "?"
if let f = formats.first {
    let c = CMFormatDescriptionGetMediaSubType(f).bigEndian
    codec = withUnsafeBytes(of: c) { String(bytes: $0, encoding: .ascii) ?? "?" }.trimmingCharacters(in: .whitespaces)
}

let gen = AVAssetImageGenerator(asset: asset)
gen.appliesPreferredTrackTransform = true            // phone videos come out the right way up
gen.requestedTimeToleranceBefore = CMTime(seconds: 0.08, preferredTimescale: 600)
gen.requestedTimeToleranceAfter = CMTime(seconds: 0.08, preferredTimescale: 600)

func frame(_ g: AVAssetImageGenerator, at t: Double) async throws -> CGImage {
    try await g.image(at: CMTime(seconds: t, preferredTimescale: 600)).image
}

// Score a small copy of a frame: contrast + detail + colour, with dark, blown-out and blurry frames pushed down.
func score(_ img: CGImage) -> Double {
    let w = 96, h = max(1, Int(Double(img.height) * 96 / Double(img.width)))
    var px = [UInt8](repeating: 0, count: w * h * 4)
    let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
    var lum = [Double](repeating: 0, count: w * h)
    var sum = 0.0, sat = 0.0
    for i in 0..<(w * h) {
        let r = Double(px[i * 4]) / 255, g = Double(px[i * 4 + 1]) / 255, b = Double(px[i * 4 + 2]) / 255
        let l = 0.2126 * r + 0.7152 * g + 0.0722 * b
        lum[i] = l; sum += l
        sat += (max(r, g, b) - min(r, g, b))
    }
    let n = Double(w * h), mean = sum / n
    var v = 0.0; for l in lum { v += (l - mean) * (l - mean) }
    let sd = (v / n).squareRoot()
    var edge = 0.0
    for y in 1..<(h - 1) { for x in 1..<(w - 1) {
        let c = lum[y * w + x]
        edge += abs(4 * c - lum[y * w + x - 1] - lum[y * w + x + 1] - lum[(y - 1) * w + x] - lum[(y + 1) * w + x])
    } }
    edge /= Double((w - 2) * (h - 2))
    var s = sd * 1.0 + edge * 2.2 + (sat / n) * 0.35
    if mean < 0.1 { s *= 0.2 } else if mean < 0.18 { s *= 0.6 }   // near-black: fades, lens cap
    if mean > 0.9 { s *= 0.3 }                                     // blown out / white flash
    if sd < 0.04 { s *= 0.3 }                                      // flat: title cards, solid colour
    return s
}

var best = forcedTime ?? min(1.5, duration / 2)
if forcedTime == nil && duration > 1 {
    var bestScore = -1.0
    let samples = 24
    gen.maximumSize = CGSize(width: 240, height: 240)
    for k in 0..<samples {
        let t = duration * (from + (to - from) * Double(k) / Double(samples - 1))
        guard let img = try? await frame(gen, at: t) else { continue }
        let s = score(img)
        if s > bestScore { bestScore = s; best = t }
    }
}

// Trim burned-in black bars: rows/columns whose brightest pixel is still near black.
func trimBars(_ img: CGImage) -> CGImage {
    let w = img.width, h = img.height
    var px = [UInt8](repeating: 0, count: w * h * 4)
    let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
                        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
    func dark(_ i: Int) -> Bool { max(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) < 28 }
    func rowDark(_ y: Int) -> Bool { var n = 0; for x in stride(from: 0, to: w, by: 2) where !dark(y * w + x) { n += 1 }; return n < w / 200 + 1 }
    func colDark(_ x: Int) -> Bool { var n = 0; for y in stride(from: 0, to: h, by: 2) where !dark(y * w + x) { n += 1 }; return n < h / 200 + 1 }
    var top = 0, bottom = h, left = 0, right = w
    while top < h / 3 && rowDark(top) { top += 1 }
    while bottom > h * 2 / 3 && rowDark(bottom - 1) { bottom -= 1 }
    while left < w / 3 && colDark(left) { left += 1 }
    while right > w * 2 / 3 && colDark(right - 1) { right -= 1 }
    // only trim real bars (both sides, at least 2% each), never a dark scene
    let tb = top > h / 50 && h - bottom > h / 50, lr = left > w / 50 && w - right > w / 50
    let r = CGRect(x: lr ? left + 2 : 0, y: tb ? top + 2 : 0,
                   width: (lr ? right - left - 4 : w), height: (tb ? bottom - top - 4 : h))
    return (tb || lr) ? (img.cropping(to: r) ?? img) : img
}

gen.maximumSize = CGSize(width: maxWidth, height: maxWidth)
let full = trimBars(try await frame(gen, at: best))
guard let dest = CGImageDestinationCreateWithURL(output as CFURL, UTType.jpeg.identifier as CFString, 1, nil) else { fail("can't write \(output.path)") }
CGImageDestinationAddImage(dest, full, [kCGImageDestinationLossyCompressionQuality: 0.86] as CFDictionary)
guard CGImageDestinationFinalize(dest) else { fail("can't write \(output.path)") }

func n(_ x: Double) -> String { String(format: "%.2f", x) }
print("{\"duration\":\(n(duration)),\"width\":\(Int(W.rounded())),\"height\":\(Int(H.rounded())),\"fps\":\(n(Double(fps))),\"codec\":\"\(codec)\",\"time\":\(n(best)),\"frameWidth\":\(full.width),\"frameHeight\":\(full.height)}")
