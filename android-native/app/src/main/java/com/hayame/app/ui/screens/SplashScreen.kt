package com.hayame.app.ui.screens

import android.app.Activity
import android.os.Build
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import kotlin.math.roundToInt
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.layout
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import com.hayame.app.R
import com.hayame.app.ui.seasonal.SeasonalOrnament
import com.hayame.app.ui.seasonal.SeasonalParticles
import com.hayame.app.ui.seasonal.SeasonalSnowDrift
import com.hayame.app.ui.seasonal.SeasonalSnowfall
import com.hayame.app.ui.seasonal.SeasonalStringLights
import com.hayame.app.ui.seasonal.SeasonalThemeStore
import com.hayame.app.ui.theme.ManropeFamily
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.material3.Text
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.sp
import com.hayame.app.ui.theme.LocalDarkMode
import com.hayame.app.ui.theme.LocalHayameColors
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

// Splash: a drifting brand field with soft bokeh, a glow and two quiet rings.
// Streaks of light cross the screen, the letters of the HAYAME wordmark fly in
// from the left one group after another (the last one leading), the car glides
// in after them and eases to a stop with no overshoot, and a glint sweeps over
// the finished logo. Every piece is cut from the one logo bitmap by clipping. The
// first frame matches the window background, so the system splash hands over
// without a flash.

/** Seconds from the first frame. */
private object SplashTimeline {
    /** Light streaks: each takes [STREAK_DURATION], staggered by up to [STREAK_STAGGER]. */
    const val STREAKS_START = 0.05f
    const val STREAK_DURATION = 0.55f
    const val STREAK_STAGGER = 0.36f

    /** Word pieces: piece i (0 = H .. 3 = E) starts at WORD_START + (3 - i) * WORD_STAGGER. */
    const val WORD_START = 0.25f
    const val WORD_STAGGER = 0.075f
    const val WORD_DURATION = 0.7f
    /** How far a word piece travels, in logo widths. */
    const val WORD_TRAVEL = 1.1f

    const val CAR_START = 0.45f
    const val CAR_DURATION = 1.35f
    const val CAR_TRAVEL = 1.5f

    const val GLINT_START = 1.75f
    const val GLINT_DURATION = 0.7f

    const val DOTS_START = 0.9f

    /** Everything after this is ambient: breathing, bokeh, rings. */
    const val SETTLE = 2.5f
}

/** Copies drawn behind a moving piece to make its motion trail. */
private const val TrailCopies = 12

/** One streak of light: height from the screen centre in logo heights, delay 0..1 of the stagger, length in screen widths. */
private class SplashStreak(val offset: Float, val delay: Float, val length: Float, val thickness: Float, val sky: Boolean)

private val SplashStreaks = listOf(
    SplashStreak(offset = -0.86f, delay = 0.50f, length = 0.34f, thickness = 1.5f, sky = true),
    SplashStreak(offset = -0.58f, delay = 0.00f, length = 0.46f, thickness = 2.0f, sky = false),
    SplashStreak(offset = -0.24f, delay = 0.83f, length = 0.30f, thickness = 1.5f, sky = false),
    SplashStreak(offset = 0.06f, delay = 0.33f, length = 0.52f, thickness = 2.5f, sky = true),
    SplashStreak(offset = 0.36f, delay = 1.00f, length = 0.36f, thickness = 1.5f, sky = false),
    SplashStreak(offset = 0.62f, delay = 0.17f, length = 0.42f, thickness = 2.0f, sky = true),
    SplashStreak(offset = 0.90f, delay = 0.67f, length = 0.28f, thickness = 1.5f, sky = false),
)

private val SplashSky = Color(0xFFBFE6FF)

private val SplashLightField = listOf(Color(0xFF29A3F5), Color(0xFF148AE6), Color(0xFF0D70CC))
private val SplashDarkField = listOf(Color(0xFF0D2A49), Color(0xFF081A2E), Color(0xFF03101D))

