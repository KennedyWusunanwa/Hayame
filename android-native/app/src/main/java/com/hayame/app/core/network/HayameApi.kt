package com.hayame.app.core.network

import kotlinx.serialization.json.JsonObject
import okhttp3.MultipartBody
import okhttp3.RequestBody
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.HTTP
import retrofit2.http.Header
import retrofit2.http.Headers
import retrofit2.http.Multipart
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Part
import retrofit2.http.Path
import retrofit2.http.Query
import retrofit2.http.QueryMap

interface HayameApi {
    @POST("api/mobile/auth/login")
    suspend fun login(@Body body: LoginRequest): AuthSessionDto

    @POST("api/mobile/auth/signup")
    suspend fun signup(@Body body: SignupRequest): AuthSessionDto

    @POST("api/mobile/auth/refresh")
    suspend fun refresh(@Body body: RefreshRequest): AuthSessionDto

    @POST("api/mobile/auth/forgot-password")
    suspend fun forgotPassword(@Body body: EmailRequest): ApiMessageResponse

    @POST("api/mobile/auth/resend-confirmation")
    suspend fun resendConfirmation(@Body body: EmailRequest): ApiMessageResponse

    @GET("api/mobile/me")
    suspend fun me(@Header("Authorization") auth: String): MobileMeDto

    @GET("api/cars")
    suspend fun getCars(
        @Header("Authorization") auth: String? = null,
        @QueryMap params: Map<String, String> = emptyMap(),
    ): CarsEnvelope

    @GET("api/cars/{id}")
    suspend fun getCarDetail(
        @Path("id") id: String,
        @Header("Authorization") auth: String? = null,
    ): CarDetailEnvelope

    @GET("api/cars/{id}/location")
    suspend fun getCarLocation(
        @Path("id") id: String,
        @Header("Authorization") auth: String? = null,
    ): CarLocationEnvelope

    @PUT("api/cars/{id}/location")
    suspend fun saveCarPin(
        @Path("id") id: String,
        @Header("Authorization") auth: String,
        @Body body: CarPinDto,
    ): CarLocationEnvelope

    @POST("api/cars")
    suspend fun createCar(
        @Header("Authorization") auth: String,
        @Body body: JsonObject,
    ): CarMutationEnvelope

    @PUT("api/cars/{id}")
    suspend fun updateCar(
        @Path("id") id: String,
        @Header("Authorization") auth: String,
        @Body body: JsonObject,
    ): CarMutationEnvelope

    @DELETE("api/cars/{id}")
    suspend fun deleteCar(
        @Path("id") id: String,
        @Header("Authorization") auth: String,
    ): ApiMessageResponse

    @GET("api/cars/{id}/photos")
    suspend fun getCarPhotos(
        @Path("id") id: String,
        @Header("Authorization") auth: String,
    ): CarPhotosEnvelope

    @Multipart
    @POST("api/cars/{id}/photos")
    suspend fun uploadCarPhoto(
        @Path("id") id: String,
        @Header("Authorization") auth: String,
        @Part file: MultipartBody.Part,
        @Part("replacePhotoId") replacePhotoId: RequestBody? = null,
    ): CarPhotoMutationEnvelope

    @DELETE("api/cars/{id}/photos")
    suspend fun deleteCarPhoto(
        @Path("id") id: String,
        @Header("Authorization") auth: String,
        @Body body: JsonObject,
    ): ApiMessageResponse

    @GET("api/locations")
    suspend fun getLocations(): LocationsEnvelope

    @GET("api/car-catalog")
    suspend fun getCarCatalog(): CarCatalogEnvelope

    @GET("api/favorites")
    suspend fun getFavorites(@Header("Authorization") auth: String): FavoritesEnvelope

    @POST("api/favorites")
    suspend fun setFavorite(
        @Header("Authorization") auth: String,
        @Body body: FavoriteMutationRequest,
    ): ApiMessageResponse

    @POST("api/profiles/upsert")
    suspend fun upsertProfile(
        @Header("Authorization") auth: String,
        @Body body: ProfileUpsertRequest,
    ): ApiMessageResponse

    @GET("api/bookings")
    suspend fun getBookings(@Header("Authorization") auth: String): BookingsEnvelope

