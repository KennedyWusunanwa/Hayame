package com.hayame.app.core.session

import android.content.Context
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.emptyPreferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.hayame.app.core.network.HayameApi
import com.hayame.app.core.network.RefreshRequest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import retrofit2.HttpException
import java.io.File
import java.io.IOException

private val Context.dataStore by preferencesDataStore(name = "hayame_session")

data class SessionState(
    val accessToken: String? = null,
    val refreshToken: String? = null,
    val userId: String? = null,
)

/**
 * The refresh endpoint itself said the session is over (it answered 400, 401 or 403). This
 * is the only thing that signs a user out without them asking.
 */
class SessionExpiredException : IllegalStateException("Your session expired. Please log in again.")

/**
 * The session could not be refreshed for a reason that says nothing about the session
 * (no connection, a timeout, a 5xx). The user stays signed in and can simply try again.
 */
class SessionRefreshUnavailableException(cause: Throwable? = null) :
    IOException("Check your connection and try again.", cause)

/** The access token was refused as expired even after a refresh and one retry. */
class AccessTokenRejectedException : IllegalStateException("Your session expired. Please try again.")

private val expClaimPattern = Regex("\\bexp\\W{0,4}claim", RegexOption.IGNORE_CASE)

/**
 * True when a server answer says the access token is expired or not accepted, for example
 * Supabase Storage's `"exp" claim timestamp check failed`. Storage sends this with a 400 or
 * 403, not a 401, so the status alone does not tell.
 */
fun isExpiredTokenMessage(text: String?): Boolean {
    if (text.isNullOrBlank()) return false
    return expClaimPattern.containsMatchIn(text) ||
        text.contains("jwt expired", ignoreCase = true) ||
        text.contains("invalid jwt", ignoreCase = true)
}

/**
 * Seconds until the access token's own `exp`, read from the JWT payload on the device.
 * Null when the token is not a readable JWT, in which case callers carry on as before.
 */
internal fun accessTokenSecondsLeft(token: String, nowMillis: Long = System.currentTimeMillis()): Long? {
    return runCatching {
        val payload = token.split('.').getOrNull(1)?.takeIf { it.isNotBlank() } ?: return null
        val decoded = java.util.Base64.getUrlDecoder().decode(payload.trimEnd('='))
        val exp = Json.parseToJsonElement(String(decoded, Charsets.UTF_8))
            .jsonObject["exp"]?.jsonPrimitive?.doubleOrNull ?: return null
        exp.toLong() - nowMillis / 1000L
    }.getOrNull()
}

/** Refresh ahead of time when the access token has this little time left. */
private const val AccessTokenRefreshMarginSeconds = 60L

class SessionStore(private val context: Context) {
    private object Keys {
        val access = stringPreferencesKey("access_token")
        val refresh = stringPreferencesKey("refresh_token")
        val userId = stringPreferencesKey("user_id")
        val seenAnnouncements = stringSetPreferencesKey("seen_announcement_ids")
        val firstLaunchAtMillis = longPreferencesKey("first_launch_at_millis")
        val darkMode = booleanPreferencesKey("dark_mode_enabled")
        // "system", "light" or "dark"; older builds only stored the boolean above.
        val appearanceMode = stringPreferencesKey("appearance_mode")
        // Home browse location — deliberately separate from the profile city.
        val browseCity = stringPreferencesKey("browse_city")
        val browseRegion = stringPreferencesKey("browse_region")
        // Checkout selections saved on this device before payment (JSON).
        val checkoutDraft = stringPreferencesKey("checkout_draft_json")
        // Settings switch "Trip progress on Home". On unless the user turned it off.
        val showTripProgress = booleanPreferencesKey("show_trip_progress")
        // Whether the Home trip progress card had something to show the last time it loaded,
        // so only people who saw it get its placeholder while bookings load.
        val tripProgressWasVisible = booleanPreferencesKey("trip_progress_was_visible")
    }

    // One refresh at a time: Supabase rotates refresh tokens, and a second refresh sent with
    // the old one can revoke the whole session.
    private val refreshMutex = Mutex()

    // A freshly issued token that already looked expired: this phone's clock is wrong, so
    // refreshing it ahead of time again would only loop. The 401 path still covers it.
    @Volatile private var skipEarlyRefreshFor: String? = null

    private val _sessionEnded = MutableSharedFlow<Unit>(extraBufferCapacity = 1)

    /** Fires when the server has said the session is over and the tokens were dropped. */
    val sessionEnded: SharedFlow<Unit> = _sessionEnded.asSharedFlow()

    val sessionFlow: Flow<SessionState> = context.dataStore.data
        .catch { emit(emptyPreferences()) }
        .map { prefs ->
            SessionState(
                accessToken = prefs[Keys.access],
                refreshToken = prefs[Keys.refresh],
                userId = prefs[Keys.userId],
            )
        }

    suspend fun current(): SessionState = sessionFlow.first()

