import SwiftUI
import PhotosUI
import UIKit
import UniformTypeIdentifiers
import UniformTypeIdentifiers

struct HostApplicationPendingScreen: View {
    @EnvironmentObject private var appState: AppState
    let onLeave: () -> Void

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Button {
                        onLeave()
                    } label: {
                        Label("Back", systemImage: "chevron.left")
                    }
                    .buttonStyle(SecondaryPillButtonStyle())

                    EmptyStateView(
                        title: "Host Application Pending",
                        message: "Your host application is still under review. You can continue browsing as a renter while we process it.",
                        systemImage: "hourglass.circle"
                    )

                    if let hostApplication = appState.hostApplication {
                        VStack(alignment: .leading, spacing: 8) {
                            InfoLine(label: "Applicant", value: hostApplication.fullName)
                            InfoLine(label: "Status", value: hostApplication.status.rawValue.capitalized)
                            if let rejectionReason = hostApplication.rejectionReason, !rejectionReason.isEmpty {
                                InfoLine(label: "Review note", value: rejectionReason)
                            }
                        }
                        .hayameCard()
                    }

                    Button("Refresh status") {
                        Task { await appState.refreshAllRemoteData() }
                    }
                    .buttonStyle(SecondaryPillButtonStyle())

                    Button("Continue browsing as renter") {
                        onLeave()
                    }
                    .buttonStyle(PrimaryPillButtonStyle())
                }
                .padding(16)
            }
            .background(HayameTheme.pageBackground)
            .navigationTitle("Host Review")
            .navigationBarTitleDisplayMode(.inline)
            .refreshable {
                await appState.refreshAllRemoteData()
            }
            .task {
                try? await Task.sleep(nanoseconds: 10_000_000_000)
                guard !Task.isCancelled else { return }
                onLeave()
            }
        }
    }
}

struct HostTabShell: View {
    @EnvironmentObject private var appState: AppState
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.horizontalSizeClass) private var sizeClass

    /// Wide screens (the iPhone Duo's inner display): navigation down the side.
    private var isWide: Bool { sizeClass == .regular }

    var body: some View {
        HStack(spacing: 0) {
            if isWide && !appState.listingEditorActive {
                HayameSideRail(selection: $appState.hostTab, items: hostTabItems)
                    .transition(.move(edge: .leading).combined(with: .opacity))
            }
            // Each tab is its own page; keying on the tab lets the outgoing page fade
            // while the incoming one rises in, with no spring on the swap.
            ZStack {
                activeContent
                    .id(appState.hostTab)
                    .transition(HayameTabSwitch.transition)
            }
            .animation(HayameTabSwitch.animation, value: appState.hostTab)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .animation(HayameMotion.settle, value: isWide)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(HayameTheme.pageBackground.ignoresSafeArea())
        .tint(HayameTheme.brandBlue)
        .hayameNavigationChrome(colorScheme: colorScheme)
    }

    private var hostTabItems: [HayameBottomTabItem<HostTab>] {
        [
            HayameBottomTabItem(id: .dashboard, title: "Home", systemImage: "house"),
            HayameBottomTabItem(id: .cars, title: "Cars", systemImage: "car"),
            HayameBottomTabItem(id: .bookings, title: "Bookings", systemImage: "calendar.badge.clock"),
            HayameBottomTabItem(id: .earnings, title: "Earnings", systemImage: "cedisign.circle"),
            HayameBottomTabItem(
                id: .inbox,
                title: "Inbox",
                systemImage: "message",
                badgeCount: appState.unreadMessagesCount
            ),
            HayameBottomTabItem(id: .profile, title: "Profile", systemImage: "person")
        ]
    }

    @ViewBuilder
    private var activeContent: some View {
        switch appState.hostTab {
        case .dashboard:
            hostStack { HostDashboardScreen() }
        case .cars:
            hostStack { HostCarsScreen() }
        case .bookings:
            hostStack { HostBookingsScreen() }
        case .earnings:
            hostStack { HostEarningsScreen() }
        case .inbox:
            hostStack { InboxScreen(isTabRoot: true) }
        case .profile:
            hostStack { HostProfileScreen() }
        }
    }

    // Hosts the floating tab bar as a bottom safe-area inset *inside* the
    // navigation stack so each root screen reserves space for it (nothing hides
    // behind the bar) while content still scrolls under the glass. The bar is
    // suppressed while the listing editor is active.
    private func hostStack<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        NavigationStack {
            content()
                // Seasonal lights and snow, on the tab's own page only.
                .seasonalRootDecor()
                .safeAreaInset(edge: .bottom, spacing: 0) {
                    if !appState.listingEditorActive && !HayameScreenshotMode.hidesTabBar && !isWide {
                        HayameBottomTabBar(selection: $appState.hostTab, items: hostTabItems)
                    }
                }
        }
    }
}

struct HostCarsScreen: View {
    @EnvironmentObject private var appState: AppState
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var deleteTarget: Car?
    @State private var isDeleting = false
    @State private var showCreateEditor = false
    @State private var editTarget: Car?
    @State private var toolTarget: HostCarTool?
    @State private var search = ""

    private var listings: [Car] { appState.hostCars }

    /// Wide screens: the add button beside the title, and the listings as a
    /// grid of cards (as many columns as fit) instead of one long list.
    private var isWide: Bool { sizeClass == .regular }

    private var trimmedSearch: String {
        search.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Listings matching every word of the search, across title, make,
    /// model, year, place and live/pending status.
    private var filteredListings: [Car] {
        let query = trimmedSearch.lowercased()
        guard !query.isEmpty else { return listings }
        let tokens = query.split(separator: " ").map(String.init)
        return listings.filter { car in
            let status = car.approvalStatus.lowercased() == "approved" ? "live approved" : "pending review"
            let haystack = [car.displayTitle, car.title, car.brand, car.model, String(car.year), car.city, car.region, car.type, status]
                .joined(separator: " ")
                .lowercased()
            return tokens.allSatisfy { haystack.contains($0) }
        }
    }

    private var liveCount: Int {
        listings.filter { $0.approvalStatus.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "approved" }.count
    }

    private var isLoading: Bool {
        if case .loading = appState.publicCarsLoadState, listings.isEmpty { return true }
        return false
    }

    private var subtitle: String {
        if isLoading { return "Loading your listings..." }
        if listings.isEmpty { return "Add your first car to start earning." }
        let listingWord = listings.count == 1 ? "listing" : "listings"
        return "\(listings.count) \(listingWord) • \(liveCount) live"
    }

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 16) {
                if isWide {
                    // The add button sits beside the title, like a toolbar,
                    // instead of a blue bar across the whole screen.
                    HStack(alignment: .center, spacing: 20) {
                        header
                        addListingButton
                            .frame(width: 280)
                            .coachMark("hostCars.add")
                            .coachTour(.hostCars)
                    }
                    .hayameAppear(index: 0)
                } else {
                    header
                        .hayameAppear(index: 0)

                    addListingButton
                        .coachMark("hostCars.add")
                        .coachTour(.hostCars)
                        .hayameAppear(index: 1)
                }

                if !isLoading, !listings.isEmpty {
                    HostSearchField(placeholder: "Search your cars", text: $search)
                        .hostWideColumn(isWide, maxWidth: 520, alignment: .leading)
                        .hayameAppear(index: 2)
                }

                if isLoading && isWide {
                    HayameAdaptiveGrid(minimum: 380, maximum: 720, spacing: 16) {
                        ForEach(0..<4, id: \.self) { index in
                            HostCarRowSkeleton()
                                .padding(.horizontal, 16)
                                .hostGridCard()
                                .hayameAppear(index: index + 2)
                        }
                    }
                } else if isLoading {
                    VStack(spacing: 0) {
                        ForEach(0..<3, id: \.self) { index in
                            HostCarRowSkeleton()
                                .hayameAppear(index: index + 2)
                            if index < 2 { HostThinDivider() }
                        }
                    }
                } else if case .error(let message) = appState.publicCarsLoadState, listings.isEmpty {
                    ErrorStateCard(
                        title: "Listings unavailable",
                        message: message,
                        actionTitle: "Refresh"
                    ) {
                        appState.retryCars()
                    }
                    .hostWideColumn(isWide, maxWidth: 560)
                    .hayameAppear(index: 2)
                } else if listings.isEmpty {
                    HostEmptyState(
                        title: "No listings yet",
                        message: "Add a car with a few photos and a daily price. Approved listings go live for renters right away.",
                        systemImage: "car.2.fill",
                        actionTitle: "Add your first car"
                    ) {
                        openCreateEditor()
                    }
                    .hostWideColumn(isWide, maxWidth: 520)
                    .hayameAppear(index: 2)
                } else if filteredListings.isEmpty {
                    HostEmptyState(
                        title: "No cars match",
                        message: "Nothing in your listings matches “\(trimmedSearch)”. Try the make, model or city.",
                        systemImage: "magnifyingglass",
                        actionTitle: "Clear search"
                    ) {
                        HayameHaptics.light()
                        withAnimation(HayameMotion.snappy) { search = "" }
                    }
                    .hostWideColumn(isWide, maxWidth: 520)
                    .hayameAppear(index: 3)
                } else if isWide {
                    // Each listing becomes a card; as many columns as fit.
                    HayameAdaptiveGrid(minimum: 380, maximum: 720, spacing: 16) {
                        ForEach(Array(filteredListings.enumerated()), id: \.element.id) { index, car in
                            HostCarRow(
                                car: car,
                                isDeleting: isDeleting && deleteTarget?.id == car.id,
                                onOpen: { openEditor(for: car) },
                                onPhotos: { toolTarget = .photos(car) },
                                onAvailability: { toolTarget = .availability(car) },
                                onDelete: { deleteTarget = car }
                            )
                            .padding(.horizontal, 16)
                            .hostGridCard()
                            .coachMark(index == 0 ? "hostCars.row" : "hostCars.row-\(car.id)")
                            .hayameAppear(index: index + 3)
                        }
                    }
                    .animation(HayameMotion.settle, value: filteredListings.map(\.id))
                } else {
                    VStack(spacing: 0) {
                        ForEach(Array(filteredListings.enumerated()), id: \.element.id) { index, car in
                            HostCarRow(
                                car: car,
                                isDeleting: isDeleting && deleteTarget?.id == car.id,
                                onOpen: { openEditor(for: car) },
                                onPhotos: { toolTarget = .photos(car) },
                                onAvailability: { toolTarget = .availability(car) },
                                onDelete: { deleteTarget = car }
                            )
                            .coachMark(index == 0 ? "hostCars.row" : "hostCars.row-\(car.id)")
                            .hayameAppear(index: index + 3)
                            if index < filteredListings.count - 1 { HostThinDivider() }
                        }
                    }
                    .animation(HayameMotion.settle, value: filteredListings.map(\.id))
                }

                Color.clear.frame(height: 8)
            }
            .padding(HayameWide.pagePadding(isWide))
        }
        .background(HayameTheme.pageBackground)
        .toolbar(.hidden, for: .navigationBar)
        .refreshable {
            await appState.refreshAllRemoteData()
        }
        .navigationDestination(item: $toolTarget) { target in
            switch target {
            case .photos(let car):
                HostListingPhotosScreen(carID: car.id, carTitle: car.displayTitle)
                    .environmentObject(appState)
            case .availability(let car):
                HostAvailabilityEditorScreen(carID: car.id, carTitle: car.displayTitle)
                    .environmentObject(appState)
            }
        }
        .confirmationDialog(
            "Delete this listing?",
            isPresented: Binding(
                get: { deleteTarget != nil },
                set: { presented in
                    if !presented { deleteTarget = nil }
                }
            ),
            titleVisibility: .visible
        ) {
            Button("Delete Listing", role: .destructive) {
                guard let target = deleteTarget else { return }
                isDeleting = true
                Task {
                    defer { isDeleting = false }
                    do {
                        try await appState.deleteListingNow(target)
                    } catch {
                        if !appState.isCancellation(error) {
                            appState.syncErrorMessage = AppState.userFacingMessage(error, fallback: "Something went wrong. Please try again.")
                        }
                    }
                    deleteTarget = nil
                }
            }
            Button("Cancel", role: .cancel) {
                deleteTarget = nil
            }
        } message: {
            if let target = deleteTarget {
                Text("This will permanently remove \(target.displayTitle) and its photos.")
            }
        }
        #if DEBUG
        // `-HAYAME_SHOW_LISTING_EDITOR` opens the add-a-car form, to capture it for how-to videos.
        .onAppear {
            if AppState.isScreenshotMode, ProcessInfo.processInfo.arguments.contains("-HAYAME_SHOW_LISTING_EDITOR") {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { showCreateEditor = true }
            }
        }
        #endif
        .fullScreenCover(isPresented: $showCreateEditor, onDismiss: {
            appState.listingEditorActive = false
        }) {
            NavigationStack {
                ListingEditorScreen(mode: .create)
            }
            .background(HayameTheme.pageBackground.ignoresSafeArea())
            .environmentObject(appState)
        }
        .fullScreenCover(item: $editTarget, onDismiss: {
            appState.listingEditorActive = false
        }) { car in
            NavigationStack {
                ListingEditorScreen(mode: .edit(car))
            }
            .background(HayameTheme.pageBackground.ignoresSafeArea())
            .environmentObject(appState)
        }
    }

    // MARK: Sections

    private var header: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text("My cars")
                    .font(.hayame(size: 30, weight: .bold))
                    .foregroundStyle(HayameTheme.brandNavy)
                Text(subtitle)
                    .font(.hayame(size: 13, weight: .semibold))
                    .foregroundStyle(HayameTheme.mutedText)
                    .contentTransition(.numericText())
            }
            Spacer()
            if appState.isSyncingRemote {
                HayameStatusPill(text: "Syncing", tone: .info, isLive: true)
                    .transition(.scale.combined(with: .opacity))
            }
        }
        .animation(HayameMotion.snappy, value: appState.isSyncingRemote)
    }

    private var addListingButton: some View {
        Button {
            openCreateEditor()
        } label: {
            HStack(spacing: 10) {
                Image(systemName: "plus")
                    .font(.hayame(size: 15, weight: .bold))
                Text("Add a listing")
                    .font(.hayame(size: 16, weight: .semibold))
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.hayame(size: 12, weight: .bold))
                    .opacity(0.8)
            }
            .foregroundStyle(.white)
            .padding(.horizontal, 18)
            .padding(.vertical, 15)
            .background(HayameTheme.brandBlue, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(HayamePressableStyle(scale: 0.98))
    }

    // MARK: Actions

    private func openCreateEditor() {
        HayameHaptics.light()
        appState.listingEditorActive = true
        showCreateEditor = true
    }

    private func openEditor(for car: Car) {
        appState.listingEditorActive = true
        editTarget = car
    }
}

/// Where a listing row can send the host besides the editor.
private enum HostCarTool: Identifiable, Hashable {
    case photos(Car)
    case availability(Car)

    var id: String {
        switch self {
        case .photos(let car): return "photos-\(car.id)"
        case .availability(let car): return "availability-\(car.id)"
        }
    }
}

/// Image-first listing row: photo with a live/pending pill, the facts a host
/// scans for, and the three things they do most (edit, photos, availability).
private struct HostCarRow: View {
    let car: Car
    var isDeleting = false
    let onOpen: () -> Void
    let onPhotos: () -> Void
    let onAvailability: () -> Void
    let onDelete: () -> Void

    private var isApproved: Bool {
        car.approvalStatus.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == "approved"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Button(action: onOpen) {
                HStack(alignment: .top, spacing: 14) {
                    ZStack(alignment: .bottomLeading) {
                        NetworkOrFallbackImage(urlString: car.imageNames.first, targetSize: CGSize(width: 260, height: 200))
                            .frame(width: 118, height: 90)
                            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                        Text(isApproved ? "Live" : "Pending review")
                            .font(.hayame(size: 10, weight: .bold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 4)
                            .background(isApproved ? HayameTheme.success : HayameTheme.warning, in: Capsule())
                            .padding(7)
                    }

                    VStack(alignment: .leading, spacing: 5) {
                        Text(car.displayTitle)
                            .font(.hayame(size: 16, weight: .bold))
                            .foregroundStyle(HayameTheme.brandNavy)
                            .lineLimit(2)
                            .multilineTextAlignment(.leading)
                        Label("\(car.city), \(car.region)", systemImage: "mappin.and.ellipse")
                            .font(.hayame(size: 12, weight: .medium))
                            .foregroundStyle(HayameTheme.mutedText)
                            .lineLimit(1)
                        HStack(alignment: .firstTextBaseline, spacing: 3) {
                            Text(HostMoney.format(car.dailyPrice))
                                .font(.hayame(size: 15, weight: .bold))
                                .foregroundStyle(HayameTheme.brandNavy)
                            Text("/day")
                                .font(.hayame(size: 11, weight: .semibold))
                                .foregroundStyle(HayameTheme.mutedText)
                            Spacer(minLength: 6)
                            Label("\(car.favoritesCount)", systemImage: "heart.fill")
                                .font(.hayame(size: 11, weight: .bold))
                                .foregroundStyle(HayameTheme.danger)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(HayamePressableStyle(scale: 0.985))

            HStack(spacing: 8) {
                HostActionChip(title: "Edit", systemImage: "pencil", action: onOpen)
                HostActionChip(title: "Photos", systemImage: "photo.on.rectangle", action: onPhotos)
                HostActionChip(title: "Availability", systemImage: "calendar", action: onAvailability)
                Spacer(minLength: 0)
                Button(action: onDelete) {
                    Group {
                        if isDeleting {
                            ProgressView().tint(HayameTheme.danger)
                        } else {
                            Image(systemName: "trash")
                                .font(.hayame(size: 13, weight: .bold))
                        }
                    }
                    .foregroundStyle(HayameTheme.danger)
                    .frame(width: 36, height: 36)
                    .background(HayameTheme.danger.opacity(0.1), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
                .buttonStyle(HayamePressableStyle(scale: 0.9))
                .disabled(isDeleting)
                .accessibilityLabel("Delete listing")
            }
        }
        .padding(.vertical, 14)
    }
}

/// Light grey chip with an outline icon, for the quick actions under a row.
private struct HostActionChip: View {
    let title: String
    let systemImage: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: systemImage)
                    .font(.hayame(size: 12, weight: .semibold))
                Text(title)
                    .font(.hayame(size: 12, weight: .bold))
            }
            .foregroundStyle(HayameTheme.brandNavy)
            .padding(.horizontal, 12)
            .padding(.vertical, 9)
            .background(HayameTheme.fieldBackground, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .buttonStyle(HayamePressableStyle(scale: 0.95))
    }
}

private struct HostThinDivider: View {
    var body: some View {
        Rectangle()
            .fill(HayameTheme.cardStroke)
            .frame(height: 1)
    }
}

private struct HostCarRowSkeleton: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 14) {
                SkeletonBlock(width: 118, height: 90, cornerRadius: 18)
                VStack(alignment: .leading, spacing: 8) {
                    SkeletonBlock(width: 170, height: 15, cornerRadius: 6)
                    SkeletonBlock(width: 130, height: 11, cornerRadius: 6)
                    SkeletonBlock(width: 90, height: 13, cornerRadius: 6)
                }
            }
            HStack(spacing: 8) {
                SkeletonBlock(width: 64, height: 32, cornerRadius: 12)
                SkeletonBlock(width: 78, height: 32, cornerRadius: 12)
                SkeletonBlock(width: 104, height: 32, cornerRadius: 12)
            }
        }
        .padding(.vertical, 14)
    }
}

/// Shared empty state for host pages: icon in a brand disc, copy, a flat CTA.
private struct HostEmptyState: View {
    let title: String
    let message: String
    let systemImage: String
    var actionTitle: String? = nil
    var action: (() -> Void)? = nil

    var body: some View {
        VStack(spacing: 14) {
            ZStack {
                Circle()
                    .fill(HayameTheme.brandLight)
                    .frame(width: 92, height: 92)
                Image(systemName: systemImage)
                    .font(.hayame(size: 32, weight: .bold))
                    .foregroundStyle(HayameTheme.brandBlue)
            }
            Text(title)
                .font(.hayame(size: 18, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)
            Text(message)
                .font(.hayame(size: 13, weight: .medium))
                .foregroundStyle(HayameTheme.mutedText)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 12)
            if let actionTitle, let action {
                Button(action: action) {
                    Text(actionTitle)
                        .font(.hayame(size: 15, weight: .semibold))
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 13)
                        .background(HayameTheme.brandBlue, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
                .buttonStyle(HayamePressableStyle(scale: 0.98))
                .padding(.top, 2)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(22)
        .background(HayameTheme.cardBackground)
        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).strokeBorder(HayameTheme.cardStroke, lineWidth: 1))
    }
}

enum ListingEditorMode {
    case create
    case edit(Car)
}

struct ListingEditorScreen: View {
    @EnvironmentObject private var appState: AppState
    @Environment(\.dismiss) private var dismiss
    @Environment(\.horizontalSizeClass) private var sizeClass

    let mode: ListingEditorMode

    /// Wide screens: the form keeps to a readable column, and fields that
    /// belong together (brand and model, region and city) sit side by side.
    /// The same fields stay in place, so nothing typed is lost when the phone
    /// is opened or closed half way through.
    private var isWide: Bool { sizeClass == .regular }

    /// Fields side by side on a wide screen, one under the other on the phone.
    private var fieldPair: AnyLayout {
        isWide
            ? AnyLayout(HStackLayout(alignment: .top, spacing: 14))
            : AnyLayout(VStackLayout(alignment: .leading, spacing: 16))
    }

    @State private var draft = ListingDraft()
    @State private var isSaving = false
    @State private var editorNotice: String?
    @State private var editorError: String?
    @State private var pendingPickerItems: [PhotosPickerItem] = []
    @State private var pendingUploads: [PendingListingUpload] = []
    @State private var showFileImporter = false
    @State private var currentStep: ListingEditorStep = ListingEditorScreen.initialStep
    @State private var isMovingForward = true
    @State private var showInsuranceField = false
    @State private var showDepositField = false
    @State private var draggedPendingUploadID: PendingListingUpload.ID?
    @State private var hasCustomTitleOverride = false
    @State private var lastAutoGeneratedTitle = ""
    /// Set by Review's "Edit": the step it opens goes straight back to Review.
    @State private var returnToReview = false
    /// The furthest step reached, so the progress bars only jump to steps already done.
    @State private var furthestStep: ListingEditorStep = ListingEditorScreen.initialStep
    /// The searchable Brand / Model / City picker that is open, if any.
    @State private var activePicker: ListingEditorPicker?
    /// An untouched new listing (it already carries the host's usual minimum
    /// trip), so an unedited form is never stored as a draft.
    @State private var baselineDraft = ListingDraft()
    @State private var noticeDismissTask: Task<Void, Never>?
    /// Where the car is kept. Saved apart from the listing (only the host and
    /// Hayame's team may read it), right after the listing itself is saved.
    @State private var pin: CarPinDTO?
    @State private var pinDirty = false
    @State private var isLoadingPin = false
    @State private var showPinPicker = false
    #if DEBUG
    @State private var debugPickerQuery = ""
    #endif

    private let maxPhotos = 7
    private let maxPhotoBytes = 4 * 1024 * 1024
    private let createDraftStorageKey = "hayame.host.create_listing_draft.v1"
    private let minListingYear = 2000
    private static let photoRequiredMessage = "Add at least one photo before publishing."
    private static let pinRequiredMessage = "Mark where the car is kept on the map."
    private static let topAnchorID = "listing-editor-top"
    private static let bottomAnchorID = "listing-editor-bottom"
    private static let outsideAnchorID = "listing-editor-outside"

    private var maxListingYear: Int {
        Calendar.current.component(.year, from: Date()) + 1
    }

    private var listingYearRangeLabel: String {
        "Valid range: " + String(minListingYear) + "-" + String(maxListingYear)
    }

    struct PendingListingUpload: Identifiable, Equatable {
        let id = UUID()
        let name: String
        let data: Data
        let preview: UIImage?

        static func == (lhs: PendingListingUpload, rhs: PendingListingUpload) -> Bool {
            lhs.id == rhs.id
        }
    }

    private var modelOptions: [String] {
        MockDataService.models(for: draft.brand, preferred: draft.model)
    }

    private var strictModelOptions: [String] {
        MockDataService.models(for: draft.brand)
    }

    private var yearOptions: [Int] {
        Array((minListingYear...maxListingYear).reversed())
    }

    private var cityOptions: [String] {
        MockDataService.cities(for: draft.region, preferred: draft.city).filter { !$0.isEmpty }
    }

    private var strictCityOptions: [String] {
        MockDataService.cities(for: draft.region).filter { !$0.isEmpty }
    }

    private var modeTitle: String {
        switch mode {
        case .create: return "New listing"
        case .edit: return "Edit listing"
        }
    }

    private var isCreate: Bool {
        if case .create = mode {
            return true
        }
        return false
    }

    private var primaryButtonTitle: String {
        if currentStep == .review {
            return isSaving ? (isCreate ? "Publishing" : "Saving") : (isCreate ? "Publish listing" : "Save changes")
        }
        return returnToReview ? "Back to review" : "Next"
    }

    private var backButtonTitle: String {
        if returnToReview && currentStep != .review { return "Back" }
        return currentStep == .basicInfo ? "Cancel" : "Back"
    }

    /// Back leaves the form only from the first step of a normal run.
    private var backLeavesEditor: Bool {
        currentStep == .basicInfo && !returnToReview
    }

    /// Steps the progress bars may jump to: everything when editing a listing,
    /// otherwise up to the furthest step reached.
    private var reachableStepIndex: Int {
        isCreate ? furthestStep.rawValue : ListingEditorStep.review.rawValue
    }

    private var seatRange: ClosedRange<Int> {
        ListingDraft.seatRange(forCarType: draft.carType)
    }

    private var currentCoverPreview: UIImage? {
        pendingUploads.first?.preview
    }

    private var generatedListingTitle: String? {
        buildListingTitle(
            brand: draft.brand,
            model: draft.model,
            carYear: draft.year
        )
    }

    private var generatedListingTitlePreview: String {
        buildListingTitlePreview(
            brand: draft.brand,
            model: draft.model,
            carYear: draft.year
        )
    }

    private var existingCoverURL: URL? {
        guard case .edit(let car) = mode else { return nil }
        return car.imageNames.compactMap(RemoteImageURLResolver.resolve).first
    }

    private var selectedPhotosSummary: String {
        if isCreate {
            return pendingUploads.isEmpty ? "No photos added yet" : "\(pendingUploads.count) photo\(pendingUploads.count == 1 ? "" : "s") ready"
        }
        if case .edit(let car) = mode {
            let count = car.imageNames.count
            return count == 0 ? "No photos uploaded yet" : "\(count) current photo\(count == 1 ? "" : "s")"
        }
        return "No photos"
    }

    private var stepTransition: AnyTransition {
        let insertionEdge: Edge = isMovingForward ? .trailing : .leading
        let removalEdge: Edge = isMovingForward ? .leading : .trailing
        return .asymmetric(
            insertion: .move(edge: insertionEdge).combined(with: .opacity),
            removal: .move(edge: removalEdge).combined(with: .opacity)
        )
    }

    private var titleBinding: Binding<String> {
        Binding(
            get: { draft.title },
            set: { newValue in
                draft.title = newValue
                updateTitleOverrideState(using: newValue)
            }
        )
    }

