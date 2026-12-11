// Qterm computer-use helper.
//
// Lets an agent see and operate other apps on this Mac: read a window's
// accessibility tree, capture it, and click, type and scroll in it.
//
// A long-lived child of the app, spoken to in newline-delimited JSON on
// stdin/stdout: {id, method, params} in, {id, ok, result | error} out. It is
// long-lived because element numbers are only meaningful against the tree
// they were read from, which is kept here between calls.
//
// Started directly by the app (never through LaunchServices), so macOS counts
// the app as the responsible process: the Accessibility and Screen Recording
// grants the user gives the app are the ones that apply here.
//
// Three ways to act, tried in this order:
//   - through accessibility (press a button, set a field's value).
//   - by posting pointer and key events straight to the app's process, with
//     the target window stamped on them. The app is not brought forward, the
//     user's key window does not change and the real pointer does not move.
//     This leans on a few private system calls, looked up at run time; where
//     they are missing it simply isn't offered.
//   - by bringing the window to the front and sending ordinary input. Only
//     when asked for, or when the second way isn't available.
// Every action says which one it used, and what changed in the window.

import AppKit
import ApplicationServices
import ScreenCaptureKit
import Darwin

// MARK: - Protocol

struct Fail: Error {
  let code: String
  let message: String
}

let stdoutLock = NSLock()

func send(_ object: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: object) else { return }
  stdoutLock.lock()
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write(Data([0x0A]))
  stdoutLock.unlock()
}

typealias Params = [String: Any]

extension Dictionary where Key == String, Value == Any {
  func string(_ key: String) -> String? {
    guard let value = self[key] as? String, !value.isEmpty else { return nil }
    return value
  }
  func int(_ key: String) -> Int? {
    if let value = self[key] as? Int { return value }
    if let value = self[key] as? Double { return Int(value) }
    return nil
  }
  func double(_ key: String) -> Double? {
    if let value = self[key] as? Double { return value }
    if let value = self[key] as? Int { return Double(value) }
    return nil
  }
  func bool(_ key: String) -> Bool { (self[key] as? Bool) ?? false }
}

// Runs async work to completion from the request thread.
func awaitSync<T>(_ work: @escaping () async throws -> T) throws -> T {
  let done = DispatchSemaphore(value: 0)
  var result: Result<T, Error> = .failure(Fail(code: "internal", message: "No result."))
  Task.detached {
    do { result = .success(try await work()) } catch { result = .failure(error) }
    done.signal()
  }
  done.wait()
  return try result.get()
}

// MARK: - Permissions and safety

func screenLocked() -> Bool {
  guard let session = CGSessionCopyCurrentDictionary() as? [String: Any] else { return false }
  return (session["CGSSessionScreenIsLocked"] as? Bool) ?? false
}

func requireAccessibility() throws {
  if screenLocked() {
    throw Fail(code: "screen_locked", message: "The screen is locked. Nothing can be read or operated until the user unlocks it.")
  }
  if !AXIsProcessTrusted() {
    throw Fail(
      code: "permission_denied",
      message: "Accessibility permission has not been granted. Ask the user to allow it under Settings > Permissions in the app, then retry.")
  }
}

// Apps whose whole purpose is holding secrets. Never read or operated,
// whatever the agent was asked: a tree dump of one is a credential dump.
let blockedBundleIds: Set<String> = [
  "com.1password.1password", "com.1password.safari", "com.agilebits.onepassword7",
  "com.bitwarden.desktop", "com.dashlane.dashlanephonefinal", "com.lastpass.lastpassmacdesktop",
  "com.nordpass.macos.NordPass", "me.proton.pass.electron", "me.proton.pass.catalyst",
  "com.apple.keychainaccess", "com.apple.Passwords",
]

// MARK: - Accessibility helpers

func axValue(_ element: AXUIElement, _ attribute: String) -> AnyObject? {
  var value: AnyObject?
  return AXUIElementCopyAttributeValue(element, attribute as CFString, &value) == .success ? value : nil
}

func axString(_ element: AXUIElement, _ attribute: String) -> String? {
  guard let value = axValue(element, attribute) else { return nil }
  if let text = value as? String { return text }
  if let number = value as? NSNumber { return number.stringValue }
  return nil
}

func axFrame(_ element: AXUIElement) -> CGRect? {
  guard let positionValue = axValue(element, kAXPositionAttribute),
    let sizeValue = axValue(element, kAXSizeAttribute)
  else { return nil }
  var position = CGPoint.zero
  var size = CGSize.zero
  // swiftlint:disable force_cast
  guard AXValueGetValue(positionValue as! AXValue, .cgPoint, &position),
    AXValueGetValue(sizeValue as! AXValue, .cgSize, &size)
  else { return nil }
  return CGRect(origin: position, size: size)
}

func axActions(_ element: AXUIElement) -> [String] {
  var names: CFArray?
  guard AXUIElementCopyActionNames(element, &names) == .success else { return [] }
  return (names as? [String]) ?? []
}

// MARK: - Apps and windows

func describe(_ app: NSRunningApplication) -> [String: Any] {
  [
    "name": app.localizedName ?? "",
    "bundleId": app.bundleIdentifier ?? "",
    "pid": Int(app.processIdentifier),
    "frontmost": app.isActive,
    "hidden": app.isHidden,
  ]
}

// An app by bundle id, by name, or as "pid:1234".
func resolveApp(_ params: Params) throws -> NSRunningApplication {
  guard let wanted = params.string("app") else {
    throw Fail(code: "bad_request", message: "`app` is required: a bundle id or name from computer_list_apps.")
  }
  let running = NSWorkspace.shared.runningApplications
  var found: NSRunningApplication?
  if wanted.hasPrefix("pid:"), let pid = Int32(wanted.dropFirst(4)) {
    found = running.first { $0.processIdentifier == pid }
  } else {
    found =
      running.first { $0.bundleIdentifier == wanted }
      ?? running.first { $0.bundleIdentifier?.lowercased() == wanted.lowercased() }
      ?? running.first {
        $0.activationPolicy == .regular && $0.localizedName?.lowercased() == wanted.lowercased()
      }
  }
  guard let app = found else {
    throw Fail(
      code: "app_not_found",
      message: "No running app matches \"\(wanted)\". Use computer_list_apps, or computer_open_app to start it.")
  }
  if let bundleId = app.bundleIdentifier, blockedBundleIds.contains(bundleId) {
    throw Fail(
      code: "app_blocked",
      message: "\(app.localizedName ?? bundleId) holds passwords and is never read or operated. Ask the user to do this part.")
  }
  if app.processIdentifier == getppid() {
    throw Fail(
      code: "app_blocked",
      message: "That is the app this session runs in. Use its own tools to operate it, not computer use.")
  }
  return app
}

// Some apps build their accessibility tree only once asked.
var accessibilityRequested = Set<pid_t>()

func appElement(_ app: NSRunningApplication) -> AXUIElement {
  let element = AXUIElementCreateApplication(app.processIdentifier)
  AXUIElementSetMessagingTimeout(element, 3)
  if !accessibilityRequested.contains(app.processIdentifier) {
    accessibilityRequested.insert(app.processIdentifier)
    if AXUIElementSetAttributeValue(element, "AXManualAccessibility" as CFString, kCFBooleanTrue)
      == .success
    {
      // The tree is built after the request, not before it returns.
      usleep(700_000)
    }
  }
  return element
}

// MARK: Windows on other desktops

