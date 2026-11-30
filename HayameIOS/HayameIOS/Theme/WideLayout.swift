import SwiftUI

// MARK: - Big screens
//
// The iPhone Duo's inner display reports a regular horizontal size class; its
// outer display (and every other iPhone) reports compact. Everything here keys
// off that size class, never off device type or screen size, so the same code
// is right on whichever display the app is on, and switches the moment the
// phone is opened or closed.
//
// Rules the screens follow:
//   * Wide screens get real layouts (side navigation, two panes, grids), not
//     the phone layout stretched.
//   * Switching layout never throws away state: the same views stay in the
//     tree and only their arrangement changes, so a person who opens the phone
//     half way through a booking carries on where they were.

extension View {
    /// Caps a column at a comfortable reading width and centres it, for forms
    /// and settings that would otherwise stretch edge to edge on a wide screen.
    func hayameReadableWidth(_ maxWidth: CGFloat = 720, alignment: Alignment = .center) -> some View {
        frame(maxWidth: maxWidth, alignment: .topLeading)
            .frame(maxWidth: .infinity, alignment: alignment)
    }
}

extension View {
    /// Keeps `width` up to date with this view's own width, for layouts that
    /// pick columns from the space they actually have.
    func hayameReadsWidth(_ width: Binding<CGFloat>) -> some View {
        background(
            GeometryReader { proxy in
                Color.clear
                    .onAppear { width.wrappedValue = proxy.size.width }
                    .onChange(of: proxy.size.width) { _, newValue in width.wrappedValue = newValue }
            }
        )
    }
}

/// Spacing that grows a little on wide screens, where 16 points of margin looks cramped.
enum HayameWide {
    static func pagePadding(_ isWide: Bool) -> CGFloat { isWide ? 28 : 16 }
    static func sectionSpacing(_ isWide: Bool) -> CGFloat { isWide ? 22 : 16 }
}

/// Cards laid out in as many columns as fit, each at least `minimum` wide.
/// Column count follows the space available, not the device.
struct HayameAdaptiveGrid<Content: View>: View {
    var minimum: CGFloat = 250
    var maximum: CGFloat = 420
    var spacing: CGFloat = 16
    @ViewBuilder let content: () -> Content

    var body: some View {
        LazyVGrid(
            columns: [GridItem(.adaptive(minimum: minimum, maximum: maximum), spacing: spacing, alignment: .top)],
            alignment: .leading,
            spacing: spacing
        ) {
            content()
        }
    }
}

// MARK: - The fold (iPhone Duo)
//
// The Duo's inner display has a fold down its middle. The system reports it to a view as a
// "division" region. Two-pane layouts put their seam on it, so that no photo, card or button
// lies across the crease; everything else reads the fold only to keep clear of it.

/// Where the fold crosses a view, in that view's own coordinates.
struct HayameFold: Equatable {
    /// The strip the fold takes up (it can be zero wide when the phone lies flat).
    var frame: CGRect
    /// Top to bottom (the phone held like a book) or side to side (turned on its side).
    var isVertical: Bool { frame.height >= frame.width }
}

extension GeometryProxy {
    /// The fold, when it crosses this view well inside its edges. Nil on every display without one:
    /// other iPhones, the Duo's outer display, and iOS before 27.1.
    var hayameFold: HayameFold? {
        if let test = HayameFoldTesting.fold(in: self) { return test }
        guard #available(iOS 27.1, *) else { return nil }
        for region in reservedRegions(kind: .division, options: [.includeInactive]) {
            let frame = region.frame
            let fold = HayameFold(frame: frame)
            let inside = fold.isVertical
                ? frame.midX > 120 && frame.midX < size.width - 120
                : frame.midY > 120 && frame.midY < size.height - 120
            if inside { return fold }
        }
        return nil
    }
}

/// A stand-in fold for simulators that have none: launch with `-HAYAME_FAKE_FOLD` (DEBUG only)
/// and the middle of the window is treated as the fold.
enum HayameFoldTesting {
    static let isOn: Bool = {
        #if DEBUG
        return ProcessInfo.processInfo.arguments.contains("-HAYAME_FAKE_FOLD")
        #else
        return false
        #endif
    }()

    static func fold(in proxy: GeometryProxy) -> HayameFold? {
        guard isOn else { return nil }
        let global = proxy.frame(in: .global)
        guard let window = UIApplication.shared.connectedScenes.compactMap({ ($0 as? UIWindowScene)?.keyWindow }).first else { return nil }
        let x = window.bounds.midX - global.minX
        guard x > 120, x < proxy.size.width - 120 else { return nil }
        return HayameFold(frame: CGRect(x: x - 6, y: 0, width: 12, height: proxy.size.height))
    }
}

/// Two panes side by side: a flexible primary pane and a secondary pane. Used
/// for the big-screen layouts (car page and booking panel, conversations and
/// chat, filters and results). Both panes stay in the tree whatever the width;
/// on a narrow screen the caller shows one stacked layout instead.
///
/// On a display with a fold the seam goes on the fold, whatever `split` asks for:
/// one pane on each half, nothing on the crease.
struct HayameTwoPane<Primary: View, Secondary: View>: View {
    enum Split {
        /// The secondary pane is this wide; the primary takes the rest.
        case secondary(CGFloat)
        /// The secondary pane is this wide and sits on the leading side.
        case leading(CGFloat)
        /// Half and half.
        case half
    }

    var split: Split = .secondary(380)
    var spacing: CGFloat = 0
    var showsDivider = true
    @ViewBuilder let primary: () -> Primary
    @ViewBuilder let secondary: () -> Secondary

