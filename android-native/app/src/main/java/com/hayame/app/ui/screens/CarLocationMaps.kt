package com.hayame.app.ui.screens

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Address
import android.location.Geocoder
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DirectionsCar
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.MyLocation
import androidx.compose.material.icons.outlined.PinDrop
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.platform.LocalView
import android.view.ViewGroup
import android.view.WindowManager
import androidx.core.view.WindowCompat
import androidx.core.content.ContextCompat
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import com.google.android.gms.maps.CameraUpdateFactory
import com.google.android.gms.maps.GoogleMapOptions
import com.google.android.gms.maps.model.BitmapDescriptorFactory
import com.google.android.gms.maps.model.CameraPosition
import com.google.android.gms.maps.model.LatLng
import com.google.android.gms.maps.model.LatLngBounds
import com.google.android.gms.tasks.CancellationTokenSource
import com.google.maps.android.compose.Circle
import com.google.maps.android.compose.GoogleMap
import com.google.maps.android.compose.MapProperties
import com.google.maps.android.compose.MapType
import com.google.maps.android.compose.MapUiSettings
import com.google.maps.android.compose.Marker
import com.google.maps.android.compose.rememberCameraPositionState
import com.google.maps.android.compose.rememberMarkerState
import com.hayame.app.BuildConfig
import com.hayame.app.core.network.CarAreaDto
import com.hayame.app.core.network.CarPinDto
import com.hayame.app.ui.theme.LocalHayameColors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Locale
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.roundToInt

// Where a car is kept, on a Google map.
//
// Two versions of the same place exist, and the server decides who gets which
// (GET api/cars/{id}/location):
//   - the PIN: the exact spot the host marked. Only the car's host and Hayame's team
//     ever receive it.
//   - the AREA: a circle that contains the car, with its centre moved away from the pin.
//     This is all a renter's phone ever receives.

/**
 * Debug builds: `--ez hayame_sample_area true` shows a made-up circle in Accra on every car
 * page, to check the map without marking a real car (set in MainActivity).
 */
object CarMapsDebug {
    var sampleArea: CarAreaDto? = null

    /** `--ez hayame_pin_picker true` with `--es hayame_open listing_editor` opens the pin map. */
    var openPinPicker = false
}

/** False when this build has no Maps key: the maps are then left out. */
val carMapsAvailable: Boolean get() = BuildConfig.MAPS_API_KEY.isNotBlank()

private val ACCRA = LatLng(5.6037, -0.1870)
private val STATUS_BAR_BLUE = Color(0xFF0F85E3)
private val GHANA_SEARCH_BOUNDS = LatLngBounds(LatLng(4.5, -3.5), LatLng(11.4, 1.4))

fun isInsideGhana(lat: Double, lng: Double): Boolean =
    lat in 4.5..11.4 && lng in -3.5..1.4

/** A zoom level that shows about [meters] across a phone-sized map at [lat]. */
private fun zoomFor(meters: Double, lat: Double): Float {
    val metersPerPixelAtZoom0 = 156_543.03392 * cos(Math.toRadians(lat))
    val widthPx = 360.0
    val zoom = ln(metersPerPixelAtZoom0 * widthPx / meters) / ln(2.0)
    return zoom.toFloat().coerceIn(3f, 19f)
}

/** A short, readable address, such as "Mensah Close, East Legon, Accra". */
private fun Address.shortLabel(): String? {
    val parts = mutableListOf<String>()
    listOf(featureName, thoroughfare, subLocality, locality).forEach { raw ->
        val part = raw?.trim().orEmpty()
        if (part.isEmpty() || part.contains('+')) return@forEach
        if (part.all { it.isDigit() }) return@forEach
        if (parts.any { it.contains(part, ignoreCase = true) || part.contains(it, ignoreCase = true) }) return@forEach
        parts += part
    }
    return parts.take(3).joinToString(", ").takeIf { it.isNotBlank() }?.take(200)
}

// MARK: Renter: the general area

/**
 * "General area" on a car's page: a circle the car is somewhere inside. Shown only when the
 * host has marked the car's spot and this build can draw maps.
 */