    /// The form itself: the scrolling step, the header and button bar, and the
    /// searchable picker. Kept apart from `body` so neither is too much for the
    /// compiler to type-check in one go.
    private var editorChrome: some View {
        ScrollViewReader { scrollProxy in
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 18) {
                    ZStack {
                        currentStepContent
                            .id(currentStep)
                            .transition(stepTransition)
                    }

                    if currentStep != .review, case .edit(let car) = mode {
                        NavigationLink {
                            HostAvailabilityEditorScreen(carID: car.id, carTitle: car.displayTitle)
                        } label: {
                            HostLinkRow(
                                systemImage: "calendar",
                                title: "Availability",
                                subtitle: "Block dates or set weekly days off. Saved on its own, separate from these details."
                            )
                        }
                        .buttonStyle(HayamePressableStyle(scale: 0.985))
                    }

                    Color.clear.frame(height: 140)
                        .id(Self.bottomAnchorID)
                }
                .hostWideColumn(isWide)
                .padding(HayameWide.pagePadding(isWide))
                .id(Self.topAnchorID)
            }
            // Every step opens at its top. The scroll position used to carry
            // over, so Pricing opened half-way down with the daily price out of view.
            .onChange(of: currentStep) { _, _ in
                scrollProxy.scrollTo(Self.topAnchorID, anchor: .top)
            }
            #if DEBUG
            .onAppear { runDebugDemoIfNeeded(scrollProxy) }
            #endif
        }
        .background(HayameTheme.pageBackground.ignoresSafeArea())
        .toolbar(.hidden, for: .navigationBar)
        .navigationBarBackButtonHidden(true)
        .safeAreaInset(edge: .top, spacing: 0) {
            editorHeader
        }
        .scrollDismissesKeyboard(.interactively)
        .dismissKeyboardOnNonInputTap()
        // Errors and notices sit just above the buttons, in view wherever the
        // page is scrolled.
        .safeAreaInset(edge: .bottom, spacing: 0) {
            ListingEditorBottomBar(
                notice: editorNotice,
                error: editorError,
                backTitle: backButtonTitle,
                primaryTitle: primaryButtonTitle,
                isFinal: currentStep == .review,
                isLoading: isSaving,
                onBack: handleBackAction,
                onPrimary: handlePrimaryAction
            )
        }
        .fullScreenCover(isPresented: $showPinPicker) {
            CarPinPickerSheet(
                initialPin: pin,
                placeHint: [draft.city, draft.region]
                    .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
                    .filter { !$0.isEmpty }
                    .joined(separator: ", ")
            ) { chosen in
                pin = chosen
                pinDirty = true
                if editorError == Self.pinRequiredMessage { editorError = nil }
            }
        }
        .task { await loadExistingPin() }
        .sheet(item: $activePicker) { picker in
            ListingEditorSearchSheet(
                title: picker.title,
                placeholder: picker.searchPlaceholder,
                options: pickerOptions(for: picker),
                selected: pickerSelection(for: picker),
                emptyMessage: pickerEmptyMessage(for: picker),
                initialQuery: debugInitialPickerQuery
            ) { choice in
                applyPickerChoice(choice, for: picker)
            }
        }
        .coachMarkHost(scope: "listing")
    }

    var body: some View {
        editorChrome
        .onChange(of: editorNotice) { _, notice in
            // Notices are passing confirmations; errors stay until acted on.
            noticeDismissTask?.cancel()
            guard let notice, !notice.isEmpty else { return }
            noticeDismissTask = Task { @MainActor in
                try? await Task.sleep(nanoseconds: 4_000_000_000)
                guard !Task.isCancelled else { return }
                withAnimation(HayameMotion.fade) { editorNotice = nil }
            }
        }
        .onChange(of: editorError) { _, error in
            guard let error, !error.isEmpty else { return }
            UIAccessibility.post(notification: .announcement, argument: error)
        }
        .onChange(of: draft.carType) { _, _ in
            // Buses and vans seat more; other types go back to 8 at most.
            let range = seatRange
            draft.seats = min(max(draft.seats, range.lowerBound), range.upperBound)
        }
        .onChange(of: draft.region) { _, newValue in
            draft.region = MockDataService.normalizedRegion(newValue)
            let options = strictCityOptions
            if !containsOption(draft.city, in: options) {
                draft.city = options.first ?? ""
            }
        }
        .onChange(of: draft.brand) { _, newValue in
            draft.brand = MockDataService.normalizedMake(newValue)
            let options = strictModelOptions
            if !containsOption(draft.model, in: options) {
                draft.model = ""
            }
            syncGeneratedListingTitleIfNeeded()
        }
        .onChange(of: draft.model) { _, _ in
            syncGeneratedListingTitleIfNeeded()
        }
        .onChange(of: draft.year) { _, _ in
            syncGeneratedListingTitleIfNeeded()
        }
        .onChange(of: draft.deliveryAvailable) { _, isAvailable in
            if !isAvailable {
                draft.deliveryFee = 0
            }
        }
        .onChange(of: pendingPickerItems) { _, newItems in
            guard !newItems.isEmpty else { return }
            Task {
                await queuePickerImages(newItems)
                pendingPickerItems = []
            }
        }
        .onChange(of: draft) { _, _ in
            persistCreateDraftIfNeeded()
            // Whatever was wrong is being fixed: the message has done its job.
            if editorError != nil, !isSaving {
                editorError = nil
            }
        }
        .fileImporter(
            isPresented: $showFileImporter,
            allowedContentTypes: [.image],
            allowsMultipleSelection: true
        ) { result in
            Task { await queueFileImporterImages(result) }
        }
        .onAppear(perform: prepareEditor)
        .onDisappear {
            persistCreateDraftIfNeeded()
            appState.listingEditorActive = false
        }
        .animation(.easeInOut(duration: 0.2), value: currentStep)
    }

    /// Fills the form when it opens: a fresh draft (or the saved one) for a new
    /// listing, the car's own details when editing.
    private func prepareEditor() {
        appState.listingEditorActive = true
        switch mode {
        case .create:
            // A new listing starts on the minimum trip of the host's newest car.
            var fresh = ListingDraft()
            if let newest = appState.hostCars.max(by: { $0.createdAt < $1.createdAt }) {
                fresh.minTripDays = newest.minimumTripDays
            }
            baselineDraft = fresh
            if draft == ListingDraft() {
                draft = fresh
            }
            restoreCreateDraftIfAvailable()
        case .edit(let car):
            furthestStep = .review
            draft = ListingDraft(
                id: car.id,
                title: car.title,
                brand: MockDataService.normalizedMake(car.brand),
                model: car.model.trimmingCharacters(in: .whitespacesAndNewlines),
                year: car.year,
                price: car.dailyPrice,
                region: MockDataService.normalizedRegion(car.region),
                city: car.city,
                carType: car.type,
                transmission: car.transmission,
                fuelType: car.fuelType,
                seats: car.seats,
                description: car.description,
                instantBook: car.instantBook,
                deliveryAvailable: car.deliveryAvailable,
                allowOneDayBooking: car.minimumTripDays == 1,
                savedMinTripDays: car.minimumTripDays,
                savedAllowOutsideAccra: car.allowOutsideAccra,
                withDriver: car.withDriver,
                airConditioning: car.airConditioning,
                deliveryFee: car.deliveryAvailable ? car.deliveryFee : 0,
                insuranceFee: car.insuranceFee,
                depositAmount: car.depositAmount,
                outsideAccraFee: car.outsideAccraFee,
                cancellationPolicy: car.cancellationPolicy.isEmpty ? "Moderate" : car.cancellationPolicy
            )
        }
        #if DEBUG
        // Sample values for how-to captures of a later step (see `initialStep`).
        if AppState.isScreenshotMode, ProcessInfo.processInfo.arguments.contains("-HAYAME_LISTING_STEP") {
            let args = ProcessInfo.processInfo.arguments
            draft.title = "Toyota Corolla 2020"; draft.brand = "Toyota"; draft.model = "Corolla"; draft.year = 2020
            draft.price = 450; draft.depositAmount = 500
            // `-HAYAME_LISTING_EMPTY_PRICE` keeps the price unset, as a new listing has it.
            if args.contains("-HAYAME_LISTING_EMPTY_PRICE") { draft.price = 0; draft.depositAmount = 0 }
            // `-HAYAME_LISTING_CAR_TYPE <type>` picks the body type (Bus and Van seat more).
            if let index = args.firstIndex(of: "-HAYAME_LISTING_CAR_TYPE"), args.indices.contains(index + 1) {
                draft.carType = args[index + 1]
            }
            if draft.carType.isEmpty { draft.carType = "SUV" }
            if draft.description.isEmpty { draft.description = "Clean, comfortable and well maintained. Pick-up at Accra Mall." }
            if draft.region.isEmpty { draft.region = "Greater Accra Region"; draft.city = "Accra" }
            // `-HAYAME_LISTING_OUTSIDE_FEE <amount>` fills the outside-region charge.
            if let index = args.firstIndex(of: "-HAYAME_LISTING_OUTSIDE_FEE"), args.indices.contains(index + 1) {
                draft.outsideAccraFee = Int(args[index + 1]) ?? 0
            }
        }
        #endif
        showInsuranceField = draft.insuranceFee > 0
        showDepositField = draft.depositAmount > 0
        configureGeneratedTitleState()
    }

    // MARK: Header

    /// Replaces the system bar: close or back, the mode title, a step counter,
    /// a thin segmented progress and, while creating, a "Save draft" link.
    private var editorHeader: some View {
        // No spacing here: the progress row is 28 points tall so its bars are
        // easy to tap, which is the 12 + 4 + 12 the rows used to sit apart by.
        VStack(spacing: 0) {
            ZStack {
                HStack {
                    Button(action: handleBackAction) {
                        Image(systemName: backLeavesEditor ? "xmark" : "chevron.left")
                            .font(.hayame(size: 15, weight: .bold))
                            .foregroundStyle(HayameTheme.brandNavy)
                            .contentTransition(.symbolEffect(.replace))
                            .frame(width: 40, height: 40)
                            .background(HayameTheme.fieldBackground, in: Circle())
                    }
                    .buttonStyle(HayamePressableStyle(scale: 0.9))
                    .accessibilityLabel(backLeavesEditor ? "Close" : "Back")

                    Spacer()

                    Text("\(currentStep.number) of \(ListingEditorStep.allCases.count)")
                        .font(.hayame(size: 12, weight: .bold))
                        .foregroundStyle(HayameTheme.brandBlue)
                        .contentTransition(.numericText())
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(HayameTheme.brandBlue.opacity(0.12), in: Capsule())
                }

                Text(modeTitle)
                    .font(.hayame(size: 17, weight: .bold))
                    .foregroundStyle(HayameTheme.brandNavy)
            }

            HostSegmentedProgress(
                currentIndex: currentStep.rawValue,
                count: ListingEditorStep.allCases.count,
                reachableIndex: reachableStepIndex,
                stepTitle: { ListingEditorStep(rawValue: $0)?.title ?? "" },
                onSelect: { index in
                    if let step = ListingEditorStep(rawValue: index) { selectStepFromProgress(step) }
                }
            )
            .coachMark("listing.progress")

            HStack {
                Text(currentStep.title)
                    .font(.hayame(size: 13, weight: .bold))
                    .foregroundStyle(HayameTheme.mutedText)
                    .contentTransition(.opacity)
                Spacer()
                if isCreate {
                    Button {
                        persistCreateDraftIfNeeded()
                        editorNotice = "Draft saved on this device."
                        editorError = nil
                        HayameHaptics.success()
                    } label: {
                        HStack(spacing: 5) {
                            Image(systemName: "tray.and.arrow.down")
                                .font(.hayame(size: 11, weight: .bold))
                            Text("Save draft")
                                .font(.hayame(size: 12, weight: .bold))
                        }
                        .foregroundStyle(HayameTheme.brandBlue)
                    }
                    .buttonStyle(.plain)
                    .disabled(isSaving)
                }
            }
        }
        // Lines up with the form's column on a wide screen.
        .hostWideColumn(isWide)
        .padding(.horizontal, HayameWide.pagePadding(isWide))
        .padding(.top, 12)
        .padding(.bottom, 10)
        .background(HayameTheme.pageBackground)
        .animation(HayameMotion.settle, value: currentStep)
    }

    @ViewBuilder
    private var currentStepContent: some View {
        switch currentStep {
        case .basicInfo:
            VStack(alignment: .leading, spacing: 16) {
                ListingEditorStepIntro(
                    title: "Basic Info",
                    subtitle: "Keep it clear and searchable. Guests should understand the car at a glance."
                )
                ListingEditorSectionCard {
                    VStack(alignment: .leading, spacing: 16) {
                        ListingEditorInputField(
                            title: "Listing title",
                            text: titleBinding,
                            placeholder: "e.g. Honda Civic 2019",
                            helpTitle: "Listing title",
                            helpMessage: "We auto-generate the default title from the brand, model, and year so listings stay clean and consistent. You can still edit it if you need a custom title."
                        )
                        Text(
                            hasCustomTitleOverride
                                ? "Custom title active. Clear it to return to the default format: \(generatedListingTitlePreview)"
                                : "Default format: \(generatedListingTitlePreview)"
                        )
                            .font(.hayame(size: 12, weight: .medium))
                            .foregroundStyle(HayameTheme.mutedText)

                        // Brand, Model and City are long lists: they open a
                        // sheet with a search box instead of a scrolling menu.
                        fieldPair {
                            ListingEditorPickerField(
                                title: "Brand",
                                selected: draft.brand.isEmpty ? "Select brand" : draft.brand
                            ) {
                                openPicker(.brand)
                            }
                            .coachMark("listing.brand")

                            ListingEditorPickerField(
                                title: "Model",
                                selected: draft.model.isEmpty ? "Select model" : draft.model
                            ) {
                                openPicker(.model)
                            }
                        }

                        ListingEditorSelectionField(
                            title: "Year",
                            selected: String(draft.year),
                            options: yearOptions.map(String.init)
                        ) { selection in
                            draft.year = Int(selection) ?? draft.year
                        }

                        Text(listingYearRangeLabel)
                            .font(.hayame(size: 12, weight: .medium))
                            .foregroundStyle(HayameTheme.mutedText)
                    }
                }
            }
            .coachTour(.listingBasics)

        case .vehicleDetails:
            VStack(alignment: .leading, spacing: 16) {
                ListingEditorStepIntro(
                    title: "Vehicle Details",
                    subtitle: "Help guests picture the experience before they ever open the photos."
                )
                ListingEditorSectionCard {
                    VStack(alignment: .leading, spacing: 16) {
                        fieldPair {
                            ListingEditorSelectionField(
                                title: "Car type",
                                selected: draft.carType.isEmpty ? "Select car type" : draft.carType,
                                options: MockDataService.carTypes
                            ) { draft.carType = $0 }

                            ListingEditorSelectionField(
                                title: "Transmission",
                                selected: draft.transmission,
                                options: MockDataService.transmissions
                            ) { draft.transmission = $0 }
                        }

                        fieldPair {
                            ListingEditorSelectionField(
                                title: "Fuel type",
                                selected: draft.fuelType,
                                options: MockDataService.fuels
                            ) { draft.fuelType = $0 }

                            ListingEditorSeatsField(
                                title: "Seats",
                                value: $draft.seats,
                                range: seatRange
                            )
                        }

                        ListingEditorTextArea(
                            title: "Description",
                            text: $draft.description,
                            placeholder: "Tell guests about condition, comfort, pickup ease, and anything useful before booking."
                        )

                        Text("Aim for at least 10 characters so the listing feels complete and trustworthy.")
                            .font(.hayame(size: 12, weight: .medium))
                            .foregroundStyle(HayameTheme.mutedText)
                    }
                }
            }

        case .pricing:
            VStack(alignment: .leading, spacing: 16) {
                ListingEditorStepIntro(
                    title: "Pricing",
                    subtitle: "Set the daily rate first, then add optional charges only if you need them."
                )

                ListingEditorSectionCard {
                    VStack(alignment: .leading, spacing: 16) {
                        ListingEditorHeroPriceField(value: $draft.price)
                            .coachMark("listing.price")

                        // Booking options sit next to the price so hosts cannot miss them.
                        VStack(alignment: .leading, spacing: 14) {
                            VStack(alignment: .leading, spacing: 3) {
                                Text("Booking options")
                                    .font(.hayame(size: 15, weight: .bold))
                                    .foregroundStyle(HayameTheme.brandNavy)
                                Text("Shown on the listing so guests know before they book.")
                                    .font(.hayame(size: 12, weight: .medium))
                                    .foregroundStyle(HayameTheme.mutedText)
                            }
                            ListingEditorMinimumTripRow(days: $draft.minTripDays)
                                .coachMark("listing.minTrip")
                            Rectangle()
                                .fill(HayameTheme.cardStroke)
                                .frame(height: 1)
                            VStack(alignment: .leading, spacing: 14) {
                                ListingEditorToggleRow(
                                    title: "Allow trips outside Greater Accra",
                                    subtitle: "Off: renters can only use the car within Greater Accra.",
                                    helpTitle: "Trips outside Greater Accra",
                                    helpMessage: "Leave this on if renters may drive the car to other regions. Turn it off to keep the car in Greater Accra: renters can only choose a trip area there, and the listing says so.",
                                    isOn: $draft.allowOutsideAccra
                                )
                                // The tip points at the switch alone: the charge under it
                                // can run below the button bar on a small screen.
                                .coachMark("listing.outside")
                                // The charge only matters when the car may leave Greater Accra.
                                if draft.allowOutsideAccra {
                                    ListingEditorAmountField(
                                        title: "Extra charge for trips outside Greater Accra",
                                        helper: "One-time per trip, added when the renter drives outside Greater Accra. Leave empty for no charge.",
                                        value: $draft.outsideAccraFee,
                                        range: 0...ListingDraft.maxOutsideAccraFee
                                    )
                                    .transition(.opacity.combined(with: .move(edge: .top)))
                                }
                            }
                            .animation(HayameMotion.snappy, value: draft.allowOutsideAccra)
                            .id(Self.outsideAnchorID)
                            Rectangle()
                                .fill(HayameTheme.cardStroke)
                                .frame(height: 1)
                            ListingEditorToggleRow(
                                title: "Comes with a driver",
                                subtitle: "You or your chauffeur drives. Tagged \"With driver\".",
                                helpTitle: "With driver",
                                helpMessage: "Turn this on if the car is only rented with a driver (chauffeur service). Guests see a \"With driver\" tag on the listing and will not expect to drive themselves.",
                                isOn: $draft.withDriver
                            )
                        }
                        .padding(14)
                        .background(HayameTheme.brandBlue.opacity(0.06), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 18, style: .continuous)
                                .strokeBorder(HayameTheme.brandBlue.opacity(0.25), lineWidth: 1)
                        )

                        VStack(alignment: .leading, spacing: 10) {
                            Text("Optional add-ons")
                                .font(.hayame(size: 15, weight: .bold))
                                .foregroundStyle(HayameTheme.brandNavy)

                            if showInsuranceField || draft.insuranceFee > 0 {
                                CurrencyInput(
                                    label: "Insurance (per trip)",
                                    value: $draft.insuranceFee,
                                    range: 0...2_000,
                                    step: 10,
                                    zeroRendersAsEmpty: true
                                )
                                Button {
                                    showInsuranceField = false
                                    draft.insuranceFee = 0
                                } label: {
                                    HostChipLabel(title: "Remove insurance", systemImage: "minus", tint: HayameTheme.danger, background: HayameTheme.danger.opacity(0.1))
                                }
                                .buttonStyle(HayamePressableStyle(scale: 0.95))
                            } else {
                                ListingEditorAddFieldButton(title: "Add insurance") {
                                    showInsuranceField = true
                                }
                            }

                            if showDepositField || draft.depositAmount > 0 {
                                CurrencyInput(
                                    label: "Security deposit (one-time, not per day)",
                                    value: $draft.depositAmount,
                                    range: 0...5_000,
                                    step: 50,
                                    zeroRendersAsEmpty: true
                                )
                                Button {
                                    showDepositField = false
                                    draft.depositAmount = 0
                                } label: {
                                    HostChipLabel(title: "Remove security deposit", systemImage: "minus", tint: HayameTheme.danger, background: HayameTheme.danger.opacity(0.1))
                                }
                                .buttonStyle(HayamePressableStyle(scale: 0.95))
                            } else {
                                ListingEditorAddFieldButton(title: "Add security deposit") {
                                    showDepositField = true
                                }
                            }
                        }
                    }
                }
            }
            .coachTour(.listingPricing)

        case .location:
            VStack(alignment: .leading, spacing: 16) {
                ListingEditorStepIntro(
                    title: "Location",
                    subtitle: "Guests search by region and city first, so keep both accurate."
                )
                ListingEditorSectionCard {
                    VStack(alignment: .leading, spacing: 16) {
                        fieldPair {
                            ListingEditorSelectionField(
                                title: "Region",
                                selected: draft.region.isEmpty ? "Select region" : draft.region,
                                options: MockDataService.regionsIncluding(draft.region)
                            ) { selection in
                                let normalized = MockDataService.normalizedRegion(selection)
                                if draft.region.caseInsensitiveCompare(normalized) != .orderedSame {
                                    draft.region = normalized
                                    let options = MockDataService.cities(for: normalized).filter { !$0.isEmpty }
                                    if !containsOption(draft.city, in: options) {
                                        draft.city = options.first ?? ""
                                    }
                                } else {
                                    draft.region = normalized
                                }
                            }

                            ListingEditorPickerField(
                                title: "City",
                                selected: draft.city.isEmpty ? "Select city" : draft.city
                            ) {
                                openPicker(.city)
                            }
                        }

                        Text("We’ll use this to place the listing where guests browse nearby cars.")
                            .font(.hayame(size: 12, weight: .medium))
                            .foregroundStyle(HayameTheme.mutedText)
                    }
                }
                ListingEditorSectionCard {
                    CarPinField(
                        pin: pin,
                        isLoading: isLoadingPin,
                        error: editorError == Self.pinRequiredMessage ? editorError : nil
                    ) {
                        showPinPicker = true
                    }
                }
            }

        case .featuresAndRules:
            VStack(alignment: .leading, spacing: 16) {
                ListingEditorStepIntro(
                    title: "Features & Rules",
                    subtitle: "Choose the booking settings that define how the listing behaves."
                )
                ListingEditorSectionCard {
                    VStack(alignment: .leading, spacing: 14) {
                        ListingEditorToggleRow(
                            title: "Instant Book",
                            subtitle: "Let qualified guests book faster.",
                            helpTitle: "Instant Book",
                            helpMessage: "When Instant Book is on, guests can confirm the trip immediately after payment instead of waiting for you to manually approve the request.",
                            isOn: $draft.instantBook
                        )
                        ListingEditorToggleRow(
                            title: "Delivery",
                            subtitle: "Offer drop-off or pickup service.",
                            helpTitle: "Delivery",
                            helpMessage: "Turn this on if you want guests to choose delivery during checkout. Add a delivery fee only if you charge for bringing the car to them.",
                            isOn: $draft.deliveryAvailable
                        )
                        ListingEditorToggleRow(title: "Air conditioning", subtitle: "Highlight comfort as a visible feature.", isOn: $draft.airConditioning)

                        ListingEditorSelectionField(
                            title: "Cancellation policy",
                            selected: draft.cancellationPolicy,
                            options: ["Flexible", "Moderate", "Strict"]
                        ) { draft.cancellationPolicy = $0 }
                    }
                }

                if draft.deliveryAvailable || draft.deliveryFee > 0 {
                    ListingEditorSectionCard {
                        VStack(alignment: .leading, spacing: 16) {
                            CurrencyInput(
                                label: "Delivery fee",
                                value: $draft.deliveryFee,
                                range: 0...2_000,
                                step: 10,
                                zeroRendersAsEmpty: true
                            )
                            Text("Only applied when delivery is enabled.")
                                .font(.hayame(size: 12, weight: .medium))
                                .foregroundStyle(HayameTheme.mutedText)
                        }
                    }
                }
            }

        case .photos:
            VStack(alignment: .leading, spacing: 16) {
                ListingEditorStepIntro(
                    title: "Photos",
                    subtitle: "Lead with the strongest image. The first photo becomes the cover guests see everywhere."
                )

                ListingEditorSectionCard {
                    VStack(alignment: .leading, spacing: 14) {
                        Text("Upload clean exterior and interior shots. Maximum \(maxPhotos) photos, up to 4MB each.")
                            .font(.hayame(size: 13, weight: .medium))
                            .foregroundStyle(HayameTheme.mutedText)

                        if isCreate {
                            if pendingUploads.isEmpty {
                                RoundedRectangle(cornerRadius: 20, style: .continuous)
                                    .fill(HayameTheme.brandLight)
                                    .frame(height: 180)
                                    .overlay(
                                        VStack(spacing: 10) {
                                            Image(systemName: "photo.on.rectangle.angled")
                                                .font(.hayame(size: 28, weight: .bold))
                                                .foregroundStyle(HayameTheme.brandBlue)
                                            Text("No photos selected yet")
                                                .font(.hayame(size: 15, weight: .bold))
                                                .foregroundStyle(HayameTheme.brandNavy)
                                        }
                                    )
                            } else {
                                LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: isWide ? 3 : 2), spacing: 12) {
                                    ForEach(Array(pendingUploads.enumerated()), id: \.element.id) { index, pending in
                                        ListingEditorPendingPhotoTile(
                                            upload: pending,
                                            isCover: index == 0,
                                            onRemove: {
                                                removePendingUpload(id: pending.id)
                                            }
                                        )
                                        .onDrag {
                                            draggedPendingUploadID = pending.id
                                            return NSItemProvider(object: pending.id.uuidString as NSString)
                                        }
                                        .onDrop(
                                            of: [UTType.text],
                                            delegate: PendingUploadDropDelegate(
                                                target: pending,
                                                items: $pendingUploads,
                                                draggedID: $draggedPendingUploadID
                                            )
                                        )
                                    }
                                }

                                Text("Drag to reorder. The first photo is always the cover.")
                                    .font(.hayame(size: 12, weight: .medium))
                                    .foregroundStyle(HayameTheme.mutedText)
                            }

                            HStack(spacing: 8) {
                                PhotosPicker(
                                    selection: $pendingPickerItems,
                                    maxSelectionCount: max(1, maxPhotos - pendingUploads.count),
                                    matching: .images
                                ) {
                                    HostChipLabel(
                                        title: pendingUploads.count >= maxPhotos ? "Photo limit reached" : "Add from Photos",
                                        systemImage: "photo.on.rectangle",
                                        tint: .white,
                                        background: HayameTheme.brandBlue
                                    )
                                }
                                .buttonStyle(HayamePressableStyle(scale: 0.95))
                                .disabled(isSaving || pendingUploads.count >= maxPhotos)

                                Button {
                                    showFileImporter = true
                                } label: {
                                    HostChipLabel(title: "Add from Files", systemImage: "folder")
                                }
                                .buttonStyle(HayamePressableStyle(scale: 0.95))
                                .disabled(isSaving || pendingUploads.count >= maxPhotos)
                            }
                            .opacity(isSaving || pendingUploads.count >= maxPhotos ? 0.6 : 1)
                        } else {
                            if let existingCoverURL {
                                CachedRemoteImage(url: existingCoverURL, targetSize: CGSize(width: 760, height: 540)) {
                                    RoundedRectangle(cornerRadius: 18, style: .continuous)
                                        .fill(HayameTheme.brandLight)
                                } failure: {
                                    RoundedRectangle(cornerRadius: 18, style: .continuous)
                                        .fill(HayameTheme.brandLight)
                                }
                                .frame(height: 200)
                                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                                .overlay(alignment: .topLeading) {
                                    Text("Current cover")
                                        .font(.hayame(size: 11, weight: .bold))
                                        .foregroundStyle(.white)
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 6)
                                        .background(HayameTheme.brandBlue)
                                        .clipShape(Capsule())
                                        .padding(12)
                                }
                            }

                            if case .edit(let car) = mode {
                                NavigationLink {
                                    HostListingPhotosScreen(carID: car.id, carTitle: car.displayTitle)
                                } label: {
                                    HostLinkRow(systemImage: "photo.on.rectangle", title: "Manage photos", subtitle: selectedPhotosSummary)
                                }
                                .buttonStyle(HayamePressableStyle(scale: 0.985))
                            }
                        }
                    }
                }
            }

        case .review:
            VStack(alignment: .leading, spacing: 16) {
                ListingEditorStepIntro(
                    title: "Review & Publish",
                    subtitle: "Check the full listing once, then publish with confidence."
                )

                if isWide {
                    // Two columns of summaries, so the whole listing is seen at once.
                    LazyVGrid(
                        columns: Array(repeating: GridItem(.flexible(), spacing: 16, alignment: .top), count: 2),
                        alignment: .leading,
                        spacing: 16
                    ) {
                        reviewCards
                    }
                } else {
                    reviewCards
                }
            }
            .coachTour(.listingReview)
        }
    }

    /// The summaries on Review, one per step, each with its own Edit.
    @ViewBuilder
    private var reviewCards: some View {
        reviewSummaryCard(
            title: "Basic info",
            step: .basicInfo,
            editCoachMark: "listing.reviewEdit",
            lines: [
                draft.title.isEmpty ? "Title pending" : draft.title,
                [draft.brand, draft.model, String(draft.year)].filter { !$0.isEmpty }.joined(separator: " • ")
            ]
        )

        reviewSummaryCard(
            title: "Vehicle details",
            step: .vehicleDetails,
            lines: [
                [draft.carType, draft.transmission, draft.fuelType].filter { !$0.isEmpty }.joined(separator: " • "),
                "\(draft.seats) seats",
                draft.description.isEmpty ? "Description pending" : draft.description
            ]
        )

        reviewSummaryCard(
            title: "Pricing",
            step: .pricing,
            lines: [
                draft.price > 0 ? "GHS \(draft.price) / day" : "Daily price pending",
                draft.minTripDays == 1 ? "Minimum trip: 1 day" : "Minimum trip: \(draft.minTripDays) days",
                !draft.allowOutsideAccra
                    ? "Within Greater Accra only"
                    : (draft.outsideAccraFee > 0
                        ? "Outside Greater Accra: + GHS \(draft.outsideAccraFee) per trip"
                        : "Trips outside Greater Accra allowed"),
                draft.insuranceFee > 0 ? "Insurance: GHS \(draft.insuranceFee)" : "Insurance not added",
                draft.depositAmount > 0 ? "Deposit: GHS \(draft.depositAmount)" : "Deposit not added"
            ]
        )

        reviewSummaryCard(
            title: "Location",
            step: .location,
            lines: [
                draft.region.isEmpty ? "Region pending" : draft.region,
                draft.city.isEmpty ? "City pending" : draft.city,
                pin == nil ? "Car's spot not marked yet" : "Car's spot: \(pin?.label ?? "marked on the map")"
            ]
        )

        reviewSummaryCard(
            title: "Features & rules",
            step: .featuresAndRules,
            lines: [
                draft.instantBook ? "Instant Book enabled" : "Instant Book off",
                draft.deliveryAvailable ? "Delivery enabled" : "Delivery off",
                draft.withDriver ? "Comes with a driver" : "Self-drive",
                draft.airConditioning ? "Air conditioning included" : "Air conditioning off",
                draft.cancellationPolicy
            ]
        )

        ListingEditorSectionCard {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text("Photos")
                        .font(.hayame(size: 16, weight: .bold))
                        .foregroundStyle(HayameTheme.brandNavy)
                    Spacer()
                    Button("Edit") {
                        editFromReview(.photos)
                    }
                    .font(.hayame(size: 13, weight: .bold))
                }

                Text(selectedPhotosSummary)
                    .font(.hayame(size: 13, weight: .medium))
                    .foregroundStyle(HayameTheme.mutedText)

                if let currentCoverPreview {
                    Image(uiImage: currentCoverPreview)
                        .resizable()
                        .scaledToFill()
                        .frame(height: 180)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                } else if let existingCoverURL {
                    CachedRemoteImage(url: existingCoverURL, targetSize: CGSize(width: 760, height: 540)) {
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .fill(HayameTheme.brandLight)
                    } failure: {
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .fill(HayameTheme.brandLight)
                    }
                    .frame(height: 180)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
            }
        }
    }

    @ViewBuilder
    private func reviewSummaryCard(
        title: String,
        step: ListingEditorStep,
        editCoachMark: String? = nil,
        lines: [String]
    ) -> some View {
        ListingEditorSectionCard {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text(title)
                        .font(.hayame(size: 16, weight: .bold))
                        .foregroundStyle(HayameTheme.brandNavy)
                    Spacer()
                    if let editCoachMark {
                        Button("Edit") {
                            editFromReview(step)
                        }
                        .font(.hayame(size: 13, weight: .bold))
                        .coachMark(editCoachMark)
                    } else {
                        Button("Edit") {
                            editFromReview(step)
                        }
                        .font(.hayame(size: 13, weight: .bold))
                    }
                }

                ForEach(lines.filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }, id: \.self) { line in
                    Text(line)
                        .font(.hayame(size: 13, weight: .medium))
                        .foregroundStyle(HayameTheme.mutedText)
                }
            }
        }
    }

    private func handleBackAction() {
        // A step opened from Review goes back to Review, changes kept.
        if returnToReview, currentStep != .review {
            returnToReview = false
            editorError = nil
            jump(to: .review)
            return
        }
        if currentStep == .basicInfo {
            dismiss()
            return
        }
        guard let previous = currentStep.previous else { return }
        editorError = nil
        jump(to: previous)
    }

    private func handlePrimaryAction() {
        editorNotice = nil
        if currentStep == .review {
            Task { await saveListing() }
            return
        }

        if let error = validationError(for: currentStep) {
            editorError = error
            HayameHaptics.warning()
            return
        }

        editorError = nil
        if returnToReview {
            returnToReview = false
            jump(to: .review)
            return
        }
        if let next = currentStep.next {
            jump(to: next)
        }
    }

    private func jump(to step: ListingEditorStep) {
        dismissEditorKeyboard()
        isMovingForward = step.rawValue > currentStep.rawValue
        if step.rawValue > furthestStep.rawValue {
            furthestStep = step
        }
        withAnimation(.easeInOut(duration: 0.22)) {
            currentStep = step
        }
    }

    /// Review's "Edit": open the step, then come straight back.
    private func editFromReview(_ step: ListingEditorStep) {
        editorError = nil
        returnToReview = true
        jump(to: step)
    }

    /// A tap on one of the header's progress bars.
    private func selectStepFromProgress(_ step: ListingEditorStep) {
        guard step != currentStep, step.rawValue <= reachableStepIndex, !isSaving else { return }
        // Going forward still needs the step being left to be complete.
        if step.rawValue > currentStep.rawValue, let error = validationError(for: currentStep) {
            editorError = error
            HayameHaptics.warning()
            return
        }
        editorError = nil
        if step == .review {
            returnToReview = false
        } else if currentStep == .review {
            returnToReview = true
        }
        HayameHaptics.select()
        jump(to: step)
    }

    private func dismissEditorKeyboard() {
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
    }

    // MARK: Searchable pickers

    private func openPicker(_ picker: ListingEditorPicker) {
        dismissEditorKeyboard()
        activePicker = picker
    }

    private func pickerOptions(for picker: ListingEditorPicker) -> [String] {
        switch picker {
        case .brand: return MockDataService.makesIncluding(draft.brand)
        case .model: return modelOptions
        case .city: return cityOptions
        }
    }

    private func pickerSelection(for picker: ListingEditorPicker) -> String {
        switch picker {
        case .brand: return draft.brand
        case .model: return draft.model
        case .city: return draft.city
        }
    }

    /// Shown when there is nothing to pick from yet.
    private func pickerEmptyMessage(for picker: ListingEditorPicker) -> String {
        switch picker {
        case .brand: return "No matches"
        case .model: return draft.brand.isEmpty ? "Choose a brand first." : "No matches"
        case .city: return draft.region.isEmpty ? "Choose a region first." : "No matches"
        }
    }

    private func applyPickerChoice(_ choice: String, for picker: ListingEditorPicker) {
        switch picker {
        case .brand:
            let normalized = MockDataService.normalizedMake(choice)
            if draft.brand.caseInsensitiveCompare(normalized) != .orderedSame {
                draft.brand = normalized
                if !containsOption(draft.model, in: MockDataService.models(for: normalized)) {
                    draft.model = ""
                }
            } else {
                draft.brand = normalized
            }
        case .model:
            draft.model = choice
        case .city:
            draft.city = choice
        }
    }

    private var debugInitialPickerQuery: String {
        #if DEBUG
        return debugPickerQuery
        #else
        return ""
        #endif
    }

    #if DEBUG
    /// Screenshot runs cannot tap, so a few launch arguments drive the form:
    /// `-HAYAME_LISTING_PICKER <brand|model|city>[:text]` opens that picker with text typed,
    /// `-HAYAME_LISTING_DEMO scrollnext` scrolls the step to its end and presses Next,
    /// `-HAYAME_LISTING_DEMO scroll` only scrolls (`scrolloutside` to the outside-region charge),
    /// `-HAYAME_LISTING_DEMO next` presses Next,
    /// `-HAYAME_LISTING_DEMO edit<N>` opens step N from Review, as its Edit button does, and
    /// `-HAYAME_LISTING_DEMO tap<N>` taps the Nth progress bar.
    private func runDebugDemoIfNeeded(_ scrollProxy: ScrollViewProxy) {
        guard AppState.isScreenshotMode else { return }
        let args = ProcessInfo.processInfo.arguments
        func value(_ key: String) -> String? {
            guard let index = args.firstIndex(of: key), args.indices.contains(index + 1) else { return nil }
            return args[index + 1]
        }
        if let raw = value("-HAYAME_LISTING_PICKER") {
            let parts = raw.split(separator: ":", maxSplits: 1).map(String.init)
            if let picker = ListingEditorPicker(rawValue: parts[0]) {
                debugPickerQuery = parts.count > 1 ? parts[1] : ""
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { openPicker(picker) }
            }
        }
        guard let demo = value("-HAYAME_LISTING_DEMO")?.lowercased() else { return }
        if demo == "scrollnext" {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) {
                withAnimation { scrollProxy.scrollTo(Self.bottomAnchorID, anchor: .bottom) }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 4.5) { handlePrimaryAction() }
        } else if demo == "scroll" || demo == "scrolloutside" {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) {
                withAnimation {
                    if demo == "scroll" {
                        scrollProxy.scrollTo(Self.bottomAnchorID, anchor: .bottom)
                    } else {
                        scrollProxy.scrollTo(Self.outsideAnchorID, anchor: .center)
                    }
                }
            }
        } else if demo == "next" {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { handlePrimaryAction() }
        } else if demo.hasPrefix("edit"), let number = Int(demo.dropFirst(4)), let step = ListingEditorStep(rawValue: number - 1) {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { editFromReview(step) }
        } else if demo.hasPrefix("tap"), let number = Int(demo.dropFirst(3)), let step = ListingEditorStep(rawValue: number - 1) {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { selectStepFromProgress(step) }
        }
    }
    #endif

    @MainActor
    private func saveListing() async {
        guard !isSaving else { return }
        if let invalidStep = firstInvalidStep(), let error = validationError(for: invalidStep) {
            editorError = error
            // Fix it there, then one tap comes back to Review.
            returnToReview = invalidStep != .review
            jump(to: invalidStep)
            return
        }
        isSaving = true
        editorError = nil
        editorNotice = nil
        defer { isSaving = false }

        do {
            switch mode {
            case .create:
                let created = try await appState.createListingNow(from: draft)
                await savePinIfChanged(carID: created.id)
                let uploadsToProcess = Array(pendingUploads.prefix(maxPhotos))
                clearCreateDraft()
                pendingUploads = []
                draft = baselineDraft
                if !uploadsToProcess.isEmpty {
                    Task {
                        await uploadPendingPhotosAfterCreation(
                            carID: created.id,
                            uploads: uploadsToProcess
                        )
                    }
                }
                appState.hostTab = .cars
                dismiss()
            case .edit(let car):
                _ = try await appState.updateListingNow(car, from: draft)
                await savePinIfChanged(carID: car.id)
                appState.hostTab = .cars
                dismiss()
            }
        } catch {
            editorError = AppState.userFacingMessage(error, fallback: "Something went wrong. Please try again.")
        }
    }

    /// The pin is kept apart from the listing, so it is saved on its own once
    /// the listing exists. A failure here never undoes the saved listing.
    private func savePinIfChanged(carID: String) async {
        guard let pin, pinDirty else { return }
        do {
            try await appState.saveCarPin(carID: carID, pin: pin)
            pinDirty = false
        } catch {
            appState.syncErrorMessage = "The listing was saved, but the car's location pin was not. Open the listing and set the pin again."
        }
    }

    /// Editing: shows the pin the host marked before.
    private func loadExistingPin() async {
        #if DEBUG
        // `-HAYAME_OPEN_PIN_PICKER` opens the map for marking the car's spot, for captures.
        if AppState.isScreenshotMode, ProcessInfo.processInfo.arguments.contains("-HAYAME_OPEN_PIN_PICKER") {
            try? await Task.sleep(nanoseconds: 1_000_000_000)
            showPinPicker = true
        }
        #endif
        guard case .edit(let car) = mode, pin == nil else { return }
        isLoadingPin = true
        let location = await appState.carLocation(carID: car.id)
        if !pinDirty, let existing = location?.pin {
            pin = existing
        }
        isLoadingPin = false
    }

    @MainActor
    private func uploadPendingPhotosAfterCreation(
        carID: String,
        uploads: [PendingListingUpload]
    ) async {
        var uploadFailures: [String] = []

        for pending in uploads {
            do {
                _ = try await appState.uploadListingPhoto(
                    carID: carID,
                    fileData: pending.data,
                    fileName: "car-photo-\(UUID().uuidString).jpg",
                    mimeType: "image/jpeg",
                    replacePhotoID: nil
                )
            } catch {
                uploadFailures.append(AppState.userFacingMessage(error, fallback: "Something went wrong. Please try again."))
            }
        }

        if !uploadFailures.isEmpty {
            appState.syncErrorMessage = "Listing created, but some photos failed to upload. Open the listing and add the remaining photos."
        }
    }

    @MainActor
    private func queuePickerImages(_ items: [PhotosPickerItem]) async {
        guard case .create = mode else { return }
        var imported = 0

        for item in items {
            guard pendingUploads.count < maxPhotos else { break }
            do {
                guard let rawData = try await item.loadTransferable(type: Data.self) else { continue }
                let prepared = try prepareImageForListingUpload(rawData)
                appendPendingUpload(data: prepared, name: "photo-\(pendingUploads.count + 1).jpg")
                imported += 1
            } catch {
                editorError = AppState.userFacingMessage(error, fallback: "Something went wrong. Please try again.")
            }
        }

        if imported > 0 {
            editorNotice = "\(pendingUploads.count) photo(s) ready."
        }
    }

    @MainActor
    private func queueFileImporterImages(_ result: Result<[URL], Error>) async {
        guard case .create = mode else { return }
        switch result {
        case .failure(let error):
            editorError = AppState.userFacingMessage(error, fallback: "Something went wrong. Please try again.")
        case .success(let urls):
            var imported = 0
            for url in urls {
                guard pendingUploads.count < maxPhotos else { break }
                let secured = url.startAccessingSecurityScopedResource()
                do {
                    let data = try Data(contentsOf: url)
                    let prepared = try prepareImageForListingUpload(data)
                    appendPendingUpload(data: prepared, name: url.lastPathComponent)
                    imported += 1
                } catch {
                    editorError = AppState.userFacingMessage(error, fallback: "Something went wrong. Please try again.")
                }
                if secured {
                    url.stopAccessingSecurityScopedResource()
                }
            }
            if imported > 0 {
                editorNotice = "\(pendingUploads.count) photo(s) ready."
            }
        }
    }

    private func appendPendingUpload(data: Data, name: String) {
        guard pendingUploads.count < maxPhotos else { return }
        // A photo answers "add at least one photo"; photos are not part of the
        // draft, so that message is cleared here.
        if editorError == Self.photoRequiredMessage {
            editorError = nil
        }
        pendingUploads.append(
            PendingListingUpload(
                name: name,
                data: data,
                preview: UIImage(data: data)
            )
        )
    }

    private func removePendingUpload(id: PendingListingUpload.ID) {
        pendingUploads.removeAll { $0.id == id }
        editorNotice = pendingUploads.isEmpty ? nil : "\(pendingUploads.count) photo(s) ready."
    }

    private func prepareImageForListingUpload(_ data: Data) throws -> Data {
        try prepareListingImageForUpload(data: data, maxBytes: maxPhotoBytes)
    }

    private func persistCreateDraftIfNeeded() {
        guard case .create = mode else { return }
        let defaults = UserDefaults.standard
        if draft == baselineDraft || draft == ListingDraft() {
            defaults.removeObject(forKey: createDraftStorageKey)
            return
        }
        if let encoded = try? JSONEncoder().encode(draft) {
            defaults.set(encoded, forKey: createDraftStorageKey)
        }
    }

    private func restoreCreateDraftIfAvailable() {
        guard case .create = mode else { return }
        let defaults = UserDefaults.standard
        guard let data = defaults.data(forKey: createDraftStorageKey) else { return }
        guard let decoded = try? JSONDecoder().decode(ListingDraft.self, from: data) else { return }
        draft = decoded
        editorNotice = "Draft restored."
    }

    private func clearCreateDraft() {
        UserDefaults.standard.removeObject(forKey: createDraftStorageKey)
    }

    private func containsOption(_ value: String, in options: [String]) -> Bool {
        let trimmedValue = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedValue.isEmpty else { return false }
        return options.contains(where: { $0.caseInsensitiveCompare(trimmedValue) == .orderedSame })
    }

    private func normalizedTitle(_ value: String) -> String {
        value
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
    }

    private func configureGeneratedTitleState() {
        let generated = normalizedTitle(generatedListingTitle ?? "")
        let current = normalizedTitle(draft.title)
        lastAutoGeneratedTitle = generated
        hasCustomTitleOverride = !current.isEmpty &&
            (generated.isEmpty || current.caseInsensitiveCompare(generated) != .orderedSame)

        if current.isEmpty, !generated.isEmpty {
            draft.title = generated
            hasCustomTitleOverride = false
        }
    }

    private func updateTitleOverrideState(using rawValue: String) {
        let current = normalizedTitle(rawValue)
        let generated = normalizedTitle(generatedListingTitle ?? "")
        hasCustomTitleOverride = !current.isEmpty &&
            (generated.isEmpty || current.caseInsensitiveCompare(generated) != .orderedSame)

        if current.isEmpty {
            syncGeneratedListingTitleIfNeeded(force: true)
        }
    }

    private func syncGeneratedListingTitleIfNeeded(force: Bool = false) {
        let generated = normalizedTitle(generatedListingTitle ?? "")
        let current = normalizedTitle(draft.title)
        let previousGenerated = normalizedTitle(lastAutoGeneratedTitle)
        let matchesPreviousGenerated = !previousGenerated.isEmpty &&
            current.caseInsensitiveCompare(previousGenerated) == .orderedSame
        let shouldApply = force || current.isEmpty || !hasCustomTitleOverride || matchesPreviousGenerated

        lastAutoGeneratedTitle = generated

        if generated.isEmpty, !force, !current.isEmpty {
            return
        }

        guard shouldApply else { return }
        if draft.title != generated {
            draft.title = generated
        }
        hasCustomTitleOverride = false
    }

    private func firstInvalidStep() -> ListingEditorStep? {
        ListingEditorStep.allCases.first { validationError(for: $0) != nil }
    }

    private func validationError(for step: ListingEditorStep) -> String? {
        switch step {
        case .basicInfo:
            if draft.title.trimmingCharacters(in: .whitespacesAndNewlines).count < 3 {
                return "Add a listing title before continuing."
            }
            if draft.brand.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                return "Select a brand to continue."
            }
            if draft.model.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                return "Select a model to continue."
            }
            if !(minListingYear...maxListingYear).contains(draft.year) {
                return "Choose a valid year."
            }
        case .vehicleDetails:
            if draft.carType.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                return "Select a car type to continue."
            }
            let seats = seatRange
            if !seats.contains(draft.seats) {
                return "Seats must be between \(seats.lowerBound) and \(seats.upperBound)."
            }
            if draft.description.trimmingCharacters(in: .whitespacesAndNewlines).count < 10 {
                return "Description must be at least 10 characters."
            }
        case .pricing:
            if draft.price <= 0 {
                return "Enter your daily price to continue."
            }
            if !(50...10_000).contains(draft.price) {
                return "Daily price must be between GHS 50 and GHS 10,000."
            }
        case .location:
            if draft.region.trimmingCharacters(in: .whitespacesAndNewlines).count < 2 {
                return "Select a region to continue."
            }
            if draft.city.trimmingCharacters(in: .whitespacesAndNewlines).count < 2 {
                return "Select a city to continue."
            }
            if isCreate && pin == nil {
                return Self.pinRequiredMessage
            }
        case .featuresAndRules:
            if !["Flexible", "Moderate", "Strict"].contains(draft.cancellationPolicy) {
                return "Choose a valid cancellation policy."
            }
        case .photos:
            if isCreate && pendingUploads.isEmpty {
                return Self.photoRequiredMessage
            }
        case .review:
            return nil
        }
        return nil
    }
}

