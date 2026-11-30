package com.hayame.app.ui.screens

import com.hayame.app.ui.components.HayameRefreshBox
import com.hayame.app.ui.components.coachTarget
import com.hayame.app.ui.components.CoachTour
import com.hayame.app.ui.components.CoachStep
import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.hardware.biometrics.BiometricPrompt
import android.net.Uri
import android.os.Build
import android.os.CancellationSignal
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.DrawableRes
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items as gridItems
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.automirrored.outlined.ExitToApp
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.outlined.AddCircleOutline
import androidx.compose.material.icons.outlined.AccountBalance
import androidx.compose.material.icons.outlined.AttachMoney
import androidx.compose.material.icons.outlined.BarChart
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.ChatBubble
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.StarBorder
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.CreditCard
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.MailOutline
import androidx.compose.material.icons.outlined.MyLocation
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.PhoneIphone
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.hayame.app.core.analytics.AnalyticsService
import androidx.compose.ui.zIndex
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.core.view.WindowCompat
import coil.compose.AsyncImage
import coil.compose.SubcomposeAsyncImage
import com.hayame.app.R
import com.hayame.app.BuildConfig
import com.hayame.app.core.network.BookingDto
import com.hayame.app.core.network.CarDto
import com.hayame.app.core.network.HostApplicationRequest
import com.hayame.app.core.network.MobileMeDto
import com.hayame.app.core.network.NotificationPreferencesDto
import com.hayame.app.core.network.PaystackFinalizeRequest
import com.hayame.app.core.network.ReviewDto
import com.hayame.app.core.network.preferredAvatarRaw
import com.hayame.app.core.network.preferredCity
import com.hayame.app.core.network.preferredEmail
import com.hayame.app.core.network.preferredFirstName
import com.hayame.app.core.network.preferredFullName
import com.hayame.app.core.network.preferredLastName
import com.hayame.app.core.network.preferredPhone
import com.hayame.app.core.network.preferredRegion
import com.hayame.app.core.network.preferredRole
import com.hayame.app.core.network.isAdmin
import com.hayame.app.ui.components.BookingPlaceholderCard
import com.hayame.app.ui.components.ConversationPlaceholderRow
import com.hayame.app.ui.components.EmptyBlock
import com.hayame.app.ui.components.ErrorBlock
import com.hayame.app.ui.components.ExploreListRowPlaceholder
import com.hayame.app.ui.components.HayameShimmerBlock
import com.hayame.app.ui.components.HostListingPlaceholderRow
import com.hayame.app.ui.components.LoadingBlock
import com.hayame.app.ui.components.RemoteImageUrlResolver
import com.hayame.app.ui.components.SectionHeader
import com.hayame.app.ui.navigation.HostMainTab
import com.hayame.app.ui.navigation.MainTab
import com.hayame.app.ui.navigation.NavRoutes
import com.hayame.app.ui.reference.AndroidReferenceData
import com.hayame.app.ui.state.UiState
import com.hayame.app.ui.theme.Danger
import com.hayame.app.ui.theme.LocalDarkMode
import com.hayame.app.ui.theme.LocalHayameColors
import com.hayame.app.ui.theme.ManropeFamily
import com.hayame.app.ui.theme.Success
import com.hayame.app.ui.theme.Warning
import com.hayame.app.ui.viewmodel.BookingDraft
import com.hayame.app.ui.viewmodel.AppViewModel
import com.hayame.app.ui.viewmodel.ListingSubmissionResult
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CoroutineScope
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.File
import java.text.Normalizer
import java.time.LocalDate
import java.time.format.DateTimeParseException
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlin.math.PI
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import androidx.compose.animation.core.animateIntAsState
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.EventAvailable
import androidx.compose.material.icons.outlined.HourglassEmpty
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material.icons.outlined.ReceiptLong
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.TrendingUp
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.produceState
import java.text.NumberFormat

// MARK: Host management --------------------------------------------------------------------------
//
// My cars, Bookings and Earnings for hosts, in the flat, image-first language the rest of the
// app uses: big titles with a muted count line, borderless photo rows, light chips for actions,
// flat brand-blue buttons, shimmer skeletons and staggered entrances.

private fun hostCurrency(amount: Int): String = "GH₵" + NumberFormat.getIntegerInstance(Locale.US).format(amount)

private fun hostDateLabel(raw: String?): String = tripDateInWords(raw)

private fun hostNights(start: String?, end: String?): Int {
    val s = runCatching { LocalDate.parse(start.orEmpty().take(10)) }.getOrNull() ?: return 1
    val e = runCatching { LocalDate.parse(end.orEmpty().take(10)) }.getOrNull() ?: return 1
    return ChronoUnit.DAYS.between(s, e).toInt().coerceAtLeast(1)
}

private fun hostListingTitle(car: CarDto): String =
    car.title?.trim()?.takeIf { it.isNotBlank() }
        ?: listOfNotNull(car.brand?.trim(), car.model?.trim()).filter { it.isNotBlank() }.joinToString(" ").ifBlank { "Hayame listing" }

private fun hostListingImage(car: CarDto): String? =
    resolveAppImage(car.image_url) ?: car.car_photos.orEmpty().firstNotNullOfOrNull { resolveAppImage(it.url) }

private fun hostBookingImage(booking: BookingDto): String? =
    resolveAppImage(booking.cars?.image_url) ?: booking.cars?.car_photos.orEmpty().firstNotNullOfOrNull { resolveAppImage(it.url) }

// MARK: Shared pieces ----------------------------------------------------------------------------

@Composable
private fun HostPageHeader(title: String, subtitle: String, trailing: @Composable () -> Unit = {}) {
    val colors = LocalHayameColors.current
    Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(title, fontSize = 30.sp, fontWeight = FontWeight.Bold, color = colors.brandNavy)
            Text(subtitle, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = colors.mutedText)
        }
        trailing()
    }
}

/** Flat brand-blue button with an optional leading icon. */
@Composable
private fun HostFlatButton(
    text: String,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    container: Color = LocalHayameColors.current.brandBlue,
    content: Color = Color.White,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier.height(48.dp),
        shape = RoundedCornerShape(16.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = container,
            contentColor = content,
            disabledContainerColor = container.copy(alpha = 0.5f),
            disabledContentColor = content.copy(alpha = 0.8f),
        ),
        elevation = ButtonDefaults.buttonElevation(defaultElevation = 0.dp, pressedElevation = 0.dp),
    ) {
        if (icon != null) {
            Icon(icon, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(modifier = Modifier.width(8.dp))
        }
        Text(text, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold)
    }
}

/** Search field for the host's own listings, in the inbox field's style. */
@Composable
private fun HostSearchField(query: String, onQueryChange: (String) -> Unit, placeholder: String, modifier: Modifier = Modifier) {
    val colors = LocalHayameColors.current
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(colors.fieldBackground)
            .border(1.dp, colors.border, RoundedCornerShape(16.dp))
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(Icons.Outlined.Search, contentDescription = null, tint = colors.mutedText, modifier = Modifier.size(18.dp))
        BasicTextField(
            value = query,
            onValueChange = onQueryChange,
            modifier = Modifier.weight(1f),
            singleLine = true,
            textStyle = MaterialTheme.typography.bodyLarge.copy(color = colors.brandNavy),
            cursorBrush = SolidColor(colors.brandBlue),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            decorationBox = { innerField ->
                Box {
                    if (query.isEmpty()) {
                        Text(placeholder, style = MaterialTheme.typography.bodyLarge, color = colors.mutedText)
                    }
                    innerField()
                }
            },
        )
        AnimatedVisibility(visible = query.isNotEmpty(), enter = fadeIn(), exit = fadeOut()) {
            Icon(
                Icons.Outlined.Close,
                contentDescription = "Clear search",
                tint = colors.mutedText,
                modifier = Modifier
                    .size(18.dp)
                    .clickable { onQueryChange("") },
            )
        }
    }
}

