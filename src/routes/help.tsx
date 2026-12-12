import { createFileRoute, Link } from "@tanstack/react-router";
import { staticHead } from "@/lib/seo";
import { LegalList, LegalPage, LegalSection } from "@/components/legal/LegalPage";
import { SupportContact } from "@/components/legal/SupportContact";

export const Route = createFileRoute("/help")({
  head: () => staticHead("/help"),
  component: HelpPage,
});

const linkClass = "font-medium text-primary underline-offset-2 hover:underline";

function HelpPage() {
  return (
    <LegalPage
      title="Help & contact"
      updated={null}
      intro={
        <p>
          Answers to common questions about buying and selling on CampusCart. Can't find what you
          need? Message us on WhatsApp.
        </p>
      }
    >
      <LegalSection id="contact" title="Contact CampusCart">
        <SupportContact message="Hi CampusCart, I need help." />
        <p className="text-sm text-muted-foreground">
          For a problem with a specific order, product or store, the quickest way is to report it on
          that page (see below): the details reach the admins with your report.
        </p>
      </LegalSection>

      <LegalSection id="buying" title="Buying">
        <dl className="space-y-4">
          <Faq q="How do I order?">
            Add items to your cart and go to checkout. Enter your name, phone number and a delivery
            address or campus pickup point, choose how to pay, and place the order. A cart with
            items from several stores becomes one order per store.
          </Faq>
          <Faq q="How do I pay?">
            You pay the seller directly. Pay cash on delivery or pickup, or, if the seller accepts
            it, send the amount by bKash or Nagad to the number shown at checkout and enter the
            transaction ID (TrxID). Never share your PIN or OTP with anyone.
          </Faq>
          <Faq q="Where can I see my order?">
            On your{" "}
            <Link to="/orders" className={linkClass}>
              orders page
            </Link>
            . You also get a notification when the seller updates it.
          </Faq>
          <Faq q="Something is wrong with my order.">
            Message the seller first. If that doesn't solve it, open the order and use "Report a
            problem". You can follow your reports on{" "}
            <Link to="/complaints" className={linkClass}>
              My complaints
            </Link>
            .
          </Faq>
          <Faq q="Can I leave a review?">
            Yes, once the order is delivered: one review per product per order.
          </Faq>
        </dl>
      </LegalSection>

      <LegalSection id="selling" title="Selling">
        <dl className="space-y-4">
          <Faq q="Who can open a store?">
            Current DIU students. Register on the{" "}
            <Link to="/sell" className={linkClass}>
              Sell on CampusCart
            </Link>{" "}
            page with your student ID; admins verify it before the store goes live. Read the{" "}
            <Link to="/seller-rules" className={linkClass}>
              seller rules
            </Link>{" "}
            first.
          </Faq>
          <Faq q="What does it cost?">
            Opening a store is free. CampusCart charges a platform fee on delivered sales, paid
            monthly. The details are in the seller rules.
          </Faq>
          <Faq q="I want to sell one used item, not open a store.">
            Use{" "}
            <Link to="/preowned" className={linkClass}>
              Pre-Owned
            </Link>
            : any signed-in student can list used items there.
          </Faq>
        </dl>
      </LegalSection>

      <LegalSection id="account" title="Your account">
        <dl className="space-y-4">
          <Faq q="I forgot my password.">
            On the sign-in page, enter your e-mail and choose "Forgot password?". We e-mail you a
            link to set a new one.
          </Faq>
          <Faq q="How do I delete my account?">
            On your{" "}
            <Link to="/account" className={linkClass}>
              account page
            </Link>
            , at the bottom. The{" "}
            <Link to="/privacy" className={linkClass}>
              privacy policy
            </Link>{" "}
            explains what is removed.
          </Faq>
        </dl>
      </LegalSection>

      <LegalSection id="safety" title="Staying safe">
        <LegalList>
          <li>Meet in a public place on campus, and check items before you pay.</li>
          <li>Keep chats on CampusCart, so there is a record if something goes wrong.</li>
          <li>Be careful with offers that look too good to be true.</li>
          <li>
            Report anything suspicious with "Report this product", "Report this store" or "Report a
            problem".
          </li>
        </LegalList>
      </LegalSection>
    </LegalPage>
  );
}

function Faq({ q, children }: { q: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-medium text-foreground">{q}</dt>
      <dd className="mt-1">{children}</dd>
    </div>
  );
}