extension ListingEditorScreen {
    /// Where the form opens. Always the first step, except in debug screenshot runs, where
    /// `-HAYAME_LISTING_STEP <1...7>` opens a later step filled with sample values, to
    /// capture it for how-to videos.
    fileprivate static var initialStep: ListingEditorStep {
        #if DEBUG
        let args = ProcessInfo.processInfo.arguments
        if AppState.isScreenshotMode, let index = args.firstIndex(of: "-HAYAME_LISTING_STEP"), args.indices.contains(index + 1),
           let number = Int(args[index + 1]), let step = ListingEditorStep(rawValue: number - 1) {
            return step
        }
        #endif
        return .basicInfo
    }
}

private enum ListingEditorStep: Int, CaseIterable, Identifiable {
    case basicInfo
    case vehicleDetails
    case pricing
    case location
    case featuresAndRules
    case photos
    case review

    var id: Int { rawValue }

    var number: Int { rawValue + 1 }

    var title: String {
        switch self {
        case .basicInfo: return "Basic Info"
        case .vehicleDetails: return "Vehicle Details"
        case .pricing: return "Pricing"
        case .location: return "Location"
        case .featuresAndRules: return "Features & Rules"
        case .photos: return "Photos"
        case .review: return "Review & Publish"
        }
    }

    var shortTitle: String {
        switch self {
        case .basicInfo: return "Info"
        case .vehicleDetails: return "Details"
        case .pricing: return "Pricing"
        case .location: return "Place"
        case .featuresAndRules: return "Rules"
        case .photos: return "Photos"
        case .review: return "Review"
        }
    }

    var next: ListingEditorStep? {
        ListingEditorStep(rawValue: rawValue + 1)
    }

    var previous: ListingEditorStep? {
        ListingEditorStep(rawValue: rawValue - 1)
    }
}

private struct ListingEditorStepIntro: View {
    let title: String
    let subtitle: String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.hayame(size: 24, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)
            Text(subtitle)
                .font(.hayame(size: 13, weight: .medium))
                .foregroundStyle(HayameTheme.mutedText)
        }
    }
}

private struct ListingEditorSectionCard<Content: View>: View {
    let content: Content

    init(@ViewBuilder content: () -> Content) {
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            content
        }
        .padding(18)
        .background(HayameTheme.cardBackground, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .stroke(HayameTheme.cardStroke, lineWidth: 1)
        )
        .shadow(color: HayameTheme.cardShadow, radius: 12, x: 0, y: 6)
    }
}

private struct ListingEditorStatusBanner: View {
    let text: String
    let color: Color

    var body: some View {
        HStack(spacing: 10) {
            Circle()
                .fill(color)
                .frame(width: 10, height: 10)
            Text(text)
                .font(.hayame(size: 13, weight: .semibold))
                .foregroundStyle(color)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        // An opaque base: the banner sits on the bottom bar's glass.
        .background {
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .fill(HayameTheme.cardBackground)
                .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(color.opacity(0.10)))
        }
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .strokeBorder(color.opacity(0.35), lineWidth: 1)
        )
        .accessibilityElement(children: .combine)
    }
}

private struct ListingEditorInputField: View {
    let title: String
    @Binding var text: String
    let placeholder: String
    var helpTitle: String? = nil
    var helpMessage: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ListingEditorFieldLabel(
                title: title,
                helpTitle: helpTitle,
                helpMessage: helpMessage
            )

            TextField(placeholder, text: $text)
                .textInputAutocapitalization(.words)
                .disableAutocorrection(true)
                .padding(.horizontal, 14)
                .padding(.vertical, 14)
                .background(HayameTheme.brandLight, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .stroke(HayameTheme.cardStroke, lineWidth: 1)
                )
        }
    }
}

private struct ListingEditorSelectionField: View {
    let title: String
    let selected: String
    let options: [String]
    let onSelected: (String) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.hayame(size: 14, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)

            Menu {
                ForEach(options.filter { !$0.isEmpty }, id: \.self) { option in
                    Button(option) {
                        onSelected(option)
                    }
                }
            } label: {
                HStack(spacing: 12) {
                    Text(selected)
                        .font(.hayame(size: 16, weight: .semibold))
                        .foregroundStyle(selected.localizedCaseInsensitiveContains("select") ? HayameTheme.mutedText : HayameTheme.brandNavy)
                    Spacer()
                    Image(systemName: "chevron.down")
                        .font(.hayame(size: 12, weight: .bold))
                        .foregroundStyle(HayameTheme.brandBlue)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 14)
                .background(HayameTheme.brandLight, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .stroke(HayameTheme.cardStroke, lineWidth: 1)
                )
            }
        }
    }
}

/// The long lists of the listing form, which open with a search box.
private enum ListingEditorPicker: String, Identifiable {
    case brand
    case model
    case city

    var id: String { rawValue }

    var title: String {
        switch self {
        case .brand: return "Brand"
        case .model: return "Model"
        case .city: return "City"
        }
    }

    var searchPlaceholder: String {
        switch self {
        case .brand: return "Search brands"
        case .model: return "Search models"
        case .city: return "Search cities"
        }
    }
}

/// Looks like a selection field, but opens the searchable picker.
private struct ListingEditorPickerField: View {
    let title: String
    let selected: String
    let action: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.hayame(size: 14, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)

            Button(action: action) {
                HStack(spacing: 12) {
                    Text(selected)
                        .font(.hayame(size: 16, weight: .semibold))
                        .foregroundStyle(selected.localizedCaseInsensitiveContains("select") ? HayameTheme.mutedText : HayameTheme.brandNavy)
                        .lineLimit(1)
                    Spacer()
                    Image(systemName: "magnifyingglass")
                        .font(.hayame(size: 13, weight: .bold))
                        .foregroundStyle(HayameTheme.brandBlue)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 14)
                .background(HayameTheme.brandLight, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .stroke(HayameTheme.cardStroke, lineWidth: 1)
                )
                .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            .buttonStyle(HayamePressableStyle(scale: 0.985))
            .accessibilityLabel("\(title), \(selected)")
            .accessibilityHint("Opens a list you can search")
        }
    }
}

/// A list with a search box on top: type a few letters, tap the match.
private struct ListingEditorSearchSheet: View {
    let title: String
    let placeholder: String
    let options: [String]
    let selected: String
    var emptyMessage: String = "No matches"
    var initialQuery: String = ""
    let onSelect: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @FocusState private var searchFocused: Bool

