import CoreLocation
import GoogleMaps
import MapKit
import SwiftUI

// Where a car is kept, on a map: Google Maps when the build has a key
// (Config/Maps.xcconfig), Apple Maps otherwise. Place search and addresses
// use Apple's own lookups either way (free, no key).
//
// Two versions of the same place exist, and the server decides who gets which
// (GET /api/cars/[id]/location):
//   - the PIN: the exact spot the host marked. Only the car's host and
//     Hayame's team ever receive it.
//   - the AREA: a circle that contains the car, with its centre moved away
//     from the pin. This is all a renter's phone ever receives.

/// Which map the app draws with. Set once at launch.
enum CarMaps {
    private(set) static var usesGoogle = false

    static func configure() {
        let raw = Bundle.main.object(forInfoDictionaryKey: "HAYAMEGoogleMapsAPIKey") as? String ?? ""
        let key = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        // An unset build setting can come through as the literal "$(...)".
        guard !key.isEmpty, !key.hasPrefix("$(") else { return }
        usesGoogle = GMSServices.provideAPIKey(key)
    }

    /// The Google zoom level that shows about `meters` across `points` of screen at `latitude`.
    static func zoom(showing meters: Double, across points: Double, at latitude: Double) -> Float {
        let metersPerPointAtZoom0 = 156_543.03392 * cos(latitude * .pi / 180)
        let zoom = log2(metersPerPointAtZoom0 * max(points, 1) / max(meters, 1))
        return Float(min(max(zoom, 3), 20))
    }
}

enum CarLocationGeo {
    /// Ghana, with a little room at the borders (the same box the server checks).
    static func isInsideGhana(_ coordinate: CLLocationCoordinate2D) -> Bool {
        (4.5...11.4).contains(coordinate.latitude) && (-3.5...1.4).contains(coordinate.longitude)
    }

    static let ghanaRegion = MKCoordinateRegion(
        center: CLLocationCoordinate2D(latitude: 7.95, longitude: -1.03),
        span: MKCoordinateSpan(latitudeDelta: 7.2, longitudeDelta: 5.2)
    )

    /// Accra, for a host who has not picked a city yet.
    static let accra = CLLocationCoordinate2D(latitude: 5.6037, longitude: -0.1870)

    static func region(around coordinate: CLLocationCoordinate2D, meters: CLLocationDistance) -> MKCoordinateRegion {
        MKCoordinateRegion(center: coordinate, latitudinalMeters: meters, longitudinalMeters: meters)
    }

    /// A short, readable address for a spot, such as "Mensah Close, East Legon, Accra".
    static func label(for placemark: CLPlacemark) -> String? {
        var parts: [String] = []
        for part in [placemark.name, placemark.thoroughfare, placemark.subLocality, placemark.locality] {
            guard let part = part?.trimmingCharacters(in: .whitespacesAndNewlines), !part.isEmpty else { continue }
            // A placemark's name is often a plus code or the street again.
            if part.contains("+") { continue }
            if parts.contains(where: { $0.localizedCaseInsensitiveContains(part) || part.localizedCaseInsensitiveContains($0) }) { continue }
            parts.append(part)
        }
        let text = parts.prefix(3).joined(separator: ", ")
        return text.isEmpty ? nil : String(text.prefix(200))
    }
}

// MARK: - Renter: the general area

/// "General area" on a car's page: a circle the car is somewhere inside.
/// Shown only when the host has marked the car's spot.
struct CarAreaSection: View {
    let area: CarAreaDTO
    let placeName: String?

