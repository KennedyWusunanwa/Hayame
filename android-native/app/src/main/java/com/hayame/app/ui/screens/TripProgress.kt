package com.hayame.app.ui.screens

import androidx.compose.animation.Crossfade
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material.icons.outlined.Key
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.hayame.app.core.network.BookingDto
import com.hayame.app.ui.components.HayameShimmerBlock
import com.hayame.app.ui.state.UiState
import com.hayame.app.ui.theme.LocalHayameColors
import com.hayame.app.ui.viewmodel.AppViewModel
import kotlinx.coroutines.delay
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

// MARK: Trip progress ------------------------------------------------------------------------------
//
// Trips that are out right now: the one way dates are written for renters and hosts, how far
// along a trip is, how long is left, and the card that shows it above search on Home. The host
// Bookings screen's Ongoing segment and the Trips tab use the same wording from here.

// MARK: Dates in words

private val TripDateFormat = DateTimeFormatter.ofPattern("EEE, d MMM", Locale.US)
private val TripDateWithYearFormat = DateTimeFormatter.ofPattern("EEE, d MMM yyyy", Locale.US)

/** "Thu, 26 Nov", with the year added only when it is not this year. Never 26/11/2026. */
internal fun tripDateInWords(date: LocalDate, today: LocalDate = LocalDate.now()): String =
    date.format(if (date.year == today.year) TripDateFormat else TripDateWithYearFormat)

/** The same, from an API date or timestamp. Text that is not a date is shown as it came. */
internal fun tripDateInWords(raw: String?): String {
    val text = raw?.trim().orEmpty()
    val date = runCatching { LocalDate.parse(text.take(10)) }.getOrNull() ?: return text.take(10).ifBlank { "-" }
    return tripDateInWords(date)
}

/** "Thu, 26 Nov to Tue, 1 Dec". */
internal fun tripDateRangeInWords(start: String?, end: String?): String =
    "${tripDateInWords(start)} to ${tripDateInWords(end)}"

// MARK: Out now

/**
 * A trip is out now when the booking is confirmed and paid, and today is on or after the
 * start day and before the return day (`end_date` is the return morning). The dates are the
 * app's existing "Ongoing" status; this adds that the booking must be paid.
 */
internal fun isTripOutNow(booking: BookingDto): Boolean =
    booking.payment_status.equals("paid", ignoreCase = true) &&
        resolveBookingDisplayStatus(booking.status, booking.start_date, booking.end_date) == BookingDisplayStatus.Ongoing

/** Confirmed and paid, with a pick-up day that has not come yet. */
internal fun isTripComingUp(booking: BookingDto, today: LocalDate = LocalDate.now()): Boolean {
    val start = tripDay(booking.start_date) ?: return false
    return start.isAfter(today) &&
        booking.payment_status.equals("paid", ignoreCase = true) &&
        resolveBookingDisplayStatus(booking.status, booking.start_date, booking.end_date) == BookingDisplayStatus.Confirmed
}

private fun tripDay(raw: String?): LocalDate? =
    runCatching { LocalDate.parse(raw?.trim().orEmpty().take(10)) }.getOrNull()

private fun tripDayStartMillis(raw: String?): Long? =
    tripDay(raw)?.atStartOfDay(ZoneId.systemDefault())?.toInstant()?.toEpochMilli()

/** (now - start) / (end - start), kept between 0 and 1. */
internal fun tripProgressFraction(booking: BookingDto, nowMillis: Long = System.currentTimeMillis()): Float {
    val start = tripDayStartMillis(booking.start_date) ?: return 0f
    val end = tripDayStartMillis(booking.end_date) ?: return 0f
    if (end <= start) return 1f
    return ((nowMillis - start).toFloat() / (end - start).toFloat()).coerceIn(0f, 1f)
}

/** "3 days left", "2 days 5 hours left", "5 hours left" or "Less than an hour left". */
internal fun tripTimeLeftLabel(booking: BookingDto, nowMillis: Long = System.currentTimeMillis()): String {
    val end = tripDayStartMillis(booking.end_date) ?: return ""
    val hoursLeft = (end - nowMillis).coerceAtLeast(0L) / 3_600_000L
    if (hoursLeft < 1L) return "Less than an hour left"
    val days = hoursLeft / 24L
    val hours = hoursLeft % 24L
    val dayWords = "$days day${if (days == 1L) "" else "s"}"
    val hourWords = "$hours hour${if (hours == 1L) "" else "s"}"
    return when {
        days < 1L -> "$hourWords left"
        days < 3L && hours > 0L -> "$dayWords $hourWords left"
        else -> "$dayWords left"
    }
}