// An app's own window list leaves out the windows it has on another desktop
// (Space). The window server still knows them, so they are found there and
// turned back into accessibility windows.
struct SpaceCalls {
  typealias MainConnection = @convention(c) () -> Int32
  typealias CopySpacesForWindows = @convention(c) (Int32, Int32, CFArray) -> Unmanaged<CFArray>?
  typealias CreateWithRemoteToken = @convention(c) (CFData) -> Unmanaged<AXUIElement>?

  let mainConnection: MainConnection?
  let copySpacesForWindows: CopySpacesForWindows?
  let createWithRemoteToken: CreateWithRemoteToken?
}

let spaceCalls: SpaceCalls = {
  let skyLight = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY)
  let anywhere = UnsafeMutableRawPointer(bitPattern: -2)
  return SpaceCalls(
    mainConnection: dlsym(skyLight, "SLSMainConnectionID")
      .map { unsafeBitCast($0, to: SpaceCalls.MainConnection.self) },
    copySpacesForWindows: dlsym(skyLight, "SLSCopySpacesForWindows")
      .map { unsafeBitCast($0, to: SpaceCalls.CopySpacesForWindows.self) },
    createWithRemoteToken: dlsym(anywhere, "_AXUIElementCreateWithRemoteToken")
      .map { unsafeBitCast($0, to: SpaceCalls.CreateWithRemoteToken.self) })
}()

// The window server's ordinary (layer 0) windows for an app, and whether each
// is on the desktop being shown.
func serverWindows(pid: pid_t) -> [(id: CGWindowID, onScreen: Bool)] {
  guard
    let list = CGWindowListCopyWindowInfo([.optionAll, .excludeDesktopElements], kCGNullWindowID)
      as? [[String: Any]]
  else { return [] }
  return list.compactMap { entry in
    guard (entry[kCGWindowOwnerPID as String] as? Int).map({ pid_t($0) }) == pid,
      (entry[kCGWindowLayer as String] as? Int) == 0,
      let number = entry[kCGWindowNumber as String] as? Int
    else { return nil }
    return (CGWindowID(number), (entry[kCGWindowIsOnscreen as String] as? Bool) ?? false)
  }
}

// Apps keep closed windows around; those belong to no desktop. Without the
// lookup every candidate is kept and simply fails to resolve.
func inSomeSpace(_ ids: [CGWindowID]) -> [CGWindowID] {
  guard let connection = spaceCalls.mainConnection, let copy = spaceCalls.copySpacesForWindows else {
    return ids
  }
  let all: Int32 = 0x7
  return ids.filter { id in
    let spaces = copy(connection(), all, [NSNumber(value: id)] as CFArray)?.takeRetainedValue() as? [NSNumber]
    return spaces?.isEmpty == false
  }
}

func axWindowId(_ window: AXUIElement) -> CGWindowID? {
  guard let axGetWindow else { return nil }
  var id = CGWindowID(0)
  return axGetWindow(window, &id) == .success && id != 0 ? id : nil
}

// Rebuilds accessibility windows from the ids an app numbers its elements
// with (the route AltTab takes). Windows are among the first elements an app
// hands out, so a bounded scan finds them; the time limit covers a slow app.
func remoteWindows(pid: pid_t, wanted: Set<CGWindowID>) -> [CGWindowID: AXUIElement] {
  guard let create = spaceCalls.createWithRemoteToken, !wanted.isEmpty else { return [:] }
  let deadline = CFAbsoluteTimeGetCurrent() + 0.5
  var found: [CGWindowID: AXUIElement] = [:]
  for elementId in UInt64(0)..<20_000 where CFAbsoluteTimeGetCurrent() < deadline {
    // The pid, a zero word, the "coco" tag, then the element id.
    var token = Data()
    withUnsafeBytes(of: pid.littleEndian) { token.append(contentsOf: $0) }
    withUnsafeBytes(of: Int32(0)) { token.append(contentsOf: $0) }
    withUnsafeBytes(of: Int32(0x636F_636F).littleEndian) { token.append(contentsOf: $0) }
    withUnsafeBytes(of: elementId.littleEndian) { token.append(contentsOf: $0) }
    guard let element = create(token as CFData)?.takeRetainedValue() else { continue }
    var role: CFTypeRef?
    let status = AXUIElementCopyAttributeValue(element, kAXRoleAttribute as CFString, &role)
    // An app that stopped answering would cost the timeout for every id left.
    if status == .cannotComplete { break }
    guard status == .success, role as? String == (kAXWindowRole as String),
      let id = axWindowId(element), wanted.contains(id)
    else { continue }
    found[id] = element
    if found.count == wanted.count { break }
  }
  return found
}

// What the scan found, and what it didn't: a miss is not retried for a while,
// since each retry costs the full scan.
struct OtherSpaceLookups {
  var elements: [CGWindowID: AXUIElement] = [:]
  var misses: [CGWindowID: Date] = [:]
}

var otherSpaceLookups: [pid_t: OtherSpaceLookups] = [:]

func otherSpaceWindows(_ app: NSRunningApplication, root: AXUIElement, listed: [AXUIElement])
  -> [AXUIElement]
{
  let pid = app.processIdentifier
  // Without a way from a window to its id there is nothing to match against.
  guard axGetWindow != nil else { return [] }
  let server = serverWindows(pid: pid)
  let known = Set(listed.compactMap(axWindowId))
  let candidates = inSomeSpace(server.filter { !$0.onScreen && !known.contains($0.id) }.map(\.id))
  guard !candidates.isEmpty else { return [] }

  var lookups = otherSpaceLookups[pid] ?? OtherSpaceLookups()
  let live = Set(server.map(\.id))
  lookups.elements = lookups.elements.filter { live.contains($0.key) && axWindowId($0.value) == $0.key }
  lookups.misses = lookups.misses.filter { live.contains($0.key) }
  // The app still answers for its main and focused window on another
  // desktop, which the scan misses until something has read that window once.
  for attribute in [kAXMainWindowAttribute, kAXFocusedWindowAttribute] {
    // swiftlint:disable force_cast
    if let window = axValue(root, attribute).map({ $0 as! AXUIElement }),
      let id = axWindowId(window), candidates.contains(id)
    {
      lookups.elements[id] = window
    }
  }
  let wanted = Set(
    candidates.filter { id in
      lookups.elements[id] == nil
        && (lookups.misses[id].map { Date().timeIntervalSince($0) >= 10 } ?? true)
    })
  let found = remoteWindows(pid: pid, wanted: wanted)
  for id in wanted {
    if let element = found[id] { lookups.elements[id] = element } else { lookups.misses[id] = Date() }
  }
  otherSpaceLookups[pid] = lookups
  return candidates.compactMap { lookups.elements[$0] }
}

// Every window of an app: the ones it lists, then any on another desktop.
func appWindows(_ app: NSRunningApplication) -> [AXUIElement] {
  let root = appElement(app)
  let listed = (axValue(root, kAXWindowsAttribute) as? [AXUIElement]) ?? []
  return listed + otherSpaceWindows(app, root: root, listed: listed)
}

// Where a window is, for the cases that decide how it can be operated.
// Returns nil for a window on the desktop being shown.
func offScreenReason(_ app: NSRunningApplication, _ window: AXUIElement, id: CGWindowID?) -> String? {
  if (axValue(window, kAXMinimizedAttribute) as? Bool) == true { return "minimized" }
  if app.isHidden { return "hidden" }
  guard let id else { return nil }
  let server = serverWindows(pid: app.processIdentifier)
  if let entry = server.first(where: { $0.id == id }), !entry.onScreen { return "otherDesktop" }
  return nil
}