    /// Names starting with the text first, then names that contain it.
    static func matches(in options: [String], query: String) -> [String] {
        let names = options.filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        let needle = fold(query.trimmingCharacters(in: .whitespacesAndNewlines))
        guard !needle.isEmpty else { return names }
        var leading: [String] = []
        var containing: [String] = []
        for name in names {
            let folded = fold(name)
            if folded.hasPrefix(needle) {
                leading.append(name)
            } else if folded.contains(needle) {
                containing.append(name)
            }
        }
        return leading + containing
    }

    private static func fold(_ value: String) -> String {
        value.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: .current)
    }

    private var results: [String] {
        Self.matches(in: options, query: query)
    }

    private var isSearching: Bool {
        !query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text(title)
                    .font(.hayame(size: 20, weight: .bold))
                    .foregroundStyle(HayameTheme.brandNavy)
                Spacer()
                Button {
                    dismiss()
                } label: {
                    Image(systemName: "xmark")
                        .font(.hayame(size: 13, weight: .bold))
                        .foregroundStyle(HayameTheme.brandNavy)
                        .frame(width: 36, height: 36)
                        .background(HayameTheme.fieldBackground, in: Circle())
                }
                .buttonStyle(HayamePressableStyle(scale: 0.9))
                .accessibilityLabel("Close")
            }
            .padding(.horizontal, 20)
            .padding(.top, 22)
            .padding(.bottom, 14)

            HStack(spacing: 10) {
                Image(systemName: "magnifyingglass")
                    .font(.hayame(size: 15, weight: .semibold))
                    .foregroundStyle(HayameTheme.mutedText)
                TextField(placeholder, text: $query)
                    .font(.hayame(size: 16, weight: .medium))
                    .foregroundStyle(HayameTheme.brandNavy)
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.never)
                    .submitLabel(.done)
                    .focused($searchFocused)
                    .onSubmit {
                        // Return picks the only match.
                        if isSearching, results.count == 1, let only = results.first { choose(only) }
                    }
                if !query.isEmpty {
                    Button {
                        query = ""
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .font(.hayame(size: 16, weight: .semibold))
                            .foregroundStyle(HayameTheme.mutedText)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Clear search")
                }
            }
            .padding(.horizontal, 14)
            .frame(height: 48)
            .background(HayameTheme.fieldBackground, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(searchFocused ? HayameTheme.brandBlue.opacity(0.55) : HayameTheme.cardStroke, lineWidth: 1)
            )
            .padding(.horizontal, 20)
            .padding(.bottom, 10)

            ScrollView(showsIndicators: false) {
                LazyVStack(spacing: 0) {
                    if results.isEmpty {
                        Text(isSearching ? "No matches" : emptyMessage)
                            .font(.hayame(size: 15, weight: .medium))
                            .foregroundStyle(HayameTheme.mutedText)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, 20)
                            .padding(.vertical, 18)
                    } else {
                        ForEach(results, id: \.self) { option in
                            let isCurrent = option.caseInsensitiveCompare(selected) == .orderedSame
                            Button {
                                choose(option)
                            } label: {
                                HStack(spacing: 12) {
                                    Text(option)
                                        .font(.hayame(size: 16, weight: isCurrent ? .bold : .semibold))
                                        .foregroundStyle(HayameTheme.brandNavy)
                                        .multilineTextAlignment(.leading)
                                    Spacer(minLength: 8)
                                    if isCurrent {
                                        Image(systemName: "checkmark")
                                            .font(.hayame(size: 14, weight: .bold))
                                            .foregroundStyle(HayameTheme.brandBlue)
                                    }
                                }
                                .padding(.horizontal, 20)
                                .padding(.vertical, 15)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityAddTraits(isCurrent ? .isSelected : [])

                            Rectangle()
                                .fill(HayameTheme.cardStroke)
                                .frame(height: 1)
                                .padding(.leading, 20)
                        }
                    }
                }
                .padding(.bottom, 24)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .background(HayameTheme.pageBackground.ignoresSafeArea())
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .onAppear {
            query = initialQuery
            // Focus once the sheet has finished rising, or the keyboard is dropped.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
                searchFocused = true
            }
        }
    }

    private func choose(_ option: String) {
        HayameHaptics.select()
        onSelect(option)
        dismiss()
    }
}

private struct ListingEditorTextArea: View {
    let title: String
    @Binding var text: String
    let placeholder: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.hayame(size: 14, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)

            ZStack(alignment: .topLeading) {
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(HayameTheme.brandLight)
                    .overlay(
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .stroke(HayameTheme.cardStroke, lineWidth: 1)
                    )

                if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    Text(placeholder)
                        .font(.hayame(size: 15, weight: .medium))
                        .foregroundStyle(HayameTheme.mutedText)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 16)
                }

                TextEditor(text: $text)
                    .scrollContentBackground(.hidden)
                    .foregroundStyle(HayameTheme.brandNavy)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                    .frame(minHeight: 160)
                    .background(Color.clear)
            }
        }
    }
}

/// Seats with minus and plus buttons; the number itself can be tapped and
/// typed, which matters for a 30-seat bus.
private struct ListingEditorSeatsField: View {
    let title: String
    @Binding var value: Int
    let range: ClosedRange<Int>

    @State private var text = ""
    @FocusState private var focused: Bool

    private func clamp(_ number: Int) -> Int {
        min(max(number, range.lowerBound), range.upperBound)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.hayame(size: 14, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)

            HStack(spacing: 12) {
                stepButton(systemImage: "minus", label: "Fewer seats", enabled: value > range.lowerBound) {
                    setValue(value - 1)
                }

                HStack(spacing: 8) {
                    TextField("", text: Binding(get: { text }, set: { updateFromInput($0) }))
                        .keyboardType(.numberPad)
                        .multilineTextAlignment(.center)
                        .font(.hayame(size: 16, weight: .bold))
                        .foregroundStyle(HayameTheme.brandBlue)
                        .focused($focused)
                        .frame(width: 54, height: 40)
                        .background(HayameTheme.brandLight, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                .stroke(focused ? HayameTheme.brandBlue.opacity(0.55) : HayameTheme.cardStroke, lineWidth: 1)
                        )
                        .accessibilityLabel("Seats")
                    Text(value == 1 ? "seat" : "seats")
                        .font(.hayame(size: 16, weight: .bold))
                        .foregroundStyle(HayameTheme.brandBlue)
                }
                .frame(maxWidth: .infinity)

                stepButton(systemImage: "plus", label: "More seats", enabled: value < range.upperBound) {
                    setValue(value + 1)
                }
            }
            .padding(14)
            .background(HayameTheme.fieldBackground, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(HayameTheme.cardStroke, lineWidth: 1)
            )

            Text("Tap the number to type it. Up to \(range.upperBound) seats for this car type.")
                .font(.hayame(size: 12, weight: .medium))
                .foregroundStyle(HayameTheme.mutedText)
        }
        .onAppear { text = String(value) }
        .onChange(of: value) { _, newValue in
            // While typing, the field shows what was typed ("1" on the way to "15").
            if !focused { text = String(newValue) }
        }
        .onChange(of: focused) { _, isFocused in
            if !isFocused { text = String(value) }
        }
        .onChange(of: range) { _, _ in
            let clamped = clamp(value)
            if clamped != value { value = clamped }
            if !focused { text = String(clamped) }
        }
    }

    private func stepButton(systemImage: String, label: String, enabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.hayame(size: 14, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)
                .frame(width: 44, height: 44)
                .background(HayameTheme.brandLight)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .buttonStyle(.plain)
        .opacity(enabled ? 1 : 0.45)
        .disabled(!enabled)
        .accessibilityLabel(label)
    }

    private func setValue(_ number: Int) {
        let clamped = clamp(number)
        value = clamped
        text = String(clamped)
    }

    private func updateFromInput(_ raw: String) {
        let digits = String(raw.filter(\.isNumber).prefix(2))
        guard let parsed = Int(digits) else {
            text = digits
            return
        }
        // Too many is capped at once; too few is only raised in the stored
        // value, so "1" can still become "15".
        if parsed > range.upperBound {
            text = String(range.upperBound)
            value = range.upperBound
        } else {
            text = digits
            value = max(parsed, range.lowerBound)
        }
    }
}

private struct ListingEditorHeroPriceField: View {
    @Binding var value: Int

    @State private var textValue = ""

    private static let maximum = 10_000

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Daily price")
                .font(.hayame(size: 14, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)

            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Text("GHS")
                    .font(.hayame(size: 18, weight: .bold))
                    .foregroundStyle(HayameTheme.brandBlue)

                // Nothing is filled in: a new listing has no price until the host types one.
                TextField("0", text: Binding(
                    get: { textValue },
                    set: { updateValue($0) }
                ))
                .keyboardType(.numberPad)
                .font(.hayame(size: 34, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)
                .accessibilityLabel("Daily price in Ghana cedis")

                Spacer()

                Text("/ day")
                    .font(.hayame(size: 15, weight: .bold))
                    .foregroundStyle(HayameTheme.mutedText)
            }
            .padding(18)
            .background(HayameTheme.brandLight, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .stroke(HayameTheme.brandBlue.opacity(0.14), lineWidth: 1)
            )

            // No suggested range: the old one was a fixed guess far below real prices.
            Text("This is the main number guests notice first, so keep it competitive and easy to justify.")
                .font(.hayame(size: 12, weight: .medium))
                .foregroundStyle(HayameTheme.mutedText)
        }
        .onAppear {
            textValue = Self.text(for: value)
        }
        .onChange(of: value) { _, newValue in
            let normalized = Self.text(for: newValue)
            if textValue != normalized {
                textValue = normalized
            }
        }
    }

    private static func text(for value: Int) -> String {
        value > 0 ? String(value) : ""
    }

    /// Keeps exactly what was typed, up to the maximum. The minimum is checked
    /// when the host presses Next, not while the first digits are going in.
    private func updateValue(_ rawValue: String) {
        let digitsOnly = rawValue.filter(\.isNumber)
        guard let parsed = Int(digitsOnly), parsed > 0 else {
            textValue = ""
            value = 0
            return
        }
        let capped = min(parsed, Self.maximum)
        textValue = String(capped)
        value = capped
    }
}

/// A plain amount in cedis under a title, with a line of help. Empty means 0.
private struct ListingEditorAmountField: View {
    let title: String
    let helper: String
    @Binding var value: Int
    let range: ClosedRange<Int>

    @State private var textValue = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .font(.hayame(size: 14, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)
                .fixedSize(horizontal: false, vertical: true)

            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text("GHS")
                    .font(.hayame(size: 14, weight: .bold))
                    .foregroundStyle(HayameTheme.brandBlue)
                TextField("0", text: Binding(
                    get: { textValue },
                    set: { updateValue($0) }
                ))
                .keyboardType(.numberPad)
                .font(.hayame(size: 18, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)
                .accessibilityLabel(title)
                Text("per trip")
                    .font(.hayame(size: 13, weight: .semibold))
                    .foregroundStyle(HayameTheme.mutedText)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .background(HayameTheme.cardBackground, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(HayameTheme.controlStroke, lineWidth: 1)
            )

            Text(helper)
                .font(.hayame(size: 12, weight: .medium))
                .foregroundStyle(HayameTheme.mutedText)
                .fixedSize(horizontal: false, vertical: true)
        }
        .onAppear {
            textValue = Self.text(for: value)
        }
        .onChange(of: value) { _, newValue in
            let normalized = Self.text(for: newValue)
            if textValue != normalized {
                textValue = normalized
            }
        }
    }

    private static func text(for value: Int) -> String {
        value > 0 ? String(value) : ""
    }

    private func updateValue(_ rawValue: String) {
        let digitsOnly = rawValue.filter(\.isNumber)
        guard let parsed = Int(digitsOnly), parsed > 0 else {
            textValue = ""
            value = max(0, range.lowerBound)
            return
        }
        let capped = min(max(parsed, range.lowerBound), range.upperBound)
        textValue = String(capped)
        value = capped
    }
}

private struct ListingEditorAddFieldButton: View {
    let title: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HostChipLabel(title: title, systemImage: "plus", tint: HayameTheme.brandBlue, background: HayameTheme.brandBlue.opacity(0.1))
        }
        .buttonStyle(HayamePressableStyle(scale: 0.95))
    }
}

/// The shortest trip the host accepts: one tap on 2, 3, 4 or 5 days, with the
/// rarer choices (1 day, a week and longer) behind "More". 1 day is the same
/// as the old "Allow 1-day bookings" switch on.
private struct ListingEditorMinimumTripRow: View {
    @Binding var days: Int

    private func label(_ value: Int) -> String {
        value == 1 ? "1 day" : "\(value) days"
    }

    private var subtitle: String {
        days == 1 ? "Guests can book a single day." : "Guests must book at least \(label(days))."
    }

    /// True when the minimum is not one of the four chips.
    private var usesMore: Bool {
        !ListingDraft.minimumTripPresets.contains(days)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                ListingEditorFieldLabel(
                    title: "Minimum trip",
                    helpTitle: "Minimum trip",
                    helpMessage: "The shortest trip guests can book on this car. Pick-up and return are at the 10:00 AM hand-off, so 1 day means returning the next morning. Guests cannot choose shorter dates, and the listing shows the minimum."
                )
                Text(subtitle)
                    .font(.hayame(size: 12, weight: .medium))
                    .foregroundStyle(HayameTheme.mutedText)
                    .contentTransition(.opacity)
            }

            HStack(spacing: 6) {
                ForEach(ListingDraft.minimumTripPresets, id: \.self) { value in
                    Button {
                        guard days != value else { return }
                        HayameHaptics.select()
                        days = value
                    } label: {
                        chip(text: label(value), selected: days == value)
                    }
                    .buttonStyle(HayamePressableStyle(scale: 0.95, haptic: false))
                    .accessibilityLabel("Minimum trip \(label(value))")
                    .accessibilityAddTraits(days == value ? .isSelected : [])
                }

                Menu {
                    ForEach(ListingDraft.minimumTripMoreChoices, id: \.self) { value in
                        Button {
                            days = value
                        } label: {
                            if value == days {
                                Label(label(value), systemImage: "checkmark")
                            } else {
                                Text(label(value))
                            }
                        }
                    }
                } label: {
                    chip(text: usesMore ? label(days) : "More", selected: usesMore, showsChevron: true)
                }
                .accessibilityLabel(usesMore ? "Minimum trip \(label(days)), more choices" : "More minimum trip choices")
            }
            .animation(HayameMotion.snappy, value: days)
        }
    }

    private func chip(text: String, selected: Bool, showsChevron: Bool = false) -> some View {
        HStack(spacing: 3) {
            Text(text)
                .font(.hayame(size: 12, weight: .bold))
                .lineLimit(1)
                .minimumScaleFactor(0.75)
            if showsChevron {
                Image(systemName: "chevron.down")
                    .font(.hayame(size: 8, weight: .bold))
            }
        }
        .foregroundStyle(selected ? Color.white : HayameTheme.brandNavy)
        .frame(maxWidth: .infinity)
        .frame(height: 38)
        .background(
            selected ? HayameTheme.brandBlue : HayameTheme.cardBackground,
            in: RoundedRectangle(cornerRadius: 12, style: .continuous)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .stroke(selected ? Color.clear : HayameTheme.controlStroke, lineWidth: 1)
        )
        .contentShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

private struct ListingEditorToggleRow: View {
    let title: String
    let subtitle: String
    var helpTitle: String? = nil
    var helpMessage: String? = nil
    @Binding var isOn: Bool

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                ListingEditorFieldLabel(
                    title: title,
                    helpTitle: helpTitle,
                    helpMessage: helpMessage
                )
                Text(subtitle)
                    .font(.hayame(size: 12, weight: .medium))
                    .foregroundStyle(HayameTheme.mutedText)
            }
            Spacer()
            Toggle("", isOn: $isOn)
                .labelsHidden()
                .tint(HayameTheme.brandBlue)
        }
    }
}

private struct ListingEditorFieldLabel: View {
    let title: String
    var helpTitle: String? = nil
    var helpMessage: String? = nil

    var body: some View {
        HStack(spacing: 6) {
            Text(title)
                .font(.hayame(size: 14, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)

            if let helpTitle, let helpMessage {
                ContextInfoButton(
                    title: helpTitle,
                    message: helpMessage
                )
            }
        }
    }
}

private struct ContextInfoButton: View {
    let title: String
    let message: String

    @State private var isShowing = false

    var body: some View {
        Button {
            isShowing = true
        } label: {
            Image(systemName: "info.circle")
                .font(.hayame(size: 13, weight: .semibold))
                .foregroundStyle(HayameTheme.brandBlue)
        }
        .buttonStyle(.plain)
        .alert(title, isPresented: $isShowing) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(message)
        }
    }
}

private struct HostListingThumbnailView: View {
    let url: URL?

    var body: some View {
        Group {
            if let url {
                CachedRemoteImage(url: url, targetSize: CGSize(width: 160, height: 120)) {
                    thumbnailFallback
                } failure: {
                    thumbnailFallback
                }
            } else {
                thumbnailFallback
            }
        }
        .frame(width: 92, height: 76)
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(HayameTheme.cardStroke, lineWidth: 1)
        )
    }

    private var thumbnailFallback: some View {
        RoundedRectangle(cornerRadius: 16, style: .continuous)
            .fill(HayameTheme.brandLight)
            .overlay(
                Image(systemName: "car.fill")
                    .font(.hayame(size: 20, weight: .bold))
                    .foregroundStyle(HayameTheme.brandBlue)
            )
    }
}

private struct ListingEditorPendingPhotoTile: View {
    let upload: ListingEditorScreen.PendingListingUpload
    let isCover: Bool
    let onRemove: () -> Void

    var body: some View {
        ZStack(alignment: .topTrailing) {
            Group {
                if let preview = upload.preview {
                    Image(uiImage: preview)
                        .resizable()
                        .scaledToFill()
                } else {
                    RoundedRectangle(cornerRadius: 18, style: .continuous)
                        .fill(HayameTheme.brandLight)
                }
            }
            .frame(height: 140)
            .frame(maxWidth: .infinity)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(alignment: .bottomLeading) {
                Text(isCover ? "Cover" : "Drag to reorder")
                    .font(.hayame(size: 11, weight: .bold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(isCover ? HayameTheme.brandBlue : Color.black.opacity(0.55))
                    .clipShape(Capsule())
                    .padding(10)
            }

            Button(role: .destructive, action: onRemove) {
                Image(systemName: "xmark.circle.fill")
                    .font(.hayame(size: 18, weight: .bold))
                    .foregroundStyle(.white, HayameTheme.danger)
            }
            .offset(x: 4, y: -4)
        }
    }
}

private struct ListingEditorBottomBar: View {
    var notice: String? = nil
    var error: String? = nil
    let backTitle: String
    let primaryTitle: String
    var isFinal = false
    var isLoading = false
    let onBack: () -> Void
    let onPrimary: () -> Void

    @Environment(\.horizontalSizeClass) private var sizeClass

    /// Wide screens: the buttons line up with the form's column above them.
    private var isWide: Bool { sizeClass == .regular }

    /// An error wins over a notice; both sit above the buttons so they are in
    /// view wherever the page is scrolled.
    private var banner: (text: String, color: Color)? {
        if let error, !error.isEmpty { return (error, HayameTheme.danger) }
        if let notice, !notice.isEmpty { return (notice, HayameTheme.success) }
        return nil
    }

    var body: some View {
        VStack(spacing: 10) {
            if let banner {
                ListingEditorStatusBanner(text: banner.text, color: banner.color)
                    .id(banner.text)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
            buttons
        }
        .hostWideColumn(isWide)
        .padding(.horizontal, HayameWide.pagePadding(isWide))
        .padding(.top, 12)
        .padding(.bottom, 8)
        .background {
            Rectangle()
                .fill(.ultraThinMaterial)
                .ignoresSafeArea(edges: .bottom)
        }
        .overlay(alignment: .top) {
            Rectangle()
                .fill(HayameTheme.bottomBarSeparator)
                .frame(height: 1)
        }
        .animation(HayameMotion.respecting(HayameMotion.snappy), value: banner?.text)
    }

    private var buttons: some View {
        HStack(spacing: 12) {
            Button(action: onBack) {
                Text(backTitle)
                    .font(.hayame(size: 15, weight: .bold))
                    .foregroundStyle(HayameTheme.brandNavy)
                    .padding(.horizontal, 18)
                    .frame(height: 52)
                    .background(HayameTheme.fieldBackground, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            .buttonStyle(HayamePressableStyle(scale: 0.96))
            .disabled(isLoading)

            Button(action: onPrimary) {
                HStack(spacing: 8) {
                    if isLoading {
                        ProgressView()
                            .tint(.white)
                            .controlSize(.small)
                    }
                    Text(primaryTitle)
                        .contentTransition(.opacity)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                    if !isLoading {
                        Image(systemName: isFinal ? "checkmark" : "arrow.right")
                            .font(.hayame(size: 14, weight: .bold))
                    }
                }
                .font(.hayame(size: 16, weight: .bold))
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity)
                .frame(height: 52)
                .background(HayameTheme.brandBlue, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            .buttonStyle(HayamePressableStyle(scale: 0.96))
            .disabled(isLoading)
        }
    }
}

private struct PendingUploadDropDelegate: DropDelegate {
    let target: ListingEditorScreen.PendingListingUpload
    @Binding var items: [ListingEditorScreen.PendingListingUpload]
    @Binding var draggedID: ListingEditorScreen.PendingListingUpload.ID?

    func dropEntered(info: DropInfo) {
        guard let draggedID, draggedID != target.id else { return }
        guard
            let fromIndex = items.firstIndex(where: { $0.id == draggedID }),
            let toIndex = items.firstIndex(of: target)
        else {
            return
        }

        withAnimation(.easeInOut(duration: 0.16)) {
            items.move(
                fromOffsets: IndexSet(integer: fromIndex),
                toOffset: toIndex > fromIndex ? toIndex + 1 : toIndex
            )
        }
    }

    func dropUpdated(info: DropInfo) -> DropProposal? {
        DropProposal(operation: .move)
    }

    func performDrop(info: DropInfo) -> Bool {
        draggedID = nil
        return true
    }
}

private struct CurrencyInput: View {
    let label: String
    @Binding var value: Int
    let range: ClosedRange<Int>
    let step: Int
    var placeholder: String = "Enter amount"
    var suffix: String? = nil
    var showsQuickAdjustButtons: Bool = true
    var zeroRendersAsEmpty: Bool = false

    @State private var textValue: String = ""

    private static let formatter: NumberFormatter = {
        let formatter = NumberFormatter()
        formatter.numberStyle = .decimal
        formatter.maximumFractionDigits = 0
        formatter.minimumFractionDigits = 0
        return formatter
    }()

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center, spacing: 8) {
                Text(label)
                    .font(.hayame(size: 16, weight: .semibold))
                    .foregroundStyle(HayameTheme.brandNavy)
                Spacer()
                Text(formattedValueLabel)
                    .font(.hayame(size: 14, weight: .bold))
                    .foregroundStyle(HayameTheme.brandBlue)
            }

            TextField(placeholder, text: Binding(
                get: { textValue },
                set: { updateFromInput($0) }
            ))
            .keyboardType(.numberPad)
            .textInputAutocapitalization(.never)
            .disableAutocorrection(true)
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .background(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .fill(HayameTheme.fieldBackground)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .stroke(HayameTheme.controlStroke, lineWidth: 1)
            )

            if showsQuickAdjustButtons {
                HStack(spacing: 8) {
                    Spacer()
                    Button {
                        adjust(by: -step)
                    } label: {
                        Image(systemName: "minus")
                            .font(.hayame(size: 14, weight: .bold))
                            .foregroundStyle(HayameTheme.brandNavy)
                            .frame(width: 44, height: 44)
                            .background(HayameTheme.brandLight)
                            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .disabled(value <= range.lowerBound)

                    Button {
                        adjust(by: step)
                    } label: {
                        Image(systemName: "plus")
                            .font(.hayame(size: 14, weight: .bold))
                            .foregroundStyle(HayameTheme.brandNavy)
                            .frame(width: 44, height: 44)
                            .background(HayameTheme.brandLight)
                            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .disabled(value >= range.upperBound)
                }
            }
        }
        .padding(.vertical, 4)
        .onAppear {
            syncTextValue(with: value)
        }
        .onChange(of: value) { _, newValue in
            syncTextValue(with: newValue)
        }
    }

    private var formattedValueLabel: String {
        let base = Self.formatter.string(from: NSNumber(value: value)) ?? String(value)
        let suffixText = suffix?.isEmpty == false ? suffix! : ""
        return "₵\(base)\(suffixText)"
    }

    private func adjust(by delta: Int) {
        let next = min(max(value + delta, range.lowerBound), range.upperBound)
        value = next
        syncTextValue(with: next)
    }

    private func updateFromInput(_ rawValue: String) {
        let digitsOnly = rawValue.filter(\.isNumber)
        textValue = digitsOnly
        guard !digitsOnly.isEmpty else {
            if zeroRendersAsEmpty && range.lowerBound == 0 {
                value = 0
            }
            return
        }
        guard let parsed = Int(digitsOnly) else { return }
        let clamped = min(max(parsed, range.lowerBound), range.upperBound)
        value = clamped
        if clamped != parsed {
            textValue = String(clamped)
        }
    }

    private func syncTextValue(with newValue: Int) {
        let normalized = zeroRendersAsEmpty && newValue == 0 ? "" : String(newValue)
        if textValue != normalized {
            textValue = normalized
        }
    }
}

private extension View {
    func dismissKeyboardOnNonInputTap() -> some View {
        modifier(KeyboardDismissOnTapModifier())
    }
}

private struct KeyboardDismissOnTapModifier: ViewModifier {
    func body(content: Content) -> some View {
        content.background(KeyboardDismissTapView())
    }
}

private struct KeyboardDismissTapView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> UIView {
        let view = UIView(frame: .zero)
        view.backgroundColor = .clear

        let recognizer = UITapGestureRecognizer(
            target: context.coordinator,
            action: #selector(Coordinator.handleTap)
        )
        recognizer.cancelsTouchesInView = false
        recognizer.delegate = context.coordinator
        view.addGestureRecognizer(recognizer)
        return view
    }

    func updateUIView(_ uiView: UIView, context: Context) {}

    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        @objc
        func handleTap() {
            UIApplication.shared.sendAction(
                #selector(UIResponder.resignFirstResponder),
                to: nil,
                from: nil,
                for: nil
            )
        }

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
            var current: UIView? = touch.view
            while let view = current {
                if view is UITextField || view is UITextView {
                    return false
                }
                current = view.superview
            }
            return true
        }
    }
}

struct HostBookingsScreen: View {
    @EnvironmentObject private var appState: AppState
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var segment: HostBookingsSegment = .requests
    @State private var didPickOpeningSegment = false
    @State private var highlightedBookingID: String?
    /// bookingID → approve? while a decision request is in flight.
    @State private var decisionsInFlight: [String: Bool] = [:]
    /// bookingID → approved? for a short confirmation stamp after the server accepts it.
    @State private var recentDecisions: [String: Bool] = [:]

    /// Wide screens: the booking cards in a grid, as many columns as fit, with
    /// the segment switch kept to a comfortable width.
    private var isWide: Bool { sizeClass == .regular }

    private var requests: [Booking] {
        appState.hostBookings
            .filter { $0.status == .awaitingHost || $0.status == .pending }
            .sorted { $0.createdAt > $1.createdAt }
    }

    /// Cars that are with a renter right now, the one due back soonest first.
    private var ongoing: [Booking] {
        appState.hostBookings
            .filter { $0.isOutNow() }
            .sorted { $0.endDate < $1.endDate }
    }

    private var upcoming: [Booking] {
        appState.hostBookings
            .filter { $0.status == .confirmed && $0.startDate > Date() }
            .sorted { $0.startDate < $1.startDate }
    }

    private var past: [Booking] {
        appState.hostBookings
            .filter { booking in
                switch booking.status {
                case .completed, .cancelled, .rejected, .refunded: return true
                case .confirmed: return booking.endDate < Date() && !booking.isOutNow()
                case .pending, .awaitingHost: return false
                }
            }
            .sorted { $0.createdAt > $1.createdAt }
    }

    private var actionableCount: Int {
        requests.filter { $0.status == .awaitingHost && $0.paymentStatus == .paid }.count
    }

    private var isLoading: Bool {
        if case .loading = appState.bookingsLoadState { return true }
        return false
    }

    private var subtitle: String {
        if isLoading { return "Loading requests and trips..." }
        if appState.hostBookings.isEmpty { return "Requests show here when guests book your cars." }
        if actionableCount > 0 {
            return "\(actionableCount) waiting for your decision • \(upcoming.count) upcoming"
        }
        if !ongoing.isEmpty {
            return "\(ongoing.count) out now • \(upcoming.count) upcoming"
        }
        return "\(upcoming.count) upcoming • \(past.count) past"
    }

    private func bookings(for segment: HostBookingsSegment) -> [Booking] {
        switch segment {
        case .ongoing: return ongoing
        case .requests: return requests
        case .upcoming: return upcoming
        case .past: return past
        }
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 16) {
                    header
                        .hayameAppear(index: 0)

                    if isLoading && isWide {
                        HayameAdaptiveGrid(minimum: 400, maximum: 720, spacing: 16) {
                            ForEach(0..<4, id: \.self) { index in
                                HostBookingCardSkeleton()
                                    .hayameAppear(index: index + 1)
                            }
                        }
                    } else if isLoading {
                        HostBookingCardSkeleton()
                            .hayameAppear(index: 1)
                        HostBookingCardSkeleton()
                            .hayameAppear(index: 2)
                    } else if case .error(let message) = appState.bookingsLoadState, appState.hostBookings.isEmpty {
                        ErrorStateCard(
                            title: "Bookings unavailable",
                            message: message,
                            actionTitle: "Refresh"
                        ) {
                            appState.retryBookings()
                        }
                        .hostWideColumn(isWide, maxWidth: 560)
                        .hayameAppear(index: 1)
                    } else {
                        HostBookingsSegmentControl(
                            selection: $segment,
                            counts: [
                                .ongoing: ongoing.count,
                                .requests: requests.count,
                                .upcoming: upcoming.count,
                                .past: past.count,
                            ],
                            attention: actionableCount
                        )
                        .coachMark("hostBookings.segment")
                        .coachTour(.hostBookings)
                        // Four segments read best at about phone width, not
                        // stretched across the whole display.
                        .hostWideColumn(isWide, maxWidth: 560, alignment: .leading)
                        .hayameAppear(index: 1)

                        ZStack(alignment: .top) {
                            segmentContent
                                .id(segment)
                                .transition(HayameTabSwitch.transition)
                        }
                        .animation(HayameTabSwitch.animation, value: segment)
                    }

                    Color.clear.frame(height: 8)
                }
                .padding(HayameWide.pagePadding(isWide))
            }
            .background(HayameTheme.pageBackground)
            .toolbar(.hidden, for: .navigationBar)
            .refreshable {
                await appState.refreshAllRemoteData()
            }
            .onAppear {
                openOnOngoingIfNeeded()
                focusPendingBookingIfNeeded(proxy: proxy)
            }
            .onChange(of: appState.pendingBookingID) { _, _ in
                focusPendingBookingIfNeeded(proxy: proxy)
            }
            .onChange(of: appState.bookingsLoadState) { _, _ in
                openOnOngoingIfNeeded()
                focusPendingBookingIfNeeded(proxy: proxy)
            }
            .onChange(of: appState.hostBookingsOpenOngoing) { _, _ in
                openOnOngoingIfNeeded()
            }
            .onChange(of: appState.hostBookings.count) { _, _ in
                // Bookings that arrive after the screen is already showing.
                openOnOngoingIfNeeded()
            }
        }
    }

    /// A car that is out is the first thing a host should see here. That holds
    /// the first time the screen has bookings to show, and whenever Home's trip
    /// progress card sent the host here; after that the host's own choice stands.
    private func openOnOngoingIfNeeded() {
        if appState.hostBookingsOpenOngoing {
            appState.hostBookingsOpenOngoing = false
            didPickOpeningSegment = true
            if segment != .ongoing { segment = .ongoing }
            return
        }
        guard !didPickOpeningSegment, !isLoading, !appState.hostBookings.isEmpty else { return }
        didPickOpeningSegment = true
        // Requests waiting on the host still come first: they are time-limited.
        if actionableCount == 0, !ongoing.isEmpty, appState.pendingBookingID == nil {
            segment = .ongoing
        }
    }

    // MARK: Sections

    private var header: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text("Bookings")
                    .font(.hayame(size: 30, weight: .bold))
                    .foregroundStyle(HayameTheme.brandNavy)
                Text(subtitle)
                    .font(.hayame(size: 13, weight: .semibold))
                    .foregroundStyle(HayameTheme.mutedText)
                    .contentTransition(.numericText())
            }
            Spacer()
            if actionableCount > 0 {
                HayameStatusPill(text: "\(actionableCount) waiting", tone: .warning, isLive: true)
                    .transition(.scale.combined(with: .opacity))
            }
        }
        .animation(HayameMotion.snappy, value: actionableCount)
    }

    @ViewBuilder
    private var segmentContent: some View {
        let list = bookings(for: segment)
        VStack(alignment: .leading, spacing: 14) {
            if list.isEmpty {
                HostEmptyState(
                    title: emptyTitle,
                    message: emptyMessage,
                    systemImage: emptyIcon
                )
                .hostWideColumn(isWide, maxWidth: 520)
                .hayameAppear(index: 0)
            } else if isWide {
                HayameAdaptiveGrid(minimum: 400, maximum: 720, spacing: 16) {
                    ForEach(Array(list.enumerated()), id: \.element.id) { index, booking in
                        bookingCard(booking, index: index)
                    }
                }
            } else {
                ForEach(Array(list.enumerated()), id: \.element.id) { index, booking in
                    bookingCard(booking, index: index)
                }
            }
        }
    }

    private func bookingCard(_ booking: Booking, index: Int) -> some View {
        let canAct = booking.status == .awaitingHost && booking.paymentStatus == .paid
        return HostBookingCard(
            booking: booking,
            car: appState.hostCars.first { $0.id == booking.carID },
            canAct: canAct,
            inFlight: decisionsInFlight[booking.id],
            decided: recentDecisions[booking.id],
            isHighlighted: highlightedBookingID == booking.id,
            onMessage: { message(booking) },
            onApprove: { decide(booking, approve: true) },
            onReject: { decide(booking, approve: false) }
        )
        .hayameAppear(index: index)
        .id(booking.id)
    }

    private var emptyTitle: String {
        switch segment {
        case .ongoing: return "No cars out right now"
        case .requests: return "No requests right now"
        case .upcoming: return "No upcoming trips"
        case .past: return "No past trips yet"
        }
    }

    private var emptyMessage: String {
        switch segment {
        case .ongoing: return "When a renter has one of your cars, it shows here with how far through the trip it is."
        case .requests: return "New booking requests land here with Approve and Reject at hand."
        case .upcoming: return "Approved trips that haven't started show here with their pickup dates."
        case .past: return "Completed and closed trips are kept here for your records."
        }
    }

    private var emptyIcon: String {
        switch segment {
        case .ongoing: return "key"
        case .requests: return "bell.badge"
        case .upcoming: return "calendar"
        case .past: return "clock.arrow.circlepath"
        }
    }

    // MARK: Actions

    private func message(_ booking: Booking) {
        Task {
            guard let id = await appState.ensureConversation(
                hostID: appState.currentUser.id,
                participantID: booking.renterID,
                carID: booking.carID,
                participantName: booking.renterName
            ) else {
                return
            }
            appState.addMessage(
                conversationID: id,
                body: "Hi \(booking.renterName), your booking update is available.",
                mine: true
            )
            appState.hostTab = .inbox
        }
    }

    /// Sends the decision, keeping the buttons busy until the server answers,
    /// then stamps the card so the host sees it landed.
    private func decide(_ booking: Booking, approve: Bool) {
        guard decisionsInFlight[booking.id] == nil else { return }
        HayameHaptics.medium()
        withAnimation(HayameMotion.snappy) {
            decisionsInFlight[booking.id] = approve
        }

        Task {
            let accepted = await appState.decideBooking(booking, approve: approve)
            withAnimation(HayameMotion.settle) {
                decisionsInFlight[booking.id] = nil
                if accepted {
                    recentDecisions[booking.id] = approve
                }
            }
            if accepted {
                if approve { HayameHaptics.success() } else { HayameHaptics.warning() }
            } else {
                HayameHaptics.error()
            }
            try? await Task.sleep(nanoseconds: 2_200_000_000)
            withAnimation(HayameMotion.fade) {
                recentDecisions[booking.id] = nil
            }
        }
    }

    private func focusPendingBookingIfNeeded(proxy: ScrollViewProxy) {
        guard let pendingID = appState.pendingBookingID else { return }
        guard appState.hostBookings.contains(where: { $0.id == pendingID }) else { return }
        for candidate in HostBookingsSegment.allCases where bookings(for: candidate).contains(where: { $0.id == pendingID }) {
            if segment != candidate { segment = candidate }
            break
        }
        highlightedBookingID = pendingID
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
            withAnimation(.easeInOut(duration: 0.25)) {
                proxy.scrollTo(pendingID, anchor: .top)
            }
        }
        appState.consumePendingBookingFocus(ifMatches: pendingID)
    }
}

