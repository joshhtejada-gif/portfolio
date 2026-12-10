// Cuts the character out of his white background and gives him a die-cut sticker edge,
// so his black outlines still read on the black page.
//
//   swiftc -O scripts/cutout.swift -o /tmp/cutout
//   /tmp/cutout assets/character/original.jpg assets/character/cutout.png 9
//
// args: input image, output PNG, sticker border width in px (default 9; 0 = plain cut-out).
// The background is every near-white pixel connected to the image edge (flood fill), so
// white details inside him (the lettering on the mask, the face on the patch) are kept.

import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

let args = CommandLine.arguments
guard args.count >= 3 else {
    print("usage: cutout <in> <out.png> [border px]")
    exit(1)
}
let border = args.count > 3 ? max(0, Int(args[3]) ?? 9) : 9

guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: args[1]) as CFURL, nil),
      let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else {
    print("can't read \(args[1])")
    exit(1)
}

let pad = border + 4
let w = img.width, h = img.height
let W = w + pad * 2, H = h + pad * 2
var px = [UInt8](repeating: 0, count: W * H * 4)
let cs = CGColorSpaceCreateDeviceRGB()
px.withUnsafeMutableBytes { buf in
    let ctx = CGContext(data: buf.baseAddress, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4,
                        space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    // white margin so the flood fill can go all the way round
    ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
    ctx.fill(CGRect(x: 0, y: 0, width: W, height: H))
    ctx.draw(img, in: CGRect(x: pad, y: pad, width: w, height: h))
}

// near-white, low-saturation pixels count as paper
@inline(__always) func paper(_ i: Int) -> Bool {
    let r = Int(px[i * 4]), g = Int(px[i * 4 + 1]), b = Int(px[i * 4 + 2])
    let mx = max(r, g, b), mn = min(r, g, b)
    return mn > 222 && mx - mn < 26
}

// flood fill the background from the edges
var bg = [Bool](repeating: false, count: W * H)
var stack = [Int]()
stack.reserveCapacity(W * H / 4)
for x in 0..<W { stack.append(x); stack.append((H - 1) * W + x) }
for y in 0..<H { stack.append(y * W); stack.append(y * W + W - 1) }
while let i = stack.popLast() {
    if bg[i] || !paper(i) { continue }
    bg[i] = true
    let x = i % W, y = i / W
    if x > 0 { stack.append(i - 1) }
    if x < W - 1 { stack.append(i + 1) }
    if y > 0 { stack.append(i - W) }
    if y < H - 1 { stack.append(i + W) }
}

// the character = not background; drop specks smaller than a few pixels by requiring a neighbour
var fig = [Bool](repeating: false, count: W * H)
for i in 0..<(W * H) where !bg[i] { fig[i] = true }

// offsets within the border radius, nearest first
let R = Double(border) + 1.0
var offs = [(Int, Int, Double)]()
let ri = Int(R.rounded(.up))
for dy in -ri...ri { for dx in -ri...ri {
    let d = (Double(dx * dx + dy * dy)).squareRoot()
    if d <= R { offs.append((dx, dy, d)) }
}}
offs.sort { $0.2 < $1.2 }

// output: character pixels as-is; background within the border becomes the sticker paper,
// with an anti-aliased outer edge; everything else transparent
let sticker: (UInt8, UInt8, UInt8) = (244, 244, 240)
var out = [UInt8](repeating: 0, count: W * H * 4)
for y in 0..<H {
    for x in 0..<W {
        let i = y * W + x
        if fig[i] {
            out[i * 4] = px[i * 4]; out[i * 4 + 1] = px[i * 4 + 1]; out[i * 4 + 2] = px[i * 4 + 2]; out[i * 4 + 3] = 255
            continue
        }
        if border == 0 { continue }
        var dist = Double.infinity
        for (dx, dy, d) in offs {
            let xx = x + dx, yy = y + dy
            if xx < 0 || yy < 0 || xx >= W || yy >= H { continue }
            if fig[yy * W + xx] { dist = d; break }
        }
        let a = min(1.0, max(0.0, Double(border) + 0.5 - dist))
        if a > 0 {
            // premultiplied
            out[i * 4] = UInt8(Double(sticker.0) * a)
            out[i * 4 + 1] = UInt8(Double(sticker.1) * a)
            out[i * 4 + 2] = UInt8(Double(sticker.2) * a)
            out[i * 4 + 3] = UInt8(255 * a)
        }
    }
}

// crop to content
var minX = W, minY = H, maxX = 0, maxY = 0
for y in 0..<H { for x in 0..<W where out[(y * W + x) * 4 + 3] > 0 {
    minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y)
}}
let cw = maxX - minX + 1, ch = maxY - minY + 1

out.withUnsafeMutableBytes { buf in
    let ctx = CGContext(data: buf.baseAddress, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4,
                        space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    let full = ctx.makeImage()!
    // CGImage y runs top-down in the buffer, cropping uses the same coordinates
    let cropped = full.cropping(to: CGRect(x: minX, y: minY, width: cw, height: ch))!
    let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: args[2]) as CFURL, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(dest, cropped, nil)
    CGImageDestinationFinalize(dest)
}
print("wrote \(args[2]) \(cw)x\(ch)")
