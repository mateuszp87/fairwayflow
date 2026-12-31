import XCTest

// A full walkthrough of the watch app, recorded on the simulator to look for problems before launch.
// The app runs in demo mode (FF_DEMO=1): Pine Ridge, no phone, and GPS that moves to the next set
// spot on the course when the hidden "demo.next" control is tapped. Every step saves a screenshot.
final class WatchWalkthroughTests: XCTestCase {
    let app = XCUIApplication()
    var step = 0

    override func setUp() { continueAfterFailure = true }

    func shot(_ name: String, wait: Double = 1.4) {
        Thread.sleep(forTimeInterval: wait)
        step += 1
        let a = XCTAttachment(screenshot: app.screenshot())
        a.name = String(format: "%02d %@", step, name); a.lifetime = .keepAlways; add(a)
    }
    func button(_ label: String) -> XCUIElement { app.buttons.matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch }
    // Scrolling on the watch is the Digital Crown: down the page, then on to the next page.
    func crown(_ down: Bool, _ amount: Double = 0.3) { XCUIDevice.shared.rotateDigitalCrown(delta: down ? amount : -amount); Thread.sleep(forTimeInterval: 0.6) }
    func reveal(_ e: XCUIElement, up: Bool = true, tries: Int = 4) -> Bool {
        if e.exists && e.isHittable { return true }
        var i = 0
        while !(e.exists && e.isHittable) && i < tries { crown(up); i += 1 }
        return e.exists && e.isHittable
    }
    func tap(_ e: XCUIElement, _ what: String) {
        front()
        if reveal(e) { e.tap() } else if reveal(e, up: false) { e.tap() } else { XCTFail("Could not find: \(what)"); shot("MISSING \(what)") }
    }
    // If the watch went back to the clock, bring the app to the front again (as raising your wrist does).
    func front() { if app.state != .runningForeground { app.activate(); Thread.sleep(forTimeInterval: 2) } }
    func next(_ times: Int = 1) { for _ in 0..<times { front(); let n = app.buttons["demo.next"]; if n.waitForExistence(timeout: 3) { n.tap() } else { XCTFail("demo.next missing") }; Thread.sleep(forTimeInterval: 1.0) } }
    // Tap, then make sure the next screen came up; the simulator sometimes drops the first tap.
    func tapUntil(_ e: XCUIElement, shows next: XCUIElement, _ what: String) {
        for _ in 0..<3 {
            if reveal(e) || reveal(e, up: false) { e.tap() }
            if next.waitForExistence(timeout: 5) { return }
        }
        XCTFail("No next screen after: \(what)"); shot("STUCK \(what)")
    }
    func page() { let p = app.buttons["demo.page"]; if p.waitForExistence(timeout: 3) { p.tap() } else { XCTFail("demo.page missing") }; Thread.sleep(forTimeInterval: 1.0) }
    func back() {
        let b = app.buttons["BackButton"]
        if b.exists { b.tap() } else if app.navigationBars.buttons.count > 0 { app.navigationBars.buttons.element(boundBy: 0).tap() } else { app.swipeRight() }
        Thread.sleep(forTimeInterval: 0.8)
    }

