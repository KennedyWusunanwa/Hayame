export type Car = {
  id: string;
  title: string;
  city: string;
  region: string;
  daily_price: number;
  rating?: number;
  reviews?: number;
  car_type?: string;
  brand?: string;
  model?: string;
  fuel_type?: string;
  seats?: number;
  transmission?: string;
  fuel?: string;
  features?: string[];
  description?: string;
  image_url?: string;
  host_name?: string;
  host_avatar?: string;
  host_type?: string;
  allow_one_day_booking?: boolean;
  min_trip_days?: number;
  allow_outside_accra?: boolean;
  with_driver?: boolean;
};

export type Booking = {
  id: string;
  car_id: string;
  renter_id: string;
  start_date: string;
  end_date: string;
  status:
    | "pending"
    | "awaiting_host"
    | "confirmed"
    | "rejected"
    | "cancelled"
    | "completed"
    | "refunded";
  payment_status?: "pending" | "paid" | "refunded" | "failed";
  payment_reference?: string | null;
  total_price: number;
  created_at?: string;
};