func resolveWindow(_ app: NSRunningApplication, _ params: Params) throws -> AXUIElement {
  let windows = appWindows(app)
  if let index = params.int("window") {
    guard windows.indices.contains(index) else {
      throw Fail(code: "window_not_found", message: "No window \(index). This app has \(windows.count).")
    }
    return windows[index]
  }
  let root = appElement(app)
  // swiftlint:disable force_cast
  if let focused = axValue(root, kAXFocusedWindowAttribute) { return focused as! AXUIElement }
  if let main = axValue(root, kAXMainWindowAttribute) { return main as! AXUIElement }
  if let first = windows.first { return first }
  throw Fail(
    code: "window_not_found",
    message: "\(app.localizedName ?? "That app") has no open window. It may need opening one first.")
}

// The window server's id for an accessibility window. Asked directly where
// the system lets us; otherwise matched by owner and frame, the only public
// way to get from one to the other.
typealias AXGetWindow = @convention(c) (AXUIElement, UnsafeMutablePointer<CGWindowID>) -> AXError
let axGetWindow: AXGetWindow? = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "_AXUIElementGetWindow")
  .map { unsafeBitCast($0, to: AXGetWindow.self) }

func windowId(of window: AXUIElement, pid: pid_t, frame: CGRect) -> CGWindowID? {
  if let id = axWindowId(window) { return id }
  guard
    let list = CGWindowListCopyWindowInfo([.excludeDesktopElements], kCGNullWindowID)
      as? [[String: Any]]
  else { return nil }
  for entry in list {
    guard (entry[kCGWindowOwnerPID as String] as? Int).map({ pid_t($0) }) == pid,
      (entry[kCGWindowLayer as String] as? Int) == 0,
      let bounds = entry[kCGWindowBounds as String] as? [String: Any],
      let rect = CGRect(dictionaryRepresentation: bounds as CFDictionary)
    else { continue }
    if abs(rect.minX - frame.minX) < 3, abs(rect.minY - frame.minY) < 3,
      abs(rect.width - frame.width) < 3, abs(rect.height - frame.height) < 3
    {
      return (entry[kCGWindowNumber as String] as? Int).map { CGWindowID($0) }
    }
  }
  return nil
}

// MARK: - Snapshot

// An accessibility element as a dictionary key: two references to the same
// control compare equal, which is what lets a control keep its number from
// one read of a window to the next.
struct ElementKey: Hashable {
  let element: AXUIElement
  static func == (a: ElementKey, b: ElementKey) -> Bool { CFEqual(a.element, b.element) }
  func hash(into hasher: inout Hasher) { hasher.combine(CFHash(element)) }
}

struct Entry {
  let index: Int
  let indent: Int
  // The line without its number or indentation.
  let text: String
  var line: String { String(repeating: "\t", count: indent) + "\(index) \(text)" }
}

// What the last read of an app's window found. A control keeps its number
// for as long as it exists, so an action can report only what changed and
// the agent can keep using the numbers it already has.
final class Snapshot {
  var window: AXUIElement
  var windowFrame: CGRect
  var windowId: CGWindowID?
  var elements: [Int: AXUIElement] = [:]
  var numbers: [ElementKey: Int] = [:]
  var entries: [Entry] = []
  var nextNumber = 0
  var truncated = false
  // Screenshot pixels per window point, for turning a pixel the agent picked
  // back into a place on screen.
  var scale: CGFloat = 1
  var maxNodes = 600
  init(window: AXUIElement, frame: CGRect) {
    self.window = window
    self.windowFrame = frame
  }
}

var snapshots: [pid_t: Snapshot] = [:]

// Containers that say nothing by themselves: their children are shown in
// their place, which keeps the tree to what a person would point at.
let silentRoles: Set<String> = [
  "AXGroup", "AXUnknown", "AXSplitGroup", "AXLayoutArea", "AXLayoutItem", "AXScrollArea",
  "AXGenericElement", "AXSplitter", "AXGrowArea", "AXMatte", "AXRuler",
]

let snapshotAttributes: [String] = [
  kAXRoleAttribute, kAXSubroleAttribute, kAXTitleAttribute, kAXDescriptionAttribute,
  kAXValueAttribute, kAXEnabledAttribute, kAXFocusedAttribute, kAXPlaceholderValueAttribute,
  kAXChildrenAttribute,
]

func clip(_ text: String, _ limit: Int) -> String {
  let flat = text.replacingOccurrences(of: "\n", with: " ").trimmingCharacters(in: .whitespaces)
  return flat.count > limit ? String(flat.prefix(limit)) + "…" : flat
}

struct TreeWalk {
  var found: [(element: AXUIElement, indent: Int, text: String)] = []
  var truncated = false
  let maxNodes: Int
  let maxDepth = 60

  mutating func visit(_ element: AXUIElement, depth: Int, indent: Int) {
    if found.count >= maxNodes {
      truncated = true
      return
    }
    var raw: CFArray?
    AXUIElementCopyMultipleAttributeValues(
      element, snapshotAttributes as CFArray, AXCopyMultipleAttributeOptions(), &raw)
    let values = (raw as? [AnyObject]) ?? []
    func value(_ index: Int) -> AnyObject? {
      guard values.indices.contains(index) else { return nil }
      let item = values[index]
      // A missing attribute comes back as an AXValue holding the error.
      if CFGetTypeID(item) == AXValueGetTypeID() { return nil }
      return item is NSNull ? nil : item
    }
    func text(_ index: Int) -> String? {
      guard let item = value(index) else { return nil }
      if let string = item as? String { return string.isEmpty ? nil : string }
      if let number = item as? NSNumber { return number.stringValue }
      return nil
    }

    let role = text(0) ?? "AXUnknown"
    let subrole = text(1)
    let title = text(2)
    let description = text(3)
    let secure = subrole == "AXSecureTextField"
    let shown = secure ? "[redacted]" : text(4)
    let placeholder = text(7)
    let children = (value(8) as? [AXUIElement]) ?? []
    let silent = silentRoles.contains(role) && title == nil && description == nil

    var childIndent = indent
    if !silent {
      var line = role.hasPrefix("AX") ? String(role.dropFirst(2)) : role
      var traits: [String] = []
      if let enabled = value(5) as? Bool, !enabled { traits.append("disabled") }
      if let focused = value(6) as? Bool, focused { traits.append("focused") }
      if secure { traits.append("secure") }
      if !traits.isEmpty { line += " (\(traits.joined(separator: ", ")))" }
      if let title { line += " \"\(clip(title, 120))\"" }
      if let description, description != title { line += " — \(clip(description, 120))" }
      if let shown, shown != title { line += " = \(clip(shown, 160))" }
      if let placeholder { line += " [placeholder: \(clip(placeholder, 60))]" }
      found.append((element, indent, line))
      childIndent += 1
    }
    if depth >= maxDepth { return }
    for child in children {
      visit(child, depth: depth + 1, indent: childIndent)
      if truncated { return }
    }
  }
}

