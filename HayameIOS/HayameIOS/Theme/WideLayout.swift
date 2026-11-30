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

/// Two panes side by side: a flexible primary pane and a secondary pane. Used
/// for the big-screen layouts (car page and booking panel, conversations and
/// chat, filters and results). Both panes stay in the tree whatever the width;
/// on a narrow screen the caller shows one stacked layout instead.
struct HayameTwoPane<Primary: View, Secondary: View>: View {
    enum Split {
        /// The secondary pane is this wide; the primary takes the rest.
        case secondary(CGFloat)
        /// The secondary pane is this wide and sits on the leading side.
        case leading(CGFloat)
        /// Half and half: on a foldable this puts the seam on the fold.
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
            .frame(width: width, height: proxy.size.height, alignment: .topLeading)
        }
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
