import type { Metadata } from "next";
import { SeoLandingTemplate } from "@/components/seo/landing-template";

export const metadata: Metadata = {
  alternates: { canonical: "/peer-to-peer-car-rental-ghana" },
  title: "Peer-to-Peer Car Rental in Ghana | Car Sharing With Hayame",
  description:
    "Peer-to-peer car rental, or car sharing, in Ghana: rent a car from a local owner or earn from yours. How Hayame works, what it costs and how it keeps you safe.",
};

// Refreshed every five minutes, and at once when a listing is approved.
export const revalidate = 300;

export default function PeerToPeerCarRentalGhanaPage() {
  return (
    <SeoLandingTemplate
      path="/peer-to-peer-car-rental-ghana"
      kicker="Car sharing in Ghana"
      title="Peer-to-peer car rental in Ghana"
      intro={[
        "Peer-to-peer car rental, also called car sharing, means renting a car from the person who owns it instead of from a rental company. Services like Turo made it common in the US and Europe. Hayame brings it to Ghana, with Mobile Money built in.",
        "There are {count} cars on Hayame today, from {from} a day."
      ]}
      cars={{
        "sort": "newest",
        "limit": 8,
        "exploreHref": "/explore"
      }}
      carsHeading="Cars on Hayame now"
      sections={[
        {
          "heading": "How it works",
          "paragraphs": [
            "Owners, called hosts, list their cars and set their own prices. Renters find a car, book their dates and pay online. Every booking is reviewed before it is confirmed, and both sides agree the hand-over in the Hayame chat."
          ]
        },
        {
          "heading": "What makes it safe",
          "paragraphs": [
            "Every renter verifies their driving licence and face before booking. Every listing is checked before it goes live. Payment is held until the renter confirms they have the car, so nobody pays for a car that does not exist. Each car's exact location stays private."
          ]
        },
        {
          "heading": "What it costs",
          "paragraphs": [
            "Hosts keep 100% of the price they set. Renters pay a small service fee on top, shown with any deposit or extras before they pay."
          ]
        }
      ]}
      faqs={[
        {
          "question": "Is Turo available in Ghana?",
          "answer": "No. Turo does not operate in Ghana. Hayame is a Ghanaian peer-to-peer car rental platform that works in a similar way, with Mobile Money payments."
        },
        {
          "question": "What do I need to rent a car?",
          "answer": "A Hayame account and a valid driving licence. Before your first booking you add your licence and a photo of your face, and our team approves your account. Do it early so you are ready when you find the right car."
        },
        {
          "question": "Is my booking confirmed straight away?",
          "answer": "No. Every booking is reviewed before it is confirmed, and you can follow it in your Trips tab. You see the full price, with the service fee and any extras, before you pay."
        },
        {
          "question": "How do I pay?",
          "answer": "Inside the app or website through Paystack, by Mobile Money or card. On the website you can also pay by bank transfer. Your payment is held and only released to the host after you confirm you have the car."
        }
      ]}
      related={[
        { "href": "/blog/turo-in-ghana", "label": "Is there a Turo in Ghana?" },
        {
          "href": "/list-your-car-ghana",
          "label": "List your car in Ghana"
        },
        {
          "href": "/rent-a-car-accra",
          "label": "Rent a car in Accra"
        },
        {
          "href": "/blog/how-hayame-keeps-you-safe",
          "label": "How Hayame keeps you safe"
        },
        {
          "href": "/blog/avoid-car-rental-scams-ghana",
          "label": "How to avoid car rental scams in Ghana"
        },
        {
          "href": "/blog/earn-from-your-car",
          "label": "Earn from your car"
        }
      ]}
      cta={{
        "href": "/explore",
        "label": "Browse cars"
      }}
    />
  );
}
