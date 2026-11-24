package com.hayame.app.core.network

import kotlinx.serialization.Serializable

/** One seasonal theme as the server lists it: on now, or scheduled for later. */
@Serializable
data class SeasonalThemeDto(
    val key: String = "",
    val name: String? = null,
    val greeting: String? = null,
    val message: String? = null,
    val starts_at: String? = null,
    val ends_at: String? = null,
)

@Serializable
data class SeasonalThemesData(
    val server_time: String? = null,
    val themes: List<SeasonalThemeDto> = emptyList(),
)

@Serializable
data class SeasonalThemesEnvelope(
    val data: SeasonalThemesData? = null,
)
