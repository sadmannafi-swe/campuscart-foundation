import { createFileRoute, Link } from "@tanstack/react-router";
import { PLATFORM_FEE_PERCENT } from "@shared/types";
import { staticHead } from "@/lib/seo";
import { LegalList, LegalPage, LegalSection } from "@/components/legal/LegalPage";
import { SupportContact } from "@/components/legal/SupportContact";

export const Route = createFileRoute("/seller-rules")({
  head: () => staticHead("/seller-rules"),
  component: SellerRulesPage,
});

const linkClass = "font-medium text-primary underline-offset-2 hover:underline";

function SellerRulesPage() {
  return (
    <LegalPage
      title="Seller rules"
      intro={
        <p>
          CampusCart stores are run by DIU students for DIU students. These rules keep buying safe
          and fair. They add to the{" "}
          <Link to="/terms" className={linkClass}>
            terms of use
          </Link>
          .
        </p>
      }
    >
      <LegalSection id="who" title="Who can sell">
        <LegalList>
          <li>Current students of Daffodil International University.</li>
          <li>
            You register with your own name, e-mail, DIU student ID number and a clear photo of your
            student ID card. Admins check them before your store goes live; your student ID is never
            shown to buyers.
          </li>
          <li>One store per student. The store must be run by the student who registered it.</li>
        </LegalList>
        <p>
          Ready?{" "}
          <Link to="/sell" className={linkClass}>
            Open a store
          </Link>
          .
        </p>
      </LegalSection>

      <LegalSection id="listings" title="Listings">
        <LegalList>
          <li>
            Use your own photos of the actual item, and describe it honestly, defects included.
          </li>
          <li>
            Show the real price in taka. An offer price must be lower than a price you actually
            charged before.
          </li>
          <li>Keep stock up to date: hide or remove items you can no longer supply.</li>
          <li>Put each product in the category that fits it.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="prohibited" title="Items you can't sell">
        <LegalList>
          <li>
            Anything illegal in Bangladesh, stolen goods, or items you don't have the right to sell.
          </li>
          <li>Counterfeit or copied branded products, and pirated books, software or media.</li>
          <li>Weapons, drugs, tobacco, alcohol and other age-restricted or dangerous items.</li>
          <li>Prescription medicine and medical devices.</li>
          <li>Exam papers, assignments written for others, or anything that breaks DIU rules.</li>
          <li>Adult content, and anything offensive or hateful.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="orders" title="Orders, payment and delivery">
        <LegalList>
          <li>Confirm or cancel new orders quickly, and keep the order status up to date.</li>
          <li>Deliver what was ordered, at the agreed place and time.</li>
          <li>
            If you accept bKash or Nagad, check each TrxID against your own wallet before you
            confirm the payment. Never ask a buyer for a PIN or OTP.
          </li>
          <li>Keep buyers' phone numbers and addresses private and use them only for the order.</li>
          <li>Reply to buyers' messages, and to problems they report on an order.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="fees" title="Platform fee">
        <LegalList>
          <li>
            CampusCart charges {PLATFORM_FEE_PERCENT}% of your delivered sales. Confirmed but
            undelivered orders and cancelled orders don't count.
          </li>
          <li>
            Each month's fee is shown in your seller dashboard under Payments and is due by the 10th
            of the following month (Bangladesh time).
          </li>
          <li>
            If a fee is still unpaid after the 10th, your store is hidden from the marketplace. You
            keep your products, orders and dashboard, and the store comes back once the fee is paid.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="enforcement" title="Reports and enforcement">
        <p>
          Buyers can report products and stores. Admins review every report and may hide a product,
          unpublish a store or close an account, depending on how serious the problem is and whether
          it happened before. You are told the reason when a product of yours is hidden.
        </p>
      </LegalSection>

      <LegalSection id="help" title="Seller help">
        <SupportContact message="Hi CampusCart admin, I have a question about selling." />
      </LegalSection>
    </LegalPage>
  );
}