private enum HostBookingsSegment: String, CaseIterable, Identifiable {
    case ongoing
    case requests
    case upcoming
    case past

    var id: String { rawValue }

    var title: String {
        switch self {
        case .ongoing: return "Ongoing"
        case .requests: return "Requests"
        case .upcoming: return "Upcoming"
        case .past: return "Past"
        }
    }
}

/// How far through its trip a car that is out now is: a bar, when it is due
/// back, and how long is left.
private struct HostTripProgressStrip: View {
    let booking: Booking

    @State private var now = Date()
    @State private var shown: Double = 0
    private let clock = Timer.publish(every: 60, on: .main, in: .common).autoconnect()

    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text("OUT NOW")
                    .font(.hayame(size: 10, weight: .bold))
                    .tracking(0.8)
                    .foregroundStyle(HayameTheme.brandBlue)
                Spacer(minLength: 6)
                Text(booking.timeLeftLabel(now: now))
                    .font(.hayame(size: 12, weight: .bold))
                    .foregroundStyle(HayameTheme.brandBlue)
                    .contentTransition(.numericText())
            }
            HayameProgressBar(fraction: shown, height: 6)
            Text("Picked up \(booking.startDate.hayameDateLabel()) \u{00B7} Back \(booking.endDate.hayameDateLabel())")
                .font(.hayame(size: 12, weight: .medium))
                .foregroundStyle(HayameTheme.mutedText)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
        }
        .padding(12)
        .background(HayameTheme.fieldBackground, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .accessibilityElement(children: .combine)
        .onAppear { shown = booking.tripProgress(now: now) }
        .onReceive(clock) { value in
            now = value
            shown = booking.tripProgress(now: value)
        }
    }
}

/// Ongoing / Requests / Upcoming / Past switch with a sliding flat pill and counts.
private struct HostBookingsSegmentControl: View {
    @Binding var selection: HostBookingsSegment
    let counts: [HostBookingsSegment: Int]
    var attention = 0

    @Namespace private var pillNamespace

    var body: some View {
        HStack(spacing: 4) {
            ForEach(HostBookingsSegment.allCases) { segment in
                let selected = segment == selection
                Button {
                    guard !selected else { return }
                    HayameHaptics.select()
                    selection = segment
                } label: {
                    HStack(spacing: 6) {
                        Text(segment.title)
                            .font(.hayame(size: 13, weight: .bold))
                            .lineLimit(1)
                            .minimumScaleFactor(0.85)
                        let count = counts[segment] ?? 0
                        if count > 0 {
                            Text("\(count)")
                                .font(.hayame(size: 11, weight: .bold))
                                .padding(.horizontal, 6)
                                .padding(.vertical, 2)
                                .background(
                                    selected
                                        ? Color.white.opacity(0.22)
                                        : (segment == .requests && attention > 0 ? HayameTheme.warning.opacity(0.18) : HayameTheme.subtleFill),
                                    in: Capsule()
                                )
                                .contentTransition(.numericText())
                        }
                    }
                    .foregroundStyle(selected ? .white : HayameTheme.brandNavy)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background {
                        if selected {
                            Capsule()
                                .fill(HayameTheme.brandBlue)
                                .matchedGeometryEffect(id: "host-bookings-pill", in: pillNamespace)
                        }
                    }
                    .contentShape(Capsule())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(4)
        .background(HayameTheme.cardBackground, in: Capsule())
        .overlay(Capsule().strokeBorder(HayameTheme.cardStroke, lineWidth: 1))
        .animation(HayameMotion.respecting(HayameMotion.snappy), value: selection)
    }
}

/// A booking for one of the host's cars: who, which car, when, how much, and
/// the decision buttons when it is waiting on the host.
private struct HostBookingCard: View {
    let booking: Booking
    let car: Car?
    let canAct: Bool
    let inFlight: Bool?
    let decided: Bool?
    var isHighlighted = false
    let onMessage: () -> Void
    let onApprove: () -> Void
    let onReject: () -> Void

    @State private var showDetails = false

    private var renterName: String {
        let name = booking.renterName.trimmingCharacters(in: .whitespacesAndNewlines)
        return name.isEmpty ? "Guest" : name
    }

    private var initials: String {
        let parts = renterName.split(separator: " ").prefix(2)
        let letters = parts.compactMap { $0.first }.map(String.init).joined()
        return letters.isEmpty ? "G" : letters.uppercased()
    }

    private var imageURLString: String? {
        car?.imageNames.first ?? booking.carImageNames.first
    }

    private var tripMode: String {
        !booking.deliveryAddress.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || booking.deliveryFee > 0 ? "Delivery" : "Pickup"
    }

    private var tripUse: String {
        let value = [booking.tripUseAddress, booking.tripUseCity, booking.tripUseRegion]
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
            .joined(separator: ", ")
        return value.isEmpty ? "Not provided" : value
    }

    private var helperText: String {
        booking.displayStatus.helperText(for: .host, paymentStatus: booking.paymentStatus)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 12) {
                ZStack {
                    Circle().fill(HayameTheme.brandLight)
                    Text(initials)
                        .font(.hayame(size: 14, weight: .bold))
                        .foregroundStyle(HayameTheme.brandBlue)
                }
                .frame(width: 42, height: 42)

                VStack(alignment: .leading, spacing: 2) {
                    Text(renterName)
                        .font(.hayame(size: 16, weight: .bold))
                        .foregroundStyle(HayameTheme.brandNavy)
                        .lineLimit(1)
                    Text(helperText)
                        .font(.hayame(size: 12, weight: .medium))
                        .foregroundStyle(HayameTheme.mutedText)
                        .lineLimit(2)
                }

                Spacer(minLength: 8)

                if canAct {
                    HayameStatusPill(text: "Decide", tone: .warning, isLive: true)
                } else {
                    BookingStatusBadge(status: booking.displayStatus)
                }
            }

            HStack(alignment: .top, spacing: 12) {
                NetworkOrFallbackImage(urlString: imageURLString, targetSize: CGSize(width: 200, height: 160))
                    .frame(width: 84, height: 66)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))

                VStack(alignment: .leading, spacing: 5) {
                    Text(booking.carTitle)
                        .font(.hayame(size: 15, weight: .bold))
                        .foregroundStyle(HayameTheme.brandNavy)
                        .lineLimit(2)
                    Label(
                        "\(booking.startDate.hayameDateLabel()) – \(booking.endDate.hayameDateLabel())",
                        systemImage: "calendar"
                    )
                    .font(.hayame(size: 12, weight: .bold))
                    .foregroundStyle(HayameTheme.brandBlue)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
                    Label(tripUse, systemImage: "mappin.and.ellipse")
                        .font(.hayame(size: 12, weight: .medium))
                        .foregroundStyle(HayameTheme.mutedText)
                        .lineLimit(1)
                }
                Spacer(minLength: 0)
            }

            HStack(spacing: 14) {
                HostBookingMetric(value: "\(booking.nights)", unit: booking.nights == 1 ? "night" : "nights")
                HostBookingMetric(value: tripMode, unit: "handoff")
                HostBookingMetric(value: booking.paymentStatus.rawValue.capitalized, unit: "payment")
                Spacer()
                VStack(alignment: .trailing, spacing: 1) {
                    Text("TOTAL")
                        .font(.hayame(size: 9, weight: .bold))
                        .foregroundStyle(HayameTheme.mutedText)
                    Text(HostMoney.format(booking.totalPrice))
                        .font(.hayame(size: 17, weight: .bold))
                        .foregroundStyle(HayameTheme.brandNavy)
                }
            }

            if booking.isOutNow() {
                HostTripProgressStrip(booking: booking)
            }

            // Where the handover stands: the payout is released once the renter has the car.
            if booking.carReceivedAt != nil {
                Label("The renter has the car. See Earnings for your payout.", systemImage: "checkmark.circle.fill")
                    .font(.hayame(size: 12, weight: .semibold))
                    .foregroundStyle(HayameTheme.success)
                    .fixedSize(horizontal: false, vertical: true)
            } else if booking.awaitingCarReceived {
                Label("Waiting for the renter to confirm they have the car. Ask them to tap \u{201C}I have the car\u{201D} in the app when you hand over the keys: your payout is released after that.", systemImage: "hourglass")
                    .font(.hayame(size: 12, weight: .semibold))
                    .foregroundStyle(HayameTheme.warning)
                    .fixedSize(horizontal: false, vertical: true)
            }

            if showDetails {
                VStack(alignment: .leading, spacing: 6) {
                    HostDetailLine(label: "Trip use area", value: tripUse)
                    if tripMode == "Delivery" {
                        HostDetailLine(label: "Delivery address", value: booking.deliveryAddress)
                        if !booking.deliveryTime.isEmpty {
                            HostDetailLine(label: "Delivery time", value: booking.deliveryTime)
                        }
                    }
                    if !booking.contactPhone.isEmpty {
                        HostDetailLine(label: "Contact phone", value: booking.contactPhone)
                    }
                    if !booking.deliveryNotes.isEmpty {
                        HostDetailLine(label: "Notes", value: booking.deliveryNotes)
                    }
                    if let reference = booking.paymentReference, !reference.isEmpty {
                        HostDetailLine(label: "Payment ref", value: reference)
                    }
                    if let reason = booking.rejectionReason, !reason.isEmpty {
                        Text("Reason: \(reason)")
                            .font(.hayame(size: 12, weight: .semibold))
                            .foregroundStyle(HayameTheme.danger)
                    }
                }
                .padding(12)
                .background(HayameTheme.fieldBackground, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .transition(.opacity.combined(with: .move(edge: .top)))
            }

            HStack(spacing: 8) {
                if canAct {
                    Button(action: onReject) {
                        HostDecisionLabel(title: "Reject", isBusy: inFlight == false, tint: HayameTheme.danger)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 11)
                            .background(HayameTheme.danger.opacity(0.1), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .buttonStyle(HayamePressableStyle(scale: 0.97))
                    .disabled(inFlight != nil)

                    Button(action: onApprove) {
                        HostDecisionLabel(title: "Approve", isBusy: inFlight == true, tint: .white)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 11)
                            .background(HayameTheme.brandBlue, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .buttonStyle(HayamePressableStyle(scale: 0.97))
                    .disabled(inFlight != nil)
                } else {
                    Button(action: onMessage) {
                        Label("Message \(renterName)", systemImage: "bubble.left.fill")
                            .font(.hayame(size: 13, weight: .bold))
                            .foregroundStyle(HayameTheme.brandNavy)
                            .lineLimit(1)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 11)
                            .background(HayameTheme.brandLight, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .buttonStyle(HayamePressableStyle(scale: 0.97))
                }

                if canAct {
                    Button(action: onMessage) {
                        Image(systemName: "bubble.left.fill")
                            .font(.hayame(size: 14, weight: .bold))
                            .foregroundStyle(HayameTheme.brandNavy)
                            .frame(width: 42, height: 42)
                            .background(HayameTheme.brandLight, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .buttonStyle(HayamePressableStyle(scale: 0.92))
                    .accessibilityLabel("Message \(renterName)")
                }

                Spacer(minLength: 0)

                Button {
                    HayameHaptics.select()
                    withAnimation(HayameMotion.settle) { showDetails.toggle() }
                } label: {
                    Image(systemName: "chevron.down")
                        .font(.hayame(size: 12, weight: .bold))
                        .foregroundStyle(HayameTheme.brandNavy)
                        .rotationEffect(.degrees(showDetails ? 180 : 0))
                        .frame(width: 36, height: 36)
                        .background(HayameTheme.fieldBackground, in: Circle())
                }
                .buttonStyle(HayamePressableStyle(scale: 0.9))
                .accessibilityLabel(showDetails ? "Hide details" : "Show details")
            }
        }
        .padding(14)
        .background(HayameTheme.cardBackground)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .strokeBorder(
                    isHighlighted ? HayameTheme.brandBlue : (canAct ? HayameTheme.warning.opacity(0.45) : HayameTheme.cardStroke),
                    lineWidth: isHighlighted ? 2 : 1
                )
        )
        .shadow(color: isHighlighted ? HayameTheme.brandBlue.opacity(0.18) : .clear, radius: 14, x: 0, y: 6)
        .overlay {
            if let decided {
                HostDecisionStamp(approved: decided)
                    .transition(.scale(scale: 0.6).combined(with: .opacity))
            }
        }
        .animation(HayameMotion.settle, value: canAct)
        .animation(HayameMotion.settle, value: decided)
        .animation(HayameMotion.settle, value: isHighlighted)
    }
}

private struct HostBookingMetric: View {
    let value: String
    let unit: String

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(value)
                .font(.hayame(size: 14, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)
                .lineLimit(1)
            Text(unit.uppercased())
                .font(.hayame(size: 9, weight: .bold))
                .tracking(0.4)
                .foregroundStyle(HayameTheme.mutedText)
        }
    }
}

private struct HostDetailLine: View {
    let label: String
    let value: String

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Text(label)
                .font(.hayame(size: 12, weight: .semibold))
                .foregroundStyle(HayameTheme.mutedText)
                .frame(width: 108, alignment: .leading)
            Text(value)
                .font(.hayame(size: 12, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
    }
}

private struct HostBookingCardSkeleton: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 12) {
                SkeletonBlock(width: 42, height: 42, cornerRadius: 21)
                VStack(alignment: .leading, spacing: 6) {
                    SkeletonBlock(width: 140, height: 15, cornerRadius: 6)
                    SkeletonBlock(width: 190, height: 11, cornerRadius: 6)
                }
                Spacer()
                SkeletonBlock(width: 70, height: 24, cornerRadius: 12)
            }
            HStack(spacing: 12) {
                SkeletonBlock(width: 84, height: 66, cornerRadius: 16)
                VStack(alignment: .leading, spacing: 7) {
                    SkeletonBlock(width: 150, height: 14, cornerRadius: 6)
                    SkeletonBlock(width: 120, height: 11, cornerRadius: 6)
                    SkeletonBlock(width: 100, height: 11, cornerRadius: 6)
                }
            }
            HStack(spacing: 8) {
                SkeletonBlock(height: 40, cornerRadius: 14)
                SkeletonBlock(height: 40, cornerRadius: 14)
                SkeletonBlock(width: 42, height: 40, cornerRadius: 14)
            }
        }
        .padding(14)
        .background(HayameTheme.cardBackground)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(HayameTheme.cardStroke, lineWidth: 1))
    }
}

private struct HostDecisionLabel: View {
    let title: String
    let isBusy: Bool
    let tint: Color

    var body: some View {
        HStack(spacing: 8) {
            if isBusy {
                ProgressView()
                    .controlSize(.small)
                    .tint(tint)
                    .transition(.scale.combined(with: .opacity))
            }
            Text(isBusy ? "Sending…" : title)
                .font(.hayame(size: 14, weight: .bold))
                .contentTransition(.opacity)
        }
        .foregroundStyle(tint)
        .animation(HayameMotion.snappy, value: isBusy)
    }
}

/// Short-lived confirmation laid over a card after a decision is accepted.
private struct HostDecisionStamp: View {
    let approved: Bool