// Reads a window into `snapshot`, giving every control the number it had last
// time if it had one, and a number never used before if it didn't.
func readTree(into snapshot: Snapshot, maxNodes: Int) {
  var walk = TreeWalk(maxNodes: maxNodes)
  walk.visit(snapshot.window, depth: 0, indent: 0)
  var numbers: [ElementKey: Int] = [:]
  var elements: [Int: AXUIElement] = [:]
  var entries: [Entry] = []
  for item in walk.found {
    let key = ElementKey(element: item.element)
    let number: Int
    if let kept = snapshot.numbers[key], elements[kept] == nil {
      number = kept
    } else {
      number = snapshot.nextNumber
      snapshot.nextNumber += 1
    }
    numbers[key] = number
    elements[number] = item.element
    entries.append(Entry(index: number, indent: item.indent, text: item.text))
  }
  snapshot.numbers = numbers
  snapshot.elements = elements
  snapshot.entries = entries
  snapshot.truncated = walk.truncated
}

// The snapshot for a window, reused when it is the window read last time so
// its numbers carry over.
func snapshot(for app: NSRunningApplication, window: AXUIElement, frame: CGRect) -> Snapshot {
  if let existing = snapshots[app.processIdentifier], CFEqual(existing.window, window) {
    existing.windowFrame = frame
    existing.windowId = windowId(of: window, pid: app.processIdentifier, frame: frame)
    return existing
  }
  let fresh = Snapshot(window: window, frame: frame)
  fresh.windowId = windowId(of: window, pid: app.processIdentifier, frame: frame)
  snapshots[app.processIdentifier] = fresh
  return fresh
}

func captureWindow(id: CGWindowID, frame: CGRect, to path: String, maxEdge: CGFloat) throws -> CGFloat {
  // One screenshot pixel per window point unless the window is larger than
  // the cap: a pixel the agent picks is then already the point to click.
  let longest = max(frame.width, frame.height)
  let scale = longest > maxEdge ? maxEdge / longest : 1
  let image: CGImage = try awaitSync {
    let content = try await SCShareableContent.excludingDesktopWindows(
      false, onScreenWindowsOnly: false)
    guard let window = content.windows.first(where: { $0.windowID == id }) else {
      throw Fail(code: "screenshot_failed", message: "The window could not be found to capture.")
    }
    let config = SCStreamConfiguration()
    config.width = max(1, Int(frame.width * scale))
    config.height = max(1, Int(frame.height * scale))
    config.showsCursor = false
    config.ignoreShadowsSingleWindow = true
    return try await SCScreenshotManager.captureImage(
      contentFilter: SCContentFilter(desktopIndependentWindow: window), configuration: config)
  }
  guard let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]) else {
    throw Fail(code: "screenshot_failed", message: "The capture could not be encoded.")
  }
  try png.write(to: URL(fileURLWithPath: path))
  return scale
}

func getState(_ params: Params) throws -> [String: Any] {
  try requireAccessibility()
  let app = try resolveApp(params)
  let window = try resolveWindow(app, params)
  guard let frame = axFrame(window) else {
    throw Fail(code: "window_not_found", message: "The window has no size; it may be closing.")
  }
  let snapshot = snapshot(for: app, window: window, frame: frame)
  snapshot.maxNodes = min(max(params.int("maxElements") ?? 600, 50), 1500)
  readTree(into: snapshot, maxNodes: snapshot.maxNodes)

  var lines = snapshot.entries.map(\.line)
  if let query = params.string("query")?.lowercased() {
    lines = lines.filter { $0.lowercased().contains(query) }
  }
  let offScreen = offScreenReason(app, window, id: snapshot.windowId)
  var windowInfo: [String: Any] = [
    "title": axString(window, kAXTitleAttribute) ?? "",
    "width": Int(frame.width),
    "height": Int(frame.height),
    "minimized": offScreen == "minimized",
  ]
  if let offScreen {
    windowInfo["offScreen"] = offScreen
    windowInfo["note"] =
      "This window is not on the desktop being shown. Its elements can still be read, clicked by number and set; pointing at coordinates, scrolling, dragging and typing need foreground:true, which switches the user to it."
  }
  var result: [String: Any] = [
    "app": describe(app),
    "window": windowInfo,
    "windowCount": appWindows(app).count,
    "elementCount": snapshot.entries.count,
    "truncated": snapshot.truncated,
    "tree": lines.joined(separator: "\n"),
  ]

  if let path = params.string("screenshotPath") {
    if !CGPreflightScreenCaptureAccess() {
      result["screenshotNote"] =
        "No screenshot: Screen Recording permission has not been granted (Settings > Permissions). The tree above is complete without it."
    } else if let id = snapshot.windowId {
      do {
        let scale = try captureWindow(
          id: id, frame: frame, to: path, maxEdge: CGFloat(params.double("maxEdge") ?? 1568))
        snapshot.scale = scale
        result["screenshot"] = ["path": path, "scale": Double(scale)]
      } catch let fail as Fail {
        result["screenshotNote"] = "No screenshot: \(fail.message)"
      } catch {
        result["screenshotNote"] = "No screenshot: \(error.localizedDescription)"
      }
    } else {
      result["screenshotNote"] = "No screenshot: the window is not on screen (minimized or on another desktop)."
    }
    if offScreen != nil, result["screenshot"] != nil {
      result["screenshotNote"] =
        "The window is not on the desktop being shown, so this picture may be out of date. The tree is current."
    }
  }
  return result
}

// MARK: - Private system calls

// What posting input to a window that isn't in front takes. None of it is in
// the SDK, so each is looked up by name when the helper starts; if the system
// has dropped one, background input is off and actions fall back to bringing
// the window forward.
struct PrivateCalls {
  typealias SetWindowLocation = @convention(c) (CGEvent, CGPoint) -> Void
  typealias PostEventRecordTo =
    @convention(c) (UnsafeMutablePointer<ProcessSerialNumber>, UnsafeMutablePointer<UInt8>) -> Int32
  typealias GetProcessForPID = @convention(c) (pid_t, UnsafeMutablePointer<ProcessSerialNumber>) -> OSStatus

  let setWindowLocation: SetWindowLocation
  let postEventRecordTo: PostEventRecordTo
  let getProcessForPID: GetProcessForPID
}

let privateCalls: PrivateCalls? = {
  let skyLight = dlopen("/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight", RTLD_LAZY)
  let anywhere = UnsafeMutableRawPointer(bitPattern: -2)
  func find(_ name: String) -> UnsafeMutableRawPointer? { dlsym(skyLight, name) ?? dlsym(anywhere, name) }
  guard let location = find("CGEventSetWindowLocation"),
    let record = find("SLPSPostEventRecordTo"),
    let process = find("GetProcessForPID")
  else { return nil }
  return PrivateCalls(
    setWindowLocation: unsafeBitCast(location, to: PrivateCalls.SetWindowLocation.self),
    postEventRecordTo: unsafeBitCast(record, to: PrivateCalls.PostEventRecordTo.self),
    getProcessForPID: unsafeBitCast(process, to: PrivateCalls.GetProcessForPID.self))
}()

// MARK: - Acting

struct Target {
  let app: NSRunningApplication
  let snapshot: Snapshot
  let element: AXUIElement?
  // Where to aim a pointer event, in screen points.
  let point: CGPoint?
  var pid: pid_t { app.processIdentifier }
}

