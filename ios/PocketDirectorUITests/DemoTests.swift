import XCTest

final class DemoTests: XCTestCase {
  // The normal run reaches export settings. Rendering is covered by the
  // media tests without writing to a library. To also check Photos and the
  // share sheet, opt in on an isolated simulator with Photos Add permission.
  @MainActor
  func testOpenDemo() throws {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchArguments += ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()
    let demo = app.buttons["Try the demo"].firstMatch
    XCTAssertTrue(demo.waitForExistence(timeout: 20))
    capture("projects")
    demo.tap()
    let export = app.buttons["Export"].firstMatch
    XCTAssertTrue(export.waitForExistence(timeout: 35))
    let ready = NSPredicate(format: "enabled == true")
    let decoding = expectation(for: ready, evaluatedWith: export)
    wait(for: [decoding], timeout: 15)
    capture("editor")
    export.tap()
    XCTAssertTrue(app.buttons["Save to device"].waitForExistence(timeout: 10))
    capture("export")
    #if targetEnvironment(simulator)
    if ProcessInfo.processInfo.environment["PD_TEST_SAVE_TO_PHOTOS"] == "1" {
      app.buttons["Save to device"].tap()
      let share = app.buttons["Share video"]
      XCTAssertTrue(share.waitForExistence(timeout: 120))
      capture("saved")
      share.tap()
      let sheet = app.otherElements["ActivityListView"]
      XCTAssertTrue(sheet.waitForExistence(timeout: 15))
      sheet.swipeDown()
      XCTAssertTrue(app.buttons["Back to projects"].waitForExistence(timeout: 5))
    }
    #endif
  }

  @MainActor
  private func capture(_ title: String) {
    let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    shot.name = title
    shot.lifetime = .keepAlways
    add(shot)
  }
}