@Composable
fun SplashScreen() {
    val context = LocalContext.current
    val appColors = LocalHayameColors.current
    val darkMode = LocalDarkMode.current
    val field = if (darkMode) SplashDarkField else SplashLightField
    val accent = if (darkMode) Color(0xFF4DB3FF) else Color.White
    val reduceMotion = remember {
        runCatching {
            android.provider.Settings.Global.getFloat(
                context.contentResolver,
                android.provider.Settings.Global.ANIMATOR_DURATION_SCALE,
                1f,
            ) == 0f
        }.getOrDefault(false)
    }

    SplashSystemBars(top = field.first(), bottom = field.last(), appColors = appColors, darkMode = darkMode)

    // One clock drives every layer, so each launch plays the same way.
    val clock = produceState(initialValue = if (reduceMotion) 10f else 0f) {
        if (reduceMotion) return@produceState
        val start = withFrameNanos { it }
        while (true) {
            withFrameNanos { now -> value = (now - start) / 1_000_000_000f }
        }
    }
    val time by clock
    // A seasonal theme, if one is on. Read from the list cached on the device, so
    // it is known before the first frame and before any network call.
    val seasonal = SeasonalThemeStore.active

    val bokeh = remember {
        listOf(
            SplashBokeh(0.16f, 0.18f, 0.32f, 0.07f, 22f, 0.0f),
            SplashBokeh(0.84f, 0.12f, 0.24f, 0.08f, 18f, 0.6f),
            SplashBokeh(0.90f, 0.46f, 0.42f, 0.05f, 28f, 1.2f),
            SplashBokeh(0.10f, 0.62f, 0.36f, 0.06f, 24f, 1.8f),
            SplashBokeh(0.74f, 0.82f, 0.28f, 0.07f, 20f, 2.4f),
            SplashBokeh(0.30f, 0.88f, 0.22f, 0.06f, 16f, 3.0f),
            SplashBokeh(0.50f, 0.30f, 0.18f, 0.06f, 14f, 3.6f),
        )
    }

    // Slow breathing used by the glow, the bokeh and the settled logo.
    val breath = if (reduceMotion) 0.5f else (1f - cos(time * 2f * PI.toFloat() / 5.6f)) / 2f
    // Gradient direction swings gently from vertical toward diagonal and back.
    val sway = if (reduceMotion) 0f else (1f - cos(time * 2f * PI.toFloat() / 16f)) / 2f

    // Always cover the whole window, even while the app's padding kicks in under
    // the exit zoom, so no strip of page colour shows behind the system bars.
    var originInWindow by remember { mutableStateOf(Offset.Zero) }
    val rootView = LocalView.current.rootView
    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .onGloballyPositioned { originInWindow = it.positionInWindow() }
            .layout { measurable, constraints ->
                val width = if (rootView.width > 0) maxOf(rootView.width, constraints.maxWidth) else constraints.maxWidth
                val height = if (rootView.height > 0) maxOf(rootView.height, constraints.maxHeight) else constraints.maxHeight
                val placeable = measurable.measure(Constraints.fixed(width, height))
                layout(constraints.maxWidth, constraints.maxHeight) {
                    placeable.place(-originInWindow.x.roundToInt(), -originInWindow.y.roundToInt())
                }
            },
    ) {
        val logoWidth = (maxWidth * 0.62f).coerceIn(230.dp, 300.dp)

        Canvas(modifier = Modifier.fillMaxSize()) {
            val w = size.width
            val h = size.height
            val minSide = size.minDimension

            drawRect(
                brush = Brush.linearGradient(
                    colors = field,
                    start = Offset(w * 0.5f * (1f - sway), 0f),
                    end = Offset(w * (0.5f + 0.5f * sway), h),
                ),
            )

            // Soft off-centre light so the field reads as depth, not a flat fill.
            val lightCenter = Offset(w * 0.5f, h * 0.38f)
            val lightRadius = minSide * (0.78f + 0.17f * sway)
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(Color.White.copy(alpha = if (darkMode) 0.05f else 0.14f), Color.Transparent),
                    center = lightCenter,
                    radius = lightRadius,
                ),
                radius = lightRadius,
                center = lightCenter,
            )

            bokeh.forEach { dot ->
                val phase = time * 2f * PI.toFloat() / (6.4f + dot.phase) + dot.phase
                val dy = sin(phase) * dot.drift * density
                val scale = 0.94f + 0.12f * ((sin(phase) + 1f) / 2f)
                val radius = dot.size * w * 0.5f * scale
                val c = Offset(dot.x * w, dot.y * h + dy)
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(Color.White.copy(alpha = dot.opacity), Color.White.copy(alpha = dot.opacity * 0.4f), Color.Transparent),
                        center = c,
                        radius = radius,
                    ),
                    radius = radius,
                    center = c,
                )
            }

            val center = Offset(w / 2f, h / 2f)
            // Large diffuse glow behind the logo.
            val glowRadius = 170.dp.toPx() * (0.96f + 0.10f * breath)
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(accent.copy(alpha = if (darkMode) 0.26f else 0.16f), Color.Transparent),
                    center = center,
                    radius = glowRadius,
                ),
                radius = glowRadius,
                center = center,
            )

            // Two quiet rings that keep expanding.
            if (!reduceMotion) {
                for (i in 0 until 2) {
                    val local = time - i * 1.5f
                    if (local < 0f) continue
                    val p = (local % 3.4f) / 3.4f
                    val eased = 1f - (1f - p).pow(3)
                    val baseRadius = 84.dp.toPx()
                    drawCircle(
                        color = accent.copy(alpha = (1f - eased) * if (darkMode) 0.34f else 0.26f),
                        radius = baseRadius * (0.8f + 1.5f * eased),
                        center = center,
                        style = Stroke(width = 1.2.dp.toPx()),
                    )
                }
            }

            // Thin streaks of light crossing left to right, at heights spread around the logo.
            if (!reduceMotion && time < SplashTimeline.STREAKS_START + SplashTimeline.STREAK_STAGGER + SplashTimeline.STREAK_DURATION) {
                val logoHeightPx = logoWidth.toPx() * (WordmarkGeometry.DESIGN_HEIGHT / WordmarkGeometry.DESIGN_WIDTH)
                SplashStreaks.forEach { streak ->
                    val start = SplashTimeline.STREAKS_START + streak.delay * SplashTimeline.STREAK_STAGGER
                    val q = (time - start) / SplashTimeline.STREAK_DURATION
                    if (q <= 0f || q >= 1f) return@forEach
                    val length = streak.length * w
                    val head = (w + length) * q
                    val tail = head - length
                    val y = center.y + streak.offset * logoHeightPx
                    val tint = if (streak.sky) SplashSky else Color.White
                    // Quick in, quick out, so a streak neither pops on nor stops dead.
                    val fade = (q * 6f).coerceAtMost(1f) * ((1f - q) * 6f).coerceAtMost(1f)
                    drawLine(
                        brush = Brush.horizontalGradient(
                            colors = listOf(tint.copy(alpha = 0f), tint.copy(alpha = 0.85f * fade)),
                            startX = tail,
                            endX = head,
                        ),
                        start = Offset(tail, y),
                        end = Offset(head, y),
                        strokeWidth = streak.thickness.dp.toPx(),
                        cap = StrokeCap.Round,
                    )
                }
            }
        }

        // Palm trees stand in from both sides, low in the frame so the logo keeps clear
        // space. They grow up from the ground as the splash opens, then sway. One flat,
        // pale layer in both appearances: soft white on light mode's blue, a dim sky
        // blue on dark mode's navy.
        val palmTint = if (darkMode) Color(0xFF4DB3FF) else Color.White
        Canvas(
            modifier = Modifier
                .fillMaxSize()
                .graphicsLayer {
                    alpha = if (darkMode) 0.10f else 0.13f
                    // Offscreen, so overlapping fronds do not double up.
                    compositingStrategy = CompositingStrategy.Offscreen
                },
        ) {
            val scale = size.width / PalmGridWidth
            SplashPalmTrees.forEach { palm ->
                val grown = if (reduceMotion) 1f else easeOutCubic(((time - palm.delay) / 1.1f).coerceIn(0f, 1f))
                if (grown <= 0f) return@forEach
                val swayDegrees = if (reduceMotion) 0f else sin(time * 1.1f + palm.phase) * 1.3f * grown
                // The foot of the tree, on the bottom edge: it grows and sways about this point.
                val foot = Offset(palm.baseX * scale, size.height)
                withTransform({
                    rotate(swayDegrees, pivot = foot)
                    scale(grown, grown, pivot = foot)
                    translate(left = 0f, top = size.height - PalmGridHeight * scale)
                    scale(scale, scale, pivot = Offset.Zero)
                }) {
                    drawPath(palmPath(palm), color = palmTint)
                }
            }
        }

        if (seasonal != null) {
            if (seasonal.spec.particles == SeasonalParticles.SNOW) {
                SeasonalSnowfall(
                    time = clock,
                    color = seasonal.spec.palette.particle,
                    modifier = Modifier.fillMaxSize(),
                    count = 60,
                    seed = 29,
                )
            }
            if (SeasonalOrnament.SNOW_DRIFT in seasonal.spec.ornaments) {
                // The drift settles in from below as the splash opens.
                val risen = if (reduceMotion) 1f else easeOutCubic(((time - 0.15f) / 1.0f).coerceIn(0f, 1f))
                SeasonalSnowDrift(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .graphicsLayer { translationY = (1f - risen) * size.height },
                )
            }
        }

        // The settled logo breathes; it eases into that so nothing jumps at the hand-over.
        val settle = if (reduceMotion) 1f else ((time - SplashTimeline.SETTLE) / 0.8f).coerceIn(0f, 1f)
        val logoBreath = 1f + (0.025f * breath - 0.005f) * settle
        Box(
            modifier = Modifier
                .align(Alignment.Center)
                .graphicsLayer {
                    scaleX = logoBreath
                    scaleY = logoBreath
                },
        ) {
            WordmarkReveal(width = logoWidth, time = time, darkMode = darkMode, reduceMotion = reduceMotion)
        }

        if (seasonal != null) {
            if (SeasonalOrnament.STRING_LIGHTS in seasonal.spec.ornaments) {
                val statusBar = with(LocalDensity.current) { splashStatusBarHeightPx(context).toDp() }
                val lightsIn = if (reduceMotion) 1f else ((time - 0.2f) / 0.6f).coerceIn(0f, 1f)
                SeasonalStringLights(
                    time = clock,
                    animate = !reduceMotion,
                    palette = seasonal.spec.palette,
                    wire = if (darkMode) Color(0xFF3C6E96) else Color(0xFF0A3A66),
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .padding(top = statusBar + 4.dp)
                        .fillMaxWidth()
                        .height(36.dp)
                        .graphicsLayer { alpha = lightsIn },
                    scale = 1.45f,
                )
            }
            // The greeting arrives once the car has settled into the logo.
            val greetingIn = if (reduceMotion) 1f else easeOutCubic(((time - 1.9f) / 0.6f).coerceIn(0f, 1f))
            val logoHeight = logoWidth * (WordmarkGeometry.DESIGN_HEIGHT / WordmarkGeometry.DESIGN_WIDTH)
            Text(
                text = seasonal.greeting,
                color = Color.White,
                fontFamily = ManropeFamily,
                fontWeight = FontWeight.Bold,
                fontSize = 21.sp,
                letterSpacing = 0.3.sp,
                textAlign = TextAlign.Center,
                maxLines = 1,
                modifier = Modifier
                    .align(Alignment.Center)
                    .offset(y = logoHeight / 2 + 30.dp)
                    .graphicsLayer {
                        alpha = greetingIn
                        translationY = (1f - greetingIn) * 10.dp.toPx()
                    },
            )
        }

        val dotsAlpha = if (reduceMotion) 1f else ((time - SplashTimeline.DOTS_START) / 0.4f).coerceIn(0f, 1f)
        Row(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 96.dp)
                .graphicsLayer { alpha = dotsAlpha },
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            for (i in 0 until 3) {
                val wave = if (reduceMotion) 1f else (sin((time - i * 0.2f) * PI.toFloat() / 0.7f) + 1f) / 2f
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .graphicsLayer {
                            val s = 0.82f + 0.18f * wave
                            scaleX = s
                            scaleY = s
                            alpha = 0.32f + 0.63f * wave
                        }
                        .background(Color.White, CircleShape),
                )
            }
        }
    }
}