func resolveTarget(_ params: Params, elementKey: String = "element", xKey: String = "x", yKey: String = "y")
  throws -> Target
{
  try requireAccessibility()
  let app = try resolveApp(params)
  guard let snapshot = snapshots[app.processIdentifier] else {
    throw Fail(
      code: "no_state",
      message: "Call computer_get_state for this app first: element numbers and coordinates come from it.")
  }
  // The window may have moved since the read.
  if let frame = axFrame(snapshot.window) { snapshot.windowFrame = frame }
  if let index = params.int(elementKey) {
    guard let element = snapshot.elements[index] else {
      throw Fail(
        code: "stale_element",
        message: "No element \(index) in this window any more. Use a number from the latest changes, or call computer_get_state.")
    }
    let frame = axFrame(element)
    return Target(
      app: app, snapshot: snapshot, element: element,
      point: frame.map { CGPoint(x: $0.midX, y: $0.midY) })
  }
  if let x = params.double(xKey), let y = params.double(yKey) {
    let origin = snapshot.windowFrame.origin
    return Target(
      app: app, snapshot: snapshot, element: nil,
      point: CGPoint(
        x: origin.x + CGFloat(x) / snapshot.scale, y: origin.y + CGFloat(y) / snapshot.scale))
  }
  return Target(app: app, snapshot: snapshot, element: nil, point: nil)
}

// Whether this action has to bring the window to the front: because the
// caller asked, or because the background route isn't there to take.
func needsForeground(_ params: Params, _ target: Target) -> Bool {
  params.bool("foreground") || privateCalls == nil || target.snapshot.windowId == nil
}

// Posted input only reaches a window on the desktop being shown.
func requireOnScreen(_ target: Target) throws {
  guard let reason = offScreenReason(target.app, target.snapshot.window, id: target.snapshot.windowId)
  else { return }
  let place =
    reason == "minimized"
    ? "is minimized" : reason == "hidden" ? "belongs to a hidden app" : "is on another desktop"
  throw Fail(
    code: reason == "minimized" ? "window_minimized" : "window_off_screen",
    message: "The window \(place), so input can't be sent to it in the background. Use an element's own action (click a numbered button, computer_set_value), or pass foreground:true to bring it to the user's screen.")
}

// MARK: What an action would put in front of the user

// A menu is drawn over the user's window and takes their keyboard, and a
// dialog can pull the whole app forward. Neither can be kept in the
// background, so such an action is refused before anything is sent unless
// the caller asked for the foreground. (Design follows Orca and
// agent-desktop.)
func parentElement(_ element: AXUIElement) -> AXUIElement? {
  guard let parent = axValue(element, kAXParentAttribute),
    CFGetTypeID(parent) == AXUIElementGetTypeID()
  else { return nil }
  // swiftlint:disable force_cast
  return (parent as! AXUIElement)
}

func isInWebArea(_ element: AXUIElement) -> Bool {
  var current: AXUIElement? = element
  for _ in 0..<48 {
    guard let node = current else { return false }
    let role = axString(node, kAXRoleAttribute)
    if role == "AXWebArea" { return true }
    if role == (kAXWindowRole as String) { return false }
    current = parentElement(node)
  }
  return false
}

func endsInEllipsis(_ label: String?) -> Bool {
  guard let trimmed = label?.trimmingCharacters(in: .whitespacesAndNewlines) else { return false }
  return trimmed.hasSuffix("\u{2026}") || trimmed.hasSuffix("...")
}

// The effect of pressing an element, read from it and its parent: a hit on a
// pop-up's label lands one level below the pop-up.
func pressEffect(_ element: AXUIElement) -> String? {
  var current: AXUIElement? = element
  for _ in 0..<2 {
    guard let node = current else { break }
    let role = axString(node, kAXRoleAttribute)
    if role == "AXPopUpButton" || role == "AXMenuButton" { return "menu" }
    // A combobox in a web page is a text input whose suggestions the page
    // draws itself.
    if role == "AXComboBox", !isInWebArea(node) { return "menu" }
    // Only buttons, so a truncated "Loading..." text or a "Read more..." link
    // still clicks. A predictor, not a proof: nothing in accessibility says
    // "this opens a dialog".
    if role == (kAXButtonRole as String),
      endsInEllipsis(axString(node, kAXTitleAttribute)) || endsInEllipsis(axString(node, kAXDescriptionAttribute))
    {
      return "dialog"
    }
    current = parentElement(node)
  }
  return nil
}

func requireNoForegroundEffect(_ params: Params, _ target: Target, button: String) throws {
  if params.bool("foreground") { return }
  let effect: String? =
    button == "right"
    ? "menu"
    : (target.element ?? target.point.flatMap { elementAt($0, in: target.app) }).flatMap(pressEffect)
  guard let effect else { return }
  throw Fail(
    code: "needs_foreground",
    message: effect == "menu"
      ? "This would open a menu, which can't stay in the background: it is drawn over the user's window and takes their keyboard. Nothing was sent. If the value can be set directly use computer_set_value; otherwise repeat this with foreground:true and pick the menu item the same way."
      : "This button opens a dialog or sheet (its label ends in \"…\"), which can bring the app in front of the user. Nothing was sent. Repeat it with foreground:true if the task needs it.")
}

// MARK: Background input

// Down/up pacing: the window server can drop an up that follows its down too
// closely.
let pressPause: UInt32 = 28_000
// The event field that names the window a pid-posted mouse event is for.
let windowNumberField = CGEventField(rawValue: 51)!

func stamp(_ event: CGEvent, _ target: Target, at point: CGPoint) {
  guard let calls = privateCalls, let id = target.snapshot.windowId else { return }
  let frame = target.snapshot.windowFrame
  event.location = point
  event.setIntegerValueField(windowNumberField, value: Int64(id))
  calls.setWindowLocation(event, CGPoint(x: point.x - frame.minX, y: point.y - frame.minY))
}

func backgroundMouse(
  _ type: CGEventType, _ target: Target, at point: CGPoint, button: CGMouseButton, clicks: Int64 = 1
) {
  guard
    let event = CGEvent(
      mouseEventSource: nil, mouseType: type, mouseCursorPosition: point, mouseButton: button)
  else { return }
  event.setIntegerValueField(.mouseEventClickState, value: clicks)
  stamp(event, target, at: point)
  event.postToPid(target.pid)
}

// The record that makes a window key to its own app without raising it or
// activating the app: 0x0d at 0x08, the window id at 0x3c, 1 = focus and
// 2 = defocus at 0x8a. The same one window managers use for focus-follows-mouse.
func focusRecord(_ id: CGWindowID, focus: Bool) -> [UInt8] {
  var record = [UInt8](repeating: 0, count: 0xF8)
  record[0x04] = 0xF8
  record[0x08] = 0x0D
  withUnsafeBytes(of: id.littleEndian) { for (i, byte) in $0.enumerated() { record[0x3C + i] = byte } }
  record[0x8A] = focus ? 0x01 : 0x02
  return record
}

func makeKeyRecord(_ id: CGWindowID, kind: UInt8) -> [UInt8] {
  var record = [UInt8](repeating: 0, count: 0xF8)
  record[0x04] = 0xF8
  record[0x08] = kind
  record[0x3A] = 0x10
  withUnsafeBytes(of: id.littleEndian) { for (i, byte) in $0.enumerated() { record[0x3C + i] = byte } }
  for index in 0x20..<0x30 { record[index] = 0xFF }
  return record
}

