package com.hayame.app.core.network

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

// MARK: Host payouts ------------------------------------------------------------------------------
//
// Where a host gets paid and what they have been paid (`/api/payouts/...`). The responses are
// read by hand from the raw JSON rather than through generated serializers, so a missing,
// renamed or oddly typed field only loses that one value and never the whole answer.

const val PayoutMethodBank = "bank"
const val PayoutMethodMobileMoney = "mobile_money"

data class PayoutProvider(
    val code: String,
    val name: String,
    /** [PayoutMethodBank] or [PayoutMethodMobileMoney]. */
    val method: String,
    val recommended: Boolean = false,
    val note: String? = null,
)

data class PayoutProviders(
    val mobileMoney: List<PayoutProvider> = emptyList(),
    val banks: List<PayoutProvider> = emptyList(),
) {
    fun forMethod(method: String): List<PayoutProvider> = if (method == PayoutMethodBank) banks else mobileMoney
}

/** The saved payout account. The full account number never comes back from the server. */
data class PayoutMethod(
    val method: String,
    val providerCode: String,
    val providerName: String,
    val accountNumberMasked: String,
    val accountName: String,
    val nameVerified: Boolean = false,
    val updatedAt: String? = null,
)

/**
 * Amounts are Ghana cedis and may carry pesewas. [upcoming] is money Hayame holds until the
 * renter confirms they have the car ("Held until pick-up"); [ready] is confirmed and waiting
 * for Hayame's approval ("Being approved").
 */
data class PayoutTotals(
    val earned: Double = 0.0,
    val paidOut: Double = 0.0,
    val inProgress: Double = 0.0,
    val ready: Double = 0.0,
    val onHold: Double = 0.0,
    val upcoming: Double = 0.0,
) {
    val waiting: Double get() = ready + inProgress + onHold
}

/**
 * One trip's share of the host's money. [state]: paid_out, in_progress, ready (the renter has
 * the car and Hayame is approving the payout), on_hold or upcoming (held until the renter
 * confirms they have the car).
 */
data class PayoutLine(
    val bookingId: String,
    val carId: String? = null,
    val carTitle: String? = null,
    val startDate: String? = null,
    val endDate: String? = null,
    val amount: Double = 0.0,
    val state: String = "",
    val payoutId: String? = null,
)

/** One transfer to the host. [status]: paid, processing, failed or reversed. */
data class PayoutTransfer(
    val id: String,
    val amount: Double = 0.0,
    val status: String = "",
    val channel: String? = null,
    val reference: String? = null,
    val providerName: String? = null,
    val accountNumberMasked: String? = null,
    val createdAt: String? = null,
    val paidAt: String? = null,
)

data class PayoutSummary(
    /** False until payouts are switched on for this server. */
    val available: Boolean = false,
    val totals: PayoutTotals = PayoutTotals(),
    val lines: List<PayoutLine> = emptyList(),
    val payouts: List<PayoutTransfer> = emptyList(),
    val method: PayoutMethod? = null,
)

data class PayoutMethodSaved(
    val available: Boolean,
    val method: PayoutMethod?,
    val message: String?,
)

@Serializable
data class PayoutMethodRequest(
    val method: String,
    val provider_code: String,
    val account_number: String,
    val account_name: String,
)

// MARK: Reading the JSON --------------------------------------------------------------------------

private fun JsonElement?.asObject(): JsonObject? = this as? JsonObject

private fun JsonElement?.asList(): List<JsonElement> = (this as? JsonArray)?.toList().orEmpty()

private fun JsonObject.text(key: String): String? {
    val value = this[key] as? JsonPrimitive ?: return null
    if (value is JsonNull) return null
    return value.content.trim().takeIf { it.isNotEmpty() }
}

/** A number, or a number sent as text. Anything else (and NaN or infinity) counts as zero. */
private fun JsonObject.amount(key: String): Double {
    val parsed = text(key)?.toDoubleOrNull() ?: return 0.0
    return if (parsed.isNaN() || parsed.isInfinite()) 0.0 else parsed
}

