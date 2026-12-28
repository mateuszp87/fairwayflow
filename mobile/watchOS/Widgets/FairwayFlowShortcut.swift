import SwiftUI
import WidgetKit

// The watch face complication: yards to the pin on the hole you are playing, from the watch app's last GPS
// reading. watchOS decides how often it can redraw, so it can lag a little; the app itself is always live.
struct ShortcutEntry: TimelineEntry { let date: Date; var hole: Int?; var yards: Int?; var unit: String }
struct ShortcutProvider: TimelineProvider {
    private func now() -> ShortcutEntry {
        let d = UserDefaults(suiteName: "group.com.drewmanley.fairwayflow")?.dictionary(forKey: "now")
        guard let d, let at = d["at"] as? Double, Date().timeIntervalSince1970 - at < 20 * 60 else { return ShortcutEntry(date: .now, hole: nil, yards: nil, unit: "yd") }
        return ShortcutEntry(date: .now, hole: d["hole"] as? Int, yards: d["yards"] as? Int, unit: d["unit"] as? String ?? "yd")
    }
    func placeholder(in context: Context) -> ShortcutEntry { ShortcutEntry(date: .now, hole: 7, yards: 152, unit: "yd") }
    func getSnapshot(in context: Context, completion: @escaping (ShortcutEntry) -> Void) { completion(context.isPreview ? placeholder(in: context) : now()) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<ShortcutEntry>) -> Void) {
        let entry = now()
        // An old reading stops showing after 20 minutes, so the face never shows yards for a hole you have left.
        let stale = ShortcutEntry(date: .now.addingTimeInterval(20 * 60), hole: nil, yards: nil, unit: entry.unit)
        completion(Timeline(entries: entry.yards == nil ? [entry] : [entry, stale], policy: .never))
    }
}
struct ShortcutView: View {
    @Environment(\.widgetFamily) private var family
    var entry: ShortcutEntry
    var body: some View {
        Group {
            if let yards = entry.yards, let hole = entry.hole {
                switch family {
                case .accessoryInline: Text("Hole \(hole) · \(yards) \(entry.unit)")
                case .accessoryCircular:
                    VStack(spacing: 0) { Text("\(yards)").font(.system(size: 20, weight: .bold, design: .rounded)).minimumScaleFactor(0.6); Text("H\(hole)").font(.system(size: 10)) }
                        .accessibilityLabel("Hole \(hole), \(yards) \(entry.unit) to the pin")
                case .accessoryCorner: Text("\(yards)").font(.system(size: 18, weight: .bold, design: .rounded)).widgetLabel("Hole \(hole)")
                default:
                    VStack(alignment: .leading, spacing: 1) {
                        Text("Hole \(hole) · to the pin").font(.caption2)
                        Text("\(yards) \(entry.unit)").font(.system(size: 26, weight: .bold, design: .rounded))
                    }
                }
            } else {
                switch family {
                case .accessoryInline: Label("Fairway Flow", systemImage: "flag.fill")
                case .accessoryCircular, .accessoryCorner: Image(systemName: "flag.fill").font(.title2).accessibilityLabel("Open Fairway Flow")
                default: VStack(alignment: .leading) { Label("Fairway Flow", systemImage: "flag.fill").font(.headline); Text("Open your round").font(.caption) }
                }
            }
        }
        .containerBackground(.fill.tertiary, for: .widget)
        .widgetURL(URL(string: "fairwayflow://play"))
    }
}
@main struct FairwayFlowShortcut: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FairwayFlowShortcut", provider: ShortcutProvider()) { ShortcutView(entry: $0) }
            .configurationDisplayName("Fairway Flow")
            .description("Yards to the pin on the hole you are playing.")
            .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline, .accessoryCorner])
    }
}
