import { createFileRoute, Link } from "@tanstack/react-router";
import { PLATFORM_FEE_PERCENT } from "@shared/types";
import { staticHead } from "@/lib/seo";
import { LegalList, LegalPage, LegalSection } from "@/components/legal/LegalPage";
import { SupportContact } from "@/components/legal/SupportContact";

export const Route = createFileRoute("/terms")({
  head: () => staticHead("/terms"),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LegalPage
      title="Terms of use"
      intro={
        <p>
          These terms apply when you use CampusCart at www.campuscart.com.bd. By creating an account
          or placing an order you agree to them. Please also read our{" "}
          <Link
            to="/privacy"
            className="font-medium text-primary underline-offset-2 hover:underline"
          >
            privacy policy
          </Link>{" "}
          and, if you sell,{" "}
          <Link
            to="/seller-rules"
            className="font-medium text-primary underline-offset-2 hover:underline"
          >
            seller rules
          </Link>
          .
        </p>
      }
    >
      <LegalSection id="what" title="What CampusCart is">
        <p>
          CampusCart is a marketplace that connects students at Daffodil International University
          (DIU). Verified student stores sell products; students also post used items (Pre-Owned),
          rooms and flats (BashaLagbe) and blood requests. CampusCart is not the seller of the items
          listed: each sale is between the buyer and the seller.
        </p>
      </LegalSection>

      <LegalSection id="accounts" title="Your account">
        <LegalList>
          <li>Give accurate information and keep your password to yourself.</li>
          <li>You are responsible for what is done with your account.</li>
          <li>One person, one account. Don't pretend to be someone else.</li>
          <li>
            We may suspend or close an account that breaks these terms, for example for fraud,
            harassment or listing prohibited items.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="buying" title="Buying">
        <LegalList>
          <li>
            Prices are in taka and set by the seller. The price you see when you place the order is
            the price of that order.
          </li>
          <li>
            You pay the seller directly: cash on delivery or pickup, or bKash/Nagad to the account
            the seller shows, entering the TrxID so the seller can check it. CampusCart does not
            hold your money, so refunds come from the seller.{" "}
            <Link
              to="/help"
              hash="cancellations-refunds"
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              Cancellations, refunds, payment checks and delivery
            </Link>{" "}
            are explained in Help.
          </li>
          <li>
            Check what you receive. If something is wrong, contact the seller first, then use
            "Report a problem" on the order so we can step in.
          </li>
          <li>You can review a product once per order after the order is delivered.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="selling" title="Selling">
        <p>
          Stores are open to verified DIU students and must follow the{" "}
          <Link
            to="/seller-rules"
            className="font-medium text-primary underline-offset-2 hover:underline"
          >
            seller rules
          </Link>
          . Sellers pay CampusCart a platform fee of {PLATFORM_FEE_PERCENT}% of their delivered
          sales each month. A store with an overdue fee is hidden until the fee is paid.
        </p>
      </LegalSection>

      <LegalSection id="community" title="Pre-Owned, BashaLagbe and Blood Donation">
        <LegalList>
          <li>
            These are listings between students. Meet in a safe, public place on campus, check items
            and rooms before paying, and never send money to someone you haven't verified.
          </li>
          <li>
            Blood Donation helps students find donors. It is not a medical service: in an emergency
            contact a hospital or blood bank as well.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="not-allowed" title="What is not allowed">
        <LegalList>
          <li>
            Illegal, stolen, counterfeit or dangerous items, and anything else prohibited by law.
          </li>
          <li>Misleading descriptions, photos or prices.</li>
          <li>Scams, harassment, hate or sexual content.</li>
          <li>Using other people's photos, names or student IDs.</li>
          <li>Trying to break, overload or get around the site's security.</li>
        </LegalList>
        <p>
          Use "Report this product", "Report this store" or "Report a problem" to tell us about
          anything that breaks these rules. We may hide content and suspend accounts.
        </p>
      </LegalSection>

      <LegalSection id="content" title="Your content">
        <p>
          You keep ownership of the photos and text you post. You allow CampusCart to show them on
          the site, and in links shared from it, for as long as they are published. Only post
          content you have the right to share.
        </p>
      </LegalSection>

      <LegalSection id="liability" title="Responsibility">
        <p>
          We work to keep CampusCart available and safe, but the site is provided as it is. Sellers
          are responsible for their products, prices and deliveries, and students for their own
          listings. As far as the law allows, CampusCart is not liable for losses arising from a
          transaction between users. We help resolve problems reported to us.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="Changes, law and contact">
        <p>
          We may update these terms; the date at the top shows the latest version. These terms are
          governed by the laws of Bangladesh. Questions:
        </p>
        <SupportContact message="Hi CampusCart, I have a question about the terms of use." />
      </LegalSection>
    </LegalPage>
  );
}