private fun JsonObject.flag(key: String): Boolean {
    return when (text(key)?.lowercase()) {
        "true", "1" -> true
        else -> false
    }
}

/** The `data` object of an envelope, or the object itself when the server sent it bare. */
private fun JsonObject.payload(): JsonObject = this["data"].asObject() ?: this

private fun parsePayoutProvider(element: JsonElement, fallbackMethod: String): PayoutProvider? {
    val json = element.asObject() ?: return null
    val code = json.text("code") ?: return null
    val method = when (json.text("method")) {
        PayoutMethodBank -> PayoutMethodBank
        PayoutMethodMobileMoney -> PayoutMethodMobileMoney
        else -> fallbackMethod
    }
    return PayoutProvider(
        code = code,
        name = json.text("name") ?: code,
        method = method,
        recommended = json.flag("recommended"),
        note = json.text("note"),
    )
}

fun parsePayoutProviders(root: JsonObject): PayoutProviders {
    val data = root.payload()
    return PayoutProviders(
        mobileMoney = data["mobile_money"].asList().mapNotNull { parsePayoutProvider(it, PayoutMethodMobileMoney) },
        banks = data["banks"].asList().mapNotNull { parsePayoutProvider(it, PayoutMethodBank) },
    )
}

fun parsePayoutMethod(element: JsonElement?): PayoutMethod? {
    val json = element.asObject() ?: return null
    val method = when (json.text("method")) {
        PayoutMethodBank -> PayoutMethodBank
        PayoutMethodMobileMoney -> PayoutMethodMobileMoney
        else -> return null
    }
    return PayoutMethod(
        method = method,
        providerCode = json.text("provider_code").orEmpty(),
        providerName = json.text("provider_name").orEmpty(),
        accountNumberMasked = json.text("account_number_masked").orEmpty(),
        accountName = json.text("account_name").orEmpty(),
        nameVerified = json.flag("name_verified"),
        updatedAt = json.text("updated_at"),
    )
}

fun parsePayoutSummary(root: JsonObject): PayoutSummary {
    val data = root.payload()
    val totals = data["totals"].asObject()
    return PayoutSummary(
        available = data.flag("available"),
        totals = if (totals == null) {
            PayoutTotals()
        } else {
            PayoutTotals(
                earned = totals.amount("earned"),
                paidOut = totals.amount("paid_out"),
                inProgress = totals.amount("in_progress"),
                ready = totals.amount("ready"),
                onHold = totals.amount("on_hold"),
                upcoming = totals.amount("upcoming"),
            )
        },
        lines = data["lines"].asList().mapNotNull { element ->
            val json = element.asObject() ?: return@mapNotNull null
            PayoutLine(
                bookingId = json.text("booking_id") ?: return@mapNotNull null,
                carId = json.text("car_id"),
                carTitle = json.text("car_title"),
                startDate = json.text("start_date"),
                endDate = json.text("end_date"),
                amount = json.amount("amount"),
                state = json.text("state").orEmpty().lowercase(),
                payoutId = json.text("payout_id"),
            )
        },
        payouts = data["payouts"].asList().mapNotNull { element ->
            val json = element.asObject() ?: return@mapNotNull null
            PayoutTransfer(
                id = json.text("id") ?: return@mapNotNull null,
                amount = json.amount("amount"),
                status = json.text("status").orEmpty().lowercase(),
                channel = json.text("channel"),
                reference = json.text("reference"),
                providerName = json.text("provider_name"),
                accountNumberMasked = json.text("account_number_masked"),
                createdAt = json.text("created_at"),
                paidAt = json.text("paid_at"),
            )
        },
        method = parsePayoutMethod(data["method"]),
    )
}

fun parsePayoutMethodSaved(root: JsonObject): PayoutMethodSaved {
    val data = root["data"].asObject()
    return PayoutMethodSaved(
        // A 2xx answer without the flag still means the details were taken.
        available = data == null || data["available"] == null || data.flag("available"),
        method = parsePayoutMethod(data?.get("method")),
        message = root.text("message"),
    )
}
