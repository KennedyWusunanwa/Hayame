package com.hayame.app.ui.components

import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.delay
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.material3.pulltorefresh.PullToRefreshDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import com.hayame.app.ui.theme.Warning
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import android.content.Context
import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.PagerState
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.IntSize
import coil.compose.AsyncImage
import coil.compose.AsyncImagePainter
import coil.imageLoader
import coil.request.ImageRequest
import coil.size.Precision
import coil.size.Scale
import com.hayame.app.R
import com.hayame.app.core.network.CarDto
import com.hayame.app.ui.theme.LocalHayameColors

@Composable
fun HayameShimmerBlock(
    modifier: Modifier,
    cornerRadius: Dp = 10.dp,
) {
    val colors = LocalHayameColors.current
    val infiniteTransition = rememberInfiniteTransition(label = "shimmer")
    val progress by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1050, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "shimmer_progress",
    )
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(cornerRadius))
            .background(colors.skeletonBase)
            .drawWithContent {
                drawContent()
                val sweepWidth = size.width * 0.8f
                val startX = (size.width + sweepWidth) * progress - sweepWidth
                drawRect(
                    brush = Brush.horizontalGradient(
                        colors = listOf(Color.Transparent, colors.skeletonHighlight, Color.Transparent),
                        startX = startX,
                        endX = startX + sweepWidth,
                    ),
                )
            },
    )
}

@Composable
fun LoadingBlock(label: String = "Loading...") {
    val colors = LocalHayameColors.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        CircularProgressIndicator(color = colors.brandBlue)
        Text(text = label, style = MaterialTheme.typography.bodyMedium, color = colors.mutedText)
    }
}

@Composable
fun ErrorBlock(message: String, retryLabel: String = "Retry", onRetry: () -> Unit) {
    val colors = LocalHayameColors.current
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(
                elevation = 0.dp,
                shape = RoundedCornerShape(16.dp),
                ambientColor = colors.cardShadow,
                spotColor = colors.cardShadow,
            )
            .clip(RoundedCornerShape(16.dp))
            .background(colors.cardBackground)
            .border(1.dp, colors.border, RoundedCornerShape(16.dp))
            .padding(16.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(text = "Something went wrong", style = MaterialTheme.typography.titleMedium, color = colors.brandNavy)
            Text(text = message, style = MaterialTheme.typography.bodyMedium, color = colors.mutedText)
            OutlinedButton(onClick = onRetry) {
                Text(retryLabel)
            }
        }
    }
}

@Composable
fun EmptyBlock(title: String, subtitle: String) {
    val colors = LocalHayameColors.current
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(
                elevation = 0.dp,
                shape = RoundedCornerShape(16.dp),
                ambientColor = colors.cardShadow,
                spotColor = colors.cardShadow,
            )
            .clip(RoundedCornerShape(16.dp))
            .background(colors.cardBackground)
            .border(1.dp, colors.border, RoundedCornerShape(16.dp))
            .padding(16.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(text = title, style = MaterialTheme.typography.titleMedium, color = colors.brandNavy)
            Text(text = subtitle, style = MaterialTheme.typography.bodyMedium, color = colors.mutedText)
        }
    }
}

private fun resolvedCarImageUrl(car: CarDto): String? {
    val primary = RemoteImageUrlResolver.resolve(car.image_url)
    if (!primary.isNullOrBlank()) return primary
    return car.car_photos
        ?.asSequence()
        ?.mapNotNull { RemoteImageUrlResolver.resolve(it.url) }
        ?.firstOrNull()
}

@Composable
fun SectionHeader(title: String, action: String? = null, onAction: (() -> Unit)? = null) {
    val colors = LocalHayameColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold), color = colors.brandNavy)
        Spacer(modifier = Modifier.weight(1f))
        if (action != null && onAction != null) {
            TextButton(onClick = onAction) {
                Text(action, color = colors.brandBlue, fontWeight = FontWeight.Bold)
            }
        }
    }
}

// Skeleton placeholder composables matching iOS patterns

@Composable
fun BookingPlaceholderCard() {
    val colors = LocalHayameColors.current
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(0.dp, RoundedCornerShape(16.dp), false, colors.cardShadow, colors.cardShadow)
            .clip(RoundedCornerShape(16.dp))
            .background(colors.cardBackground)
            .border(1.dp, colors.border, RoundedCornerShape(16.dp))
            .padding(14.dp),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    HayameShimmerBlock(modifier = Modifier.size(width = 132.dp, height = 15.dp), cornerRadius = 6.dp)
                    HayameShimmerBlock(modifier = Modifier.size(width = 170.dp, height = 12.dp), cornerRadius = 6.dp)
                }
                HayameShimmerBlock(modifier = Modifier.size(width = 72.dp, height = 22.dp), cornerRadius = 11.dp)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                HayameShimmerBlock(modifier = Modifier.size(width = 120.dp, height = 11.dp), cornerRadius = 6.dp)
                HayameShimmerBlock(modifier = Modifier.size(width = 84.dp, height = 11.dp), cornerRadius = 6.dp)
            }
        }
    }
}

