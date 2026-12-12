import type { Metadata } from "next";
import { SeoLandingTemplate } from "@/components/seo/landing-template";

export const metadata: Metadata = {
  alternates: { canonical: "/rent-a-car-accra" },
  title: "Rent a Car in Accra | Self-Drive From Local Hosts | Hayame",
  description:
    "Self-drive car rental in Accra from verified local hosts. See real cars and daily prices, book at least a day ahead and pay with Mobile Money or card.",
};

// Refreshed every five minutes, and at once when a listing is approved.
export const revalidate = 300;

export default function RentACarAccraPage() {
  return (
    <SeoLandingTemplate
      path="/rent-a-car-accra"
      kicker="Car rental in Accra"
      title="Rent a car in Accra"
      intro={[
        "Hayame lets you rent a car in Accra straight from the people who own it. Every car is listed by a local host, checked by our team before it goes live, and booked and paid for online.",
        "There are {count} cars in Greater Accra on Hayame right now, from {from} to {to} a day. You will find them in Accra and in areas such as {areas}."
      ]}
      cars={{
        "region": "Greater Accra Region",
        "sort": "newest",
        "limit": 8,
        "exploreHref": "/explore?region=Greater%20Accra%20Region"
      }}
      carsHeading="Cars in Accra now"
      sections={[
        {
          "heading": "How renting a car in Accra works on Hayame",
          "paragraphs": [
            "Find a car on Explore and pick your dates. Days that are already booked can't be chosen, and you see the full price before you pay.",
            "Pay in the app by Mobile Money or card. Your payment is held, not sent to the host. Every booking is reviewed before it is confirmed, then you agree the pick-up time and place with the host in the Hayame chat.",
            "When you meet the host and have the car, you confirm it in the app. Only then is the host paid. Return the car on the date you booked, as agreed with your host."
          ]
        },
        {
          "heading": "What it costs",
          "paragraphs": [
            "Hosts set their own daily prices. In Greater Accra they currently run from {from} to {to} a day. Smaller saloon cars sit at the lower end and large SUVs such as the Land Cruiser at the top.",
            "On top of the host's price you pay a small Hayame service fee. Some hosts also ask for a refundable deposit, many offer delivery for a small fee, and some charge extra for trips outside Greater Accra. All of it is shown at checkout, before you pay."
          ]
        },
        {
          "heading": "Driving out of Accra",
          "paragraphs": [
            "Most cars can be taken anywhere in Ghana. A few hosts keep their car within Greater Accra, and the car's page says so before you book."
          ]
        }
      ]}
      faqs={[
        {
          "question": "What do I need to rent a car?",
          "answer": "A Hayame account and a valid driving licence. Before your first booking you add your licence and a photo of your face, and our team approves your account. Do it early so you are ready when you find the right car."
        },
        {
          "question": "How far ahead do I need to book?",
          "answer": "At least one day. Hayame does not take same-day pick-ups, so the earliest start is tomorrow. Each host also sets a minimum trip length, usually one to three days, shown on the car's page."
        },
        {
          "question": "How do I pay?",
          "answer": "Inside the app or website through Paystack, by Mobile Money or card. On the website you can also pay by bank transfer. Your payment is held and only released to the host after you confirm you have the car."
        },
        {
          "question": "Is my booking confirmed straight away?",
          "answer": "No. Every booking is reviewed before it is confirmed, and you can follow it in your Trips tab. You see the full price, with the service fee and any extras, before you pay."
        },
        {
          "question": "Where do I pick the car up?",
          "answer": "You agree the place with the host in the Hayame chat after booking. Car pages show the general area the car is in; the car's exact location stays private."
        }
      ]}
      related={[
        { "href": "/blog/car-rental-prices-accra", "label": "What a car costs in Accra" },
        {
          "href": "/airport-car-rental-accra",
          "label": "Airport car rental in Accra"
        },
        {
          "href": "/suv-rental-ghana",
          "label": "SUV rental in Ghana"
        },
        {
          "href": "/cheap-car-rental-ghana",
          "label": "Cheap car rental in Ghana"
        },
        {
          "href": "/blog/how-to-rent-a-car-in-accra",
          "label": "How to rent a car in Accra, step by step"
        },
        {
          "href": "/blog/avoid-car-rental-scams-ghana",
          "label": "How to avoid car rental scams in Ghana"
        },
        {
          "href": "/blog/pay-with-mobile-money",
          "label": "Paying with Mobile Money"
        }
      ]}
      cta={{
        "href": "/explore?region=Greater%20Accra%20Region",
        "label": "Browse cars in Accra"
      }}
    />
  );
}
