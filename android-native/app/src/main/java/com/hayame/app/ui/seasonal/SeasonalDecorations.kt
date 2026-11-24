package com.hayame.app.ui.seasonal

import android.provider.Settings
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.hayame.app.ui.theme.LocalDarkMode
import kotlin.math.pow
import kotlin.math.sin
import kotlin.random.Random

// The drawing for seasonal themes. Every effect is one Canvas that reads a shared
// clock while drawing, so a falling flake or a twinkling bulb repaints without
// recomposing anything. Nothing here takes touches. With system animations off
// the clock stands still: snow hangs in place and the lights stay lit.

/** Space the garland needs above a root tab's content. */
val SeasonalGarlandInset: Dp = 18.dp

/** A frozen moment used when animations are off, so flakes are spread out rather than lined up. */
private const val STILL_TIME = 7.3f

/** False when the phone has animations switched off ("Remove animations"). */
@Composable
fun rememberSeasonalMotion(): Boolean {
    val context = LocalContext.current
    return remember {
        runCatching {
            Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) != 0f
        }.getOrDefault(true)
    }
}

/** Seconds of animation so far. Stops while the app is in the background and when [animate] is false. */
@Composable
fun rememberSeasonalClock(animate: Boolean): State<Float> {
    val time = remember { mutableFloatStateOf(if (animate) 0f else STILL_TIME) }
    val lifecycleOwner = LocalLifecycleOwner.current
    LaunchedEffect(animate, lifecycleOwner) {
        if (!animate) {
            time.floatValue = STILL_TIME
            return@LaunchedEffect
        }
        lifecycleOwner.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            var last = withFrameNanos { it }
            while (true) {
                withFrameNanos { now ->
                    time.floatValue += (now - last) / 1_000_000_000f
                    last = now
                }
            }
        }
    }
    return time
}

// MARK: Snow -------------------------------------------------------------------------------------

/** Units are dp and dp per second; [x] and [y] are 0..1 of the canvas. */
private class SnowFlake(
    val x: Float,
    val y: Float,
    val radius: Float,
    val alpha: Float,
    val speed: Float,
    val sway: Float,
    val swayRate: Float,
    val phase: Float,
)

/** Three depths: far flakes are small, faint and slow; near ones large, bright and quick. */
private fun snowFlakes(count: Int, seed: Int): List<SnowFlake> {
    val random = Random(seed)
    fun between(low: Float, high: Float) = low + (high - low) * random.nextFloat()
    return List(count) { index ->
        when (index % 3) {
            0 -> SnowFlake(random.nextFloat(), random.nextFloat(), between(0.75f, 1.2f), between(0.35f, 0.5f), between(18f, 28f), between(3f, 7f), between(0.5f, 0.9f), between(0f, 6.28f))
            1 -> SnowFlake(random.nextFloat(), random.nextFloat(), between(1.2f, 1.7f), between(0.5f, 0.7f), between(28f, 42f), between(5f, 10f), between(0.6f, 1.1f), between(0f, 6.28f))
            else -> SnowFlake(random.nextFloat(), random.nextFloat(), between(1.7f, 2.25f), between(0.7f, 0.9f), between(42f, 60f), between(7f, 13f), between(0.7f, 1.3f), between(0f, 6.28f))
        }
    }
}

/**
 * Falling snow. [fadeDown] thins it out toward the bottom edge, for use over the
 * top of a screen where it must not sit on the content.
 */
@Composable
fun SeasonalSnowfall(
    time: State<Float>,
    color: Color,
    modifier: Modifier = Modifier,
    count: Int = 24,
    fadeDown: Boolean = false,
    seed: Int = 11,
) {
    val flakes = remember(count, seed) { snowFlakes(count, seed) }
    Canvas(modifier = modifier.clearAndSetSemantics { }) {
        val t = time.value
        val margin = 6.dp.toPx()
        val travel = size.height + margin * 2f
        flakes.forEach { flake ->
            val y = ((flake.y * travel + flake.speed * density * t) % travel) - margin
            val x = flake.x * size.width + sin(t * flake.swayRate + flake.phase) * flake.sway * density
            val fade = if (fadeDown) (1f - y / size.height).coerceIn(0f, 1f).pow(1.3f) else 1f
            val alpha = color.alpha * flake.alpha * fade
            if (alpha > 0.01f) {
                drawCircle(color = color.copy(alpha = alpha), radius = flake.radius * density, center = Offset(x, y))
            }
        }
    }
}

// MARK: String of lights -------------------------------------------------------------------------

