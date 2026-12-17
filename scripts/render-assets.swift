// Draws the README icon and banner (same look as public/icons/icon.svg):
// swift scripts/render-assets.swift docs
import AppKit

let outDir = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "docs"

func colour(_ hex: Int, _ alpha: CGFloat = 1) -> NSColor {
    NSColor(srgbRed: CGFloat(hex >> 16 & 255) / 255, green: CGFloat(hex >> 8 & 255) / 255,
            blue: CGFloat(hex & 255) / 255, alpha: alpha)
}

func bitmap(_ width: Int, _ height: Int, draw: () -> Void) -> NSBitmapImageRep {
    let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil, pixelsWide: width, pixelsHigh: height, bitsPerSample: 8,
        samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
        bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    draw()
    NSGraphicsContext.restoreGraphicsState()
    return rep
}

func save(_ rep: NSBitmapImageRep, _ name: String) throws {
    try rep.representation(using: .png, properties: [:])!
        .write(to: URL(fileURLWithPath: "\(outDir)/\(name)"))
}

func serif(_ size: CGFloat, bold: Bool = true) -> NSFont {
    NSFont(name: bold ? "Georgia-Bold" : "Georgia", size: size) ?? NSFont.systemFont(ofSize: size)
}

/// Text with its baseline at `baseline` (AppKit draws from the descender line).
func write(_ text: String, x: CGFloat, baseline: CGFloat, font: NSFont, colour: NSColor, spacing: CGFloat = 0) {
    NSAttributedString(string: text, attributes: [.font: font, .foregroundColor: colour, .kern: spacing])
        .draw(at: NSPoint(x: x, y: baseline + font.descender))
}

/// The app icon (dark rounded square, serif "t", amber dot) inside `rect`.
func drawIcon(in rect: NSRect) {
    let unit = rect.width / 512
    colour(0x111111).setFill()
    NSBezierPath(roundedRect: rect, xRadius: 96 * unit, yRadius: 96 * unit).fill()
    write("t", x: rect.minX + 165 * unit, baseline: rect.maxY - 352 * unit,
          font: serif(290 * unit), colour: colour(0xFAFAFA))
    colour(0xB45309).setFill()
    NSBezierPath(ovalIn: NSRect(x: rect.minX + (332 - 24) * unit, y: rect.maxY - (332 + 24) * unit,
                                width: 48 * unit, height: 48 * unit)).fill()
}

// Icon, 1024 px.
let icon = bitmap(1024, 1024) { drawIcon(in: NSRect(x: 0, y: 0, width: 1024, height: 1024)) }
try save(icon, "icon.png")

// Banner, 1000 x 300 drawn at twice the size for Retina screens.
let width: CGFloat = 1000, height: CGFloat = 300
let banner = bitmap(Int(width) * 2, Int(height) * 2) {
    let transform = NSAffineTransform()
    transform.scale(by: 2)
    transform.concat()

    let card = NSBezierPath(roundedRect: NSRect(x: 1, y: 1, width: width - 2, height: height - 2),
                            xRadius: 24, yRadius: 24)
    NSGraphicsContext.saveGraphicsState()
    card.addClip()
    NSGradient(starting: colour(0x1A1A1E), ending: colour(0x09090B))!.draw(in: card.bounds, angle: -90)
    NSGradient(starting: colour(0xF59E0B, 0.16), ending: colour(0xF59E0B, 0))!.draw(
        fromCenter: NSPoint(x: 150, y: 190), radius: 0, toCenter: NSPoint(x: 150, y: 190), radius: 420, options: [])

    // Faint newspaper columns on the right: a headline bar and text lines per column.
    for column in 0..<3 {
        let x = 770 + CGFloat(column) * 70
        colour(0xF4F4F5, 0.10).setFill()
        NSBezierPath(roundedRect: NSRect(x: x, y: 190, width: 56, height: 12), xRadius: 3, yRadius: 3).fill()
        for line in 0..<5 {
            let lineWidth: CGFloat = line == 4 ? 34 : 56
            colour(0xF4F4F5, 0.05).setFill()
            NSBezierPath(roundedRect: NSRect(x: x, y: 168 - CGFloat(line) * 16, width: lineWidth, height: 7),
                         xRadius: 3, yRadius: 3).fill()
        }
    }
    colour(0xF59E0B, 0.30).setFill()
    NSBezierPath(ovalIn: NSRect(x: 770, y: 226, width: 14, height: 14)).fill()

    drawIcon(in: NSRect(x: 60, y: 90, width: 120, height: 120))

    write("tageslage.", x: 206, baseline: 158, font: serif(54), colour: colour(0xF4F4F5))
    write("Deine persönliche Zeitung: Briefings morgens und abends, mit Quellen",
          x: 208, baseline: 126, font: NSFont.systemFont(ofSize: 17), colour: colour(0xA1A1AA))
    write("RSS  ·  FAKTENABGLEICH  ·  MONITORING  ·  PWA", x: 208, baseline: 76,
          font: NSFont.systemFont(ofSize: 12, weight: .semibold), colour: colour(0xF59E0B, 0.9), spacing: 1.6)

    NSGraphicsContext.restoreGraphicsState()
    colour(0xFFFFFF, 0.10).setStroke()
    card.lineWidth = 1
    card.stroke()
}
banner.size = NSSize(width: width, height: height)
try save(banner, "banner.png")
