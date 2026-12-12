import type { Metadata } from "next";
import { SeoLandingTemplate } from "@/components/seo/landing-template";

export const metadata: Metadata = {
  alternates: { canonical: "/airport-car-rental-accra" },
  title: "Car Rental at Kotoka Airport, Accra | Book Before You Land | Hayame",
  description:
    "Arriving at Kotoka International Airport? Book a self-drive car in Accra from a verified local host before you fly, and arrange the hand-over in the app.",
};

// Refreshed every five minutes, and at once when a listing is approved.
export const revalidate = 300;

export default function AirportCarRentalAccraPage() {
  return (
    <SeoLandingTemplate
      path="/airport-car-rental-accra"
      kicker="Kotoka International Airport"
      title="Airport car rental in Accra"
      intro={[
        "Flying into Kotoka International Airport? Book your car on Hayame before you travel, so it is arranged before you land. You rent straight from a verified local host and pay online, with no cash on arrival.",
        "There are {count} cars in Greater Accra on Hayame today, from {from} a day."
      ]}
      cars={{
        "region": "Greater Accra Region",
        "sort": "newest",
        "limit": 8,
        "exploreHref": "/explore?region=Greater%20Accra%20Region"
      }}
      carsHeading="Cars you can book for your arrival"
      sections={[
        {
          "heading": "Book before you fly",
          "paragraphs": [
            "Hayame does not take same-day pick-ups, so book at least a day before you land, and earlier for busy weeks such as Christmas and Detty December. You can do it from abroad on the website or the iPhone and Android apps.",
            "Verify your licence and face in the app before you travel. It is a one-time step and it means your booking can be confirmed without delay."
          ]
        },
        {
          "heading": "Meeting your host at the airport",
          "paragraphs": [
            "Many hosts offer delivery for a small fee, shown on the car's page. Before you book, message the host in the Hayame chat with your flight time and ask whether they can bring the car to the airport. Once you have the car, confirm it in the app."
          ]
        },
        {
          "heading": "Paying from abroad",
          "paragraphs": [
            "Checkout runs through Paystack. You can pay by card or Mobile Money, and on the website by bank transfer. Your payment is held until you confirm you have the car."
          ]
        }
      ]}
      faqs={[
        {
          "question": "Can a host meet me at Kotoka airport?",
          "answer": "Some hosts can; it is up to each host. Ask in the Hayame chat before you book and agree the time and place there, so it is on record."
        },
        {
          "question": "How far ahead do I need to book?",
          "answer": "At least one day. Hayame does not take same-day pick-ups, so the earliest start is tomorrow. Each host also sets a minimum trip length, usually one to three days, shown on the car's page."
        },
        {
          "question": "What do I need to rent a car?",
          "answer": "A Hayame account and a valid driving licence. Before your first booking you add your licence and a photo of your face, and our team approves your account. Do it early so you are ready when you find the right car."
        },
        {
          "question": "How do I pay?",
          "answer": "Inside the app or website through Paystack, by Mobile Money or card. On the website you can also pay by bank transfer. Your payment is held and only released to the host after you confirm you have the car."
        }
      ]}
      related={[
        { "href": "/blog/car-rental-ghana-visitors", "label": "Visiting Ghana? Book before you land" },
        {
          "href": "/rent-a-car-accra",
          "label": "Rent a car in Accra"
        },
        {
          "href": "/suv-rental-ghana",
          "label": "SUV rental in Ghana"
        },
        {
          "href": "/blog/detty-december-car-rental",
          "label": "Detty December car rental"
        },
        {
          "href": "/blog/how-to-rent-a-car-in-accra",
          "label": "How to rent a car in Accra, step by step"
        },
        {
          "href": "/blog/avoid-car-rental-scams-ghana",
          "label": "How to avoid car rental scams in Ghana"
        }
      ]}
      cta={{
        "href": "/explore?region=Greater%20Accra%20Region",
        "label": "Find a car for your arrival"
      }}
    />
  );
}