/** "Back Tue, 1 Dec · 3 days left": the line under the bar on the host Bookings Ongoing card. */
internal fun tripReturnLine(prefix: String, booking: BookingDto, nowMillis: Long = System.currentTimeMillis()): String =
    listOf("$prefix ${tripDateInWords(booking.end_date)}", tripTimeLeftLabel(booking, nowMillis))
        .filter { it.isNotBlank() }
        .joinToString(" · ")

/** "with Ama": the renter's first name only. */
internal fun tripRenterLine(booking: BookingDto): String {
    val firstName = booking.renter?.full_name?.trim().orEmpty().split(Regex("\\s+")).firstOrNull().orEmpty()
    return if (firstName.isBlank()) "with a guest" else "with $firstName"
}

private fun tripStartsInLabel(booking: BookingDto, today: LocalDate): String {
    val start = tripDay(booking.start_date) ?: return ""
    val days = ChronoUnit.DAYS.between(today, start)
    return if (days <= 1L) "tomorrow" else "in $days days"
}

// MARK: Progress bar

/** The thin countdown bar of the Trips hero, on a card surface. Fills to its value when it appears. */
@Composable
internal fun TripProgressBar(progress: Float, modifier: Modifier = Modifier, visible: Boolean = true) {
    val colors = LocalHayameColors.current
    val target = progress.coerceIn(0f, 1f)
    // [visible] holds the fill back until the bar is really on screen (a pager page not yet swiped to).
    var started by remember { mutableStateOf(false) }
    LaunchedEffect(visible) { if (visible) started = true }
    val shown by animateFloatAsState(
        targetValue = if (started) target.coerceAtLeast(0.02f) else 0f,
        animationSpec = tween(800, easing = FastOutSlowInEasing),
        label = "trip-progress",
    )
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(5.dp)
            .clip(CircleShape)
            .background(colors.controlStroke)
            .semantics { progressBarRangeInfo = ProgressBarRangeInfo(target, 0f..1f) },
    ) {
        Box(modifier = Modifier.fillMaxWidth(shown).height(5.dp).background(colors.brandBlue, CircleShape))
    }
}

// MARK: Home card

internal enum class HomeTripPageKind { HostCarOut, OwnTrip, NextTrip }

/** One page of the Home card: one trip, seen from one side only. */
internal data class HomeTripPage(val kind: HomeTripPageKind, val booking: BookingDto) {
    val key: String get() = "${kind.name}-${booking.id}"
}

/** What the Home card shows. */
internal data class HomeTripProgressUi(
    /** Bookings are loading for the first time and the card was there last time: show its placeholder. */
    val loading: Boolean,
    /**
     * In order: each of the host's cars that are out now (soonest back first), then each of
     * the user's own trips that are out now; with no own trip out, the soonest confirmed,
     * paid trip that has not started comes last.
     */
    val pages: List<HomeTripPage>,
    val nowMillis: Long,
)

/**
 * The Home trip progress card's content, or null when there is nothing to show: signed out,
 * no trips out or coming up, or the "Trip progress on Home" setting is off.
 */
@Composable
internal fun rememberHomeTripProgress(viewModel: AppViewModel): HomeTripProgressUi? {
    val isAuthenticated by viewModel.isAuthenticated.collectAsState()
    val enabled by viewModel.showTripProgress.collectAsState()
    val wasVisible by viewModel.tripProgressWasVisible.collectAsState()
    val bookingsState by viewModel.bookingsState.collectAsState()
    val me by viewModel.me.collectAsState()
    // Time left moves on while Home stays open.
    val nowMillis by produceState(System.currentTimeMillis()) {
        while (true) {
            delay(60_000L)
            value = System.currentTimeMillis()
        }
    }

    val loaded = bookingsState is UiState.Success || bookingsState is UiState.Empty
    val bookings = (bookingsState as? UiState.Success<List<BookingDto>>)?.data.orEmpty()
    val currentUserId = me?.user?.id.orEmpty()
    val today = remember(nowMillis) { LocalDate.now() }
    val pages = remember(bookings, currentUserId, today) {
        val hostTrips = bookings.filter { isHostBooking(it, currentUserId) && isTripOutNow(it) }.sortedBy { it.end_date.orEmpty() }
        val ownTrips = bookings.filter { !isHostBooking(it, currentUserId) && isTripOutNow(it) }.sortedBy { it.end_date.orEmpty() }
        val nextTrip = if (ownTrips.isEmpty()) {
            bookings.filter { !isHostBooking(it, currentUserId) && isTripComingUp(it, today) }.minByOrNull { it.start_date.orEmpty() }
        } else {
            null
        }
        hostTrips.map { HomeTripPage(HomeTripPageKind.HostCarOut, it) } +
            ownTrips.map { HomeTripPage(HomeTripPageKind.OwnTrip, it) } +
            listOfNotNull(nextTrip?.let { HomeTripPage(HomeTripPageKind.NextTrip, it) })
    }
    val hasContent = pages.isNotEmpty()

    // Remembered for the next launch, so only people who had the card see its placeholder.
    LaunchedEffect(isAuthenticated, loaded, hasContent) {
        if (isAuthenticated && loaded) viewModel.noteTripProgressVisible(hasContent)
    }

    if (!isAuthenticated || !enabled) return null
    val firstLoad = bookingsState is UiState.Idle || bookingsState is UiState.Loading
    return when {
        hasContent -> HomeTripProgressUi(false, pages, nowMillis)
        firstLoad && wasVisible -> HomeTripProgressUi(true, emptyList(), nowMillis)
        else -> null
    }
}