/** The status bar's height, read from the system because the splash draws under it. */
private fun splashStatusBarHeightPx(context: android.content.Context): Int {
    val id = context.resources.getIdentifier("status_bar_height", "dimen", "android")
    return if (id > 0) context.resources.getDimensionPixelSize(id) else (24 * context.resources.displayMetrics.density).roundToInt()
}

/** Keeps the status and navigation bars on the splash field while it shows. */
@Composable
private fun SplashSystemBars(top: Color, bottom: Color, appColors: com.hayame.app.ui.theme.HayameColors, darkMode: Boolean) {
    val activity = LocalContext.current as? Activity
    val window = activity?.window

    fun apply() {
        if (window == null) return
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = top.toArgb()
        window.navigationBarColor = bottom.toArgb()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.navigationBarDividerColor = bottom.toArgb()
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
            window.isStatusBarContrastEnforced = false
        }
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }
    }

    SideEffect { apply() }

    LaunchedEffect(window) {
        while (window != null) {
            apply()
            kotlinx.coroutines.delay(120)
        }
    }

    DisposableEffect(window, appColors, darkMode) {
        apply()
        onDispose {
            if (window != null) {
                WindowCompat.setDecorFitsSystemWindows(window, true)
                window.statusBarColor = appColors.pageBackground.toArgb()
                val navigationBarColor = appColors.cardBackground.toArgb()
                window.navigationBarColor = navigationBarColor
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    window.navigationBarDividerColor = navigationBarColor
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    window.isNavigationBarContrastEnforced = false
                    window.isStatusBarContrastEnforced = false
                }
                WindowCompat.getInsetsController(window, window.decorView).apply {
                    isAppearanceLightStatusBars = !darkMode
                    isAppearanceLightNavigationBars = !darkMode
                }
            }
        }
    }
}