    var body: some View {
        HStack(spacing: 10) {
            if approved {
                HayameSuccessCheck(size: 30)
            } else {
                ZStack {
                    Circle().fill(HayameTheme.danger)
                    Image(systemName: "xmark")
                        .font(.hayame(size: 13, weight: .black))
                        .foregroundStyle(.white)
                }
                .frame(width: 30, height: 30)
            }
            Text(approved ? "Approved" : "Declined")
                .font(.hayame(size: 15, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .background(.ultraThinMaterial, in: Capsule())
        .background(HayameTheme.floatingControlBackground, in: Capsule())
        .overlay(Capsule().strokeBorder(HayameTheme.controlStroke, lineWidth: 1))
        .shadow(color: HayameTheme.cardShadow, radius: 14, x: 0, y: 8)
    }
}

struct HostEarningsScreen: View {
    @EnvironmentObject private var appState: AppState
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var revealed = false
    @State private var showPayoutDetails = false

    /// Wide screens: the tiles in one band, then the chart and month list
    /// beside where the host gets paid.
    private var isWide: Bool { sizeClass == .regular }

    private let earningStatuses: Set<BookingStatus> = [.awaitingHost, .confirmed, .completed]

    /// Server figures, once loaded and payouts are switched on.
    private var payouts: PayoutSummaryDTO? {
        guard let summary = appState.payoutSummary, summary.available else { return nil }
        return summary
    }

    private var earningBookings: [Booking] {
        appState.hostBookings.filter { earningStatuses.contains($0.status) }
    }

    private var totalEarned: Int {
        earningBookings.reduce(0) { $0 + $1.totalPrice }
    }

    private var thisMonth: Int {
        guard let range = Calendar.current.dateInterval(of: .month, for: Date()) else { return 0 }
        return earningBookings
            .filter { $0.createdAt >= range.start && $0.createdAt < range.end }
            .reduce(0) { $0 + $1.totalPrice }
    }

    private var pendingPayout: Int {
        appState.hostBookings
            .filter { $0.status == .awaitingHost }
            .reduce(0) { $0 + $1.totalPrice }
    }

    private var completedTrips: Int {
        appState.hostBookings.filter { $0.status == .completed }.count
    }

    private var monthlySeries: [HostMonthBucket] {
        HostMonthBucket.lastSixMonths(from: appState.hostBookings, counting: earningStatuses)
    }

    private var bestMonth: HostMonthBucket? {
        monthlySeries.max { $0.amount < $1.amount }
    }

    private var isLoading: Bool {
        if case .loading = appState.bookingsLoadState, appState.hostBookings.isEmpty { return true }
        return false
    }

    private var hasEarnings: Bool {
        monthlySeries.contains { $0.amount > 0 }
    }

    private var subtitle: String {
        if isLoading { return "Adding up your trips..." }
        if !hasEarnings { return "Earnings from your cars will show here." }
        let tripWord = earningBookings.count == 1 ? "trip" : "trips"
        return "\(HostMoney.format(totalEarned)) across \(earningBookings.count) \(tripWord)"
    }

    var body: some View {
        GeometryReader { geometry in
            // Two columns once the space allows it; otherwise one.
            let twoColumns = isWide && geometry.size.width >= 860
            let contentWidth = max(0, geometry.size.width - HayameWide.pagePadding(isWide) * 2)

        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 16) {
                header
                    .hayameAppear(index: 0)

                if isLoading {
                    HostEarningsSkeleton(isWide: isWide)
                        .hayameAppear(index: 1)
                } else if case .error(let message) = appState.bookingsLoadState, appState.hostBookings.isEmpty {
                    ErrorStateCard(
                        title: "Earnings unavailable",
                        message: message,
                        actionTitle: "Refresh"
                    ) {
                        appState.retryBookings()
                    }
                    .hostWideColumn(isWide, maxWidth: 560)
                    .hayameAppear(index: 1)
                } else if twoColumns {
                    statTiles
                        .coachTour(.hostEarnings)
                        .hayameAppear(index: 1)

                    // The trend and the month list on the left; where the host
                    // gets paid, and what has been sent, at the side.
                    HStack(alignment: .top, spacing: 18) {
                        VStack(alignment: .leading, spacing: 16) {
                            trendCard(chartHeight: 220)
                                .coachMark("hostEarnings.trend")
                                .hayameAppear(index: 3)

                            payoutHistory
                                .hayameAppear(index: 5)
                        }

                        VStack(alignment: .leading, spacing: 16) {
                            payoutMethodCard
                                .coachMark("hostPayouts.method")
                                .hayameAppear(index: 2)

                            if let payouts, !payouts.payouts.isEmpty {
                                paymentsToYou(payouts.payouts)
                                    .hayameAppear(index: 4)
                            }
                        }
                        .frame(width: min(400, contentWidth * 0.38))
                    }
                } else {
                    statTiles
                        .coachTour(.hostEarnings)
                        .hayameAppear(index: 1)

                    payoutMethodCard
                        .coachMark("hostPayouts.method")
                        .hayameAppear(index: 2)

                    trendCard(chartHeight: 176)
                        .coachMark("hostEarnings.trend")
                        .hayameAppear(index: 3)

                    if let payouts, !payouts.payouts.isEmpty {
                        paymentsToYou(payouts.payouts)
                            .hayameAppear(index: 4)
                    }

                    payoutHistory
                        .hayameAppear(index: 5)
                }

                Color.clear.frame(height: 8)
            }
            .padding(HayameWide.pagePadding(isWide))
        }
        }
        .background(HayameTheme.pageBackground)
        .toolbar(.hidden, for: .navigationBar)
        .refreshable {
            await appState.refreshAllRemoteData()
            await appState.refreshPayoutSummary()
        }
        .task {
            await appState.refreshPayoutSummary()
        }
        .sheet(isPresented: $showPayoutDetails) {
            HostPayoutDetailsSheet(current: appState.payoutSummary?.method)
                .environmentObject(appState)
        }
        .onAppear {
            withAnimation(HayameMotion.respecting(HayameMotion.gentle).delay(0.3)) {
                revealed = true
            }
            #if DEBUG
            // `-HAYAME_SHOW_PAYOUT_SHEET` opens the payout form, to capture it for how-to videos.
            if AppState.isScreenshotMode, ProcessInfo.processInfo.arguments.contains("-HAYAME_SHOW_PAYOUT_SHEET") {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { showPayoutDetails = true }
            }
            #endif
        }
    }

    // MARK: Sections

    /// Where Hayame sends this host's money, with a way to set or change it.
    private var payoutMethodCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Where you get paid")
                .font(.hayame(size: 17, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)

            if let summary = appState.payoutSummary, !summary.available {
                Text("Payout details will be available here shortly.")
                    .font(.hayame(size: 13, weight: .medium))
                    .foregroundStyle(HayameTheme.mutedText)
            } else if let method = appState.payoutSummary?.method {
                HStack(spacing: 12) {
                    Image(systemName: method.method == "bank" ? "building.columns.fill" : "iphone")
                        .font(.hayame(size: 16, weight: .bold))
                        .foregroundStyle(HayameTheme.brandBlue)
                        .frame(width: 42, height: 42)
                        .background(HayameTheme.brandBlue.opacity(0.12), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    VStack(alignment: .leading, spacing: 2) {
                        Text(method.providerName)
                            .font(.hayame(size: 15, weight: .bold))
                            .foregroundStyle(HayameTheme.brandNavy)
                        Text("\(method.accountNumberMasked)  \(method.accountName)")
                            .font(.hayame(size: 12, weight: .medium))
                            .foregroundStyle(HayameTheme.mutedText)
                            .lineLimit(1)
                        if method.nameVerified {
                            Text("Name confirmed")
                                .font(.hayame(size: 11, weight: .bold))
                                .foregroundStyle(HayameTheme.success)
                        }
                    }
                    Spacer(minLength: 8)
                    Button("Change") {
                        HayameHaptics.light()
                        showPayoutDetails = true
                    }
                    .font(.hayame(size: 14, weight: .bold))
                    .foregroundStyle(HayameTheme.brandBlue)
                    .frame(minHeight: 44)
                }
            } else {
                Text("Tell us where to send your earnings: mobile money or a bank account in Ghana.")
                    .font(.hayame(size: 13, weight: .medium))
                    .foregroundStyle(HayameTheme.mutedText)
                    .fixedSize(horizontal: false, vertical: true)
                Button {
                    HayameHaptics.light()
                    showPayoutDetails = true
                } label: {
                    Text("Add payout details")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(PrimaryPillButtonStyle())
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .hayameCard()
    }

    /// Payments Hayame has made to this host, newest first.
    private func paymentsToYou(_ payments: [PayoutPaymentDTO]) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Payments to you")
                .font(.hayame(size: 17, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)
            VStack(spacing: 0) {
                ForEach(Array(payments.prefix(12).enumerated()), id: \.element.id) { index, payment in
                    HostPaymentRow(payment: payment)
                    if index < min(payments.count, 12) - 1 { HostThinDivider() }
                }
            }
        }
    }

    private var header: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text("Earnings")
                    .font(.hayame(size: 30, weight: .bold))
                    .foregroundStyle(HayameTheme.brandNavy)
                Text(subtitle)
                    .font(.hayame(size: 13, weight: .semibold))
                    .foregroundStyle(HayameTheme.mutedText)
                    .contentTransition(.numericText())
            }
            Spacer()
            if appState.isSyncingRemote {
                HayameStatusPill(text: "Syncing", tone: .info, isLive: true)
                    .transition(.scale.combined(with: .opacity))
            }
        }
        .animation(HayameMotion.snappy, value: appState.isSyncingRemote)
    }

    @ViewBuilder
    private var statTiles: some View {
        if isWide {
            wideStatTiles
        } else {
            compactStatTiles
        }
    }

    /// One band of three equal columns: "this month" standing tall on the
    /// left, the other figures in a two-by-two block beside it.
    private var wideStatTiles: some View {
        HStack(alignment: .top, spacing: 10) {
            HostEarningTile(
                title: "This month",
                value: HostMoney.format(thisMonth),
                placeholder: "GHS 0",
                systemImage: "calendar",
                tint: .white,
                prominent: true,
                fillsHeight: true,
                revealed: revealed
            )
            .coachMark("hostEarnings.month")

            if let payouts {
                VStack(spacing: 10) {
                    HostEarningTile(
                        title: "Total earned",
                        value: HostMoney.format(Int(payouts.totals.earned.rounded())),
                        placeholder: "GHS 0",
                        systemImage: "cedisign.circle.fill",
                        tint: HayameTheme.brandBlue,
                        revealed: revealed
                    )
                    .coachMark("hostPayouts.earned")
                    HostEarningTile(
                        title: "Waiting to be paid",
                        value: HostMoney.format(Int((payouts.totals.ready + payouts.totals.inProgress + payouts.totals.onHold).rounded())),
                        placeholder: "GHS 0",
                        systemImage: "hourglass",
                        tint: HayameTheme.warning,
                        revealed: revealed
                    )
                    .coachMark("hostPayouts.waiting")
                }
                VStack(spacing: 10) {
                    HostEarningTile(
                        title: "Paid to you",
                        value: HostMoney.format(Int(payouts.totals.paidOut.rounded())),
                        placeholder: "GHS 0",
                        systemImage: "checkmark.circle.fill",
                        tint: HayameTheme.success,
                        revealed: revealed
                    )
                    HostEarningTile(
                        title: "Held until pick-up",
                        value: HostMoney.format(Int(payouts.totals.upcoming.rounded())),
                        placeholder: "GHS 0",
                        systemImage: "calendar.badge.clock",
                        tint: HayameTheme.brandBlue,
                        revealed: revealed
                    )
                }
            } else {
                HostEarningTile(
                    title: "Total earned",
                    value: HostMoney.format(totalEarned),
                    placeholder: "GHS 0",
                    systemImage: "cedisign.circle.fill",
                    tint: HayameTheme.brandBlue,
                    fillsHeight: true,
                    revealed: revealed
                )
                HostEarningTile(
                    title: "Pending approval",
                    value: HostMoney.format(pendingPayout),
                    placeholder: "GHS 0",
                    systemImage: "hourglass",
                    tint: HayameTheme.warning,
                    fillsHeight: true,
                    revealed: revealed
                )
            }
        }
        // Lets "this month" stretch to the height of the block beside it.
        .fixedSize(horizontal: false, vertical: true)
    }

    private var compactStatTiles: some View {
        VStack(spacing: 10) {
            HostEarningTile(
                title: "This month",
                value: HostMoney.format(thisMonth),
                placeholder: "GHS 0",
                systemImage: "calendar",
                tint: .white,
                prominent: true,
                revealed: revealed
            )
            .coachMark("hostEarnings.month")
            if let payouts {
                HStack(spacing: 10) {
                    HostEarningTile(
                        title: "Total earned",
                        value: HostMoney.format(Int(payouts.totals.earned.rounded())),
                        placeholder: "GHS 0",
                        systemImage: "cedisign.circle.fill",
                        tint: HayameTheme.brandBlue,
                        revealed: revealed
                    )
                    .coachMark("hostPayouts.earned")
                    HostEarningTile(
                        title: "Paid to you",
                        value: HostMoney.format(Int(payouts.totals.paidOut.rounded())),
                        placeholder: "GHS 0",
                        systemImage: "checkmark.circle.fill",
                        tint: HayameTheme.success,
                        revealed: revealed
                    )
                }
                HStack(spacing: 10) {
                    HostEarningTile(
                        title: "Waiting to be paid",
                        value: HostMoney.format(Int((payouts.totals.ready + payouts.totals.inProgress + payouts.totals.onHold).rounded())),
                        placeholder: "GHS 0",
                        systemImage: "hourglass",
                        tint: HayameTheme.warning,
                        revealed: revealed
                    )
                    .coachMark("hostPayouts.waiting")
                    HostEarningTile(
                        title: "Held until pick-up",
                        value: HostMoney.format(Int(payouts.totals.upcoming.rounded())),
                        placeholder: "GHS 0",
                        systemImage: "calendar.badge.clock",
                        tint: HayameTheme.brandBlue,
                        revealed: revealed
                    )
                }
            } else {
                HStack(spacing: 10) {
                    HostEarningTile(
                        title: "Total earned",
                        value: HostMoney.format(totalEarned),
                        placeholder: "GHS 0",
                        systemImage: "cedisign.circle.fill",
                        tint: HayameTheme.brandBlue,
                        revealed: revealed
                    )
                    HostEarningTile(
                        title: "Pending approval",
                        value: HostMoney.format(pendingPayout),
                        placeholder: "GHS 0",
                        systemImage: "hourglass",
                        tint: HayameTheme.warning,
                        revealed: revealed
                    )
                }
            }
        }
    }

    private func trendCard(chartHeight: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Revenue trend")
                        .font(.hayame(size: 17, weight: .bold))
                        .foregroundStyle(HayameTheme.brandNavy)
                    Text("Last six months")
                        .font(.hayame(size: 12, weight: .medium))
                        .foregroundStyle(HayameTheme.mutedText)
                }
                Spacer()
                if let bestMonth, bestMonth.amount > 0 {
                    Text("Best: \(bestMonth.month)")
                        .font(.hayame(size: 11, weight: .bold))
                        .foregroundStyle(HayameTheme.brandBlue)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 5)
                        .background(HayameTheme.brandBlue.opacity(0.12), in: Capsule())
                }
            }

            if hasEarnings {
                HostEarningsChart(series: monthlySeries, revealed: revealed)
                    .frame(height: chartHeight)
                HStack(spacing: 14) {
                    HostLegendDot(color: HayameTheme.brandBlue, label: "Paid")
                    HostLegendDot(color: HayameTheme.warning, label: "Awaiting approval")
                    Spacer()
                }
            } else {
                HostEmptyState(
                    title: "No payouts yet",
                    message: "Completed or confirmed bookings will appear here as earnings, month by month.",
                    systemImage: "chart.bar.xaxis"
                )
            }
        }
        .padding(16)
        .background(HayameTheme.cardBackground)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(HayameTheme.cardStroke, lineWidth: 1))
    }

    private var payoutHistory: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text("Month by month")
                    .font(.hayame(size: 17, weight: .bold))
                    .foregroundStyle(HayameTheme.brandNavy)
                Spacer()
                Text("\(completedTrips) completed trip\(completedTrips == 1 ? "" : "s")")
                    .font(.hayame(size: 12, weight: .semibold))
                    .foregroundStyle(HayameTheme.mutedText)
            }

            VStack(spacing: 0) {
                ForEach(Array(monthlySeries.reversed().enumerated()), id: \.offset) { index, bucket in
                    HostPayoutRow(bucket: bucket, revealed: revealed)
                        .hayameAppear(index: index, step: 0.04)
                    if index < monthlySeries.count - 1 { HostThinDivider() }
                }
            }
        }
    }
}

/// Flat stat tile. The prominent variant is the brand-blue "this month" card.
private struct HostEarningTile: View {
    let title: String
    let value: String
    let placeholder: String
    let systemImage: String
    let tint: Color
    var prominent = false
    /// In the wide band: stretch to the row's height, figure at the bottom.
    var fillsHeight = false
    let revealed: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Image(systemName: systemImage)
                    .font(.hayame(size: 14, weight: .bold))
                    .foregroundStyle(prominent ? .white : tint)
                    .frame(width: 30, height: 30)
                    .background(
                        prominent ? Color.white.opacity(0.18) : tint.opacity(0.13),
                        in: RoundedRectangle(cornerRadius: 9, style: .continuous)
                    )
                Spacer()
            }
            if fillsHeight {
                Spacer(minLength: 0)
            }
            Text(revealed ? value : placeholder)
                .font(.hayame(size: prominent ? 32 : 22, weight: .bold))
                .foregroundStyle(prominent ? .white : HayameTheme.brandNavy)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .contentTransition(.numericText())
                .animation(HayameMotion.gentle, value: revealed)
            Text(title)
                .font(.hayame(size: 12, weight: .semibold))
                .foregroundStyle(prominent ? .white.opacity(0.82) : HayameTheme.mutedText)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, maxHeight: fillsHeight ? .infinity : nil, alignment: .leading)
        .padding(16)
        .background(prominent ? HayameTheme.heroStart : HayameTheme.cardBackground)
        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .strokeBorder(prominent ? .clear : HayameTheme.cardStroke, lineWidth: 1)
        )
    }
}

/// Six flat bars, pending months tinted amber, growing in on first appearance.
private struct HostEarningsChart: View {
    let series: [HostMonthBucket]
    let revealed: Bool

    private var maxAmount: Int { max(series.map(\.amount).max() ?? 0, 1) }

    var body: some View {
        GeometryReader { geometry in
            let chartHeight = geometry.size.height - 38
            HStack(alignment: .bottom, spacing: 10) {
                ForEach(Array(series.enumerated()), id: \.offset) { index, bucket in
                    let ratio = Double(bucket.amount) / Double(maxAmount)
                    let target = max(6, chartHeight * ratio)
                    VStack(spacing: 6) {
                        Spacer(minLength: 0)
                        if bucket.amount > 0 {
                            Text(HostMoney.format(bucket.amount).replacingOccurrences(of: "GHS ", with: ""))
                                .font(.hayame(size: 9, weight: .bold))
                                .foregroundStyle(HayameTheme.mutedText)
                                .lineLimit(1)
                                .minimumScaleFactor(0.6)
                                .opacity(revealed ? 1 : 0)
                        }
                        RoundedRectangle(cornerRadius: 7, style: .continuous)
                            .fill(
                                bucket.amount == 0
                                    ? HayameTheme.subtleFill
                                    : (bucket.isPending ? HayameTheme.warning : HayameTheme.brandBlue)
                            )
                            .frame(height: revealed ? target : 6)
                            .animation(HayameMotion.respecting(HayameMotion.gentle).delay(Double(index) * 0.05), value: revealed)
                        Text(bucket.month)
                            .font(.hayame(size: 11, weight: .semibold))
                            .foregroundStyle(HayameTheme.mutedText)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
        }
    }
}

private struct HostLegendDot: View {
    let color: Color
    let label: String

    var body: some View {
        HStack(spacing: 6) {
            Circle().fill(color).frame(width: 8, height: 8)
            Text(label)
                .font(.hayame(size: 11, weight: .semibold))
                .foregroundStyle(HayameTheme.mutedText)
        }
    }
}

private struct HostPayoutRow: View {
    let bucket: HostMonthBucket
    let revealed: Bool

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: bucket.amount == 0 ? "minus" : (bucket.isPending ? "hourglass" : "checkmark"))
                .font(.hayame(size: 13, weight: .bold))
                .foregroundStyle(bucket.amount == 0 ? HayameTheme.mutedText : (bucket.isPending ? HayameTheme.warning : HayameTheme.success))
                .frame(width: 34, height: 34)
                .background(
                    (bucket.amount == 0 ? HayameTheme.mutedText : (bucket.isPending ? HayameTheme.warning : HayameTheme.success)).opacity(0.12),
                    in: RoundedRectangle(cornerRadius: 10, style: .continuous)
                )
            VStack(alignment: .leading, spacing: 2) {
                Text(bucket.month)
                    .font(.hayame(size: 15, weight: .bold))
                    .foregroundStyle(HayameTheme.brandNavy)
                Text(bucket.amount == 0 ? "No trips" : (bucket.isPending ? "Includes trips awaiting approval" : "Booked"))
                    .font(.hayame(size: 12, weight: .medium))
                    .foregroundStyle(HayameTheme.mutedText)
            }
            Spacer()
            Text(revealed ? HostMoney.format(bucket.amount) : "GHS 0")
                .font(.hayame(size: 15, weight: .bold))
                .foregroundStyle(bucket.amount == 0 ? HayameTheme.mutedText : HayameTheme.brandNavy)
                .contentTransition(.numericText())
                .animation(HayameMotion.gentle, value: revealed)
        }
        .padding(.vertical, 12)
    }
}

private struct HostEarningsSkeleton: View {
    var isWide = false

    var body: some View {
        if isWide {
            wideBody
        } else {
            compactBody
        }
    }

    /// The wide band of tiles, then the chart beside the payout card.
    private var wideBody: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 10) {
                SkeletonBlock(height: 218, cornerRadius: 20)
                VStack(spacing: 10) {
                    SkeletonBlock(height: 104, cornerRadius: 20)
                    SkeletonBlock(height: 104, cornerRadius: 20)
                }
                VStack(spacing: 10) {
                    SkeletonBlock(height: 104, cornerRadius: 20)
                    SkeletonBlock(height: 104, cornerRadius: 20)
                }
            }
            SkeletonBlock(height: 250, cornerRadius: 22)
        }
    }

    private var compactBody: some View {
        VStack(spacing: 10) {
            SkeletonBlock(height: 118, cornerRadius: 20)
            HStack(spacing: 10) {
                SkeletonBlock(height: 104, cornerRadius: 20)
                SkeletonBlock(height: 104, cornerRadius: 20)
            }
            SkeletonBlock(height: 250, cornerRadius: 22)
            ForEach(0..<3, id: \.self) { _ in
                HStack(spacing: 12) {
                    SkeletonBlock(width: 34, height: 34, cornerRadius: 10)
                    VStack(alignment: .leading, spacing: 6) {
                        SkeletonBlock(width: 60, height: 14, cornerRadius: 6)
                        SkeletonBlock(width: 130, height: 10, cornerRadius: 5)
                    }
                    Spacer()
                    SkeletonBlock(width: 70, height: 14, cornerRadius: 6)
                }
                .padding(.vertical, 8)
            }
        }
    }
}

struct HostFavoritesScreen: View {
    @EnvironmentObject private var appState: AppState

    private var rankedCars: [Car] {
        appState.hostCars.sorted { $0.favoritesCount > $1.favoritesCount }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                SectionHeader(title: "Host Favorites")

                if rankedCars.isEmpty {
                    EmptyStateView(
                        title: "No host listings",
                        message: "Create listings to track favorite performance.",
                        systemImage: "heart.slash"
                    )
                } else {
                    ForEach(rankedCars) { car in
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                Text(car.displayTitle)
                                    .font(.hayame(size: 15, weight: .bold))
                                    .foregroundStyle(HayameTheme.brandNavy)
                                Spacer()
                                Label("\(car.favoritesCount)", systemImage: "heart.fill")
                                    .font(.hayame(size: 12, weight: .bold))
                                    .foregroundStyle(.red)
                            }

                            Text("\(car.city), \(car.region)")
                                .hayameCaptionStyle()

                            Text("GHS\(car.dailyPrice)/day")
                                .font(.hayame(size: 13, weight: .bold))
                                .foregroundStyle(HayameTheme.brandBlue)
                        }
                        .hayameCard()
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(HayameTheme.pageBackground.ignoresSafeArea())
        .refreshable {
            await appState.refreshAllRemoteData()
        }
        .navigationTitle("Favorites")
    }
}

/// Guest feedback: a rating summary with the star spread, then each review as
/// a quiet row. An explicit empty state keeps the page full-width when there
/// is nothing to show yet.
struct HostReviewsScreen: View {
    @EnvironmentObject private var appState: AppState
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var revealed = false

    /// Wide screens: the rating summary at the side, the reviews beside it.
    private var isWide: Bool { sizeClass == .regular }

    private var reviews: [Review] {
        appState.hostReviews.sorted { $0.createdAt > $1.createdAt }
    }

    private var averageRating: Double {
        guard !reviews.isEmpty else { return 0 }
        return Double(reviews.reduce(0) { $0 + $1.rating }) / Double(reviews.count)
    }

    private func count(for stars: Int) -> Int {
        reviews.filter { $0.rating == stars }.count
    }

    private var subtitle: String {
        if reviews.isEmpty { return "Reviews from completed trips show up here." }
        return "\(String(format: "%.1f", averageRating)) average across \(reviews.count) \(reviews.count == 1 ? "review" : "reviews")"
    }

    var body: some View {
        GeometryReader { geometry in
            // Side by side once the space allows it; otherwise one column.
            let twoColumns = isWide && geometry.size.width >= 860

        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("Guest feedback")
                        .font(.hayame(size: 30, weight: .bold))
                        .foregroundStyle(HayameTheme.brandNavy)
                    Text(subtitle)
                        .font(.hayame(size: 13, weight: .semibold))
                        .foregroundStyle(HayameTheme.mutedText)
                }
                .hayameAppear(index: 0)

                if reviews.isEmpty {
                    emptyState
                        .hostWideColumn(isWide, maxWidth: 560)
                        .hayameAppear(index: 1)
                } else if twoColumns {
                    HStack(alignment: .top, spacing: 28) {
                        summaryCard
                            .frame(width: 340)
                            .hayameAppear(index: 1)

                        reviewList
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                } else {
                    summaryCard
                        // A wide screen held upright: the star bars keep a
                        // readable length instead of spanning the display.
                        .hostWideColumn(isWide, maxWidth: 520, alignment: .leading)
                        .hayameAppear(index: 1)

                    reviewList
                }

                Color.clear.frame(height: 8)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(HayameWide.pagePadding(isWide))
        }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(HayameTheme.pageBackground.ignoresSafeArea())
        .refreshable {
            await appState.refreshAllRemoteData()
        }
        .navigationTitle("Host Reviews")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            withAnimation(HayameMotion.respecting(HayameMotion.gentle).delay(0.25)) {
                revealed = true
            }
        }
    }

    private var reviewList: some View {
        VStack(spacing: 0) {
            ForEach(Array(reviews.enumerated()), id: \.element.id) { index, review in
                HostReviewRow(review: review)
                    .hayameAppear(index: min(index, 8) + 2)
                if index < reviews.count - 1 {
                    Rectangle()
                        .fill(HayameTheme.cardStroke)
                        .frame(height: 1)
                        .padding(.leading, 58)
                }
            }
        }
    }

    private var summaryCard: some View {
        HStack(alignment: .center, spacing: 18) {
            VStack(alignment: .leading, spacing: 6) {
                Text(String(format: "%.1f", averageRating))
                    .font(.hayame(size: 44, weight: .bold))
                    .foregroundStyle(HayameTheme.brandNavy)
                    .contentTransition(.numericText())
                HostStarRow(rating: averageRating, size: 14)
                Text("\(reviews.count) \(reviews.count == 1 ? "review" : "reviews")")
                    .font(.hayame(size: 12, weight: .semibold))
                    .foregroundStyle(HayameTheme.mutedText)
            }

            VStack(spacing: 7) {
                ForEach((1...5).reversed(), id: \.self) { stars in
                    let value = count(for: stars)
                    HStack(spacing: 8) {
                        Text("\(stars)")
                            .font(.hayame(size: 11, weight: .bold))
                            .foregroundStyle(HayameTheme.mutedText)
                            .frame(width: 10, alignment: .trailing)
                        GeometryReader { proxy in
                            ZStack(alignment: .leading) {
                                Capsule().fill(HayameTheme.fieldBackground)
                                Capsule()
                                    .fill(HayameTheme.brandBlue)
                                    .frame(width: revealed ? proxy.size.width * CGFloat(value) / CGFloat(max(reviews.count, 1)) : 0)
                            }
                        }
                        .frame(height: 7)
                        Text("\(value)")
                            .font(.hayame(size: 11, weight: .bold))
                            .foregroundStyle(HayameTheme.brandNavy)
                            .frame(width: 18, alignment: .trailing)
                    }
                }
            }
        }
        .padding(16)
        .background(HayameTheme.cardBackground, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(HayameTheme.cardStroke, lineWidth: 1))
    }

    private var emptyState: some View {
        VStack(spacing: 14) {
            ZStack {
                Circle()
                    .fill(HayameTheme.warning.opacity(0.14))
                    .frame(width: 84, height: 84)
                Image(systemName: "star.bubble")
                    .font(.hayame(size: 32, weight: .bold))
                    .foregroundStyle(HayameTheme.warning)
            }
            Text("No reviews yet")
                .font(.hayame(size: 19, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)
            Text("Guests can leave a rating after a completed trip. Clear handoffs and a clean car earn the best ones.")
                .font(.hayame(size: 14, weight: .medium))
                .foregroundStyle(HayameTheme.mutedText)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            Button("View bookings") {
                HayameHaptics.select()
                appState.hostTab = .bookings
            }
            .buttonStyle(SolidPillButtonStyle())
            .frame(maxWidth: 220)
            .padding(.top, 4)
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 24)
        .padding(.vertical, 36)
        .background(HayameTheme.cardBackground, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(HayameTheme.cardStroke, lineWidth: 1))
    }
}

private struct HostReviewRow: View {
    let review: Review