@Composable
fun CarAreaSection(area: CarAreaDto, placeName: String?, modifier: Modifier = Modifier) {
    val colors = LocalHayameColors.current
    val center = LatLng(area.lat, area.lng)
    val cameraState = rememberCameraPositionState(key = "${area.lat},${area.lng}") {
        // Lite maps only take whole zoom levels; rounding down keeps the whole circle in view.
        position = CameraPosition.fromLatLngZoom(center, zoomFor(area.radiusMeters * 2.7, area.lat).toInt().toFloat())
    }
    val place = placeName?.takeIf { it.isNotBlank() }
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("General area", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = colors.brandNavy)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(220.dp)
                .clip(RoundedCornerShape(16.dp))
                .border(1.dp, colors.border, RoundedCornerShape(16.dp))
                .semantics {
                    contentDescription = "Map of the general area${place?.let { " in $it" } ?: ""} where this car is kept"
                },
        ) {
            GoogleMap(
                modifier = Modifier.fillMaxSize(),
                cameraPositionState = cameraState,
                // A still picture of the map: scrolls with the page and costs nothing extra.
                googleMapOptionsFactory = { GoogleMapOptions().liteMode(true) },
                uiSettings = MapUiSettings(
                    compassEnabled = false,
                    mapToolbarEnabled = false,
                    myLocationButtonEnabled = false,
                    zoomControlsEnabled = false,
                    scrollGesturesEnabled = false,
                    zoomGesturesEnabled = false,
                    rotationGesturesEnabled = false,
                    tiltGesturesEnabled = false,
                ),
                // A click handler stops a lite map from opening the Google Maps app.
                onMapClick = {},
            ) {
                Circle(
                    center = center,
                    radius = area.radiusMeters,
                    strokeColor = colors.brandBlue,
                    strokeWidth = 5f,
                    fillColor = colors.brandBlue.copy(alpha = 0.18f),
                )
            }
        }
        Text(
            "The car is kept somewhere inside the circle${place?.let { ", in $it" } ?: ""}. " +
                "For the host's security the exact spot is not shown. You and the host agree the " +
                "pick-up point in the Hayame chat once you have booked.",
            style = MaterialTheme.typography.bodyMedium,
            color = colors.mutedText,
            lineHeight = 20.sp,
        )
    }
}

// MARK: Host: the field in the listing form

/** "Where the car is kept" in the listing form: a small map of the pin, or a button to mark it. */
@Composable
fun CarPinField(
    pin: CarPinDto?,
    isLoading: Boolean,
    error: String?,
    onEdit: () -> Unit,
) {
    val colors = LocalHayameColors.current
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("Where the car is kept", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, color = colors.brandNavy)
        Text(
            "Mark the exact spot. Only Hayame's team sees it. Renters see a general area on the map, never the pin.",
            style = MaterialTheme.typography.bodySmall,
            color = colors.mutedText,
        )
        when {
            !carMapsAvailable -> Text(
                "The map is not available right now. You can save the listing and add the car's location later.",
                style = MaterialTheme.typography.bodyMedium,
                color = colors.mutedText,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(colors.fieldBackground, RoundedCornerShape(12.dp))
                    .padding(12.dp),
            )

            isLoading -> Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(150.dp)
                    .background(colors.fieldBackground, RoundedCornerShape(16.dp)),
                contentAlignment = Alignment.Center,
            ) {
                CircularProgressIndicator(modifier = Modifier.size(24.dp), strokeWidth = 2.dp, color = colors.brandBlue)
            }

            pin != null -> Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(16.dp))
                    .border(1.dp, colors.border, RoundedCornerShape(16.dp))
                    .background(colors.fieldBackground)
                    .clickable(onClickLabel = "Move the pin", onClick = onEdit),
            ) {
                PinPreviewMap(pin)
                Row(
                    modifier = Modifier.fillMaxWidth().padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(Icons.Outlined.PinDrop, contentDescription = null, tint = colors.brandBlue, modifier = Modifier.size(20.dp))
                    Text(
                        pin.label ?: "Pin set",
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = colors.brandNavy,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Text("Move", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = colors.brandBlue)
                }
            }

            else -> {
                val stroke = if (error == null) colors.brandBlue.copy(alpha = 0.35f) else colors.danger
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(colors.brandBlue.copy(alpha = 0.06f))
                        .dashedBorder(stroke)
                        .clickable(onClick = onEdit)
                        .padding(vertical = 22.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Outlined.PinDrop, contentDescription = null, tint = colors.brandBlue, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(10.dp))
                    Text("Mark the spot on the map", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold, color = colors.brandBlue)
                }
            }
        }
        if (error != null) {
            Text(error, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold, color = colors.danger)
        }
    }
}

