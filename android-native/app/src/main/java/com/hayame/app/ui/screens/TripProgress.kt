package com.hayame.app.ui.screens

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material.icons.outlined.Key
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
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

/** "Back Tue, 1 Dec · 3 days left" for hosts, "Return by Tue, 1 Dec · 3 days left" for renters. */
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
internal fun TripProgressBar(progress: Float, modifier: Modifier = Modifier) {
    val colors = LocalHayameColors.current
    val target = progress.coerceIn(0f, 1f)
    var started by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { started = true }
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

/** What the Home card shows. Each side only ever carries its own bookings. */
internal data class HomeTripProgressUi(
    /** Bookings are loading for the first time and the card was there last time: show its placeholder. */
    val loading: Boolean,
    /** The signed-in host's cars that are out now, soonest back first. */
    val hostTrips: List<BookingDto>,
    /** The signed-in renter's own trip that is out now. */
    val renterTrip: BookingDto?,
    /** With no trip out now: the renter's soonest confirmed, paid trip that has not started. */
    val nextTrip: BookingDto?,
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
    val hostTrips = remember(bookings, currentUserId, today) {
        bookings.filter { isHostBooking(it, currentUserId) && isTripOutNow(it) }.sortedBy { it.end_date.orEmpty() }
    }
    val renterTrip = remember(bookings, currentUserId, today) {
        bookings.filter { !isHostBooking(it, currentUserId) && isTripOutNow(it) }.minByOrNull { it.end_date.orEmpty() }
    }
    val nextTrip = remember(bookings, currentUserId, today, renterTrip) {
        if (renterTrip != null) {
            null
        } else {
            bookings.filter { !isHostBooking(it, currentUserId) && isTripComingUp(it, today) }.minByOrNull { it.start_date.orEmpty() }
        }
    }
    val hasContent = hostTrips.isNotEmpty() || renterTrip != null || nextTrip != null

    // Remembered for the next launch, so only people who had the card see its placeholder.
    LaunchedEffect(isAuthenticated, loaded, hasContent) {
        if (isAuthenticated && loaded) viewModel.noteTripProgressVisible(hasContent)
    }

    if (!isAuthenticated || !enabled) return null
    val firstLoad = bookingsState is UiState.Idle || bookingsState is UiState.Loading
    return when {
        hasContent -> HomeTripProgressUi(false, hostTrips, renterTrip, nextTrip, nowMillis)
        firstLoad && wasVisible -> HomeTripProgressUi(true, emptyList(), null, null, nowMillis)
        else -> null
    }
}

/**
 * The card above search on Home. A host sees their cars that are out now, a renter their
 * own trip (or the next one), and someone who does both sees both in the one card. The host
 * part never shows what the renter paid; the renter part never shows what the host earns.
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
                    Column {
                        if (ui.hostTrips.isNotEmpty()) {
                            HomeTripProgressSection(
                                icon = Icons.Outlined.Key,
                                title = if (ui.hostTrips.size == 1) "Your car is out" else "Your cars out now",
                                onClick = onOpenHostOngoing,
                            ) {
                                ui.hostTrips.take(2).forEach { booking ->
                                    HomeTripProgressRow(
                                        title = booking.cars?.title?.trim().takeUnless { it.isNullOrBlank() } ?: "Hayame listing",
                                        detail = tripRenterLine(booking),
                                        progress = tripProgressFraction(booking, ui.nowMillis),
                                        footnote = tripReturnLine("Back", booking, ui.nowMillis),
                                    )
                                }
                                if (ui.hostTrips.size > 2) {
                                    Text(
                                        "+${ui.hostTrips.size - 2} more",
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.Bold,
                                        color = colors.brandBlue,
                                    )
                                }
                            }
                        }
                        val renterBooking = ui.renterTrip ?: ui.nextTrip
                        if (renterBooking != null) {
                            if (ui.hostTrips.isNotEmpty()) HorizontalDivider(color = colors.border)
                            val title = renterBooking.cars?.title?.trim().takeUnless { it.isNullOrBlank() } ?: "Trip with Hayame"
                            if (ui.renterTrip != null) {
                                val host = renterBooking.cars?.owner?.full_name?.trim().orEmpty()
                                HomeTripProgressSection(icon = Icons.Outlined.DirectionsCar, title = "Your trip", onClick = onOpenTrips) {
                                    HomeTripProgressRow(
                                        title = title,
                                        detail = if (host.isNotBlank() && !host.equals("Host", ignoreCase = true)) "Hosted by $host" else null,
                                        progress = tripProgressFraction(renterBooking, ui.nowMillis),
                                        footnote = tripReturnLine("Return by", renterBooking, ui.nowMillis),
                                    )
                                }
                            } else {
                                val today = remember(ui.nowMillis) { LocalDate.now() }
                                HomeTripProgressSection(icon = Icons.Outlined.CalendarMonth, title = "Your next trip", onClick = onOpenTrips) {
                                    HomeTripProgressRow(
                                        title = title,
                                        detail = listOf("Pick-up ${tripDateInWords(renterBooking.start_date)}", tripStartsInLabel(renterBooking, today))
                                            .filter { it.isNotBlank() }
                                            .joinToString(" · "),
                                        progress = null,
                                        footnote = "",
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun HomeTripProgressSection(
    icon: ImageVector,
    title: String,
    onClick: () -> Unit,
    content: @Composable ColumnScope.() -> Unit,
) {
    val colors = LocalHayameColors.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier.size(30.dp).background(colors.brandBlue.copy(alpha = 0.14f), RoundedCornerShape(10.dp)),
            ) {
                Icon(icon, contentDescription = null, tint = colors.brandBlue, modifier = Modifier.size(16.dp))
            }
            Text(
                title,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                color = colors.brandNavy,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Icon(Icons.Outlined.ChevronRight, contentDescription = null, tint = colors.mutedText.copy(alpha = 0.7f), modifier = Modifier.size(20.dp))
        }
        content()
    }
}

/** Car title, who it is with, the bar, and when it is back. No bar for a trip that has not started. */
@Composable
private fun HomeTripProgressRow(title: String, detail: String?, progress: Float?, footnote: String) {
    val colors = LocalHayameColors.current
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Bold, color = colors.brandNavy, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (!detail.isNullOrBlank()) {
                Text(detail, style = MaterialTheme.typography.bodySmall, color = colors.mutedText, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        if (progress != null) TripProgressBar(progress)
        if (footnote.isNotBlank()) {
            Text(footnote, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold, color = colors.mutedText, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
