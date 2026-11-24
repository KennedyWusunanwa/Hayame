package com.hayame.app.ui.seasonal

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import com.hayame.app.core.network.HayameApi
import com.hayame.app.core.network.NetworkClient
import com.hayame.app.core.network.SeasonalThemeDto
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneOffset

// Seasonal themes: festive touches the Hayame team switches on from the admin
// dashboard, now or on a schedule. The app asks the server which themes are on
// or coming up, keeps that list on the device so the next launch's splash can
// use it before any network call, and works out which one is active right now.
// Nothing shows unless the server lists a theme this build knows how to draw.
//
// Adding a theme: one new SeasonalThemeSpec in SeasonalThemeSpecs (key, palette,
// particles, ornaments, default greeting) and, if it needs a new look, the
// drawing for it in SeasonalDecorations.kt.

/** What drifts down the screen while a theme is on. */
enum class SeasonalParticles { NONE, SNOW }

/** Decorations a theme can ask for. */
enum class SeasonalOrnament { STRING_LIGHTS, SNOW_CAP, SNOW_DRIFT, HOLLY }

data class SeasonalPalette(
    /** Strong accent, e.g. berries and red bulbs. */
    val primary: Color,
    /** Card and foliage colour on light backgrounds. */
    val secondary: Color,
    /** The same colour where it sits on a dark background. */
    val secondaryOnDark: Color,
    /** Highlights, e.g. gold bulbs. */
    val highlight: Color,
    /** Particles over dark or brand-blue surfaces. */
    val particle: Color,
    /** Particles over light page backgrounds, tinted so they show. */
    val particleOnLight: Color,
)

/** How a theme this build knows is drawn. */
data class SeasonalThemeSpec(
    val key: String,
    val defaultGreeting: String,
    val defaultMessage: String,
    val palette: SeasonalPalette,
    val particles: SeasonalParticles,
    val ornaments: Set<SeasonalOrnament>,
)

object SeasonalThemeSpecs {
    val christmas = SeasonalThemeSpec(
        key = "christmas",
        defaultGreeting = "Merry Christmas",
        defaultMessage = "Wishing you a joyful season from all of us at Hayame.",
        palette = SeasonalPalette(
            primary = Color(0xFFC8102E),
            secondary = Color(0xFF0B6E4F),
            secondaryOnDark = Color(0xFF1F8A5B),
            highlight = Color(0xFFF2B632),
            particle = Color.White,
            particleOnLight = Color(0xFF9CC4E4).copy(alpha = 0.7f),
        ),
        particles = SeasonalParticles.SNOW,
        ornaments = setOf(
            SeasonalOrnament.STRING_LIGHTS,
            SeasonalOrnament.SNOW_CAP,
            SeasonalOrnament.SNOW_DRIFT,
            SeasonalOrnament.HOLLY,
        ),
    )

    private val all = listOf(christmas)

    fun byKey(key: String?): SeasonalThemeSpec? {
        val wanted = key?.trim()?.lowercase().orEmpty()
        if (wanted.isEmpty()) return null
        return all.firstOrNull { it.key == wanted }
    }
}

/** The theme showing right now, with the wording the server sent for it. */
data class ActiveSeasonalTheme(
    val spec: SeasonalThemeSpec,
    val greeting: String,
    val message: String,
    /** Theme key plus the season's year, e.g. "christmas-2026": one greeting-card dismissal per season. */
    val seasonId: String,
)

object SeasonalThemeStore {
    private const val PREFS = "hayame_seasonal"
    private const val KEY_THEMES = "themes"
    private const val KEY_FETCHED_AT = "fetched_at"
    private const val KEY_ENABLED = "decorations_enabled"
    private const val KEY_DISMISSED = "dismissed_greetings"

    /** Ask the server at most this often. */
    private const val MIN_FETCH_INTERVAL_MS = 15L * 60L * 1000L

    /** A cached theme with no end date is trusted this long after the last good fetch. */
    private const val OPEN_ENDED_TRUST_MS = 7L * 24L * 60L * 60L * 1000L

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val listSerializer = ListSerializer(SeasonalThemeDto.serializer())

    private var prefs: SharedPreferences? = null
    private var themes: List<SeasonalThemeDto> = emptyList()
    private var fetchedAt = 0L
    private var lastAttemptAt = 0L
    private var fetching = false
    private var debugKey: String? = null

    /** The theme to draw, or null. Already respects the user's "Seasonal decorations" setting. */
    var active by mutableStateOf<ActiveSeasonalTheme?>(null)
        private set

    /** The user's setting: off hides every seasonal touch on this device. */
    var decorationsEnabled by mutableStateOf(true)
        private set

    private var dismissedGreetings by mutableStateOf(emptySet<String>())

    /** Call once from the Application: loads the cached list so the splash can use it. */
    fun initialize(context: Context) {
        val store = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs = store
        decorationsEnabled = store.getBoolean(KEY_ENABLED, true)
        dismissedGreetings = store.getStringSet(KEY_DISMISSED, emptySet()).orEmpty().toSet()
        fetchedAt = store.getLong(KEY_FETCHED_AT, 0L)
        themes = store.getString(KEY_THEMES, null)
            ?.let { runCatching { NetworkClient.json.decodeFromString(listSerializer, it) }.getOrNull() }
            .orEmpty()
        reevaluate()
    }

    /** Debug builds only: force a theme by key (launch extra `hayame_theme`), or clear with null. */
    fun setDebugOverride(key: String?) {
        debugKey = key?.trim()?.lowercase()?.takeIf { it.isNotEmpty() }
        reevaluate()
    }