private fun Modifier.dashedBorder(color: Color): Modifier = drawBehind {
    drawRoundRect(
        color = color,
        style = Stroke(width = 1.2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(6.dp.toPx(), 4.dp.toPx()))),
        cornerRadius = CornerRadius(16.dp.toPx()),
    )
}

@Composable
private fun PinPreviewMap(pin: CarPinDto) {
    val position = LatLng(pin.lat, pin.lng)
    val cameraState = rememberCameraPositionState(key = "${pin.lat},${pin.lng}") {
        this.position = CameraPosition.fromLatLngZoom(position, zoomFor(700.0, pin.lat).toInt().toFloat())
    }
    val markerState = rememberMarkerState(key = "${pin.lat},${pin.lng}", position = position)
    GoogleMap(
        modifier = Modifier.fillMaxWidth().height(150.dp),
        cameraPositionState = cameraState,
        googleMapOptionsFactory = { GoogleMapOptions().liteMode(true) },
        uiSettings = MapUiSettings(mapToolbarEnabled = false, zoomControlsEnabled = false, myLocationButtonEnabled = false),
        onMapClick = {},
    ) {
        Marker(
            state = markerState,
            // Brand blue (#1484D9 is hue 206), as on iPhone.
            icon = BitmapDescriptorFactory.defaultMarker(206f),
            onClick = { true },
        )
    }
}

// MARK: Host: marking the spot

/**
 * Full-screen map for marking where the car is kept. The pin stays in the middle and the
 * map moves under it; search, "my location" and satellite view help find the exact gate.
 */
@Composable
fun CarPinPickerDialog(
    initialPin: CarPinDto?,
    /** Where to start when there is no pin yet, such as "East Legon, Greater Accra Region". */
    placeHint: String,
    onDismiss: () -> Unit,
    onSet: (CarPinDto) -> Unit,
) {
    // A dialog window is not told where the system bars are, so their sizes come from the
    // screen underneath, which is drawn edge to edge.
    val barPadding = PaddingValues(
        top = WindowInsets.statusBars.asPaddingValues().calculateTopPadding(),
        bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding(),
    )
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        // A full-screen page, not a floating box: the whole screen, no dimming, and the
        // system bars' space handed to the content (status bar above, gesture bar below).
        val window = (LocalView.current.parent as? DialogWindowProvider)?.window
        SideEffect {
            window?.let {
                it.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
                it.setDimAmount(0f)
                it.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS)
                it.addFlags(WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS)
                @Suppress("DEPRECATION")
                it.statusBarColor = android.graphics.Color.TRANSPARENT
                @Suppress("DEPRECATION")
                it.navigationBarColor = android.graphics.Color.TRANSPARENT
                WindowCompat.setDecorFitsSystemWindows(it, false)
            }
        }
        CarPinPickerContent(
            initialPin = initialPin,
            placeHint = placeHint,
            barPadding = barPadding,
            onDismiss = onDismiss,
            onSet = onSet,
        )
    }
}

private sealed interface LocateOutcome {
    data class Found(val lat: Double, val lng: Double) : LocateOutcome
    data object Denied : LocateOutcome
    data object Failed : LocateOutcome
}

private fun hasPreciseLocationPermission(context: Context): Boolean =
    ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
        ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

@SuppressLint("MissingPermission")
private suspend fun currentPosition(context: Context): LocateOutcome {
    if (!hasPreciseLocationPermission(context)) return LocateOutcome.Denied
    return try {
        val client = LocationServices.getFusedLocationProviderClient(context)
        val cts = CancellationTokenSource()
        val location = try {
            withTimeoutOrNull(15_000) {
                client.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, cts.token).await()
            }
        } finally {
            cts.cancel()
        }
        if (location == null) LocateOutcome.Failed else LocateOutcome.Found(location.latitude, location.longitude)
    } catch (_: Exception) {
        LocateOutcome.Failed
    }
}

