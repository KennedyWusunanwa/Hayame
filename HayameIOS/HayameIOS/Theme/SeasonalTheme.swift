import SwiftUI
import UIKit

// MARK: - Seasonal themes
//
// Now and then the app dresses up for a season: Christmas first, more to
// follow. Nothing here is on by default. The website's admin decides which
// theme is live and for how long, and the app asks for that list at
// `GET /api/mobile/theme`:
//
//     { "data": { "server_time": ISO, "themes": [ { "key": "christmas",
//       "name": "Christmas", "greeting": "Merry Christmas", "message": "...",
//       "starts_at": ISO or null, "ends_at": ISO or null } ] } }
//
// The list holds every theme that is on now or scheduled for later. A theme
// is active from `starts_at` (or at once when it is null) until `ends_at`
// (or until it is taken off the list when that is null).
//
// `SeasonalThemeStore` keeps the list on the device, so the splash of the
// next launch can dress up before any network call, and works out which
// theme is active right now. `SeasonalDecor.swift` draws it.
//
// Adding a theme: one entry in `SeasonalThemeStyle.catalog` (key, palette,
// particles, ornaments, wording). A key the app does not know is ignored, so
// older builds simply stay plain.

/// A theme as the server lists it.
struct SeasonalThemeInfo: Codable, Equatable {
    var key: String
    var name: String
    var greeting: String
    var message: String
    var startsAt: Date?
    var endsAt: Date?

    func isActive(at now: Date) -> Bool {
        if let startsAt, now < startsAt { return false }
        if let endsAt, now >= endsAt { return false }
        return true
    }
}

/// The colours a theme decorates with. Brand blue stays the colour of
/// buttons and links whatever the season.
struct SeasonalPalette: Equatable {
    /// Light bulbs, in the order they hang on the string.
    let bulbs: [Color]
    /// Greeting card background.
    let card: Color
    /// Small highlights: stars, the greeting card's close button.
    let accent: Color
    /// Berries and other warm touches.
    let berry: Color
    /// Leaves drawn on the card.
    let leaf: Color
    /// Particles over dark backgrounds, and over light ones.
    let particleOnDark: Color
    let particleOnLight: Color
}

/// What the app draws for a theme key.
struct SeasonalThemeStyle: Equatable {
    enum Particles: Equatable {
        case none
        case snow
    }

    enum Ornaments: Equatable {
        case none
        /// A string of lights along the top, snow on the tab bar and a snow
        /// drift on the splash.
        case winterLights
    }

    let key: String
    let name: String
    let palette: SeasonalPalette
    let particles: Particles
    let ornaments: Ornaments
    /// Used when the server sends no wording, and by the debug override.
    let greeting: String
    let message: String

    static let christmas = SeasonalThemeStyle(
        key: "christmas",
        name: "Christmas",
        palette: SeasonalPalette(
            bulbs: [
                Color(seasonalHex: 0xC8102E),
                Color(seasonalHex: 0xF2B632),
                Color(seasonalHex: 0x1F8A5B),
                Color(seasonalHex: 0xFFE9B8)
            ],
            card: Color(UIColor { traits in
                traits.userInterfaceStyle == .dark ? UIColor(seasonalHex: 0x1F8A5B) : UIColor(seasonalHex: 0x0B6E4F)
            }),
            accent: Color(seasonalHex: 0xF2B632),
            berry: Color(seasonalHex: 0xC8102E),
            leaf: Color(seasonalHex: 0x7FD9AE),
            particleOnDark: .white,
            particleOnLight: Color(seasonalHex: 0x9CC4E4).opacity(0.7)
        ),
        particles: .snow,
        ornaments: .winterLights,
        greeting: "Merry Christmas",
        message: "Wishing you a joyful season from all of us at Hayame."
    )

    /// Every theme this build can draw, by key.
    static let catalog: [String: SeasonalThemeStyle] = [
        christmas.key: christmas
    ]
}

/// The theme that is live right now, with the wording to show.
struct ActiveSeasonalTheme: Equatable {
    let info: SeasonalThemeInfo
    let style: SeasonalThemeStyle

    var key: String { style.key }

    var greeting: String {
        let text = info.greeting.trimmingCharacters(in: .whitespacesAndNewlines)
        return text.isEmpty ? style.greeting : text
    }

    var message: String {
        let text = info.message.trimmingCharacters(in: .whitespacesAndNewlines)
        return text.isEmpty ? style.message : text
    }