/**
 * A wire drooping between hooks along the top edge with coloured bulbs hanging
 * from it. Bulbs glow and dim out of step with each other. Give it about 26 dp
 * of height per unit of [scale]; the glow may spill a little past it.
 */
@Composable
fun SeasonalStringLights(
    time: State<Float>,
    animate: Boolean,
    palette: SeasonalPalette,
    wire: Color,
    modifier: Modifier = Modifier,
    bulbs: Int = 12,
    /** Size of the bulbs and wire: 1 along a tab's top edge, larger on the splash. */
    scale: Float = 1f,
) {
    val colors = remember(palette) {
        listOf(palette.primary, palette.highlight, palette.secondaryOnDark, Color(0xFFFFE9B8))
    }
    Canvas(modifier = modifier.clearAndSetSemantics { }) {
        val t = time.value
        val swags = (bulbs / 3).coerceAtLeast(1)
        val swagWidth = size.width / swags
        val top = 1.5.dp.toPx()
        val droop = size.height * 0.36f

        val path = Path().apply {
            moveTo(0f, top)
            for (i in 0 until swags) {
                val x0 = i * swagWidth
                // A quadratic's midpoint sits half-way to its control point.
                quadraticTo(x0 + swagWidth / 2f, top + droop * 2f, x0 + swagWidth, top)
            }
        }
        drawPath(path, color = wire, style = Stroke(width = 1.2.dp.toPx() * scale, cap = StrokeCap.Round))

        val socketWidth = 2.8.dp.toPx() * scale
        val socketHeight = 2.6.dp.toPx() * scale
        val bulbWidth = 5.4.dp.toPx() * scale
        val bulbHeight = 7.4.dp.toPx() * scale
        val glowRadius = 10.dp.toPx() * scale
        var index = 0
        for (i in 0 until swags) {
            for (step in 0 until 3) {
                val along = (1f + 2f * step) / 6f
                val x = (i + along) * swagWidth
                val y = top + 4f * droop * along * (1f - along)
                val color = colors[index % colors.size]
                val twinkle = if (animate) 0.5f + 0.5f * sin(t * (1.1f + (index % 5) * 0.23f) + index * 1.7f) else 1f
                val centre = Offset(x, y + socketHeight + bulbHeight / 2f)
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(color.copy(alpha = 0.42f * twinkle), Color.Transparent),
                        center = centre,
                        radius = glowRadius,
                    ),
                    radius = glowRadius,
                    center = centre,
                )
                drawRect(color = wire, topLeft = Offset(x - socketWidth / 2f, y - 0.4.dp.toPx()), size = Size(socketWidth, socketHeight + 0.4.dp.toPx()))
                drawOval(
                    color = color.copy(alpha = 0.55f + 0.45f * twinkle),
                    topLeft = Offset(x - bulbWidth / 2f, y + socketHeight),
                    size = Size(bulbWidth, bulbHeight),
                )
                // A small highlight so a bulb reads as glass, not a dot.
                drawCircle(
                    color = Color.White.copy(alpha = 0.55f * twinkle),
                    radius = 0.9.dp.toPx() * scale,
                    center = Offset(x - bulbWidth * 0.16f, y + socketHeight + bulbHeight * 0.3f),
                )
                index++
            }
        }
    }
}

// MARK: Snow on edges ----------------------------------------------------------------------------

/** How thick the snow lies along the cap, in dp: valleys at 6, crests up to 10. */
private val SnowCapRise = floatArrayOf(6.4f, 9.6f, 6f, 8.4f, 6.6f, 10f, 6.2f, 9f, 7f, 9.8f, 6f, 8.8f)
private val SnowCapStep = floatArrayOf(22f, 30f, 18f, 26f, 34f, 20f, 28f, 24f, 32f, 19f, 27f, 23f)

/**
 * A wavy band of snow, 6 to 10 dp thick, that sits on top of an edge: draw it
 * 10 dp tall with its bottom on that edge.
 */