private data class SplashBokeh(
    val x: Float,
    val y: Float,
    val size: Float,
    val opacity: Float,
    val drift: Float,
    val phase: Float,
)

// MARK: Wordmark reveal ---------------------------------------------------------------------------

/**
 * The logo arriving. The one bitmap is cut into five pieces by clipping: the car (everything
 * above the split) and the word in four pieces, H, AYA, M and E. The word pieces fly in from
 * the left with the last piece leading, each stretched and trailing copies of itself while it
 * is fast; the car glides in and eases to a stop; then a glint crosses the finished logo.
 */
@Composable
private fun WordmarkReveal(width: Dp, time: Float, darkMode: Boolean, reduceMotion: Boolean) {
    val height = width * (WordmarkGeometry.DESIGN_HEIGHT / WordmarkGeometry.DESIGN_WIDTH)
    val logo = painterResource(id = R.drawable.splash_wordmark)
    val white = remember { ColorFilter.tint(Color.White) }

    if (reduceMotion) {
        Image(
            painter = logo,
            contentDescription = "Hayame",
            colorFilter = white,
            contentScale = ContentScale.FillBounds,
            modifier = Modifier.size(width, height),
        )
        return
    }

    val glint = (time - SplashTimeline.GLINT_START) / SplashTimeline.GLINT_DURATION
    val glinting = glint > 0f && glint < 1f
    val glintColor = if (darkMode) Color(0xFF4DB3FF) else Color(0xFF7CC8FF)

    Box(modifier = Modifier.size(width, height)) {
        if (!glinting) {
            // No layer here, so the pieces can be drawn far outside the logo's own box.
            Canvas(modifier = Modifier.matchParentSize()) {
                val scale = size.width / WordmarkGeometry.DESIGN_WIDTH
                val splitY = WordmarkGeometry.CAR_SPLIT_Y * scale

                // Word pieces first, the car over them.
                for (i in 0 until WordmarkGeometry.WORD_CUTS.size - 1) {
                    val start = SplashTimeline.WORD_START + (3 - i) * SplashTimeline.WORD_STAGGER
                    val p = ((time - start) / SplashTimeline.WORD_DURATION).coerceIn(0f, 1f)
                    drawFlyingPiece(
                        painter = logo,
                        tint = white,
                        piece = Rect(
                            left = WordmarkGeometry.WORD_CUTS[i] * scale,
                            top = splitY,
                            right = WordmarkGeometry.WORD_CUTS[i + 1] * scale,
                            bottom = size.height,
                        ),
                        progress = p,
                        eased = easeOutExpo(p),
                        speed = (1f - p).pow(1.6f),
                        travel = SplashTimeline.WORD_TRAVEL * size.width,
                    )
                }

                val carP = ((time - SplashTimeline.CAR_START) / SplashTimeline.CAR_DURATION).coerceIn(0f, 1f)
                drawFlyingPiece(
                    painter = logo,
                    tint = white,
                    piece = Rect(left = 0f, top = 0f, right = size.width, bottom = splitY),
                    progress = carP,
                    // A long glide that never passes its place.
                    eased = easeOutQuint(carP),
                    speed = (1f - carP).pow(4),
                    travel = SplashTimeline.CAR_TRAVEL * size.width,
                )
            }
        } else {
            // Everything is in place by now (the car is within a hair of home and has no trail
            // left). The whole logo goes into its own offscreen layer
            // so the glint can be painted only where the logo has ink.
            Canvas(
                modifier = Modifier
                    .matchParentSize()
                    .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen },
            ) {
                with(logo) { draw(size = size, colorFilter = white) }

                val band = size.width * 0.30f
                val slant = size.height * 0.55f
                val sweep = easeInOutCubic(glint)
                // The band leans forward: its top edge is ahead of its bottom edge.
                val x = -band - slant + (size.width + 2f * band + slant) * sweep
                val strength = (glint * 5f).coerceAtMost(1f) * ((1f - glint) * 5f).coerceAtMost(1f)
                drawRect(
                    brush = Brush.linearGradient(
                        colors = listOf(Color.Transparent, glintColor.copy(alpha = 0.85f * strength), Color.Transparent),
                        start = Offset(x, size.height),
                        end = Offset(x + band, size.height - band * (slant / size.height)),
                    ),
                    blendMode = BlendMode.SrcAtop,
                )
            }
        }
    }
}

