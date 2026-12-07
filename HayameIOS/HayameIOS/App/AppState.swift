import Foundation
import SwiftUI
import UIKit

private let wrongEmailOrPasswordMessage = "Wrong email or password."
private let missingLoginFieldsMessage = "Enter your email and password."

enum ExploreSortOption: String, CaseIterable, Identifiable {
    case recommended = "Recommended"
    case priceLow = "Price: Low to High"
    case priceHigh = "Price: High to Low"
    case topRated = "Top Rated"
    case newest = "Newest"

    var id: String { rawValue }
}

enum ExploreLayoutMode: String, CaseIterable, Identifiable {
    case list
    case grid

    var id: String { rawValue }
}

@MainActor
final class AppState: ObservableObject {
    @Published var isAuthenticated = false
    @Published var isGuestMode = false
    @Published var currentUser = UserProfile.anonymousGuest

    @Published var renterTab: RenterTab = .home
    @Published var hostTab: HostTab = .dashboard
    @Published var appearanceSettingsHighlightToken = 0

    @Published var cars: [Car] = []
    @Published var ownedCars: [Car] = []
    @Published var favoriteCarIDs: Set<String> = []

    @Published var renterBookings: [Booking] = []
    @Published var hostBookings: [Booking] = []
    /// What the host has earned and been paid, and where they are paid (from the server).
    @Published var payoutSummary: PayoutSummaryDTO?

    @Published var hostReviews: [Review] = []
    @Published var listingReviewsByCarID: [String: [Review]] = [:]

    @Published var conversations: [Conversation] = []
    @Published var messagesByConversation: [String: [ChatMessage]] = [:]
    @Published var pendingConversationID: String?
    @Published var pendingConversationParticipantName: String?
    @Published var pendingBookingID: String?
    @Published var pendingCarDeepLinkID: String?

    @Published var exploreSearchText = ""
    @Published var exploreFilters = ExploreFilterState()
    @Published var exploreSortOption: ExploreSortOption = .recommended
    @Published private(set) var exploreLayoutMode: ExploreLayoutMode = .list

    @Published var hostApplication: HostApplication?
    @Published var hostAccessState: HostAccessState = .unknown
    @Published var hostModeEnabled = false
    /// Settings > Home: show current trips above search on Home. On unless switched off.
    @Published var showTripProgress: Bool = (UserDefaults.standard.object(forKey: "hayame.show_trip_progress") as? Bool) ?? true {
        didSet { UserDefaults.standard.set(showTripProgress, forKey: "hayame.show_trip_progress") }
    }
    /// Set when Home's trip progress card is tapped by a host: Bookings opens on Ongoing.
    @Published var hostBookingsOpenOngoing = false
    @Published var hostApplicationStatus: String?
    @Published var publicCarsLoadState: ViewLoadState = .idle
    @Published var bookingsLoadState: ViewLoadState = .idle
    @Published var conversationsLoadState: ViewLoadState = .idle
    @Published var favoritesLoadState: ViewLoadState = .idle
    @Published var referenceData = ReferenceDataCatalog()

    @Published var apiBaseURL: String = AppState.defaultAPIBaseURL()
    @Published var isSyncingRemote = false
    @Published var syncErrorMessage: String?
    @Published var loginErrorAlertMessage: String?
    /// Set when a login failed *only* because the address was never verified.
    /// The login screen promotes the resend button when this is true.
    @Published var loginNeedsEmailVerification = false
    @Published var authInfoMessage: String?
    @Published var signupConfirmationPromptMessage: String?
    @Published var paymentFlowNotice: String?
    @Published var paymentFlowNoticeIsError = false
    /// Checkout the renter started paying for and did not finish (server-held).
    @Published var pendingCheckout: PendingCheckout?
    /// Selections saved on this device before any payment was attempted.
    @Published var checkoutDraft: CheckoutDraft?
    @Published var pendingCheckoutLoadState: ViewLoadState = .idle
    /// The renter's identity check as the server last reported it. Nil means
    /// unknown (signed out, not loaded yet, or an older server); unknown never
    /// blocks a booking here, the server is the real gate.
    @Published private(set) var renterVerification: RenterVerification?
    @Published private(set) var renterVerificationLoadState: ViewLoadState = .idle
    /// Set when something outside the booking flow (a tapped push) asks for the
    /// verification screen; RootView presents it.
    @Published var showRenterVerificationScreen = false
    /// The Terms of Service as the server last sent them. Nil means not loaded
    /// (or an older server without them).
    @Published private(set) var termsDocument: TermsDocument?
    /// True when the server's latest answer says this signed-in user has not
    /// accepted the current terms yet. See `mustAcceptTerms`.
    @Published private(set) var termsAcceptanceRequired = false
    /// Bumped whenever a checkout is paid, so any sheet still showing it can close.
    @Published var lastCompletedCheckoutBookingID: String?
    @Published var notificationPreferences = NotificationPreferences.defaults
    @Published var activeAnnouncement: AppAnnouncement?
    /// Effective appearance: true when the UI should be dark right now.
    @Published var darkModeEnabled = false
    /// What the user chose in Settings: follow the phone, always light, or always dark.
    @Published private(set) var appearanceMode: AppearanceMode = .system
    /// The phone's own setting, tracked while `appearanceMode` is `.system`.
    @Published private(set) var systemPrefersDark = false
    @Published var listingEditorActive = false

    private let api = APIClient.shared
    private let defaults = UserDefaults.standard

    /// Platform fee the server charges on top of the daily rate, as a percent.
    /// Set in the admin; it comes with every car list response and is kept
    /// between launches so the first price preview is already right.
    @Published private(set) var platformFeePercent: Double =
        UserDefaults.standard.object(forKey: "hayame.platform_fee_percent") as? Double ?? 10
    /// The payment processor's percentage of the whole payment. The service
    /// fee is topped up to cover it, the same way the server works it out.
    /// 0 until a server that sends it has been reached.
    @Published private(set) var paymentFeePercent: Double =
        UserDefaults.standard.object(forKey: "hayame.payment_fee_percent") as? Double ?? 0

    private let authTokenKey = "hayame.auth_token"
    private let refreshTokenKey = "hayame.refresh_token"
    private let apiBaseURLKey = "hayame.api_base_url"
    private let cachedUserNameKey = "hayame.cached_user_name"
    private let cachedUserAvatarKey = "hayame.cached_user_avatar"
    private let seenAnnouncementIDsKey = "hayame.seen_announcement_ids"
    private let firstLaunchAtKey = "hayame.first_launch_at"
    private let darkModeKey = "hayame.dark_mode_enabled"
    private let appearanceModeKey = "hayame.appearance_mode"
    private let exploreLayoutModeKey = "hayame.explore_layout_mode"
    private let checkoutDraftKey = "hayame.checkout_draft"
    private var lastPendingCheckoutRefresh: Date?
    private var lastRenterVerificationRefresh: Date?
    /// True when the latest status request failed: the last known status stays
    /// on screen, but it no longer blocks a booking.
    private var renterVerificationIsStale = false
    private var lastTermsRefresh: Date?
    /// Bumped per terms request so an older reply never replaces a newer one.
    private var termsRequestGeneration = 0
    /// The last terms request failed for a reason worth retrying (not a 404).
    private var termsRefreshNeedsRetry = false
    /// What this user accepted in this session, so a status reply that was
    /// already on its way cannot put the agreement back up.
    private var acceptedTermsVersion: String?
    private var acceptedTermsDate: Date?

    private var authToken: String?
    private var refreshToken: String?
    private var pollTask: Task<Void, Never>?
    private var conversationRealtimeTask: Task<Void, Never>?
    private var pushTokenObserver: NSObjectProtocol?
    private var pushRegistrationFailureObserver: NSObjectProtocol?
    private var pushNotificationRouteObserver: NSObjectProtocol?
    private var pushNotificationReceivedObserver: NSObjectProtocol?
    /// Foreground refreshes are throttled so quick app switches do not hammer the API.
    private var lastForegroundRefreshAt: Date?
    private var appDidBecomeActiveObserver: NSObjectProtocol?
    private var hasSyncedOwnedCarsOnce = false
    private var hasSyncedBookingsOnce = false
    private var hasSyncedConversationsOnce = false
    private var isSyncingCars = false
    private var isSyncingConversations = false
    private var loadingConversationIDs: Set<String> = []
    private var pendingMessageDraftByConversationID: [String: String] = [:]
    private var lastServerMessageDateByConversationID: [String: Date] = [:]
    private var pendingAnnouncements: [AppAnnouncement] = []
    private var deferredPushNotificationRoute: PushNotificationRoute?
    private let localMessagePrefix = "local-msg-"