@Composable
fun ConversationPlaceholderRow() {
    val colors = LocalHayameColors.current
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(0.dp, RoundedCornerShape(16.dp), false, colors.cardShadow, colors.cardShadow)
            .clip(RoundedCornerShape(16.dp))
            .background(colors.cardBackground)
            .border(1.dp, colors.border, RoundedCornerShape(16.dp))
            .padding(14.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            HayameShimmerBlock(modifier = Modifier.size(48.dp), cornerRadius = 24.dp)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                HayameShimmerBlock(modifier = Modifier.size(width = 118.dp, height = 13.dp), cornerRadius = 6.dp)
                HayameShimmerBlock(modifier = Modifier.size(width = 188.dp, height = 11.dp), cornerRadius = 6.dp)
            }
            HayameShimmerBlock(modifier = Modifier.size(width = 34.dp, height = 10.dp), cornerRadius = 5.dp)
        }
    }
}

@Composable
fun HostListingPlaceholderRow() {
    val colors = LocalHayameColors.current
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(0.dp, RoundedCornerShape(14.dp), false, colors.cardShadow, colors.cardShadow)
            .clip(RoundedCornerShape(14.dp))
            .background(colors.cardBackground)
            .border(1.dp, colors.border, RoundedCornerShape(14.dp))
            .padding(14.dp),
    ) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                HayameShimmerBlock(modifier = Modifier.size(width = 154.dp, height = 14.dp), cornerRadius = 6.dp)
                HayameShimmerBlock(modifier = Modifier.size(width = 120.dp, height = 12.dp), cornerRadius = 6.dp)
            }
            HayameShimmerBlock(modifier = Modifier.size(width = 84.dp, height = 20.dp), cornerRadius = 10.dp)
        }
    }
}

@Composable
fun ExploreListRowPlaceholder() {
    val colors = LocalHayameColors.current
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .shadow(0.dp, RoundedCornerShape(16.dp), false, colors.cardShadow, colors.cardShadow)
            .clip(RoundedCornerShape(16.dp))
            .background(colors.cardBackground)
            .border(1.dp, colors.border, RoundedCornerShape(16.dp))
            .padding(12.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            HayameShimmerBlock(modifier = Modifier.size(width = 94.dp, height = 72.dp), cornerRadius = 12.dp)
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                HayameShimmerBlock(modifier = Modifier.size(width = 150.dp, height = 14.dp), cornerRadius = 6.dp)
                HayameShimmerBlock(modifier = Modifier.size(width = 110.dp, height = 12.dp), cornerRadius = 6.dp)
                HayameShimmerBlock(modifier = Modifier.size(width = 84.dp, height = 12.dp), cornerRadius = 6.dp)
            }
        }
    }
}

/**
 * Pull down to refresh, in brand colours. [onRefresh] starts the reloads; the
 * spinner shows for at least a moment and then until [isBusy] reports done
 * (capped, so a slow network never leaves it spinning).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HayameRefreshBox(
    onRefresh: () -> Unit,
    modifier: Modifier = Modifier,
    indicatorTopPadding: Dp = 0.dp,
    isBusy: () -> Boolean = { false },
    content: @Composable BoxScope.() -> Unit,
) {
    val colors = LocalHayameColors.current
    var refreshing by remember { mutableStateOf(false) }
    val state = rememberPullToRefreshState()
    LaunchedEffect(refreshing) {
        if (!refreshing) return@LaunchedEffect
        delay(700)
        withTimeoutOrNull(8_000) { snapshotFlow { isBusy() }.first { !it } }
        refreshing = false
    }
    PullToRefreshBox(
        isRefreshing = refreshing,
        onRefresh = {
            refreshing = true
            onRefresh()
        },
        modifier = modifier,
        state = state,
        indicator = {
            PullToRefreshDefaults.Indicator(
                state = state,
                isRefreshing = refreshing,
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(top = indicatorTopPadding),
                containerColor = colors.cardBackground,
                color = colors.brandBlue,
            )
        },
        content = content,
    )
}

// MARK: Gallery photos ----------------------------------------------------------------------------

private const val GALLERY_PHOTO_FADE_MILLIS = 200

@Volatile
private var hayameLogoMask: ImageBitmap? = null

/**
 * The Hayame logo as a tintable shape, for photo placeholders and watermarks. Decoded once
 * at half size and kept: decoding the full artwork again each time a gallery page is
 * composed would stutter the swipe.
 */
