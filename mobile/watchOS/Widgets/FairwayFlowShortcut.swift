import SwiftUI
import WidgetKit

struct ShortcutEntry: TimelineEntry { let date: Date }
struct ShortcutProvider: TimelineProvider {
    func placeholder(in context: Context) -> ShortcutEntry { ShortcutEntry(date: .now) }
    func getSnapshot(in context: Context, completion: @escaping (ShortcutEntry) -> Void) { completion(ShortcutEntry(date: .now)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<ShortcutEntry>) -> Void) {
        completion(Timeline(entries: [ShortcutEntry(date: .now)], policy: .never))
    }
}
struct ShortcutView: View {
    @Environment(\.widgetFamily) private var family
    var body: some View {
        Group {
            if family == .accessoryInline { Label("Fairway Flow", systemImage: "flag.fill") }
            else if family == .accessoryCircular { Image(systemName: "flag.fill").font(.title2).accessibilityLabel("Open Fairway Flow round") }
            else { VStack(alignment: .leading) { Label("Fairway Flow", systemImage: "flag.fill").font(.headline); Text("Return to round").font(.caption) } }
        }
        .containerBackground(.fill.tertiary, for: .widget)
        .widgetURL(URL(string: "fairwayflow://play"))
    }
}
@main struct FairwayFlowShortcut: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FairwayFlowShortcut", provider: ShortcutProvider()) { _ in ShortcutView() }
            .configurationDisplayName("Fairway Flow")
            .description("Open your current round. Yardages update inside the app.")
            .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}