/**
 * Draws one clipped piece of the logo on its way in from the left. [progress] runs 0..1 and
 * [eased] is where the piece is along its [travel] (1 = home). [speed] runs from 1 down to 0:
 * while it is high the piece is stretched from its right edge and leaves fading copies behind it.
 */
private fun DrawScope.drawFlyingPiece(
    painter: Painter,
    tint: ColorFilter,
    piece: Rect,
    progress: Float,
    eased: Float,
    speed: Float,
    travel: Float,
) {
    if (progress <= 0f) return
    val x = -(1f - eased) * travel
    val alpha = min(1f, progress * 6f)
    val stretch = 1f + 0.9f * speed

    fun copy(dx: Float, copyAlpha: Float) {
        if (copyAlpha <= 0.004f) return
        withTransform({
            translate(left = dx)
            scale(scaleX = stretch, scaleY = 1f, pivot = Offset(piece.right, piece.center.y))
            clipRect(left = piece.left, top = piece.top, right = piece.right, bottom = piece.bottom)
        }) {
            with(painter) { draw(size = size, alpha = copyAlpha.coerceIn(0f, 1f), colorFilter = tint) }
        }
    }

    if (speed > 0.002f) {
        val trailAlpha = 0.16f * min(1f, speed * 3f)
        // Farthest copy first, so the nearer, stronger ones sit on top.
        for (k in TrailCopies downTo 1) {
            val behind = k * 0.014f * travel * speed * (26f / TrailCopies)
            copy(dx = x - behind, copyAlpha = trailAlpha * (1f - k.toFloat() / TrailCopies))
        }
    }
    copy(dx = x, copyAlpha = alpha)
}