    private var initials: String {
        let value = review.guestName
            .split(separator: " ")
            .prefix(2)
            .compactMap { $0.first.map(String.init) }
            .joined()
            .uppercased()
        return value.isEmpty ? "G" : value
    }

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Circle()
                .fill(HayameTheme.brandLight)
                .frame(width: 44, height: 44)
                .overlay(
                    Text(initials)
                        .font(.hayame(size: 14, weight: .bold))
                        .foregroundStyle(HayameTheme.brandNavy)
                )

            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .firstTextBaseline) {
                    Text(review.guestName)
                        .font(.hayame(size: 15, weight: .bold))
                        .foregroundStyle(HayameTheme.brandNavy)
                        .lineLimit(1)
                    Spacer(minLength: 8)
                    Text(HayameRelativeTime.inboxLabel(review.createdAt))
                        .font(.hayame(size: 12, weight: .medium))
                        .foregroundStyle(HayameTheme.mutedText)
                }
                HStack(spacing: 8) {
                    HostStarRow(rating: Double(review.rating), size: 11)
                    HStack(spacing: 4) {
                        Image(systemName: "car.fill")
                            .font(.hayame(size: 10, weight: .bold))
                        Text(review.carTitle)
                            .font(.hayame(size: 12, weight: .semibold))
                            .lineLimit(1)
                    }
                    .foregroundStyle(HayameTheme.mutedText)
                }
                if !review.comment.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    Text(review.comment)
                        .font(.hayame(size: 14, weight: .medium))
                        .foregroundStyle(HayameTheme.brandNavy.opacity(0.88))
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .padding(.vertical, 14)
    }
}

/// Five stars, filled to the rating, brand blue on a muted track.
private struct HostStarRow: View {
    let rating: Double
    var size: CGFloat = 12

    var body: some View {
        HStack(spacing: 2) {
            ForEach(1...5, id: \.self) { star in
                let fill = min(max(rating - Double(star - 1), 0), 1)
                Image(systemName: fill >= 0.75 ? "star.fill" : (fill >= 0.25 ? "star.leadinghalf.filled" : "star"))
                    .font(.hayame(size: size, weight: .bold))
                    .foregroundStyle(fill >= 0.25 ? HayameTheme.brandBlue : HayameTheme.mutedText.opacity(0.45))
            }
        }
    }
}

struct HostListingPhotosScreen: View {
    @EnvironmentObject private var appState: AppState
    @Environment(\.dismiss) private var dismiss
    @Environment(\.horizontalSizeClass) private var sizeClass

    let carID: String
    let carTitle: String

    @State private var photos: [CarListingPhoto] = []
    @State private var maxPhotos = 7
    @State private var isLoading = false
    @State private var isMutating = false
    @State private var busyPhotoID: String?
    @State private var errorMessage: String?
    @State private var successMessage: String?
    @State private var addPhotoItems: [PhotosPickerItem] = []
    @State private var showFileImporter = false
    @State private var deleteTarget: CarListingPhoto?

    /// Wide screens: a readable column with three photos across.
    private var isWide: Bool { sizeClass == .regular }

    private var columns: [GridItem] {
        Array(repeating: GridItem(.flexible(), spacing: 12), count: isWide ? 3 : 2)
    }

    private var remainingSlots: Int { max(0, maxPhotos - photos.count) }

    private var subtitle: String {
        if isLoading && photos.isEmpty { return "Loading photos..." }
        return "\(carTitle) · \(photos.count) of \(maxPhotos)"
    }

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 16) {
                if let errorMessage, !errorMessage.isEmpty {
                    ListingEditorStatusBanner(text: errorMessage, color: HayameTheme.danger)
                        .transition(.move(edge: .top).combined(with: .opacity))
                }
                if let successMessage, !successMessage.isEmpty {
                    ListingEditorStatusBanner(text: successMessage, color: HayameTheme.success)
                        .transition(.move(edge: .top).combined(with: .opacity))
                }

                if isLoading && photos.isEmpty {
                    photoGridSkeleton
                        .hayameAppear(index: 0)
                } else if photos.isEmpty {
                    HostEmptyState(
                        title: "No photos yet",
                        message: "Listings with five or more clear photos get approved faster and booked more often.",
                        systemImage: "photo.on.rectangle.angled"
                    )
                    .hayameAppear(index: 0)
                } else {
                    photoGrid
                        .hayameAppear(index: 0)
                }

                addSection
                    .hayameAppear(index: 1)

                tipsCard
                    .hayameAppear(index: 2)

                Color.clear.frame(height: 8)
            }
            .hostWideColumn(isWide)
            .padding(HayameWide.pagePadding(isWide))
        }
        .background(HayameTheme.pageBackground.ignoresSafeArea())
        .safeAreaInset(edge: .top, spacing: 0) {
            HostToolHeader(title: "Photos", subtitle: subtitle, isBusy: isMutating, busyText: "Uploading") {
                dismiss()
            }
        }
        .toolbar(.hidden, for: .navigationBar)
        .navigationBarBackButtonHidden(true)
        .refreshable {
            await loadPhotos()
        }
        .task {
            await loadPhotos()
        }
        .animation(HayameMotion.settle, value: photos.map(\.id))
        .animation(HayameMotion.snappy, value: errorMessage)
        .animation(HayameMotion.snappy, value: successMessage)
        .onChange(of: addPhotoItems) { _, newItems in
            guard !newItems.isEmpty else { return }
            Task {
                await uploadPickedPhotos(newItems)
                addPhotoItems = []
            }
        }
        .fileImporter(
            isPresented: $showFileImporter,
            allowedContentTypes: [.image],
            allowsMultipleSelection: true
        ) { result in
            Task { await handleFileImport(result) }
        }
        .confirmationDialog(
            "Delete this photo?",
            isPresented: Binding(
                get: { deleteTarget != nil },
                set: { presented in
                    if !presented { deleteTarget = nil }
                }
            ),
            titleVisibility: .visible
        ) {
            Button("Delete photo", role: .destructive) {
                guard let target = deleteTarget else { return }
                deleteTarget = nil
                Task { await deletePhoto(photoID: target.id) }
            }
            Button("Cancel", role: .cancel) {
                deleteTarget = nil
            }
        } message: {
            Text("Guests will no longer see it on the listing.")
        }
    }

    // MARK: Sections

    private var photoGrid: some View {
        LazyVGrid(columns: columns, spacing: 12) {
            ForEach(Array(photos.enumerated()), id: \.element.id) { index, photo in
                HostPhotoTile(
                    photo: photo,
                    isCover: index == 0,
                    isBusy: busyPhotoID == photo.id,
                    isDisabled: isMutating,
                    onReplace: { item in
                        Task { await replacePhoto(photoID: photo.id, item: item) }
                    },
                    onDelete: {
                        HayameHaptics.light()
                        deleteTarget = photo
                    }
                )
            }
        }
    }

    private var photoGridSkeleton: some View {
        LazyVGrid(columns: columns, spacing: 12) {
            ForEach(0..<4, id: \.self) { _ in
                SkeletonBlock(height: 132, cornerRadius: 18)
            }
        }
    }

    private var addSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            PhotosPicker(
                selection: $addPhotoItems,
                maxSelectionCount: max(remainingSlots, 1),
                matching: .images
            ) {
                HStack(spacing: 10) {
                    Image(systemName: "plus")
                        .font(.hayame(size: 15, weight: .bold))
                    Text(remainingSlots == 0 ? "Photo limit reached" : "Add photos")
                        .font(.hayame(size: 16, weight: .semibold))
                    Spacer()
                    Image(systemName: "photo.on.rectangle")
                        .font(.hayame(size: 13, weight: .bold))
                        .opacity(0.85)
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 18)
                .padding(.vertical, 15)
                .background(HayameTheme.brandBlue, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            .buttonStyle(HayamePressableStyle(scale: 0.98))
            .disabled(isMutating || remainingSlots == 0)
            .opacity(isMutating || remainingSlots == 0 ? 0.6 : 1)

            HStack(spacing: 8) {
                HostActionChip(title: "Add from Files", systemImage: "folder") {
                    showFileImporter = true
                }
                .disabled(isMutating || remainingSlots == 0)
                .opacity(isMutating || remainingSlots == 0 ? 0.6 : 1)
                Spacer(minLength: 8)
                Text("Up to \(maxPhotos) photos, 4MB each")
                    .font(.hayame(size: 12, weight: .medium))
                    .foregroundStyle(HayameTheme.mutedText)
            }
        }
    }

    private var tipsCard: some View {
        ListingEditorSectionCard {
            VStack(alignment: .leading, spacing: 12) {
                Text("Photos that get booked")
                    .font(.hayame(size: 16, weight: .bold))
                    .foregroundStyle(HayameTheme.brandNavy)
                HostTipLine(systemImage: "car.side", text: "A front three-quarter view in daylight as the cover.")
                HostTipLine(systemImage: "chair.lounge", text: "A clean interior: front seats, back seats and boot.")
                HostTipLine(systemImage: "speedometer", text: "The dashboard with the mileage showing.")
                HostTipLine(systemImage: "eye.slash", text: "Keep number plates and people out of frame.")
            }
        }
    }

    // MARK: Data

    @MainActor
    private func loadPhotos() async {
        guard !isLoading else { return }
        isLoading = true
        errorMessage = nil
        defer { isLoading = false }

        do {
            let result = try await appState.loadListingPhotos(carID: carID)
            photos = result.0
            maxPhotos = result.1
        } catch {
            errorMessage = AppState.userFacingMessage(error, fallback: "Something went wrong. Please try again.")
        }
    }

    @MainActor
    private func uploadPickedPhotos(_ items: [PhotosPickerItem]) async {
        guard !isMutating else { return }
        isMutating = true
        errorMessage = nil
        successMessage = nil
        defer { isMutating = false }

        var uploadedCount = 0
        for item in items {
            guard photos.count < maxPhotos else {
                errorMessage = "You already have the maximum number of photos."
                break
            }
            do {
                guard let data = try await item.loadTransferable(type: Data.self) else {
                    throw APIError(message: "Unable to read selected image.")
                }
                try await uploadPhotoData(data: data, fileName: "car-photo-\(UUID().uuidString).jpg", replacePhotoID: nil)
                uploadedCount += 1
            } catch {
                errorMessage = AppState.userFacingMessage(error, fallback: "Something went wrong. Please try again.")
            }
        }
        if uploadedCount > 0 {
            successMessage = uploadedCount == 1 ? "Photo added." : "\(uploadedCount) photos added."
            HayameHaptics.success()
        }
    }

    @MainActor
    private func handleFileImport(_ result: Result<[URL], Error>) async {
        guard !isMutating else { return }
        guard photos.count < maxPhotos else {
            errorMessage = "You already have the maximum number of photos."
            return
        }
        isMutating = true
        errorMessage = nil
        successMessage = nil
        defer { isMutating = false }

        switch result {
        case .failure(let error):
            errorMessage = AppState.userFacingMessage(error, fallback: "Something went wrong. Please try again.")
        case .success(let urls):
            var uploadedCount = 0
            for url in urls {
                guard photos.count < maxPhotos else { break }
                let secured = url.startAccessingSecurityScopedResource()
                do {
                    let rawData = try Data(contentsOf: url)
                    try await uploadPhotoData(
                        data: rawData,
                        fileName: url.lastPathComponent.isEmpty ? "car-photo-\(UUID().uuidString).jpg" : url.lastPathComponent,
                        replacePhotoID: nil
                    )
                    uploadedCount += 1
                } catch {
                    errorMessage = AppState.userFacingMessage(error, fallback: "Something went wrong. Please try again.")
                }
                if secured {
                    url.stopAccessingSecurityScopedResource()
                }
            }
            if uploadedCount > 0 {
                successMessage = uploadedCount == 1 ? "Photo added." : "\(uploadedCount) photos added."
                HayameHaptics.success()
            }
        }
    }

    @MainActor
    private func uploadPhotoData(data: Data, fileName: String, replacePhotoID: String?) async throws {
        let prepared = try prepareListingImageForUpload(data: data, maxBytes: 4 * 1024 * 1024)
        let uploaded = try await appState.uploadListingPhoto(
            carID: carID,
            fileData: prepared,
            fileName: fileName.hasSuffix(".jpg") || fileName.hasSuffix(".jpeg") ? fileName : "car-photo-\(UUID().uuidString).jpg",
            mimeType: "image/jpeg",
            replacePhotoID: replacePhotoID
        )
        if let replacePhotoID, let idx = photos.firstIndex(where: { $0.id == replacePhotoID }) {
            photos[idx] = uploaded
            successMessage = "Photo replaced."
        } else {
            photos.append(uploaded)
            successMessage = "Photo added."
        }
    }

    @MainActor
    private func replacePhoto(photoID: String, item: PhotosPickerItem) async {
        guard !isMutating else { return }
        isMutating = true
        busyPhotoID = photoID
        errorMessage = nil
        successMessage = nil
        defer {
            isMutating = false
            busyPhotoID = nil
        }

        do {
            guard let data = try await item.loadTransferable(type: Data.self) else {
                throw APIError(message: "Unable to read selected image.")
            }
            try await uploadPhotoData(data: data, fileName: "car-photo-\(UUID().uuidString).jpg", replacePhotoID: photoID)
            HayameHaptics.success()
        } catch {
            errorMessage = AppState.userFacingMessage(error, fallback: "Something went wrong. Please try again.")
        }
    }

    @MainActor
    private func deletePhoto(photoID: String) async {
        guard !isMutating else { return }
        isMutating = true
        busyPhotoID = photoID
        errorMessage = nil
        successMessage = nil
        defer {
            isMutating = false
            busyPhotoID = nil
        }

        do {
            try await appState.deleteListingPhoto(carID: carID, photoID: photoID)
            photos.removeAll { $0.id == photoID }
            successMessage = "Photo deleted."
        } catch {
            errorMessage = AppState.userFacingMessage(error, fallback: "Something went wrong. Please try again.")
        }
    }
}

/// One listing photo in the grid: cover pill, replace and delete discs, and a
/// dim overlay while the server works on it.
private struct HostPhotoTile: View {
    let photo: CarListingPhoto
    let isCover: Bool
    let isBusy: Bool
    let isDisabled: Bool
    let onReplace: (PhotosPickerItem) -> Void
    let onDelete: () -> Void

    var body: some View {
        ZStack(alignment: .topLeading) {
            Group {
                if let url = RemoteImageURLResolver.resolve(photo.url) {
                    CachedRemoteImage(url: url, targetSize: CGSize(width: 640, height: 480)) {
                        placeholder
                    } failure: {
                        placeholder
                    }
                } else {
                    placeholder
                }
            }
            .frame(maxWidth: .infinity)
            .frame(height: 132)
            .clipped()
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(HayameTheme.cardStroke, lineWidth: 1))

            if isCover {
                Text("Cover")
                    .font(.hayame(size: 10, weight: .bold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(HayameTheme.brandBlue, in: Capsule())
                    .padding(8)
            }

            if isBusy {
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .fill(Color.black.opacity(0.35))
                    .frame(height: 132)
                    .overlay(ProgressView().tint(.white))
            }
        }
        .overlay(alignment: .bottomTrailing) {
            HStack(spacing: 6) {
                PhotosPicker(
                    selection: Binding<PhotosPickerItem?>(
                        get: { nil },
                        set: { item in
                            if let item { onReplace(item) }
                        }
                    ),
                    matching: .images
                ) {
                    HostPhotoDisc(systemImage: "arrow.triangle.2.circlepath")
                }
                .buttonStyle(HayamePressableStyle(scale: 0.9))
                .disabled(isDisabled)
                .accessibilityLabel("Replace photo")

                Button(action: onDelete) {
                    HostPhotoDisc(systemImage: "trash", tint: HayameTheme.danger)
                }
                .buttonStyle(HayamePressableStyle(scale: 0.9))
                .disabled(isDisabled)
                .accessibilityLabel("Delete photo")
            }
            .padding(8)
        }
    }

    private var placeholder: some View {
        RoundedRectangle(cornerRadius: 18, style: .continuous)
            .fill(HayameTheme.brandLight)
            .overlay(
                Image(systemName: "car.fill")
                    .font(.hayame(size: 22, weight: .bold))
                    .foregroundStyle(HayameTheme.brandBlue)
            )
    }
}

private struct HostPhotoDisc: View {
    let systemImage: String
    var tint: Color = .white

    var body: some View {
        Image(systemName: systemImage)
            .font(.hayame(size: 12, weight: .bold))
            .foregroundStyle(tint)
            .frame(width: 30, height: 30)
            .background(Color.black.opacity(0.5), in: Circle())
    }
}

private func prepareListingImageForUpload(data: Data, maxBytes: Int = 4 * 1024 * 1024) throws -> Data {
    if data.count <= maxBytes,
       let image = UIImage(data: data),
       let jpeg = image.jpegData(compressionQuality: 0.9),
       jpeg.count <= maxBytes {
        return jpeg
    }

    guard let sourceImage = UIImage(data: data) else {
        throw APIError(message: "Unable to process selected image.")
    }

    var targetDimension = max(sourceImage.size.width, sourceImage.size.height)
    if targetDimension > 2048 {
        targetDimension = 2048
    }
    var quality: CGFloat = 0.82

    func renderImage(maxDimension: CGFloat) -> UIImage {
        let currentMax = max(sourceImage.size.width, sourceImage.size.height)
        let scale = currentMax > maxDimension ? (maxDimension / currentMax) : 1
        let outputSize = CGSize(
            width: max(1, floor(sourceImage.size.width * scale)),
            height: max(1, floor(sourceImage.size.height * scale))
        )
        let renderer = UIGraphicsImageRenderer(size: outputSize)
        return renderer.image { _ in
            sourceImage.draw(in: CGRect(origin: .zero, size: outputSize))
        }
    }

    var preparedImage = renderImage(maxDimension: targetDimension)
    var jpegData = preparedImage.jpegData(compressionQuality: quality)

    while let bytes = jpegData?.count, bytes > maxBytes, quality > 0.25 {
        quality -= 0.1
        jpegData = preparedImage.jpegData(compressionQuality: quality)
    }

    while let bytes = jpegData?.count, bytes > maxBytes, targetDimension > 720 {
        targetDimension *= 0.85
        quality = 0.76
        preparedImage = renderImage(maxDimension: targetDimension)
        jpegData = preparedImage.jpegData(compressionQuality: quality)

        while let currentBytes = jpegData?.count, currentBytes > maxBytes, quality > 0.25 {
            quality -= 0.1
            jpegData = preparedImage.jpegData(compressionQuality: quality)
        }
    }

    guard let finalData = jpegData, finalData.count <= maxBytes else {
        throw APIError(message: "Photo is too large after compression. Choose a smaller image under 4MB.")
    }
    return finalData
}

struct HostAvailabilityEditorScreen: View {
    @EnvironmentObject private var appState: AppState
    @Environment(\.dismiss) private var dismiss
    @Environment(\.horizontalSizeClass) private var sizeClass

    /// Wide screens: the calendar and weekly days keep to a readable column.
    private var isWide: Bool { sizeClass == .regular }

    let carID: String
    let carTitle: String

    /// Days guests cannot book: manual blocks plus confirmed trips.
    @State private var unavailableDays: Set<Date> = []
    @State private var isLoadingCalendar = false
    @State private var rangeStart: Date?
    @State private var rangeEnd: Date?
    @State private var markAvailable = false
    @State private var repeatDays: Set<String> = []
    @State private var isSaving = false
    @State private var message: String?
    @State private var errorMessage: String?
    @State private var visibleMonths = 2

    private let maxMonths = 6
    private let recurringHorizonDays = 90

    private let weekdays: [(key: String, label: String)] = [
        ("mon", "Mon"),
        ("tue", "Tue"),
        ("wed", "Wed"),
        ("thu", "Thu"),
        ("fri", "Fri"),
        ("sat", "Sat"),
        ("sun", "Sun"),
    ]

    private static let dayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateFormat = "EEE d MMM"
        return formatter
    }()

    private var today: Date { bookingDay(Date()) }

    private var months: [HostCalendarMonth] {
        hostCalendarMonths(from: today, count: visibleMonths)
    }

    private var selectedDayCount: Int {
        guard let rangeStart else { return 0 }
        let end = rangeEnd ?? rangeStart
        return (Calendar.current.dateComponents([.day], from: rangeStart, to: end).day ?? 0) + 1
    }

    private var unavailableInNext90Days: Int {
        let horizon = bookingAddingDays(90, to: today)
        return unavailableDays.filter { $0 >= today && $0 < horizon }.count
    }

    private var subtitle: String {
        if isLoadingCalendar && unavailableDays.isEmpty { return "Loading calendar..." }
        return carTitle
    }

    private var selectionLabel: String {
        guard let rangeStart else { return "Tap a day on the calendar to start" }
        guard let rangeEnd else { return "\(Self.dayFormatter.string(from: rangeStart)) · now tap the last day" }
        if Calendar.current.isDate(rangeStart, inSameDayAs: rangeEnd) {
            return "\(Self.dayFormatter.string(from: rangeStart)) · 1 day"
        }
        return "\(Self.dayFormatter.string(from: rangeStart)) to \(Self.dayFormatter.string(from: rangeEnd)) · \(selectedDayCount) days"
    }

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 16) {
                if let errorMessage, !errorMessage.isEmpty {
                    ListingEditorStatusBanner(text: errorMessage, color: HayameTheme.danger)
                        .transition(.move(edge: .top).combined(with: .opacity))
                }
                if let message, !message.isEmpty {
                    ListingEditorStatusBanner(text: message, color: HayameTheme.success)
                        .transition(.move(edge: .top).combined(with: .opacity))
                }

                summaryRow
                    .hayameAppear(index: 0)

                calendarCard
                    .hayameAppear(index: 1)

                weeklyCard
                    .hayameAppear(index: 2)

                Color.clear.frame(height: 8)
            }
            .hostWideColumn(isWide)
            .padding(HayameWide.pagePadding(isWide))
        }
        .background(HayameTheme.pageBackground.ignoresSafeArea())
        .safeAreaInset(edge: .top, spacing: 0) {
            HostToolHeader(title: "Availability", subtitle: subtitle, isBusy: isSaving) {
                dismiss()
            }
        }
        .toolbar(.hidden, for: .navigationBar)
        .navigationBarBackButtonHidden(true)
        .refreshable {
            await loadCalendar()
        }
        .task {
            await loadCalendar()
        }
        .animation(HayameMotion.snappy, value: errorMessage)
        .animation(HayameMotion.snappy, value: message)
        .animation(HayameMotion.settle, value: visibleMonths)
        .animation(HayameMotion.snappy, value: rangeStart)
        .animation(HayameMotion.snappy, value: rangeEnd)
        .animation(HayameMotion.snappy, value: markAvailable)
    }

    // MARK: Sections

    private var summaryRow: some View {
        HStack(spacing: 10) {
            HostAvailabilityStat(
                value: "\(unavailableInNext90Days)",
                label: unavailableInNext90Days == 1 ? "day unavailable" : "days unavailable",
                hint: "Next 90 days, incl. trips",
                tint: HayameTheme.warning
            )
            HostAvailabilityStat(
                value: "\(max(0, 90 - unavailableInNext90Days))",
                label: "days open",
                hint: "Next 90 days",
                tint: HayameTheme.success
            )
        }
    }

    private var calendarCard: some View {
        ListingEditorSectionCard {
            VStack(alignment: .leading, spacing: 16) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Block or open dates")
                        .font(.hayame(size: 18, weight: .bold))
                        .foregroundStyle(HayameTheme.brandNavy)
                    Text("Tap the first and last day. Booked or blocked days are shaded.")
                        .font(.hayame(size: 13, weight: .medium))
                        .foregroundStyle(HayameTheme.mutedText)
                        .fixedSize(horizontal: false, vertical: true)
                }

                if isLoadingCalendar && unavailableDays.isEmpty {
                    VStack(alignment: .leading, spacing: 10) {
                        SkeletonBlock(width: 140, height: 16, cornerRadius: 6)
                        SkeletonBlock(height: 220, cornerRadius: 16)
                    }
                } else {
                    ForEach(months) { month in
                        HostAvailabilityMonthView(
                            month: month,
                            today: today,
                            unavailableDays: unavailableDays,
                            rangeStart: rangeStart,
                            rangeEnd: rangeEnd,
                            onSelect: select(day:)
                        )
                    }

                    if visibleMonths < maxMonths {
                        Button {
                            HayameHaptics.light()
                            visibleMonths = min(maxMonths, visibleMonths + 2)
                        } label: {
                            HostChipLabel(title: "Show more months", systemImage: "chevron.down")
                        }
                        .buttonStyle(HayamePressableStyle(scale: 0.95))
                    }
                }

                Rectangle()
                    .fill(HayameTheme.cardStroke)
                    .frame(height: 1)

                VStack(alignment: .leading, spacing: 12) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(selectionLabel)
                            .font(.hayame(size: 14, weight: .bold))
                            .foregroundStyle(rangeStart == nil ? HayameTheme.mutedText : HayameTheme.brandNavy)
                            .contentTransition(.opacity)
                            .fixedSize(horizontal: false, vertical: true)
                        Spacer(minLength: 8)
                        if rangeStart != nil {
                            Button {
                                HayameHaptics.light()
                                rangeStart = nil
                                rangeEnd = nil
                            } label: {
                                Text("Clear")
                                    .font(.hayame(size: 13, weight: .bold))
                                    .foregroundStyle(HayameTheme.brandBlue)
                            }
                            .buttonStyle(.plain)
                            .transition(.opacity)
                        }
                    }

                    HStack(spacing: 8) {
                        HostModeChip(title: "Block", systemImage: "nosign", isSelected: !markAvailable) {
                            HayameHaptics.select()
                            markAvailable = false
                        }
                        HostModeChip(title: "Open up", systemImage: "checkmark.circle", isSelected: markAvailable) {
                            HayameHaptics.select()
                            markAvailable = true
                        }
                    }

                    HostPrimaryButton(
                        title: markAvailable ? "Open these days" : "Block these days",
                        systemImage: markAvailable ? "lock.open" : "lock",
                        isLoading: isSaving,
                        isDisabled: rangeStart == nil
                    ) {
                        Task { await saveRange() }
                    }
                }
            }
        }
    }

    private var weeklyCard: some View {
        ListingEditorSectionCard {
            VStack(alignment: .leading, spacing: 14) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Weekly days off")
                        .font(.hayame(size: 18, weight: .bold))
                        .foregroundStyle(HayameTheme.brandNavy)
                    Text("Blocks the chosen weekdays for the next \(recurringHorizonDays) days, for example every Sunday.")
                        .font(.hayame(size: 13, weight: .medium))
                        .foregroundStyle(HayameTheme.mutedText)
                        .fixedSize(horizontal: false, vertical: true)
                }

                HStack(spacing: 6) {
                    ForEach(weekdays, id: \.key) { day in
                        let selected = repeatDays.contains(day.key)
                        Button {
                            HayameHaptics.select()
                            if selected {
                                repeatDays.remove(day.key)
                            } else {
                                repeatDays.insert(day.key)
                            }
                        } label: {
                            Text(day.label)
                                .font(.hayame(size: 12, weight: .bold))
                                .foregroundStyle(selected ? .white : HayameTheme.brandNavy)
                                .frame(maxWidth: .infinity)
                                .frame(height: 38)
                                .background(
                                    selected ? HayameTheme.brandBlue : HayameTheme.fieldBackground,
                                    in: RoundedRectangle(cornerRadius: 12, style: .continuous)
                                )
                        }
                        .buttonStyle(HayamePressableStyle(scale: 0.94, haptic: false))
                    }
                }
                .animation(HayameMotion.snappy, value: repeatDays)

                HostSecondaryButton(
                    title: "Save weekly days off",
                    systemImage: "calendar.badge.minus",
                    isDisabled: isSaving || repeatDays.isEmpty
                ) {
                    Task { await saveRecurring() }
                }
            }
        }
    }

    // MARK: Actions

    private func select(day: Date) {
        let normalized = bookingDay(day)
        guard normalized >= today else { return }
        HayameHaptics.select()
        errorMessage = nil
        message = nil
        if let start = rangeStart, rangeEnd == nil {
            if normalized < start {
                rangeStart = normalized
            } else {
                rangeEnd = normalized
            }
        } else {
            rangeStart = normalized
            rangeEnd = nil
        }
    }

    @MainActor
    private func loadCalendar() async {
        guard !isLoadingCalendar else { return }
        isLoadingCalendar = true
        defer { isLoadingCalendar = false }

        let end = bookingAddingDays(maxMonths * 31, to: today)
        if let snapshot = await appState.checkAvailability(carID: carID, start: today, end: end) {
            unavailableDays = bookingDateSet(from: snapshot.blockedDates)
        }
    }

    @MainActor
    private func saveRange() async {
        guard !isSaving, let start = rangeStart else { return }
        let end = rangeEnd ?? start
        let count = selectedDayCount
        isSaving = true
        errorMessage = nil
        message = nil
        defer { isSaving = false }

        do {
            // The server treats the end date as exclusive, so the last tapped
            // day is pushed one day out to include it.
            try await appState.saveAvailabilityWindow(
                carID: carID,
                startDate: AppState.dateOnlyFormatter.string(from: start),
                endDate: AppState.dateOnlyFormatter.string(from: bookingAddingDays(1, to: end)),
                available: markAvailable
            )
            message = markAvailable
                ? "\(count) day\(count == 1 ? "" : "s") opened for bookings."
                : "\(count) day\(count == 1 ? "" : "s") blocked."
            rangeStart = nil
            rangeEnd = nil
            HayameHaptics.success()
            await loadCalendar()
        } catch {
            errorMessage = AppState.userFacingMessage(error, fallback: "Something went wrong. Please try again.")
        }
    }

    @MainActor
    private func saveRecurring() async {
        guard !isSaving, !repeatDays.isEmpty else { return }
        isSaving = true
        errorMessage = nil
        message = nil
        defer { isSaving = false }

        do {
            try await appState.saveRecurringAvailabilityBlocks(
                carID: carID,
                startDate: AppState.dateOnlyFormatter.string(from: today),
                endDate: AppState.dateOnlyFormatter.string(from: bookingAddingDays(recurringHorizonDays, to: today)),
                repeatDays: Array(repeatDays)
            )
            let names = weekdays.filter { repeatDays.contains($0.key) }.map(\.label).joined(separator: ", ")
            message = "Blocked every \(names) for the next \(recurringHorizonDays) days."
            HayameHaptics.success()
            await loadCalendar()
        } catch {
            errorMessage = AppState.userFacingMessage(error, fallback: "Something went wrong. Please try again.")
        }
    }
}

