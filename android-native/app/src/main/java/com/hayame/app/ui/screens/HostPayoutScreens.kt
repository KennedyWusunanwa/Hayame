package com.hayame.app.ui.screens

import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalance
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.PhoneIphone
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.hayame.app.core.network.PayoutMethodBank
import com.hayame.app.core.network.PayoutMethodMobileMoney
import com.hayame.app.core.network.PayoutProvider
import com.hayame.app.ui.components.HayameShimmerBlock
import com.hayame.app.ui.theme.LocalHayameColors
import com.hayame.app.ui.viewmodel.AppViewModel
import kotlinx.coroutines.flow.first

// MARK: Payout details ----------------------------------------------------------------------------
//
// The form a host fills in to say where their earnings go: mobile money or a bank account,
// which network or bank, the number and the name on the account. Opened from the "Where you
// get paid" card on the host Earnings screen.

/** Shown wherever payout details cannot be set yet. */
internal const val PayoutUnavailableNote = "Payout details will be available here shortly."

private const val PayoutSecurityNote =
    "We email you every time these details change. Hayame staff will never ask for your PIN or password."

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HostPayoutDetailsScreen(viewModel: AppViewModel, onBack: () -> Unit) {
    val colors = LocalHayameColors.current
    val payouts by viewModel.hostPayouts.collectAsState()
    val providersState by viewModel.payoutProviders.collectAsState()
    val save by viewModel.payoutMethodSave.collectAsState()
    val savedMethod = payouts.summary?.method

    var method by rememberSaveable { mutableStateOf(savedMethod?.method ?: PayoutMethodMobileMoney) }
    var providerCode by rememberSaveable { mutableStateOf(savedMethod?.providerCode.orEmpty()) }
    var providerName by rememberSaveable { mutableStateOf(savedMethod?.providerName.orEmpty()) }
    // The saved number only ever comes back masked, so it is typed again on every change.
    var accountNumber by rememberSaveable { mutableStateOf("") }
    var accountName by rememberSaveable { mutableStateOf(savedMethod?.accountName.orEmpty()) }
    var localError by rememberSaveable { mutableStateOf<String?>(null) }
    var pickerOpen by remember { mutableStateOf(false) }
    var entered by rememberSaveable { mutableStateOf(false) }

    val isBank = method == PayoutMethodBank
    val latestOnBack by rememberUpdatedState(onBack)

    LaunchedEffect(Unit) {
        if (!entered) {
            entered = true
            // An outcome left over from an earlier visit is not this visit's.
            viewModel.resetPayoutMethodSave()
        }
        viewModel.loadPayoutProviders()
        if (viewModel.hostPayouts.value.summary == null) viewModel.loadHostPayouts()
        // Saved: the server's message is on its way to the snackbar, the summary is being
        // loaded again, and this page closes.
        viewModel.payoutMethodSave.first { it.savedMessage != null }
        viewModel.resetPayoutMethodSave()
        latestOnBack()
    }

    // While the details are on their way, stay.
    val leave: () -> Unit = { if (!save.inProgress) onBack() }
    BackHandler(enabled = save.inProgress) {}

    fun clearErrors() {
        localError = null
        if (save.error != null) viewModel.resetPayoutMethodSave()
    }

    fun submit() {
        val number = accountNumber.filter { it.isDigit() }
        val name = accountName.trim()
        localError = when {
            providerCode.isBlank() -> if (isBank) "Choose your bank from the list." else "Choose your mobile money network."
            number.length < 6 -> if (isBank) "Enter your bank account number." else "Enter your mobile money number, for example 024 123 4567."
            name.isEmpty() -> "Enter the name on the account, exactly as your bank or network has it."
            else -> null
        }
        if (localError != null) return
        viewModel.savePayoutMethod(
            method = method,
            providerCode = providerCode,
            accountNumber = number,
            accountName = name,
        )
    }

    Scaffold(
        containerColor = colors.pageBackground,
        topBar = { ScreenTopBar(title = "Payout details", onBack = leave) },
    ) { inner ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(top = inner.calculateTopPadding())
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(start = 20.dp, end = 20.dp, top = 8.dp, bottom = inner.calculateBottomPadding() + 24.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            when {
                // Nothing known yet: wait for the first answer before offering the form.
                !payouts.settled && payouts.summary == null -> {
                    HayameShimmerBlock(modifier = Modifier.fillMaxWidth().height(64.dp), cornerRadius = 18.dp)
                    HayameShimmerBlock(modifier = Modifier.fillMaxWidth().height(56.dp), cornerRadius = 14.dp)
                    HayameShimmerBlock(modifier = Modifier.fillMaxWidth().height(56.dp), cornerRadius = 14.dp)
                }
                !payouts.available -> PayoutNoteCard(PayoutUnavailableNote)
                else -> {
                    Text(
                        if (savedMethod == null) {
                            "Tell us where to send your earnings."
                        } else {
                            "Change where we send your earnings. For your safety, enter the number again."
                        },
                        style = MaterialTheme.typography.bodyLarge,
                        color = colors.brandNavy.copy(alpha = 0.78f),
                    )

                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        PayoutFieldLabel("How you want to be paid")
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            PayoutMethodOption(
                                title = "Mobile money",
                                icon = Icons.Outlined.PhoneIphone,
                                selected = !isBank,
                                enabled = !save.inProgress,
                                modifier = Modifier.weight(1f),
                            ) {
                                if (isBank) {
                                    method = PayoutMethodMobileMoney
                                    providerCode = ""
                                    providerName = ""
                                    accountNumber = ""
                                    clearErrors()
                                }
                            }
                            PayoutMethodOption(
                                title = "Bank account",
                                icon = Icons.Outlined.AccountBalance,
                                selected = isBank,
                                enabled = !save.inProgress,
                                modifier = Modifier.weight(1f),
                            ) {
                                if (!isBank) {
                                    method = PayoutMethodBank
                                    providerCode = ""
                                    providerName = ""
                                    accountNumber = ""
                                    clearErrors()
                                }
                            }
                        }
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        PayoutFieldLabel(if (isBank) "Bank" else "Mobile money network")
                        val listReady = providersState.providers?.forMethod(method).orEmpty().isNotEmpty()
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 56.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .background(colors.fieldBackground)
                                .border(1.dp, colors.border, RoundedCornerShape(14.dp))
                                .clickable(enabled = listReady && !save.inProgress, role = Role.DropdownList) { pickerOpen = true }
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                when {
                                    providerName.isNotBlank() -> providerName
                                    providersState.isLoading && !listReady -> "Loading the list..."
                                    isBank -> "Choose your bank"
                                    else -> "Choose your network"
                                },
                                style = MaterialTheme.typography.bodyLarge,
                                color = if (providerName.isNotBlank()) colors.brandNavy else colors.mutedText,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            if (providersState.isLoading && !listReady) {
                                CircularProgressIndicator(modifier = Modifier.size(18.dp), color = colors.brandBlue, strokeWidth = 2.dp)
                            } else {
                                Icon(Icons.Outlined.ExpandMore, contentDescription = null, tint = colors.mutedText)
                            }
                        }
                        if (!listReady && !providersState.isLoading) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    providersState.error ?: "Couldn't load the list. Please try again.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = colors.danger,
                                    modifier = Modifier.weight(1f),
                                )
                                TextButton(onClick = { viewModel.loadPayoutProviders(force = true) }) {
                                    Text("Try again", color = colors.brandBlue, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }

                    PayoutTextField(
                        label = if (isBank) "Account number" else "Mobile money number",
                        value = accountNumber,
                        onValueChange = { typed ->
                            accountNumber = typed.filter { it.isDigit() }.take(20)
                            clearErrors()
                        },
                        placeholder = if (isBank) "Digits only" else "024 123 4567",
                        enabled = !save.inProgress,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Next),
                    )

                    PayoutTextField(
                        label = "Name on the account",
                        value = accountName,
                        onValueChange = { typed ->
                            accountName = typed.take(80)
                            clearErrors()
                        },
                        placeholder = "Exactly as your bank or network has it",
                        enabled = !save.inProgress,
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Text,
                            capitalization = KeyboardCapitalization.Words,
                            imeAction = ImeAction.Done,
                        ),
                    )

                    val error = localError ?: save.error
                    if (error != null) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(colors.danger.copy(alpha = 0.1f), RoundedCornerShape(14.dp))
                                .padding(horizontal = 14.dp, vertical = 12.dp)
                                .semantics { liveRegion = LiveRegionMode.Polite },
                            verticalAlignment = Alignment.Top,
                        ) {
                            Icon(Icons.Outlined.ErrorOutline, contentDescription = null, tint = colors.danger, modifier = Modifier.size(20.dp))
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(
                                error,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = colors.brandNavy,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }

                    Button(
                        onClick = { submit() },
                        enabled = !save.inProgress,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 52.dp),
                        shape = RoundedCornerShape(16.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = colors.brandBlue,
                            contentColor = Color.White,
                            disabledContainerColor = colors.brandBlue.copy(alpha = 0.6f),
                            disabledContentColor = Color.White,
                        ),
                        elevation = ButtonDefaults.buttonElevation(defaultElevation = 0.dp, pressedElevation = 0.dp),
                    ) {
                        if (save.inProgress) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                            Spacer(modifier = Modifier.width(10.dp))
                        }
                        Text(
                            if (save.inProgress) "Saving..." else "Save",
                            style = MaterialTheme.typography.bodyLarge,
                            fontWeight = FontWeight.Bold,
                        )
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Top) {
                        Icon(Icons.Outlined.Shield, contentDescription = null, tint = colors.mutedText, modifier = Modifier.size(18.dp))
                        Text(
                            PayoutSecurityNote,
                            style = MaterialTheme.typography.bodySmall,
                            color = colors.mutedText,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }

    if (pickerOpen) {
        val options = providersState.providers?.forMethod(method).orEmpty()
        ModalBottomSheet(
            onDismissRequest = { pickerOpen = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
            containerColor = colors.cardBackground,
        ) {
            PayoutProviderList(
                title = if (isBank) "Choose your bank" else "Choose your network",
                otherTitle = if (isBank) "Other banks" else "Other networks",
                options = options,
                selectedCode = providerCode,
                onPick = { provider ->
                    providerCode = provider.code
                    providerName = provider.name
                    pickerOpen = false
                    clearErrors()
                },
            )
        }
    }
}

/** The providers for one method: a "Recommended" group with each one's note, then the rest. */
@Composable
private fun PayoutProviderList(
    title: String,
    otherTitle: String,
    options: List<PayoutProvider>,
    selectedCode: String,
    onPick: (PayoutProvider) -> Unit,
) {
    val colors = LocalHayameColors.current
    val recommended = options.filter { it.recommended }
    val others = options.filterNot { it.recommended }
    LazyColumn(
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(horizontal = 20.dp),
    ) {
        item(key = "provider-title") {
            Text(
                title,
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
                color = colors.brandNavy,
                modifier = Modifier
                    .padding(bottom = 8.dp)
                    .semantics { heading() },
            )
        }
        if (recommended.isNotEmpty()) {
            item(key = "provider-recommended-title") { PayoutGroupTitle("Recommended") }
            items(count = recommended.size, key = { "provider-recommended-$it" }) { index ->
                val provider = recommended[index]
                PayoutProviderRow(provider, note = provider.note, selected = provider.code == selectedCode, onClick = { onPick(provider) })
                if (index < recommended.lastIndex) HorizontalDivider(color = colors.border)
            }
        }
        if (others.isNotEmpty()) {
            if (recommended.isNotEmpty()) {
                item(key = "provider-other-title") { PayoutGroupTitle(otherTitle) }
            }
            items(count = others.size, key = { "provider-other-$it" }) { index ->
                val provider = others[index]
                PayoutProviderRow(provider, note = null, selected = provider.code == selectedCode, onClick = { onPick(provider) })
                if (index < others.lastIndex) HorizontalDivider(color = colors.border)
            }
        }
        item(key = "provider-footer") { Spacer(modifier = Modifier.height(20.dp)) }
    }
}

@Composable
private fun PayoutGroupTitle(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.labelLarge,
        fontWeight = FontWeight.Bold,
        color = LocalHayameColors.current.mutedText,
        modifier = Modifier
            .padding(top = 14.dp, bottom = 2.dp)
            .semantics { heading() },
    )
}