/**
 * The card above search on Home. One trip to a page: a host's cars that are out now, then
 * the user's own trips (or the next one). Several pages are swiped left and right, with
 * dots underneath; a single page shows on its own. A host page never shows what the renter
 * paid; an own-trip page never shows what the host earns.
 */
@Composable
internal fun HomeTripProgressCard(
    ui: HomeTripProgressUi,
    onOpenHostOngoing: () -> Unit,
    onOpenTrips: () -> Unit,
) {
    val colors = LocalHayameColors.current
    StaggeredAppear(index = 0) {
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = colors.cardBackground,
            border = BorderStroke(1.dp, colors.border),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Crossfade(targetState = ui.loading, label = "trip-progress-card") { loading ->
                if (loading) {
                    HomeTripProgressSkeleton()
                } else {
                    HomeTripProgressPages(ui = ui, onOpenHostOngoing = onOpenHostOngoing, onOpenTrips = onOpenTrips)
                }
            }
        }
    }
}

@Composable
private fun HomeTripProgressPages(
    ui: HomeTripProgressUi,
    onOpenHostOngoing: () -> Unit,
    onOpenTrips: () -> Unit,
) {
    val pages = ui.pages
    fun open(page: HomeTripPage) = if (page.kind == HomeTripPageKind.HostCarOut) onOpenHostOngoing() else onOpenTrips()

    if (pages.size <= 1) {
        // One trip: just the page, nothing to swipe and no dots.
        pages.firstOrNull()?.let { page ->
            HomeTripProgressPage(page = page, nowMillis = ui.nowMillis, isCurrent = true, onClick = { open(page) })
        }
        return
    }

    val pagerState = rememberPagerState(pageCount = { pages.size })
    // A trip ended while a later page was showing: stay on the last one there is.
    LaunchedEffect(pages.size) {
        if (pagerState.currentPage > pages.lastIndex) pagerState.scrollToPage(pages.lastIndex)
    }
    Column {
        HorizontalPager(
            state = pagerState,
            modifier = Modifier.fillMaxWidth(),
            // Every page is measured, so the card is as tall as its tallest page and does
            // not change height from one swipe to the next.
            beyondViewportPageCount = pages.size,
            verticalAlignment = Alignment.Top,
            key = { index -> pages.getOrNull(index)?.key ?: index },
        ) { index ->
            val page = pages.getOrNull(index) ?: return@HorizontalPager
            HomeTripProgressPage(
                page = page,
                nowMillis = ui.nowMillis,
                isCurrent = pagerState.currentPage == index,
                onClick = { open(page) },
            )
        }
        HomeTripProgressDots(
            current = pagerState.currentPage.coerceIn(0, pages.lastIndex),
            total = pages.size,
            modifier = Modifier.align(Alignment.CenterHorizontally).padding(bottom = 10.dp),
        )
    }
}

/**
 * One trip: a small header saying whose it is, the car, who it is with, the time left, the
 * bar and the dates. A trip that has not started has one line and no bar. The whole page is
 * one element for a screen reader, and one tap target.
 */