/** Light grey chip with an outline icon, for row-level actions. */
@Composable
private fun HostActionChip(
    text: String,
    icon: ImageVector,
    onClick: () -> Unit,
    tint: Color = LocalHayameColors.current.brandNavy,
    container: Color = LocalHayameColors.current.fieldBackground,
) {
    Surface(onClick = onClick, shape = RoundedCornerShape(12.dp), color = container) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(15.dp))
            Text(text, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = tint)
        }
    }
}

@Composable
private fun HostThumbnail(imageUrl: String?, width: Dp, height: Dp, cornerRadius: Dp = 18.dp, modifier: Modifier = Modifier) {
    val colors = LocalHayameColors.current
    Box(
        modifier = modifier
            .size(width = width, height = height)
            .clip(RoundedCornerShape(cornerRadius))
            .background(colors.brandLight),
        contentAlignment = Alignment.Center,
    ) {
        if (!imageUrl.isNullOrBlank()) {
            AsyncImage(model = imageUrl, contentDescription = null, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        } else {
            Icon(Icons.Outlined.DirectionsCar, contentDescription = null, tint = colors.brandBlue, modifier = Modifier.size(24.dp))
        }
    }
}

/** Flat stat tile: tinted icon square, big number that counts up on first show, muted label. */
@Composable
private fun HostStatTileFlat(
    title: String,
    amount: Int,
    icon: ImageVector,
    tint: Color,
    modifier: Modifier = Modifier,
    formatter: (Int) -> String = { hostCurrency(it) },
) {
    val colors = LocalHayameColors.current
    var revealed by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { revealed = true }
    val shown by animateIntAsState(if (revealed) amount else 0, tween(700, easing = FastOutSlowInEasing), label = "stat-$title")
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(18.dp))
            .background(colors.cardBackground)
            .border(1.dp, colors.border, RoundedCornerShape(18.dp))
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(contentAlignment = Alignment.Center, modifier = Modifier.size(30.dp).background(tint.copy(alpha = 0.13f), RoundedCornerShape(9.dp))) {
            Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(16.dp))
        }
        Text(formatter(shown), fontSize = 20.sp, fontWeight = FontWeight.Bold, color = colors.brandNavy, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(title, style = MaterialTheme.typography.labelLarge, color = colors.mutedText, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Two- to four-way switch whose flat pill slides between segments. */
@Composable
private fun HostSegmentedControl(
    segments: List<Pair<String, Int>>,
    selected: Int,
    onSelect: (Int) -> Unit,
) {
    val colors = LocalHayameColors.current
    BoxWithConstraints(
        modifier = Modifier
            .fillMaxWidth()
            .clip(CircleShape)
            .background(colors.cardBackground)
            .border(1.dp, colors.border, CircleShape)
            .padding(4.dp),
    ) {
        val count = segments.size.coerceAtLeast(1)
        val gap = 4.dp
        val segmentWidth = (maxWidth - gap * (count - 1)) / count
        val position by animateFloatAsState(selected.toFloat(), tween(280, easing = FastOutSlowInEasing), label = "host-segment")
        Box(
            modifier = Modifier
                .offset(x = (segmentWidth + gap) * position)
                .width(segmentWidth)
                .height(40.dp)
                .background(colors.brandBlue, CircleShape),
        )
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(gap)) {
            segments.forEachIndexed { index, (label, count) ->
                val active = index == selected
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .height(40.dp)
                        .clip(CircleShape)
                        .clickable { onSelect(index) },
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    // Four segments share the width: smaller label, tighter count (tighter
                    // still on a narrow phone), and a label that shortens before it wraps or
                    // pushes its count out.
                    val compact = segments.size > 3
                    val tight = compact && segmentWidth < 84.dp
                    Text(
                        label,
                        style = when {
                            tight -> MaterialTheme.typography.labelLarge.copy(fontSize = 11.sp)
                            compact -> MaterialTheme.typography.labelLarge
                            else -> MaterialTheme.typography.bodyMedium
                        },
                        fontWeight = FontWeight.Bold,
                        color = if (active) Color.White else colors.brandNavy,
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                    if (count > 0) {
                        Spacer(modifier = Modifier.width(if (tight) 3.dp else if (compact) 4.dp else 6.dp))
                        Text(
                            "$count",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = if (active) Color.White else colors.brandNavy,
                            maxLines = 1,
                            modifier = Modifier
                                .background(if (active) Color.White.copy(alpha = 0.22f) else colors.subtleFill, CircleShape)
                                .padding(horizontal = if (tight) 4.dp else if (compact) 5.dp else 7.dp, vertical = 2.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun HostEmptyState(icon: ImageVector, title: String, message: String, actionTitle: String? = null, onAction: () -> Unit = {}) {
    val colors = LocalHayameColors.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(24.dp))
            .background(colors.cardBackground)
            .border(1.dp, colors.border, RoundedCornerShape(24.dp))
            .padding(22.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(modifier = Modifier.size(84.dp).background(colors.brandLight, CircleShape), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = colors.brandBlue, modifier = Modifier.size(36.dp))
        }
        Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colors.brandNavy)
        Text(message, style = MaterialTheme.typography.bodyMedium, color = colors.mutedText, textAlign = TextAlign.Center)
        if (actionTitle != null) {
            HostFlatButton(text = actionTitle, modifier = Modifier.fillMaxWidth(), onClick = onAction)
        }
    }
}

@Composable
private fun HostRowSkeleton() {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
        Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            HayameShimmerBlock(modifier = Modifier.size(width = 112.dp, height = 84.dp), cornerRadius = 18.dp)
            Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.weight(1f)) {
                HayameShimmerBlock(modifier = Modifier.size(width = 170.dp, height = 16.dp), cornerRadius = 6.dp)
                HayameShimmerBlock(modifier = Modifier.size(width = 120.dp, height = 12.dp), cornerRadius = 6.dp)
                HayameShimmerBlock(modifier = Modifier.size(width = 90.dp, height = 14.dp), cornerRadius = 6.dp)
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            repeat(3) { HayameShimmerBlock(modifier = Modifier.size(width = 86.dp, height = 34.dp), cornerRadius = 12.dp) }
        }
        HorizontalDivider(color = LocalHayameColors.current.border)
    }
}

@Composable
private fun HostInitialsAvatar(name: String?, size: Dp = 40.dp) {
    val colors = LocalHayameColors.current
    val initials = name.orEmpty().trim().split(" ").filter { it.isNotBlank() }.take(2).mapNotNull { it.firstOrNull()?.uppercaseChar() }.joinToString("").ifBlank { "G" }
    Box(
        modifier = Modifier.size(size).background(colors.brandLight, CircleShape).border(1.dp, colors.controlStroke, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(initials, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = colors.brandNavy)
    }
}

// MARK: My cars ------------------------------------------------------------------------------------

@Composable
fun HostCarsScreen(
    viewModel: AppViewModel,
    onBack: () -> Unit,
    onCreate: () -> Unit,
    onEdit: (String) -> Unit,
    onOpenPhotos: (String) -> Unit = {},
    onOpenAvailability: (String) -> Unit = {},
) {
    CoachTour(
        id = "hostCars",
        steps = listOf(
            CoachStep("hostCars.add", "Add a listing", "List another car in a few steps."),
            CoachStep("hostCars.row", "Manage each car", "Edit details, photos and the days it's available."),
        ),
    )
    val state by viewModel.myCarsState.collectAsState()
    val colors = LocalHayameColors.current
    var deleteTarget by remember { mutableStateOf<CarDto?>(null) }
    var search by rememberSaveable { mutableStateOf("") }

    LaunchedEffect(Unit) { viewModel.loadMyCars() }

    val cars = (state as? UiState.Success<List<CarDto>>)?.data.orEmpty()
    // While a listing waits for review, keep checking so an approval shows up
    // within seconds even if the push never arrives.
    val hasPendingListing = cars.any { !it.approval_status.equals("approved", ignoreCase = true) }
    LaunchedEffect(hasPendingListing) {
        if (!hasPendingListing) return@LaunchedEffect
        while (true) {
            delay(15_000L)
            viewModel.loadMyCars()
        }
    }
    val query = search.trim().lowercase()
    // Every word of the search has to match somewhere: title, make, model,
    // year, place or live/pending status.
    val filteredCars = remember(cars, query) {
        if (query.isBlank()) {
            cars
        } else {
            val tokens = query.split(" ").filter { it.isNotBlank() }
            cars.filter { car ->
                val status = if (car.approval_status.equals("approved", ignoreCase = true)) "live approved" else "pending in review"
                val haystack = listOfNotNull(
                    hostListingTitle(car),
                    car.brand,
                    car.model,
                    car.car_year?.roundToInt()?.toString(),
                    car.year?.roundToInt()?.toString(),
                    car.city,
                    car.region,
                    car.car_type,
                    status,
                ).joinToString(" ").lowercase()
                tokens.all { haystack.contains(it) }
            }
        }
    }
    val liveCount = cars.count { it.approval_status.equals("approved", ignoreCase = true) }
    val isLoading = state is UiState.Loading || state is UiState.Idle
    val subtitle = when {
        isLoading -> "Loading your listings..."
        cars.isEmpty() -> "List a car to start hosting."
        else -> "${cars.size} listing${if (cars.size == 1) "" else "s"} • $liveCount live"
    }

    Scaffold(containerColor = colors.pageBackground) { inner ->
        HayameRefreshBox(
            onRefresh = { viewModel.loadMyCars() },
            modifier = Modifier.fillMaxSize(),
            indicatorTopPadding = inner.calculateTopPadding(),
        ) {
        LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(inner)
                    .padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item(key = "cars-header") {
                    Spacer(modifier = Modifier.height(16.dp))
                    StaggeredAppear(index = 0) { HostPageHeader(title = "My cars", subtitle = subtitle) }
                }
                item(key = "cars-add") {
                    StaggeredAppear(index = 1) {
                        HostFlatButton(text = "Add listing", icon = Icons.Outlined.Add, modifier = Modifier.fillMaxWidth().coachTarget("hostCars.add"), onClick = onCreate)
                    }
                }
                if (!isLoading && cars.isNotEmpty()) {
                    item(key = "cars-search") {
                        StaggeredAppear(index = 2) {
                            HostSearchField(query = search, onQueryChange = { search = it }, placeholder = "Search your cars")
                        }
                    }
                }
                when (val s = state) {
                    UiState.Loading, UiState.Idle -> items(3, key = { "cars-skeleton-$it" }) { index ->
                        StaggeredAppear(index = index + 2) { HostRowSkeleton() }
                    }
                    is UiState.Error -> item(key = "cars-error") {
                        StaggeredAppear(index = 2) { ErrorBlock(s.message, onRetry = { viewModel.loadMyCars() }) }
                    }
                    UiState.Empty -> item(key = "cars-empty") {
                        StaggeredAppear(index = 2) {
                            HostEmptyState(
                                icon = Icons.Outlined.DirectionsCar,
                                title = "No listings yet",
                                message = "Create your first listing and it will show up here with its photos, calendar and price.",
                                actionTitle = "Add listing",
                                onAction = onCreate,
                            )
                        }
                    }
                    is UiState.Success -> {
                        if (cars.isEmpty()) {
                            item(key = "cars-empty") {
                                StaggeredAppear(index = 2) {
                                    HostEmptyState(
                                        icon = Icons.Outlined.DirectionsCar,
                                        title = "No listings yet",
                                        message = "Create your first listing and it will show up here with its photos, calendar and price.",
                                        actionTitle = "Add listing",
                                        onAction = onCreate,
                                    )
                                }
                            }
                        } else if (filteredCars.isEmpty()) {
                            item(key = "cars-no-match") {
                                StaggeredAppear(index = 3) {
                                    HostEmptyState(
                                        icon = Icons.Outlined.Search,
                                        title = "No cars match",
                                        message = "Nothing in your listings matches “${search.trim()}”. Try the make, model or city.",
                                        actionTitle = "Clear search",
                                        onAction = { search = "" },
                                    )
                                }
                            }
                        } else {
                            item(key = "cars-title") {
                                StaggeredAppear(index = 3) {
                                    Text("Your listings", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colors.brandNavy, modifier = Modifier.padding(top = 4.dp))
                                }
                            }
                            items(filteredCars, key = { it.id }) { car ->
                                StaggeredAppear(
                                    index = filteredCars.indexOf(car) + 4,
                                    modifier = if (car.id == filteredCars.first().id) Modifier.coachTarget("hostCars.row") else Modifier,
                                ) {
                                    HostListingRow(
                                        car = car,
                                        onOpen = { onEdit(car.id) },
                                        onPhotos = { onOpenPhotos(car.id) },
                                        onAvailability = { onOpenAvailability(car.id) },
                                        onDelete = { deleteTarget = car },
                                    )
                                }
                            }
                        }
                    }
                }
                item(key = "cars-footer") { Spacer(modifier = Modifier.height(24.dp)) }
            }
        }
    }

    deleteTarget?.let { car ->
        AlertDialog(
            onDismissRequest = { deleteTarget = null },
            containerColor = colors.cardBackground,
            title = { Text("Delete this listing?", color = colors.brandNavy, fontWeight = FontWeight.Bold) },
            text = { Text("${hostListingTitle(car)} will be removed from Hayame along with its photos and calendar.", color = colors.mutedText) },
            confirmButton = {
                TextButton(onClick = { viewModel.deleteCar(car.id); deleteTarget = null }) {
                    Text("Delete", color = colors.danger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { deleteTarget = null }) { Text("Keep it", color = colors.brandBlue, fontWeight = FontWeight.Bold) }
            },
        )
    }
    @Suppress("UNUSED_EXPRESSION") onBack
}

@Composable
private fun HostListingRow(
    car: CarDto,
    onOpen: () -> Unit,
    onPhotos: () -> Unit,
    onAvailability: () -> Unit,
    onDelete: () -> Unit,
) {
    val colors = LocalHayameColors.current
    val approved = car.approval_status.equals("approved", ignoreCase = true)
    val price = (car.daily_price ?: 0.0).roundToInt()
    val location = listOfNotNull(car.city?.trim(), car.region?.trim()).filter { it.isNotBlank() }.joinToString(", ").ifBlank { "Location not set" }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(18.dp))
                .clickable(onClick = onOpen),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            verticalAlignment = Alignment.Top,
        ) {
            HostThumbnail(imageUrl = hostListingImage(car), width = 112.dp, height = 84.dp)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        hostListingTitle(car),
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        color = colors.brandNavy,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Surface(shape = CircleShape, color = if (approved) colors.success.copy(alpha = 0.14f) else colors.warning.copy(alpha = 0.14f)) {
                        Text(
                            if (approved) "Live" else "In review",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = if (approved) colors.success else colors.warning,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                        )
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.Place, contentDescription = null, tint = colors.mutedText, modifier = Modifier.size(13.dp))
                    Text(location, style = MaterialTheme.typography.bodySmall, color = colors.mutedText, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Row(verticalAlignment = Alignment.Bottom) {
                    Text(hostCurrency(price), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colors.brandNavy)
                    Text("/day", style = MaterialTheme.typography.labelMedium, color = colors.mutedText, modifier = Modifier.padding(bottom = 2.dp, start = 2.dp))
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            HostActionChip("Edit", Icons.Outlined.Edit, onOpen)
            HostActionChip("Photos", Icons.Outlined.PhotoLibrary, onPhotos)
            HostActionChip("Calendar", Icons.Outlined.CalendarMonth, onAvailability)
            Spacer(modifier = Modifier.weight(1f))
            Surface(onClick = onDelete, shape = CircleShape, color = colors.danger.copy(alpha = 0.1f), modifier = Modifier.size(36.dp)) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.DeleteOutline, contentDescription = "Delete listing", tint = colors.danger, modifier = Modifier.size(18.dp))
                }
            }
        }
        HorizontalDivider(color = colors.border)
    }
}

// MARK: Bookings -----------------------------------------------------------------------------------

// Ongoing comes first: cars that are out right now (see isTripOutNow). The segment index on
// screen is the ordinal here.
private enum class HostBookingSegment(val label: String) { Ongoing("Ongoing"), Requests("Requests"), Upcoming("Upcoming"), Past("Past") }

private fun hostSegmentFor(booking: BookingDto, today: LocalDate): HostBookingSegment {
    val status = booking.status.orEmpty().trim().lowercase()
    val end = runCatching { LocalDate.parse(booking.end_date.orEmpty().take(10)) }.getOrNull()
    return when {
        status == "awaiting_host" -> HostBookingSegment.Requests
        status == "completed" || status == "cancelled" || status == "rejected" || status == "refunded" -> HostBookingSegment.Past
        end != null && end.isBefore(today) -> HostBookingSegment.Past
        isTripOutNow(booking) -> HostBookingSegment.Ongoing
        else -> HostBookingSegment.Upcoming
    }
}

@Composable
fun HostBookingsScreen(
    viewModel: AppViewModel,
    onBack: () -> Unit,
    onOpenConversation: (String) -> Unit = {},
) {
    // A new id (it was "hostBookings"): every booking now waits for approval by default.
    CoachTour(
        id = "hostBookingsApproval",
        steps = listOf(
            CoachStep("hostBookings.segment", "Requests first", "Every booking waits here for your approval unless you turn on Instant Book for a car."),
        ),
    )
    val bookingsState by viewModel.bookingsState.collectAsState()
    val me by viewModel.me.collectAsState()
    val pendingBookingFocus by viewModel.pendingBookingFocus.collectAsState()
    val pendingOngoing by viewModel.pendingHostOngoingBookings.collectAsState()
    val currentUserId = me?.user?.id.orEmpty()
    val listState = rememberLazyListState()
    val colors = LocalHayameColors.current
    // Opens on Ongoing when a car is out, on Requests as before when none is. Bookings are
    // usually loaded already; when they are still on their way the choice is made below.
    var segment by rememberSaveable {
        val carOut = (viewModel.bookingsState.value as? UiState.Success<List<BookingDto>>)?.data.orEmpty().any {
            isHostBooking(it, viewModel.me.value?.user?.id.orEmpty()) &&
                hostSegmentFor(it, LocalDate.now()) == HostBookingSegment.Ongoing
        }
        mutableIntStateOf(if (carOut) HostBookingSegment.Ongoing.ordinal else HostBookingSegment.Requests.ordinal)
    }
    var openingSegmentSettled by rememberSaveable {
        mutableStateOf(viewModel.bookingsState.value.let { it is UiState.Success || it is UiState.Empty })
    }
    var rejectTarget by remember { mutableStateOf<BookingDto?>(null) }
    var highlightedId by remember { mutableStateOf<String?>(null) }
    // Time left on the Ongoing cards moves on while the screen stays open.
    val nowMillis by produceState(System.currentTimeMillis()) {
        while (true) {
            delay(60_000L)
            value = System.currentTimeMillis()
        }
    }

    LaunchedEffect(Unit) { viewModel.loadBookings() }

    val today = LocalDate.now()
    val hostBookings = (bookingsState as? UiState.Success<List<BookingDto>>)
        ?.data
        .orEmpty()
        .filter { isHostBooking(it, currentUserId) }
    val ongoing = hostBookings.filter { hostSegmentFor(it, today) == HostBookingSegment.Ongoing }
        .sortedBy { it.end_date.orEmpty() }
    val requests = hostBookings.filter { hostSegmentFor(it, today) == HostBookingSegment.Requests }
    val upcoming = hostBookings.filter { hostSegmentFor(it, today) == HostBookingSegment.Upcoming }
        .sortedBy { it.start_date.orEmpty() }
    val past = hostBookings.filter { hostSegmentFor(it, today) == HostBookingSegment.Past }
        .sortedByDescending { it.created_at.orEmpty() }
    val shown = when (segment) { 0 -> ongoing; 1 -> requests; 2 -> upcoming; else -> past }
    val isLoading = bookingsState is UiState.Loading || bookingsState is UiState.Idle
    val subtitle = when {
        isLoading -> "Loading your bookings..."
        hostBookings.isEmpty() -> "Requests show up here when guests book your cars."
        requests.isNotEmpty() -> "${requests.size} request${if (requests.size == 1) "" else "s"} waiting for you"
        ongoing.isNotEmpty() -> "${ongoing.size} out now • ${upcoming.size} upcoming • ${past.size} past"
        else -> "${upcoming.size} upcoming • ${past.size} past"
    }

    // With a car out, the screen opens on Ongoing. Decided once, when bookings are in, and
    // never over a segment the host picked or a booking the app was asked to show.
    LaunchedEffect(isLoading, ongoing.isNotEmpty(), pendingBookingFocus) {
        if (openingSegmentSettled || isLoading || bookingsState is UiState.Error) return@LaunchedEffect
        openingSegmentSettled = true
        if (pendingBookingFocus == null && ongoing.isNotEmpty()) segment = HostBookingSegment.Ongoing.ordinal
    }

    // The Home "cars out now" card asked for Ongoing.
    LaunchedEffect(pendingOngoing) {
        if (!pendingOngoing) return@LaunchedEffect
        openingSegmentSettled = true
        segment = HostBookingSegment.Ongoing.ordinal
        viewModel.consumePendingHostOngoingBookings()
    }

    LaunchedEffect(pendingBookingFocus, hostBookings) {
        val bookingId = pendingBookingFocus ?: return@LaunchedEffect
        val booking = hostBookings.firstOrNull { it.id == bookingId } ?: return@LaunchedEffect
        openingSegmentSettled = true
        segment = hostSegmentFor(booking, today).ordinal
        highlightedId = bookingId
        delay(320)
        val list = when (segment) { 0 -> ongoing; 1 -> requests; 2 -> upcoming; else -> past }
        val index = list.indexOfFirst { it.id == bookingId }
        if (index >= 0) listState.animateScrollToItem(index + 2)
        viewModel.consumePendingBookingFocus(bookingId)
    }

    fun messageGuest(booking: BookingDto) {
        val conversationId = booking.conversation_id
        if (!conversationId.isNullOrBlank()) {
            onOpenConversation(conversationId)
        } else if (!booking.renter_id.isNullOrBlank()) {
            viewModel.createConversation(
                hostId = currentUserId.ifBlank { booking.cars?.owner_id.orEmpty() }.takeIf { it.isNotBlank() },
                participantId = booking.renter_id,
                carId = booking.car_id,
            ) { created -> onOpenConversation(created) }
        } else {
            viewModel.showMessage("Guest conversation is not available for this booking.")
        }
    }

    Scaffold(containerColor = colors.pageBackground) { inner ->
        HayameRefreshBox(
            onRefresh = { viewModel.loadBookings() },
            modifier = Modifier.fillMaxSize(),
            indicatorTopPadding = inner.calculateTopPadding(),
        ) {
        LazyColumn(
                state = listState,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(inner)
                    .padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item(key = "bookings-header") {
                    Spacer(modifier = Modifier.height(16.dp))
                    StaggeredAppear(index = 0) { HostPageHeader(title = "Bookings", subtitle = subtitle) }
                }
                item(key = "bookings-segments") {
                    StaggeredAppear(index = 1, modifier = Modifier.coachTarget("hostBookings.segment")) {
                        HostSegmentedControl(
                            segments = listOf("Ongoing" to ongoing.size, "Requests" to requests.size, "Upcoming" to upcoming.size, "Past" to past.size),
                            selected = segment,
                            onSelect = {
                                openingSegmentSettled = true
                                segment = it
                            },
                        )
                    }
                }
                when (val state = bookingsState) {
                    UiState.Loading, UiState.Idle -> items(3, key = { "bookings-skeleton-$it" }) { index ->
                        StaggeredAppear(index = index + 2) { HostRowSkeleton() }
                    }
                    is UiState.Error -> item(key = "bookings-error") {
                        StaggeredAppear(index = 2) { ErrorBlock(state.message, onRetry = { viewModel.loadBookings() }) }
                    }
                    UiState.Empty, is UiState.Success -> {
                        if (shown.isEmpty()) {
                            item(key = "bookings-empty-$segment") {
                                StaggeredAppear(index = 2) {
                                    when (segment) {
                                        0 -> HostEmptyState(Icons.Outlined.DirectionsCar, "No cars out right now", "Cars that are with a renter show here until they are back.")
                                        1 -> HostEmptyState(Icons.Outlined.Inbox, "No requests right now", "New booking requests land here the moment a guest pays. You'll also get a notification.")
                                        2 -> HostEmptyState(Icons.Outlined.EventAvailable, "Nothing upcoming", "Approved trips that haven't started yet will show here.")
                                        else -> HostEmptyState(Icons.Outlined.Schedule, "No past trips yet", "Completed, cancelled and declined trips are kept here.")
                                    }
                                }
                            }
                        } else {
                            items(shown, key = { "booking-$segment-${it.id}" }) { booking ->
                                StaggeredAppear(index = shown.indexOf(booking) + 2) {
                                    if (segment == HostBookingSegment.Ongoing.ordinal) {
                                        HostOngoingCard(
                                            booking = booking,
                                            highlighted = highlightedId == booking.id,
                                            nowMillis = nowMillis,
                                            onMessage = { messageGuest(booking) },
                                        )
                                    } else if (segment == HostBookingSegment.Requests.ordinal) {
                                        HostRequestCard(
                                            booking = booking,
                                            highlighted = highlightedId == booking.id,
                                            onApprove = { viewModel.approveBooking(booking.id) },
                                            onReject = { rejectTarget = booking },
                                            onMessage = { messageGuest(booking) },
                                        )
                                    } else {
                                        HostBookingRow(
                                            booking = booking,
                                            highlighted = highlightedId == booking.id,
                                            onMessage = { messageGuest(booking) },
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
                item(key = "bookings-footer") { Spacer(modifier = Modifier.height(24.dp)) }
            }
        }
    }

    rejectTarget?.let { booking ->
        HostRejectDialog(
            booking = booking,
            onDismiss = { rejectTarget = null },
            onConfirm = { reason ->
                viewModel.rejectBooking(booking.id, reason.ifBlank { "Rejected by host" })
                rejectTarget = null
            },
        )
    }
    @Suppress("UNUSED_EXPRESSION") onBack
}

/** A car that is out now: who has it, the dates in words, how far along the trip is and when it is back. */
@Composable
private fun HostOngoingCard(
    booking: BookingDto,
    highlighted: Boolean,
    nowMillis: Long,
    onMessage: () -> Unit,
) {
    val colors = LocalHayameColors.current
    val carTitle = booking.cars?.title?.trim().takeUnless { it.isNullOrBlank() } ?: "Hayame listing"
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(22.dp))
            .background(colors.cardBackground)
            .border(if (highlighted) 2.dp else 1.dp, if (highlighted) colors.brandBlue else colors.border, RoundedCornerShape(22.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            HostThumbnail(imageUrl = hostBookingImage(booking), width = 84.dp, height = 66.dp, cornerRadius = 14.dp)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(carTitle, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colors.brandNavy, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.Person, contentDescription = null, tint = colors.mutedText, modifier = Modifier.size(13.dp))
                    Text(tripRenterLine(booking), style = MaterialTheme.typography.bodySmall, color = colors.mutedText, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.CalendarMonth, contentDescription = null, tint = colors.brandBlue, modifier = Modifier.size(13.dp))
                    Text(
                        tripDateRangeInWords(booking.start_date, booking.end_date),
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = colors.brandBlue,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            TripProgressBar(tripProgressFraction(booking, nowMillis))
            Text(
                tripReturnLine("Back", booking, nowMillis),
                style = MaterialTheme.typography.bodySmall,
                fontWeight = FontWeight.SemiBold,
                color = colors.mutedText,
            )
        }
        HostCarReceivedNote(booking)
        HostActionChip("Message guest", Icons.Outlined.ChatBubbleOutline, onMessage)
    }
}

@Composable
private fun HostRequestCard(
    booking: BookingDto,
    highlighted: Boolean,
    onApprove: () -> Unit,
    onReject: () -> Unit,
    onMessage: () -> Unit,
) {
    val colors = LocalHayameColors.current
    val renter = booking.renter?.full_name?.trim().takeUnless { it.isNullOrBlank() } ?: "Guest"
    val carTitle = booking.cars?.title?.trim().takeUnless { it.isNullOrBlank() } ?: "Hayame listing"
    val nights = hostNights(booking.start_date, booking.end_date)
    val tripUse = booking.trip_use_address?.trim().takeUnless { it.isNullOrBlank() }
        ?: listOfNotNull(booking.trip_use_city, booking.trip_use_region).joinToString(", ").ifBlank { "Not provided" }
    val canAct = booking.status.equals("awaiting_host", ignoreCase = true) && booking.payment_status.equals("paid", ignoreCase = true)
    val displayStatus = resolveBookingDisplayStatus(booking.status, booking.start_date, booking.end_date)
    val helper = bookingHelperText(displayStatus, BookingDisplayRole.Host, booking.payment_status)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(22.dp))
            .background(colors.cardBackground)
            .border(if (highlighted) 2.dp else 1.dp, if (highlighted) colors.brandBlue else colors.border, RoundedCornerShape(22.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            HostInitialsAvatar(name = renter)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(renter, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colors.brandNavy, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(helper, style = MaterialTheme.typography.bodySmall, color = colors.mutedText, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            Surface(shape = CircleShape, color = colors.warning.copy(alpha = 0.14f)) {
                Row(modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp), horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(modifier = Modifier.size(6.dp).background(colors.warning, CircleShape))
                    Text("Awaiting you", style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, color = colors.warning)
                }
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            HostThumbnail(imageUrl = hostBookingImage(booking), width = 84.dp, height = 66.dp, cornerRadius = 14.dp)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(carTitle, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Bold, color = colors.brandNavy, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.CalendarMonth, contentDescription = null, tint = colors.brandBlue, modifier = Modifier.size(13.dp))
                    Text(
                        "${tripDateRangeInWords(booking.start_date, booking.end_date)} • $nights night${if (nights == 1) "" else "s"}",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = colors.brandBlue,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.Place, contentDescription = null, tint = colors.mutedText, modifier = Modifier.size(13.dp))
                    Text(tripUse, style = MaterialTheme.typography.bodySmall, color = colors.mutedText, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }

        HorizontalDivider(color = colors.border)

        Row(verticalAlignment = Alignment.CenterVertically) {
            Column {
                Text("PAYOUT", style = MaterialTheme.typography.labelSmall, letterSpacing = 0.5.sp, color = colors.mutedText)
                Text(hostCurrency((booking.total_price ?: 0.0).roundToInt()), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colors.brandNavy)
            }
            Spacer(modifier = Modifier.weight(1f))
            Surface(shape = CircleShape, color = if (booking.payment_status.equals("paid", true)) colors.success.copy(alpha = 0.14f) else colors.fieldBackground) {
                Row(modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp), horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        if (booking.payment_status.equals("paid", true)) Icons.Outlined.CheckCircle else Icons.Outlined.HourglassEmpty,
                        contentDescription = null,
                        tint = if (booking.payment_status.equals("paid", true)) colors.success else colors.mutedText,
                        modifier = Modifier.size(12.dp),
                    )
                    Text(
                        if (booking.payment_status.equals("paid", true)) "Paid" else booking.payment_status?.replace("_", " ")?.replaceFirstChar { it.uppercase() } ?: "Pending",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = if (booking.payment_status.equals("paid", true)) colors.success else colors.mutedText,
                    )
                }
            }
        }

        if (canAct) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                HostFlatButton(
                    text = "Reject",
                    modifier = Modifier.weight(1f),
                    container = colors.danger.copy(alpha = 0.12f),
                    content = colors.danger,
                    onClick = onReject,
                )
                HostFlatButton(text = "Approve", icon = Icons.Filled.Check, modifier = Modifier.weight(1.4f), onClick = onApprove)
            }
        }
        HostActionChip("Message guest", Icons.Outlined.ChatBubbleOutline, onMessage)
    }
}

@Composable
private fun HostBookingRow(
    booking: BookingDto,
    highlighted: Boolean,
    onMessage: () -> Unit,
) {
    val colors = LocalHayameColors.current
    val renter = booking.renter?.full_name?.trim().takeUnless { it.isNullOrBlank() } ?: "Guest"
    val carTitle = booking.cars?.title?.trim().takeUnless { it.isNullOrBlank() } ?: "Hayame listing"
    val displayStatus = resolveBookingDisplayStatus(booking.status, booking.start_date, booking.end_date)
    val showPaid = shouldShowCompletedPaidBadge(displayStatus, booking.payment_status)
    val nights = hostNights(booking.start_date, booking.end_date)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .then(if (highlighted) Modifier.border(2.dp, colors.brandBlue, RoundedCornerShape(18.dp)).padding(10.dp) else Modifier),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
            HostThumbnail(imageUrl = hostBookingImage(booking), width = 96.dp, height = 74.dp, cornerRadius = 16.dp)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Text(carTitle, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colors.brandNavy, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.Person, contentDescription = null, tint = colors.mutedText, modifier = Modifier.size(13.dp))
                    Text(renter, style = MaterialTheme.typography.bodySmall, color = colors.mutedText, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.CalendarMonth, contentDescription = null, tint = colors.brandBlue, modifier = Modifier.size(13.dp))
                    Text(
                        "${tripDateRangeInWords(booking.start_date, booking.end_date)} • $nights night${if (nights == 1) "" else "s"}",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = colors.brandBlue,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            BookingStatusBadge(status = displayStatus)
            if (showPaid) BookingPaidBadge()
            Spacer(modifier = Modifier.weight(1f))
            Text(hostCurrency((booking.total_price ?: 0.0).roundToInt()), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colors.brandNavy)
        }
        booking.rejection_reason?.trim()?.takeIf { it.isNotBlank() && displayStatus == BookingDisplayStatus.Rejected }?.let {
            Text("Reason: $it", style = MaterialTheme.typography.bodySmall, color = colors.danger)
        }
        HostCarReceivedNote(booking)
        HostActionChip("Message guest", Icons.Outlined.ChatBubbleOutline, onMessage)
        HorizontalDivider(color = colors.border)
    }
}

/**
 * Where the renter's "I have the car" confirmation stands. Hayame holds the payment until the
 * renter confirms, so this is information only: the host never gets a button to confirm.
 */
@Composable
private fun HostCarReceivedNote(booking: BookingDto) {
    val colors = LocalHayameColors.current
    val confirmed = !booking.carReceivedAt.isNullOrBlank()
    if (!confirmed && !booking.awaitingCarReceived) return
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(colors.fieldBackground, RoundedCornerShape(12.dp))
            .padding(horizontal = 12.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Icon(
            if (confirmed) Icons.Outlined.CheckCircle else Icons.Outlined.HourglassEmpty,
            contentDescription = null,
            tint = if (confirmed) colors.success else colors.warning,
            modifier = Modifier.padding(top = 1.dp).size(15.dp),
        )
        Text(
            if (confirmed) {
                "The renter has the car. See Earnings for your payout."
            } else {
                "Waiting for the renter to confirm they have the car. Ask them to tap \"I have the car\" in the app when you hand over the keys: your payout is released after that."
            },
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.SemiBold,
            color = colors.brandNavy,
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
private fun HostRejectDialog(booking: BookingDto, onDismiss: () -> Unit, onConfirm: (String) -> Unit) {
    val colors = LocalHayameColors.current
    var reason by rememberSaveable(booking.id) { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = colors.cardBackground,
        title = { Text("Decline this request?", color = colors.brandNavy, fontWeight = FontWeight.Bold) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "${booking.renter?.full_name ?: "The guest"} will be refunded in full. You can add a short reason they'll see.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = colors.mutedText,
                )
                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it.take(300) },
                    modifier = Modifier.fillMaxWidth(),
                    placeholder = { Text("Reason (optional)") },
                    minLines = 2,
                    maxLines = 4,
                    shape = RoundedCornerShape(16.dp),
                    colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = colors.brandBlue, unfocusedBorderColor = colors.border),
                )
            }
        },
        confirmButton = {
            TextButton(onClick = { onConfirm(reason.trim()) }) { Text("Decline", color = colors.danger, fontWeight = FontWeight.Bold) }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Keep it", color = colors.brandBlue, fontWeight = FontWeight.Bold) }
        },
    )
}

// MARK: Earnings -----------------------------------------------------------------------------------

@Composable
fun HostEarningsScreen(viewModel: AppViewModel, onBack: () -> Unit, onOpenPayoutDetails: () -> Unit = {}) {
    // A new id (it was "hostEarnings") so hosts who saw the old two-step tour are also
    // shown how payouts work. Steps whose target is not on screen are skipped.
    CoachTour(
        id = "hostEarningsPayouts",
        steps = listOf(
            CoachStep("hostEarnings.month", "This month", "What you've earned so far this month."),
            CoachStep("hostPayouts.earned", "What you earn", "The rental price, plus any delivery, insurance or outside-region charge you set. The service fee and the deposit are not yours."),
            CoachStep("hostPayouts.method", "Where you get paid", "Add your mobile money number or bank account here. Hayame sends your earnings to it, and emails you if it ever changes."),
            CoachStep("hostPayouts.waiting", "When you get paid", "Hayame holds the renter's payment. When you hand over the car, the renter confirms in the app that they have it. Hayame then approves your payout and sends it to your mobile money or bank account, as long as there is no open dispute."),
            CoachStep("hostEarnings.trend", "Six-month trend", "Amber bars are trips still awaiting approval."),
        ),
    )
    val bookingsState by viewModel.bookingsState.collectAsState()
    val me by viewModel.me.collectAsState()
    val currentUserId = me?.user?.id.orEmpty()
    val colors = LocalHayameColors.current
    val payoutsState by viewModel.hostPayouts.collectAsState()
    // The server's figures, once it has answered with payouts switched on. Until then (and
    // whenever that call fails) the screen keeps the figures it works out from the bookings.
    val payoutSummary = payoutsState.summary?.takeIf { it.available }

    LaunchedEffect(Unit) {
        viewModel.loadBookings()
        viewModel.loadHostPayouts()
    }

    val hostBookings = (bookingsState as? UiState.Success<List<BookingDto>>)
        ?.data
        .orEmpty()
        .filter { isHostBooking(it, currentUserId) }
    val earningBookings = hostBookings.filter {
        it.status.equals("awaiting_host", ignoreCase = true) ||
            it.status.equals("confirmed", ignoreCase = true) ||
            it.status.equals("completed", ignoreCase = true)
    }
    val totalEarned = earningBookings.sumOf { (it.total_price ?: 0.0).roundToInt() }
    val pendingPayout = hostBookings
        .filter { it.status.equals("awaiting_host", ignoreCase = true) }
        .sumOf { (it.total_price ?: 0.0).roundToInt() }
    val completedTrips = hostBookings.count { it.status.equals("completed", ignoreCase = true) }
    val monthlySeries = remember(hostBookings) { buildHostMonthlySeries(hostBookings) }
    val thisMonth = monthlySeries.lastOrNull()?.amount ?: 0
    val isLoading = bookingsState is UiState.Loading || bookingsState is UiState.Idle
    val subtitle = when {
        isLoading -> "Adding up your payouts..."
        payoutSummary != null && payoutSummary.totals.earned > 0.0 -> "${hostCedis(payoutSummary.totals.earned)} earned so far"
        earningBookings.isEmpty() -> "Payouts appear here once guests book your cars."
        else -> "${hostCurrency(totalEarned)} across ${earningBookings.size} booking${if (earningBookings.size == 1) "" else "s"}"
    }
    val paidMonths = monthlySeries.count { it.amount > 0 && !it.isPending }

    Scaffold(containerColor = colors.pageBackground) { inner ->
        HayameRefreshBox(
            onRefresh = {
                viewModel.loadBookings()
                viewModel.loadHostPayouts()
            },
            modifier = Modifier.fillMaxSize(),
            indicatorTopPadding = inner.calculateTopPadding(),
        ) {
        LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(inner)
                    .padding(horizontal = 16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item(key = "earnings-header") {
                    Spacer(modifier = Modifier.height(16.dp))
                    StaggeredAppear(index = 0) { HostPageHeader(title = "Earnings", subtitle = subtitle) }
                }
                item(key = "earnings-payout-method") {
                    StaggeredAppear(index = 1, modifier = Modifier.coachTarget("hostPayouts.method")) {
                        when {
                            payoutSummary != null -> HostPayoutMethodCard(method = payoutSummary.method, onEdit = onOpenPayoutDetails)
                            !payoutsState.settled -> HayameShimmerBlock(modifier = Modifier.fillMaxWidth().height(112.dp), cornerRadius = 22.dp)
                            else -> PayoutNoteCard(PayoutUnavailableNote)
                        }
                    }
                }
                when (val state = bookingsState) {
                    UiState.Loading, UiState.Idle -> {
                        item(key = "earnings-skeleton-tiles") {
                            StaggeredAppear(index = 1) {
                                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    repeat(3) { HayameShimmerBlock(modifier = Modifier.weight(1f).height(96.dp), cornerRadius = 18.dp) }
                                }
                            }
                        }
                        item(key = "earnings-skeleton-chart") {
                            StaggeredAppear(index = 2) { HayameShimmerBlock(modifier = Modifier.fillMaxWidth().height(220.dp), cornerRadius = 22.dp) }
                        }
                        items(3, key = { "earnings-skeleton-row-$it" }) { index ->
                            StaggeredAppear(index = index + 3) {
                                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                                    HayameShimmerBlock(modifier = Modifier.size(40.dp), cornerRadius = 12.dp)
                                    HayameShimmerBlock(modifier = Modifier.weight(1f).height(14.dp), cornerRadius = 6.dp)
                                    HayameShimmerBlock(modifier = Modifier.size(width = 70.dp, height = 14.dp), cornerRadius = 6.dp)
                                }
                            }
                        }
                    }
                    is UiState.Error -> item(key = "earnings-error") {
                        StaggeredAppear(index = 1) { ErrorBlock(state.message, onRetry = { viewModel.loadBookings() }) }
                    }
                    UiState.Empty, is UiState.Success -> {
                        item(key = "earnings-tiles") {
                            StaggeredAppear(index = 2) {
                                if (payoutSummary != null) {
                                    // Real figures from the server, in two rows of two.
                                    val totals = payoutSummary.totals
                                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                            HostCedisTile("Total earned", totals.earned, Icons.Outlined.AccountBalanceWallet, colors.brandBlue, Modifier.weight(1f).coachTarget("hostPayouts.earned"))
                                            HostCedisTile("Paid to you", totals.paidOut, Icons.Outlined.CheckCircle, colors.success, Modifier.weight(1f))
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                            HostCedisTile("Waiting to be paid", totals.waiting, Icons.Outlined.HourglassEmpty, colors.warning, Modifier.weight(1f).coachTarget("hostPayouts.waiting"))
                                            HostCedisTile("Held until pick-up", totals.upcoming, Icons.Outlined.EventAvailable, colors.brandNavy, Modifier.weight(1f))
                                        }
                                    }
                                } else {
                                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                        HostStatTileFlat("Total earned", totalEarned, Icons.Outlined.AccountBalanceWallet, colors.brandBlue, Modifier.weight(1f))
                                        HostStatTileFlat("This month", thisMonth, Icons.Outlined.TrendingUp, colors.success, Modifier.weight(1f).coachTarget("hostEarnings.month"))
                                        HostStatTileFlat("Pending", pendingPayout, Icons.Outlined.HourglassEmpty, colors.warning, Modifier.weight(1f))
                                    }
                                }
                            }
                        }
                        item(key = "earnings-chart") {
                            StaggeredAppear(index = 3, modifier = Modifier.coachTarget("hostEarnings.trend")) { HostRevenueChart(series = monthlySeries) }
                        }
                        item(key = "earnings-summary") {
                            StaggeredAppear(index = 4) {
                                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    if (payoutSummary != null) {
                                        // Goes with the chart above: bookings made this month.
                                        HostStatTileFlat("Booked this month", thisMonth, Icons.Outlined.TrendingUp, colors.success, Modifier.weight(1f).coachTarget("hostEarnings.month"))
                                        HostStatTileFlat("Completed trips", completedTrips, Icons.Outlined.CheckCircle, colors.brandNavy, Modifier.weight(1f)) { "$it" }
                                    } else {
                                        HostStatTileFlat("Completed trips", completedTrips, Icons.Outlined.CheckCircle, colors.brandNavy, Modifier.weight(1f)) { "$it" }
                                        HostStatTileFlat("Months paid", paidMonths, Icons.Outlined.ReceiptLong, colors.brandBlue, Modifier.weight(1f)) { "$it" }
                                    }
                                }
                            }
                        }
                        item(key = "earnings-history-title") {
                            StaggeredAppear(index = 5) {
                                Text(
                                    if (payoutSummary != null) "Payments to you" else "Payout history",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = colors.brandNavy,
                                    modifier = Modifier.padding(top = 6.dp),
                                )
                            }
                        }
                        if (payoutSummary != null) {
                            val transfers = payoutSummary.payouts
                            val trips = payoutSummary.lines
                            if (transfers.isEmpty()) {
                                item(key = "earnings-transfers-empty") {
                                    StaggeredAppear(index = 6) {
                                        HostEmptyState(Icons.Outlined.ReceiptLong, "No payments yet", "Each payment we send to your payout account shows here.")
                                    }
                                }
                            } else {
                                items(count = transfers.size, key = { "earnings-transfer-$it" }) { index ->
                                    StaggeredAppear(index = index + 6) { HostPayoutTransferRow(transfers[index]) }
                                }
                            }
                            if (trips.isNotEmpty()) {
                                item(key = "earnings-trips-title") {
                                    Text("Your trips", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colors.brandNavy, modifier = Modifier.padding(top = 6.dp))
                                }
                                items(count = trips.size, key = { "earnings-trip-$it" }) { index ->
                                    HostPayoutLineRow(trips[index])
                                }
                            }
                        } else if (monthlySeries.all { it.amount == 0 }) {
                            item(key = "earnings-empty") {
                                StaggeredAppear(index = 5) {
                                    HostEmptyState(Icons.Outlined.ReceiptLong, "No payouts yet", "Confirmed and completed bookings turn into payouts here, month by month.")
                                }
                            }
                        } else {
                            items(monthlySeries.reversed(), key = { "payout-${it.month}" }) { bucket ->
                                StaggeredAppear(index = monthlySeries.reversed().indexOf(bucket) + 5) { HostPayoutRow(bucket) }
                            }
                        }
                    }
                }
                item(key = "earnings-footer") { Spacer(modifier = Modifier.height(24.dp)) }
            }
        }
    }
    @Suppress("UNUSED_EXPRESSION") onBack
}