// Runs `body` while the target window believes it is key, then lets it go.
// Keys only reach a window that is key; this gives it that for a moment
// without the user's own key window, or the frontmost app, changing.
func withKeyWindow(_ target: Target, _ body: () -> Void) throws {
  guard let calls = privateCalls, let id = target.snapshot.windowId else {
    throw Fail(code: "background_unavailable", message: "Background input is not available on this system.")
  }
  if target.app.isActive {
    // Already the user's app: make sure it is this window that has the keys.
    let root = appElement(target.app)
    if let focused = axValue(root, kAXFocusedWindowAttribute), !CFEqual(focused, target.snapshot.window) {
      AXUIElementPerformAction(target.snapshot.window, kAXRaiseAction as CFString)
      usleep(120_000)
    }
    body()
    return
  }
  var psn = ProcessSerialNumber()
  guard calls.getProcessForPID(target.pid, &psn) == noErr else {
    throw Fail(code: "background_unavailable", message: "The app's process could not be addressed.")
  }
  func post(_ record: [UInt8]) {
    var bytes = record
    var process = psn
    _ = calls.postEventRecordTo(&process, &bytes)
  }
  post(focusRecord(id, focus: true))
  usleep(20_000)
  post(makeKeyRecord(id, kind: 0x01))
  post(makeKeyRecord(id, kind: 0x02))
  usleep(50_000)
  body()
  // Focus records and input travel different paths; let the input land first.
  usleep(60_000)
  post(focusRecord(id, focus: false))
}

// Web content drawn by WebKit (Safari, most in-app web views) ignores a click
// into a window that isn't key; Chromium's doesn't.
func isWebKitContent(_ element: AXUIElement) -> Bool {
  var current: AXUIElement? = element
  for _ in 0..<48 {
    guard let node = current else { return false }
    let role = axString(node, kAXRoleAttribute)
    if role == "AXWebArea" {
      var names: CFArray?
      AXUIElementCopyAttributeNames(node, &names)
      return !((names as? [String]) ?? []).contains("ChromeAXNodeId")
    }
    if role == (kAXWindowRole as String) { return false }
    // swiftlint:disable force_cast
    current = axValue(node, kAXParentAttribute).map { $0 as! AXUIElement }
  }
  return false
}

func elementAt(_ point: CGPoint, in app: NSRunningApplication) -> AXUIElement? {
  var found: AXUIElement?
  AXUIElementCopyElementAtPosition(appElement(app), Float(point.x), Float(point.y), &found)
  return found
}

// MARK: Foreground input

// Ordinary input goes to whatever is in front, so the target has to be.
func bringForward(_ target: Target) {
  if (axValue(target.snapshot.window, kAXMinimizedAttribute) as? Bool) == true {
    AXUIElementSetAttributeValue(target.snapshot.window, kAXMinimizedAttribute as CFString, kCFBooleanFalse)
  }
  if !target.app.isActive { target.app.activate(options: []) }
  AXUIElementPerformAction(target.snapshot.window, kAXRaiseAction as CFString)
  AXUIElementSetAttributeValue(target.snapshot.window, kAXMainAttribute as CFString, kCFBooleanTrue)
  usleep(250_000)
  if let frame = axFrame(target.snapshot.window) { target.snapshot.windowFrame = frame }
}

func post(_ event: CGEvent?) {
  event?.post(tap: .cghidEventTap)
  usleep(12_000)
}

func mouse(_ type: CGEventType, _ point: CGPoint, _ button: CGMouseButton, clicks: Int64 = 1) {
  let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: point, mouseButton: button)
  event?.setIntegerValueField(.mouseEventClickState, value: clicks)
  post(event)
}

// MARK: What changed

func ranges(_ sorted: [Int]) -> String {
  var parts: [String] = []
  var start = sorted.first ?? 0
  var previous = start
  for value in sorted.dropFirst() {
    if value == previous + 1 {
      previous = value
      continue
    }
    parts.append(start == previous ? "\(start)" : "\(start)-\(previous)")
    start = value
    previous = value
  }
  if !sorted.isEmpty { parts.append(start == previous ? "\(start)" : "\(start)-\(previous)") }
  return parts.joined(separator: ", ")
}

// Re-reads the window and says what is different from `before`: lines that
// changed (~), controls that appeared (+) and the numbers of ones that went.
// Unchanged controls keep their numbers and are left out.
func changes(_ target: Target, since before: [Int: String]) -> [String: Any] {
  let snapshot = target.snapshot
  guard let frame = axFrame(snapshot.window) else {
    snapshots[target.pid] = nil
    return [
      "changed": true,
      "changes": "The window closed. Call computer_get_state to see what the app shows now.",
    ]
  }
  snapshot.windowFrame = frame
  readTree(into: snapshot, maxNodes: snapshot.maxNodes)

  var body: [String] = []
  var touched = 0
  for entry in snapshot.entries {
    if let old = before[entry.index] {
      if old != entry.line {
        body.append("~ \(entry.line)")
        touched += 1
      }
    } else {
      body.append("+ \(entry.line)")
      touched += 1
    }
  }
  let present = Set(snapshot.entries.map(\.index))
  let removed = before.keys.filter { !present.contains($0) }.sorted()

  var result: [String: Any] = ["changed": !(body.isEmpty && removed.isEmpty)]
  if body.isEmpty && removed.isEmpty {
    result["changes"] = "No change in the window."
  } else if touched > max(40, snapshot.entries.count / 2) {
    // Rewriting most of the tree line by line is harder to read than the tree.
    result["changes"] = "Most of the window changed. Its full contents:"
    result["tree"] = snapshot.entries.map(\.line).joined(separator: "\n")
  } else {
    if !removed.isEmpty { body.append("- gone: \(ranges(removed))") }
    result["changes"] =
      "~ changed, + new, - gone. Everything else is as it was and keeps its number.\n"
      + body.joined(separator: "\n")
  }
  // A sheet or dialog that opened as its own window is news the tree of the
  // old one can't carry.
  // swiftlint:disable force_cast
  if let focused = axValue(appElement(target.app), kAXFocusedWindowAttribute),
    !CFEqual(focused, snapshot.window)
  {
    let title = axString(focused as! AXUIElement, kAXTitleAttribute) ?? ""
    result["note"] =
      "Another window of this app now has focus\(title.isEmpty ? "" : ": \"\(title)\""). Call computer_get_state to read it."
  }
  return result
}

func linesByNumber(_ snapshot: Snapshot) -> [Int: String] {
  Dictionary(snapshot.entries.map { ($0.index, $0.line) }, uniquingKeysWith: { first, _ in first })
}

// Every action's answer: how it was delivered, and what it changed.
func finish(_ target: Target, via: String, before: [Int: String], extra: [String: Any] = [:])
  -> [String: Any]
{
  // Long enough for the app to react and redraw its accessibility tree.
  usleep(350_000)
  var result = changes(target, since: before)
  result["via"] = via
  for (key, value) in extra { result[key] = value }
  if via != "accessibility", result["changed"] as? Bool == false {
    result["hint"] =
      via == "background"
      ? "Nothing changed. Some apps ignore input while in the background: retry with foreground:true, which brings the window to the front."
      : "Nothing changed. The action may not have landed where intended; check the element or coordinates."
  }
  return result
}

// MARK: Actions

