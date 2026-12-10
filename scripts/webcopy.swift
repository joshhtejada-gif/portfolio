// Makes a web copy of a video: H.264 + AAC .mp4 that plays in every browser, sized for the site.
// Uses only Apple's AVFoundation (built into macOS), so it needs no ffmpeg.
//
//   swiftc -O scripts/webcopy.swift -o scripts/.bin/webcopy      (once)
//   scripts/.bin/webcopy <in.mov> <out.mp4> [maxHeight=1080] [bitsPerPixel=0.25] [--start=S --dur=S --mute]
//
// --start/--dur cut a stretch (e.g. a 6 s preview loop); --mute drops the sound.
//
// 0.25 bits per pixel keeps fine grain and screen textures intact (0.12 smooths them away); ~8-12 Mbps at 1080p.
//
// The picture is scaled to fit maxHeight (and 1920 wide), never cropped; the original stays untouched.
// "Fast start" is on, so playback begins before the whole file has loaded.

import AVFoundation
import Foundation

func fail(_ msg: String) -> Never {
    FileHandle.standardError.write((msg + "\n").data(using: .utf8)!)
    exit(1)
}

let all = CommandLine.arguments
func flag(_ n: String) -> String? { all.first { $0.hasPrefix("--\(n)") }.map { $0.contains("=") ? String($0.split(separator: "=", maxSplits: 1)[1]) : "1" } }
let a = all.filter { !$0.hasPrefix("--") }
let cutStart = Double(flag("start") ?? "") , cutDur = Double(flag("dur") ?? ""), mute = flag("mute") != nil
guard a.count >= 3 else { fail("usage: webcopy <in> <out.mp4> [maxHeight] [bitsPerPixel]") }
let inURL = URL(fileURLWithPath: a[1]), outURL = URL(fileURLWithPath: a[2])
let maxH = a.count > 3 ? (Double(a[3]) ?? 1080) : 1080
let bpp = a.count > 4 ? (Double(a[4]) ?? 0.25) : 0.25
try? FileManager.default.removeItem(at: outURL)

let asset = AVURLAsset(url: inURL)
guard let vTrack = try await asset.loadTracks(withMediaType: .video).first else { fail("no video track") }
let aTrack = mute ? nil : try await asset.loadTracks(withMediaType: .audio).first
let natural = try await vTrack.load(.naturalSize)
let transform = try await vTrack.load(.preferredTransform)
let fps = Double(try await vTrack.load(.nominalFrameRate))
let duration = try await asset.load(.duration)

// Output size in the track's own (unrotated) orientation; the rotation flag is copied across.
let disp = natural.applying(transform)
let dw = abs(disp.width), dh = abs(disp.height)
let scale = min(1, maxH / min(dw, dh), 1920 / max(dw, dh))
func even(_ x: Double) -> Int { max(2, Int((x / 2).rounded()) * 2) }
let rotated = abs(transform.b) == 1
let outW = even((rotated ? dh : dw) * scale), outH = even((rotated ? dw : dh) * scale)
// never spend more bits than the source has: an already-compressed phone/social clip stays about its own size
let srcRate = Double(try await vTrack.load(.estimatedDataRate))
let bitrate = Int(min(Double(outW * outH) * max(fps, 24) * bpp, srcRate > 0 ? max(srcRate * 1.25, 1_500_000) : .infinity))

let reader = try AVAssetReader(asset: asset)
if let cutStart {
    let s = CMTime(seconds: max(0, cutStart), preferredTimescale: 600)
    reader.timeRange = CMTimeRange(start: s, duration: CMTime(seconds: cutDur ?? (duration.seconds - cutStart), preferredTimescale: 600))
}
let writer = try AVAssetWriter(outputURL: outURL, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true

// The decoder does the shrinking (proper filtering; ProRes decodes straight to half size), so fine
// textures like film grain or a screen grid don't shimmer or wash out the way the encoder's quick scaler makes them.
let vOut = AVAssetReaderTrackOutput(track: vTrack, outputSettings: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
    kCVPixelBufferWidthKey as String: outW, kCVPixelBufferHeightKey as String: outH,
])
vOut.alwaysCopiesSampleData = false
reader.add(vOut)
let vIn = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264,
    AVVideoWidthKey: outW, AVVideoHeightKey: outH,
    AVVideoScalingModeKey: AVVideoScalingModeResizeAspect,
    AVVideoColorPropertiesKey: [
        AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
        AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
        AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
    ],
    AVVideoCompressionPropertiesKey: [
        AVVideoAverageBitRateKey: bitrate,
        AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
        AVVideoH264EntropyModeKey: AVVideoH264EntropyModeCABAC,
        AVVideoMaxKeyFrameIntervalDurationKey: 2,
        AVVideoExpectedSourceFrameRateKey: Int(fps.rounded()),
        AVVideoAllowFrameReorderingKey: true,
    ],
])
vIn.transform = transform
vIn.expectsMediaDataInRealTime = false
writer.add(vIn)

var pairs: [(AVAssetReaderOutput, AVAssetWriterInput)] = [(vOut, vIn)]
if let aTrack {
    let aOut = AVAssetReaderTrackOutput(track: aTrack, outputSettings: [
        AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2,
        AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false,
        AVLinearPCMIsNonInterleaved: false,
    ])
    reader.add(aOut)
    let aIn = AVAssetWriterInput(mediaType: .audio, outputSettings: [
        AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 192_000,
    ])
    aIn.expectsMediaDataInRealTime = false
    writer.add(aIn)
    pairs.append((aOut, aIn))
}

guard reader.startReading() else { fail("can't read: \(reader.error?.localizedDescription ?? "?")") }
guard writer.startWriting() else { fail("can't write: \(writer.error?.localizedDescription ?? "?")") }
writer.startSession(atSourceTime: CMTime(seconds: max(0, cutStart ?? 0), preferredTimescale: 600))

let group = DispatchGroup()
for (i, (out, inp)) in pairs.enumerated() {
    group.enter()
    let q = DispatchQueue(label: "copy\(i)")
    var done = false
    inp.requestMediaDataWhenReady(on: q) {
        while inp.isReadyForMoreMediaData && !done {
            if let buf = out.copyNextSampleBuffer() {
                if !inp.append(buf) { done = true }
            } else { done = true }
            if done { inp.markAsFinished(); group.leave() }
        }
    }
}
await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in group.notify(queue: .main) { c.resume() } }
if reader.status == .failed { fail("read failed: \(reader.error?.localizedDescription ?? "?")") }
await writer.finishWriting()
guard writer.status == .completed else { fail("write failed: \(writer.error?.localizedDescription ?? "?")") }

let bytes = (try? FileManager.default.attributesOfItem(atPath: outURL.path)[.size] as? Int) ?? 0
print("{\"width\":\(outW),\"height\":\(outH),\"kbps\":\(bitrate / 1000),\"seconds\":\(String(format: "%.2f", cutDur ?? duration.seconds)),\"mb\":\(String(format: "%.1f", Double(bytes) / 1e6))}")