@Composable
private fun HostRevenueChart(series: List<HostMonthlyBucket>) {
    val colors = LocalHayameColors.current
    val maxAmount = (series.maxOfOrNull { it.amount } ?: 0).coerceAtLeast(1)
    var revealed by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { revealed = true }
    val progress by animateFloatAsState(if (revealed) 1f else 0f, tween(800, easing = FastOutSlowInEasing), label = "chart-reveal")
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(22.dp))
            .background(colors.cardBackground)
            .border(1.dp, colors.border, RoundedCornerShape(22.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("Revenue trend", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colors.brandNavy)
                Text("Last 6 months", style = MaterialTheme.typography.bodySmall, color = colors.mutedText)
            }
            series.lastOrNull()?.let { current ->
                Text(hostCurrency(current.amount), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colors.brandBlue)
            }
        }
        if (series.all { it.amount == 0 }) {
            Text("Nothing to chart yet. Your first confirmed booking will start the trend.", style = MaterialTheme.typography.bodyMedium, color = colors.mutedText)
        } else {
            Row(
                modifier = Modifier.fillMaxWidth().height(170.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.Bottom,
            ) {
                series.forEachIndexed { index, bucket ->
                    val isCurrent = index == series.lastIndex
                    val fraction = (bucket.amount.toFloat() / maxAmount.toFloat()).coerceIn(0.06f, 1f) * progress
                    Column(modifier = Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height((140f * fraction).coerceAtLeast(8f).dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(
                                    when {
                                        bucket.amount == 0 -> colors.subtleFill
                                        isCurrent -> colors.brandBlue
                                        bucket.isPending -> colors.brandBlue.copy(alpha = 0.45f)
                                        else -> colors.brandBlue.copy(alpha = 0.75f)
                                    },
                                ),
                        )
                        Text(
                            bucket.month,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = if (isCurrent) FontWeight.Bold else FontWeight.SemiBold,
                            color = if (isCurrent) colors.brandNavy else colors.mutedText,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun HostPayoutRow(bucket: HostMonthlyBucket) {
    val colors = LocalHayameColors.current
    val tint = when {
        bucket.amount == 0 -> colors.mutedText
        bucket.isPending -> colors.warning
        else -> colors.success
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(contentAlignment = Alignment.Center, modifier = Modifier.size(40.dp).background(tint.copy(alpha = 0.12f), RoundedCornerShape(12.dp))) {
                Icon(Icons.Outlined.ReceiptLong, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(bucket.month, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Bold, color = colors.brandNavy)
                Text(
                    when {
                        bucket.amount == 0 -> "No bookings"
                        bucket.isPending -> "Includes requests awaiting your approval"
                        else -> "Paid out"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.mutedText,
                )
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(hostCurrency(bucket.amount), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = if (bucket.amount == 0) colors.mutedText else colors.brandNavy)
                Surface(shape = CircleShape, color = tint.copy(alpha = 0.14f)) {
                    Text(
                        when {
                            bucket.amount == 0 -> "Quiet"
                            bucket.isPending -> "Pending"
                            else -> "Paid"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = tint,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
            }
        }
        HorizontalDivider(color = colors.border)
    }
}

// MARK: Payouts from the server --------------------------------------------------------------------

/** Ghana cedis, with pesewas only when there are any: GH₵1,250 or GH₵1,250.50. */
private fun hostCedis(amount: Double, forcePesewas: Boolean = false): String {
    val rounded = Math.round(amount * 100.0) / 100.0
    val digits = if (forcePesewas || rounded != Math.floor(rounded)) 2 else 0
    val format = NumberFormat.getNumberInstance(Locale.US).apply {
        minimumFractionDigits = digits
        maximumFractionDigits = digits
    }
    return "GH₵" + format.format(rounded)
}

/** A money tile for an amount that may carry pesewas; counts up like the other tiles. */
@Composable
private fun HostCedisTile(title: String, amount: Double, icon: ImageVector, tint: Color, modifier: Modifier = Modifier) {
    val pesewas = Math.round(amount * 100.0).coerceIn(0L, Int.MAX_VALUE.toLong()).toInt()
    val showPesewas = pesewas % 100 != 0
    HostStatTileFlat(title, pesewas, icon, tint, modifier) { shown ->
        // Whole cedis while counting up unless the final figure has pesewas.
        if (showPesewas) hostCedis(shown / 100.0, forcePesewas = true) else hostCedis((shown / 100).toDouble())
    }
}

/** Where the host is paid: the saved account with "Change", or a prompt to add one. */
@Composable
private fun HostPayoutMethodCard(method: com.hayame.app.core.network.PayoutMethod?, onEdit: () -> Unit) {
    val colors = LocalHayameColors.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(22.dp))
            .background(colors.cardBackground)
            .border(1.dp, colors.border, RoundedCornerShape(22.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(contentAlignment = Alignment.Center, modifier = Modifier.size(40.dp).background(colors.brandBlue.copy(alpha = 0.12f), RoundedCornerShape(12.dp))) {
                Icon(
                    if (method?.method == com.hayame.app.core.network.PayoutMethodMobileMoney) Icons.Outlined.PhoneIphone else Icons.Outlined.AccountBalance,
                    contentDescription = null,
                    tint = colors.brandBlue,
                    modifier = Modifier.size(20.dp),
                )
            }
            Text("Where you get paid", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colors.brandNavy, modifier = Modifier.weight(1f))
            if (method != null) {
                TextButton(onClick = onEdit) { Text("Change", color = colors.brandBlue, fontWeight = FontWeight.Bold) }
            }
        }
        if (method != null) {
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(
                    method.providerName.ifBlank { if (method.method == com.hayame.app.core.network.PayoutMethodBank) "Bank account" else "Mobile money" },
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.Bold,
                    color = colors.brandNavy,
                )
                if (method.accountNumberMasked.isNotBlank()) {
                    Text(method.accountNumberMasked, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = colors.brandNavy)
                }
                if (method.accountName.isNotBlank()) {
                    Text(method.accountName, style = MaterialTheme.typography.bodyMedium, color = colors.mutedText)
                }
            }
            if (method.nameVerified) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Icon(Icons.Outlined.CheckCircle, contentDescription = null, tint = colors.success, modifier = Modifier.size(15.dp))
                    Text("Name confirmed", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, color = colors.success)
                }
            }
        } else {
            Text(
                "Add a mobile money number or bank account so we can send you your earnings.",
                style = MaterialTheme.typography.bodyMedium,
                color = colors.mutedText,
            )
            HostFlatButton(text = "Add payout details", modifier = Modifier.fillMaxWidth(), onClick = onEdit)
        }
    }
}

/** One line of the two server lists: what it is on the left, the amount and a status pill on the right. */
@Composable
private fun HostPayoutMoneyRow(icon: ImageVector, tint: Color, title: String, subtitle: String, amount: Double, badge: String) {
    val colors = LocalHayameColors.current
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(contentAlignment = Alignment.Center, modifier = Modifier.size(40.dp).background(tint.copy(alpha = 0.12f), RoundedCornerShape(12.dp))) {
                Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Bold, color = colors.brandNavy, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (subtitle.isNotBlank()) {
                    Text(subtitle, style = MaterialTheme.typography.bodySmall, color = colors.mutedText, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(hostCedis(amount), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = colors.brandNavy, maxLines = 1)
                if (badge.isNotBlank()) {
                    Surface(shape = CircleShape, color = tint.copy(alpha = 0.14f)) {
                        Text(
                            badge,
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = tint,
                            maxLines = 1,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                        )
                    }
                }
            }
        }
        HorizontalDivider(color = colors.border)
    }
}

/** A transfer Hayame sent (or tried to send) to the host's payout account. */
@Composable
private fun HostPayoutTransferRow(transfer: com.hayame.app.core.network.PayoutTransfer) {
    val colors = LocalHayameColors.current
    val (label, tint) = when (transfer.status) {
        "paid" -> "Paid" to colors.success
        "processing" -> "Being sent" to colors.brandBlue
        "failed" -> "Did not go through" to colors.danger
        "reversed" -> "Returned" to colors.warning
        else -> "" to colors.mutedText
    }
    HostPayoutMoneyRow(
        icon = Icons.Outlined.ReceiptLong,
        tint = tint,
        title = hostDateLabel(transfer.paidAt ?: transfer.createdAt),
        subtitle = listOfNotNull(transfer.providerName, transfer.accountNumberMasked).filter { it.isNotBlank() }.joinToString(" "),
        amount = transfer.amount,
        badge = label,
    )
}

/** One trip's share of the host's money and where it stands. */
@Composable
private fun HostPayoutLineRow(line: com.hayame.app.core.network.PayoutLine) {
    val colors = LocalHayameColors.current
    val (label, tint) = when (line.state) {
        "paid_out" -> "Paid" to colors.success
        "in_progress" -> "Being sent" to colors.brandBlue
        "ready" -> "Being approved" to colors.brandBlue
        "on_hold" -> "On hold: dispute open" to colors.danger
        "upcoming" -> "Held until pick-up" to colors.mutedText
        else -> "" to colors.mutedText
    }
    val dates = listOfNotNull(line.startDate, line.endDate).map { hostDateLabel(it) }.distinct().joinToString(" to ")
    HostPayoutMoneyRow(
        icon = Icons.Outlined.DirectionsCar,
        tint = tint,
        title = line.carTitle?.takeIf { it.isNotBlank() } ?: "Hayame trip",
        subtitle = dates,
        amount = line.amount,
        badge = label,
    )
}