    /// One greeting card per theme and year: closing it this Christmas does
    /// not hide next year's.
    var seasonID: String {
        let year = Calendar.current.component(.year, from: info.startsAt ?? Date())
        return "\(key)-\(year)"
    }
}

@MainActor
final class SeasonalThemeStore: ObservableObject {
    static let shared = SeasonalThemeStore()

    /// The theme to draw, or nil: nothing live, an unknown key, or the user
    /// switched seasonal decorations off.
    @Published private(set) var active: ActiveSeasonalTheme?
    /// Settings > Appearance > Seasonal decorations. On unless the user says otherwise.
    @Published private(set) var decorationsEnabled: Bool
    /// Greeting cards the user has closed (`ActiveSeasonalTheme.seasonID`).
    @Published private(set) var dismissedGreetings: Set<String>

    private struct Cache: Codable {
        var fetchedAt: Date
        var themes: [SeasonalThemeInfo]
    }

    private var cache: Cache?
    private var baseURL: String?
    private var lastAttempt: Date?
    private var isFetching = false
    private var timer: Timer?
    private var foregroundObserver: NSObjectProtocol?
    /// A theme forced on by a debug launch argument.
    private var overrideStyle: SeasonalThemeStyle?

    private let defaults = UserDefaults.standard
    private let cacheKey = "hayame.seasonal_theme.cache"
    private let enabledKey = "hayame.seasonal_decorations_enabled"
    private let dismissedKey = "hayame.seasonal_theme.dismissed_greetings"

    /// How often the server is asked, at most.
    private static let refreshInterval: TimeInterval = 15 * 60
    /// A theme with no end date is only trusted this long after the last
    /// answer from the server, so a phone that stays offline does not keep
    /// its decorations for ever.
    private static let openEndedTrust: TimeInterval = 7 * 24 * 60 * 60

    private init() {
        decorationsEnabled = defaults.object(forKey: enabledKey) as? Bool ?? true
        dismissedGreetings = Set(defaults.stringArray(forKey: dismissedKey) ?? [])
        if let data = defaults.data(forKey: cacheKey) {
            cache = try? Self.cacheDecoder.decode(Cache.self, from: data)
        }
        #if DEBUG
        // `-HAYAME_THEME christmas` forces a theme, for testing and screenshots.
        let args = ProcessInfo.processInfo.arguments
        if let index = args.firstIndex(of: "-HAYAME_THEME"), args.indices.contains(index + 1) {
            let key = args[index + 1].trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            overrideStyle = SeasonalThemeStyle.catalog[key]
        }
        if args.contains("-HAYAME_THEME_RESET_GREETING") {
            dismissedGreetings = []
            defaults.removeObject(forKey: dismissedKey)
        }
        #endif
        active = resolveActive(at: Date())
    }

    // MARK: Lifecycle

    /// Starts asking the server (now, then on returning to the foreground,
    /// at most every 15 minutes) and re-checking the clock so a scheduled
    /// theme switches on and off at the right moment. Safe to call again.
    func start(baseURL: String) {
        self.baseURL = baseURL
        if foregroundObserver == nil {
            foregroundObserver = NotificationCenter.default.addObserver(
                forName: UIApplication.didBecomeActiveNotification,
                object: nil,
                queue: .main
            ) { [weak self] _ in
                Task { @MainActor in
                    self?.reevaluate()
                    await self?.refreshIfNeeded()
                }
            }
        }
        if timer == nil {
            let timer = Timer(timeInterval: 30, repeats: true) { [weak self] _ in
                Task { @MainActor in self?.reevaluate() }
            }
            timer.tolerance = 5
            RunLoop.main.add(timer, forMode: .common)
            self.timer = timer
        }
        Task { await refreshIfNeeded() }
    }

    func setDecorationsEnabled(_ enabled: Bool) {
        guard decorationsEnabled != enabled else { return }
        decorationsEnabled = enabled
        defaults.set(enabled, forKey: enabledKey)
        reevaluate()
    }

    func isGreetingDismissed(_ theme: ActiveSeasonalTheme) -> Bool {
        dismissedGreetings.contains(theme.seasonID)
    }

    func dismissGreeting(_ theme: ActiveSeasonalTheme) {
        dismissedGreetings.insert(theme.seasonID)
        defaults.set(Array(dismissedGreetings), forKey: dismissedKey)
    }

    // MARK: Working out the active theme