private struct HostAvailabilityStat: View {
    let value: String
    let label: String
    let hint: String
    let tint: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(value)
                .font(.hayame(size: 24, weight: .bold))
                .foregroundStyle(tint)
                .contentTransition(.numericText())
            Text(label)
                .font(.hayame(size: 12, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)
            Text(hint)
                .font(.hayame(size: 11, weight: .medium))
                .foregroundStyle(HayameTheme.mutedText)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(HayameTheme.cardBackground, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(HayameTheme.cardStroke, lineWidth: 1))
    }
}

/// Two-way choice under the calendar: block the picked days or open them up.
private struct HostModeChip: View {
    let title: String
    let systemImage: String
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: systemImage)
                    .font(.hayame(size: 12, weight: .bold))
                Text(title)
                    .font(.hayame(size: 13, weight: .bold))
            }
            .foregroundStyle(isSelected ? .white : HayameTheme.brandNavy)
            .frame(maxWidth: .infinity)
            .frame(height: 40)
            .background(
                isSelected ? HayameTheme.brandNavy : HayameTheme.fieldBackground,
                in: RoundedRectangle(cornerRadius: 12, style: .continuous)
            )
        }
        .buttonStyle(HayamePressableStyle(scale: 0.96, haptic: false))
    }
}

private struct HostCalendarMonth: Identifiable {
    let id: String
    let title: String
    let days: [Date?]
}

private func hostCalendarMonths(from earliestDate: Date, count: Int) -> [HostCalendarMonth] {
    let calendar = Calendar.current
    let monthFormatter = DateFormatter()
    monthFormatter.dateFormat = "LLLL yyyy"

    guard let firstMonth = calendar.dateInterval(of: .month, for: bookingDay(earliestDate))?.start else {
        return []
    }

    return (0..<count).compactMap { offset in
        guard
            let monthStart = calendar.date(byAdding: .month, value: offset, to: firstMonth),
            let monthRange = calendar.range(of: .day, in: .month, for: monthStart)
        else {
            return nil
        }

        let firstWeekday = calendar.component(.weekday, from: monthStart)
        let placeholders = Array(repeating: Optional<Date>.none, count: max(0, firstWeekday - 1))
        let dates = monthRange.compactMap { day -> Date? in
            calendar.date(byAdding: .day, value: day - 1, to: monthStart).map(bookingDay)
        }

        return HostCalendarMonth(
            id: monthFormatter.string(from: monthStart),
            title: monthFormatter.string(from: monthStart),
            days: placeholders + dates
        )
    }
}

/// One month of the host calendar. Unavailable days are shaded amber, the
/// picked range is blue, today has a thin ring.
private struct HostAvailabilityMonthView: View {
    let month: HostCalendarMonth
    let today: Date
    let unavailableDays: Set<Date>
    let rangeStart: Date?
    let rangeEnd: Date?
    let onSelect: (Date) -> Void

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 6), count: 7)
    private let weekdayLabels = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(month.title)
                .font(.hayame(size: 15, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)

            LazyVGrid(columns: columns, spacing: 6) {
                ForEach(weekdayLabels, id: \.self) { label in
                    Text(label)
                        .font(.hayame(size: 11, weight: .bold))
                        .foregroundStyle(HayameTheme.mutedText)
                        .frame(maxWidth: .infinity)
                }

                ForEach(Array(month.days.enumerated()), id: \.offset) { _, day in
                    if let day {
                        dayCell(day)
                    } else {
                        Color.clear.frame(height: 40)
                    }
                }
            }
        }
    }

    private func dayCell(_ day: Date) -> some View {
        let calendar = Calendar.current
        let isPast = day < today
        let isToday = calendar.isDate(day, inSameDayAs: today)
        let isUnavailable = unavailableDays.contains(day)
        let isStart = rangeStart.map { calendar.isDate($0, inSameDayAs: day) } ?? false
        let isEnd = rangeEnd.map { calendar.isDate($0, inSameDayAs: day) } ?? false
        let isEndpoint = isStart || isEnd
        let inRange: Bool = {
            guard let start = rangeStart else { return false }
            let end = rangeEnd ?? start
            return day >= start && day <= end
        }()

        return Button {
            onSelect(day)
        } label: {
            Text("\(calendar.component(.day, from: day))")
                .font(.hayame(size: 14, weight: isToday || isEndpoint ? .bold : .semibold))
                .foregroundStyle(textColor(isPast: isPast, isEndpoint: isEndpoint, isUnavailable: isUnavailable))
                .frame(maxWidth: .infinity)
                .frame(height: 40)
                .background(
                    background(isEndpoint: isEndpoint, inRange: inRange, isUnavailable: isUnavailable, isPast: isPast),
                    in: RoundedRectangle(cornerRadius: 12, style: .continuous)
                )
                .overlay {
                    if isToday && !isEndpoint {
                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .strokeBorder(HayameTheme.brandBlue, lineWidth: 1.5)
                    }
                }
                .contentShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(isPast)
        .accessibilityLabel(accessibilityLabel(for: day, isUnavailable: isUnavailable))
    }

    private func accessibilityLabel(for day: Date, isUnavailable: Bool) -> String {
        let formatter = DateFormatter()
        formatter.dateFormat = "EEEE d MMMM"
        return formatter.string(from: day) + (isUnavailable ? ", unavailable" : "")
    }

    private func textColor(isPast: Bool, isEndpoint: Bool, isUnavailable: Bool) -> Color {
        if isEndpoint { return .white }
        if isPast { return HayameTheme.mutedText.opacity(0.45) }
        if isUnavailable { return HayameTheme.warning }
        return HayameTheme.brandNavy
    }

    private func background(isEndpoint: Bool, inRange: Bool, isUnavailable: Bool, isPast: Bool) -> Color {
        if isEndpoint { return HayameTheme.brandBlue }
        if inRange { return HayameTheme.brandBlue.opacity(0.14) }
        if isUnavailable && !isPast { return HayameTheme.warning.opacity(0.14) }
        return .clear
    }
}

private struct CancellationPolicyViewWrapper: View {
    var body: some View {
        CancellationPolicyScreen()
    }
}

// MARK: - Host big-screen helpers

private extension View {
    /// On a wide screen, caps the view at `maxWidth` and lines it up with
    /// `alignment` (see `hayameReadableWidth`). On the phone both frames are
    /// empty, so the compact layout is exactly what it was.
    func hostWideColumn(_ isWide: Bool, maxWidth: CGFloat = 720, alignment: Alignment = .center) -> some View {
        frame(maxWidth: isWide ? maxWidth : nil, alignment: .topLeading)
            .frame(maxWidth: isWide ? .infinity : nil, alignment: alignment)
    }

    /// Card background for a row that stands on its own in a wide grid, where
    /// the phone list separates rows with thin lines instead.
    func hostGridCard() -> some View {
        frame(maxWidth: .infinity, alignment: .leading)
            .background(HayameTheme.cardBackground)
            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(HayameTheme.cardStroke, lineWidth: 1))
            .shadow(color: HayameTheme.cardShadow, radius: 10, x: 0, y: 4)
    }
}

// MARK: - Host design pieces
//
// Shared by the host tool screens (photos, availability, listing editor) so
// they read like the booking flow: flat buttons, 16pt continuous corners,
// Manrope type and a custom header instead of the system bar.

/// Header for the host tool screens pushed from "My cars". The system bar is
/// hidden so the title and subtitle use the app's type; swipe-back still works.
private struct HostToolHeader: View {
    let title: String
    let subtitle: String
    var isBusy = false
    var busyText = "Saving"
    let onBack: () -> Void

    @Environment(\.horizontalSizeClass) private var sizeClass

    /// Wide screens: lines up with the page's readable column.
    private var isWide: Bool { sizeClass == .regular }

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Button(action: onBack) {
                Image(systemName: "chevron.left")
                    .font(.hayame(size: 16, weight: .bold))
                    .foregroundStyle(HayameTheme.brandNavy)
                    .frame(width: 40, height: 40)
                    .background(HayameTheme.fieldBackground, in: Circle())
            }
            .buttonStyle(HayamePressableStyle(scale: 0.9))
            .accessibilityLabel("Back")

            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.hayame(size: 24, weight: .bold))
                    .foregroundStyle(HayameTheme.brandNavy)
                Text(subtitle)
                    .font(.hayame(size: 13, weight: .semibold))
                    .foregroundStyle(HayameTheme.mutedText)
                    .lineLimit(1)
                    .contentTransition(.numericText())
            }

            Spacer(minLength: 8)

            if isBusy {
                HayameStatusPill(text: busyText, tone: .info, isLive: true)
                    .transition(.scale.combined(with: .opacity))
            }
        }
        .hostWideColumn(isWide)
        .padding(.horizontal, HayameWide.pagePadding(isWide))
        .padding(.top, 8)
        .padding(.bottom, 10)
        .background(HayameTheme.pageBackground)
        .animation(HayameMotion.snappy, value: isBusy)
    }
}

/// Search field for the host's own listings, in the inbox field's style.
private struct HostSearchField: View {
    let placeholder: String
    @Binding var text: String
    @FocusState private var focused: Bool

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "magnifyingglass")
                .font(.hayame(size: 14, weight: .bold))
                .foregroundStyle(focused ? HayameTheme.brandBlue : HayameTheme.mutedText)
            TextField(placeholder, text: $text)
                .font(.hayame(size: 15, weight: .medium))
                .foregroundStyle(HayameTheme.brandNavy)
                .focused($focused)
                .submitLabel(.search)
                .autocorrectionDisabled()
            if !text.isEmpty {
                Button {
                    HayameHaptics.light()
                    withAnimation(HayameMotion.snappy) { text = "" }
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .font(.hayame(size: 15, weight: .bold))
                        .foregroundStyle(HayameTheme.mutedText)
                }
                .buttonStyle(.plain)
                .transition(.scale.combined(with: .opacity))
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .background(HayameTheme.fieldBackground, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .strokeBorder(focused ? HayameTheme.brandBlue.opacity(0.5) : HayameTheme.cardStroke, lineWidth: 1)
        )
        .animation(HayameMotion.snappy, value: focused)
        .animation(HayameMotion.snappy, value: text.isEmpty)
    }
}

/// Full-width flat blue button.
private struct HostPrimaryButton: View {
    let title: String
    var systemImage: String? = nil
    var isLoading = false
    var isDisabled = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if isLoading {
                    ProgressView()
                        .tint(.white)
                        .controlSize(.small)
                } else if let systemImage {
                    Image(systemName: systemImage)
                        .font(.hayame(size: 14, weight: .bold))
                }
                Text(title)
                    .font(.hayame(size: 16, weight: .semibold))
                    .contentTransition(.opacity)
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity)
            .frame(height: 50)
            .background(HayameTheme.brandBlue, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(HayamePressableStyle(scale: 0.98))
        .disabled(isDisabled || isLoading)
        .opacity(isDisabled ? 0.55 : 1)
    }
}

/// Full-width flat grey button for the secondary action next to a primary one.
private struct HostSecondaryButton: View {
    let title: String
    var systemImage: String? = nil
    var isDisabled = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                if let systemImage {
                    Image(systemName: systemImage)
                        .font(.hayame(size: 14, weight: .bold))
                }
                Text(title)
                    .font(.hayame(size: 15, weight: .bold))
            }
            .foregroundStyle(HayameTheme.brandNavy)
            .frame(maxWidth: .infinity)
            .frame(height: 48)
            .background(HayameTheme.fieldBackground, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        }
        .buttonStyle(HayamePressableStyle(scale: 0.98))
        .disabled(isDisabled)
        .opacity(isDisabled ? 0.55 : 1)
    }
}

/// Label for a small flat chip (used as the content of buttons and pickers).
private struct HostChipLabel: View {
    let title: String
    let systemImage: String
    var tint: Color = HayameTheme.brandNavy
    var background: Color = HayameTheme.fieldBackground

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: systemImage)
                .font(.hayame(size: 12, weight: .semibold))
            Text(title)
                .font(.hayame(size: 12, weight: .bold))
        }
        .foregroundStyle(tint)
        .padding(.horizontal, 12)
        .padding(.vertical, 9)
        .background(background, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
}

/// Flat row that opens another screen: icon chip, title, subtitle, chevron.
private struct HostLinkRow: View {
    let systemImage: String
    let title: String
    var subtitle: String? = nil

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: systemImage)
                .font(.hayame(size: 14, weight: .bold))
                .foregroundStyle(HayameTheme.brandBlue)
                .frame(width: 36, height: 36)
                .background(HayameTheme.brandLight, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.hayame(size: 15, weight: .bold))
                    .foregroundStyle(HayameTheme.brandNavy)
                if let subtitle {
                    Text(subtitle)
                        .font(.hayame(size: 12, weight: .medium))
                        .foregroundStyle(HayameTheme.mutedText)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                }
            }
            Spacer(minLength: 8)
            Image(systemName: "chevron.right")
                .font(.hayame(size: 12, weight: .bold))
                .foregroundStyle(HayameTheme.mutedText.opacity(0.7))
        }
        .padding(12)
        .background(HayameTheme.fieldBackground, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
}

private struct HostTipLine: View {
    let systemImage: String
    let text: String

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: systemImage)
                .font(.hayame(size: 13, weight: .bold))
                .foregroundStyle(HayameTheme.brandBlue)
                .frame(width: 28, height: 28)
                .background(HayameTheme.brandLight, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
            Text(text)
                .font(.hayame(size: 13, weight: .medium))
                .foregroundStyle(HayameTheme.mutedText)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// Thin step progress for the listing editor, one capsule per step.
/// The thin bars under the listing form's title. Bars up to `reachableIndex`
/// can be tapped to jump to that step. The row is 28 points tall, so each bar
/// has a comfortable touch area although it is drawn 4 points high.
private struct HostSegmentedProgress: View {
    let currentIndex: Int
    let count: Int
    var reachableIndex: Int? = nil
    var stepTitle: (Int) -> String = { _ in "" }
    var onSelect: ((Int) -> Void)? = nil

    private func fill(for index: Int) -> Color {
        if index <= currentIndex { return HayameTheme.brandBlue }
        // Done already, but ahead of where the host is now.
        if let reachableIndex, index <= reachableIndex { return HayameTheme.brandBlue.opacity(0.35) }
        return HayameTheme.fieldBackground
    }

    var body: some View {
        HStack(spacing: 6) {
            ForEach(0..<count, id: \.self) { index in
                let reachable = onSelect != nil && index <= (reachableIndex ?? -1)
                Button {
                    onSelect?(index)
                } label: {
                    Capsule()
                        .fill(fill(for: index))
                        .frame(height: 4)
                        .frame(maxWidth: .infinity)
                        .frame(height: 28)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                // Not `.disabled`: that would dim the bar itself.
                .allowsHitTesting(reachable && index != currentIndex)
                .accessibilityLabel("Step \(index + 1) of \(count)\(stepTitle(index).isEmpty ? "" : ", \(stepTitle(index))")")
                .accessibilityAddTraits(index == currentIndex ? .isSelected : [])
            }
        }
        .animation(HayameMotion.gentle, value: currentIndex)
    }
}

// MARK: - Host payouts

/// One payment Hayame made to the host.
private struct HostPaymentRow: View {
    let payment: PayoutPaymentDTO

    private var label: (text: String, tint: Color, icon: String) {
        switch payment.status {
        case "paid": return ("Paid", HayameTheme.success, "checkmark")
        case "processing": return ("Being sent", HayameTheme.brandBlue, "arrow.up.right")
        case "reversed": return ("Returned", HayameTheme.danger, "arrow.uturn.backward")
        default: return ("Did not go through", HayameTheme.danger, "xmark")
        }
    }

    private var dateText: String {
        let raw = payment.paidAt ?? payment.createdAt
        let parser = ISO8601DateFormatter()
        parser.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let plain = ISO8601DateFormatter()
        guard let date = parser.date(from: raw) ?? plain.date(from: raw) else { return "" }
        return date.formatted(.dateTime.day().month(.abbreviated).year())
    }

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: label.icon)
                .font(.hayame(size: 13, weight: .bold))
                .foregroundStyle(label.tint)
                .frame(width: 34, height: 34)
                .background(label.tint.opacity(0.12), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text("\(label.text)\(dateText.isEmpty ? "" : ", \(dateText)")")
                    .font(.hayame(size: 15, weight: .bold))
                    .foregroundStyle(HayameTheme.brandNavy)
                Text("\(payment.providerName) \(payment.accountNumberMasked)")
                    .font(.hayame(size: 12, weight: .medium))
                    .foregroundStyle(HayameTheme.mutedText)
                    .lineLimit(1)
            }
            Spacer()
            Text(HostMoney.format(Int(payment.amount.rounded())))
                .font(.hayame(size: 15, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)
        }
        .padding(.vertical, 12)
        .accessibilityElement(children: .combine)
    }
}

/// The form where a host says where to be paid: mobile money or a bank account.
struct HostPayoutDetailsSheet: View {
    let current: PayoutMethodDTO?

    @EnvironmentObject private var appState: AppState
    @Environment(\.dismiss) private var dismiss
    @Environment(\.horizontalSizeClass) private var sizeClass

    @State private var kind = "mobile_money"
    @State private var providers: PayoutProvidersDTO?
    @State private var providerCode = ""
    @State private var accountNumber = ""
    @State private var accountName = ""
    @State private var isLoadingProviders = false
    @State private var isSaving = false
    @State private var errorMessage: String?
    @State private var savedMessage: String?

    private var options: [PayoutProviderDTO] {
        (kind == "bank" ? providers?.banks : providers?.mobileMoney) ?? []
    }

    private var chosen: PayoutProviderDTO? {
        options.first { $0.code == providerCode }
    }

    private var canSave: Bool {
        !providerCode.isEmpty
            && accountNumber.filter(\.isNumber).count >= 8
            && accountName.trimmingCharacters(in: .whitespacesAndNewlines).count >= 3
            && !isSaving
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    if let savedMessage {
                        confirmation(savedMessage)
                    } else {
                        form
                    }
                }
                // If the sheet opens wide, the form keeps to a readable column.
                .hostWideColumn(sizeClass == .regular, maxWidth: 600)
                .padding(20)
            }
            .background(HayameTheme.pageBackground.ignoresSafeArea())
            .navigationTitle("Payout details")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(savedMessage == nil ? "Cancel" : "Done") { dismiss() }
                        .font(.hayame(size: 15, weight: .semibold))
                        .disabled(isSaving)
                }
            }
        }
        .interactiveDismissDisabled(isSaving)
        .task { await loadProviders() }
        .onAppear {
            #if DEBUG
            // Filled in for how-to captures, so the form shows what a host would type.
            if AppState.isScreenshotMode, current == nil {
                providerCode = "MTN"
                accountNumber = "024 123 4567"
                accountName = "Ama Owusu"
            }
            #endif
            if let current {
                kind = current.method == "bank" ? "bank" : "mobile_money"
                providerCode = current.providerCode
                accountName = current.accountName
            }
        }
    }

    private var form: some View {
        VStack(alignment: .leading, spacing: 20) {
            Text("Choose where Hayame should send your earnings. You can be paid to mobile money or to a bank account in Ghana.")
                .font(.hayame(size: 14, weight: .regular))
                .foregroundStyle(HayameTheme.brandNavy.opacity(0.84))
                .fixedSize(horizontal: false, vertical: true)

            HStack(spacing: 10) {
                kindButton("mobile_money", title: "Mobile money", icon: "iphone")
                kindButton("bank", title: "Bank account", icon: "building.columns.fill")
            }

            VStack(alignment: .leading, spacing: 8) {
                fieldLabel(kind == "bank" ? "Your bank" : "Your network")
                if isLoadingProviders && providers == nil {
                    SkeletonBlock(height: 50, cornerRadius: 14)
                } else {
                    Menu {
                        let recommended = options.filter(\.recommended)
                        let others = options.filter { !$0.recommended }
                        if !recommended.isEmpty {
                            Section("Recommended") {
                                ForEach(recommended) { item in
                                    Button(item.name) { providerCode = item.code }
                                }
                            }
                        }
                        if !others.isEmpty {
                            Section(kind == "bank" ? "All other banks" : "Other networks") {
                                ForEach(others) { item in
                                    Button(item.name) { providerCode = item.code }
                                }
                            }
                        }
                    } label: {
                        HStack {
                            Text(chosen?.name ?? "Choose one")
                                .font(.hayame(size: 15, weight: .semibold))
                                .foregroundStyle(chosen == nil ? HayameTheme.mutedText : HayameTheme.brandNavy)
                                .lineLimit(1)
                            Spacer()
                            Image(systemName: "chevron.up.chevron.down")
                                .font(.hayame(size: 12, weight: .bold))
                                .foregroundStyle(HayameTheme.mutedText)
                        }
                        .padding(.horizontal, 14)
                        .frame(minHeight: 50)
                        .background(HayameTheme.cardBackground, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(HayameTheme.cardStroke, lineWidth: 1))
                    }
                    if let note = chosen?.note {
                        Text(note)
                            .font(.hayame(size: 12, weight: .semibold))
                            .foregroundStyle(HayameTheme.success)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }

            VStack(alignment: .leading, spacing: 8) {
                fieldLabel(kind == "bank" ? "Account number" : "Mobile money number")
                TextField(kind == "bank" ? "Digits only" : "024 123 4567", text: $accountNumber)
                    .keyboardType(.numberPad)
                    .textContentType(.none)
                    .autocorrectionDisabled()
                    .modifier(PayoutFieldStyle())
            }

            VStack(alignment: .leading, spacing: 8) {
                fieldLabel("Name on the account")
                TextField("Exactly as your bank or network has it", text: $accountName)
                    .textInputAutocapitalization(.words)
                    .autocorrectionDisabled()
                    .modifier(PayoutFieldStyle())
            }

            if let errorMessage {
                Text(errorMessage)
                    .font(.hayame(size: 13, weight: .semibold))
                    .foregroundStyle(HayameTheme.danger)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isStaticText)
            }

            Button {
                Task { await save() }
            } label: {
                HStack(spacing: 8) {
                    if isSaving { ProgressView().tint(.white) }
                    Text(isSaving ? "Saving" : "Save payout details")
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(PrimaryPillButtonStyle())
            .disabled(!canSave)
            .opacity(canSave ? 1 : 0.55)

            Text("We email you every time these details change. Hayame staff will never ask for your PIN or password.")
                .font(.hayame(size: 12, weight: .medium))
                .foregroundStyle(HayameTheme.mutedText)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func confirmation(_ message: String) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Image(systemName: "checkmark")
                .font(.hayame(size: 22, weight: .bold))
                .foregroundStyle(HayameTheme.success)
                .frame(width: 56, height: 56)
                .background(HayameTheme.success.opacity(0.14), in: Circle())
                .accessibilityHidden(true)
            Text("Payout details saved")
                .font(.hayame(size: 24, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)
            Text(message)
                .font(.hayame(size: 15, weight: .regular))
                .foregroundStyle(HayameTheme.brandNavy.opacity(0.84))
                .fixedSize(horizontal: false, vertical: true)
            Button {
                dismiss()
            } label: {
                Text("Done").frame(maxWidth: .infinity)
            }
            .buttonStyle(PrimaryPillButtonStyle())
        }
    }

    private func kindButton(_ value: String, title: String, icon: String) -> some View {
        let selected = kind == value
        return Button {
            guard kind != value else { return }
            HayameHaptics.light()
            kind = value
            providerCode = ""
            errorMessage = nil
        } label: {
            HStack(spacing: 8) {
                Image(systemName: icon).font(.hayame(size: 14, weight: .bold))
                Text(title).font(.hayame(size: 14, weight: .bold))
            }
            .foregroundStyle(selected ? HayameTheme.brandBlue : HayameTheme.mutedText)
            .frame(maxWidth: .infinity, minHeight: 50)
            .background(selected ? HayameTheme.brandBlue.opacity(0.12) : HayameTheme.cardBackground, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(selected ? HayameTheme.brandBlue : HayameTheme.cardStroke, lineWidth: selected ? 1.5 : 1))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private func fieldLabel(_ text: String) -> some View {
        Text(text)
            .font(.hayame(size: 13, weight: .bold))
            .foregroundStyle(HayameTheme.brandNavy)
    }

    private func loadProviders() async {
        guard providers == nil else { return }
        isLoadingProviders = true
        defer { isLoadingProviders = false }
        do {
            providers = try await appState.loadPayoutProviders()
        } catch {
            errorMessage = (error as? APIError)?.message ?? "We couldn't load the list of banks. Check your connection and try again."
        }
    }

    private func save() async {
        errorMessage = nil
        isSaving = true
        defer { isSaving = false }
        do {
            let message = try await appState.savePayoutMethod(
                method: kind,
                providerCode: providerCode,
                accountNumber: accountNumber,
                accountName: accountName.trimmingCharacters(in: .whitespacesAndNewlines)
            )
            HayameHaptics.success()
            withAnimation(HayameMotion.gentle) { savedMessage = message }
        } catch {
            HayameHaptics.error()
            errorMessage = (error as? APIError)?.message ?? "We couldn't save your payout details. Please try again."
        }
    }
}

private struct PayoutFieldStyle: ViewModifier {
    func body(content: Content) -> some View {
        content
            .font(.hayame(size: 15, weight: .semibold))
            .foregroundStyle(HayameTheme.brandNavy)
            .padding(.horizontal, 14)
            .frame(minHeight: 50)
            .background(HayameTheme.cardBackground, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(HayameTheme.cardStroke, lineWidth: 1))
    }
}