    private var center: CLLocationCoordinate2D {
        CLLocationCoordinate2D(latitude: area.lat, longitude: area.lng)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("General area")
                .font(.hayame(size: 20, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)

            areaMap
            .id(area)
            .frame(height: 220)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .stroke(HayameTheme.cardStroke, lineWidth: 1)
            )
            .accessibilityElement()
            .accessibilityLabel("Map of the general area\(placeName.map { " in \($0)" } ?? "") where this car is kept")

            Text(caption)
                .font(.hayame(size: 13, weight: .medium))
                .foregroundStyle(HayameTheme.mutedText)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder
    private var areaMap: some View {
        if CarMaps.usesGoogle {
            GoogleAreaMap(center: center, radiusMeters: area.radiusMeters, height: 220)
        } else {
            Map(
                initialPosition: .region(CarLocationGeo.region(around: center, meters: area.radiusMeters * 2.7)),
                interactionModes: []
            ) {
                MapCircle(center: center, radius: area.radiusMeters)
                    .foregroundStyle(HayameTheme.brandBlue.opacity(0.18))
                    .stroke(HayameTheme.brandBlue, lineWidth: 2)
            }
            .mapStyle(.standard(pointsOfInterest: .excludingAll))
        }
    }

    private var caption: String {
        let place = placeName.map { ", in \($0)" } ?? ""
        return "The car is kept somewhere inside the circle\(place). For the host’s security the exact spot is not shown. You and the host agree the pick-up point in the Hayame chat once you have booked."
    }
}

// MARK: - Host: the field in the listing form

/// "Where the car is kept" in the listing form: a small map of the pin, or a
/// button to mark it.
struct CarPinField: View {
    let pin: CarPinDTO?
    let isLoading: Bool
    let error: String?
    let onEdit: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Where the car is kept")
                .font(.hayame(size: 14, weight: .bold))
                .foregroundStyle(HayameTheme.brandNavy)
            Text("Mark the exact spot. Only Hayame’s team sees it. Renters see a general area on the map, never the pin.")
                .font(.hayame(size: 12, weight: .medium))
                .foregroundStyle(HayameTheme.mutedText)
                .fixedSize(horizontal: false, vertical: true)

            if isLoading {
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(HayameTheme.fieldBackground)
                    .frame(height: 150)
                    .overlay(ProgressView())
            } else if let pin {
                Button(action: onEdit) {
                    VStack(alignment: .leading, spacing: 0) {
                        pinPreview(pin)
                        HStack(spacing: 10) {
                            Image(systemName: "mappin.and.ellipse")
                                .foregroundStyle(HayameTheme.brandBlue)
                            Text(pin.label ?? "Pin set")
                                .font(.hayame(size: 13, weight: .semibold))
                                .foregroundStyle(HayameTheme.brandNavy)
                                .lineLimit(2)
                                .multilineTextAlignment(.leading)
                            Spacer(minLength: 8)
                            Text("Move")
                                .font(.hayame(size: 13, weight: .bold))
                                .foregroundStyle(HayameTheme.brandBlue)
                        }
                        .padding(12)
                    }
                    .background(HayameTheme.fieldBackground, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .stroke(HayameTheme.cardStroke, lineWidth: 1)
                    )
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Car location: \(pin.label ?? "pin set"). Move the pin")
            } else {
                Button(action: onEdit) {
                    HStack(spacing: 10) {
                        Image(systemName: "mappin.and.ellipse")
                            .font(.system(size: 18, weight: .semibold))
                        Text("Mark the spot on the map")
                            .font(.hayame(size: 15, weight: .semibold))
                    }
                    .foregroundStyle(HayameTheme.brandBlue)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 22)
                    .background(HayameTheme.brandBlue.opacity(0.06), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .strokeBorder(
                                error == nil ? HayameTheme.brandBlue.opacity(0.35) : HayameTheme.danger,
                                style: StrokeStyle(lineWidth: 1.2, dash: [6, 4])
                            )
                    )
                }
                .buttonStyle(.plain)
            }

            if let error {
                Text(error)
                    .font(.hayame(size: 12, weight: .semibold))
                    .foregroundStyle(HayameTheme.danger)
            }
        }
    }

    @ViewBuilder
    private func pinPreview(_ pin: CarPinDTO) -> some View {
        let coordinate = CLLocationCoordinate2D(latitude: pin.lat, longitude: pin.lng)
        Group {
            if CarMaps.usesGoogle {
                GooglePinPreviewMap(coordinate: coordinate, height: 150)
            } else {
                Map(
                    initialPosition: .region(CarLocationGeo.region(around: coordinate, meters: 700)),
                    interactionModes: []
                ) {
                    Marker("", systemImage: "car.fill", coordinate: coordinate)
                        .tint(HayameTheme.brandBlue)
                }
                .mapStyle(.standard(pointsOfInterest: .excludingAll))
            }
        }
        .id(pin)
        .frame(height: 150)
        .allowsHitTesting(false)
    }
}

// MARK: - Host: marking the spot

/// Full-screen map for marking where the car is kept. The pin stays in the
/// middle and the map moves under it; search, "my location" and satellite
/// view help find the exact gate.
struct CarPinPickerSheet: View {
    let initialPin: CarPinDTO?
    /// Where to start when there is no pin yet, such as "East Legon, Greater Accra Region".
    let placeHint: String
    let onSet: (CarPinDTO) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var locator = OneShotLocator()