    var body: some View {
        GeometryReader { proxy in
            let width = proxy.size.width
            HStack(alignment: .top, spacing: 0) {
                if let fold = proxy.hayameFold, fold.isVertical {
                    // The fold decides: leading pane up to it, trailing pane after it.
                    let gap = max(fold.frame.width, showsDivider ? 1 : 0)
                    let leadingWidth = max(0, fold.frame.midX - gap / 2)
                    let trailingWidth = max(0, width - fold.frame.midX - gap / 2)
                    if case .leading = split {
                        secondary().frame(width: leadingWidth)
                        foldSeam(gap)
                        primary().frame(width: trailingWidth)
                    } else {
                        primary().frame(width: leadingWidth)
                        foldSeam(gap)
                        secondary().frame(width: trailingWidth)
                    }
                } else {
                    switch split {
                    case .secondary(let side):
                        primary().frame(width: max(0, width - side - spacing))
                        seam
                        secondary().frame(width: side)
                    case .leading(let side):
                        secondary().frame(width: side)
                        seam
                        primary().frame(width: max(0, width - side - spacing))
                    case .half:
                        primary().frame(width: max(0, (width - spacing) / 2))
                        seam
                        secondary().frame(width: max(0, (width - spacing) / 2))
                    }
                }
            }
            .frame(width: width, height: proxy.size.height, alignment: .topLeading)
        }
    }

    /// The strip over the fold: a hairline down its middle, nothing else.
    private func foldSeam(_ gap: CGFloat) -> some View {
        Rectangle()
            .fill(showsDivider ? HayameTheme.cardStroke : .clear)
            .frame(width: showsDivider ? 1 : 0)
            .frame(width: gap)
            .frame(maxHeight: .infinity)
    }

    @ViewBuilder
    private var seam: some View {
        if showsDivider {
            Rectangle()
                .fill(HayameTheme.cardStroke)
                .frame(width: 1)
                .padding(.horizontal, max(0, (spacing - 1) / 2))
                .frame(maxHeight: .infinity)
        } else if spacing > 0 {
            Color.clear.frame(width: spacing)
        }
    }
}

// MARK: - Side rail

/// Navigation down the side of a wide screen, in place of the floating tab bar.
/// Same items, same selection, same look (glass, brand-blue pill, Manrope), so
/// a person folding the phone sees one bar turn into the other.
struct HayameSideRail<Selection: Hashable, Footer: View>: View {
    @Binding var selection: Selection
    let items: [HayameBottomTabItem<Selection>]
    @ViewBuilder var footer: () -> Footer

    @Namespace private var indicatorNamespace

    var body: some View {
        VStack(spacing: 6) {
            Image("hayame_logo_white")
                .renderingMode(.template)
                .resizable()
                .scaledToFit()
                .frame(width: 58)
                .foregroundStyle(HayameTheme.brandBlue)
                .padding(.top, 18)
                .padding(.bottom, 14)
                .accessibilityHidden(true)

            ForEach(items) { item in
                railButton(for: item)
            }

            Spacer(minLength: 12)

            footer()
                .padding(.bottom, 14)
        }
        .frame(width: 92)
        .frame(maxHeight: .infinity)
        .animation(HayameMotion.respecting(.spring(response: 0.32, dampingFraction: 0.82)), value: selection)
        .background(
            Rectangle()
                .fill(.ultraThinMaterial)
                .overlay(Rectangle().fill(HayameTheme.floatingControlBackground))
                .ignoresSafeArea()
        )
        .overlay(alignment: .trailing) {
            Rectangle()
                .fill(HayameTheme.controlStroke)
                .frame(width: 1)
                .ignoresSafeArea()
        }
    }

    private func railButton(for item: HayameBottomTabItem<Selection>) -> some View {
        let selected = item.id == selection
        return Button {
            guard selection != item.id else { return }
            UIImpactFeedbackGenerator(style: .soft).impactOccurred()
            selection = item.id
        } label: {
            VStack(spacing: 4) {
                Image(systemName: item.systemImage)
                    .font(.hayame(size: 20, weight: selected ? .semibold : .regular))
                    .symbolVariant(selected ? .fill : .none)
                    .frame(height: 24)
                    .overlay(alignment: .topTrailing) { badge(for: item) }
                Text(item.title)
                    .font(.hayame(size: 11, weight: selected ? .bold : .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
            }
            .foregroundStyle(selected ? HayameTheme.brandBlue : HayameTheme.mutedText)
            .frame(width: 76, height: 60)
            .background {
                if selected {
                    RoundedRectangle(cornerRadius: 18, style: .continuous)
                        .fill(HayameTheme.brandLight)
                        .matchedGeometryEffect(id: "hayameRailIndicator", in: indicatorNamespace)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(item.title)
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
    }

    @ViewBuilder
    private func badge(for item: HayameBottomTabItem<Selection>) -> some View {
        if item.badgeCount > 0 {
            Text(item.badgeCount > 99 ? "99+" : "\(item.badgeCount)")
                .font(.hayame(size: 9, weight: .bold))
                .foregroundStyle(.white)
                .padding(.horizontal, 4)
                .padding(.vertical, 1.5)
                .background(HayameTheme.danger, in: Capsule())
                .offset(x: 12, y: -7)
        }
    }
}

extension HayameSideRail where Footer == EmptyView {
    init(selection: Binding<Selection>, items: [HayameBottomTabItem<Selection>]) {
        self.init(selection: selection, items: items, footer: { EmptyView() })
    }
}