@Composable
fun rememberHayameLogoMask(): ImageBitmap {
    val resources = LocalContext.current.resources
    return remember {
        hayameLogoMask ?: BitmapFactory
            .decodeResource(resources, R.drawable.splash_wordmark, BitmapFactory.Options().apply { inSampleSize = 2 })
            .asImageBitmap()
            .also { hayameLogoMask = it }
    }
}

/**
 * What a gallery photo shows until it is ready: the Hayame logo, faint and centred, with a
 * small loading wheel under it. With [loading] off (the photo failed) only the logo stays.
 * [showLogo] off keeps just the wheel, for a screen that already draws the logo itself.
 */
@Composable
fun HayamePhotoPlaceholder(
    loading: Boolean,
    modifier: Modifier = Modifier,
    background: Color = LocalHayameColors.current.brandLight,
    logoTint: Color = LocalHayameColors.current.brandBlue,
    showLogo: Boolean = true,
    logoWidth: Dp = 140.dp,
) {
    val logo = rememberHayameLogoMask()
    val logoHeight = logoWidth * (logo.height.toFloat() / logo.width.toFloat())
    Box(modifier = modifier.fillMaxSize().background(background)) {
        if (showLogo) {
            Image(
                bitmap = logo,
                contentDescription = null,
                modifier = Modifier.align(Alignment.Center).width(logoWidth).height(logoHeight),
                alpha = 0.18f,
                colorFilter = ColorFilter.tint(logoTint),
            )
        }
        if (loading) {
            CircularProgressIndicator(
                color = LocalHayameColors.current.brandBlue,
                strokeWidth = 2.dp,
                modifier = Modifier
                    .align(Alignment.Center)
                    .offset(y = logoHeight / 2 + 26.dp)
                    .size(22.dp),
            )
        }
    }
}

/**
 * One request shape for a gallery photo, used by the page that draws it and by the preloader,
 * so a preloaded photo is found in memory. Decoded no larger than [sizePx], the space it fills.
 */
private fun galleryPhotoRequest(context: Context, url: String, sizePx: IntSize, crop: Boolean): ImageRequest =
    ImageRequest.Builder(context)
        .data(url)
        .size(sizePx.width.coerceAtLeast(1), sizePx.height.coerceAtLeast(1))
        .scale(if (crop) Scale.FILL else Scale.FIT)
        .precision(Precision.INEXACT)
        .crossfade(GALLERY_PHOTO_FADE_MILLIS)
        .build()

/**
 * One page of a photo gallery. It always fills the space it is given, so the pager never
 * re-lays out when a photo arrives mid-swipe: the placeholder sits underneath and the photo
 * fades in over it.
 */
@Composable
fun GalleryPhoto(
    url: String,
    sizePx: IntSize,
    crop: Boolean,
    modifier: Modifier = Modifier,
    background: Color = LocalHayameColors.current.brandLight,
    logoTint: Color = LocalHayameColors.current.brandBlue,
    showLogo: Boolean = true,
    logoWidth: Dp = 140.dp,
) {
    val context = LocalContext.current
    val request = remember(context, url, sizePx, crop) { galleryPhotoRequest(context, url, sizePx, crop) }
    // The wheel turns until the photo is ready or has failed, never after.
    var loading by remember(url) { mutableStateOf(true) }
    Box(modifier = modifier) {
        HayamePhotoPlaceholder(
            loading = loading,
            background = background,
            logoTint = logoTint,
            showLogo = showLogo,
            logoWidth = logoWidth,
        )
        AsyncImage(
            model = request,
            contentDescription = null,
            modifier = Modifier.fillMaxSize(),
            contentScale = if (crop) ContentScale.Crop else ContentScale.Fit,
            onState = { state ->
                loading = state !is AsyncImagePainter.State.Success && state !is AsyncImagePainter.State.Error
            },
        )
    }
}

/**
 * Fetches the photo two pages ahead of the one the pager rests on, so it is ready before the
 * swipe reaches it. The direct neighbours are loaded by the pager itself, which keeps one
 * page composed on each side.
 */
@Composable
fun GalleryPreloadEffect(pagerState: PagerState, urls: List<String>, sizePx: IntSize, crop: Boolean) {
    val context = LocalContext.current
    LaunchedEffect(pagerState, urls, sizePx, crop) {
        snapshotFlow { pagerState.settledPage }.collect { page ->
            val url = urls.getOrNull(page + 2)?.takeIf { it.isNotBlank() } ?: return@collect
            context.imageLoader.enqueue(galleryPhotoRequest(context, url, sizePx, crop))
        }
    }
}
