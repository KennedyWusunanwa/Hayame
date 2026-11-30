package com.hayame.app.core.repo

import com.hayame.app.core.network.HayameApi
import com.hayame.app.core.session.SessionStore
import com.hayame.app.core.session.isExpiredTokenMessage
import retrofit2.HttpException
import java.util.concurrent.CancellationException

open class RepositorySupport(
    protected val api: HayameApi,
    protected val sessionStore: SessionStore,
) {
    /** The signed-in header, refreshed first when the token has expired or is about to. */
    protected suspend fun requireAuthHeader(): String {
        return sessionStore.freshAuthHeader(api) ?: throw IllegalStateException("You need to sign in first.")
    }

    /**
     * The header for calls that also work signed out. Never fails: when the token cannot be
     * refreshed right now the stored one is sent as before, and when the session is over the
     * call goes out signed out.
     */
    protected suspend fun optionalAuthHeader(): String? {
        return try {
            sessionStore.freshAuthHeader(api)
        } catch (error: CancellationException) {
            throw error
        } catch (error: Throwable) {
            sessionStore.authHeader()
        }
    }

    /**
     * Runs an authenticated call. When the server refuses the token as expired (a 401, or
     * any 4xx whose body says so), the session is refreshed once and the call retried once.
     * Calls that fail together share one refresh (see [SessionStore.refreshSession]).
     */
    protected suspend fun <T> authedCall(block: suspend (authHeader: String) -> T): T {
        val auth = requireAuthHeader()
        return try {
            block(auth)
        } catch (error: Throwable) {
            if (error is HttpException && error.saysTokenExpired()) {
                val refreshed = sessionStore.refreshSession(api, failedAccessToken = auth.removePrefix("Bearer "))
                if (refreshed) {
                    val retriedAuth = requireAuthHeader()
                    return block(retriedAuth)
                }
            }
            throw error
        }
    }

    private fun HttpException.saysTokenExpired(): Boolean {
        if (code() == 401) return true
        if (code() !in 400..499) return false
        // Peeked, not read: screens still read this body for the server's message.
        val body = runCatching { response()?.errorBody()?.source()?.peek()?.readUtf8() }.getOrNull()
        return isExpiredTokenMessage(body)
    }
}