@Composable
fun SeasonalSnowCap(modifier: Modifier = Modifier) {
    val dark = LocalDarkMode.current
    Canvas(modifier = modifier.fillMaxWidth().height(10.dp).clearAndSetSemantics { }) {
        val h = size.height
        val crest = Path()
        var x = 0f
        var y = h - SnowCapRise[0].dp.toPx()
        crest.moveTo(0f, y)
        var i = 1
        while (x < size.width) {
            val nextX = x + SnowCapStep[i % SnowCapStep.size].dp.toPx()
            val nextY = h - SnowCapRise[i % SnowCapRise.size].dp.toPx()
            val mid = (x + nextX) / 2f
            crest.cubicTo(mid, y, mid, nextY, nextX, nextY)
            x = nextX
            y = nextY
            i++
        }
        val fill = Path().apply {
            addPath(crest)
            lineTo(x, h)
            lineTo(0f, h)
            close()
        }
        if (dark) {
            drawPath(fill, color = Color(0xFFE8F1FA).copy(alpha = 0.9f))
        } else {
            // White snow on a white bar: it joins the bar, and an icy outline gives it an edge.
            drawPath(fill, color = Color.White)
            drawPath(crest, color = Color(0xFF9CC4E4).copy(alpha = 0.7f), style = Stroke(width = 1.dp.toPx(), cap = StrokeCap.Round))
        }
    }
}

/** A soft drift of snow along the bottom of the splash: two rolling layers. */
@Composable
fun SeasonalSnowDrift(modifier: Modifier = Modifier) {
    val dark = LocalDarkMode.current
    Canvas(modifier = modifier.fillMaxWidth().height(78.dp).clearAndSetSemantics { }) {
        val w = size.width
        val h = size.height
        val back = Path().apply {
            moveTo(0f, h)
            lineTo(0f, h * 0.30f)
            cubicTo(w * 0.16f, h * 0.02f, w * 0.34f, h * 0.10f, w * 0.48f, h * 0.36f)
            cubicTo(w * 0.62f, h * 0.60f, w * 0.80f, h * 0.20f, w, h * 0.12f)
            lineTo(w, h)
            close()
        }
        val front = Path().apply {
            moveTo(0f, h)
            lineTo(0f, h * 0.62f)
            cubicTo(w * 0.20f, h * 0.44f, w * 0.34f, h * 0.84f, w * 0.56f, h * 0.60f)
            cubicTo(w * 0.72f, h * 0.42f, w * 0.88f, h * 0.50f, w, h * 0.58f)
            lineTo(w, h)
            close()
        }
        if (dark) {
            drawPath(back, color = Color(0xFFB9CDE0).copy(alpha = 0.55f))
            drawPath(front, brush = Brush.verticalGradient(listOf(Color(0xFFE8F1FA).copy(alpha = 0.92f), Color(0xFFC9DAEA).copy(alpha = 0.92f))))
        } else {
            drawPath(back, color = Color.White.copy(alpha = 0.62f))
            drawPath(front, brush = Brush.verticalGradient(listOf(Color.White, Color(0xFFE6F3FD))))
        }
    }
}

// MARK: Holly ------------------------------------------------------------------------------------

/** One holly leaf in a unit box: stalk at (0, 0), tip at (1, 0), spikes either side. */
private fun hollyLeafPath(): Path = Path().apply {
    val tips = listOf(0.22f to 0.25f, 0.52f to 0.28f, 0.80f to 0.20f)
    moveTo(0f, 0f)
    var px = 0f
    var py = 0f
    // Upper edge, stalk to tip: the edge curves in toward the midrib between spikes.
    tips.forEach { (tx, ty) ->
        quadraticTo((px + tx) / 2f, -(py + ty) / 2f * 0.3f, tx, -ty)
        px = tx
        py = ty
    }
    quadraticTo((px + 1f) / 2f, -py * 0.15f, 1f, 0f)
    // Lower edge back to the stalk.
    px = 1f
    py = 0f
    tips.reversed().forEach { (tx, ty) ->
        quadraticTo((px + tx) / 2f, (py + ty) / 2f * 0.3f, tx, ty)
        px = tx
        py = ty
    }
    quadraticTo(px / 2f, py * 0.15f, 0f, 0f)
    close()
}

private fun DrawScope.drawHollyLeaf(leaf: Path, origin: Offset, length: Float, degrees: Float, fill: Color, rib: Color) {
    withTransform({
        translate(origin.x, origin.y)
        rotate(degrees, pivot = Offset.Zero)
        scale(length, length, pivot = Offset.Zero)
    }) {
        drawPath(leaf, color = fill)
        drawLine(color = rib, start = Offset(0.06f, 0f), end = Offset(0.9f, 0f), strokeWidth = 0.035f, cap = StrokeCap.Round)
    }
}

