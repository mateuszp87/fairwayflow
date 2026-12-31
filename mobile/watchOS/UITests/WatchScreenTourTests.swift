import XCTest

// Every screen, scrolled top to bottom, photographed at each step: for checking layout on small and
// large watches and with bigger text. Also times how long the main screens take to come up.
// The text size comes from FF_TEXT (for example UICTContentSizeCategoryXXL) when the run sets it.
final class WatchScreenTourTests: XCTestCase {
    let app = XCUIApplication()
    var step = 0

    override func setUp() { continueAfterFailure = true }

    func shot(_ name: String, wait: Double = 1.0) {
        Thread.sleep(forTimeInterval: wait)
        step += 1
        let a = XCTAttachment(screenshot: app.screenshot())
        a.name = String(format: "%03d %@", step, name); a.lifetime = .keepAlways; add(a)
    }
    func crown(_ down: Bool, _ amount: Double = 0.22) { XCUIDevice.shared.rotateDigitalCrown(delta: down ? amount : -amount); Thread.sleep(forTimeInterval: 0.5) }
    // Photograph a screen from the top down: a picture every Crown step until nothing changes.
    func scrollShots(_ name: String, max: Int = 6) {
        shot("\(name) · top")
        var last = app.screenshot().pngRepresentation
        for i in 1...max {
            crown(true)
            let now = app.screenshot().pngRepresentation
            if now == last { break }
            last = now
            shot("\(name) · scroll \(i)", wait: 0.3)
        }
        for _ in 0..<(max + 2) { crown(false) }
    }
    func button(_ label: String) -> XCUIElement { app.buttons.matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch }
    func front() { if app.state != .runningForeground { app.activate(); Thread.sleep(forTimeInterval: 2) } }
    func demo(_ id: String) { front(); let b = app.buttons[id]; if b.waitForExistence(timeout: 4) { b.tap() } else { XCTFail("\(id) missing") }; Thread.sleep(forTimeInterval: 0.8) }
    func timed(_ what: String, _ e: XCUIElement, _ action: () -> Void) {
        let t0 = Date(); action()
        let ok = e.waitForExistence(timeout: 12)
        print(String(format: "TIMING %@: %.2f s%@", what, Date().timeIntervalSince(t0), ok ? "" : " (did not appear)"))
    }
    // Scroll with the Crown until the element is fully on screen, then tap it.
    func reach(_ e: XCUIElement, _ what: String, tries: Int = 8) -> Bool {
        let screen = app.windows.firstMatch.frame
        var i = 0
        while i < tries {
            if e.exists && e.isHittable && screen.contains(e.frame) { e.tap(); return true }
            crown(true); i += 1
        }
        for _ in 0..<tries { if e.exists && e.isHittable && screen.contains(e.frame) { e.tap(); return true }; crown(false) }
        XCTFail("Could not reach: \(what)"); shot("NOT REACHED \(what)"); return false
    }

    func testEveryScreen() {
        app.launchEnvironment["FF_DEMO"] = "1"
        if let size = ProcessInfo.processInfo.environment["FF_TEXT"], !size.isEmpty {
            app.launchArguments += ["-UIPreferredContentSizeCategoryName", size]
        }
        let t0 = Date(); app.launch()
        _ = app.buttons["Start round"].waitForExistence(timeout: 30)
        print(String(format: "TIMING launch to home: %.2f s", Date().timeIntervalSince(t0)))
        scrollShots("Home")

        let rules = app.switches["rules"]
        timed("Start round to tees", rules) { app.buttons["Start round"].tap() }
        scrollShots("Tees")
        let tee = button("Two/Three")
        timed("Tee to hole 1", button("Score hole 1")) { _ = reach(tee, "Two/Three tees") }
        scrollShots("Hole 1 from the tee")

        if app.buttons["Next hole"].exists { app.buttons["Next hole"].tap(); scrollShots("Looking at hole 2", max: 3) }
        if button("Back to hole 1").exists { _ = reach(button("Back to hole 1"), "Back to hole 1") }

        demo("demo.next"); scrollShots("Hole 1 at 152")
        let feet = app.staticTexts["putt.feet"]
        timed("Walk onto green to putt read", feet) { demo("demo.next") }
        scrollShots("Hole 1 putt read")

        timed("Score button to score page", app.buttons["One more stroke"]) { _ = reach(button("Score hole 1"), "Score hole 1") }
        scrollShots("Score page")
        _ = reach(app.buttons["1 putts"], "1 putt")
        let long = app.buttons["Fairway Long"]
        timed("More stats to stats", long) { _ = reach(button("More stats"), "More stats") }
        if long.exists {
            scrollShots("More stats", max: 8)
            _ = reach(long, "Fairway Long"); _ = reach(app.buttons["Missed short"], "Missed short"); _ = reach(app.buttons["More sand"], "More sand")
            shot("Stats picked"); _ = reach(app.buttons["Done"], "Done")
        }
        _ = reach(button("Save hole 1"), "Save hole 1")
        scrollShots("Hole 1 saved")

        demo("demo.next"); shot("Walking off")
        timed("Walk to 2nd tee to the ask", button("Go to hole 2")) { demo("demo.next") }
        scrollShots("Next tee ask", max: 3)
        _ = reach(button("Go to hole 2"), "Go to hole 2")
        scrollShots("Hole 2 from the tee", max: 3)

        demo("demo.page"); demo("demo.page"); scrollShots("Round page", max: 8)
        if reach(button("Mark shot"), "Mark shot") { scrollShots("Mark shot", max: 3); if app.buttons["Done"].exists { app.buttons["Done"].tap() } }
        if reach(button("Messages"), "Messages") { shot("Messages"); let b = app.buttons["BackButton"]; if b.exists { b.tap() } else { app.swipeRight() } }
        if reach(app.buttons["End round"], "End round") {
            shot("End round?")
            let ends = app.buttons.matching(NSPredicate(format: "label == 'End round'"))
            if ends.count > 0 { ends.element(boundBy: ends.count - 1).tap() }
            scrollShots("Round done", max: 5)
        }
    }
}