    static let iso8601WithFractional: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    static let iso8601Basic: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter
    }()

    static let dateOnlyFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()
    static let productionBaseURL = "https://www.hayamegh.com"

    #if DEBUG
    static var isScreenshotMode: Bool {
        ProcessInfo.processInfo.arguments.contains("-HAYAME_SCREENSHOT_ROUTE")
    }

    private static var screenshotDarkModeEnabled: Bool {
        if let theme = screenshotArgumentValue(for: "-HAYAME_SCREENSHOT_THEME")?.lowercased() {
            return theme == "dark"
        }
        return ProcessInfo.processInfo.arguments.contains("-HAYAME_SCREENSHOT_DARK")
    }

    private static func screenshotArgumentValue(for key: String) -> String? {
        let args = ProcessInfo.processInfo.arguments
        guard let index = args.firstIndex(of: key), args.indices.contains(index + 1) else {
            return nil
        }
        return args[index + 1].trimmingCharacters(in: .whitespacesAndNewlines)
    }
    #endif

    init() {
        ensureFirstLaunchTimestamp()

        #if DEBUG
        if Self.isScreenshotMode {
            configureForScreenshots()
            return
        }
        #endif

        if let persistedBaseURL = defaults.string(forKey: apiBaseURLKey) {
            let trimmed = persistedBaseURL.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty {
                let persisted = Self.canonicalBaseURL(trimmed)
                if Self.isLoopbackBaseURL(persisted) && !Self.isLoopbackBaseURL(apiBaseURL) {
                    defaults.removeObject(forKey: apiBaseURLKey)
                } else {
                    apiBaseURL = persisted
                }
            }
        }
        if let raw = defaults.string(forKey: appearanceModeKey), let mode = AppearanceMode(rawValue: raw) {
            appearanceMode = mode
        } else if defaults.object(forKey: darkModeKey) != nil {
            // Older builds stored a plain on/off switch.
            appearanceMode = defaults.bool(forKey: darkModeKey) ? .dark : .light
        } else {
            appearanceMode = .system
        }
        systemPrefersDark = Self.systemPrefersDarkNow()
        darkModeEnabled = resolvedDarkMode
        if let rawLayout = defaults.string(forKey: exploreLayoutModeKey),
           let persistedLayout = ExploreLayoutMode(rawValue: rawLayout) {
            exploreLayoutMode = persistedLayout
        }
        migrateLoopbackBaseURLIfNeeded()
        restorePersistedSession()
        configureAnalytics()
        pushTokenObserver = NotificationCenter.default.addObserver(
            forName: .hayameDidRegisterPushToken,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self else { return }
            Task { @MainActor in
                await self.registerPushDeviceTokenIfAvailable()
            }
        }
        pushRegistrationFailureObserver = NotificationCenter.default.addObserver(
            forName: .hayamePushRegistrationFailed,
            object: nil,
            queue: .main
        ) { [weak self] note in
            guard let self else { return }
            let message = (note.userInfo?["error"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
            let lowered = (message ?? "").lowercased()
            let isExpectedUnavailableCase =
                lowered.contains("aps-environment") ||
                lowered.contains("entitlement") ||
                lowered.contains("does not support remote notifications")
            if isExpectedUnavailableCase {
                return
            }
            Task { @MainActor in
                // Never interpolate the raw APNs error text into the UI.
                self.syncErrorMessage = "Push registration failed."
            }
        }
        pushNotificationRouteObserver = NotificationCenter.default.addObserver(
            forName: .hayameDidOpenPushNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self else { return }
            Task { @MainActor in
                self.routePendingPushNotificationIfNeeded()
            }
        }
        pushNotificationReceivedObserver = NotificationCenter.default.addObserver(
            forName: .hayameDidReceivePushNotification,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            guard let self else { return }
            let userInfo = notification.userInfo ?? [:]
            Task { @MainActor in
                await self.refreshAfterPush(userInfo: userInfo)
            }
        }
        appDidBecomeActiveObserver = NotificationCenter.default.addObserver(
            forName: UIApplication.didBecomeActiveNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self else { return }
            Task { @MainActor in
                await self.refreshActiveAnnouncements()
                await self.refreshPendingCheckout()
                await self.refreshRenterVerification()
                await self.refreshTermsOfService()
                await self.refreshOnForeground()
            }
        }
        routePendingPushNotificationIfNeeded()
        loadCheckoutDraft()
        Task {
            async let referenceTask: Void = refreshReferenceData()
            async let publicCarsTask: Void = syncPublicCars()
            async let bootstrapTask: Void = bootstrapSessionIfNeeded()
            async let announcementTask: Void = refreshActiveAnnouncements()
            _ = await (referenceTask, publicCarsTask, bootstrapTask, announcementTask)
        }
    }

    #if DEBUG
    private func configureForScreenshots() {
        stopPolling()
        stopRealtimeMessages()
        appearanceMode = Self.screenshotDarkModeEnabled ? .dark : .light
        darkModeEnabled = Self.screenshotDarkModeEnabled
        apiBaseURL = Self.productionBaseURL
        isAuthenticated = true
        isGuestMode = false
        currentUser = .demoGuest
        currentUser.role = .guest
        renterTab = .home
        hostTab = .dashboard
        hostAccessState = .renter
        hostModeEnabled = false

        cars = []
        ownedCars = []
        favoriteCarIDs = []
        renterBookings = []
        hostBookings = []
        payoutSummary = nil
        hostReviews = []
        listingReviewsByCarID = [:]
        conversations = MockDataService.conversations
        messagesByConversation = MockDataService.messagesByConversation
        if Self.isStoreScreenshotRun {
            messagesByConversation["conv-001"] = Self.storeScreenshotChat
        }
        notificationPreferences = .defaults
        activeAnnouncement = nil
        syncErrorMessage = nil
        authInfoMessage = nil
        // Store screenshots (-HAYAME_STORE_SHOTS) leave the demo notice out.
        paymentFlowNotice = ProcessInfo.processInfo.arguments.contains("-HAYAME_STORE_SHOTS")
            ? nil
            : "Payment started. Your booking will appear here after checkout."
        paymentFlowNoticeIsError = false

        publicCarsLoadState = .loading
        bookingsLoadState = .loaded
        conversationsLoadState = .loaded
        favoritesLoadState = .loaded
    }

    func prepareScreenshotLiveData() async -> Bool {
        guard Self.isScreenshotMode else { return true }

        if case .loaded = publicCarsLoadState, !cars.isEmpty {
            return true
        }

        publicCarsLoadState = .loading
        syncErrorMessage = nil
        await syncPublicCars()

        let liveCarsWithPhotos = cars.filter { car in
            RemoteImageURLResolver.resolve(car.imageNames.first) != nil
        }

        guard !liveCarsWithPhotos.isEmpty else {
            syncErrorMessage = "No live listings with photos were returned from the database."
            cars = []
            publicCarsLoadState = .error(syncErrorMessage ?? "No live listings with photos were returned from the database.")
            return false
        }

        cars = liveCarsWithPhotos
        publicCarsLoadState = .loaded
        favoriteCarIDs = Set(liveCarsWithPhotos.prefix(2).map(\.id))
        renterBookings = Self.screenshotRenterBookings(from: liveCarsWithPhotos)
        bookingsLoadState = renterBookings.isEmpty ? .empty : .loaded
        favoritesLoadState = favoriteCarIDs.isEmpty ? .empty : .loaded

        await warmScreenshotImages(for: liveCarsWithPhotos)
        return true
    }

    /// Synchronously warms the in-memory image cache for every size the
    /// screenshot routes actually request (the cache key is `url#pixelWxpixelH`,
    /// so each display size needs its own entry). Blocks until the real listing
    /// photos are decoded and cached, so screens never render with empty/spinner
    /// image slots.
    private func warmScreenshotImages(for cars: [Car]) async {
        // Debug screenshots only. The key window's own scale, not UIScreen.main.
        let scale = UIApplication.shared.connectedScenes
            .compactMap { ($0 as? UIWindowScene)?.keyWindow?.traitCollection.displayScale }
            .first ?? 3
        func px(_ width: CGFloat, _ height: CGFloat) -> CGSize {
            CGSize(width: width * scale, height: height * scale)
        }

        // Sizes requested by home / explore / trips / favorites list & grid cards.
        let listSizes = [px(520, 320), px(420, 300), px(320, 240), px(188, 144), px(180, 140)]
        // Sizes requested by the car-detail hero, booking hero, and detail thumbnails.
        let detailSizes = [px(900, 620), px(1206, 874), px(156, 112)]

        var work: [(url: URL, pixelSize: CGSize?)] = []

        for car in cars.prefix(8) {
            guard let url = RemoteImageURLResolver.resolve(car.imageNames.first) else { continue }
            for size in listSizes {
                work.append((url, size))
            }
        }

        if let detailCar = cars.first {
            for name in detailCar.imageNames.prefix(6) {
                guard let url = RemoteImageURLResolver.resolve(name) else { continue }
                for size in detailSizes {
                    work.append((url, size))
                }
            }
        }

        guard !work.isEmpty else { return }
        await RemoteImagePipeline.shared.warm(work, maxConcurrent: 6)
    }

    /// Store screenshots (-HAYAME_STORE_SHOTS) use fuller demo content.
    private static var isStoreScreenshotRun: Bool {
        ProcessInfo.processInfo.arguments.contains("-HAYAME_STORE_SHOTS")
    }

    private static var storeScreenshotChat: [ChatMessage] {
        let lines: [(String, Bool, Int)] = [
            ("Hi Ama, the Corolla is free from Friday.", false, -42),
            ("Great! Can I pick it up around 10 AM?", true, -38),
            ("Yes, 10 AM works. I'm in Adenta, near the Shell station.", false, -35),
            ("Perfect. Do you need anything from me?", true, -31),
            ("Just your Ghana Card and licence. The tank will be full.", false, -27),
            ("See you on Friday!", true, -24)
        ]
        return lines.enumerated().map { index, line in
            ChatMessage(
                id: "store-msg-\(index)",
                conversationID: "conv-001",
                senderName: line.1 ? "Ama Owusu" : "Stanley Abu",
                body: line.0,
                isMine: line.1,
                createdAt: Calendar.current.date(byAdding: .minute, value: line.2, to: .now) ?? .now
            )
        }
    }

    private static func screenshotRenterBookings(from cars: [Car]) -> [Booking] {
        // Store screenshots add a second upcoming trip so the Trips tab looks lived in.
        let plan: [(start: Int, end: Int, upcoming: Bool)] = isStoreScreenshotRun
            ? [(2, 5, true), (-15, -12, false), (12, 15, true)]
            : [(2, 5, true), (-15, -12, false)]
        let pool = Array(cars.prefix(plan.count))
        return pool.enumerated().map { index, car in
            let slot = plan[index]
            let start = Calendar.current.date(byAdding: .day, value: slot.start, to: .now) ?? .now
            let end = Calendar.current.date(byAdding: .day, value: slot.end, to: .now) ?? .now
            let nights = max(1, Calendar.current.dateComponents([.day], from: start, to: end).day ?? 1)
            let subtotal = car.dailyPrice * nights
            let platformFee = Int(Double(subtotal) * 0.10)
            let deliveryFee = index == 0 && car.deliveryAvailable ? max(car.deliveryFee, 0) : 0
            let insuranceFee = max(car.insuranceFee, 0)
            let depositAmount = max(car.depositAmount, 0)
            var value = Booking(
                id: "shot-booking-\(index + 1)",
                carID: car.id,
                renterID: UserProfile.demoGuest.id,
                hostID: car.ownerID.isEmpty ? "live-host-\(index + 1)" : car.ownerID,
                conversationID: MockDataService.conversations.indices.contains(index) ? MockDataService.conversations[index].id : nil,
                carTitle: car.displayTitle,
                carBrand: car.brand,
                carImageNames: car.imageNames,
                renterName: UserProfile.demoGuest.fullName,
                hostName: car.hostName,
                startDate: start,
                endDate: end,
                status: slot.upcoming ? .confirmed : .completed,
                paymentStatus: .paid,
                totalPrice: subtotal + platformFee + deliveryFee + insuranceFee + depositAmount,
                deliveryAddress: index == 0 && car.deliveryAvailable ? "22 Airport Bypass, Accra" : "",
                deliveryTime: index == 0 && car.deliveryAvailable ? "10:00" : "",
                contactPhone: index == 0 && car.deliveryAvailable ? UserProfile.demoGuest.phone : "",
                deliveryNotes: index == 0 && car.deliveryAvailable ? "Meet at the main gate." : "",
                tripUseRegion: car.region,
                tripUseCity: car.city,
                tripUseAddress: index == 0 ? "Airport Residential" : car.city,
                dailyRate: car.dailyPrice,
                subtotal: subtotal,
                platformFee: platformFee,
                insuranceFee: insuranceFee,
                deliveryFee: deliveryFee,
                depositAmount: depositAmount,
                paymentReference: "HYM-LIVE-\(index + 1)",
                createdAt: Calendar.current.date(byAdding: .day, value: index == 0 ? -2 : -20, to: .now) ?? .now
            )
            value.deliveryAddress = index == 0 ? "22 Airport Bypass, Accra" : ""
            // `-HAYAME_SHOW_CAR_RECEIVED` puts the first trip on its pick-up day, waiting for
            // the renter to confirm they have the car; `-HAYAME_CAR_RECEIVED_DONE` shows it confirmed.
            let args = ProcessInfo.processInfo.arguments
            // `-HAYAME_TRIP_OUT_NOW` puts the first trip a third of the way through,
            // to show trip progress on Home and in the host's Ongoing tab.
            if index == 0, args.contains("-HAYAME_TRIP_OUT_NOW") {
                value.startDate = Calendar.current.date(byAdding: .hour, value: -30, to: .now) ?? .now
                value.endDate = Calendar.current.date(byAdding: .hour, value: 55, to: .now) ?? .now
            }
            // `-HAYAME_TRIPS_OUT_NOW` adds a second trip in progress, to show the swipe between trips.
            if index == 1, args.contains("-HAYAME_TRIPS_OUT_NOW") {
                value.status = .confirmed
                value.startDate = Calendar.current.date(byAdding: .hour, value: -70, to: .now) ?? .now
                value.endDate = Calendar.current.date(byAdding: .hour, value: 20, to: .now) ?? .now
            }
            if index == 0, args.contains("-HAYAME_SHOW_CAR_RECEIVED") || args.contains("-HAYAME_CAR_RECEIVED_DONE") {
                value.startDate = Calendar.current.date(byAdding: .hour, value: -2, to: .now) ?? .now
                if args.contains("-HAYAME_CAR_RECEIVED_DONE") {
                    value.carReceivedAt = .now
                } else {
                    value.awaitingCarReceived = true
                    value.canConfirmCarReceived = true
                }
            }
            return value
        }
    }

    private static func screenshotAvailabilitySnapshot(start: Date) -> AvailabilitySnapshot {
        let formatter = Self.dateOnlyFormatter
        let calendar = Calendar.current
        let blocked = [3, 4, 9, 16, 23].compactMap { offset in
            calendar.date(byAdding: .day, value: offset, to: start).map(formatter.string(from:))
        }
        return AvailabilitySnapshot(blockedDates: blocked, available: true, reason: nil)
    }
    #endif

    var isHostApproved: Bool {
        hostAccessState == .host
    }

    var isHostPending: Bool {
        hostAccessState == .pending
    }

    var hasAppAccess: Bool {
        isAuthenticated || isGuestMode
    }

    var canPresentActiveAnnouncement: Bool {
        guard hasAppAccess else { return false }
        if isAuthenticated, hostAccessState == .host, hostModeEnabled {
            return hostTab == .dashboard
        }
        return renterTab == .home
    }

    var hostCars: [Car] {
        if !ownedCars.isEmpty {
            return ownedCars
        }
        return cars.filter { $0.ownerID == currentUser.id || $0.hostName == currentUser.fullName }
    }

    var unreadMessagesCount: Int {
        conversations.reduce(0) { $0 + $1.unreadCount }
    }

    var favoriteCars: [Car] {
        cars.filter { favoriteCarIDs.contains($0.id) }
    }

    var filteredCars: [Car] {
        let search = exploreSearchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()

        var result = cars.filter { car in
            if !car.isAvailable || car.approvalStatus.lowercased() != "approved" { return false }

            if !search.isEmpty {
                let searchable = [
                    car.title,
                    car.city,
                    car.region,
                    car.type,
                    car.hostName,
                    car.description,
                    car.transmission,
                    car.fuelType
                ]
                .joined(separator: " ")
                .lowercased()
                if !searchable.contains(search) { return false }
            }

            if !exploreFilters.region.isEmpty &&
                MockDataService.normalizedRegion(car.region).caseInsensitiveCompare(MockDataService.normalizedRegion(exploreFilters.region)) != .orderedSame {
                return false
            }
            if !exploreFilters.city.isEmpty &&
                !MockDataService.cityMatches(car.city, selected: exploreFilters.city) {
                return false
            }
            if !exploreFilters.carType.isEmpty && car.type != exploreFilters.carType { return false }
            if !exploreFilters.fuelType.isEmpty && car.fuelType != exploreFilters.fuelType { return false }
            if !exploreFilters.transmission.isEmpty && car.transmission != exploreFilters.transmission { return false }
            if car.dailyPrice < exploreFilters.minPrice || car.dailyPrice > exploreFilters.maxPrice { return false }
            if car.seats < exploreFilters.minSeats { return false }
            if car.year < exploreFilters.minYear { return false }
            if exploreFilters.instantBookOnly && !car.instantBook { return false }
            if exploreFilters.deliveryOnly && !car.deliveryAvailable { return false }
            if exploreFilters.acOnly && !car.airConditioning { return false }
            if car.rating < exploreFilters.minRating { return false }

            if !exploreFilters.brand.isEmpty &&
                car.brand.caseInsensitiveCompare(exploreFilters.brand) != .orderedSame {
                return false
            }
            if !exploreFilters.model.isEmpty &&
                car.model.caseInsensitiveCompare(exploreFilters.model) != .orderedSame {
                return false
            }

            return true
        }

        switch exploreSortOption {
        case .recommended:
            result.sort { lhs, rhs in
                if lhs.instantBook != rhs.instantBook {
                    return lhs.instantBook && !rhs.instantBook
                }
                return lhs.rating > rhs.rating
            }
        case .priceLow:
            result.sort { $0.dailyPrice < $1.dailyPrice }
        case .priceHigh:
            result.sort { $0.dailyPrice > $1.dailyPrice }
        case .topRated:
            result.sort { $0.rating > $1.rating }
        case .newest:
            result.sort { $0.year > $1.year }
        }

        return result
    }

    func signIn(email: String, password: String, onSuccess: @escaping () -> Void = {}) {
        let normalizedEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalizedEmail.isEmpty, !password.isEmpty else {
            loginErrorAlertMessage = missingLoginFieldsMessage
            return
        }
        Task { await signInRemote(email: normalizedEmail, password: password, onSuccess: onSuccess) }
    }

    func signUp(firstName: String, lastName: String, email: String, city: String, region: String, password: String) {
        guard !firstName.isEmpty, !lastName.isEmpty, !email.isEmpty, !password.isEmpty else { return }
        Task {
            await signUpRemote(
                firstName: firstName,
                lastName: lastName,
                email: email,
                city: city,
                region: region,
                password: password
            )
        }
    }

    func resendSignupConfirmation(email: String) {
        let normalizedEmail = email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !normalizedEmail.isEmpty else {
            syncErrorMessage = "Enter your email to resend verification."
            return
        }
        Task {
            await resendSignupConfirmationRemote(email: normalizedEmail)
        }
    }

    func requestPasswordReset(email: String) {
        let normalizedEmail = email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !normalizedEmail.isEmpty else {
            syncErrorMessage = "Enter your email to reset password."
            return
        }
        Task {
            await requestPasswordResetRemote(email: normalizedEmail)
        }
    }

    func consumeSignupConfirmationPrompt() {
        signupConfirmationPromptMessage = nil
    }

    func consumeLoginErrorAlert() {
        loginErrorAlertMessage = nil
    }

    func signOut() {
        let authTokenSnapshot = authToken
        let baseURLSnapshot = apiBaseURL
        let deviceTokenSnapshot = NotificationManager.shared.lastUploadedPushToken ?? NotificationManager.shared.apnsDeviceToken
        unregisterPushDeviceTokenIfPossible(
            authToken: authTokenSnapshot,
            baseURL: baseURLSnapshot,
            deviceToken: deviceTokenSnapshot
        )
        stopPolling()
        stopRealtimeMessages()
        clearPersistedSession()
        NotificationManager.shared.clearPushRegistrationState()
        isAuthenticated = false
        isGuestMode = false
        currentUser = .anonymousGuest
        renterTab = .home
        hostTab = .dashboard
        favoriteCarIDs = []
        renterBookings = []
        hostBookings = []
        payoutSummary = nil
        pendingCheckout = nil
        pendingCheckoutLoadState = .idle
        checkoutDraft = nil
        resetRenterVerification()
        resetTermsOfService()
        hostReviews = []
        listingReviewsByCarID = [:]
        conversations = []
        messagesByConversation = [:]
        lastServerMessageDateByConversationID = [:]
        loadingConversationIDs = []
        pendingConversationID = nil
        pendingConversationParticipantName = nil
        pendingBookingID = nil
        pendingMessageDraftByConversationID = [:]
        deferredPushNotificationRoute = nil
        hostApplication = nil
        hostApplicationStatus = nil
        hostAccessState = .unknown
        hostModeEnabled = false
        ownedCars = []
        syncErrorMessage = nil
        authInfoMessage = nil
        signupConfirmationPromptMessage = nil
        paymentFlowNotice = nil
        paymentFlowNoticeIsError = false
        resetAnnouncementState()
        hasSyncedOwnedCarsOnce = false
        hasSyncedBookingsOnce = false
        hasSyncedConversationsOnce = false
        bookingsLoadState = .idle
        conversationsLoadState = .idle
        favoritesLoadState = .idle

        Task {
            await syncPublicCars()
            await refreshActiveAnnouncements()
        }
    }

    func continueAsGuest() {
        let authTokenSnapshot = authToken
        let baseURLSnapshot = apiBaseURL
        let deviceTokenSnapshot = NotificationManager.shared.lastUploadedPushToken ?? NotificationManager.shared.apnsDeviceToken
        unregisterPushDeviceTokenIfPossible(
            authToken: authTokenSnapshot,
            baseURL: baseURLSnapshot,
            deviceToken: deviceTokenSnapshot
        )
        stopPolling()
        stopRealtimeMessages()
        clearPersistedSession()
        NotificationManager.shared.clearPushRegistrationState()
        isAuthenticated = false
        isGuestMode = true
        currentUser = .anonymousGuest
        currentUser.role = .guest
        renterTab = .home
        hostTab = .dashboard
        favoriteCarIDs = []
        renterBookings = []
        hostBookings = []
        payoutSummary = nil
        resetRenterVerification()
        resetTermsOfService()
        hostReviews = []
        listingReviewsByCarID = [:]
        conversations = []
        messagesByConversation = [:]
        lastServerMessageDateByConversationID = [:]
        loadingConversationIDs = []
        pendingConversationID = nil
        pendingConversationParticipantName = nil
        pendingBookingID = nil
        pendingMessageDraftByConversationID = [:]
        deferredPushNotificationRoute = nil
        hostApplication = nil
        hostApplicationStatus = nil
        hostAccessState = .renter
        hostModeEnabled = false
        ownedCars = []
        syncErrorMessage = nil
        authInfoMessage = nil
        signupConfirmationPromptMessage = nil
        paymentFlowNotice = nil
        paymentFlowNoticeIsError = false
        resetAnnouncementState()
        hasSyncedOwnedCarsOnce = false
        hasSyncedBookingsOnce = false
        hasSyncedConversationsOnce = false
        bookingsLoadState = .idle
        conversationsLoadState = .idle
        favoritesLoadState = .idle

        Task {
            await syncPublicCars()
            await refreshActiveAnnouncements()
        }
    }

    func returnToAuth() {
        stopPolling()
        stopRealtimeMessages()
        clearPersistedSession()
        isAuthenticated = false
        isGuestMode = false
        currentUser = .anonymousGuest
        currentUser.role = .guest
        renterTab = .home
        hostTab = .dashboard
        favoriteCarIDs = []
        renterBookings = []
        hostBookings = []
        payoutSummary = nil
        resetRenterVerification()
        resetTermsOfService()
        hostReviews = []
        listingReviewsByCarID = [:]
        conversations = []
        messagesByConversation = [:]
        lastServerMessageDateByConversationID = [:]
        loadingConversationIDs = []
        pendingConversationID = nil
        pendingConversationParticipantName = nil
        pendingBookingID = nil
        pendingMessageDraftByConversationID = [:]
        deferredPushNotificationRoute = nil
        hostApplication = nil
        hostApplicationStatus = nil
        hostAccessState = .unknown
        hostModeEnabled = false
        ownedCars = []
        syncErrorMessage = nil
        authInfoMessage = nil
        signupConfirmationPromptMessage = nil
        paymentFlowNotice = nil
        paymentFlowNoticeIsError = false
        resetAnnouncementState()
        hasSyncedOwnedCarsOnce = false
        hasSyncedBookingsOnce = false
        hasSyncedConversationsOnce = false
        bookingsLoadState = .idle
        conversationsLoadState = .idle
        favoritesLoadState = .idle

        Task {
            await refreshActiveAnnouncements()
        }
    }

    func updateNotificationPreference(
        bookingUpdates: Bool? = nil,
        messages: Bool? = nil,
        accountSecurity: Bool? = nil,
        newsAnnouncements: Bool? = nil
    ) {
        let current = notificationPreferences
        let next = NotificationPreferences(
            bookingUpdates: bookingUpdates ?? current.bookingUpdates,
            messages: messages ?? current.messages,
            accountSecurity: accountSecurity ?? current.accountSecurity,
            newsAnnouncements: newsAnnouncements ?? current.newsAnnouncements
        )

        notificationPreferences = next
        guard isAuthenticated else { return }

        Task {
            do {
                let response = try await withAuthenticatedToken { token in
                    try await api.updateNotificationPreferences(
                        baseURL: apiBaseURL,
                        token: token,
                        preferences: next
                    )
                }
                notificationPreferences = NotificationPreferences(dto: response.data)
            } catch {
                notificationPreferences = current
                syncErrorMessage = errorMessage(error, fallback: "Unable to save notification settings.")
            }
        }
    }

    func setDarkMode(_ enabled: Bool) {
        setAppearanceMode(enabled ? .dark : .light)
    }

    func setAppearanceMode(_ mode: AppearanceMode) {
        appearanceMode = mode
        defaults.set(mode.rawValue, forKey: appearanceModeKey)
        if mode == .system {
            systemPrefersDark = Self.systemPrefersDarkNow()
        }
        refreshDarkMode()
    }

    /// Called by the root view whenever the phone's own appearance changes.
    func updateSystemAppearance(prefersDark: Bool) {
        guard systemPrefersDark != prefersDark else { return }
        systemPrefersDark = prefersDark
        refreshDarkMode()
    }

    /// Re-reads the phone's setting, for when the app comes back to the foreground.
    func refreshSystemAppearanceIfFollowingSystem() {
        guard appearanceMode == .system else { return }
        updateSystemAppearance(prefersDark: Self.systemPrefersDarkNow())
    }

    private var resolvedDarkMode: Bool {
        switch appearanceMode {
        case .system: return systemPrefersDark
        case .light: return false
        case .dark: return true
        }
    }

    private func refreshDarkMode() {
        let resolved = resolvedDarkMode
        defaults.set(resolved, forKey: darkModeKey)
        if darkModeEnabled != resolved {
            darkModeEnabled = resolved
        }
    }

    /// The phone's appearance, independent of any override the app applies.
    static func systemPrefersDarkNow() -> Bool {
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        let style = scene?.screen.traitCollection.userInterfaceStyle ?? UITraitCollection.current.userInterfaceStyle
        return style == .dark
    }

    func setExploreLayoutMode(_ mode: ExploreLayoutMode) {
        exploreLayoutMode = mode
        defaults.set(mode.rawValue, forKey: exploreLayoutModeKey)
    }

    func openAppearanceSettings() {
        if !hasAppAccess {
            continueAsGuest()
        }
        hostModeEnabled = false
        renterTab = .more
        appearanceSettingsHighlightToken += 1
    }

    func dismissActiveAnnouncement() {
        guard let announcement = activeAnnouncement else { return }

        Task {
            if announcement.showOnce {
                markAnnouncementSeenLocally(announcement.id)

                if let token = authToken?.trimmingCharacters(in: .whitespacesAndNewlines), !token.isEmpty {
                    _ = try? await api.markAnnouncementSeen(
                        baseURL: apiBaseURL,
                        token: token,
                        announcementID: announcement.id
                    )
                }
            }

            pendingAnnouncements.removeAll { $0.id == announcement.id }
            activeAnnouncement = pendingAnnouncements.first
        }
    }

    func saveProfile(fullName: String, city: String, phone: String, region: String, avatarURL: String? = nil) {
        guard authToken != nil else {
            syncErrorMessage = "Log in to update your profile."
            return
        }

        let normalizedName = fullName.trimmingCharacters(in: .whitespacesAndNewlines)
        let normalizedCity = city.trimmingCharacters(in: .whitespacesAndNewlines)
        let normalizedPhone = phone.trimmingCharacters(in: .whitespacesAndNewlines)
        let normalizedRegion = region.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalizedName.isEmpty else {
            syncErrorMessage = "Name cannot be empty."
            return
        }

        let parts = normalizedName.split(separator: " ").map(String.init)
        let firstName = parts.first ?? normalizedName
        let lastName = parts.dropFirst().joined(separator: " ")
        let normalizedAvatar = RemoteImageURLResolver.canonicalString(avatarURL) ??
            RemoteImageURLResolver.canonicalString(currentUser.avatar)

        Task {
            do {
                try await withAuthenticatedToken { token in
                    try await api.upsertProfile(
                        baseURL: apiBaseURL,
                        token: token,
                        userID: currentUser.id,
                        firstName: firstName,
                        lastName: lastName,
                        fullName: normalizedName,
                        city: normalizedCity,
                        region: normalizedRegion,
                        phone: normalizedPhone,
                        avatarURL: normalizedAvatar
                    )
                }
                currentUser.fullName = normalizedName
                if !normalizedCity.isEmpty {
                    currentUser.city = normalizedCity
                }
                if !normalizedRegion.isEmpty {
                    currentUser.region = normalizedRegion
                }
                currentUser.phone = normalizedPhone
                currentUser.avatar = normalizedAvatar
                persistCachedUserSnapshot()
                try await refreshCurrentUserContext()
                syncErrorMessage = nil
            } catch {
                syncErrorMessage = errorMessage(error, fallback: "Unable to update profile.")
            }
        }
    }

    func startRealtimeMessages(for conversationID: String) {
        guard isAuthenticated else { return }
        stopRealtimeMessages()
        if let idx = conversations.firstIndex(where: { $0.id == conversationID }) {
            conversations[idx].unreadCount = 0
        }

        conversationRealtimeTask = Task { [weak self] in
            guard let self else { return }
            await self.loadMessages(for: conversationID, markRead: true, incremental: false)
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                guard self.isAuthenticated else { continue }
                await self.loadMessages(for: conversationID, markRead: true, incremental: true)
            }
        }
    }

    func stopRealtimeMessages() {
        conversationRealtimeTask?.cancel()
        conversationRealtimeTask = nil
    }

    func refreshConversationsNow() {
        #if DEBUG
        if Self.isScreenshotMode { return }
        #endif

        guard isAuthenticated else { return }
        Task {
            await syncConversations()
        }
    }

    func retryCars() {
        Task { await syncPublicCars() }
    }

    func retryFavorites() {
        Task { await syncFavorites() }
    }

    func retryBookings() {
        Task { await syncBookings() }
    }

    func retryConversations() {
        Task { await syncConversations() }
    }

    func openDispute(bookingID: String, reason: String) async -> Bool {
        guard authToken != nil else {
            syncErrorMessage = "Log in to open a dispute."
            return false
        }
        let trimmedReason = reason.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmedReason.count >= 5 else {
            syncErrorMessage = "Dispute reason must be at least 5 characters."
            return false
        }
        do {
            try await withAuthenticatedToken { token in
                try await api.createDispute(baseURL: apiBaseURL, token: token, bookingID: bookingID, reason: trimmedReason)
            }
            syncErrorMessage = nil
            return true
        } catch {
            syncErrorMessage = errorMessage(error, fallback: "Unable to open dispute.")
            return false
        }
    }

    func submitReview(bookingID: String, rating: Int, comment: String) async -> Bool {
        guard authToken != nil else {
            syncErrorMessage = "Log in to submit a review."
            return false
        }

        let trimmedComment = comment.trimmingCharacters(in: .whitespacesAndNewlines)
        guard (1...5).contains(rating) else {
            syncErrorMessage = "Rating must be between 1 and 5."
            return false
        }
        guard trimmedComment.count >= 3 else {
            syncErrorMessage = "Comment must be at least 3 characters."
            return false
        }

        do {
            let response = try await withAuthenticatedToken { token in
                try await api.submitReview(
                    baseURL: apiBaseURL,
                    token: token,
                    bookingID: bookingID,
                    rating: rating,
                    comment: trimmedComment
                )
            }

            if let reviewDTO = response.data {
                let review = mapReview(reviewDTO)
                if !hostReviews.contains(where: { $0.id == review.id }) {
                    hostReviews.insert(review, at: 0)
                }
                var listingReviews = listingReviewsByCarID[review.carID] ?? []
                if !listingReviews.contains(where: { $0.id == review.id }) {
                    listingReviews.insert(review, at: 0)
                    listingReviewsByCarID[review.carID] = listingReviews
                }
                if let carIndex = cars.firstIndex(where: { $0.id == review.carID }) {
                    let currentCount = max(cars[carIndex].reviewsCount, 0)
                    let currentTotal = cars[carIndex].rating * Double(currentCount)
                    let updatedCount = currentCount + 1
                    cars[carIndex].reviewsCount = updatedCount
                    cars[carIndex].rating = (currentTotal + Double(review.rating)) / Double(updatedCount)
                }
            }

            syncErrorMessage = nil
            return true
        } catch {
            syncErrorMessage = errorMessage(error, fallback: "Unable to submit review.")
            return false
        }
    }

    private func migrateLoopbackBaseURLIfNeeded() {
        guard Self.isLoopbackBaseURL(apiBaseURL) else { return }
        guard let bundled = Bundle.main.object(forInfoDictionaryKey: "HAYAMEAPIBaseURL") as? String else { return }
        let candidate = Self.canonicalBaseURL(bundled)
        guard !Self.isLoopbackBaseURL(candidate) else { return }
        apiBaseURL = candidate
        defaults.set(candidate, forKey: apiBaseURLKey)
    }

    func updateAPIBaseURL(_ raw: String) {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        let normalized = Self.canonicalBaseURL(trimmed)
        apiBaseURL = normalized
        defaults.set(normalized, forKey: apiBaseURLKey)
        syncErrorMessage = nil
    }

    func switchToHostMode() {
        guard isAuthenticated else {
            syncErrorMessage = "Log in to access the host dashboard."
            return
        }
        if hostAccessState == .host {
            hostTab = .dashboard
            hostModeEnabled = true
        }
        Task {
            await syncHostApplication()
            if hostAccessState == .host {
                hostTab = .dashboard
                hostModeEnabled = true
            } else if hostAccessState == .pending {
                syncErrorMessage = "Your host application is still pending review."
            } else {
                syncErrorMessage = "Host access is not available on this account yet."
            }
        }
    }

    func switchToGuestMode() {
        currentUser.role = .guest
        renterTab = .home
        hostModeEnabled = false
    }

    func submitHostApplication(_ application: HostApplication) {
        Task {
            _ = await submitHostApplicationRemote(application)
        }
    }

    func submitHostApplicationNow(_ application: HostApplication) async -> Bool {
        await submitHostApplicationRemote(application)
    }

    func approveHostApplicationForDemo() {
        syncErrorMessage = "Demo host elevation is disabled. Submit a real host application."
    }

    func toggleFavorite(carID: String) {
        guard authToken != nil else {
            syncErrorMessage = "Log in to save cars to favorites."
            return
        }

        let wasFavorite = favoriteCarIDs.contains(carID)
        if wasFavorite {
            favoriteCarIDs.remove(carID)
        } else {
            favoriteCarIDs.insert(carID)
        }

        Task {
            do {
                try await withAuthenticatedToken { token in
                    try await api.setFavorite(baseURL: apiBaseURL, token: token, carID: carID, isFavorite: !wasFavorite)
                }
                await syncFavorites()
            } catch {
                if wasFavorite {
                    favoriteCarIDs.insert(carID)
                } else {
                    favoriteCarIDs.remove(carID)
                }
                syncErrorMessage = errorMessage(error, fallback: "Unable to update favorite.")
            }
        }
    }

    func addMessage(conversationID: String, body: String, mine: Bool = true, senderName: String? = nil) {
        let trimmed = body.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }

        if mine {
            guard authToken != nil else {
                syncErrorMessage = "Log in to send messages."
                return
            }

            let optimisticMessageID = appendLocalMessage(
                conversationID: conversationID,
                body: trimmed,
                mine: true,
                senderName: currentUser.fullName,
                deliveryState: .sending
            )

            Task {
                do {
                    let sent = try await withAuthenticatedToken { token in
                        try await api.sendMessage(
                            baseURL: apiBaseURL,
                            token: token,
                            conversationID: conversationID,
                            body: trimmed
                        )
                    }

                    let participant = participantName(for: conversationID)
                    let mapped = mapMessage(sent.data, participantName: participant)
                    resolveLocalMessageSendSuccess(
                        conversationID: conversationID,
                        messageID: optimisticMessageID,
                        serverMessage: mapped
                    )
                } catch {
                    updateLocalMessageDeliveryState(
                        conversationID: conversationID,
                        messageID: optimisticMessageID,
                        state: .failed
                    )
                    syncErrorMessage = errorMessage(error, fallback: "Unable to send message.")
                }
            }
            return
        }

        appendLocalMessage(
            conversationID: conversationID,
            body: trimmed,
            mine: mine,
            senderName: senderName ?? (mine ? currentUser.fullName : participantName(for: conversationID))
        )
    }

    /// Re-sends a message that failed to deliver, keeping its place in the thread.
    func retryMessage(conversationID: String, messageID: String) {
        guard let message = messagesByConversation[conversationID]?.first(where: { $0.id == messageID }),
              message.deliveryState == .failed,
              authToken != nil else { return }
        updateLocalMessageDeliveryState(conversationID: conversationID, messageID: messageID, state: .sending)

        Task {
            do {
                let sent = try await withAuthenticatedToken { token in
                    try await api.sendMessage(
                        baseURL: apiBaseURL,
                        token: token,
                        conversationID: conversationID,
                        body: message.body
                    )
                }
                let mapped = mapMessage(sent.data, participantName: participantName(for: conversationID))
                resolveLocalMessageSendSuccess(conversationID: conversationID, messageID: messageID, serverMessage: mapped)
            } catch {
                updateLocalMessageDeliveryState(conversationID: conversationID, messageID: messageID, state: .failed)
                syncErrorMessage = errorMessage(error, fallback: "Unable to send message.")
            }
        }
    }

    func addMessageIfMissing(conversationID: String, body: String) async {
        let trimmed = body.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }

        await loadMessages(for: conversationID, markRead: false, incremental: false)
        let alreadySent = messagesByConversation[conversationID, default: []].contains(where: { message in
            message.isMine &&
                message.body.trimmingCharacters(in: .whitespacesAndNewlines) == trimmed
        })
        guard !alreadySent else { return }

        addMessage(conversationID: conversationID, body: trimmed, mine: true)
    }

    func openConversationInInbox(
        conversationID: String,
        participantName: String,
        draft: String? = nil,
        preferHostInbox: Bool = false
    ) {
        let trimmedDraft = draft?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if !trimmedDraft.isEmpty {
            pendingMessageDraftByConversationID[conversationID] = trimmedDraft
        }
        markConversationRead(conversationID)
        pendingConversationID = conversationID
        pendingConversationParticipantName = participantName
        if preferHostInbox && hostAccessState == .host {
            hostModeEnabled = true
            hostTab = .inbox
        } else {
            renterTab = .inbox
        }
    }

    func consumePendingConversationDraft(for conversationID: String) -> String? {
        let draft = pendingMessageDraftByConversationID[conversationID]
        pendingMessageDraftByConversationID.removeValue(forKey: conversationID)
        return draft
    }

    func consumePendingBookingFocus(ifMatches bookingID: String) {
        guard pendingBookingID == bookingID else { return }
        pendingBookingID = nil
    }

    private func routePendingPushNotificationIfNeeded() {
        let route = NotificationManager.shared.consumePendingNotificationRoute() ?? deferredPushNotificationRoute
        guard let route else { return }

        if authToken?.isEmpty == false && !isAuthenticated {
            deferredPushNotificationRoute = route
            return
        }

        if route.recipientRole == "host", hostAccessState != .host {
            if hostAccessState == .unknown || (isAuthenticated && hostApplicationStatus == nil) {
                deferredPushNotificationRoute = route
                return
            }
        }

        deferredPushNotificationRoute = nil

        if let announcement = route.appAnnouncement {
            activeAnnouncement = announcement
            if announcement.showOnce,
               let token = authToken?.trimmingCharacters(in: .whitespacesAndNewlines),
               !token.isEmpty {
                Task { @MainActor in
                    _ = try? await api.markAnnouncementSeen(
                        baseURL: apiBaseURL,
                        token: token,
                        announcementID: announcement.id
                    )
                }
            }
            return
        }

        // An identity decision: refresh it, and after a rejection open the
        // screen so the renter can see why and send new photos.
        if route.type == "renter_verification" {
            Task { @MainActor in
                await self.refreshRenterVerification(force: true)
            }
            if isAuthenticated, route.verificationStatus == "rejected" {
                showRenterVerificationScreen = true
            }
            return
        }

        if let conversationID = route.conversationID {
            openConversationInInbox(
                conversationID: conversationID,
                participantName: route.participantName ?? "Chat",
                preferHostInbox: route.recipientRole == "host"
            )
            return
        }

        // A listing decision: show the host their cars with the new status.
        if route.type == "listing_status" || (route.carID != nil && route.bookingID == nil) {
            Task { @MainActor in
                await self.syncOwnedCars()
            }
            if hostAccessState == .host {
                hostModeEnabled = true
                hostTab = .cars
            }
            return
        }

        guard let bookingID = route.bookingID else { return }
        pendingBookingID = bookingID

        if route.recipientRole == "host", hostAccessState == .host {
            hostModeEnabled = true
            hostTab = .bookings
        } else {
            renterTab = .trips
        }
    }

    func uploadProfileAvatar(
        fileData: Data,
        fileExtension: String = "jpg",
        mimeType: String = "image/jpeg"
    ) async throws -> String {
        let uploadedURL = try await withAuthenticatedToken { token in
            try await api.uploadProfileAvatar(
                baseURL: apiBaseURL,
                token: token,
                userID: currentUser.id,
                fileData: fileData,
                fileExtension: fileExtension,
                mimeType: mimeType
            )
        }

        let canonical = RemoteImageURLResolver.canonicalString(uploadedURL) ?? uploadedURL
        currentUser.avatar = canonical
        persistCachedUserSnapshot()

        let nameValue = currentUser.fullName.trimmingCharacters(in: .whitespacesAndNewlines)
        let normalizedName = nameValue.isEmpty ? "Hayame User" : nameValue
        let nameParts = normalizedName.split(separator: " ").map(String.init)
        let firstName = nameParts.first ?? normalizedName
        let lastName = nameParts.dropFirst().joined(separator: " ")
        try await withAuthenticatedToken { token in
            try await api.upsertProfile(
                baseURL: apiBaseURL,
                token: token,
                userID: currentUser.id,
                firstName: firstName,
                lastName: lastName,
                fullName: normalizedName,
                city: currentUser.city,
                region: currentUser.region,
                phone: currentUser.phone,
                avatarURL: canonical
            )
        }

        if let resolved = RemoteImageURLResolver.resolve(canonical) {
            await RemoteImagePipeline.shared.prefetch(
                urls: [resolved],
                limit: 1,
                targetPixelSize: CGSize(width: 220, height: 220),
                maxConcurrent: 1
            )
        }
        try await refreshCurrentUserContext()
        return canonical
    }

    func uploadHostIdentityDocument(
        side: String,
        fileData: Data,
        fileExtension: String = "jpg",
        mimeType: String = "image/jpeg"
    ) async throws -> String {
        try await withAuthenticatedToken { token in
            try await api.uploadHostIdentityDocument(
                baseURL: apiBaseURL,
                token: token,
                userID: currentUser.id,
                side: side,
                fileData: fileData,
                fileExtension: fileExtension,
                mimeType: mimeType
            )
        }
    }

    func markConversationRead(_ conversationID: String) {
        if let idx = conversations.firstIndex(where: { $0.id == conversationID }) {
            conversations[idx].unreadCount = 0
        }
        Task {
            await loadMessages(for: conversationID, markRead: true, incremental: false)
        }
    }

    func ensureConversation(
        hostID: String,
        participantID: String? = nil,
        carID: String? = nil,
        participantName: String
    ) async -> String? {
        if let participantID {
            if let existing = conversations.first(where: { $0.participantID == participantID && ($0.carID == carID || carID == nil) }) {
                return existing.id
            }
        } else if let existing = conversations.first(where: { $0.participantName == participantName }) {
            return existing.id
        }

        guard authToken != nil, !hostID.isEmpty else {
            syncErrorMessage = "Log in to start a conversation."
            return nil
        }

        var payload: [String: Any] = ["hostId": hostID]
        if let participantID, !participantID.isEmpty {
            payload["participantId"] = participantID
        }
        if let carID, !carID.isEmpty {
            payload["carId"] = carID
        }

        do {
            let created = try await withAuthenticatedToken { token in
                try await api.createConversation(
                    baseURL: apiBaseURL,
                    token: token,
                    payload: payload
                )
            }

            if !conversations.contains(where: { $0.id == created.id }) {
                conversations.insert(
                    Conversation(
                        id: created.id,
                        participantID: participantID,
                        carID: carID,
                        participantName: participantName,
                        participantAvatar: nil,
                        lastMessagePreview: "",
                        updatedAt: .now,
                        unreadCount: 0
                    ),
                    at: 0
                )
            }
            return created.id
        } catch {
            syncErrorMessage = errorMessage(error, fallback: "Unable to start conversation.")
            return nil
        }
    }

    func createListing(from draft: ListingDraft) {
        Task {
            do {
                _ = try await createListingNow(from: draft)
            } catch {
                syncErrorMessage = errorMessage(error, fallback: "Unable to create listing.")
            }
        }
    }

    @discardableResult
    func createListingNow(from draft: ListingDraft) async throws -> Car {
        guard authToken != nil else {
            throw APIError(message: "Log in to create a listing.")
        }
        let payload = listingPayload(from: draft)
        let result = try await withAuthenticatedToken { token in
            try await api.createCar(baseURL: apiBaseURL, token: token, payload: payload)
        }
        let created = mapCar(result.data)
        replaceCar(created, in: &ownedCars)
        if created.approvalStatus.lowercased() == "approved" {
            replaceCar(created, in: &cars)
        } else {
            cars.removeAll { $0.id == created.id }
        }
        return created
    }

    func updateListing(_ car: Car, from draft: ListingDraft) {
        Task {
            do {
                _ = try await updateListingNow(car, from: draft)
            } catch {
                syncErrorMessage = errorMessage(error, fallback: "Unable to update listing.")
            }
        }
    }

    @discardableResult
    func updateListingNow(_ car: Car, from draft: ListingDraft) async throws -> Car {
        guard authToken != nil else {
            throw APIError(message: "Log in to update a listing.")
        }
        let payload = listingPayload(from: draft)
        let result = try await withAuthenticatedToken { token in
            try await api.updateCar(baseURL: apiBaseURL, token: token, carID: car.id, payload: payload)
        }
        let updated = mapCar(result.data)
        replaceCar(updated, in: &ownedCars)
        if updated.approvalStatus.lowercased() == "approved" {
            replaceCar(updated, in: &cars)
        } else {
            cars.removeAll { $0.id == updated.id }
        }
        return updated
    }

    func deleteListing(_ car: Car) {
        Task {
            do {
                try await deleteListingNow(car)
            } catch {
                syncErrorMessage = errorMessage(error, fallback: "Unable to delete listing.")
            }
        }
    }

    func deleteListingNow(_ car: Car) async throws {
        guard authToken != nil else {
            throw APIError(message: "Log in to delete a listing.")
        }
        try await withAuthenticatedToken { token in
            try await api.deleteCar(baseURL: apiBaseURL, token: token, carID: car.id)
        }
        ownedCars.removeAll { $0.id == car.id }
        cars.removeAll { $0.id == car.id }
    }

    func approveBooking(_ booking: Booking) {
        Task { await decideBooking(booking, approve: true) }
    }

    func rejectBooking(_ booking: Booking) {
        Task { await decideBooking(booking, approve: false) }
    }

    /// Approves or rejects a booking request and refreshes bookings. Returns
    /// whether the decision was accepted by the server, so screens can show
    /// in-flight and success states instead of firing and forgetting.
    @discardableResult
    func decideBooking(_ booking: Booking, approve: Bool) async -> Bool {
        guard authToken != nil else {
            syncErrorMessage = approve ? "Log in to approve bookings." : "Log in to reject bookings."
            return false
        }

        do {
            try await withAuthenticatedToken { token in
                try await api.updateBookingDecision(baseURL: apiBaseURL, token: token, bookingID: booking.id, approve: approve)
            }
            await syncBookings()
            return true
        } catch {
            syncErrorMessage = errorMessage(
                error,
                fallback: approve ? "Unable to approve booking." : "Unable to reject booking."
            )
            return false
        }
    }

    /// From Home's trip progress card: straight to the host's cars that are out now.
    func openHostOngoingBookings() {
        guard hostAccessState == .host else { return }
        hostBookingsOpenOngoing = true
        hostTab = .bookings
        hostModeEnabled = true
    }

    /// The renter confirms they have received the car, which lets Hayame release
    /// the host's payout. Returns nil on success, or the message to show.
    func confirmCarReceived(_ booking: Booking) async -> String? {
        guard authToken != nil else { return "Log in to confirm your trip." }
        do {
            try await withAuthenticatedToken { token in
                try await api.confirmCarReceived(baseURL: apiBaseURL, token: token, bookingID: booking.id)
            }
            // Shown at once; the refresh below brings the server's own timestamp.
            if let index = renterBookings.firstIndex(where: { $0.id == booking.id }) {
                renterBookings[index].carReceivedAt = Date()
                renterBookings[index].awaitingCarReceived = false
                renterBookings[index].canConfirmCarReceived = false
            }
            await syncBookings()
            return nil
        } catch {
            return errorMessage(error, fallback: "Couldn't save your confirmation. Please try again.")
        }
    }

    func beginBookingPayment(
        for car: Car,
        tripMode: BookingTripMode?,
        region: String,
        city: String,
        address: String,
        deliveryDetails: BookingDeliveryDetails,
        start: Date,
        end: Date
    ) async throws -> PaystackCheckoutSession {
        guard authToken != nil else {
            throw APIError(message: "Log in to book this car.")
        }

        paymentFlowNotice = nil
        paymentFlowNoticeIsError = false

        let tripDays = max(Calendar.current.dateComponents([.day], from: start, to: end).day ?? 0, 0)
        AnalyticsService.shared.track(AnalyticsEvent.bookingStarted, [
            "car_id": car.id,
            "region": MockDataService.normalizedRegion(region),
            "days": tripDays,
        ])

        let startDate = Self.dateOnlyFormatter.string(from: start)
        let endDate = Self.dateOnlyFormatter.string(from: end)
        let normalizedRegion = MockDataService.normalizedRegion(region)
        let normalizedCity = city.trimmingCharacters(in: .whitespacesAndNewlines)
        let normalizedAddress = address.trimmingCharacters(in: .whitespacesAndNewlines)
        let resolvedAddress = normalizedAddress.isEmpty ? normalizedCity : normalizedAddress

        if normalizedCity.isEmpty {
            throw APIError(message: "Select your trip city before continuing.")
        }
        if car.deliveryAvailable, tripMode == nil {
            throw APIError(message: "Choose pickup or delivery before continuing.")
        }

        do {
            let checkoutSession = try await withAuthenticatedToken { token in
                let hold = try await api.createBookingHold(
                    baseURL: apiBaseURL,
                    token: token,
                    carID: car.id,
                    startDate: startDate,
                    endDate: endDate,
                    tripMode: tripMode,
                    tripUseRegion: normalizedRegion,
                    tripUseCity: normalizedCity,
                    tripUseAddress: resolvedAddress,
                    deliveryDetails: deliveryDetails
                )

                let initiated = try await api.initiatePaystackCheckout(
                    baseURL: apiBaseURL,
                    token: token,
                    bookingID: hold.bookingId,
                    callbackURL: "hayame://payment-callback"
                )

                let amountMinor = max(initiated.amount?.intValue ?? 0, 0)
                guard amountMinor > 0 else {
                    throw APIError(message: "Invalid payment amount from server.")
                }

                let checkoutURL = (initiated.payment_url ?? initiated.authorization_url).trimmingCharacters(in: .whitespacesAndNewlines)
                guard !checkoutURL.isEmpty else {
                    throw APIError(message: "Missing payment URL from server.")
                }

                AnalyticsService.shared.track(AnalyticsEvent.bookingPaymentStarted, [
                    "car_id": car.id,
                    "price_bucket": Self.analyticsPriceBucket(Double(amountMinor) / 100.0),
                ])

                return PaystackCheckoutSession(
                    bookingID: hold.bookingId,
                    carID: car.id,
                    startDate: startDate,
                    endDate: endDate,
                    tripUseRegion: normalizedRegion,
                    tripUseCity: normalizedCity,
                    tripUseAddress: resolvedAddress,
                    reference: initiated.reference,
                    amountMinor: amountMinor,
                    authorizationURL: checkoutURL
                )
            }
            syncErrorMessage = nil
            return checkoutSession
        } catch {
            if let apiError = error as? APIError, apiError.isRenterVerificationRequired {
                // Not a failure to show as an error: the checkout sends the
                // renter to the identity check instead.
                noteRenterVerificationRequired(apiError)
            } else if let apiError = error as? APIError, apiError.isTermsRequired {
                // Not an error to show either: the checkout puts the Terms of
                // Service agreement up instead (see `handleTermsRequired`).
            } else {
                syncErrorMessage = errorMessage(error, fallback: "Unable to start Paystack checkout.")
            }
            throw error
        }
    }

    func completeBookingPayment(
        checkout: PaystackCheckoutSession,
        callbackURL: URL? = nil
    ) async throws -> String? {
        guard authToken != nil else {
            throw APIError(message: "Log in to complete payment.")
        }

        let resolvedReference: String
        if let callbackURL {
            guard let callbackReference = paystackReference(from: callbackURL), !callbackReference.isEmpty else {
                throw APIError(message: "Payment was cancelled or not completed.")
            }
            resolvedReference = callbackReference
        } else {
            resolvedReference = checkout.reference
        }
        if resolvedReference.isEmpty {
            throw APIError(message: "Missing payment reference from callback.")
        }

        do {
            let finalized = try await withAuthenticatedToken { token in
                try await api.finalizePaystackCheckout(
                    baseURL: apiBaseURL,
                    token: token,
                    bookingID: checkout.bookingID,
                    carID: checkout.carID,
                    startDate: checkout.startDate,
                    endDate: checkout.endDate,
                    tripUseRegion: checkout.tripUseRegion,
                    tripUseCity: checkout.tripUseCity,
                    tripUseAddress: checkout.tripUseAddress,
                    reference: resolvedReference,
                    amountMinor: checkout.amountMinor
                )
            }
            let paymentStatus = finalized.data?.payment_status?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            let bookingStatus = finalized.data?.status?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            // A booking the webhook already moved to the host (or confirmed) is
            // paid, even if the row came back without payment_status.
            let bookingIsPaid = paymentStatus == "paid"
                || bookingStatus == "awaiting_host"
                || bookingStatus == "confirmed"
            guard bookingIsPaid else {
                throw APIError(message: "Payment not completed yet. Finish payment in secure checkout before verifying.")
            }
            AnalyticsService.shared.track(AnalyticsEvent.bookingCompleted, [
                "car_id": checkout.carID,
                "region": checkout.tripUseRegion,
            ])
            await syncBookings()
            await syncConversations()
            syncErrorMessage = nil
            paymentFlowNotice = "Payment successful. Your booking is now in Trips."
            paymentFlowNoticeIsError = false
            markCheckoutCompleted(bookingID: checkout.bookingID)
            return finalized.conversationId
        } catch {
            syncErrorMessage = errorMessage(error, fallback: "Payment completed but booking finalization failed.")
            paymentFlowNotice = syncErrorMessage
            paymentFlowNoticeIsError = true
            throw error
        }
    }

    // MARK: - Renter verification

    /// True only when the server's latest answer says this renter may not book
    /// yet. Unknown or out-of-date status never blocks: the server decides.
    var renterVerificationBlocksBooking: Bool {
        guard isAuthenticated, !renterVerificationIsStale, let verification = renterVerification else { return false }
        return !verification.canBook
    }

    /// Loads the identity-check status. Throttled so launch, foregrounding and
    /// polling do not each fire a request; `force` skips the throttle. A failed
    /// request leaves booking open (see `renterVerificationBlocksBooking`).
    func refreshRenterVerification(force: Bool = false) async {
        #if DEBUG
        if Self.isScreenshotMode { return }
        #endif
        guard isAuthenticated, authToken != nil else {
            resetRenterVerification()
            return
        }
        if !force, let last = lastRenterVerificationRefresh, Date().timeIntervalSince(last) < 30 {
            return
        }
        lastRenterVerificationRefresh = Date()
        let userID = currentUser.id
        if renterVerification == nil {
            renterVerificationLoadState = .loading
        }
        do {
            let envelope = try await withAuthenticatedToken { token in
                try await api.getRenterVerification(baseURL: apiBaseURL, token: token)
            }
            // The account changed while the request was in flight.
            guard isAuthenticated, currentUser.id == userID else { return }
            applyRenterVerification(envelope.data)
        } catch {
            guard isAuthenticated, currentUser.id == userID else { return }
            if isCancellation(error) {
                if renterVerification == nil { renterVerificationLoadState = .idle }
                lastRenterVerificationRefresh = nil
                return
            }
            renterVerificationIsStale = true
            if let apiError = error as? APIError, apiError.statusCode == 404 {
                // An older server without this feature: nothing to show or gate.
                renterVerification = nil
            }
            renterVerificationLoadState = renterVerification == nil
                ? .error("We couldn't load your verification status. Please try again.")
                : .loaded
        }
    }

    /// Uploads one identity photo (JPEG) and returns its storage path.
    func uploadRenterVerificationPhoto(kind: RenterVerificationPhotoKind, fileData: Data) async throws -> String {
        do {
            return try await withAuthenticatedToken { token in
                try await api.uploadRenterVerificationPhoto(
                    token: token,
                    userID: currentUser.id,
                    kind: kind,
                    fileData: fileData
                )
            }
        } catch let apiError as APIError where apiError.statusCode != 401 {
            // Storage errors are technical; never show them as they are.
            throw APIError(
                message: "We couldn't upload your photos. Please try again.",
                statusCode: apiError.statusCode
            )
        }
    }

    /// Sends the three uploaded photos for review. On success the status
    /// becomes "pending".
    func submitRenterVerification(facePath: String, licenceFrontPath: String, licenceBackPath: String) async throws {
        let userID = currentUser.id
        let envelope = try await withAuthenticatedToken { token in
            try await api.submitRenterVerification(
                baseURL: apiBaseURL,
                token: token,
                facePath: facePath,
                licenceFrontPath: licenceFrontPath,
                licenceBackPath: licenceBackPath
            )
        }
        guard isAuthenticated, currentUser.id == userID else { return }
        lastRenterVerificationRefresh = Date()
        if envelope.data?.status != nil || envelope.data?.canBook != nil {
            applyRenterVerification(envelope.data)
        } else {
            // Accepted, but the reply carried no status: it is under review.
            renterVerification = RenterVerification(
                status: .pending,
                required: true,
                canBook: false,
                submittedAt: Date(),
                reviewedAt: nil,
                rejectionReason: nil
            )
            renterVerificationIsStale = false
            renterVerificationLoadState = .loaded
        }
    }

    /// The server refused a booking with `verification_required`. Remember
    /// what it said so the verification screen opens in the right state even
    /// if the status request itself is failing.
    func noteRenterVerificationRequired(_ error: APIError) {
        guard error.isRenterVerificationRequired else { return }
        let status = error.verificationStatus
            .flatMap { RenterVerificationStatus(rawValue: $0.lowercased()) }
        var verification = renterVerification ?? RenterVerification(
            status: .unverified,
            required: true,
            canBook: false,
            submittedAt: nil,
            reviewedAt: nil,
            rejectionReason: nil
        )
        if let status, status != .approved {
            verification.status = status
        } else if verification.status == .approved {
            verification.status = .unverified
        }
        verification.required = true
        verification.canBook = false
        renterVerification = verification
        renterVerificationIsStale = false
        renterVerificationLoadState = .loaded
        // Pick up the full record (rejection reason, dates) when it can be read.
        Task { await refreshRenterVerification(force: true) }
    }

    private func applyRenterVerification(_ dto: RenterVerificationDTO?) {
        let status = dto?.status.flatMap { RenterVerificationStatus(rawValue: $0.lowercased()) }
        guard let dto, status != nil || dto.canBook != nil else {
            // Nothing usable came back: treat as unknown and do not gate.
            renterVerification = nil
            renterVerificationIsStale = true
            renterVerificationLoadState = .error("We couldn't load your verification status. Please try again.")
            return
        }
        let required = dto.required ?? true
        let canBook = dto.canBook ?? (status == .approved || !required)
        renterVerification = RenterVerification(
            status: status ?? (canBook ? .approved : .unverified),
            required: required,
            canBook: canBook,
            submittedAt: Self.parseTimestamp(dto.submittedAt),
            reviewedAt: Self.parseTimestamp(dto.reviewedAt),
            rejectionReason: dto.rejectionReason
        )
        renterVerificationIsStale = false
        renterVerificationLoadState = .loaded
    }

    /// Nil when the value is missing or not a timestamp (never "now").
    private static func parseTimestamp(_ value: String?) -> Date? {
        guard let value, !value.isEmpty else { return nil }
        return iso8601WithFractional.date(from: value) ?? iso8601Basic.date(from: value)
    }

    private func resetRenterVerification() {
        renterVerification = nil
        renterVerificationLoadState = .idle
        renterVerificationIsStale = false
        lastRenterVerificationRefresh = nil
        showRenterVerificationScreen = false
    }

    #if DEBUG
    /// Screenshot runs only: shows the verification screens in a given state.
    func applyScreenshotRenterVerification(_ verification: RenterVerification?) {
        guard Self.isScreenshotMode else { return }
        renterVerification = verification
        renterVerificationIsStale = false
        renterVerificationLoadState = verification == nil ? .idle : .loaded
    }
    #endif

    // MARK: - Terms of Service

    /// True when the server's latest answer says this signed-in user has not
    /// accepted the current terms: the agreement covers the app until they do.
    /// Unknown (request failed, older server, no text) never blocks here; the
    /// server refuses bookings on its own.
    var mustAcceptTerms: Bool {
        guard isAuthenticated, termsAcceptanceRequired, let document = termsDocument else { return false }
        return !document.sections.isEmpty && !document.version.isEmpty
    }

    /// Loads the Terms of Service and, when signed in, whether this user has
    /// accepted them. Throttled like the identity check; `force` skips the
    /// throttle. Guests are only served when a screen asks (`allowSignedOut`).
    /// A failed request never puts the agreement up.
    func refreshTermsOfService(force: Bool = false, allowSignedOut: Bool = false) async {
        #if DEBUG
        if Self.isScreenshotMode { return }
        #endif
        let signedIn = isAuthenticated && authToken?.isEmpty == false
        guard signedIn || allowSignedOut else { return }
        if !force, let last = lastTermsRefresh, Date().timeIntervalSince(last) < 30 {
            return
        }
        lastTermsRefresh = Date()
        termsRequestGeneration += 1
        let generation = termsRequestGeneration
        let userID = currentUser.id
        // Same account, same sign-in state, and no newer request since.
        func isCurrent() -> Bool {
            generation == termsRequestGeneration
                && currentUser.id == userID
                && (isAuthenticated && authToken?.isEmpty == false) == signedIn
        }
        do {
            let envelope: TermsEnvelopeDTO
            if signedIn {
                envelope = try await withAuthenticatedToken { token in
                    try await api.getTerms(baseURL: apiBaseURL, token: token)
                }
            } else {
                envelope = try await api.getTerms(baseURL: apiBaseURL, token: nil)
            }
            guard isCurrent() else { return }
            termsRefreshNeedsRetry = false
            applyTerms(envelope.data, signedIn: signedIn)
        } catch {
            guard isCurrent() else { return }
            if isCancellation(error) {
                lastTermsRefresh = nil
                return
            }
            if let apiError = error as? APIError, apiError.statusCode == 404 {
                // An older server without this feature: nothing to show or gate.
                termsDocument = nil
                termsAcceptanceRequired = false
                termsRefreshNeedsRetry = false
                return
            }
            // Anything else: keep what the server last said. Before its first
            // answer that is "unknown", which leaves the app open.
            termsRefreshNeedsRetry = signedIn
        }
    }

    /// Records that this user accepts the terms on screen. Throws an
    /// `APIError` to show next to the button; when the text changed in the
    /// meantime (`isTermsOutdated`) the new text has been loaded already.
    func acceptTerms() async throws {
        guard isAuthenticated, let document = termsDocument, !document.version.isEmpty else {
            throw APIError(message: "We couldn't load the Terms of Service. Please try again.")
        }
        let userID = currentUser.id
        do {
            let envelope = try await withAuthenticatedToken { token in
                try await api.acceptTerms(baseURL: apiBaseURL, token: token, version: document.version)
            }
            guard isAuthenticated, currentUser.id == userID else { return }
            if envelope.data?.accepted == false {
                throw APIError(message: "We couldn't save your acceptance. Please try again.")
            }
            let acceptedAt = Self.parseTimestamp(envelope.data?.acceptedAt) ?? Date()
            acceptedTermsVersion = document.version
            acceptedTermsDate = acceptedAt
            if var current = termsDocument, current.version == document.version {
                current.accepted = true
                current.acceptedAt = acceptedAt
                termsDocument = current
                termsAcceptanceRequired = false
            }
        } catch let apiError as APIError where apiError.isTermsOutdated {
            guard isAuthenticated, currentUser.id == userID else { throw apiError }
            await refreshTermsOfService(force: true)
            throw APIError(
                message: "These terms were updated a moment ago. Please read the new version, then accept.",
                statusCode: apiError.statusCode,
                code: apiError.code
            )
        }
    }

    /// The server refused a booking with `terms_required`. Loads the current
    /// text and puts the agreement up. Returns false when there is nothing to
    /// show (the text could not be loaded), so the caller can show the error.
    @discardableResult
    func handleTermsRequired() async -> Bool {
        guard isAuthenticated else { return false }
        // The server's refusal outranks anything remembered from this session.
        acceptedTermsVersion = nil
        acceptedTermsDate = nil
        await refreshTermsOfService(force: true)
        guard var document = termsDocument, !document.sections.isEmpty, !document.version.isEmpty else {
            return false
        }
        if document.accepted != false {
            document.accepted = false
            document.acceptedAt = nil
            termsDocument = document
        }
        termsAcceptanceRequired = true
        return mustAcceptTerms
    }

    private func applyTerms(_ dto: TermsDTO?, signedIn: Bool) {
        let sections: [TermsSection] = (dto?.sections ?? []).enumerated().compactMap { index, section in
            let title = (section.title ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            let paragraphs = section.paragraphs
                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                .filter { !$0.isEmpty }
            guard !title.isEmpty || !paragraphs.isEmpty else { return nil }
            return TermsSection(id: index, title: title, paragraphs: paragraphs)
        }
        guard let dto, !sections.isEmpty else {
            // Nothing readable came back: treat as unknown and do not gate.
            termsDocument = nil
            termsAcceptanceRequired = false
            return
        }
        let version = dto.version ?? ""
        var accepted = signedIn ? dto.accepted : nil
        var acceptedAt = signedIn ? Self.parseTimestamp(dto.acceptedAt) : nil
        if signedIn, accepted != true, !version.isEmpty, version == acceptedTermsVersion {
            // Accepted moments ago in this session; this reply predates it.
            accepted = true
            acceptedAt = acceptedTermsDate
        }
        if accepted != true { acceptedAt = nil }
        let required = dto.required ?? false
        termsDocument = TermsDocument(
            version: version,
            title: dto.title ?? "Terms of Service",
            lastUpdated: dto.lastUpdated,
            sections: sections,
            required: required,
            accepted: accepted,
            acceptedAt: acceptedAt
        )
        // Only an explicit "required and not accepted" for a signed-in user,
        // with a version that can be accepted, puts the agreement up.
        termsAcceptanceRequired = signedIn && required && accepted == false && !version.isEmpty
    }

    private func resetTermsOfService() {
        termsDocument = nil
        termsAcceptanceRequired = false
        lastTermsRefresh = nil
        termsRefreshNeedsRetry = false
        acceptedTermsVersion = nil
        acceptedTermsDate = nil
        // Any reply still on its way belongs to the previous session.
        termsRequestGeneration += 1
    }

    #if DEBUG
    /// Screenshot runs only: shows the Terms of Service with fixture text.
    func applyScreenshotTerms(_ document: TermsDocument?, mustAccept: Bool) {
        guard Self.isScreenshotMode else { return }
        termsDocument = document
        termsAcceptanceRequired = mustAccept && document != nil
    }
    #endif

    // MARK: - Host payouts

    /// Loads what the host has earned and been paid, and where they are paid.
    /// Quiet on failure: the earnings screen keeps its on-device figures.
    func refreshPayoutSummary() async {
        #if DEBUG
        if Self.isScreenshotMode {
            // Demo figures for screenshots and how-to videos. `-HAYAME_PAYOUT_SAVED`
            // shows a saved payout account; without it the card asks for one.
            let saved = ProcessInfo.processInfo.arguments.contains("-HAYAME_PAYOUT_SAVED")
            let method = saved
                ? #""method":{"method":"mobile_money","provider_code":"MTN","provider_name":"MTN Mobile Money","account_number_masked":"••••••4567","account_name":"Ama Owusu","name_verified":true}"#
                : #""method":null"#
            let json = #"{"available":true,"totals":{"earned":15805,"paid_out":6445,"in_progress":0,"ready":0,"on_hold":0,"upcoming":9360},"payouts":[{"id":"demo-1","amount":4200,"status":"paid","provider_name":"MTN Mobile Money","account_number_masked":"••••••4567","created_at":"2026-11-12T10:15:00Z","paid_at":"2026-11-12T10:15:00Z"},{"id":"demo-2","amount":2245,"status":"paid","provider_name":"MTN Mobile Money","account_number_masked":"••••••4567","created_at":"2026-11-05T09:40:00Z","paid_at":"2026-11-05T09:40:00Z"}],"# + method + "}"
            payoutSummary = try? JSONDecoder().decode(PayoutSummaryDTO.self, from: Data(json.utf8))
            return
        }
        #endif
        guard isAuthenticated else { return }
        do {
            let envelope = try await withAuthenticatedToken { token in
                try await api.getPayoutSummary(baseURL: apiBaseURL, token: token)
            }
            if let data = envelope.data { payoutSummary = data }
        } catch {
            // Keep whatever was loaded before.
        }
    }

    func loadPayoutProviders() async throws -> PayoutProvidersDTO {
        #if DEBUG
        if Self.isScreenshotMode {
            let json = #"{"mobile_money":[{"code":"MTN","name":"MTN Mobile Money","method":"mobile_money","recommended":true,"note":"Fast: usually arrives within minutes"},{"code":"VOD","name":"Telecel Cash (Vodafone)","method":"mobile_money","recommended":true,"note":"Fast: usually arrives within minutes"},{"code":"ATL","name":"AT Money (AirtelTigo)","method":"mobile_money","recommended":true,"note":"Fast: usually arrives within minutes"}],"banks":[{"code":"040100","name":"GCB Bank Limited","method":"bank","recommended":true,"note":"Same bank as Hayame: no transfer charge, so nothing is lost on the way"},{"code":"130100","name":"Ecobank Ghana Limited","method":"bank","recommended":false,"note":null}]}"#
            return try JSONDecoder().decode(PayoutProvidersDTO.self, from: Data(json.utf8))
        }
        #endif
        let envelope = try await withAuthenticatedToken { token in
            try await api.getPayoutProviders(baseURL: apiBaseURL, token: token)
        }
        guard let data = envelope.data, !(data.banks.isEmpty && data.mobileMoney.isEmpty) else {
            throw APIError(message: "We couldn't load the list of banks. Please try again.")
        }
        return data
    }

    /// Saves where the host is paid. Returns the line the server wants shown.
    func savePayoutMethod(method: String, providerCode: String, accountNumber: String, accountName: String) async throws -> String {
        guard isAuthenticated else {
            throw APIError(message: "Please log in to save your payout details.", statusCode: 401)
        }
        let envelope = try await withAuthenticatedToken { token in
            try await api.savePayoutMethod(
                baseURL: apiBaseURL,
                token: token,
                method: method,
                providerCode: providerCode,
                accountNumber: accountNumber,
                accountName: accountName
            )
        }
        guard envelope.data?.method != nil else {
            throw APIError(message: envelope.message ?? "We couldn't save your payout details. Please try again.")
        }
        await refreshPayoutSummary()
        return envelope.message ?? "Saved. Your earnings will be paid here."
    }

    // MARK: - Account deletion

    /// Sends the request to delete this account. The account is not removed at
    /// once (the team does that within 30 days), so the caller signs the user
    /// out after showing the confirmation. Throws an `APIError` to show inline.
    func requestAccountDeletion() async throws -> AccountDeletionResult {
        let fallback = "We couldn't send your request. Please try again or email support."
        #if DEBUG
        if Self.isScreenshotMode {
            try? await Task.sleep(nanoseconds: 600_000_000)
            return .screenshotFixture
        }
        #endif
        guard isAuthenticated else {
            throw APIError(message: "Please log in to delete your account.", statusCode: 401)
        }
        let envelope = try await withAuthenticatedToken { token in
            try await api.requestAccountDeletion(baseURL: apiBaseURL, token: token)
        }
        guard let data = envelope.data, data.requested == true else {
            throw APIError(message: envelope.data?.message ?? fallback)
        }
        return AccountDeletionResult(
            openTrips: max(0, data.openTrips ?? 0),
            message: data.message ?? "We have your request. Your account will be deleted within 30 days."
        )
    }

    // MARK: - Resumable checkout

    /// Whatever the renter can pick back up. The server-held checkout wins
    /// because it already has a booking id and the live price; a local draft
    /// is the fallback for selections made before any payment attempt.
    var resumableCheckout: ResumableCheckout? {
        guard isAuthenticated else { return nil }
        if let pendingCheckout { return .held(pendingCheckout) }
        if let checkoutDraft, checkoutDraft.userID == currentUser.id { return .draft(checkoutDraft) }
        return nil
    }

    func resumableCheckout(forCar carID: String) -> ResumableCheckout? {
        guard let resumable = resumableCheckout, resumable.carID == carID else { return nil }
        return resumable
    }

    /// Asks the server for an unfinished checkout. Throttled so Home, Trips and
    /// foregrounding do not each fire a request; `force` skips the throttle.
    func refreshPendingCheckout(force: Bool = false) async {
        #if DEBUG
        if Self.isScreenshotMode { return }
        #endif
        guard isAuthenticated, authToken != nil else {
            pendingCheckout = nil
            pendingCheckoutLoadState = .idle
            return
        }
        if !force, let last = lastPendingCheckoutRefresh, Date().timeIntervalSince(last) < 20 {
            return
        }
        lastPendingCheckoutRefresh = Date()
        if pendingCheckout == nil, pendingCheckoutLoadState == .idle {
            pendingCheckoutLoadState = .loading
        }
        do {
            let envelope = try await withAuthenticatedToken { token in
                try await api.getPendingCheckout(baseURL: apiBaseURL, token: token)
            }
            if let completed = envelope.completed, let bookingID = completed.bookingId {
                // A payment that had gone through while the app was away was
                // just confirmed by the server. Nothing left to resume.
                markCheckoutCompleted(bookingID: bookingID)
                paymentFlowNotice = "Your earlier payment went through. The booking is now in Trips."
                paymentFlowNoticeIsError = false
                await syncBookings()
                await syncConversations()
                return
            }
            let mapped = envelope.data.map(mapPendingCheckout)
            pendingCheckout = mapped
            pendingCheckoutLoadState = mapped == nil ? .empty : .loaded
            if let mapped, let checkoutDraft, checkoutDraft.carID == mapped.carID {
                // The server copy carries the same choices plus a booking id.
                _ = checkoutDraft
                clearCheckoutDraft()
            }
        } catch {
            pendingCheckoutLoadState = pendingCheckout == nil ? .empty : .loaded
        }
    }

    #if DEBUG
    /// Fixture for the `checkout-resume-*` screenshot routes.
    static func screenshotPendingCheckout(from car: Car, startDate: Date, endDate: Date, blocked: Bool) -> PendingCheckout {
        let nights = max(1, Calendar.current.dateComponents([.day], from: startDate, to: endDate).day ?? 1)
        let subtotal = car.dailyPrice * nights
        let platformFee = Int(Double(subtotal) * 0.10)
        let deliveryFee = max(car.deliveryFee, 0)
        let total = subtotal + platformFee + max(car.insuranceFee, 0) + deliveryFee + max(car.depositAmount, 0)
        return PendingCheckout(
            id: "screenshot-checkout",
            carID: car.id,
            state: blocked ? .expired : .held,
            holdExpiresAt: blocked ? nil : Date().addingTimeInterval(11 * 60 + 42),
            createdAt: Date().addingTimeInterval(-40 * 60),
            startDate: startDate,
            endDate: endDate,
            startDateString: dateOnlyFormatter.string(from: startDate),
            endDateString: dateOnlyFormatter.string(from: endDate),
            nights: nights,
            tripMode: .delivery,
            tripUseRegion: "Greater Accra Region",
            tripUseCity: "Accra",
            tripUseAddress: "Airport Residential",
            delivery: BookingDeliveryDetails(address: "22 Airport Bypass, Accra", time: "10:00", contactPhone: "+233 24 555 0001", notes: ""),
            carTitle: car.displayTitle,
            carImageURL: car.imageNames.first,
            carDailyPrice: car.dailyPrice,
            carCity: car.city,
            carRegion: car.region,
            carInstantBook: car.instantBook,
            carDeliveryAvailable: true,
            hostName: car.hostName,
            pricing: CheckoutPricing(
                nights: nights,
                dailyRate: car.dailyPrice,
                subtotal: subtotal,
                platformFee: platformFee,
                insuranceFee: max(car.insuranceFee, 0),
                deliveryFee: deliveryFee,
                outsideAccraSurcharge: 0,
                depositAmount: max(car.depositAmount, 0),
                total: total,
                amountMinor: total * 100
            ),
            issues: blocked ? [CheckoutIssue(code: "dates_taken", message: "Someone else booked these dates. Pick new dates to continue.")] : [],
            canResume: !blocked,
            paymentReference: nil
        )
    }
    #endif

    /// Re-checks every condition server-side and refreshes the hold. Does not
    /// open Paystack; the caller decides what to do with the outcome.
    func resumePendingCheckout(_ checkout: PendingCheckout) async throws -> CheckoutResumeOutcome {
        #if DEBUG
        if Self.isScreenshotMode {
            try? await Task.sleep(nanoseconds: 1_400_000_000)
            return checkout.issues.isEmpty ? .ready(checkout) : .blocked(checkout)
        }
        #endif
        guard authToken != nil else {
            throw APIError(message: "Log in to continue your booking.")
        }
        do {
            let result = try await withAuthenticatedToken { token in
                try await api.resumeCheckout(baseURL: apiBaseURL, token: token, bookingID: checkout.bookingID)
            }
            switch result.outcome {
            case "completed":
                let bookingID = result.bookingId ?? checkout.bookingID
                markCheckoutCompleted(bookingID: bookingID)
                await syncBookings()
                await syncConversations()
                return .completed(bookingID: bookingID, conversationID: result.conversationId)
            case "ready":
                guard let dto = result.checkout else {
                    throw APIError(message: "We couldn't resume your booking. Please try again.")
                }
                let mapped = mapPendingCheckout(dto)
                pendingCheckout = mapped
                pendingCheckoutLoadState = .loaded
                return .ready(mapped)
            default:
                guard let dto = result.checkout else {
                    throw APIError(message: "We couldn't resume your booking. Please try again.")
                }
                let mapped = mapPendingCheckout(dto)
                pendingCheckout = mapped
                pendingCheckoutLoadState = .loaded
                return .blocked(mapped)
            }
        } catch let apiError as APIError where apiError.statusCode == 404 {
            // Gone for good (abandoned elsewhere, or outside the resume window).
            pendingCheckout = nil
            pendingCheckoutLoadState = .empty
            throw apiError
        }
    }

    /// Starts Paystack for a checkout the server just marked ready. Reuses the
    /// held booking instead of creating a second hold.
    func beginResumedCheckoutPayment(_ checkout: PendingCheckout) async throws -> PaystackCheckoutSession {
        guard authToken != nil else {
            throw APIError(message: "Log in to continue your booking.")
        }
        paymentFlowNotice = nil
        paymentFlowNoticeIsError = false
        let initiated = try await withAuthenticatedToken { token in
            try await api.initiatePaystackCheckout(
                baseURL: apiBaseURL,
                token: token,
                bookingID: checkout.bookingID,
                callbackURL: "hayame://payment-callback"
            )
        }
        let amountMinor = max(initiated.amount?.intValue ?? 0, 0)
        guard amountMinor > 0 else {
            throw APIError(message: "Invalid payment amount from server.")
        }
        let checkoutURL = (initiated.payment_url ?? initiated.authorization_url).trimmingCharacters(in: .whitespacesAndNewlines)
        guard !checkoutURL.isEmpty else {
            throw APIError(message: "Missing payment URL from server.")
        }
        AnalyticsService.shared.track(AnalyticsEvent.bookingPaymentStarted, [
            "car_id": checkout.carID,
            "price_bucket": Self.analyticsPriceBucket(Double(amountMinor) / 100.0),
            "resumed": true,
        ])
        return PaystackCheckoutSession(
            bookingID: checkout.bookingID,
            carID: checkout.carID,
            startDate: checkout.startDateString,
            endDate: checkout.endDateString,
            tripUseRegion: checkout.tripUseRegion,
            tripUseCity: checkout.tripUseCity,
            tripUseAddress: checkout.tripUseAddress,
            reference: initiated.reference,
            amountMinor: amountMinor,
            authorizationURL: checkoutURL
        )
    }

    /// Drops the saved checkout: releases the hold server-side and forgets any
    /// local draft. Returns false only when the server refused.
    @discardableResult
    func abandonResumableCheckout(_ resumable: ResumableCheckout) async -> Bool {
        switch resumable {
        case .draft:
            clearCheckoutDraft()
            return true
        case .held(let checkout):
            do {
                let result = try await withAuthenticatedToken { token in
                    try await api.abandonCheckout(baseURL: apiBaseURL, token: token, bookingID: checkout.bookingID)
                }
                if result?.outcome == "completed", let bookingID = result?.bookingId {
                    markCheckoutCompleted(bookingID: bookingID)
                    paymentFlowNotice = "Your earlier payment went through, so this booking was kept. Find it in Trips."
                    paymentFlowNoticeIsError = false
                    await syncBookings()
                    return true
                }
                if pendingCheckout?.id == checkout.id {
                    pendingCheckout = nil
                    pendingCheckoutLoadState = .empty
                }
                if checkoutDraft?.carID == checkout.carID {
                    clearCheckoutDraft()
                }
                AnalyticsService.shared.track(AnalyticsEvent.bookingAbandoned, ["car_id": checkout.carID, "stage": "resume"])
                return true
            } catch {
                syncErrorMessage = errorMessage(error, fallback: "We couldn't clear that booking. Please try again.")
                return false
            }
        }
    }

    func saveCheckoutDraft(_ draft: CheckoutDraft) {
        var stamped = draft
        stamped.userID = currentUser.id
        stamped.updatedAt = Date()
        checkoutDraft = stamped
        if let data = try? JSONEncoder().encode(stamped) {
            defaults.set(data, forKey: checkoutDraftKey)
        }
    }

    func clearCheckoutDraft() {
        checkoutDraft = nil
        defaults.removeObject(forKey: checkoutDraftKey)
    }

    private func loadCheckoutDraft() {
        guard let data = defaults.data(forKey: checkoutDraftKey),
              let draft = try? JSONDecoder().decode(CheckoutDraft.self, from: data) else { return }
        // Drafts older than three days are stale: the dates have likely passed.
        guard Date().timeIntervalSince(draft.updatedAt) < 72 * 60 * 60 else {
            defaults.removeObject(forKey: checkoutDraftKey)
            return
        }
        checkoutDraft = draft
    }

    private func markCheckoutCompleted(bookingID: String) {
        pendingCheckout = nil
        pendingCheckoutLoadState = .empty
        clearCheckoutDraft()
        lastCompletedCheckoutBookingID = bookingID
    }

    private static func nonEmpty(_ value: String?) -> String? {
        let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return trimmed.isEmpty ? nil : trimmed
    }

    private func mapPendingCheckout(_ dto: PendingCheckoutDTO) -> PendingCheckout {
        let car = dto.car
        let pricingDTO = dto.pricing
        let pricing = CheckoutPricing(
            nights: max(pricingDTO?.nights?.intValue ?? dto.nights?.intValue ?? 1, 1),
            dailyRate: max(pricingDTO?.dailyRate?.intValue ?? 0, 0),
            subtotal: max(pricingDTO?.subtotal?.intValue ?? 0, 0),
            platformFee: max(pricingDTO?.platformFee?.intValue ?? 0, 0),
            insuranceFee: max(pricingDTO?.insuranceFee?.intValue ?? 0, 0),
            deliveryFee: max(pricingDTO?.deliveryFee?.intValue ?? 0, 0),
            outsideAccraSurcharge: max(pricingDTO?.outsideAccraSurcharge?.intValue ?? 0, 0),
            depositAmount: max(pricingDTO?.depositAmount?.intValue ?? 0, 0),
            total: max(pricingDTO?.total?.intValue ?? 0, 0),
            amountMinor: max(pricingDTO?.amountMinor?.intValue ?? 0, 0)
        )
        let startDate = Self.dateOnlyFormatter.date(from: dto.startDate) ?? .now
        let endDate = Self.dateOnlyFormatter.date(from: dto.endDate) ?? startDate
        let holdExpiresAt: Date? = dto.holdExpiresAt.flatMap { raw in
            Self.iso8601WithFractional.date(from: raw) ?? Self.iso8601Basic.date(from: raw)
        }
        let createdAt: Date? = dto.createdAt.flatMap { raw in
            Self.iso8601WithFractional.date(from: raw) ?? Self.iso8601Basic.date(from: raw)
        }
        let issues = (dto.issues ?? []).compactMap { issue -> CheckoutIssue? in
            guard let message = issue.message?.trimmingCharacters(in: .whitespacesAndNewlines), !message.isEmpty else { return nil }
            return CheckoutIssue(code: issue.code ?? "blocked", message: message)
        }
        let rawRegion = dto.tripUseRegion?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return PendingCheckout(
            id: dto.bookingId,
            carID: dto.carId,
            state: (dto.state == "held" && holdExpiresAt != nil) ? .held : .expired,
            holdExpiresAt: holdExpiresAt,
            createdAt: createdAt,
            startDate: startDate,
            endDate: endDate,
            startDateString: dto.startDate,
            endDateString: dto.endDate,
            nights: pricing.nights,
            tripMode: dto.tripMode == "delivery" ? .delivery : .pickup,
            tripUseRegion: rawRegion.isEmpty ? "" : MockDataService.normalizedRegion(rawRegion),
            tripUseCity: dto.tripUseCity?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "",
            tripUseAddress: dto.tripUseAddress?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "",
            delivery: BookingDeliveryDetails(
                address: dto.deliveryAddress ?? "",
                time: dto.deliveryTime ?? "",
                contactPhone: dto.contactPhone ?? "",
                notes: dto.deliveryNotes ?? ""
            ),
            carTitle: Self.nonEmpty(car?.title) ?? "Hayame listing",
            carImageURL: RemoteImageURLResolver.canonicalString(car?.imageUrl),
            carDailyPrice: max(car?.dailyPrice?.intValue ?? 0, 0),
            carCity: car?.city ?? "",
            carRegion: MockDataService.normalizedRegion(car?.region ?? MockDataService.defaultRegion),
            carInstantBook: car?.instantBook ?? false,
            carDeliveryAvailable: car?.deliveryAvailable ?? false,
            hostName: Self.nonEmpty(car?.hostName) ?? "Host",
            pricing: pricing,
            issues: issues,
            canResume: (dto.canResume ?? issues.isEmpty) && issues.isEmpty,
            paymentReference: dto.paymentReference
        )
    }

    // Universal Link entry point: hayamegh.com/cars/{id} opened from Safari,
    // Messages, WhatsApp, etc. lands here through SwiftUI's URL or web
    // browsing-activity callbacks.
    func handleUniversalLink(_ url: URL) {
        guard let host = url.host?.lowercased(),
              host == "hayamegh.com" || host == "www.hayamegh.com" else { return }
        let segments = url.pathComponents.filter { $0 != "/" }
        guard segments.count >= 2, segments[0] == "cars" else { return }
        let carID = segments[1].trimmingCharacters(in: .whitespacesAndNewlines)
        guard !carID.isEmpty else { return }
        pendingCarDeepLinkID = carID
    }

    func refreshCarDetail(carID: String) async {
        #if DEBUG
        if Self.isScreenshotMode { return }
        #endif

        do {
            let response = try await api.getCarDetail(baseURL: apiBaseURL, token: authToken, carID: carID)
            let mapped = mapCar(response.data)
            replaceCar(mapped, in: &cars)
            if ownedCars.contains(where: { $0.id == mapped.id }) || mapped.ownerID == currentUser.id {
                replaceCar(mapped, in: &ownedCars)
            }
        } catch {
            // Keep existing listing snapshot on transient failures.
        }
    }

    // MARK: Car location

    /// Where a car is kept. Renters get only the blurred area; the car's host
    /// (and a Hayame admin) also get the exact pin. Nil when there is none yet
    /// or it cannot be loaded: the screens then simply leave the map out.
    func carLocation(carID: String) async -> CarLocationDTO? {
        #if DEBUG
        if Self.isScreenshotMode { return nil }
        #endif
        do {
            if authToken?.isEmpty == false {
                return try await withAuthenticatedToken { token in
                    try await api.getCarLocation(baseURL: apiBaseURL, token: token, carID: carID).data
                }
            }
            return try await api.getCarLocation(baseURL: apiBaseURL, token: nil, carID: carID).data
        } catch {
            return nil
        }
    }

    /// Saves the exact spot a host marked. It goes to its own private table on
    /// the server, never onto the listing.
    func saveCarPin(carID: String, pin: CarPinDTO) async throws {
        _ = try await withAuthenticatedToken { token in
            try await api.saveCarPin(baseURL: apiBaseURL, token: token, carID: carID, pin: pin)
        }
    }

    func refreshReferenceData() async {
        do {
            async let locationsTask = api.getLocations(baseURL: apiBaseURL)
            async let catalogTask = api.getCarCatalog(baseURL: apiBaseURL)
            let (locations, catalog) = try await (locationsTask, catalogTask)

            var regions = locations.data ?? [:]
            if regions.isEmpty {
                regions = MockDataService.citiesByRegion
            }

            let makes = catalog.makes.map(\.name)
            let modelsByMake = Dictionary(
                uniqueKeysWithValues: catalog.makes.map { make in
                    (make.name, make.models.map(\.name))
                }
            )

            referenceData = ReferenceDataCatalog(
                regionsByCity: regions,
                makes: makes,
                modelsByMake: modelsByMake
            )
            MockDataService.setRuntimeReferenceData(
                regionsByCity: regions,
                makes: makes,
                modelsByMake: modelsByMake
            )
        } catch {
            // Keep offline fallback data.
        }
    }

    func checkAvailability(carID: String, start: Date, end: Date) async -> AvailabilitySnapshot? {
        #if DEBUG
        if Self.isScreenshotMode {
            return Self.screenshotAvailabilitySnapshot(start: start)
        }
        #endif

        let startDate = Self.dateOnlyFormatter.string(from: start)
        let endDate = Self.dateOnlyFormatter.string(from: end)
        do {
            let response = try await api.getAvailability(
                baseURL: apiBaseURL,
                carID: carID,
                startDate: startDate,
                endDate: endDate
            )
            return AvailabilitySnapshot(
                blockedDates: response.blockedDates ?? [],
                available: response.available ?? false,
                reason: response.reason
            )
        } catch {
            syncErrorMessage = errorMessage(error, fallback: "Unable to check availability.")
            return nil
        }
    }

    func loadListingPhotos(carID: String) async throws -> ([CarListingPhoto], Int) {
        let response = try await withAuthenticatedToken { token in
            try await api.getCarPhotos(baseURL: apiBaseURL, token: token, carID: carID)
        }
        let photos = response.data.map { CarListingPhoto(id: $0.id, url: $0.url) }
        let maxPhotos = max(response.meta?.max_photos ?? 7, 1)
        return (photos, maxPhotos)
    }

    func uploadListingPhoto(
        carID: String,
        fileData: Data,
        fileName: String,
        mimeType: String,
        replacePhotoID: String? = nil
    ) async throws -> CarListingPhoto {
        let response = try await withAuthenticatedToken { token in
            try await api.uploadCarPhoto(
                baseURL: apiBaseURL,
                token: token,
                carID: carID,
                fileData: fileData,
                fileName: fileName,
                mimeType: mimeType,
                replacePhotoID: replacePhotoID
            )
        }
        guard let photo = response.data else {
            throw APIError(message: "Photo upload succeeded but no photo record was returned.")
        }
        return CarListingPhoto(id: photo.id, url: photo.url)
    }

    func deleteListingPhoto(carID: String, photoID: String) async throws {
        try await withAuthenticatedToken { token in
            try await api.deleteCarPhoto(baseURL: apiBaseURL, token: token, carID: carID, photoID: photoID)
        }
    }

    func saveAvailabilityWindow(
        carID: String,
        startDate: String,
        endDate: String,
        available: Bool
    ) async throws {
        _ = try await withAuthenticatedToken { token in
            try await api.saveAvailabilityWindow(
                baseURL: apiBaseURL,
                token: token,
                carID: carID,
                startDate: startDate,
                endDate: endDate,
                available: available
            )
        }
    }

    func saveRecurringAvailabilityBlocks(
        carID: String,
        startDate: String,
        endDate: String,
        repeatDays: [String]
    ) async throws {
        _ = try await withAuthenticatedToken { token in
            try await api.saveRecurringAvailabilityBlocks(
                baseURL: apiBaseURL,
                token: token,
                carID: carID,
                startDate: startDate,
                endDate: endDate,
                repeatDays: repeatDays
            )
        }
    }

    // MARK: - Session

    private func signInRemote(email: String, password: String, onSuccess: @escaping () -> Void = {}) async {
        isSyncingRemote = true
        syncErrorMessage = nil
        loginErrorAlertMessage = nil
        authInfoMessage = nil
        signupConfirmationPromptMessage = nil
        loginNeedsEmailVerification = false
        defer { isSyncingRemote = false }

        do {
            let session = try await api.login(baseURL: apiBaseURL, email: email, password: password)
            try await establishAuthenticatedSession(
                from: session,
                missingSessionMessage: "Login succeeded without an active session."
            )
            onSuccess()
        } catch {
            if shouldAutoSwitchToProductionBaseURL(after: error) {
                switchToProductionBaseURL()
                do {
                    let session = try await api.login(baseURL: apiBaseURL, email: email, password: password)
                    try await establishAuthenticatedSession(
                        from: session,
                        missingSessionMessage: "Login succeeded without an active session."
                    )
                    onSuccess()
                    return
                } catch {
                    loginNeedsEmailVerification = isUnverifiedEmailError(error)
                    loginErrorAlertMessage = loginErrorMessage(error)
                    return
                }
            }
            loginNeedsEmailVerification = isUnverifiedEmailError(error)
            loginErrorAlertMessage = loginErrorMessage(error)
        }
    }

    private func signUpRemote(
        firstName: String,
        lastName: String,
        email: String,
        city: String,
        region: String,
        password: String
    ) async {
        isSyncingRemote = true
        syncErrorMessage = nil
        authInfoMessage = nil
        signupConfirmationPromptMessage = nil
        defer { isSyncingRemote = false }

        do {
            _ = try await api.signup(
                baseURL: apiBaseURL,
                firstName: firstName,
                lastName: lastName,
                email: email,
                password: password,
                city: city,
                region: region
            )
            let confirmationMessage = "Account created. Check your inbox/spam for verification email, then log in."
            authInfoMessage = confirmationMessage
            signupConfirmationPromptMessage = confirmationMessage
            return
        } catch {
            if shouldAutoSwitchToProductionBaseURL(after: error) {
                switchToProductionBaseURL()
                do {
                    _ = try await api.signup(
                        baseURL: apiBaseURL,
                        firstName: firstName,
                        lastName: lastName,
                        email: email,
                        password: password,
                        city: city,
                        region: region
                    )
                    let confirmationMessage = "Account created. Check your inbox/spam for verification email, then log in."
                    authInfoMessage = confirmationMessage
                    signupConfirmationPromptMessage = confirmationMessage
                    return
                } catch {
                    syncErrorMessage = errorMessage(error, fallback: "Unable to sign up.")
                    return
                }
            }
            syncErrorMessage = errorMessage(error, fallback: "Unable to sign up.")
        }
    }

    private func resendSignupConfirmationRemote(email: String) async {
        isSyncingRemote = true
        syncErrorMessage = nil
        authInfoMessage = nil
        defer { isSyncingRemote = false }

        do {
            try await api.resendSignupConfirmation(baseURL: apiBaseURL, email: email)
            authInfoMessage = "Verification email sent. Check inbox/spam."
        } catch {
            if shouldAutoSwitchToProductionBaseURL(after: error) {
                switchToProductionBaseURL()
                do {
                    try await api.resendSignupConfirmation(baseURL: apiBaseURL, email: email)
                    authInfoMessage = "Verification email sent. Check inbox/spam."
                    return
                } catch {
                    syncErrorMessage = errorMessage(error, fallback: "Unable to resend verification email.")
                    return
                }
            }
            syncErrorMessage = errorMessage(error, fallback: "Unable to resend verification email.")
        }
    }

    private func requestPasswordResetRemote(email: String) async {
        isSyncingRemote = true
        syncErrorMessage = nil
        authInfoMessage = nil
        defer { isSyncingRemote = false }

        do {
            try await api.requestPasswordReset(baseURL: apiBaseURL, email: email)
            authInfoMessage = "Password reset email sent. Check inbox/spam."
        } catch {
            if shouldAutoSwitchToProductionBaseURL(after: error) {
                switchToProductionBaseURL()
                do {
                    try await api.requestPasswordReset(baseURL: apiBaseURL, email: email)
                    authInfoMessage = "Password reset email sent. Check inbox/spam."
                    return
                } catch {
                    syncErrorMessage = errorMessage(error, fallback: "Unable to send password reset email.")
                    return
                }
            }
            syncErrorMessage = errorMessage(error, fallback: "Unable to send password reset email.")
        }
    }

    private func establishAuthenticatedSession(from session: MobileAuthSessionDTO, missingSessionMessage: String) async throws {
        guard let token = session.access_token, let user = session.user else {
            throw APIError(message: missingSessionMessage)
        }
        applySession(
            token: token,
            refreshToken: session.refresh_token,
            user: user,
            profile: session.profile,
            isHost: session.is_host,
            hostStatus: session.host_application_status ?? session.host_status
        )
        try await refreshCurrentUserContext()
        await refreshAllRemoteData()
        startPolling()
        await NotificationManager.shared.enableUserNotifications()
        await registerPushDeviceTokenIfAvailable()
        routePendingPushNotificationIfNeeded()
    }

    private func shouldAutoSwitchToProductionBaseURL(after error: Error) -> Bool {
        guard Self.isLoopbackBaseURL(apiBaseURL) else { return false }

        if let urlError = error as? URLError {
            switch urlError.code {
            case .cannotConnectToHost, .cannotFindHost, .networkConnectionLost, .notConnectedToInternet, .timedOut:
                return true
            default:
                break
            }
        }

        let nsError = error as NSError
        if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCannotConnectToHost {
            return true
        }

        return false
    }

    private func switchToProductionBaseURL() {
        let production = Self.canonicalBaseURL(Self.productionBaseURL)
        apiBaseURL = production
        defaults.set(production, forKey: apiBaseURLKey)
    }

    private func bootstrapSessionIfNeeded() async {
        guard authToken?.isEmpty == false else { return }
        isAuthenticated = true
        isGuestMode = false

        // An app opened after a while holds an expired token: renew it first.
        if let token = authToken, Self.tokenExpiresSoon(token) {
            _ = await refreshSession(replacing: token)
        }

        do {
            try await refreshCurrentUserContext()
            await refreshAllRemoteData()
            startPolling()
            await NotificationManager.shared.enableUserNotifications()
            await registerPushDeviceTokenIfAvailable()
            routePendingPushNotificationIfNeeded()
        } catch {
            if let apiError = error as? APIError, apiError.statusCode == 401 {
                let outcome = await refreshSession()
                if outcome == .unreachable {
                    // The network failed, not the session: stay signed in and try again later.
                    syncErrorMessage = Self.unreachableMessage
                    startPolling()
                    return
                }
                let refreshed = outcome == .refreshed
                if refreshed {
                    do {
                        try await refreshCurrentUserContext()
                        await refreshAllRemoteData()
                        startPolling()
                        await NotificationManager.shared.enableUserNotifications()
                        await registerPushDeviceTokenIfAvailable()
                        routePendingPushNotificationIfNeeded()
                        return
                    } catch {}
                }
                clearPersistedSession()
                isAuthenticated = false
                isGuestMode = false
                currentUser = .anonymousGuest
                hostApplication = nil
                hostApplicationStatus = nil
                hostAccessState = .unknown
                ownedCars = []
                resetRenterVerification()
                resetTermsOfService()
                resetAnnouncementState()
                hasSyncedOwnedCarsOnce = false
                stopPolling()
                stopRealtimeMessages()
                await refreshActiveAnnouncements()
                return
            }

            // Transient network/server failures should not force logout.
            syncErrorMessage = errorMessage(error, fallback: "Unable to sync account data right now.")
            startPolling()
        }
    }

    /// What came of trying to renew the session.
    private enum SessionRefreshOutcome {
        /// A new access token is stored.
        case refreshed
        /// The server refused the refresh token: the session really is over.
        case rejected
        /// The server could not be reached. The session may be fine; nobody is logged out for this.
        case unreachable
    }

    /// The refresh in flight, shared by every request that needs one. Refresh
    /// tokens are single-use: two refreshes racing with the same token can make
    /// the server revoke the whole session, which showed up as being logged out
    /// right after saving the profile.
    private var sessionRefreshTask: Task<SessionRefreshOutcome, Never>?

    /// Renews the session at most once at a time. `staleToken` is the access
    /// token the caller just failed with: if another request has already
    /// replaced it, there is nothing left to do.
    private func refreshSession(replacing staleToken: String? = nil) async -> SessionRefreshOutcome {
        if let staleToken, let current = authToken, !current.isEmpty, current != staleToken {
            return .refreshed
        }
        if let running = sessionRefreshTask {
            return await running.value
        }
        let task = Task { @MainActor in await self.performSessionRefresh() }
        sessionRefreshTask = task
        let outcome = await task.value
        sessionRefreshTask = nil
        return outcome
    }

    private func performSessionRefresh() async -> SessionRefreshOutcome {
        guard let refreshToken, !refreshToken.isEmpty else { return .rejected }
        let refreshed: MobileAuthSessionDTO
        do {
            refreshed = try await api.refreshToken(baseURL: apiBaseURL, refreshToken: refreshToken)
        } catch let apiError as APIError {
            if let status = apiError.statusCode, [400, 401, 403].contains(status) { return .rejected }
            return .unreachable
        } catch {
            return .unreachable
        }
        guard let token = refreshed.access_token, !token.isEmpty else { return .rejected }

        // Stored at once: the old refresh token is spent, so losing the new pair
        // to a failed follow-up request would end the session.
        self.authToken = token
        self.refreshToken = refreshed.refresh_token ?? refreshToken
        persistSession()

        do {
            let resolvedUser: MobileAuthUserDTO
            let resolvedProfile: ProfileDTO?
            if let user = refreshed.user {
                resolvedUser = user
                resolvedProfile = refreshed.profile
            } else {
                let me = try await api.getMe(baseURL: apiBaseURL, token: token)
                resolvedUser = me.user
                resolvedProfile = me.profile
            }
            applySession(
                token: token,
                refreshToken: self.refreshToken,
                user: resolvedUser,
                profile: resolvedProfile,
                isHost: refreshed.is_host,
                hostStatus: refreshed.host_application_status ?? refreshed.host_status
            )
        } catch {
            // The tokens are renewed; the profile catches up on the next sync.
        }
        return .refreshed
    }

    private func refreshAccessTokenIfPossible() async -> Bool {
        await refreshSession() == .refreshed
    }

    /// True when a server's answer means "your access token has expired". Our
    /// API says 401; file storage answers 400 or 403 with the reason in words.
    private static func isExpiredTokenError(_ error: APIError) -> Bool {
        if error.statusCode == 401 { return true }
        let text = error.message.lowercased()
        return text.contains("exp\" claim") || text.contains("exp claim") || text.contains("jwt expired")
            || text.contains("invalid jwt") || text.contains("token is expired")
    }

    /// True when the access token has run out, or will within a minute. Read
    /// from the token itself, so a request never has to fail first.
    private static func tokenExpiresSoon(_ token: String) -> Bool {
        let parts = token.split(separator: ".")
        guard parts.count == 3 else { return false }
        var payload = String(parts[1]).replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        while payload.count % 4 != 0 { payload.append("=") }
        guard let data = Data(base64Encoded: payload),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let expiry = (object["exp"] as? NSNumber)?.doubleValue else { return false }
        return expiry - Date().timeIntervalSince1970 < 60
    }

    private static let unreachableMessage = "We couldn't reach Hayame. Check your connection and try again."

    private func withAuthenticatedToken<T>(
        _ operation: (_ token: String) async throws -> T
    ) async throws -> T {
        guard var token = authToken, !token.isEmpty else {
            throw APIError(message: "Session expired. Please log in again.", statusCode: 401)
        }

        // Renew ahead of time. Photo uploads go straight to file storage, which
        // does not answer 401 for an expired token, so they used to fail with
        // a raw "exp claim" message instead of renewing.
        if Self.tokenExpiresSoon(token), await refreshSession(replacing: token) == .refreshed,
           let fresh = authToken, !fresh.isEmpty {
            token = fresh
        }

        do {
            return try await operation(token)
        } catch let apiError as APIError where Self.isExpiredTokenError(apiError) {
            switch await refreshSession(replacing: token) {
            case .unreachable:
                // Not a reason to log anyone out: the network is down, not the session.
                throw APIError(message: Self.unreachableMessage)
            case .rejected:
                let tokenStillValid = await canResolveCurrentUserWithToken(token)
                if tokenStillValid {
                    throw Self.readable(apiError)
                }
                expireSessionAfterUnauthorized()
                throw APIError(message: "Session expired. Please log in again.", statusCode: 401)
            case .refreshed:
                guard let retryToken = authToken, !retryToken.isEmpty else {
                    throw APIError(message: "Session expired. Please log in again.", statusCode: 401)
                }
                do {
                    return try await operation(retryToken)
                } catch let retryError as APIError where Self.isExpiredTokenError(retryError) {
                    let tokenStillValid = await canResolveCurrentUserWithToken(retryToken)
                    if tokenStillValid {
                        throw Self.readable(retryError)
                    }
                    expireSessionAfterUnauthorized()
                    throw APIError(message: "Session expired. Please log in again.", statusCode: 401)
                }
            }
        }
    }

    /// Never show a person the token's own error text.
    private static func readable(_ error: APIError) -> APIError {
        guard error.statusCode != 401, isExpiredTokenError(error) else { return error }
        return APIError(message: "Your session expired. Please try again.", statusCode: error.statusCode)
    }

    private func canResolveCurrentUserWithToken(_ token: String) async -> Bool {
        do {
            _ = try await api.getMe(baseURL: apiBaseURL, token: token)
            return true
        } catch let apiError as APIError {
            return apiError.statusCode != 401
        } catch {
            // Network/server errors should not force a local logout.
            return true
        }
    }

    private func expireSessionAfterUnauthorized() {
        returnToAuth()
        syncErrorMessage = "Session expired. Please log in again."
    }

    private func applySession(
        token: String,
        refreshToken: String?,
        user: MobileAuthUserDTO,
        profile: ProfileDTO?,
        isHost: Bool?,
        hostStatus: String?
    ) {
        self.authToken = token
        self.refreshToken = refreshToken
        persistSession()

        isAuthenticated = true
        isGuestMode = false
        currentUser = mapUserProfile(user: user, profile: profile, isHost: false, fallbackAvatar: currentUser.avatar)
        persistCachedUserSnapshot()
        currentUser.role = .guest
        hasSyncedOwnedCarsOnce = false
        hasSyncedBookingsOnce = false
        hasSyncedConversationsOnce = false
        let normalizedHostStatus = hostStatus?.lowercased()
        hostApplicationStatus = normalizedHostStatus
        hostAccessState = resolveHostAccess(isHost: isHost ?? false, status: normalizedHostStatus)
        if hostAccessState != .host {
            hostModeEnabled = false
        }
        if hostAccessState == .host {
            currentUser.role = .host
        }

        if let hostStatus = normalizedHostStatus {
            hostApplication = HostApplication(
                id: hostApplication?.id ?? UUID().uuidString,
                fullName: hostApplication?.fullName ?? currentUser.fullName,
                phone: hostApplication?.phone ?? currentUser.phone,
                region: hostApplication?.region ?? currentUser.region,
                city: hostApplication?.city ?? currentUser.city,
                idType: hostApplication?.idType ?? "Ghana Card",
                idNumber: hostApplication?.idNumber ?? "",
                experience: hostApplication?.experience ?? "",
                fleetSize: hostApplication?.fleetSize ?? 1,
                note: hostApplication?.note ?? "",
                status: mapHostStatus(hostStatus),
                rejectionReason: hostApplication?.rejectionReason,
                idFrontPath: hostApplication?.idFrontPath ?? "",
                idBackPath: hostApplication?.idBackPath ?? "",
                facePhotoURL: hostApplication?.facePhotoURL ?? currentUser.avatar
            )
        }
    }

    private func refreshCurrentUserContext() async throws {
        let me = try await withAuthenticatedToken { token in
            try await api.getMe(baseURL: apiBaseURL, token: token)
        }
        currentUser = mapUserProfile(user: me.user, profile: me.profile, isHost: false, fallbackAvatar: currentUser.avatar)
        persistCachedUserSnapshot()
        currentUser.role = .guest

        if let application = me.host_application {
            hostApplication = mapHostApplication(application)
        } else if let status = me.host_application_status ?? me.host_status {
            hostApplication = HostApplication(
                id: hostApplication?.id ?? UUID().uuidString,
                fullName: hostApplication?.fullName ?? currentUser.fullName,
                phone: hostApplication?.phone ?? currentUser.phone,
                region: hostApplication?.region ?? currentUser.region,
                city: hostApplication?.city ?? currentUser.city,
                idType: hostApplication?.idType ?? "Ghana Card",
                idNumber: hostApplication?.idNumber ?? "",
                experience: hostApplication?.experience ?? "",
                fleetSize: hostApplication?.fleetSize ?? 1,
                note: hostApplication?.note ?? "",
                status: mapHostStatus(status),
                rejectionReason: hostApplication?.rejectionReason,
                idFrontPath: hostApplication?.idFrontPath ?? "",
                idBackPath: hostApplication?.idBackPath ?? "",
                facePhotoURL: hostApplication?.facePhotoURL ?? currentUser.avatar
            )
        }

        hostApplicationStatus = (me.host_application_status ?? me.host_status)?.lowercased()
        hostAccessState = resolveHostAccess(isHost: false, status: hostApplicationStatus)
        if hostAccessState != .host {
            hostModeEnabled = false
        }

        isAuthenticated = true
        if let avatarURL = RemoteImageURLResolver.resolve(currentUser.avatar) {
            await RemoteImagePipeline.shared.prefetch(
                urls: [avatarURL],
                limit: 1,
                targetPixelSize: CGSize(width: 160, height: 160),
                maxConcurrent: 1
            )
        }
        await syncHostApplication()
    }

    /// Bucket a cedi amount rather than reporting it exactly. Must stay in step
    /// with priceBucket() in src/lib/analytics/events.ts, or web and iOS rows
    /// will not aggregate together on the dashboard.
    static func analyticsPriceBucket(_ amountGhs: Double) -> String {
        guard amountGhs.isFinite, amountGhs >= 0 else { return "unknown" }
        switch amountGhs {
        case ..<200: return "0-199"
        case ..<500: return "200-499"
        case ..<1000: return "500-999"
        case ..<2000: return "1000-1999"
        case ..<5000: return "2000-4999"
        default: return "5000+"
        }
    }

    /// Hand the analytics service the two things it needs, as closures, so it
    /// never has to reach into AppState (and `authToken` can stay private).
    private func configureAnalytics() {
        AnalyticsService.shared.baseURLProvider = { [weak self] in
            self?.apiBaseURL ?? Self.productionBaseURL
        }
        AnalyticsService.shared.tokenProvider = { [weak self] in
            self?.authToken
        }
    }

    private func restorePersistedSession() {
        let persistedAuthToken = defaults.string(forKey: authTokenKey)?.trimmingCharacters(in: .whitespacesAndNewlines)
        let persistedRefreshToken = defaults.string(forKey: refreshTokenKey)?.trimmingCharacters(in: .whitespacesAndNewlines)
        authToken = (persistedAuthToken?.isEmpty == false) ? persistedAuthToken : nil
        refreshToken = (persistedRefreshToken?.isEmpty == false) ? persistedRefreshToken : nil
        if authToken != nil {
            isAuthenticated = true
            isGuestMode = false
            currentUser.role = .guest
            restoreCachedUserSnapshot()
        }
    }

    private func persistSession() {
        defaults.set(authToken, forKey: authTokenKey)
        defaults.set(refreshToken, forKey: refreshTokenKey)
    }

    private func clearPersistedSession() {
        authToken = nil
        refreshToken = nil
        defaults.removeObject(forKey: authTokenKey)
        defaults.removeObject(forKey: refreshTokenKey)
        defaults.removeObject(forKey: cachedUserNameKey)
        defaults.removeObject(forKey: cachedUserAvatarKey)
    }

    private func persistCachedUserSnapshot(allowAvatarClear: Bool = false) {
        let name = currentUser.fullName.trimmingCharacters(in: .whitespacesAndNewlines)
        let avatar = currentUser.avatar?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""

        if !name.isEmpty {
            defaults.set(name, forKey: cachedUserNameKey)
        }
        if !avatar.isEmpty {
            defaults.set(avatar, forKey: cachedUserAvatarKey)
        } else if allowAvatarClear {
            defaults.removeObject(forKey: cachedUserAvatarKey)
        }
    }

    private func restoreCachedUserSnapshot() {
        let cachedName = defaults.string(forKey: cachedUserNameKey)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let cachedAvatar = defaults.string(forKey: cachedUserAvatarKey)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""

        if !cachedName.isEmpty {
            currentUser.fullName = cachedName
        }
        if !cachedAvatar.isEmpty {
            currentUser.avatar = cachedAvatar
        }
    }

    private func resetAnnouncementState() {
        notificationPreferences = .defaults
        pendingAnnouncements = []
        activeAnnouncement = nil
    }

    private func seenAnnouncementIDs() -> Set<String> {
        Set(defaults.stringArray(forKey: seenAnnouncementIDsKey) ?? [])
    }

    private func markAnnouncementSeenLocally(_ announcementID: String) {
        let trimmed = announcementID.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        var ids = seenAnnouncementIDs()
        ids.insert(trimmed)
        defaults.set(Array(ids).sorted(), forKey: seenAnnouncementIDsKey)
    }

    private func ensureFirstLaunchTimestamp() {
        guard defaults.object(forKey: firstLaunchAtKey) == nil else { return }
        defaults.set(Date().timeIntervalSince1970, forKey: firstLaunchAtKey)
    }

    private func firstLaunchAt() -> Date {
        ensureFirstLaunchTimestamp()
        let seconds = defaults.double(forKey: firstLaunchAtKey)
        guard seconds > 0 else {
            let now = Date()
            defaults.set(now.timeIntervalSince1970, forKey: firstLaunchAtKey)
            return now
        }
        return Date(timeIntervalSince1970: seconds)
    }

    // MARK: - Sync

    /// A push arrived while the app was open (or was just tapped): refresh the
    /// data it talks about so the screen catches up without a relaunch.
    func refreshAfterPush(userInfo: [AnyHashable: Any]) async {
        guard isAuthenticated else { return }
        let nested = userInfo["data"] as? [AnyHashable: Any]
        let rawType = (userInfo["type"] as? String) ?? (nested?["type"] as? String) ?? ""
        switch rawType.lowercased() {
        case "listing_status":
            await syncOwnedCars()
            await syncPublicCars()
        case "renter_verification":
            await refreshRenterVerification(force: true)
        default:
            await syncBookings()
            await syncConversations()
            await syncOwnedCars()
        }
    }

    /// Returning to the foreground: pick up decisions and bookings that came
    /// in while the app was away. Throttled, as iOS fires this on every switch.
    func refreshOnForeground() async {
        guard isAuthenticated else { return }
        if let last = lastForegroundRefreshAt, Date().timeIntervalSince(last) < 15 { return }
        lastForegroundRefreshAt = Date()
        if hostAccessState == .host || !ownedCars.isEmpty {
            await syncOwnedCars()
        }
        await syncBookings()
        await syncConversations()
    }

    /// The service fee shown in a price breakdown, in whole cedis.
    ///
    /// Hayame keeps `platformFeePercent` of the rental. The payment processor
    /// then takes `paymentFeePercent` of the whole payment (rental, extras,
    /// deposit and the fee itself), so the fee is worked out backwards to
    /// cover that: the same sum the server uses, so the total shown here is
    /// the total charged.
    ///
    /// - Parameter extras: everything else in the payment apart from the
    ///   rental and this fee: insurance, delivery, surcharge and deposit.
    func platformFee(forSubtotal subtotal: Int, extras: Int) -> Int {
        let share = Double(subtotal) * platformFeePercent / 100
        let rate = paymentFeePercent / 100
        guard rate > 0, rate < 0.5 else { return Int(share) }
        let fee = (share + rate * Double(subtotal + max(extras, 0))) / (1 - rate)
        return Int(fee.rounded())
    }

    private func applyPlatformFee(from meta: CarsMetaDTO?) {
        // A current server sends Hayame's share and the processor's percentage
        // separately; an older one sends a single percentage of the rental.
        let share = meta?.service_fee_percent?.doubleValue
        let payment = meta?.payment_fee_percent?.doubleValue
        if let share, let payment, share.isFinite, payment.isFinite, share >= 0, share <= 100, payment >= 0, payment < 20 {
            if platformFeePercent != share {
                platformFeePercent = share
                defaults.set(share, forKey: "hayame.platform_fee_percent")
            }
            if paymentFeePercent != payment {
                paymentFeePercent = payment
                defaults.set(payment, forKey: "hayame.payment_fee_percent")
            }
            return
        }
        guard let value = meta?.platform_fee_percent?.doubleValue,
              value.isFinite, value >= 0, value <= 100 else { return }
        if paymentFeePercent != 0 {
            paymentFeePercent = 0
            defaults.set(0.0, forKey: "hayame.payment_fee_percent")
        }
        guard platformFeePercent != value else { return }
        platformFeePercent = value
        defaults.set(value, forKey: "hayame.platform_fee_percent")
    }

    func refreshAllRemoteData() async {
        #if DEBUG
        if Self.isScreenshotMode { return }
        #endif

        guard isAuthenticated else {
            await syncPublicCars()
            await refreshActiveAnnouncements()
            return
        }

        isSyncingRemote = true
        defer { isSyncingRemote = false }

        // Alongside the rest, so the agreement (when one is due) does not wait
        // for every other sync to finish first.
        async let termsRefresh: Void = refreshTermsOfService(force: true)

        await refreshReferenceData()
        await syncPublicCars()
        await loadNotificationPreferences()
        await refreshActiveAnnouncements()
        await syncOwnedCars()
        await syncFavorites()
        await syncBookings()
        await syncConversations()
        await syncHostApplication()
        await syncHostReviews()
        await refreshPendingCheckout(force: true)
        await refreshRenterVerification(force: true)
        await termsRefresh
    }

    private func loadNotificationPreferences() async {
        guard isAuthenticated else {
            notificationPreferences = .defaults
            return
        }

        do {
            let response = try await withAuthenticatedToken { token in
                try await api.getNotificationPreferences(baseURL: apiBaseURL, token: token)
            }
            notificationPreferences = NotificationPreferences(dto: response.data)
        } catch {
            syncErrorMessage = errorMessage(error, fallback: "Unable to load notification settings.")
        }
    }

    private func refreshActiveAnnouncements() async {
        do {
            let trimmedToken = authToken?.trimmingCharacters(in: .whitespacesAndNewlines)
            let resolvedToken = (trimmedToken?.isEmpty == false) ? trimmedToken : nil

            let response: AppAnnouncementsEnvelopeDTO
            do {
                response = try await api.getAnnouncements(baseURL: apiBaseURL, token: resolvedToken)
            } catch let apiError as APIError where apiError.statusCode == 401 {
                response = try await api.getAnnouncements(baseURL: apiBaseURL, token: nil)
            }

            let locallySeen = seenAnnouncementIDs()
            let installedAfter = firstLaunchAt()
            pendingAnnouncements = response.data.compactMap(AppAnnouncement.init).filter { announcement in
                announcement.shouldDisplay(locallySeen: locallySeen, installedAfter: installedAfter)
            }
            if activeAnnouncement?.delivery == "push" {
                return
            }
            activeAnnouncement = pendingAnnouncements.first
        } catch {
            if activeAnnouncement == nil {
                pendingAnnouncements = []
            }
        }
    }

    private func syncPublicCars() async {
        guard !isSyncingCars else { return }
        isSyncingCars = true
        defer { isSyncingCars = false }
        if cars.isEmpty {
            publicCarsLoadState = .loading
        }

        do {
            let response: CarsEnvelopeDTO
            if let token = authToken, !token.isEmpty {
                do {
                    response = try await api.getCars(baseURL: apiBaseURL, token: token)
                } catch {
                    guard shouldRetryPublicCarsWithoutToken(after: error) else { throw error }
                    response = try await api.getCars(baseURL: apiBaseURL, token: nil)
                }
            } else {
                response = try await api.getCars(baseURL: apiBaseURL, token: nil)
            }
            await applyPublicCars(response)
        } catch {
            publicCarsLoadState = cars.isEmpty ? .error(errorMessage(error, fallback: "Unable to load listings.")) : .loaded
        }
    }

    private func shouldRetryPublicCarsWithoutToken(after error: Error) -> Bool {
        guard let apiError = error as? APIError else { return false }
        if apiError.statusCode == 401 || apiError.statusCode == 403 {
            return true
        }

        let lowered = apiError.message.lowercased()
        return lowered.contains("jwt") || lowered.contains("unauthorized") || lowered.contains("token")
    }

    private func applyPublicCars(_ response: CarsEnvelopeDTO) async {
        applyPlatformFee(from: response.meta)
        cars = response.data.map(mapCar)
        publicCarsLoadState = cars.isEmpty ? .empty : .loaded

        let imageURLs = cars.prefix(24).compactMap { car in
            RemoteImageURLResolver.resolve(car.imageNames.first)
        }
        let avatarURLs = cars.prefix(24).compactMap { car in
            RemoteImageURLResolver.resolve(car.hostAvatar)
        }
        await RemoteImagePipeline.shared.prefetch(
            urls: imageURLs,
            limit: 24,
            targetPixelSize: CGSize(width: 560, height: 400),
            maxConcurrent: 4
        )
        await RemoteImagePipeline.shared.prefetch(
            urls: avatarURLs,
            limit: 24,
            targetPixelSize: CGSize(width: 140, height: 140),
            maxConcurrent: 3
        )
    }

    private func syncOwnedCars() async {
        guard isAuthenticated else { return }
        do {
            let previousByID = Dictionary(uniqueKeysWithValues: ownedCars.map { ($0.id, $0.approvalStatus.lowercased()) })
            let response = try await withAuthenticatedToken { token in
                try await api.getMyCars(baseURL: apiBaseURL, token: token)
            }
            applyPlatformFee(from: response.meta)
            let mapped = response.data.map(mapCar)
            ownedCars = mapped
            if hasSyncedOwnedCarsOnce {
                // The server already pushes listing decisions to this device;
                // a local notice on top would be a duplicate.
                if !NotificationManager.shared.shouldUseRemotePushDelivery {
                    await notifyOnOwnedListingApprovalChanges(previous: previousByID, current: mapped)
                }
            } else {
                hasSyncedOwnedCarsOnce = true
            }
        } catch {
            // Keep last known data
        }
    }

    private func syncFavorites() async {
        guard isAuthenticated else {
            favoriteCarIDs = []
            favoritesLoadState = .idle
            return
        }
        if favoriteCarIDs.isEmpty {
            favoritesLoadState = .loading
        }
        do {
            let response = try await withAuthenticatedToken { token in
                try await api.getFavorites(baseURL: apiBaseURL, token: token)
            }
            favoriteCarIDs = Set(response.data.map { $0.car_id })
            favoritesLoadState = favoriteCarIDs.isEmpty ? .empty : .loaded
        } catch {
            favoritesLoadState = favoriteCarIDs.isEmpty ? .error(errorMessage(error, fallback: "Unable to load favorites.")) : .loaded
        }
    }

    private func syncBookings() async {
        guard isAuthenticated else { return }
        if renterBookings.isEmpty && hostBookings.isEmpty {
            bookingsLoadState = .loading
        }
        do {
            let previousByID = (renterBookings + hostBookings).reduce(into: [String: Booking]()) { partialResult, booking in
                partialResult[booking.id] = booking
            }
            let response = try await withAuthenticatedToken { token in
                try await api.getBookings(baseURL: apiBaseURL, token: token)
            }
            let mapped = response.data.map(mapBooking)
            let nextRenter = mapped.filter { $0.renterID == currentUser.id }
            let nextHost = mapped.filter { $0.hostID == currentUser.id }
            renterBookings = nextRenter
            hostBookings = nextHost
            bookingsLoadState = (nextRenter.isEmpty && nextHost.isEmpty) ? .empty : .loaded

            let nextByID = (nextRenter + nextHost).reduce(into: [String: Booking]()) { partialResult, booking in
                partialResult[booking.id] = booking
            }
            if hasSyncedBookingsOnce {
                await notifyOnBookingChanges(previous: previousByID, next: nextByID)
            } else {
                hasSyncedBookingsOnce = true
            }
        } catch {
            bookingsLoadState = (renterBookings.isEmpty && hostBookings.isEmpty) ? .error(errorMessage(error, fallback: "Unable to load bookings.")) : .loaded
        }
    }

    private func syncConversations() async {
        guard isAuthenticated else { return }
        guard !isSyncingConversations else { return }
        isSyncingConversations = true
        defer { isSyncingConversations = false }
        if conversations.isEmpty {
            conversationsLoadState = .loading
        }

        do {
            let previousUnread = conversations.reduce(into: [String: Int]()) { partialResult, conversation in
                partialResult[conversation.id] = conversation.unreadCount
            }
            let response = try await withAuthenticatedToken { token in
                try await api.getConversations(baseURL: apiBaseURL, token: token)
            }
            let mapped = response.data.map(mapConversation)
            conversations = mapped.sorted { $0.updatedAt > $1.updatedAt }
            conversationsLoadState = conversations.isEmpty ? .empty : .loaded
            let avatarURLs = conversations.prefix(80).compactMap { conversation in
                RemoteImageURLResolver.resolve(conversation.participantAvatar)
            }
            await RemoteImagePipeline.shared.prefetch(
                urls: avatarURLs,
                limit: 80,
                targetPixelSize: CGSize(width: 140, height: 140),
                maxConcurrent: 6
            )

            if hasSyncedConversationsOnce {
                await notifyOnConversationChanges(previousUnread: previousUnread, current: conversations)
            } else {
                hasSyncedConversationsOnce = true
            }
        } catch {
            conversationsLoadState = conversations.isEmpty ? .error(errorMessage(error, fallback: "Unable to load conversations.")) : .loaded
        }
    }

    private func loadMessages(for conversationID: String, markRead: Bool, incremental: Bool = false) async {
        guard isAuthenticated else { return }
        guard !loadingConversationIDs.contains(conversationID) else { return }
        loadingConversationIDs.insert(conversationID)
        defer { loadingConversationIDs.remove(conversationID) }
        do {
            let since = incremental
                ? lastServerMessageDateByConversationID[conversationID].map(Self.iso8601WithFractional.string(from:))
                : nil
            let response = try await withAuthenticatedToken { token in
                try await api.getMessages(
                    baseURL: apiBaseURL,
                    token: token,
                    conversationID: conversationID,
                    markRead: markRead,
                    since: since,
                    limit: 200
                )
            }
            let participant = participantName(for: conversationID)
            let mappedServerMessages = response.data.map {
                mapMessage($0, participantName: participant)
            }
            mergeServerMessages(
                conversationID: conversationID,
                serverMessages: mappedServerMessages,
                isIncremental: incremental
            )

            if markRead, let idx = conversations.firstIndex(where: { $0.id == conversationID }) {
                conversations[idx].unreadCount = 0
            }
        } catch {
            // Keep local messages
        }
    }

    private func syncHostApplication() async {
        guard isAuthenticated else { return }
        do {
            let status = try await withAuthenticatedToken { token in
                try await api.getHostStatus(baseURL: apiBaseURL, token: token)
            }
            let resolvedStatus = (status.host_application_status ?? status.status)?.lowercased()
            hostApplicationStatus = resolvedStatus
            hostAccessState = resolveHostAccess(isHost: status.is_host, status: resolvedStatus)
            if hostAccessState != .host {
                hostModeEnabled = false
            }
            currentUser.role = hostAccessState == .host ? .host : .guest

            if let statusRaw = resolvedStatus {
                let mappedStatus = mapHostStatus(statusRaw)
                if let current = hostApplication {
                    hostApplication = HostApplication(
                        id: current.id,
                        fullName: current.fullName,
                        phone: current.phone,
                        region: current.region,
                        city: current.city,
                        idType: current.idType,
                        idNumber: current.idNumber,
                        experience: current.experience,
                        fleetSize: current.fleetSize,
                        note: current.note,
                        status: mappedStatus,
                        rejectionReason: current.rejectionReason,
                        idFrontPath: current.idFrontPath,
                        idBackPath: current.idBackPath,
                        facePhotoURL: current.facePhotoURL
                    )
                } else {
                    hostApplication = HostApplication(
                        id: UUID().uuidString,
                        fullName: currentUser.fullName,
                        phone: currentUser.phone,
                        region: currentUser.region,
                        city: currentUser.city,
                        idType: "Ghana Card",
                        idNumber: "",
                        experience: "",
                        fleetSize: 1,
                        note: "",
                        status: mappedStatus,
                        rejectionReason: nil,
                        idFrontPath: "",
                        idBackPath: "",
                        facePhotoURL: currentUser.avatar
                    )
                }
            }
        } catch {}

        do {
            let application = try await withAuthenticatedToken { token in
                try await api.getHostApplication(baseURL: apiBaseURL, token: token)
            }
            if let data = application.data {
                let mappedApplication = mapHostApplication(data)
                hostApplication = mappedApplication

                switch mappedApplication.status {
                case .approved:
                    hostApplicationStatus = "approved"
                    hostAccessState = .host
                    currentUser.role = .host
                case .pending:
                    if hostAccessState != .host {
                        hostApplicationStatus = "pending"
                        hostAccessState = .pending
                        hostModeEnabled = false
                        currentUser.role = .guest
                    }
                case .rejected:
                    if hostAccessState != .host {
                        hostApplicationStatus = "rejected"
                        hostAccessState = .renter
                        hostModeEnabled = false
                        currentUser.role = .guest
                    }
                case .draft:
                    if hostAccessState != .host {
                        hostApplicationStatus = "draft"
                        if hostAccessState == .unknown {
                            hostAccessState = .renter
                        }
                        hostModeEnabled = false
                        currentUser.role = .guest
                    }
                }
            }
        } catch {}
    }

    private func syncHostReviews() async {
        guard isAuthenticated else { return }
        guard currentUser.role == .admin || hostAccessState == .host else { return }
        do {
            let response = try await withAuthenticatedToken { token in
                try await api.getHostReviews(baseURL: apiBaseURL, token: token)
            }
            hostReviews = response.data.map(mapReview)
            let grouped = Dictionary(grouping: hostReviews, by: \.carID)
            listingReviewsByCarID.merge(grouped) { _, new in new }
        } catch {
            // Keep last known reviews
        }
    }

    // MARK: - Host Application

    private func submitHostApplicationRemote(_ application: HostApplication) async -> Bool {
        guard authToken != nil else {
            syncErrorMessage = "Log in to submit a host application."
            return false
        }

        do {
            var payload: [String: Any] = [
                "full_name": application.fullName,
                "phone": application.phone,
                "region": application.region,
                "city": application.city,
                "id_type": application.idType,
                "id_number": application.idNumber,
                "experience": application.experience,
                "fleet_size": application.fleetSize,
                "note": application.note
            ]
            if !application.idFrontPath.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                payload["id_front_path"] = application.idFrontPath
            }
            if !application.idBackPath.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                payload["id_back_path"] = application.idBackPath
            }
            let response = try await withAuthenticatedToken { token in
                try await api.submitHostApplication(baseURL: apiBaseURL, token: token, payload: payload)
            }
            if let data = response.data {
                hostApplication = mapHostApplication(data)
            } else {
                hostApplication = application
                hostApplication?.status = .pending
            }
            hostAccessState = .pending
            hostApplicationStatus = "pending"
            syncErrorMessage = nil
            await syncHostApplication()
            return true
        } catch {
            if let apiError = error as? APIError,
               apiError.statusCode == 409 || apiError.message.localizedCaseInsensitiveContains("already pending") {
                hostAccessState = .pending
                hostApplicationStatus = "pending"
                syncErrorMessage = nil
                await syncHostApplication()
                return true
            }
            syncErrorMessage = errorMessage(error, fallback: "Unable to submit host application.")
            await syncHostApplication()
            return false
        }
    }

    // MARK: - Local Helpers

    @discardableResult
    private func appendLocalMessage(
        conversationID: String,
        body: String,
        mine: Bool,
        senderName: String,
        messageID: String = "local-msg-\(UUID().uuidString)",
        createdAt: Date = .now,
        deliveryState: ChatMessageDeliveryState = .sent
    ) -> String {
        let message = ChatMessage(
            id: messageID,
            conversationID: conversationID,
            senderID: mine ? currentUser.id : "",
            senderName: senderName,
            body: body,
            isMine: mine,
            createdAt: createdAt,
            deliveryState: deliveryState
        )

        var messages = messagesByConversation[conversationID, default: []]
        messages.append(message)
        messagesByConversation[conversationID] = normalizeMessages(messages)

        if let idx = conversations.firstIndex(where: { $0.id == conversationID }) {
            conversations[idx].lastMessagePreview = body
            conversations[idx].updatedAt = createdAt
            if !mine {
                conversations[idx].unreadCount += 1
            }
        }

        conversations.sort { $0.updatedAt > $1.updatedAt }
        return messageID
    }

    private func resolveLocalMessageSendSuccess(
        conversationID: String,
        messageID: String,
        serverMessage: ChatMessage
    ) {
        var messages = messagesByConversation[conversationID] ?? []
        if let idx = messages.firstIndex(where: { $0.id == messageID }) {
            messages[idx] = serverMessage
        } else if let idx = matchingLocalPendingIndex(for: serverMessage, in: messages) {
            messages[idx] = serverMessage
        } else if let idx = messages.firstIndex(where: { $0.id == serverMessage.id }) {
            messages[idx] = serverMessage
        } else {
            messages.append(serverMessage)
        }
        messagesByConversation[conversationID] = normalizeMessages(messages)
        updateLastServerCursor(for: conversationID, serverMessages: [serverMessage])
        updateConversationFromLatestMessage(conversationID)
    }

    private func updateLocalMessageDeliveryState(
        conversationID: String,
        messageID: String,
        state: ChatMessageDeliveryState
    ) {
        guard var messages = messagesByConversation[conversationID] else { return }
        guard let idx = messages.firstIndex(where: { $0.id == messageID }) else { return }
        messages[idx].deliveryState = state
        messagesByConversation[conversationID] = normalizeMessages(messages)
        updateConversationFromLatestMessage(conversationID)
    }

    private func mergeServerMessages(
        conversationID: String,
        serverMessages: [ChatMessage],
        isIncremental: Bool
    ) {
        let normalizedServer = serverMessages.map { message -> ChatMessage in
            var copy = message
            copy.deliveryState = .sent
            return copy
        }

        var merged: [ChatMessage]
        if isIncremental {
            merged = messagesByConversation[conversationID] ?? []
        } else {
            // Keep unresolved local sends but refresh server-backed history from source of truth.
            merged = (messagesByConversation[conversationID] ?? []).filter {
                isLocalMessageID($0.id) && $0.deliveryState != .sent
            }
        }

        for serverMessage in normalizedServer {
            if let exactIdx = merged.firstIndex(where: { $0.id == serverMessage.id }) {
                merged[exactIdx] = serverMessage
                continue
            }
            if let optimisticIdx = matchingLocalPendingIndex(for: serverMessage, in: merged) {
                merged[optimisticIdx] = serverMessage
                continue
            }
            merged.append(serverMessage)
        }

        messagesByConversation[conversationID] = normalizeMessages(merged)
        updateLastServerCursor(for: conversationID, serverMessages: normalizedServer)
        updateConversationFromLatestMessage(conversationID)
    }

    private func matchingLocalPendingIndex(for serverMessage: ChatMessage, in messages: [ChatMessage]) -> Int? {
        let tolerance: TimeInterval = 120
        return messages.enumerated()
            .filter { _, message in
                guard isLocalMessageID(message.id) else { return false }
                guard message.deliveryState != .sent else { return false }
                guard message.isMine == serverMessage.isMine else { return false }
                guard message.body == serverMessage.body else { return false }
                let delta = abs(message.createdAt.timeIntervalSince(serverMessage.createdAt))
                return delta <= tolerance
            }
            .min { lhs, rhs in
                let lhsDelta = abs(lhs.element.createdAt.timeIntervalSince(serverMessage.createdAt))
                let rhsDelta = abs(rhs.element.createdAt.timeIntervalSince(serverMessage.createdAt))
                return lhsDelta < rhsDelta
            }?
            .offset
    }

    private func normalizeMessages(_ messages: [ChatMessage]) -> [ChatMessage] {
        var byID: [String: ChatMessage] = [:]
        for message in messages {
            if let existing = byID[message.id] {
                byID[message.id] = preferredMessage(existing, message)
            } else {
                byID[message.id] = message
            }
        }
        return byID.values.sorted { lhs, rhs in
            if lhs.createdAt != rhs.createdAt {
                return lhs.createdAt < rhs.createdAt
            }
            return lhs.id < rhs.id
        }
    }

    private func preferredMessage(_ lhs: ChatMessage, _ rhs: ChatMessage) -> ChatMessage {
        let lhsRank = deliveryStateRank(lhs.deliveryState)
        let rhsRank = deliveryStateRank(rhs.deliveryState)
        if lhsRank != rhsRank {
            return lhsRank > rhsRank ? lhs : rhs
        }
        if lhs.createdAt != rhs.createdAt {
            return lhs.createdAt >= rhs.createdAt ? lhs : rhs
        }
        return rhs
    }

    private func deliveryStateRank(_ state: ChatMessageDeliveryState) -> Int {
        switch state {
        case .failed:
            return 0
        case .sending:
            return 1
        case .sent:
            return 2
        }
    }

    private func updateLastServerCursor(for conversationID: String, serverMessages: [ChatMessage]) {
        guard let latest = serverMessages.map(\.createdAt).max() else { return }
        let current = lastServerMessageDateByConversationID[conversationID]
        if let current, current >= latest { return }
        lastServerMessageDateByConversationID[conversationID] = latest
    }

    private func updateConversationFromLatestMessage(_ conversationID: String) {
        guard let latest = messagesByConversation[conversationID]?.last else { return }
        guard let idx = conversations.firstIndex(where: { $0.id == conversationID }) else { return }
        conversations[idx].lastMessagePreview = latest.body
        conversations[idx].updatedAt = latest.createdAt
        conversations.sort { $0.updatedAt > $1.updatedAt }
    }

    private func isLocalMessageID(_ messageID: String) -> Bool {
        messageID.hasPrefix(localMessagePrefix)
    }

    // MARK: - Mapping

    private func mapUserProfile(
        user: MobileAuthUserDTO,
        profile: ProfileDTO?,
        isHost: Bool,
        fallbackAvatar: String? = nil
    ) -> UserProfile {
        let metadata = user.user_metadata
        let firstName = profile?.first_name ?? metadataString(metadata, key: "first_name")
        let lastName = profile?.last_name ?? metadataString(metadata, key: "last_name")
        let fullName =
            profile?.full_name ??
            metadataString(metadata, key: "full_name") ??
            [firstName, lastName].compactMap { $0 }.joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines)
        let avatarURL = preferredAvatarURL(
            profile?.avatar_url,
            profile?.avatar,
            metadataString(metadata, key: "avatar_url"),
            metadataString(metadata, key: "avatar"),
            metadataString(metadata, key: "picture"),
            metadataString(metadata, key: "photo_url"),
            fallbackAvatar
        )
        let resolvedIsHost = isHost || (profile?.is_host ?? false)
        let canonicalAvatar = RemoteImageURLResolver.canonicalString(avatarURL)

        let resolvedCity = (profile?.city ?? metadataString(metadata, key: "city") ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let rawRegion = (profile?.region ?? metadataString(metadata, key: "region") ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let resolvedRegion = rawRegion.isEmpty ? "" : MockDataService.normalizedRegion(rawRegion)

        return UserProfile(
            id: user.id,
            fullName: fullName.isEmpty ? "Hayame User" : fullName,
            email: profile?.email ?? user.email ?? "",
            phone: profile?.phone ?? "",
            city: resolvedCity,
            region: resolvedRegion,
            avatar: canonicalAvatar,
            role: resolvedIsHost ? .host : .guest
        )
    }

    private func preferredAvatarURL(_ candidates: String?...) -> String? {
        for candidate in candidates {
            guard let canonical = RemoteImageURLResolver.canonicalString(candidate) else { continue }
            let lowered = canonical.lowercased()
            if lowered.hasSuffix("/favicon.ico") || lowered.contains("/favicon.ico?") {
                continue
            }
            return canonical
        }
        return nil
    }

    private func mapCar(_ dto: CarDTO) -> Car {
        let imageURLs = dto.car_photos?.compactMap { RemoteImageURLResolver.canonicalString($0.url) } ?? []
        let fallbackImage = RemoteImageURLResolver.canonicalString(dto.image_url)
        let imageNames = imageURLs.isEmpty ? [fallbackImage].compactMap { $0 } : imageURLs
        let owner = dto.owner
        let deliveryAvailable = dto.delivery_available ?? false
        var normalizedFeatures = (dto.features ?? []).map {
            $0.trimmingCharacters(in: .whitespacesAndNewlines)
        }.filter { !$0.isEmpty }
        if (dto.air_conditioning ?? false) &&
            !normalizedFeatures.contains(where: { $0.compare("Air Conditioning", options: .caseInsensitive) == .orderedSame }) {
            normalizedFeatures.insert("Air Conditioning", at: 0)
        }

        let idVerified = dto.id_verified ?? owner?.id_verified ?? false
        let hostName = dto.host_name ?? owner?.full_name ?? "Host"

        return Car(
            id: dto.id,
            ownerID: dto.owner_id ?? owner?.id ?? "",
            title: dto.title ?? "Untitled Car",
            year: max(dto.year?.intValue ?? dto.car_year?.intValue ?? 2018, 2000),
            brand: dto.brand ?? "",
            model: dto.model ?? "",
            city: dto.city ?? "Accra",
            region: MockDataService.normalizedRegion(dto.region ?? MockDataService.defaultRegion),
            latitude: dto.latitude?.doubleValue ?? dto.lat?.doubleValue,
            longitude: dto.longitude?.doubleValue ?? dto.lng?.doubleValue,
            dailyPrice: max(dto.daily_price?.intValue ?? 0, 0),
            rating: max(dto.avg_rating?.doubleValue ?? 0, 0),
            reviewsCount: max(dto.reviews_count?.intValue ?? 0, 0),
            type: dto.car_type ?? "Car",
            transmission: normalizeTransmission(dto.transmission),
            seats: max(dto.seats?.intValue ?? 4, 2),
            fuelType: normalizeFuel(dto.fuel_type),
            description: dto.description ?? "No description available.",
            features: normalizedFeatures,
            imageNames: imageNames,
            hostName: hostName,
            hostAvatar: RemoteImageURLResolver.canonicalString(dto.host_avatar ?? owner?.avatar_url),
            hostCity: owner?.city,
            hostVerified: idVerified,
            hostPhoneVerified: dto.phone_verified ?? owner?.phone_verified ?? idVerified,
            hostEmailVerified: dto.email_verified ?? owner?.email_verified ?? idVerified,
            hostLevel: humanizeHostLevel(dto.host_level ?? owner?.host_level),
            instantBook: dto.instant_book ?? false,
            deliveryAvailable: deliveryAvailable,
            allowOneDayBooking: dto.allow_one_day_booking ?? false,
            minTripDays: dto.min_trip_days.map { $0.intValue }.flatMap { $0 >= 1 ? $0 : nil },
            allowOutsideAccra: dto.allow_outside_accra ?? true,
            withDriver: dto.with_driver ?? false,
            airConditioning: dto.air_conditioning ?? false,
            deliveryFee: deliveryAvailable ? max(dto.delivery_fee?.intValue ?? 0, 0) : 0,
            insuranceFee: max(dto.insurance_fee?.intValue ?? 0, 0),
            depositAmount: max(dto.deposit_amount?.intValue ?? 0, 0),
            outsideAccraFee: max(dto.outside_accra_fee?.intValue ?? 0, 0),
            cancellationPolicy: humanizeCancellationPolicy(dto.cancellation_policy),
            approvalStatus: dto.approval_status ?? "approved",
            isAvailable: dto.is_available ?? true,
            favoritesCount: max(dto.favorites_count?.intValue ?? 0, 0),
            createdAt: parseDate(dto.created_at)
        )
    }

    private func mapBooking(_ dto: BookingDTO) -> Booking {
        let status = mapBookingStatus(dto.status)
        let paymentStatus = mapPaymentStatus(dto.payment_status)
        let rawTripRegion = dto.trip_use_region?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let normalizedTripRegion = rawTripRegion.isEmpty ? "" : MockDataService.normalizedRegion(rawTripRegion)
        let normalizedTripCity = dto.trip_use_city?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""

        return Booking(
            id: dto.id,
            carID: dto.car_id ?? "",
            renterID: dto.renter_id ?? "",
            hostID: dto.cars?.owner_id ?? "",
            conversationID: dto.conversation_id,
            carTitle: dto.cars?.title ?? "Car",
            carBrand: dto.cars?.brand?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "",
            carImageNames: ([dto.cars?.image_url].compactMap { $0 } + (dto.cars?.car_photos ?? []).compactMap(\.url))
                .filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty },
            renterName: dto.renter?.full_name ?? (dto.renter_id == currentUser.id ? currentUser.fullName : "Guest"),
            hostName: dto.cars?.owner?.full_name ?? "Host",
            startDate: parseDate(dto.start_date),
            endDate: parseDate(dto.end_date),
            status: status,
            paymentStatus: paymentStatus,
            totalPrice: max(dto.total_price?.intValue ?? 0, 0),
            deliveryAddress: dto.delivery_address ?? "",
            deliveryTime: dto.delivery_time ?? "",
            contactPhone: dto.contact_phone ?? "",
            deliveryNotes: dto.delivery_notes ?? "",
            tripUseRegion: normalizedTripRegion,
            tripUseCity: normalizedTripCity,
            tripUseAddress: dto.trip_use_address ?? "",
            tripOutsideAccra: dto.trip_outside_accra ?? false,
            dailyRate: max(dto.daily_rate?.intValue ?? 0, 0),
            subtotal: max(dto.subtotal?.intValue ?? 0, 0),
            platformFee: max(dto.platform_fee?.intValue ?? 0, 0),
            insuranceFee: max(dto.insurance_fee?.intValue ?? 0, 0),
            deliveryFee: max(dto.delivery_fee?.intValue ?? 0, 0),
            outsideAccraSurcharge: max(dto.outside_accra_surcharge?.intValue ?? 0, 0),
            depositAmount: max(dto.deposit_amount?.intValue ?? 0, 0),
            paymentReference: dto.payment_reference,
            rejectionReason: dto.rejection_reason,
            createdAt: parseDate(dto.created_at),
            carReceivedAt: (dto.car_received_at?.isEmpty == false) ? parseDate(dto.car_received_at) : nil,
            awaitingCarReceived: dto.awaiting_car_received ?? false,
            canConfirmCarReceived: dto.can_confirm_car_received ?? false
        )
    }

    private func mapConversation(_ dto: ConversationDTO) -> Conversation {
        let fallbackAvatar = cars.first(where: {
            ($0.ownerID == (dto.other_user?.id ?? "")) ||
            (!$0.hostName.isEmpty &&
                $0.hostName.caseInsensitiveCompare(dto.other_user?.name ?? "") == .orderedSame)
        })?.hostAvatar

        return Conversation(
            id: dto.id,
            participantID: dto.other_user?.id,
            carID: dto.car_id,
            participantName: dto.other_user?.name ?? "User",
            participantAvatar: RemoteImageURLResolver.canonicalString(dto.other_user?.avatar ?? fallbackAvatar),
            lastMessagePreview: dto.last_message_preview ?? "",
            updatedAt: parseDate(dto.last_message_at ?? dto.created_at),
            unreadCount: max(dto.unread_count ?? 0, 0)
        )
    }

    private func mapMessage(_ dto: MessageDTO, participantName: String) -> ChatMessage {
        let mine = dto.sender_id == currentUser.id
        return ChatMessage(
            id: dto.id,
            conversationID: dto.conversation_id,
            senderID: dto.sender_id,
            senderName: mine ? currentUser.fullName : participantName,
            body: dto.body,
            isMine: mine,
            createdAt: parseDate(dto.created_at)
        )
    }

    private func mapReview(_ dto: ReviewDTO) -> Review {
        Review(
            id: dto.id,
            carID: dto.car_id ?? "",
            carTitle: dto.cars?.title ?? "Car",
            guestName: dto.reviewer?.full_name ?? "Guest",
            rating: max(dto.rating?.intValue ?? 0, 0),
            comment: dto.comment ?? "",
            createdAt: parseDate(dto.created_at)
        )
    }

    private func mapHostApplication(_ dto: HostApplicationDTO) -> HostApplication {
        HostApplication(
            id: dto.id ?? UUID().uuidString,
            fullName: dto.full_name ?? currentUser.fullName,
            phone: dto.phone ?? currentUser.phone,
            region: MockDataService.normalizedRegion(dto.region ?? currentUser.region),
            city: dto.city ?? currentUser.city,
            idType: dto.id_type ?? "Ghana Card",
            idNumber: dto.id_number ?? "",
            experience: dto.experience ?? "",
            fleetSize: max(dto.fleet_size?.intValue ?? 1, 1),
            note: dto.note ?? "",
            status: mapHostStatus(dto.status),
            rejectionReason: dto.rejection_reason,
            idFrontPath: dto.id_front_path ?? "",
            idBackPath: dto.id_back_path ?? "",
            facePhotoURL: currentUser.avatar
        )
    }

    private func mapBookingStatus(_ raw: String?) -> BookingStatus {
        guard let raw = raw?.lowercased() else { return .pending }
        return BookingStatus(rawValue: raw) ?? .pending
    }

    private func mapPaymentStatus(_ raw: String?) -> PaymentStatus {
        guard let raw = raw?.lowercased() else { return .pending }
        return PaymentStatus(rawValue: raw) ?? .pending
    }

    private func mapHostStatus(_ raw: String?) -> HostApplicationStatus {
        guard let raw = raw?.lowercased() else { return .pending }
        return HostApplicationStatus(rawValue: raw) ?? .pending
    }

    private func resolveHostAccess(isHost: Bool, status: String?) -> HostAccessState {
        if isHost { return .host }
        let normalized = status?.lowercased()
        if normalized == "approved" { return .host }
        if normalized == "pending" { return .pending }
        return .renter
    }

    private func parseDate(_ value: String?) -> Date {
        guard let value, !value.isEmpty else { return .now }
        if let date = Self.iso8601WithFractional.date(from: value) {
            return date
        }
        if let date = Self.iso8601Basic.date(from: value) {
            return date
        }
        if let date = Self.dateOnlyFormatter.date(from: value) {
            return date
        }
        return .now
    }

    private func metadataString(_ metadata: [String: StringOrBoolOrNumber]?, key: String) -> String? {
        guard let value = metadata?[key] else { return nil }
        switch value {
        case .string(let text):
            return text
        case .int(let number):
            return String(number)
        case .double(let number):
            return String(number)
        case .bool(let value):
            return value ? "true" : "false"
        case .null:
            return nil
        }
    }

    private func paystackReference(from callbackURL: URL?) -> String? {
        guard let callbackURL else { return nil }
        guard let components = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false) else {
            return nil
        }
        let queries = components.queryItems ?? []
        let preferredKeys = ["reference", "trxref"]
        for key in preferredKeys {
            if let value = queries.first(where: { $0.name.caseInsensitiveCompare(key) == .orderedSame })?.value,
               !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                return value
            }
        }
        return nil
    }

    private func participantName(for conversationID: String) -> String {
        conversations.first(where: { $0.id == conversationID })?.participantName ?? "User"
    }

    private func replaceCar(_ updated: Car, in list: inout [Car]) {
        if let idx = list.firstIndex(where: { $0.id == updated.id }) {
            list[idx] = updated
        } else {
            list.insert(updated, at: 0)
        }
    }

    private func normalizeTransmission(_ value: String?) -> String {
        guard let value, !value.isEmpty else { return "Automatic" }
        return value.capitalized
    }

    private func normalizeFuel(_ value: String?) -> String {
        guard let value, !value.isEmpty else { return "Petrol" }
        return value.capitalized
    }

    private func humanizeHostLevel(_ value: String?) -> String {
        guard let value, !value.isEmpty else { return "Host" }
        return value
            .replacingOccurrences(of: "_", with: " ")
            .split(separator: " ")
            .map { $0.capitalized }
            .joined(separator: " ")
    }

    private func humanizeCancellationPolicy(_ value: String?) -> String {
        guard let value, !value.isEmpty else { return "Moderate" }
        return value
            .replacingOccurrences(of: "_", with: " ")
            .split(separator: " ")
            .map { $0.capitalized }
            .joined(separator: " ")
    }

    private func listingPayload(from draft: ListingDraft) -> [String: Any] {
        [
            "title": draft.title,
            "description": draft.description.isEmpty ? "Clean and reliable car listing." : draft.description,
            "daily_price": draft.price,
            "city": draft.city,
            "region": draft.region,
            "car_type": draft.carType,
            "seats": draft.seats,
            "transmission": draft.transmission.lowercased(),
            "fuel_type": draft.fuelType.lowercased(),
            "brand": draft.brand,
            "model": draft.model,
            "car_year": draft.year,
            "is_available": true,
            "instant_book": draft.instantBook,
            "delivery_available": draft.deliveryAvailable,
            "allow_one_day_booking": draft.minTripDays == 1,
            "min_trip_days": draft.minTripDays,
            "allow_outside_accra": draft.allowOutsideAccra,
            "with_driver": draft.withDriver,
            "air_conditioning": draft.airConditioning,
            "delivery_fee": draft.deliveryAvailable ? draft.deliveryFee : 0,
            "insurance_fee": draft.insuranceFee,
            "deposit_amount": draft.depositAmount,
            "outside_accra_fee": draft.outsideAccraFee,
            "cancellation_policy": draft.cancellationPolicy.lowercased()
        ]
    }

    private func startPolling() {
        stopPolling()
        pollTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 8_000_000_000)
                guard let self else { continue }
                guard self.isAuthenticated else { continue }
                if self.currentUser.id == UserProfile.anonymousGuest.id {
                    try? await self.refreshCurrentUserContext()
                }
                await self.registerPushDeviceTokenIfAvailable()
                await self.syncBookings()
                await self.syncConversations()
                // A host watching "My cars" sees a decision land within seconds,
                // even if the push never arrives.
                let hasPendingListing = self.ownedCars.contains { $0.approvalStatus.lowercased() != "approved" }
                if self.hostModeEnabled || hasPendingListing {
                    await self.syncOwnedCars()
                }
                // While photos are under review, notice the decision even if
                // the push never arrives (the refresh throttles itself).
                if self.renterVerification?.status == .pending {
                    await self.refreshRenterVerification()
                }
                // The terms could not be read earlier (no signal at launch):
                // try again quietly (the refresh throttles itself).
                if self.termsRefreshNeedsRetry {
                    await self.refreshTermsOfService()
                }
            }
        }
    }

    private func stopPolling() {
        pollTask?.cancel()
        pollTask = nil
    }

    private func registerPushDeviceTokenIfAvailable() async {
        guard isAuthenticated else { return }
        guard let deviceToken = NotificationManager.shared.apnsDeviceToken else { return }
        let previousDeviceToken = NotificationManager.shared.lastUploadedPushToken
        let previousTokenToReplace =
            previousDeviceToken == deviceToken ? nil : previousDeviceToken
        do {
            let registration = try await withAuthenticatedToken { token in
                try await api.registerPushToken(
                    baseURL: apiBaseURL,
                    token: token,
                    deviceToken: deviceToken,
                    previousDeviceToken: previousTokenToReplace
                )
            }
            let warning = registration.warning?.trimmingCharacters(in: .whitespacesAndNewlines)
            NotificationManager.shared.markPushTokenRegistration(
                token: deviceToken,
                deliveryEnabled: registration.registered != false && (warning == nil || warning?.isEmpty == true)
            )
            if registration.registered == false {
                syncErrorMessage = warning.flatMap { $0.isEmpty ? nil : $0 }
                    ?? registration.message
                    ?? "Push token registration failed."
                NotificationManager.shared.markRemotePushDeliveryUnavailable()
            }
        } catch let apiError as APIError {
            // Push registration endpoint may not be deployed yet.
            if apiError.statusCode != 404 && !isCancellation(apiError) {
                syncErrorMessage = apiError.message
            }
            NotificationManager.shared.markRemotePushDeliveryUnavailable()
        } catch {
            NotificationManager.shared.markRemotePushDeliveryUnavailable()
        }
    }

    private func unregisterPushDeviceTokenIfPossible(
        authToken: String?,
        baseURL: String,
        deviceToken: String?
    ) {
        guard let authToken, let deviceToken else { return }
        let trimmedToken = deviceToken.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedToken.isEmpty else { return }

        Task {
            do {
                _ = try await api.unregisterPushToken(
                    baseURL: baseURL,
                    token: authToken,
                    deviceToken: trimmedToken
                )
            } catch {}
        }
    }

    private func notifyOnConversationChanges(previousUnread: [String: Int], current: [Conversation]) async {
        guard !NotificationManager.shared.shouldUseRemotePushDelivery else { return }
        for conversation in current {
            let oldUnread = previousUnread[conversation.id] ?? 0
            guard conversation.unreadCount > oldUnread else { continue }
            let fallback = "You have \(conversation.unreadCount - oldUnread) new message(s)."
            let preview = conversation.lastMessagePreview.trimmingCharacters(in: .whitespacesAndNewlines)
            await NotificationManager.shared.scheduleLocalNotification(
                title: "New message from \(conversation.participantName)",
                body: preview.isEmpty ? fallback : preview
            )
        }
    }

    private func notifyOnBookingChanges(previous: [String: Booking], next: [String: Booking]) async {
        guard !NotificationManager.shared.shouldUseRemotePushDelivery else { return }
        for booking in next.values {
            let isHostContext = booking.hostID == currentUser.id
            if let existing = previous[booking.id] {
                guard existing.status != booking.status else { continue }

                let title: String
                let body: String
                switch booking.status {
                case .awaitingHost:
                    title = isHostContext ? "New booking request" : "Booking request sent"
                    body = isHostContext
                        ? "\(booking.renterName) requested \(booking.carTitle)."
                        : "Your request for \(booking.carTitle) is awaiting host approval."
                case .confirmed:
                    title = "Booking confirmed"
                    body = isHostContext
                        ? "You approved \(booking.renterName)'s booking for \(booking.carTitle)."
                        : "Your trip for \(booking.carTitle) is confirmed."
                case .rejected:
                    title = isHostContext ? "Booking rejected" : "Booking request declined"
                    body = isHostContext
                        ? "You declined \(booking.renterName)'s request for \(booking.carTitle)."
                        : "Your request for \(booking.carTitle) was declined."
                case .cancelled:
                    title = "Booking cancelled"
                    body = "\(booking.carTitle) booking was cancelled."
                case .completed:
                    title = "Trip completed"
                    body = "\(booking.carTitle) has been marked completed."
                case .refunded:
                    title = "Booking refunded"
                    body = "\(booking.carTitle) payment has been refunded."
                case .pending:
                    title = "Booking updated"
                    body = "\(booking.carTitle): \(booking.status.label)"
                }
                await NotificationManager.shared.scheduleLocalNotification(title: title, body: body)
            } else {
                let title = isHostContext ? "New booking request" : "Booking request sent"
                let body = isHostContext
                    ? "\(booking.renterName) requested \(booking.carTitle)."
                    : "Your request for \(booking.carTitle) is \(booking.status.label.lowercased())."
                await NotificationManager.shared.scheduleLocalNotification(title: title, body: body)
            }
        }
    }

    private func notifyOnOwnedListingApprovalChanges(previous: [String: String], current: [Car]) async {
        for car in current {
            let currentStatus = car.approvalStatus.lowercased()
            guard let previousStatus = previous[car.id], previousStatus != currentStatus else { continue }

            let title: String
            let body: String
            switch currentStatus {
            case "approved":
                title = "Listing approved"
                body = "\(car.displayTitle) is now live for guests."
            case "rejected":
                title = "Listing rejected"
                body = "\(car.displayTitle) was rejected. Update details and resubmit."
            case "pending":
                title = "Listing pending review"
                body = "\(car.displayTitle) is awaiting approval."
            default:
                continue
            }

            await NotificationManager.shared.scheduleLocalNotification(title: title, body: body)
        }
    }

    // MARK: - Error presentation (single source of truth)
    //
    // Rule: only ever show a string from a TRUSTED origin — our own backend's
    // sanitized `APIError.message`, mapped friendly network copy, or the caller's
    // hardcoded fallback. Never a raw `localizedDescription` / OS / decoding / file
    // error, which is how "cancelled" and similar developer text used to leak.

    /// A cancelled request is benign — a superseded refresh, a torn-down `.task`, or a
    /// cancelled `Task`. It must never surface (its raw description is the word "cancelled").
    static func isCancellation(_ error: Error) -> Bool {
        if error is CancellationError { return true }
        if let urlError = error as? URLError, urlError.code == .cancelled { return true }
        let nsError = error as NSError
        if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled { return true }
        if let apiError = error as? APIError,
           apiError.message.trimmingCharacters(in: .whitespacesAndNewlines).caseInsensitiveCompare("cancelled") == .orderedSame {
            return true
        }
        return false
    }

    /// Any URL-loading-layer failure. All of these bridge to NSURLErrorDomain, so we
    /// treat them uniformly and never surface their raw (developer-facing) description.
    static func isNetworkError(_ error: Error) -> Bool {
        if error is URLError { return true }
        return (error as NSError).domain == NSURLErrorDomain
    }

    /// The one sanitizer every error sink funnels through — the funnel AND the ~20
    /// former inline `error.localizedDescription` catch sites. Returns "" for
    /// cancellations (callers guard `!isEmpty`).
    static func userFacingMessage(_ error: Error, fallback: String) -> String {
        if isCancellation(error) { return "" }
        // TRUSTED: our backend's APIError message is sanitized by failJson() server-side.
        if let apiError = error as? APIError { return readable(apiError).message }
        // Network/transport errors → one friendly line, never the raw OS description.
        if isNetworkError(error) { return "Poor network. Please check your connection and try again." }
        // UNTRUSTED unknowns (DecodingError, file/photo/biometric/OS errors) must never
        // leak their raw description — always fall back to the caller's friendly message.
        return fallback
    }

    // Instance conveniences for existing call sites.
    func isCancellation(_ error: Error) -> Bool { Self.isCancellation(error) }
    func userFacingMessage(_ error: Error, fallback: String) -> String { Self.userFacingMessage(error, fallback: fallback) }
    private func errorMessage(_ error: Error, fallback: String) -> String { Self.userFacingMessage(error, fallback: fallback) }

    /// Turns a login failure into something the person can act on.
    ///
    /// The server distinguishes "no account here" from "wrong password" from
    /// "never verified", so prefer its `code` and keep its wording. This used to
    /// map every 401 to "Wrong email or password", which flattened all three
    /// cases — including the unverified one, where the password was correct and
    /// the fix (tap Resend) was already on screen.
    private func loginErrorMessage(_ error: Error) -> String {
        let message = errorMessage(error, fallback: wrongEmailOrPasswordMessage)

        if let apiError = error as? APIError, let code = apiError.code {
            switch code {
            case "no_account":
                return "We couldn't find an account with this email. Check the spelling, or sign up."
            case "wrong_password":
                return "Wrong password. Try again, or tap Forgot password."
            case "email_not_confirmed":
                return "Your email isn't verified yet. Tap \"Resend verification email\" below, then click the link we send you."
            case "rate_limited":
                return message
            default:
                break
            }
        }

        // Direct-to-Supabase fallback path (used when the mobile route 404s):
        // GoTrue reports codes in prose, so match on that instead.
        let lowered = message.lowercased()
        if lowered.contains("not confirmed") || lowered.contains("not_confirmed") {
            return "Your email isn't verified yet. Tap \"Resend verification email\" below, then click the link we send you."
        }
        if lowered.contains("invalid") && lowered.contains("credential") {
            return wrongEmailOrPasswordMessage
        }
        if let apiError = error as? APIError, apiError.statusCode == 401 {
            return wrongEmailOrPasswordMessage
        }
        return message
    }

    /// True when the failure was specifically "email not verified", so the login
    /// screen can surface the resend affordance instead of leaving a dead end.
    func isUnverifiedEmailError(_ error: Error) -> Bool {
        if let apiError = error as? APIError, apiError.code == "email_not_confirmed" {
            return true
        }
        let lowered = errorMessage(error, fallback: "").lowercased()
        return lowered.contains("not confirmed") || lowered.contains("isn't verified")
    }

    deinit {
        pollTask?.cancel()
        conversationRealtimeTask?.cancel()
        if let pushTokenObserver {
            NotificationCenter.default.removeObserver(pushTokenObserver)
        }
        if let pushRegistrationFailureObserver {
            NotificationCenter.default.removeObserver(pushRegistrationFailureObserver)
        }
        if let pushNotificationRouteObserver {
            NotificationCenter.default.removeObserver(pushNotificationRouteObserver)
        }
        if let pushNotificationReceivedObserver {
            NotificationCenter.default.removeObserver(pushNotificationReceivedObserver)
        }
        if let appDidBecomeActiveObserver {
            NotificationCenter.default.removeObserver(appDidBecomeActiveObserver)
        }
    }

    private static func defaultAPIBaseURL() -> String {
        let args = ProcessInfo.processInfo.arguments
        if let idx = args.firstIndex(of: "-HAYAME_API_BASE_URL"), args.indices.contains(idx + 1) {
            let candidate = args[idx + 1].trimmingCharacters(in: .whitespacesAndNewlines)
            if !candidate.isEmpty {
                return canonicalBaseURL(candidate)
            }
        }

        let environment = ProcessInfo.processInfo.environment["HAYAME_API_BASE_URL"]?.trimmingCharacters(in: .whitespacesAndNewlines)
        if let environment, !environment.isEmpty {
            return canonicalBaseURL(environment)
        }

        if let infoValue = Bundle.main.object(forInfoDictionaryKey: "HAYAMEAPIBaseURL") as? String {
            let trimmed = infoValue.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty {
                return canonicalBaseURL(trimmed)
            }
        }

        return canonicalBaseURL(productionBaseURL)
    }

    private static func canonicalBaseURL(_ raw: String) -> String {
        var candidate = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if candidate.isEmpty {
            candidate = productionBaseURL
        }
        if !candidate.contains("://") {
            candidate = "http://\(candidate)"
        }
        while candidate.hasSuffix("/") {
            candidate.removeLast()
        }
        candidate = normalizeKnownProductionHost(candidate)
        return normalizeRuntimeBaseURL(candidate)
    }

    private static func normalizeKnownProductionHost(_ raw: String) -> String {
        guard var components = URLComponents(string: raw), let host = components.host?.lowercased() else {
            return raw
        }
        if host == "hayamegh.com" {
            components.host = "www.hayamegh.com"
            return components.string ?? raw
        }
        return raw
    }

    private static func normalizeRuntimeBaseURL(_ raw: String) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
