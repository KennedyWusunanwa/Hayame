import type { Metadata } from "next";
import { SeoLandingTemplate } from "@/components/seo/landing-template";

export const metadata: Metadata = {
  alternates: { canonical: "/suv-rental-ghana" },
  title: "SUV Rental in Ghana | Land Cruiser, RAV4, CR-V & More | Hayame",
  description:
    "Rent an SUV in Ghana from verified local hosts: Land Cruiser, Prado, RAV4, CR-V and more. See real daily prices and book online with Mobile Money or card.",
};

// Refreshed every five minutes, and at once when a listing is approved.
export const revalidate = 300;

export default function SuvRentalGhanaPage() {
  return (
    <SeoLandingTemplate
      path="/suv-rental-ghana"
      kicker="SUV rental"
      title="SUV rental in Ghana"
      intro={[
        "Most cars on Hayame are SUVs, and for good reason: room for family and luggage, height for rough roads and comfort on long trips out of Accra.",
        "There are {count} SUVs on Hayame right now, from {from} to {to} a day, including the {models}."
      ]}
      cars={{
        "carType": "SUV",
        "sort": "newest",
        "limit": 8,
        "exploreHref": "/explore?carType=SUV"
      }}
      carsHeading="SUVs on Hayame now"
      sections={[
        {
          "heading": "Choosing an SUV",
          "paragraphs": [
            "For city driving and weekend trips, a compact SUV such as a RAV4, CR-V or Outlander is comfortable and costs less a day. For long journeys, rough roads or a full family, a Land Cruiser or Prado gives you the most room and toughness.",
            "Each car page lists seats, fuel, transmission and the area the car is in. Message the host in the app if you need to know anything else before booking."
          ]
        },
        {
          "heading": "Prices",
          "paragraphs": [
            "SUV prices are set by their owners and currently run from {from} to {to} a day. A small Hayame service fee is added, and some SUVs carry a refundable deposit or a charge for trips outside Greater Accra. Everything is shown at checkout before you pay."
          ]
        }
      ]}
      faqs={[
        {
          "question": "Can I take an SUV outside Accra?",
          "answer": "Yes, for nearly every SUV on Hayame. If a host keeps a car within Greater Accra, the car's page says so before you book."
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
        {
          "href": "/rent-a-car-accra",
          "label": "Rent a car in Accra"
        },
        {
          "href": "/airport-car-rental-accra",
          "label": "Airport car rental in Accra"
        },
        {
          "href": "/cheap-car-rental-ghana",
          "label": "Cheap car rental in Ghana"
        },
        {
          "href": "/blog/detty-december-car-rental",
          "label": "Detty December car rental"
        },
        {
          "href": "/blog/how-to-rent-a-car-in-accra",
          "label": "How to rent a car in Accra, step by step"
        }
      ]}
      cta={{
        "href": "/explore?carType=SUV",
        "label": "Browse SUVs"
      }}
    />
  );
}
