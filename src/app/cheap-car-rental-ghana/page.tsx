import type { Metadata } from "next";
import { SeoLandingTemplate } from "@/components/seo/landing-template";

export const metadata: Metadata = {
  alternates: { canonical: "/cheap-car-rental-ghana" },
  title: "Cheap Car Rental in Ghana | Real Prices From Local Hosts | Hayame",
  description:
    "Affordable self-drive car rental in Ghana. See the lowest real daily prices on Hayame, with no hidden extras at checkout. Pay with Mobile Money or card.",
};

// Refreshed every five minutes, and at once when a listing is approved.
export const revalidate = 300;

export default function CheapCarRentalGhanaPage() {
  return (
    <SeoLandingTemplate
      path="/cheap-car-rental-ghana"
      kicker="Affordable car rental"
      title="Cheap car rental in Ghana"
      intro={[
        "On Hayame you rent from local owners who set their own prices, so you can compare and pick what fits your budget. The cheapest car on Hayame today costs {from} a day.",
        "Below are the lowest-priced cars listed right now, cheapest first."
      ]}
      cars={{
        "sort": "price_low",
        "limit": 8,
        "exploreHref": "/explore?sort=price_low"
      }}
      carsHeading="The most affordable cars right now"
      sections={[
        {
          "heading": "Everything is shown before you pay",
          "paragraphs": [
            "Every car shows its daily price. At checkout you see the small Hayame service fee and any extras the host has set, such as a refundable deposit, delivery or a charge for leaving Greater Accra, with the full total before you pay. Nothing is added after.",
            "Your payment is held until you confirm you have the car, so you never pay for a car that does not turn up."
          ]
        },
        {
          "heading": "How to spend less",
          "paragraphs": [
            "Saloon cars such as the Yaris, Corolla and Camry cost the least a day. Book early for busy weeks such as Christmas and Detty December, when the cheapest cars go first.",
            "Be careful with offers that look too cheap on social media, especially if you are asked to send a deposit to a stranger before you see the car. On Hayame you never pay a host directly."
          ]
        }
      ]}
      faqs={[
        {
          "question": "What is the cheapest car to rent on Hayame?",
          "answer": "Right now the lowest daily price on Hayame is {from}. Prices change as hosts add cars, so sort Explore by price to see the latest."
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
          "question": "What do I need to rent a car?",
          "answer": "A Hayame account and a valid driving licence. Before your first booking you add your licence and a photo of your face, and our team approves your account. Do it early so you are ready when you find the right car."
        }
      ]}
      related={[
        { "href": "/blog/car-rental-prices-accra", "label": "What a car costs in Accra" },
        {
          "href": "/rent-a-car-accra",
          "label": "Rent a car in Accra"
        },
        {
          "href": "/suv-rental-ghana",
          "label": "SUV rental in Ghana"
        },
        {
          "href": "/blog/avoid-car-rental-scams-ghana",
          "label": "How to avoid car rental scams in Ghana"
        },
        {
          "href": "/blog/pay-with-mobile-money",
          "label": "Paying with Mobile Money"
        },
        {
          "href": "/blog/how-to-rent-a-car-in-accra",
          "label": "How to rent a car in Accra, step by step"
        }
      ]}
      cta={{
        "href": "/explore?sort=price_low",
        "label": "See cars by price"
      }}
    />
  );
}