    private func reevaluate() {
        let next = resolveActive(at: Date())
        guard next != active else { return }
        withAnimation(HayameMotion.respecting(.easeInOut(duration: 0.45))) {
            active = next
        }
    }

    private func resolveActive(at now: Date) -> ActiveSeasonalTheme? {
        guard decorationsEnabled else { return nil }
        if let overrideStyle {
            let info = SeasonalThemeInfo(
                key: overrideStyle.key,
                name: overrideStyle.name,
                greeting: overrideStyle.greeting,
                message: overrideStyle.message,
                startsAt: nil,
                endsAt: nil
            )
            return ActiveSeasonalTheme(info: info, style: overrideStyle)
        }
        guard let cache else { return nil }
        let stale = now.timeIntervalSince(cache.fetchedAt) > Self.openEndedTrust
        for theme in cache.themes {
            // Unknown keys are themes a newer build knows how to draw.
            guard let style = SeasonalThemeStyle.catalog[theme.key.lowercased()] else { continue }
            guard theme.isActive(at: now) else { continue }
            if theme.endsAt == nil && stale { continue }
            return ActiveSeasonalTheme(info: theme, style: style)
        }
        return nil
    }

    // MARK: Server

    /// Any failure (the page is not deployed yet, no connection, a bad
    /// answer) leaves the saved list as it is.
    func refreshIfNeeded(force: Bool = false) async {
        guard let baseURL, !isFetching else { return }
        if !force, let lastAttempt, Date().timeIntervalSince(lastAttempt) < Self.refreshInterval { return }
        guard let url = Self.endpoint(baseURL: baseURL) else { return }
        isFetching = true
        lastAttempt = Date()
        defer { isFetching = false }

        var request = URLRequest(url: url)
        request.timeoutInterval = 12
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            guard let http = response as? HTTPURLResponse, http.statusCode == 200 else { return }
            guard let themes = Self.parseThemes(data) else { return }
            let fresh = Cache(fetchedAt: Date(), themes: themes)
            cache = fresh
            if let encoded = try? Self.cacheEncoder.encode(fresh) {
                defaults.set(encoded, forKey: cacheKey)
            }
            reevaluate()
        } catch {
            return
        }
    }

    private static func endpoint(baseURL: String) -> URL? {
        #if DEBUG
        // `-HAYAME_THEME_URL <url>` asks another address, to test against a stand-in server.
        let args = ProcessInfo.processInfo.arguments
        if let index = args.firstIndex(of: "-HAYAME_THEME_URL"), args.indices.contains(index + 1) {
            return URL(string: args[index + 1])
        }
        #endif
        return URL(string: baseURL.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "/api/mobile/theme")
    }

    /// Nil when the answer is not the expected shape. An empty list is a
    /// real answer: no theme is on.
    private static func parseThemes(_ data: Data) -> [SeasonalThemeInfo]? {
        guard
            let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
            let payload = root["data"] as? [String: Any],
            let rows = payload["themes"] as? [[String: Any]]
        else { return nil }
        return rows.compactMap { row in
            guard let key = (row["key"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines), !key.isEmpty else { return nil }
            return SeasonalThemeInfo(
                key: key.lowercased(),
                name: row["name"] as? String ?? "",
                greeting: row["greeting"] as? String ?? "",
                message: row["message"] as? String ?? "",
                startsAt: parseDate(row["starts_at"]),
                endsAt: parseDate(row["ends_at"])
            )
        }
    }

    private static func parseDate(_ value: Any?) -> Date? {
        guard let text = value as? String, !text.isEmpty else { return nil }
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = withFraction.date(from: text) { return date }
        let plain = ISO8601DateFormatter()
        plain.formatOptions = [.withInternetDateTime]
        return plain.date(from: text)
    }

    private static let cacheEncoder: JSONEncoder = {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .secondsSince1970
        return encoder
    }()

    private static let cacheDecoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .secondsSince1970
        return decoder
    }()
}

extension Color {
    init(seasonalHex hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255.0,
            green: Double((hex >> 8) & 0xFF) / 255.0,
            blue: Double(hex & 0xFF) / 255.0
        )
    }
}

extension UIColor {
    convenience init(seasonalHex hex: UInt32) {
        self.init(
            red: CGFloat((hex >> 16) & 0xFF) / 255.0,
            green: CGFloat((hex >> 8) & 0xFF) / 255.0,
            blue: CGFloat(hex & 0xFF) / 255.0,
            alpha: 1
        )
    }
}