    suspend fun saveSession(accessToken: String?, refreshToken: String?, userId: String?) {
        context.dataStore.edit { prefs ->
            putOrRemove(prefs, Keys.access, accessToken)
            putOrRemove(prefs, Keys.refresh, refreshToken)
            putOrRemove(prefs, Keys.userId, userId)
        }
    }

    suspend fun clear() {
        context.dataStore.edit { prefs ->
            val firstLaunchAtMillis = prefs[Keys.firstLaunchAtMillis]
            prefs.clear()
            if (firstLaunchAtMillis != null && firstLaunchAtMillis > 0L) {
                prefs[Keys.firstLaunchAtMillis] = firstLaunchAtMillis
            }
        }
    }

    suspend fun seenAnnouncementIds(): Set<String> {
        return context.dataStore.data
            .catch { emit(emptyPreferences()) }
            .map { prefs -> prefs[Keys.seenAnnouncements] ?: emptySet() }
            .first()
    }

    suspend fun markAnnouncementSeen(announcementId: String) {
        val normalized = announcementId.trim()
        if (normalized.isEmpty()) return
        context.dataStore.edit { prefs ->
            val current = prefs[Keys.seenAnnouncements] ?: emptySet()
            prefs[Keys.seenAnnouncements] = current + normalized
        }
    }

    suspend fun firstLaunchAtMillis(): Long {
        val existing = context.dataStore.data
            .catch { emit(emptyPreferences()) }
            .map { prefs -> prefs[Keys.firstLaunchAtMillis] }
            .first()
        if (existing != null && existing > 0L) return existing

        val now = System.currentTimeMillis()
        context.dataStore.edit { prefs ->
            if ((prefs[Keys.firstLaunchAtMillis] ?: 0L) <= 0L) {
                prefs[Keys.firstLaunchAtMillis] = now
            }
        }
        return now
    }

    suspend fun darkMode(): Boolean {
        return context.dataStore.data
            .catch { emit(emptyPreferences()) }
            .map { prefs -> prefs[Keys.darkMode] ?: false }
            .first()
    }

    suspend fun setDarkMode(enabled: Boolean) {
        context.dataStore.edit { prefs -> prefs[Keys.darkMode] = enabled }
    }

    /** "system", "light" or "dark". Falls back to the legacy on/off switch, then to "system". */
    suspend fun appearanceMode(): String {
        return context.dataStore.data
            .catch { emit(emptyPreferences()) }
            .map { prefs ->
                prefs[Keys.appearanceMode] ?: when (prefs[Keys.darkMode]) {
                    true -> "dark"
                    false -> "light"
                    null -> "system"
                }
            }
            .first()
    }

    suspend fun setAppearanceMode(mode: String) {
        context.dataStore.edit { prefs -> prefs[Keys.appearanceMode] = mode }
    }

    suspend fun browseLocation(): Pair<String, String> {
        return context.dataStore.data
            .catch { emit(emptyPreferences()) }
            .map { prefs -> (prefs[Keys.browseCity] ?: "") to (prefs[Keys.browseRegion] ?: "") }
            .first()
    }

    suspend fun setBrowseLocation(city: String, region: String) {
        context.dataStore.edit { prefs ->
            putOrRemove(prefs, Keys.browseCity, city)
            putOrRemove(prefs, Keys.browseRegion, region)
        }
    }

    suspend fun showTripProgress(): Boolean {
        return context.dataStore.data
            .catch { emit(emptyPreferences()) }
            .map { prefs -> prefs[Keys.showTripProgress] ?: true }
            .first()
    }

    suspend fun setShowTripProgress(enabled: Boolean) {
        context.dataStore.edit { prefs -> prefs[Keys.showTripProgress] = enabled }
    }

    suspend fun tripProgressWasVisible(): Boolean {
        return context.dataStore.data
            .catch { emit(emptyPreferences()) }
            .map { prefs -> prefs[Keys.tripProgressWasVisible] ?: false }
            .first()
    }

    suspend fun setTripProgressWasVisible(visible: Boolean) {
        context.dataStore.edit { prefs -> prefs[Keys.tripProgressWasVisible] = visible }
    }

    suspend fun checkoutDraftJson(): String? {
        return context.dataStore.data
            .catch { emit(emptyPreferences()) }
            .map { prefs -> prefs[Keys.checkoutDraft] }
            .first()
    }

    suspend fun setCheckoutDraftJson(json: String?) {
        context.dataStore.edit { prefs -> putOrRemove(prefs, Keys.checkoutDraft, json) }
    }

    /**
     * Last copy of a policy document ("protection", "cancellation", "privacy") that loaded,
     * kept as a small JSON file in the cache directory so the page opens at once and offline.
     * The text is public and the same for everyone, so signing out leaves it in place.
     */
    suspend fun legalDocumentJson(slug: String): String? = withContext(Dispatchers.IO) {
        runCatching { legalDocumentFile(slug)?.takeIf { it.isFile }?.readText() }
            .getOrNull()
            ?.takeIf { it.isNotBlank() }
    }