    /**
     * Debug builds only (launch extra `hayame_theme_cache`): stores a Christmas entry as a
     * successful fetch would, so schedules and the cached splash can be tested before the
     * endpoint exists. "on" runs for an hour, "soon" starts in 40 seconds, "ending" stops in
     * 40 seconds, "ended" stopped an hour ago, "open" has no dates; anything else clears it.
     */
    fun debugSeedCache(kind: String) {
        val now = System.currentTimeMillis()
        fun iso(offsetMs: Long) = Instant.ofEpochMilli(now + offsetMs).toString()
        val hour = 60L * 60L * 1000L
        val window = when (kind.trim().lowercase()) {
            "on" -> iso(-hour) to iso(hour)
            "soon" -> iso(40_000L) to iso(hour)
            "ending" -> iso(-hour) to iso(40_000L)
            "ended" -> iso(-2 * hour) to iso(-hour)
            "open" -> null to null
            else -> {
                store(emptyList())
                return
            }
        }
        store(
            listOf(
                SeasonalThemeDto(
                    key = "christmas",
                    name = "Christmas",
                    greeting = "Merry Christmas",
                    message = "Wishing you a joyful season from all of us at Hayame.",
                    starts_at = window.first,
                    ends_at = window.second,
                ),
            ),
        )
    }

    fun updateDecorationsEnabled(value: Boolean) {
        decorationsEnabled = value
        prefs?.edit()?.putBoolean(KEY_ENABLED, value)?.apply()
        reevaluate()
    }

    fun isGreetingDismissed(theme: ActiveSeasonalTheme): Boolean = theme.seasonId in dismissedGreetings

    fun dismissGreeting(theme: ActiveSeasonalTheme) {
        dismissedGreetings = dismissedGreetings + theme.seasonId
        prefs?.edit()?.putStringSet(KEY_DISMISSED, dismissedGreetings)?.apply()
    }

    /** The app came to the foreground: re-check the clock and, if it is time, the server. */
    fun onForeground() {
        reevaluate()
        refresh()
    }

    /** Fetches the list unless it was asked for in the last 15 minutes. Any failure keeps the cache. */
    fun refresh(force: Boolean = false, api: HayameApi = NetworkClient.api) {
        val now = System.currentTimeMillis()
        if (fetching) return
        if (!force && now - lastAttemptAt < MIN_FETCH_INTERVAL_MS) return
        lastAttemptAt = now
        fetching = true
        scope.launch {
            val fetched = withContext(Dispatchers.IO) {
                // A 404 (endpoint not deployed), no network or odd JSON all land here as null.
                runCatching { api.seasonalThemes().data?.themes }.getOrNull()
            }
            fetching = false
            if (fetched != null) store(fetched) else reevaluate()
        }
    }

    /** Takes a list from the server as the truth and keeps it for the next launch. */
    private fun store(list: List<SeasonalThemeDto>) {
        themes = list
        fetchedAt = System.currentTimeMillis()
        prefs?.edit()
            ?.putString(KEY_THEMES, NetworkClient.json.encodeToString(listSerializer, list))
            ?.putLong(KEY_FETCHED_AT, fetchedAt)
            ?.apply()
        reevaluate()
    }

    /** Works out the active theme for [now]. Cheap; called on a timer so schedules switch on time. */
    fun reevaluate(now: Long = System.currentTimeMillis()) {
        val next = if (decorationsEnabled) resolve(now) else null
        if (next != active) active = next
    }

    private fun resolve(now: Long): ActiveSeasonalTheme? {
        debugKey?.let { key ->
            val spec = SeasonalThemeSpecs.byKey(key) ?: return null
            val listed = themes.firstOrNull { it.key.trim().lowercase() == spec.key }
            return spec.toActive(listed, startsAt = parseInstant(listed?.starts_at), now = now)
        }
        for (theme in themes) {
            val spec = SeasonalThemeSpecs.byKey(theme.key) ?: continue
            val startsAt = parseInstant(theme.starts_at)
            val endsAt = parseInstant(theme.ends_at)
            // A date the app cannot read means "not now", never "always".
            if (!theme.starts_at.isNullOrBlank() && startsAt == null) continue
            if (!theme.ends_at.isNullOrBlank() && endsAt == null) continue
            if (startsAt != null && now < startsAt) continue
            if (endsAt != null && now >= endsAt) continue
            if (endsAt == null && now - fetchedAt > OPEN_ENDED_TRUST_MS) continue
            return spec.toActive(theme, startsAt, now)
        }
        return null
    }

    private fun SeasonalThemeSpec.toActive(listed: SeasonalThemeDto?, startsAt: Long?, now: Long): ActiveSeasonalTheme {
        // The season's year: the year it starts, or, with no start date, the year it
        // was a month ago, so a December theme keeps one id into January.
        val anchor = startsAt ?: (now - 31L * 24L * 60L * 60L * 1000L)
        val year = Instant.ofEpochMilli(anchor).atOffset(ZoneOffset.UTC).year
        return ActiveSeasonalTheme(
            spec = this,
            greeting = listed?.greeting?.trim()?.takeIf { it.isNotEmpty() } ?: defaultGreeting,
            message = listed?.message?.trim()?.takeIf { it.isNotEmpty() } ?: defaultMessage,
            seasonId = "$key-$year",
        )
    }

    private fun parseInstant(value: String?): Long? {
        val text = value?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        return runCatching { Instant.parse(text).toEpochMilli() }
            .recoverCatching { OffsetDateTime.parse(text).toInstant().toEpochMilli() }
            .getOrNull()
    }
}
