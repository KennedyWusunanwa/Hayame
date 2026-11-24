import { z } from "zod";
import { fuelTypes, maxSeatsForCarType, normalizeFeatures } from "./utils";

export const carFormSchema = z.object({
  title: z.string().optional(),
  description: z.string().min(10),
  daily_price: z.coerce
    .number({ invalid_type_error: "Enter your daily price." })
    .min(50, "Daily price must be at least GHS 50."),
  city: z.string().min(2),
  region: z.string().min(2),
  car_type: z.string().optional(),
  // 8 for cars, 15 for vans, 60 for buses: checked against the car type below.
  seats: z.coerce.number().min(2).max(60).optional(),
  transmission: z.string().optional(),
  fuel_type: z.enum(fuelTypes as [string, ...string[]]).optional(),
  brand: z.string().trim().min(1, "Brand is required"),
  model: z.string().trim().min(1, "Model is required"),
  car_year: z.coerce
    .number()
    .int()
    .min(2000)
    .max(new Date().getFullYear() + 1),
  // Keep the features we recognise and quietly drop the rest. Older app
  // builds sent "Instant Book" and "Delivery Available" here (they are
  // separate booleans), and a stray label must not block a whole listing.
  features: z
    .array(z.string())
    .optional()
    .transform((values) =>
      values === undefined ? undefined : normalizeFeatures(values),
    ),
  is_available: z.boolean().optional(),
  instant_book: z.boolean().optional(),
  delivery_available: z.boolean().optional(),
  allow_one_day_booking: z.boolean().optional(),
  min_trip_days: z.coerce.number().int().min(1).max(30).optional(),
  allow_outside_accra: z.boolean().optional(),
  with_driver: z.boolean().optional(),
  air_conditioning: z.boolean().optional(),
  delivery_fee: z.coerce.number().min(0).optional(),
  insurance_fee: z.coerce.number().min(0).optional(),
  deposit_amount: z.coerce.number().min(0).optional(),
  outside_accra_fee: z.coerce.number().min(0).optional(),
  cancellation_policy: z.enum(["flexible", "moderate", "strict"]).optional(),
}).superRefine((value, ctx) => {
  const maxSeats = maxSeatsForCarType(value.car_type);
  if (value.seats !== undefined && value.seats > maxSeats) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["seats"],
      message: `Seats must be ${maxSeats} or fewer for this car type.`,
    });
  }
});

export const bookingSchema = z.object({
  carId: z.string().uuid().or(z.string()),
  startDate: z.string(),
  endDate: z.string(),
  tripMode: z.enum(["pickup", "delivery"]).optional(),
  tripUseRegion: z.string().trim().min(2, "Trip use region is required"),
  tripUseCity: z.string().trim().min(2, "Trip use city is required"),
  tripUseAddress: z.string().trim().min(3, "Trip use location is required"),
  deliveryAddress: z.string().trim().optional(),
  deliveryTime: z.string().trim().optional(),
  contactPhone: z.string().trim().optional(),
  deliveryNotes: z.string().trim().optional(),
  tripOutsideAccra: z.boolean().optional(),
});

export const favoriteSchema = z.object({
  carId: z.string(),
  isFavorite: z.boolean(),
});

export const reviewSchema = z.object({
  bookingId: z.string(),
  rating: z.number().min(1).max(5),
  comment: z.string().optional(),
});

export const disputeSchema = z.object({
  bookingId: z.string().uuid().or(z.string()),
  reason: z.string().min(5),
});

export const availabilitySchema = z.object({
  carId: z.string(),
  startDate: z.string(),
  endDate: z.string(),
  available: z.boolean().optional(),
  repeatDays: z.array(z.string()).optional(),
});

export const hostApplicationSchema = z.object({
  full_name: z.string().min(2),
  phone: z.string().min(6),
  region: z.string().min(2),
  city: z.string().min(2),
  id_type: z.enum(["Ghana Card", "NHIS", "Voters ID", "Driving Licence"]),
  id_number: z.string().min(4),
  id_front_path: z.string().min(4).optional(),
  id_back_path: z.string().min(4).optional(),
  note: z.string().optional(),
  experience: z.string().min(3),
  fleet_size: z.coerce.number().int().min(0).max(1000).optional(),
});