/** A sprig of holly: three leaves fanned out and three berries where they meet. */
@Composable
fun SeasonalHollySprig(palette: SeasonalPalette, modifier: Modifier = Modifier) {
    val leaf = remember { hollyLeafPath() }
    Canvas(modifier = modifier.clearAndSetSemantics { }) {
        val side = size.minDimension
        val centre = Offset(size.width * 0.5f, size.height * 0.56f)
        val length = side * 0.5f
        val light = Color(0xFF4CC38A)
        val lighter = Color(0xFF6AD3A0)
        val rib = Color(0xFF0A5A41)
        drawHollyLeaf(leaf, centre, length, -152f, light, rib)
        drawHollyLeaf(leaf, centre, length * 0.96f, -28f, lighter, rib)
        drawHollyLeaf(leaf, centre, length * 0.9f, -90f, light, rib)
        val berry = side * 0.085f
        listOf(
            Offset(-berry * 0.95f, berry * 0.5f),
            Offset(berry * 0.95f, berry * 0.5f),
            Offset(0f, -berry * 0.75f),
        ).forEach { offset ->
            val c = centre + offset
            drawCircle(color = palette.primary, radius = berry, center = c)
            drawCircle(color = Color.White.copy(alpha = 0.6f), radius = berry * 0.26f, center = c + Offset(-berry * 0.32f, -berry * 0.34f))
        }
    }
}

// MARK: Pieces the screens use --------------------------------------------------------------------

/**
 * Over every root tab screen: the string of lights along the top and sparse snow
 * over the upper part of the screen, fading out downward. Draws nothing, and
 * costs nothing, while no theme is active.
 */
@Composable
fun SeasonalRootDecor(modifier: Modifier = Modifier) {
    val theme = SeasonalThemeStore.active ?: return
    val spec = theme.spec
    val dark = LocalDarkMode.current
    val animate = rememberSeasonalMotion()
    val clock = rememberSeasonalClock(animate)
    BoxWithConstraints(modifier = modifier.fillMaxSize()) {
        if (spec.particles == SeasonalParticles.SNOW) {
            SeasonalSnowfall(
                time = clock,
                color = if (dark) spec.palette.particle.copy(alpha = 0.85f) else spec.palette.particleOnLight,
                modifier = Modifier.fillMaxWidth().height(maxHeight * 0.45f),
                count = 24,
                fadeDown = true,
            )
        }
        if (SeasonalOrnament.STRING_LIGHTS in spec.ornaments) {
            SeasonalStringLights(
                time = clock,
                animate = animate,
                palette = spec.palette,
                wire = if (dark) Color(0xFF4A7A68) else Color(0xFF0B3D2E),
                modifier = Modifier.fillMaxWidth().height(26.dp),
            )
        }
    }
}

/** The snow resting on the bottom tab bar. Place it so its bottom edge meets the bar's top edge. */
@Composable
fun SeasonalTabBarSnowCap(modifier: Modifier = Modifier) {
    val theme = SeasonalThemeStore.active ?: return
    if (SeasonalOrnament.SNOW_CAP !in theme.spec.ornaments) return
    SeasonalSnowCap(modifier = modifier)
}

/**
 * The greeting at the top of Home: the theme's greeting and message on a card in
 * its colour, with a close button. Closing it lasts for the season.
 */
@Composable
fun SeasonalGreetingCard(modifier: Modifier = Modifier) {
    val theme = SeasonalThemeStore.active ?: return
    if (SeasonalThemeStore.isGreetingDismissed(theme)) return
    val palette = theme.spec.palette
    val dark = LocalDarkMode.current
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        // Deeper in dark mode: no bright surface on a dark page.
        color = if (dark) Color(0xFF0A5540) else palette.secondary,
        border = if (dark) BorderStroke(1.dp, palette.secondaryOnDark.copy(alpha = 0.5f)) else null,
    ) {
        Box {
            Row(
                modifier = Modifier.padding(start = 16.dp, top = 14.dp, bottom = 14.dp, end = 34.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(theme.greeting, fontSize = 18.sp, fontWeight = FontWeight.Bold, color = Color.White)
                    Text(theme.message, fontSize = 13.sp, lineHeight = 18.sp, color = Color.White.copy(alpha = 0.9f))
                }
                if (SeasonalOrnament.HOLLY in theme.spec.ornaments) {
                    SeasonalHollySprig(palette = palette, modifier = Modifier.size(54.dp))
                }
            }
            IconButton(
                onClick = { SeasonalThemeStore.dismissGreeting(theme) },
                modifier = Modifier.align(Alignment.TopEnd).padding(2.dp).size(34.dp),
            ) {
                Icon(Icons.Outlined.Close, contentDescription = "Close greeting", tint = Color.White.copy(alpha = 0.85f), modifier = Modifier.size(16.dp))
            }
        }
    }
}