    @POST("api/mobile/bookings/hold")
    suspend fun createBookingHold(
        @Header("Authorization") auth: String,
        @Body body: BookingHoldRequest,
    ): BookingHoldResponse

    @POST("api/mobile/bookings/paystack/initiate")
    suspend fun initiatePaystack(
        @Header("Authorization") auth: String,
        @Body body: PaystackInitiateRequest,
    ): PaystackInitEnvelope

    @POST("api/mobile/bookings/paystack/finalize")
    suspend fun finalizePaystack(
        @Header("Authorization") auth: String,
        @Body body: PaystackFinalizeRequest,
    ): PaystackFinalizeEnvelope

    @GET("api/mobile/bookings/checkout")
    suspend fun pendingCheckout(@Header("Authorization") auth: String): PendingCheckoutEnvelope

    @POST("api/mobile/bookings/checkout/resume")
    suspend fun resumeCheckout(
        @Header("Authorization") auth: String,
        @Body body: CheckoutBookingIdRequest,
    ): CheckoutResumeEnvelope

    @POST("api/mobile/bookings/checkout/abandon")
    suspend fun abandonCheckout(
        @Header("Authorization") auth: String,
        @Body body: CheckoutBookingIdRequest,
    ): CheckoutAbandonEnvelope

    @PATCH("api/bookings/{id}")
    suspend fun bookingDecision(
        @Path("id") bookingId: String,
        @Header("Authorization") auth: String,
        @Body body: BookingDecisionRequest,
    ): ApiMessageResponse

    /** The renter confirms they have the car. Only the renter on the booking may call this. */
    @POST("api/bookings/{id}/handover")
    suspend fun confirmCarReceived(
        @Path("id") bookingId: String,
        @Header("Authorization") auth: String,
        @Body body: JsonObject = JsonObject(emptyMap()),
    ): CarReceivedEnvelope

    @GET("api/disputes")
    suspend fun getDisputes(@Header("Authorization") auth: String): DisputesEnvelope

    @POST("api/disputes")
    suspend fun createDispute(
        @Header("Authorization") auth: String,
        @Body body: DisputeCreateRequest,
    ): DisputeMutationEnvelope

    @GET("api/reviews")
    suspend fun getReviews(
        @Header("Authorization") auth: String? = null,
        @Query("scope") scope: String,
        @Query("carId") carId: String? = null,
    ): ReviewsEnvelope

    @POST("api/reviews")
    suspend fun submitReview(
        @Header("Authorization") auth: String,
        @Body body: ReviewCreateRequest,
    ): ReviewMutationEnvelope

    @GET("api/host-status")
    suspend fun hostStatus(@Header("Authorization") auth: String): HostStatusDto

    @GET("api/host-applications")
    suspend fun hostApplication(@Header("Authorization") auth: String): HostApplicationEnvelope

    @POST("api/host-applications")
    suspend fun submitHostApplication(
        @Header("Authorization") auth: String,
        @Body body: HostApplicationRequest,
    ): HostApplicationEnvelope

    @POST("api/host-activate")
    suspend fun activateHost(@Header("Authorization") auth: String): HostStatusDto

    @GET("api/availability")
    suspend fun getAvailability(
        @Query("carId") carId: String,
        @Query("startDate") startDate: String,
        @Query("endDate") endDate: String,
    ): AvailabilityEnvelope

    @POST("api/availability")
    suspend fun saveAvailabilityWindow(
        @Header("Authorization") auth: String,
        @Body body: AvailabilitySaveRequest,
    ): AvailabilityMutationEnvelope

    @POST("api/availability")
    suspend fun saveAvailabilityRecurring(
        @Header("Authorization") auth: String,
        @Body body: AvailabilityRecurringRequest,
    ): AvailabilityMutationEnvelope

    @GET("api/conversations")
    suspend fun getConversations(@Header("Authorization") auth: String): ConversationsEnvelope

    @POST("api/conversations")
    suspend fun createConversation(
        @Header("Authorization") auth: String,
        @Body body: ConversationCreateRequest,
    ): ConversationCreateDto