@Composable
private fun PayoutProviderRow(provider: PayoutProvider, note: String?, selected: Boolean, onClick: () -> Unit) {
    val colors = LocalHayameColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(role = Role.RadioButton, onClick = onClick)
            .semantics { this.selected = selected }
            .padding(vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                provider.name,
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                color = colors.brandNavy,
            )
            if (!note.isNullOrBlank()) {
                Text(note, style = MaterialTheme.typography.bodySmall, color = colors.mutedText)
            }
        }
        if (selected) {
            Icon(Icons.Outlined.Check, contentDescription = null, tint = colors.brandBlue, modifier = Modifier.size(20.dp))
        }
    }
}

/** One half of the Mobile money / Bank account choice. */
@Composable
private fun PayoutMethodOption(
    title: String,
    icon: ImageVector,
    selected: Boolean,
    enabled: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val colors = LocalHayameColors.current
    val shape = RoundedCornerShape(16.dp)
    Row(
        modifier = modifier
            .heightIn(min = 60.dp)
            .clip(shape)
            .background(if (selected) colors.brandLight else colors.cardBackground)
            .border(if (selected) 1.5.dp else 1.dp, if (selected) colors.brandBlue else colors.border, shape)
            .clickable(enabled = enabled, role = Role.RadioButton, onClick = onClick)
            .semantics { this.selected = selected }
            .padding(horizontal = 12.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(icon, contentDescription = null, tint = if (selected) colors.brandBlue else colors.mutedText, modifier = Modifier.size(20.dp))
        Text(
            title,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
            color = colors.brandNavy,
            maxLines = 2,
            modifier = Modifier.weight(1f),
        )
    }
}

@Composable
private fun PayoutFieldLabel(text: String) {
    Text(text, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = LocalHayameColors.current.brandNavy)
}

@Composable
private fun PayoutTextField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    enabled: Boolean,
    keyboardOptions: KeyboardOptions,
) {
    val colors = LocalHayameColors.current
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        PayoutFieldLabel(label)
        OutlinedTextField(
            value = value,
            onValueChange = onValueChange,
            modifier = Modifier.fillMaxWidth(),
            enabled = enabled,
            placeholder = { Text(placeholder, color = colors.mutedText) },
            singleLine = true,
            keyboardOptions = keyboardOptions,
            textStyle = MaterialTheme.typography.bodyLarge.copy(color = colors.brandNavy),
            shape = RoundedCornerShape(14.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = colors.brandBlue,
                unfocusedBorderColor = colors.border,
                disabledBorderColor = colors.border,
                focusedContainerColor = colors.fieldBackground,
                unfocusedContainerColor = colors.fieldBackground,
                disabledContainerColor = colors.fieldBackground,
                focusedTextColor = colors.brandNavy,
                unfocusedTextColor = colors.brandNavy,
                disabledTextColor = colors.brandNavy.copy(alpha = 0.6f),
                cursorColor = colors.brandBlue,
            ),
        )
    }
}

/** A quiet card with one line of explanation, used where payouts are not switched on yet. */
@Composable
internal fun PayoutNoteCard(text: String, modifier: Modifier = Modifier) {
    val colors = LocalHayameColors.current
    Box(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(18.dp))
            .background(colors.cardBackground)
            .border(1.dp, colors.border, RoundedCornerShape(18.dp))
            .padding(16.dp),
    ) {
        Text(text, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = colors.mutedText)
    }
}