#if targetEnvironment(simulator)
        return trimmed
#else
        guard isLoopbackBaseURL(trimmed) else { return trimmed }

        if let devMachineIP = Bundle.main.object(forInfoDictionaryKey: "HAYAMEDevMachineIP") as? String {
            let ip = devMachineIP.trimmingCharacters(in: .whitespacesAndNewlines)
            if !ip.isEmpty, var components = URLComponents(string: trimmed) {
                components.host = ip
                if components.port == nil {
                    components.port = 3000
                }
                return components.string ?? "http://\(ip):3000"
            }
        }

        return trimmed
#endif
    }

    private static func isLoopbackBaseURL(_ raw: String) -> Bool {
        guard let components = URLComponents(string: raw), let host = components.host?.lowercased() else {
            return raw.contains("localhost")
        }
        return host == "localhost" || host == "127.0.0.1" || host == "::1"
    }
}

private extension PushNotificationRoute {
    var appAnnouncement: AppAnnouncement? {
        guard let announcementID = announcementID.nilIfBlank else { return nil }
        guard let title = announcementTitle.nilIfBlank,
              let body = announcementBody.nilIfBlank
        else { return nil }

        let ctaURL = announcementCTAURL.nilIfBlank
        return AppAnnouncement(
            id: announcementID,
            title: title,
            body: body,
            category: announcementCategory.nilIfBlank ?? "news",
            delivery: "push",
            audience: "all",
            showOnce: true,
            ctaLabel: ctaURL == nil ? nil : "Open",
            ctaURL: ctaURL,
            startsAt: nil,
            endsAt: nil,
            publishedAt: nil,
            seen: false
        )
    }
}

private extension Optional where Wrapped == String {
    var nilIfBlank: String? {
        guard let value = self?.trimmingCharacters(in: .whitespacesAndNewlines), !value.isEmpty else {
            return nil
        }
        return value
    }
}
