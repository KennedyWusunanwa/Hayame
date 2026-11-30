package com.hayame.app.core.repo

import com.hayame.app.BuildConfig
import com.hayame.app.core.network.HayameApi
import com.hayame.app.core.network.NetworkClient
import com.hayame.app.core.session.AccessTokenRejectedException
import com.hayame.app.core.session.SessionStore
import com.hayame.app.core.session.isExpiredTokenMessage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.decodeFromString
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.File
import java.util.UUID

class StorageRepository(
    private val sessionStore: SessionStore,
    private val api: HayameApi = NetworkClient.api,
) {
    @Serializable
    private data class StorageListRequest(
        val prefix: String,
        val limit: Int = 30,
        val offset: Int = 0,
        val sortBy: StorageSortBy = StorageSortBy(),
    )

    @Serializable
    private data class StorageSortBy(
        val column: String = "name",
        val order: String = "desc",
    )

    @Serializable
    private data class StorageObjectItem(
        val name: String? = null,
    )

    private val httpClient = OkHttpClient.Builder().build()

    // These make blocking network calls, so they always hop to the IO dispatcher:
    // called straight from viewModelScope (main thread) they would otherwise throw
    // NetworkOnMainThreadException and the upload would fail every time.
    suspend fun uploadAvatar(userId: String, file: File): String =
        withContext(Dispatchers.IO) { uploadAvatarBlocking(userId, file) }

    /**
     * Runs a Storage call with the signed-in token. The token is refreshed first when it has
     * expired or is about to, and when Storage still refuses it as expired (it answers 400
     * or 403 for that, not 401) the session is refreshed once and the call retried once.
     * A second refusal surfaces as [AccessTokenRejectedException], never as Storage's own text.
     */
    private suspend fun <T> withStorageAuth(block: (authHeader: String) -> T): T {
        val auth = sessionStore.freshAuthHeader(api) ?: throw IllegalStateException("Unauthorized")
        return try {
            block(auth)
        } catch (error: AccessTokenRejectedException) {
            if (!sessionStore.refreshSession(api, failedAccessToken = auth.removePrefix("Bearer "))) throw error
            block(sessionStore.authHeader() ?: throw error)
        }
    }

    private suspend fun uploadAvatarBlocking(userId: String, file: File): String = withStorageAuth { auth ->
        uploadAvatarWithAuth(auth, userId, file)
    }

    private fun uploadAvatarWithAuth(auth: String, userId: String, file: File): String {
        val path = "$userId/avatar-${System.currentTimeMillis()}-${UUID.randomUUID()}.${file.extension.ifBlank { "jpg" }}"
        val buckets = buildList {
            addIfMissing(BuildConfig.SUPABASE_AVATAR_BUCKET)
            addIfMissing(BuildConfig.SUPABASE_STORAGE_BUCKET)
            addIfMissing("car-photos")
            addIfMissing("avatars")
        }
        var lastError: Throwable? = null

        for (bucket in buckets) {
            try {
                uploadObject(
                    authHeader = auth,
                    bucket = bucket,
                    objectPath = path,
                    file = file,
                    isPublic = true,
                )
                val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
                return "$baseUrl/storage/v1/object/public/$bucket/$path"
            } catch (error: Throwable) {
                lastError = error
                if (isBucketNotFound(error)) {
                    continue
                }
                throw error
            }
        }

        throw IllegalStateException("Unable to upload avatar")
    }

    suspend fun findLatestAvatarUrl(userId: String): String? =
        withContext(Dispatchers.IO) { findLatestAvatarUrlBlocking(userId) }

    private suspend fun findLatestAvatarUrlBlocking(userId: String): String? {
        // Best effort, and a list that fails is skipped below: no refresh-and-retry here.
        val auth = runCatching { sessionStore.freshAuthHeader(api) }.getOrNull() ?: return null
        val normalizedUserId = userId.trim()
        if (normalizedUserId.isBlank()) return null

        val buckets = buildList {
            addIfMissing(BuildConfig.SUPABASE_AVATAR_BUCKET)
            addIfMissing(BuildConfig.SUPABASE_STORAGE_BUCKET)
            addIfMissing("avatars")
            addIfMissing("car-photos")
        }

        for (bucket in buckets) {
            val objectName = runCatching {
                listObjects(authHeader = auth, bucket = bucket, prefix = normalizedUserId)
                    .firstOrNull { item ->
                        item.name
                            ?.trim()
                            ?.lowercase()
                            ?.startsWith("avatar-") == true
                    }?.name
            }.getOrNull() ?: continue

            return publicObjectUrl(bucket = bucket, objectPath = "$normalizedUserId/$objectName")
        }

        return null
    }

    suspend fun uploadHostId(userId: String, side: String, file: File): String =
        withContext(Dispatchers.IO) { uploadHostIdBlocking(userId, side, file) }

    private suspend fun uploadHostIdBlocking(userId: String, side: String, file: File): String {
        val normalizedSide = if (side.lowercase() == "back") "back" else "front"
        val path = "$userId/$normalizedSide-${System.currentTimeMillis()}-${UUID.randomUUID()}.${file.extension.ifBlank { "jpg" }}"
        withStorageAuth { auth ->
            uploadObject(
                authHeader = auth,
                bucket = BuildConfig.SUPABASE_HOST_ID_BUCKET.ifBlank { "host-ids" },
                objectPath = path,
                file = file,
                isPublic = false,
            )
        }
        return path
    }

    /**
     * Uploads one renter verification photo (a prepared JPEG) to the private ID bucket.
     * [kind] is `face`, `licence-front` or `licence-back`. Returns the storage path, which
     * always sits in the renter's own folder as the server requires.
     */
    suspend fun uploadRenterVerificationPhoto(userId: String, kind: String, file: File): String =
        withContext(Dispatchers.IO) {
            val path = "$userId/renter-$kind-${System.currentTimeMillis()}.jpg"
            withStorageAuth { auth ->
                uploadObject(
                    authHeader = auth,
                    bucket = BuildConfig.SUPABASE_HOST_ID_BUCKET.ifBlank { "host-ids" },
                    objectPath = path,
                    file = file,
                    isPublic = false,
                )
            }
            path
        }

    private fun uploadObject(
        authHeader: String,
        bucket: String,
        objectPath: String,
        file: File,
        isPublic: Boolean,
    ) {
        val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
        require(baseUrl.isNotBlank()) { "SUPABASE_URL is missing" }
        require(BuildConfig.SUPABASE_ANON_KEY.isNotBlank()) { "SUPABASE_ANON_KEY is missing" }

        val encodedPath = objectPath.split("/").joinToString("/") { part -> java.net.URLEncoder.encode(part, "UTF-8").replace("+", "%20") }
        val url = "$baseUrl/storage/v1/object/$bucket/$encodedPath"

        val mime = when {
            file.name.lowercase().endsWith(".png") -> "image/png"
            file.name.lowercase().endsWith(".webp") -> "image/webp"
            else -> "image/jpeg"
        }
        val body = file.readBytes().toRequestBody(mime.toMediaType())

        val request = Request.Builder()
            .url(url)
            .header("Authorization", authHeader)
            .header("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .header("x-upsert", "false")
            .header("Cache-Control", if (isPublic) "3600" else "0")
            .put(body)
            .build()

        val response = httpClient.newCall(request).execute()
        if (!response.isSuccessful) {
            val raw = response.body?.string().orEmpty()
            // Preserve bucket-fallback detection, but never let the raw Supabase body
            // (a direct-to-Supabase response, not sanitized by our backend) reach the UI.
            if (isBucketNotFound(raw)) throw IllegalStateException("bucket not found")
            // An expired token comes back as 400 or 403 with the reason only in the body.
            if (response.code == 401 || isExpiredTokenMessage(raw)) throw AccessTokenRejectedException()
            throw IllegalStateException("Storage upload failed (${response.code})")
        }
    }

    private fun listObjects(
        authHeader: String,
        bucket: String,
        prefix: String,
    ): List<StorageObjectItem> {
        val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
        require(baseUrl.isNotBlank()) { "SUPABASE_URL is missing" }
        require(BuildConfig.SUPABASE_ANON_KEY.isNotBlank()) { "SUPABASE_ANON_KEY is missing" }

        val payload = NetworkClient.json.encodeToString(
            StorageListRequest(
                prefix = prefix,
                limit = 30,
                offset = 0,
                sortBy = StorageSortBy(column = "name", order = "desc"),
            ),
        )
        val request = Request.Builder()
            .url("$baseUrl/storage/v1/object/list/$bucket")
            .header("Authorization", authHeader)
            .header("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .post(payload.toRequestBody("application/json".toMediaType()))
            .build()

        val response = httpClient.newCall(request).execute()
        val raw = response.body?.string().orEmpty()
        if (!response.isSuccessful) {
            if (isBucketNotFound(raw)) return emptyList()
            throw IllegalStateException("Storage list failed (${response.code})")
        }
        if (raw.isBlank()) return emptyList()
        return NetworkClient.json.decodeFromString(raw)
    }

    private fun publicObjectUrl(bucket: String, objectPath: String): String {
        val baseUrl = BuildConfig.SUPABASE_URL.trimEnd('/')
        val encodedPath = objectPath
            .split("/")
            .joinToString("/") { part -> java.net.URLEncoder.encode(part, "UTF-8").replace("+", "%20") }
        return "$baseUrl/storage/v1/object/public/$bucket/$encodedPath"
    }

    private fun MutableList<String>.addIfMissing(raw: String) {
        val trimmed = raw.trim()
        if (trimmed.isBlank() || contains(trimmed)) return
        add(trimmed)
    }

    private fun isBucketNotFound(error: Throwable): Boolean {
        val message = error.message.orEmpty().lowercase()
        return "bucket" in message && ("not found" in message || "does not exist" in message)
    }

    private fun isBucketNotFound(message: String): Boolean {
        val normalized = message.lowercase()
        return "bucket" in normalized && ("not found" in normalized || "does not exist" in normalized)
    }
}