private fun easeInOutCubic(x: Float): Float = if (x < 0.5f) 4f * x * x * x else 1f - (-2f * x + 2f).pow(3) / 2f
private fun easeOutQuint(x: Float): Float = 1f - (1f - x).pow(5)
/** Normalised so it lands exactly on 1 instead of a hair short. */
private fun easeOutExpo(x: Float): Float = if (x >= 1f) 1f else (1f - 2f.pow(-10f * x)) / (1f - 2f.pow(-10f))

/** Where the logo bitmap (1808 x 944 design pixels) is cut into its pieces. */
private object WordmarkGeometry {
    const val DESIGN_WIDTH = 1808f
    const val DESIGN_HEIGHT = 944f

    /** The car is everything above this line; the word is everything from it down. */
    const val CAR_SPLIT_Y = 344f

    /** Left and right edges of the word pieces H, AYA, M and E. */
    val WORD_CUTS = floatArrayOf(0f, 305f, 1021f, 1438f, 1808f)
}

// ---------------------------------------------------------------------------
// Palms
// ---------------------------------------------------------------------------

/** The palms are drawn on this grid (the trunk width suits a frond of about 300) and fitted to the screen's width. */
private const val PalmGridWidth = 1240f
private const val PalmGridHeight = 2200f

private class SplashPalmTree(
    val baseX: Float,
    val crownX: Float,
    val crownY: Float,
    val frond: Float,
    /** Where it is in its sway, so the trees do not move as one. */
    val phase: Float,
    /** Seconds before it starts to grow. */
    val delay: Float,
)