func click(_ params: Params) throws -> [String: Any] {
  let target = try resolveTarget(params)
  let before = linesByNumber(target.snapshot)
  let button = params.string("button") ?? "left"
  let count = max(1, min(params.int("count") ?? 1, 3))
  try requireNoForegroundEffect(params, target, button: button)

  if let element = target.element, count == 1, !params.bool("foreground") {
    let actions = axActions(element)
    let wanted = button == "right" ? kAXShowMenuAction : kAXPressAction
    if button != "middle", actions.contains(wanted),
      AXUIElementPerformAction(element, wanted as CFString) == .success
    {
      return finish(target, via: "accessibility", before: before)
    }
  }
  guard let point = target.point else {
    throw Fail(
      code: "bad_request",
      message: "Give an `element` number, or `x` and `y` from the last screenshot.")
  }
  let (down, up, cgButton): (CGEventType, CGEventType, CGMouseButton) =
    button == "right"
    ? (.rightMouseDown, .rightMouseUp, .right)
    : button == "middle" ? (.otherMouseDown, .otherMouseUp, .center) : (.leftMouseDown, .leftMouseUp, .left)

  if !needsForeground(params, target) {
    try requireOnScreen(target)
    let presses = {
      for press in 1...count {
        backgroundMouse(down, target, at: point, button: cgButton, clicks: Int64(press))
        usleep(pressPause)
        backgroundMouse(up, target, at: point, button: cgButton, clicks: Int64(press))
        usleep(pressPause)
      }
    }
    let hit = target.element ?? elementAt(point, in: target.app)
    if let hit, isWebKitContent(hit) {
      try withKeyWindow(target, presses)
    } else {
      presses()
    }
    return finish(target, via: "background", before: before)
  }

  bringForward(target)
  let aim = target.element.flatMap(axFrame).map { CGPoint(x: $0.midX, y: $0.midY) } ?? point
  mouse(.mouseMoved, aim, cgButton)
  for press in 1...count {
    mouse(down, aim, cgButton, clicks: Int64(press))
    mouse(up, aim, cgButton, clicks: Int64(press))
  }
  return finish(target, via: "foreground", before: before)
}

func drag(_ params: Params) throws -> [String: Any] {
  let from = try resolveTarget(params, elementKey: "fromElement", xKey: "fromX", yKey: "fromY")
  let to = try resolveTarget(params, elementKey: "toElement", xKey: "toX", yKey: "toY")
  guard let start = from.point, let end = to.point else {
    throw Fail(code: "bad_request", message: "Give a start and an end, each as an element number or x and y.")
  }
  let before = linesByNumber(from.snapshot)
  let steps = 12
  func path(_ step: Int) -> CGPoint {
    let t = CGFloat(step) / CGFloat(steps)
    return CGPoint(x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t)
  }
  if !needsForeground(params, from) {
    try requireOnScreen(from)
    // A drag is only tracked by a window that is key.
    try withKeyWindow(from) {
      backgroundMouse(.leftMouseDown, from, at: start, button: .left)
      usleep(pressPause)
      for step in 1...steps {
        backgroundMouse(.leftMouseDragged, from, at: path(step), button: .left)
        usleep(10_000)
      }
      backgroundMouse(.leftMouseUp, from, at: end, button: .left)
    }
    return finish(from, via: "background", before: before)
  }
  bringForward(from)
  mouse(.mouseMoved, start, .left)
  mouse(.leftMouseDown, start, .left)
  for step in 1...steps { mouse(.leftMouseDragged, path(step), .left) }
  mouse(.leftMouseUp, end, .left)
  return finish(from, via: "foreground", before: before)
}

func scroll(_ params: Params) throws -> [String: Any] {
  let target = try resolveTarget(params)
  let before = linesByNumber(target.snapshot)
  let amount = Int32(max(1, min(params.int("amount") ?? 5, 50)))
  var vertical: Int32 = 0
  var horizontal: Int32 = 0
  switch params.string("direction") ?? "down" {
  case "up": vertical = amount
  case "down": vertical = -amount
  case "left": horizontal = amount
  case "right": horizontal = -amount
  default: throw Fail(code: "bad_request", message: "`direction` is up, down, left or right.")
  }
  let frame = target.snapshot.windowFrame
  let point = target.point ?? CGPoint(x: frame.midX, y: frame.midY)
  let wheel = CGEvent(
    scrollWheelEvent2Source: nil, units: .line, wheelCount: 2, wheel1: vertical, wheel2: horizontal,
    wheel3: 0)
  if !needsForeground(params, target) {
    try requireOnScreen(target)
    if let wheel {
      stamp(wheel, target, at: point)
      wheel.postToPid(target.pid)
    }
    return finish(target, via: "background", before: before)
  }
  bringForward(target)
  // An ordinary wheel event lands wherever the pointer is.
  mouse(.mouseMoved, point, .left)
  post(wheel)
  return finish(target, via: "foreground", before: before)
}

// Text as key events carrying the characters themselves, so it types the same
// on any keyboard layout. The string rides the key-down only: sent on both,
// some apps insert it twice.
func textEvents(_ text: String) -> [CGEvent] {
  var events: [CGEvent] = []
  for character in text {
    let units = Array(String(character).utf16)
    if let down = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: true) {
      down.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
      events.append(down)
    }
    if let up = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: false) { events.append(up) }
  }
  return events
}

func deliverKeys(_ events: [CGEvent], _ params: Params, _ target: Target) throws -> String {
  if !needsForeground(params, target) {
    try requireOnScreen(target)
    try withKeyWindow(target) {
      for event in events {
        event.postToPid(target.pid)
        usleep(3_000)
      }
    }
    return "background"
  }
  bringForward(target)
  for event in events { post(event) }
  return "foreground"
}

func typeText(_ params: Params) throws -> [String: Any] {
  let target = try resolveTarget(params)
  guard let text = params["text"] as? String, !text.isEmpty else {
    throw Fail(code: "bad_request", message: "`text` is required.")
  }
  let before = linesByNumber(target.snapshot)
  if let element = target.element {
    // Focus within the app, which needs neither the pointer nor the front.
    AXUIElementSetAttributeValue(element, kAXFocusedAttribute as CFString, kCFBooleanTrue)
    usleep(80_000)
  }
  let via = try deliverKeys(textEvents(text), params, target)
  return finish(target, via: via, before: before, extra: ["characters": text.count])
}

let keyCodes: [String: CGKeyCode] = [
  "a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9, "b": 11, "q": 12,
  "w": 13, "e": 14, "r": 15, "y": 16, "t": 17, "1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23,
  "=": 24, "9": 25, "7": 26, "-": 27, "8": 28, "0": 29, "]": 30, "o": 31, "u": 32, "[": 33, "i": 34,
  "p": 35, "l": 37, "j": 38, "'": 39, "k": 40, ";": 41, "\\": 42, ",": 43, "/": 44, "n": 45, "m": 46,
  ".": 47, "`": 50,
  "return": 36, "enter": 36, "tab": 48, "space": 49, "backspace": 51, "delete": 51, "escape": 53,
  "esc": 53, "forwarddelete": 117, "home": 115, "end": 119, "pageup": 116, "pagedown": 121,
  "left": 123, "right": 124, "down": 125, "up": 126,
  "f1": 122, "f2": 120, "f3": 99, "f4": 118, "f5": 96, "f6": 97, "f7": 98, "f8": 100, "f9": 101,
  "f10": 109, "f11": 103, "f12": 111,
]

// A modifier's own key and the flag it sets on the events that follow.
let modifiers: [String: (code: CGKeyCode, flag: CGEventFlags)] = [
  "cmd": (55, .maskCommand), "command": (55, .maskCommand), "meta": (55, .maskCommand),
  "cmdorctrl": (55, .maskCommand),
  "shift": (56, .maskShift),
  "alt": (58, .maskAlternate), "option": (58, .maskAlternate), "opt": (58, .maskAlternate),
  "ctrl": (59, .maskControl), "control": (59, .maskControl),
  "fn": (63, .maskSecondaryFn),
]