    suspend fun setLegalDocumentJson(slug: String, json: String) {
        withContext(Dispatchers.IO) {
            runCatching {
                val file = legalDocumentFile(slug) ?: return@runCatching
                file.parentFile?.mkdirs()
                // Written beside the file and renamed, so a half-written copy is never read.
                val pending = File(file.parentFile, file.name + ".tmp")
                pending.writeText(json)
                if (!pending.renameTo(file)) {
                    file.writeText(json)
                    pending.delete()
                }
            }
        }
    }

    private fun legalDocumentFile(slug: String): File? {
        val safe = slug.trim().lowercase().filter { it in 'a'..'z' || it == '-' }
        if (safe.isEmpty()) return null
        return File(File(context.cacheDir, "legal-documents"), "$safe.json")
    }

    suspend fun authHeader(): String? = current().accessToken?.let { "Bearer $it" }

    /** Records who is signed in without touching the tokens (a refresh may have just replaced them). */
    suspend fun saveUserId(userId: String?) {
        context.dataStore.edit { prefs -> putOrRemove(prefs, Keys.userId, userId) }
    }

    /**
     * The header for an authenticated call, or null when signed out. A token that has
     * expired, or will within a minute, is refreshed first so the call does not go out with
     * it. A token whose expiry cannot be read is used as it is.
     */
    suspend fun freshAuthHeader(api: HayameApi): String? {
        val token = current().accessToken?.takeIf { it.isNotBlank() } ?: return null
        val secondsLeft = accessTokenSecondsLeft(token) ?: return "Bearer $token"
        if (secondsLeft > AccessTokenRefreshMarginSeconds || token == skipEarlyRefreshFor) return "Bearer $token"
        try {
            refreshSession(api, failedAccessToken = token)
        } catch (error: SessionRefreshUnavailableException) {
            // Still good for a few seconds: use it. Already expired: say so plainly.
            if (secondsLeft <= 0L) throw error
        }
        return authHeader()
    }

    /**
     * Swaps the tokens for new ones. Returns true when the stored access token is now a
     * different one from [failedAccessToken] and the call can be retried, false when there
     * is nothing to refresh with.
     *
     * Callers queue behind one refresh: whoever arrives after it finished finds a newer
     * token stored and retries with that, without asking the server again.
     *
     * @throws SessionExpiredException the refresh endpoint answered 400, 401 or 403. The
     *   tokens are dropped and [sessionEnded] fires.
     * @throws SessionRefreshUnavailableException anything else went wrong (no connection,
     *   timeout, 5xx). The session is left exactly as it was.
     */
    suspend fun refreshSession(api: HayameApi, failedAccessToken: String?): Boolean = refreshMutex.withLock {
        val session = current()
        val storedAccess = session.accessToken?.takeIf { it.isNotBlank() } ?: return@withLock false
        if (failedAccessToken != null && storedAccess != failedAccessToken) return@withLock true
        val refreshToken = session.refreshToken?.takeIf { it.isNotBlank() } ?: return@withLock false

        // Not cancellable: if the caller's screen goes away after the server has rotated the
        // refresh token, the new pair must still be saved or the next refresh would be
        // made with a token that is already used up.
        withContext(NonCancellable) {
            val refreshed = try {
                api.refresh(RefreshRequest(refresh_token = refreshToken))
            } catch (error: Throwable) {
                if (error is HttpException && error.code() in setOf(400, 401, 403)) {
                    endSession(refreshToken)
                    throw SessionExpiredException()
                }
                throw SessionRefreshUnavailableException(error)
            }
            val nextAccess = refreshed.access_token?.takeIf { it.isNotBlank() }
                ?: throw SessionRefreshUnavailableException()
            val nextRefresh = refreshed.refresh_token?.takeIf { it.isNotBlank() } ?: refreshToken
            skipEarlyRefreshFor = nextAccess.takeIf { token ->
                accessTokenSecondsLeft(token)?.let { it <= AccessTokenRefreshMarginSeconds } == true
            }
            context.dataStore.edit { prefs ->
                // Signed out (or signed in again) while the refresh was on its way: leave that alone.
                if (prefs[Keys.refresh] != refreshToken) return@edit
                prefs[Keys.access] = nextAccess
                prefs[Keys.refresh] = nextRefresh
                putOrRemove(prefs, Keys.userId, refreshed.user?.id ?: session.userId)
            }
            true
        }
    }

    private suspend fun endSession(refreshToken: String) {
        var ended = false
        context.dataStore.edit { prefs ->
            // Signed out (or signed in again) while the refresh was on its way: not this session.
            if (prefs[Keys.refresh] != refreshToken) return@edit
            prefs.remove(Keys.access)
            prefs.remove(Keys.refresh)
            prefs.remove(Keys.userId)
            ended = true
        }
        if (ended) _sessionEnded.tryEmit(Unit)
    }

    private fun putOrRemove(prefs: androidx.datastore.preferences.core.MutablePreferences, key: Preferences.Key<String>, value: String?) {
        if (value.isNullOrBlank()) {
            prefs.remove(key)
        } else {
            prefs[key] = value
        }
    }
}