private val SplashPalmTrees = listOf(
    SplashPalmTree(-10f, 60f, 1790f, 230f, 0.9f, 0.30f),
    SplashPalmTree(150f, 235f, 1440f, 310f, 0.0f, 0.10f),
    SplashPalmTree(1250f, 1180f, 1730f, 240f, 2.1f, 0.40f),
    SplashPalmTree(1100f, 1025f, 1330f, 330f, 1.3f, 0.20f),
)

/** A palm tree on the grid: a gently curved, tapered trunk and eight drooping fronds. */
private fun palmPath(palm: SplashPalmTree): Path {
    val path = Path()
    val baseY = PalmGridHeight + 20f
    val bowX = (palm.baseX + palm.crownX) / 2f + (palm.crownX - palm.baseX) * 0.6f - 40f
    val bowY = (baseY + palm.crownY) / 2f
    val baseHalf = 34f
    val topHalf = 14f
    path.moveTo(palm.baseX - baseHalf, baseY)
    path.quadraticBezierTo(bowX - (baseHalf + topHalf) / 2f, bowY, palm.crownX - topHalf, palm.crownY)
    path.lineTo(palm.crownX + topHalf, palm.crownY)
    path.quadraticBezierTo(bowX + (baseHalf + topHalf) / 2f, bowY, palm.baseX + baseHalf, baseY)
    path.close()

    val fronds = listOf(
        -1.0f to 0.62f, -0.86f to 0.22f, -0.58f to -0.22f, -0.2f to -0.46f,
        0.24f to -0.44f, 0.6f to -0.2f, 0.88f to 0.24f, 1.0f to 0.6f,
    )
    for ((dx, dy) in fronds) {
        val tipX = palm.crownX + dx * palm.frond
        val tipY = palm.crownY + dy * palm.frond
        val lift = minOf(dy, 0f) * palm.frond
        path.moveTo(palm.crownX, palm.crownY)
        path.quadraticBezierTo(palm.crownX + dx * palm.frond * 0.5f, palm.crownY + lift * 0.6f - palm.frond * 0.34f, tipX, tipY)
        path.quadraticBezierTo(palm.crownX + dx * palm.frond * 0.56f, palm.crownY + lift * 0.5f - palm.frond * 0.12f, palm.crownX, palm.crownY)
        path.close()
    }
    path.addOval(Rect(palm.crownX - 26f, palm.crownY - 20f, palm.crownX + 26f, palm.crownY + 24f))
    return path
}

private fun easeOutCubic(x: Float): Float = 1f - (1f - x).pow(3)