    func testWholeRound() {
        app.launchEnvironment["FF_DEMO"] = "1"
        app.launch()
        _ = app.buttons["Start round"].waitForExistence(timeout: 30)
        shot("Home: start a round", wait: 4)

        // Start: tees and the rules-round switch
        let rules = app.switches["rules"]
        tapUntil(app.buttons["Start round"], shows: rules, "Start round")
        shot("Pick tees")
        if rules.waitForExistence(timeout: 3) { rules.tap(); shot("Rules round on"); rules.tap(); shot("Rules round off") } else { XCTFail("rules switch missing") }
        tapUntil(button("Two/Three"), shows: button("Score hole 1"), "Two/Three tees")
        shot("Hole 1 from the tee", wait: 2.5)
        crown(true, 0.4); shot("Hole 1: trouble and layup")
        _ = reveal(app.buttons["Next hole"], up: false)
        tap(app.buttons["Next hole"], "Next hole"); shot("Looking at hole 2")
        tap(button("Back to hole 1"), "Back to hole 1"); shot("Back on hole 1")

        // Walk the hole
        next(); shot("Hole 1: 152 out", wait: 2)
        crown(true, 0.4); shot("Hole 1: from the fairway, scrolled")
        _ = reveal(app.buttons["Next hole"], up: false)
        next(); shot("On the green: putt read", wait: 4)
        crown(true, 0.4); shot("Putt read, scrolled")
        let green = app.otherElements["green.read"]
        if green.exists { green.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.75)).tap(); shot("Ball moved by a tap", wait: 3) }
        tap(button("Use my GPS spot"), "Use my GPS spot"); shot("Back to the GPS spot", wait: 3)

        // Score hole 1: par, 1 putt, tee shot long, missed short, a sand shot
        tap(button("Score hole 1"), "Score hole 1")
        shot("Score page, hole 1")
        tap(app.buttons["One more stroke"], "One more stroke"); shot("5 strokes")
        tap(app.buttons["One fewer stroke"], "One fewer stroke"); shot("Back to 4")
        tap(app.buttons["1 putts"], "1 putt"); shot("1 putt")
        tap(button("More stats"), "More stats"); shot("More stats", wait: 2)
        tap(app.buttons["Fairway Long"], "Fairway Long"); shot("Tee shot long")
        tap(app.buttons["Missed short"], "Missed short"); shot("Missed short")
        tap(app.buttons["More sand"], "More sand"); shot("One sand shot")
        tap(app.buttons["Done"], "Done"); shot("Score page with stats")
        tap(button("Save hole 1"), "Save hole 1"); shot("Hole 1 saved", wait: 2)

        // Walk to the 2nd tee: it asks before moving on
        next(); shot("Walking off the green")
        next(); shot("On the 2nd tee: it asks", wait: 2.5)
        tap(button("Go to hole 2"), "Go to hole 2"); shot("Hole 2 from the tee", wait: 2)
        next(); shot("Hole 2: 150 out", wait: 2)
        next(); shot("Hole 2: on the green", wait: 4)

        // Birdie on hole 2: on in 2, two putts, so it knows the green was hit
        tap(button("Score hole 2"), "Score hole 2")
        tap(app.buttons["One fewer stroke"], "One fewer stroke"); shot("4 on a par 5")
        tap(app.buttons["2 putts"], "2 putts")
        tap(button("More stats"), "More stats"); shot("Green in regulation worked out", wait: 2)
        tap(app.buttons["Done"], "Done")
        tap(button("Save hole 2"), "Save hole 2")
        shot("Birdie", wait: 0.6); shot("After the birdie", wait: 3.5)

        // The round page: card, shot tracking, messages, end
        page(); shot("Round page: card", wait: 2)
        tap(button("Mark shot"), "Mark shot"); shot("Mark shot")
        if app.buttons["Done"].waitForExistence(timeout: 2) { app.buttons["Done"].tap() }
        tap(button("Messages"), "Messages"); shot("Messages"); back()
        tap(app.buttons["End round"], "End round"); shot("End round?")
        let ends = app.buttons.matching(NSPredicate(format: "label == 'End round'"))
        if ends.count > 0 { ends.element(boundBy: ends.count - 1).tap() }
        shot("Round done", wait: 2.5)
        crown(true, 0.4); shot("Round done, scrolled")

        // A rules round: yards only, no putt read
        tap(button("New round"), "New round"); shot("Home again")
        tap(app.buttons["Start round"], "Start round")
        if rules.waitForExistence(timeout: 3) { rules.tap() }
        shot("Rules round on")
        tap(button("Two/Three"), "Two/Three tees")
        next(4); shot("Rules round: on the green, yards only", wait: 3)
    }
}