    @State private var position: MapCameraPosition = .region(CarLocationGeo.region(around: CarLocationGeo.accra, meters: 4000))
    @State private var center = CarLocationGeo.accra
    @State private var label: String?
    @State private var isDescribing = false
    @State private var isMoving = false
    @State private var satellite = false
    @State private var query = ""
    @State private var results: [MKMapItem] = []
    @State private var isSearching = false
    @State private var notice: String?
    @State private var isLocating = false
    @State private var describeTask: Task<Void, Never>?
    @State private var didStart = false
    /// Google map only: where to move the camera next.
    @State private var googleMove: MapMoveRequest?
    @FocusState private var searchFocused: Bool

    private var insideGhana: Bool { CarLocationGeo.isInsideGhana(center) }

    var body: some View {
        VStack(spacing: 0) {
            header
            ZStack(alignment: .top) {
                map
                if searchFocused || !results.isEmpty {
                    searchResults
                }
            }
            bottomPanel
        }
        .background(HayameTheme.cardBackground)
        .task { await start() }
    }

    // MARK: Parts

    private var header: some View {
        VStack(spacing: 12) {
            HStack {
                Button("Cancel") { dismiss() }
                    .font(.hayame(size: 15, weight: .semibold))
                    .foregroundStyle(HayameTheme.brandBlue)
                Spacer()
                Text("Where the car is kept")
                    .font(.hayame(size: 16, weight: .bold))
                    .foregroundStyle(HayameTheme.brandNavy)
                Spacer()
                // Balances "Cancel" so the title stays centred.
                Text("Cancel")
                    .font(.hayame(size: 15, weight: .semibold))
                    .hidden()
            }

            HStack(spacing: 10) {
                Image(systemName: "magnifyingglass")
                    .foregroundStyle(HayameTheme.mutedText)
                TextField("Search for a place, such as Adenta Housing Down", text: $query)
                    .font(.hayame(size: 14, weight: .medium))
                    .textInputAutocapitalization(.words)
                    .autocorrectionDisabled()
                    .submitLabel(.search)
                    .focused($searchFocused)
                    .onSubmit { Task { await search() } }
                if isSearching {
                    ProgressView().controlSize(.small)
                } else if !query.isEmpty {
                    Button {
                        query = ""
                        results = []
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundStyle(HayameTheme.mutedText)
                    }
                    .accessibilityLabel("Clear search")
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .background(HayameTheme.fieldBackground, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .padding(.horizontal, 16)
        .padding(.top, 16)
        .padding(.bottom, 12)
    }

    private var map: some View {
        baseMap
            .overlay { centrePin.allowsHitTesting(false) }
            .overlay(alignment: .bottomTrailing) { mapButtons }
            .simultaneousGesture(TapGesture().onEnded { searchFocused = false })
    }

    @ViewBuilder
    private var baseMap: some View {
        if CarMaps.usesGoogle {
            GooglePickerMap(
                moveRequest: googleMove,
                satellite: satellite,
                onMoveStart: {
                    if !isMoving { isMoving = true }
                },
                onIdle: { target in
                    isMoving = false
                    center = target
                    describe(target)
                }
            )
        } else {
            Map(position: $position, interactionModes: [.pan, .zoom])
                .mapStyle(satellite ? .hybrid(elevation: .flat) : .standard)
                .onMapCameraChange(frequency: .continuous) { _ in
                    if !isMoving { isMoving = true }
                }
                .onMapCameraChange(frequency: .onEnd) { context in
                    isMoving = false
                    center = context.region.center
                    describe(center)
                }
        }
    }

    /// The pin's tip marks the middle of the map.
    private var centrePin: some View {
        ZStack {
            Ellipse()
                .fill(Color.black.opacity(0.22))
                .frame(width: isMoving ? 10 : 14, height: isMoving ? 4 : 6)
            VStack(spacing: 0) {
                Circle()
                    .fill(HayameTheme.brandBlue)
                    .frame(width: 30, height: 30)
                    .overlay(
                        Image(systemName: "car.fill")
                            .font(.system(size: 13, weight: .bold))
                            .foregroundStyle(.white)
                    )
                    .overlay(Circle().stroke(.white, lineWidth: 2.5))
                Rectangle()
                    .fill(HayameTheme.brandBlue)
                    .frame(width: 3, height: 16)
            }
            // Lifts the tip (not the middle) onto the centre, and a little more while moving.
            .offset(y: -23 - (isMoving ? 8 : 0))
        }
        .animation(HayameMotion.snappy, value: isMoving)
    }

    private var mapButtons: some View {
        VStack(spacing: 10) {
            mapButton(
                systemImage: satellite ? "map" : "globe.europe.africa.fill",
                label: satellite ? "Show the map" : "Show satellite view"
            ) {
                satellite.toggle()
            }
            mapButton(systemImage: "location.fill", label: "Use my location", busy: isLocating) {
                Task { await useMyLocation() }
            }
        }
        .padding(14)
    }

    private func mapButton(systemImage: String, label: String, busy: Bool = false, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            ZStack {
                if busy {
                    ProgressView().controlSize(.small)
                } else {
                    Image(systemName: systemImage)
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(HayameTheme.brandBlue)
                }
            }
            .frame(width: 46, height: 46)
            .background(HayameTheme.cardBackground, in: Circle())
            .overlay(Circle().stroke(HayameTheme.cardStroke, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .disabled(busy)
        .accessibilityLabel(label)
    }

    private var searchResults: some View {
        VStack(alignment: .leading, spacing: 0) {
            if results.isEmpty {
                Text(isSearching ? "Searching…" : "Type a place and press search.")
                    .font(.hayame(size: 13, weight: .medium))
                    .foregroundStyle(HayameTheme.mutedText)
                    .padding(14)
            }
            ForEach(Array(results.enumerated()), id: \.offset) { index, item in
                Button {
                    choose(item)
                } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.name ?? "Place")
                            .font(.hayame(size: 14, weight: .semibold))
                            .foregroundStyle(HayameTheme.brandNavy)
                        if let detail = CarLocationGeo.label(for: item.placemark), detail != item.name {
                            Text(detail)
                                .font(.hayame(size: 12, weight: .medium))
                                .foregroundStyle(HayameTheme.mutedText)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 11)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                if index < results.count - 1 {
                    Rectangle().fill(HayameTheme.cardStroke).frame(height: 1).padding(.leading, 14)
                }
            }
        }
        .background(HayameTheme.cardBackground, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(HayameTheme.cardStroke, lineWidth: 1))
        .padding(.horizontal, 16)
        .padding(.top, 8)
    }

    private var bottomPanel: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: "mappin.and.ellipse")
                    .foregroundStyle(insideGhana ? HayameTheme.brandBlue : HayameTheme.danger)
                    .padding(.top, 1)
                Text(placeText)
                    .font(.hayame(size: 14, weight: .semibold))
                    .foregroundStyle(insideGhana ? HayameTheme.brandNavy : HayameTheme.danger)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Text(notice ?? "Move the map until the pin sits on the spot where the car is parked. Renters only ever see a general area.")
                .font(.hayame(size: 12, weight: .medium))
                .foregroundStyle(notice == nil ? HayameTheme.mutedText : HayameTheme.danger)
                .fixedSize(horizontal: false, vertical: true)
            Button("Set location") {
                onSet(CarPinDTO(
                    lat: (center.latitude * 1_000_000).rounded() / 1_000_000,
                    lng: (center.longitude * 1_000_000).rounded() / 1_000_000,
                    label: label
                ))
                dismiss()
            }
            .buttonStyle(PrimaryPillButtonStyle())
            .disabled(!insideGhana || isMoving)
            .opacity(!insideGhana || isMoving ? 0.5 : 1)
        }
        .padding(16)
        .background(HayameTheme.cardBackground)
        .overlay(alignment: .top) {
            Rectangle().fill(HayameTheme.cardStroke).frame(height: 1)
        }
    }

    private var placeText: String {
        if !insideGhana { return "The car's location must be in Ghana." }
        if isMoving { return "Moving the pin…" }
        if let label { return label }
        if isDescribing { return "Finding the address…" }
        return String(format: "%.5f, %.5f", center.latitude, center.longitude)
    }

    // MARK: Actions

    private func start() async {
        guard !didStart else { return }
        didStart = true
        if let initialPin {
            let coordinate = CLLocationCoordinate2D(latitude: initialPin.lat, longitude: initialPin.lng)
            move(to: coordinate, meters: 600)
            label = initialPin.label
            return
        }
        let hint = placeHint.trimmingCharacters(in: .whitespacesAndNewlines)
        if !hint.isEmpty,
           let found = try? await CLGeocoder().geocodeAddressString("\(hint), Ghana").first?.location?.coordinate,
           CarLocationGeo.isInsideGhana(found) {
            move(to: found, meters: 4000)
        } else {
            move(to: CarLocationGeo.accra, meters: 6000)
        }
    }

    private func move(to coordinate: CLLocationCoordinate2D, meters: CLLocationDistance) {
        center = coordinate
        googleMove = MapMoveRequest(coordinate: coordinate, meters: meters)
        withAnimation(.easeInOut(duration: 0.45)) {
            position = .region(CarLocationGeo.region(around: coordinate, meters: meters))
        }
    }

    /// Puts a readable address under the pin. Purely a label: failing changes nothing.
    private func describe(_ coordinate: CLLocationCoordinate2D) {
        describeTask?.cancel()
        label = nil
        guard CarLocationGeo.isInsideGhana(coordinate) else { return }
        isDescribing = true
        describeTask = Task {
            try? await Task.sleep(nanoseconds: 350_000_000)
            guard !Task.isCancelled else { return }
            let location = CLLocation(latitude: coordinate.latitude, longitude: coordinate.longitude)
            let placemark = try? await CLGeocoder().reverseGeocodeLocation(location).first
            guard !Task.isCancelled else { return }
            label = placemark.flatMap(CarLocationGeo.label(for:))
            isDescribing = false
        }
    }

    private func search() async {
        let text = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        isSearching = true
        notice = nil
        defer { isSearching = false }
        let request = MKLocalSearch.Request()
        request.naturalLanguageQuery = text
        request.region = CarLocationGeo.ghanaRegion
        request.resultTypes = [.address, .pointOfInterest]
        let found = (try? await MKLocalSearch(request: request).start().mapItems) ?? []
        results = Array(found.filter { CarLocationGeo.isInsideGhana($0.placemark.coordinate) }.prefix(6))
        if results.isEmpty {
            notice = "No place in Ghana matched “\(text)”. Try a nearby landmark, or move the map yourself."
        }
    }

    private func choose(_ item: MKMapItem) {
        searchFocused = false
        results = []
        query = item.name ?? query
        move(to: item.placemark.coordinate, meters: 500)
    }

    private func useMyLocation() async {
        searchFocused = false
        notice = nil
        isLocating = true
        defer { isLocating = false }
        switch await locator.locate() {
        case .found(let location):
            guard CarLocationGeo.isInsideGhana(location.coordinate) else {
                notice = "You seem to be outside Ghana. Search for the place instead."
                return
            }
            move(to: location.coordinate, meters: 300)
        case .denied:
            notice = "Location access is off for Hayame. Turn it on in Settings, or search for the place instead."
        case .failed:
            notice = "Your location could not be found just now. Search for the place instead."
        }
    }
}

// MARK: - Google map views

struct MapMoveRequest: Equatable {
    let id = UUID()
    let coordinate: CLLocationCoordinate2D
    let meters: CLLocationDistance

    static func == (lhs: MapMoveRequest, rhs: MapMoveRequest) -> Bool { lhs.id == rhs.id }
}

private extension Color {
    var uiColor: UIColor { UIColor(self) }
}

/// A still Google map of the general area: the circle, no gestures.
private struct GoogleAreaMap: UIViewRepresentable {
    let center: CLLocationCoordinate2D
    let radiusMeters: Double
    let height: Double

    func makeUIView(context: Context) -> GMSMapView {
        let options = GMSMapViewOptions()
        // The circle's diameter plus a margin fits the card's height.
        options.camera = GMSCameraPosition(
            target: center,
            zoom: CarMaps.zoom(showing: radiusMeters * 2.6, across: height, at: center.latitude)
        )
        let map = GMSMapView(options: options)
        map.settings.setAllGesturesEnabled(false)
        map.isUserInteractionEnabled = false
        let circle = GMSCircle(position: center, radius: radiusMeters)
        circle.fillColor = HayameTheme.brandBlue.uiColor.withAlphaComponent(0.18)
        circle.strokeColor = HayameTheme.brandBlue.uiColor
        circle.strokeWidth = 2
        circle.map = map
        return map
    }

    func updateUIView(_ uiView: GMSMapView, context: Context) {}
}

/// A still Google map of the host's pin, for the listing form.
private struct GooglePinPreviewMap: UIViewRepresentable {
    let coordinate: CLLocationCoordinate2D
    let height: Double

    func makeUIView(context: Context) -> GMSMapView {
        let options = GMSMapViewOptions()
        options.camera = GMSCameraPosition(
            target: coordinate,
            zoom: CarMaps.zoom(showing: 700, across: height, at: coordinate.latitude)
        )
        let map = GMSMapView(options: options)
        map.settings.setAllGesturesEnabled(false)
        map.isUserInteractionEnabled = false
        let marker = GMSMarker(position: coordinate)
        marker.icon = GMSMarker.markerImage(with: HayameTheme.brandBlue.uiColor)
        marker.map = map
        return map
    }

    func updateUIView(_ uiView: GMSMapView, context: Context) {}
}

/// The Google map the host moves under the centre pin.
private struct GooglePickerMap: UIViewRepresentable {
    let moveRequest: MapMoveRequest?
    let satellite: Bool
    let onMoveStart: () -> Void
    let onIdle: (CLLocationCoordinate2D) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(parent: self) }

    func makeUIView(context: Context) -> GMSMapView {
        let start = moveRequest?.coordinate ?? CarLocationGeo.accra
        let options = GMSMapViewOptions()
        options.camera = GMSCameraPosition(
            target: start,
            zoom: CarMaps.zoom(showing: moveRequest?.meters ?? 6000, across: 360, at: start.latitude)
        )
        let map = GMSMapView(options: options)
        map.delegate = context.coordinator
        map.settings.rotateGestures = false
        map.settings.tiltGestures = false
        map.settings.compassButton = false
        map.settings.myLocationButton = false
        map.settings.indoorPicker = false
        map.isIndoorEnabled = false
        context.coordinator.lastRequestID = moveRequest?.id
        return map
    }

    func updateUIView(_ map: GMSMapView, context: Context) {
        context.coordinator.parent = self
        map.mapType = satellite ? .hybrid : .normal
        guard let request = moveRequest, request.id != context.coordinator.lastRequestID else { return }
        context.coordinator.lastRequestID = request.id
        let across = min(map.bounds.width, map.bounds.height)
        let zoom = CarMaps.zoom(
            showing: request.meters,
            across: across > 0 ? across : 360,
            at: request.coordinate.latitude
        )
        map.animate(to: GMSCameraPosition(target: request.coordinate, zoom: zoom))
    }

    final class Coordinator: NSObject, GMSMapViewDelegate {
        var parent: GooglePickerMap
        var lastRequestID: UUID?

        init(parent: GooglePickerMap) {
            self.parent = parent
        }

        func mapView(_ mapView: GMSMapView, willMove gesture: Bool) {
            parent.onMoveStart()
        }

        func mapView(_ mapView: GMSMapView, idleAt position: GMSCameraPosition) {
            parent.onIdle(position.target)
        }
    }
}

// MARK: - One precise position

/// Asks for the phone's position once, as precisely as it can.
@MainActor
final class OneShotLocator: NSObject, ObservableObject, CLLocationManagerDelegate {
    enum Outcome {
        case found(CLLocation)
        case denied
        case failed
    }