    @GET("api/messages")
    suspend fun getMessages(
        @Header("Authorization") auth: String,
        @Query("conversationId") conversationId: String,
        @Query("markRead") markRead: Int = 1,
        @Query("limit") limit: Int = 200,
        @Query("since") since: String? = null,
    ): MessagesEnvelope

    @POST("api/messages")
    suspend fun sendMessage(
        @Header("Authorization") auth: String,
        @Body body: MessageSendRequest,
    ): MessageEnvelope

    @POST("api/mobile/push/register")
    suspend fun registerPush(
        @Header("Authorization") auth: String,
        @Body body: PushRegisterRequest,
    ): PushRegisterResponse

    @HTTP(method = "DELETE", path = "api/mobile/push/unregister", hasBody = true)
    suspend fun unregisterPush(
        @Header("Authorization") auth: String,
        @Body body: PushRegisterRequest,
    ): PushUnregisterResponse

    @GET("api/mobile/push/status")
    suspend fun pushStatus(@Header("Authorization") auth: String): PushStatusEnvelope

    @GET("api/mobile/notifications/preferences")
    suspend fun notificationPreferences(
        @Header("Authorization") auth: String,
    ): NotificationPreferencesEnvelope

    @POST("api/mobile/notifications/preferences")
    suspend fun updateNotificationPreferences(
        @Header("Authorization") auth: String,
        @Body body: NotificationPreferencesUpdateRequest,
    ): NotificationPreferencesEnvelope

    @GET("api/mobile/announcements")
    suspend fun announcements(
        @Header("Authorization") auth: String? = null,
    ): AppAnnouncementsEnvelope

    /** Seasonal themes that are on now or scheduled. Public; no sign-in needed. */
    @GET("api/mobile/theme")
    suspend fun seasonalThemes(): SeasonalThemesEnvelope

    @POST("api/mobile/announcements/{announcementId}/seen")
    suspend fun markAnnouncementSeen(
        @Header("Authorization") auth: String,
        @Path("announcementId") announcementId: String,
    ): AnnouncementSeenResponse

    @GET("api/renter-verification")
    suspend fun getRenterVerification(
        @Header("Authorization") auth: String,
    ): RenterVerificationEnvelope

    @POST("api/renter-verification")
    suspend fun submitRenterVerification(
        @Header("Authorization") auth: String,
        @Body body: RenterVerificationSubmitRequest,
    ): RenterVerificationEnvelope

    /** The Terms of Service. Works signed out; with a token it also says whether this user accepted. */
    @Headers("Cache-Control: no-cache")
    @GET("api/terms")
    suspend fun getTerms(
        @Header("Authorization") auth: String? = null,
    ): TermsEnvelope

    @POST("api/terms/accept")
    suspend fun acceptTerms(
        @Header("Authorization") auth: String,
        @Body body: TermsAcceptRequest,
    ): TermsAcceptEnvelope

    /** A policy document: "protection", "cancellation" or "privacy". Public, no token needed. */
    @GET("api/legal/{slug}")
    suspend fun getLegalDocument(
        @Path("slug") slug: String,
    ): LegalDocumentEnvelope

    /** Asks for the signed-in account to be deleted. A person at Hayame carries it out. */
    @POST("api/account/deletion-request")
    suspend fun requestAccountDeletion(
        @Header("Authorization") auth: String,
        @Body body: AccountDeletionRequest,
    ): AccountDeletionEnvelope

    /** Banks and mobile money networks a host can be paid through. Recommended ones come first. */
    @GET("api/payouts/providers")
    suspend fun payoutProviders(
        @Header("Authorization") auth: String,
    ): JsonObject

    /** The host's payout totals, trips, transfers and saved payout account. Read in PayoutModels.kt. */
    @Headers("Cache-Control: no-cache")
    @GET("api/payouts/summary")
    suspend fun payoutSummary(
        @Header("Authorization") auth: String,
    ): JsonObject

    /** Sets or replaces where the host is paid. 403: not an approved host. 503: payouts not switched on. */
    @PUT("api/payouts/method")
    suspend fun savePayoutMethod(
        @Header("Authorization") auth: String,
        @Body body: PayoutMethodRequest,
    ): JsonObject
}
