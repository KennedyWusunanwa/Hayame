import type { Metadata } from "next";
import { SeoLandingTemplate } from "@/components/seo/landing-template";

export const metadata: Metadata = {
  alternates: { canonical: "/list-your-car-ghana" },
  title: "List Your Car in Ghana and Earn | Hayame",
  description:
    "Earn from your car on the days you don't use it. List it on Hayame, set your own price and keep 100% of it. Renters are ID-verified and payment is held for you.",
};

// Refreshed every five minutes, and at once when a listing is approved.
export const revalidate = 300;

export default function ListYourCarGhanaPage() {
  return (
    <SeoLandingTemplate
      path="/list-your-car-ghana"
      kicker="For car owners"
      title="List your car in Ghana and earn from it"
      intro={[
        "Your car sits parked most of the week. On Hayame, people who need a car rent it from you on the days you don't use it, and you earn from it.",
        "You set the price and keep 100% of it. Renters pay a small service fee on top to run the platform."
      ]}
      cars={{
        "sort": "newest",
        "limit": 4,
        "exploreHref": "/explore"
      }}
      carsHeading="Cars hosts have listed recently"
      sections={[
        {
          "heading": "How hosting works",
          "paragraphs": [
            "Apply to become a host, then add your car with photos, a daily price and where it is. Our team checks every listing before it goes live.",
            "You choose your minimum trip length, the dates the car is free, and whether it can leave Greater Accra. Every booking is reviewed before it is confirmed, and you agree the hand-over with the renter in the Hayame chat."
          ]
        },
        {
          "heading": "Who drives your car",
          "paragraphs": [
            "Every renter verifies their driving licence and face before they can book, and our team approves them."
          ]
        },
        {
          "heading": "How you get paid",
          "paragraphs": [
            "Renters pay in the app by Mobile Money or card, and the money is held. Once the renter confirms they have your car, the payment is approved and sent to your Mobile Money or bank account through Paystack."
          ]
        }
      ]}
      faqs={[
        {
          "question": "How much does it cost to list a car?",
          "answer": "Nothing. Listing is free and you keep 100% of the price you set. Renters pay a small service fee, currently 2%, on top."
        },
        {
          "question": "Can I choose when my car is available?",
          "answer": "Yes. Block the dates you need the car, set a minimum trip length, and decide whether it may leave Greater Accra."
        },
        {
          "question": "When do I get paid?",
          "answer": "After the renter confirms in the app that they have your car. The payment is then approved and sent to your Mobile Money or bank account."
        }
      ]}
      related={[
        {
          "href": "/become-host",
          "label": "Become a host"
        },
        {
          "href": "/blog/earn-from-your-car",
          "label": "Earn from your car"
        },
        {
          "href": "/blog/hosts-earned-ghs-50000",
          "label": "Hosts have earned more than GHS 50,000"
        },
        {
          "href": "/peer-to-peer-car-rental-ghana",
          "label": "Peer-to-peer car rental in Ghana"
        },
        {
          "href": "/blog/how-hayame-keeps-you-safe",
          "label": "How Hayame keeps you safe"
        }
      ]}
      cta={{
        "href": "/become-host",
        "label": "Become a host"
      }}
    />
  );
}