    private let manager = CLLocationManager()
    private var continuation: CheckedContinuation<Outcome, Never>?
    private var timeout: Task<Void, Never>?

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
    }

    func locate() async -> Outcome {
        finish(.failed)
        return await withCheckedContinuation { continuation in
            self.continuation = continuation
            timeout = Task { [weak self] in
                try? await Task.sleep(nanoseconds: 15_000_000_000)
                guard !Task.isCancelled else { return }
                self?.finish(.failed)
            }
            switch manager.authorizationStatus {
            case .notDetermined:
                manager.requestWhenInUseAuthorization()
            case .authorizedWhenInUse, .authorizedAlways:
                manager.requestLocation()
            default:
                finish(.denied)
            }
        }
    }

    private func finish(_ outcome: Outcome) {
        timeout?.cancel()
        timeout = nil
        guard let continuation else { return }
        self.continuation = nil
        continuation.resume(returning: outcome)
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        Task { @MainActor in
            guard self.continuation != nil else { return }
            switch status {
            case .authorizedWhenInUse, .authorizedAlways:
                self.manager.requestLocation()
            case .denied, .restricted:
                self.finish(.denied)
            default:
                break
            }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last else { return }
        Task { @MainActor in self.finish(.found(location)) }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        let denied = (error as? CLError)?.code == .denied
        Task { @MainActor in self.finish(denied ? .denied : .failed) }
    }
}