@Suppress("DEPRECATION")
private suspend fun searchPlaces(context: Context, query: String): List<Address> = withContext(Dispatchers.IO) {
    if (!Geocoder.isPresent()) return@withContext emptyList()
    runCatching {
        Geocoder(context, Locale.getDefault()).getFromLocationName(
            query,
            6,
            GHANA_SEARCH_BOUNDS.southwest.latitude,
            GHANA_SEARCH_BOUNDS.southwest.longitude,
            GHANA_SEARCH_BOUNDS.northeast.latitude,
            GHANA_SEARCH_BOUNDS.northeast.longitude,
        ).orEmpty()
    }.getOrDefault(emptyList()).filter { it.hasLatitude() && it.hasLongitude() && isInsideGhana(it.latitude, it.longitude) }
}

@Suppress("DEPRECATION")
private suspend fun describePlace(context: Context, lat: Double, lng: Double): String? = withContext(Dispatchers.IO) {
    if (!Geocoder.isPresent()) return@withContext null
    runCatching {
        Geocoder(context, Locale.getDefault()).getFromLocation(lat, lng, 1)?.firstOrNull()?.shortLabel()
    }.getOrNull()
}

@Composable
private fun CarPinPickerContent(
    initialPin: CarPinDto?,
    placeHint: String,
    barPadding: PaddingValues,
    onDismiss: () -> Unit,
    onSet: (CarPinDto) -> Unit,
) {
    val colors = LocalHayameColors.current
    val context = LocalContext.current
    val focusManager = LocalFocusManager.current
    val scope = rememberCoroutineScope()
    val cameraState = rememberCameraPositionState {
        position = if (initialPin != null) {
            CameraPosition.fromLatLngZoom(LatLng(initialPin.lat, initialPin.lng), zoomFor(600.0, initialPin.lat))
        } else {
            CameraPosition.fromLatLngZoom(ACCRA, zoomFor(6_000.0, ACCRA.latitude))
        }
    }
    var label by remember { mutableStateOf(initialPin?.label) }
    var isDescribing by remember { mutableStateOf(false) }
    var satellite by remember { mutableStateOf(false) }
    var query by remember { mutableStateOf("") }
    var results by remember { mutableStateOf<List<Address>>(emptyList()) }
    var isSearching by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<String?>(null) }
    var isLocating by remember { mutableStateOf(false) }
    var describeJob by remember { mutableStateOf<Job?>(null) }
    var skipNextDescribe by remember { mutableStateOf(initialPin?.label != null) }

    val target = cameraState.position.target
    val isMoving = cameraState.isMoving
    val insideGhana = isInsideGhana(target.latitude, target.longitude)

    BackHandler(onBack = onDismiss)

    fun moveTo(lat: Double, lng: Double, meters: Double) {
        scope.launch {
            runCatching {
                cameraState.animate(CameraUpdateFactory.newLatLngZoom(LatLng(lat, lng), zoomFor(meters, lat)), 450)
            }
        }
    }

    // Starts on the host's city when there is no pin yet.
    LaunchedEffect(Unit) {
        if (initialPin == null && placeHint.isNotBlank()) {
            searchPlaces(context, "$placeHint, Ghana").firstOrNull()?.let { moveTo(it.latitude, it.longitude, 4_000.0) }
        }
    }

    // A readable address under the pin once the map stops. Purely a label.
    LaunchedEffect(isMoving) {
        if (isMoving) return@LaunchedEffect
        if (skipNextDescribe) {
            skipNextDescribe = false
            return@LaunchedEffect
        }
        describeJob?.cancel()
        label = null
        val spot = cameraState.position.target
        if (!isInsideGhana(spot.latitude, spot.longitude)) return@LaunchedEffect
        isDescribing = true
        describeJob = scope.launch {
            delay(350)
            label = describePlace(context, spot.latitude, spot.longitude)
            isDescribing = false
        }
    }

    fun runLocate() {
        scope.launch {
            isLocating = true
            notice = null
            when (val outcome = currentPosition(context)) {
                is LocateOutcome.Found -> if (isInsideGhana(outcome.lat, outcome.lng)) {
                    moveTo(outcome.lat, outcome.lng, 300.0)
                } else {
                    notice = "You seem to be outside Ghana. Search for the place instead."
                }
                LocateOutcome.Denied -> notice = "Location access is off for Hayame. Turn it on in Settings, or search for the place instead."
                LocateOutcome.Failed -> notice = "Your location could not be found just now. Search for the place instead."
            }
            isLocating = false
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
        if (granted.values.any { it }) {
            runLocate()
        } else {
            notice = "Location access is off for Hayame. Turn it on in Settings, or search for the place instead."
        }
    }

    fun runSearch() {
        val text = query.trim()
        if (text.isEmpty()) return
        focusManager.clearFocus()
        scope.launch {
            isSearching = true
            notice = null
            results = searchPlaces(context, text)
            if (results.isEmpty()) {
                notice = "No place in Ghana matched “$text”. Try a nearby landmark, or move the map yourself."
            }
            isSearching = false
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.cardBackground),
    ) {
        // The app's brand-blue status bar, as on every other screen (its icons are white).
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(barPadding.calculateTopPadding())
                .background(STATUS_BAR_BLUE),
        )
        // Header
        Column(
            modifier = Modifier
                .padding(horizontal = 16.dp)
                .padding(top = 8.dp, bottom = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(modifier = Modifier.fillMaxWidth()) {
                TextButton(onClick = onDismiss, modifier = Modifier.align(Alignment.CenterStart)) {
                    Text("Cancel", color = colors.brandBlue, fontWeight = FontWeight.SemiBold)
                }
                Text(
                    "Where the car is kept",
                    modifier = Modifier.align(Alignment.Center),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = colors.brandNavy,
                )
            }
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                placeholder = { Text("Search for a place, such as Adenta Housing Down", maxLines = 1, overflow = TextOverflow.Ellipsis) },
                leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null, tint = colors.mutedText) },
                trailingIcon = {
                    when {
                        isSearching -> CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = colors.brandBlue)
                        query.isNotEmpty() -> IconButton(onClick = { query = ""; results = emptyList() }) {
                            Icon(Icons.Outlined.Close, contentDescription = "Clear search", tint = colors.mutedText)
                        }
                    }
                },
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { runSearch() }),
                shape = RoundedCornerShape(14.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = colors.fieldBackground,
                    unfocusedContainerColor = colors.fieldBackground,
                    focusedBorderColor = colors.brandBlue,
                    unfocusedBorderColor = Color.Transparent,
                ),
            )
        }

        // Map, with the pin fixed in the middle
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            GoogleMap(
                modifier = Modifier.fillMaxSize(),
                cameraPositionState = cameraState,
                properties = MapProperties(mapType = if (satellite) MapType.HYBRID else MapType.NORMAL),
                uiSettings = MapUiSettings(
                    compassEnabled = false,
                    mapToolbarEnabled = false,
                    myLocationButtonEnabled = false,
                    zoomControlsEnabled = false,
                    rotationGesturesEnabled = false,
                    tiltGesturesEnabled = false,
                ),
                onMapClick = { focusManager.clearFocus(); results = emptyList() },
            )
            CentrePin(isMoving = isMoving, modifier = Modifier.align(Alignment.Center))

            Column(
                modifier = Modifier.align(Alignment.BottomEnd).padding(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                MapRoundButton(
                    icon = if (satellite) Icons.Outlined.Map else Icons.Outlined.Layers,
                    label = if (satellite) "Show the map" else "Show satellite view",
                ) { satellite = !satellite }
                MapRoundButton(icon = Icons.Outlined.MyLocation, label = "Use my location", busy = isLocating) {
                    focusManager.clearFocus()
                    if (hasPreciseLocationPermission(context)) {
                        runLocate()
                    } else {
                        permissionLauncher.launch(
                            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
                        )
                    }
                }
            }

            if (results.isNotEmpty()) {
                Column(
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .padding(horizontal = 16.dp, vertical = 8.dp)
                        .fillMaxWidth()
                        .shadow(6.dp, RoundedCornerShape(14.dp))
                        .background(colors.cardBackground, RoundedCornerShape(14.dp)),
                ) {
                    results.forEachIndexed { index, address ->
                        val title = address.featureName?.takeUnless { it.contains('+') } ?: address.shortLabel() ?: "Place"
                        val detail = address.shortLabel()?.takeIf { it != title }
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    results = emptyList()
                                    query = title
                                    focusManager.clearFocus()
                                    moveTo(address.latitude, address.longitude, 500.0)
                                }
                                .padding(horizontal = 14.dp, vertical = 11.dp),
                        ) {
                            Text(title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = colors.brandNavy)
                            if (detail != null) {
                                Text(detail, style = MaterialTheme.typography.bodySmall, color = colors.mutedText)
                            }
                        }
                        if (index < results.lastIndex) HorizontalDivider(color = colors.border)
                    }
                }
            }
        }

        // Bottom panel
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(colors.cardBackground)
                .padding(bottom = barPadding.calculateBottomPadding())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            val placeText = when {
                !insideGhana -> "The car's location must be in Ghana."
                isMoving -> "Moving the pin…"
                label != null -> label!!
                isDescribing -> "Finding the address…"
                else -> String.format(Locale.US, "%.5f, %.5f", target.latitude, target.longitude)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
                Icon(
                    Icons.Outlined.PinDrop,
                    contentDescription = null,
                    tint = if (insideGhana) colors.brandBlue else colors.danger,
                    modifier = Modifier.size(20.dp),
                )
                Text(
                    placeText,
                    style = MaterialTheme.typography.bodyLarge,
                    fontWeight = FontWeight.SemiBold,
                    color = if (insideGhana) colors.brandNavy else colors.danger,
                )
            }
            Text(
                notice ?: "Move the map until the pin sits on the spot where the car is parked. Renters only ever see a general area.",
                style = MaterialTheme.typography.bodySmall,
                color = if (notice == null) colors.mutedText else colors.danger,
            )
            Button(
                onClick = {
                    val spot = cameraState.position.target
                    onSet(
                        CarPinDto(
                            lat = (spot.latitude * 1_000_000).roundToInt() / 1_000_000.0,
                            lng = (spot.longitude * 1_000_000).roundToInt() / 1_000_000.0,
                            label = label,
                        ),
                    )
                    onDismiss()
                },
                enabled = insideGhana && !isMoving,
                modifier = Modifier.fillMaxWidth().height(50.dp),
                shape = RoundedCornerShape(16.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = colors.brandBlue,
                    contentColor = Color.White,
                    disabledContainerColor = colors.brandBlue.copy(alpha = 0.45f),
                    disabledContentColor = Color.White,
                ),
                elevation = ButtonDefaults.buttonElevation(defaultElevation = 0.dp, pressedElevation = 0.dp),
            ) {
                Text("Set location", style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold, color = Color.White)
            }
        }
    }
}

