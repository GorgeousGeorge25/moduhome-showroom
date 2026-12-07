// Reads the design code printed in the bottom-right corner of product photos (e.g. "DN5603-53").
// Uses Apple's on-device Vision text recognition; nothing leaves this Mac.
// Usage: swift tools/ocr_codes.swift <image> [<image> ...]   -> prints "<path>\t<text>" per image
import Foundation
import Vision
import AppKit

for path in CommandLine.arguments.dropFirst() {
    guard let img = NSImage(contentsOfFile: path),
          let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
        print("\(path)\t"); continue
    }
    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .accurate
    req.usesLanguageCorrection = false
    // bottom 85% x 14% (right-aligned label) of the image (Vision uses a bottom-left origin)
    req.regionOfInterest = CGRect(x: 0.15, y: 0.0, width: 0.85, height: 0.14)
    let handler = VNImageRequestHandler(cgImage: cg, options: [:])
    try? handler.perform([req])
    let text = (req.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: " ")
    print("\(path)\t\(text)")
}