func pressKey(_ params: Params) throws -> [String: Any] {
  let target = try resolveTarget(params)
  guard let combo = params.string("key") else {
    throw Fail(code: "bad_request", message: "`key` is required, e.g. \"return\" or \"cmd+shift+p\".")
  }
  var held: [(code: CGKeyCode, flag: CGEventFlags)] = []
  var code: CGKeyCode?
  for part in combo.lowercased().split(separator: "+").map(String.init) {
    if let modifier = modifiers[part] {
      held.append(modifier)
    } else if let key = keyCodes[part] {
      code = key
    } else {
      throw Fail(code: "bad_request", message: "Unknown key \"\(part)\" in \"\(combo)\".")
    }
  }
  guard let key = code else {
    throw Fail(code: "bad_request", message: "\"\(combo)\" names no key, only modifiers.")
  }
  // The modifiers go down and come up as keys of their own, the way a hand
  // does it, and no event carries text: menu shortcuts only match that way.
  var events: [CGEvent] = []
  var flags = CGEventFlags()
  func add(_ code: CGKeyCode, _ down: Bool) {
    guard let event = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: down) else { return }
    event.flags = flags
    events.append(event)
  }
  for modifier in held {
    flags.insert(modifier.flag)
    add(modifier.code, true)
  }
  add(key, true)
  add(key, false)
  for modifier in held.reversed() {
    flags.remove(modifier.flag)
    add(modifier.code, false)
  }
  let before = linesByNumber(target.snapshot)
  let via = try deliverKeys(events, params, target)
  return finish(target, via: via, before: before)
}

func setValue(_ params: Params) throws -> [String: Any] {
  let target = try resolveTarget(params)
  guard let element = target.element else {
    throw Fail(code: "bad_request", message: "`element` is required.")
  }
  guard let value = params["value"] as? String else {
    throw Fail(code: "bad_request", message: "`value` is required.")
  }
  let before = linesByNumber(target.snapshot)
  var settable = DarwinBoolean(false)
  AXUIElementIsAttributeSettable(element, kAXValueAttribute as CFString, &settable)
  guard settable.boolValue,
    AXUIElementSetAttributeValue(element, kAXValueAttribute as CFString, value as CFString) == .success
  else {
    throw Fail(
      code: "not_settable",
      message: "That element's value can't be set directly. Use computer_type with its number instead.")
  }
  // Some fields accept the call and keep their old text; say so rather than
  // report a change that didn't happen.
  let secure = axString(element, kAXSubroleAttribute) == "AXSecureTextField"
  var extra: [String: Any] = [:]
  if !secure { extra["verified"] = axString(element, kAXValueAttribute) == value }
  return finish(target, via: "accessibility", before: before, extra: extra)
}

// Waits for some text to show up in the window, instead of the agent
// sleeping and re-reading on a guess.
func waitFor(_ params: Params) throws -> [String: Any] {
  let target = try resolveTarget(params)
  guard let wanted = params.string("text")?.lowercased() else {
    throw Fail(code: "bad_request", message: "`text` is required: what to wait for in the window.")
  }
  let before = linesByNumber(target.snapshot)
  let timeout = Double(max(500, min(params.int("timeoutMs") ?? 10_000, 60_000))) / 1000
  let deadline = Date().addingTimeInterval(timeout)
  while true {
    guard axFrame(target.snapshot.window) != nil else { break }
    readTree(into: target.snapshot, maxNodes: target.snapshot.maxNodes)
    if target.snapshot.entries.contains(where: { $0.text.lowercased().contains(wanted) }) {
      var result = changes(target, since: before)
      result["found"] = true
      return result
    }
    if Date() >= deadline { break }
    usleep(400_000)
  }
  var result = changes(target, since: before)
  result["found"] = false
  return result
}

// MARK: - Apps

func listApps() -> [String: Any] {
  let apps = NSWorkspace.shared.runningApplications
    .filter { $0.activationPolicy == .regular }
    .map(describe)
  return ["apps": apps]
}

func openApp(_ params: Params) throws -> [String: Any] {
  guard let wanted = params.string("app") else {
    throw Fail(code: "bad_request", message: "`app` is required: a bundle id or an app name.")
  }
  if blockedBundleIds.contains(wanted) {
    throw Fail(code: "app_blocked", message: "That app holds passwords and is never opened or operated.")
  }
  let workspace = NSWorkspace.shared
  var url = workspace.urlForApplication(withBundleIdentifier: wanted)
  if url == nil {
    let name = wanted.hasSuffix(".app") ? wanted : "\(wanted).app"
    let folders = ["/Applications", "/System/Applications", "/System/Applications/Utilities",
      NSHomeDirectory() + "/Applications"]
    url = folders.map { URL(fileURLWithPath: $0).appendingPathComponent(name) }
      .first { FileManager.default.fileExists(atPath: $0.path) }
  }
  guard let appUrl = url else {
    throw Fail(code: "app_not_found", message: "No installed app matches \"\(wanted)\".")
  }
  if let bundleId = Bundle(url: appUrl)?.bundleIdentifier, blockedBundleIds.contains(bundleId) {
    throw Fail(code: "app_blocked", message: "That app holds passwords and is never opened or operated.")
  }
  let config = NSWorkspace.OpenConfiguration()
  // Opened behind what the user is doing; it comes forward only if an action
  // needs it to.
  config.activates = params.bool("activate")
  let done = DispatchSemaphore(value: 0)
  var opened: NSRunningApplication?
  var failure: Error?
  workspace.openApplication(at: appUrl, configuration: config) { app, error in
    opened = app
    failure = error
    done.signal()
  }
  done.wait()
  guard let app = opened else {
    throw Fail(code: "open_failed", message: failure?.localizedDescription ?? "The app did not open.")
  }
  return ["app": describe(app)]
}

func status() -> [String: Any] {
  [
    "accessibility": AXIsProcessTrusted(),
    "screenRecording": CGPreflightScreenCaptureAccess(),
    "screenLocked": screenLocked(),
    "backgroundInput": privateCalls != nil,
  ]
}

// MARK: - Loop

func handle(_ method: String, _ params: Params) throws -> [String: Any] {
  switch method {
  case "status": return status()
  case "list_apps": return listApps()
  case "open_app": return try openApp(params)
  case "get_state": return try getState(params)
  case "click": return try click(params)
  case "drag": return try drag(params)
  case "scroll": return try scroll(params)
  case "type": return try typeText(params)
  case "key": return try pressKey(params)
  case "set_value": return try setValue(params)
  case "wait": return try waitFor(params)
  default: throw Fail(code: "bad_request", message: "Unknown method \(method).")
  }
}

// One request at a time, off the main thread: the main thread stays free for
// the window server, which screen capture needs.
Thread.detachNewThread {
  while let line = readLine(strippingNewline: true) {
    guard let data = line.data(using: .utf8),
      let request = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      let id = request["id"], let method = request["method"] as? String
    else { continue }
    do {
      send(["id": id, "ok": true, "result": try handle(method, (request["params"] as? Params) ?? [:])])
    } catch let fail as Fail {
      send(["id": id, "ok": false, "error": ["code": fail.code, "message": fail.message]])
    } catch {
      send(["id": id, "ok": false, "error": ["code": "internal", "message": error.localizedDescription]])
    }
  }
  // stdin closed: the app is gone, so is the reason to exist.
  exit(0)
}

RunLoop.main.run()