/** The pin's tip marks the middle of the map. */
@Composable
private fun CentrePin(isMoving: Boolean, modifier: Modifier = Modifier) {
    val colors = LocalHayameColors.current
    val lift by animateDpAsState(if (isMoving) 8.dp else 0.dp, label = "pinLift")
    Box(modifier = modifier, contentAlignment = Alignment.Center) {
        Box(
            modifier = Modifier
                .size(width = if (isMoving) 10.dp else 14.dp, height = if (isMoving) 4.dp else 6.dp)
                .background(Color.Black.copy(alpha = 0.22f), CircleShape),
        )
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            // Lifts the tip (not the middle) onto the centre.
            modifier = Modifier.offset(y = -(23.dp + lift)),
        ) {
            Box(
                modifier = Modifier
                    .size(30.dp)
                    .background(colors.brandBlue, CircleShape)
                    .border(BorderStroke(2.5.dp, Color.White), CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Outlined.DirectionsCar, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
            }
            Box(modifier = Modifier.size(width = 3.dp, height = 16.dp).background(colors.brandBlue))
        }
    }
}

@Composable
private fun MapRoundButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    busy: Boolean = false,
    onClick: () -> Unit,
) {
    val colors = LocalHayameColors.current
    Box(
        modifier = Modifier
            .size(46.dp)
            .shadow(3.dp, CircleShape)
            .background(colors.cardBackground, CircleShape)
            .border(1.dp, colors.border, CircleShape)
            .clickable(enabled = !busy, onClickLabel = label, onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        if (busy) {
            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = colors.brandBlue)
        } else {
            Icon(icon, contentDescription = null, tint = colors.brandBlue, modifier = Modifier.size(20.dp))
        }
    }
}