@Composable
private fun HomeTripProgressPage(page: HomeTripPage, nowMillis: Long, isCurrent: Boolean, onClick: () -> Unit) {
    val colors = LocalHayameColors.current
    val booking = page.booking
    val out = page.kind != HomeTripPageKind.NextTrip
    val icon: ImageVector
    val header: String
    val title: String
    val detail: String
    val footnote: String
    when (page.kind) {
        HomeTripPageKind.HostCarOut -> {
            icon = Icons.Outlined.Key
            header = "YOUR CAR IS OUT"
            title = booking.cars?.title?.trim().takeUnless { it.isNullOrBlank() } ?: "Hayame listing"
            detail = tripRenterLine(booking)
            footnote = "Picked up ${tripDateInWords(booking.start_date)} · Back ${tripDateInWords(booking.end_date)}"
        }
        HomeTripPageKind.OwnTrip -> {
            val host = booking.cars?.owner?.full_name?.trim().orEmpty()
            icon = Icons.Outlined.DirectionsCar
            header = "YOUR TRIP"
            title = booking.cars?.title?.trim().takeUnless { it.isNullOrBlank() } ?: "Trip with Hayame"
            detail = if (host.isNotBlank() && !host.equals("Host", ignoreCase = true)) "Hosted by $host" else ""
            footnote = "Return by ${tripDateInWords(booking.end_date)}"
        }
        HomeTripPageKind.NextTrip -> {
            val today = remember(nowMillis) { LocalDate.now() }
            icon = Icons.Outlined.CalendarMonth
            header = "YOUR NEXT TRIP"
            title = booking.cars?.title?.trim().takeUnless { it.isNullOrBlank() } ?: "Trip with Hayame"
            detail = listOf("Pick-up ${tripDateInWords(booking.start_date)}", tripStartsInLabel(booking, today))
                .filter { it.isNotBlank() }
                .joinToString(" · ")
            footnote = ""
        }
    }
    val timeLeft = if (out) tripTimeLeftLabel(booking, nowMillis) else ""
    // The bar fills the first time its page is the one on screen, then stays filled.
    var revealed by remember { mutableStateOf(isCurrent) }
    LaunchedEffect(isCurrent) { if (isCurrent) revealed = true }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, contentDescription = null, tint = colors.brandBlue, modifier = Modifier.size(14.dp))
            Text(
                header,
                style = MaterialTheme.typography.labelLarge,
                letterSpacing = 0.8.sp,
                color = colors.mutedText,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Icon(Icons.Outlined.ChevronRight, contentDescription = null, tint = colors.mutedText.copy(alpha = 0.7f), modifier = Modifier.size(18.dp))
        }
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colors.brandNavy, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(detail, style = MaterialTheme.typography.bodySmall, color = colors.mutedText, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                if (timeLeft.isNotBlank()) {
                    Text(timeLeft, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = colors.brandNavy, maxLines = 1)
                }
            }
        }
        if (out) TripProgressBar(tripProgressFraction(booking, nowMillis), visible = revealed)
        if (footnote.isNotBlank()) {
            Text(footnote, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold, color = colors.mutedText, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** Page dots under the pager: the current one brand blue and a little wider. Read out as "Trip 2 of 3". */
@Composable
private fun HomeTripProgressDots(current: Int, total: Int, modifier: Modifier = Modifier) {
    val colors = LocalHayameColors.current
    Row(
        modifier = modifier.semantics(mergeDescendants = true) { contentDescription = "Trip ${current + 1} of $total" },
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        repeat(total) { index ->
            val active = index == current
            val width by animateDpAsState(if (active) 16.dp else 6.dp, tween(220, easing = FastOutSlowInEasing), label = "trip-dot-width")
            val color by animateColorAsState(if (active) colors.brandBlue else colors.mutedText.copy(alpha = 0.3f), tween(220), label = "trip-dot-color")
            Box(modifier = Modifier.size(width = width, height = 6.dp).background(color, CircleShape))
        }
    }
}

@Composable
private fun HomeTripProgressSkeleton() {
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            HayameShimmerBlock(modifier = Modifier.size(30.dp), cornerRadius = 10.dp)
            HayameShimmerBlock(modifier = Modifier.size(width = 120.dp, height = 14.dp), cornerRadius = 6.dp)
        }
        HayameShimmerBlock(modifier = Modifier.size(width = 170.dp, height = 14.dp), cornerRadius = 6.dp)
        HayameShimmerBlock(modifier = Modifier.size(width = 96.dp, height = 10.dp), cornerRadius = 5.dp)
        HayameShimmerBlock(modifier = Modifier.fillMaxWidth().height(5.dp), cornerRadius = 3.dp)
        HayameShimmerBlock(modifier = Modifier.size(width = 150.dp, height = 10.dp), cornerRadius = 5.dp)
    }
}
