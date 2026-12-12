import { createFileRoute, Link } from "@tanstack/react-router";
import { staticHead } from "@/lib/seo";
import { LegalList, LegalPage, LegalSection } from "@/components/legal/LegalPage";
import { SupportContact } from "@/components/legal/SupportContact";

export const Route = createFileRoute("/privacy")({
  head: () => staticHead("/privacy"),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      intro={
        <p>
          This page explains what CampusCart collects when you use the marketplace, why, who can see
          it, and how to delete it. We collect only what the marketplace needs to work.
        </p>
      }
    >
      <LegalSection id="collect" title="What we collect">
        <LegalList>
          <li>
            <strong>Your account:</strong> name, e-mail address and a password (stored only as a
            secure hash), or your Google account name and e-mail if you sign in with Google. You can
            add a phone number to your profile.
          </li>
          <li>
            <strong>Orders:</strong> the name, phone number, delivery address or pickup point and
            note you enter at checkout, the items, prices and order status. If you pay a seller by
            bKash or Nagad you enter the transaction ID (TrxID) so the seller can check the payment.
          </li>
          <li>
            <strong>Sellers:</strong> store details, the products you list and their photos, your
            DIU student ID number and a photo of your student ID card for verification, and the
            bKash, Nagad or WhatsApp numbers you choose to show buyers.
          </li>
          <li>
            <strong>What you post:</strong> reviews, Pre-Owned listings, BashaLagbe listings, blood
            requests and donor profiles, chat messages, reports and complaints.
          </li>
          <li>
            <strong>Usage statistics:</strong> pages visited and searches, through Google Analytics
            (see below).
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="use" title="Why we use it">
        <LegalList>
          <li>To run your account and keep you signed in.</li>
          <li>
            To pass an order to the seller who has to deliver it, and to show you its progress.
          </li>
          <li>To check that sellers are real DIU students before their store goes live.</li>
          <li>To send e-mails you need: account verification, password resets and new orders.</li>
          <li>
            To handle reports and complaints, stop fraud and abuse, and calculate sellers' platform
            fees.
          </li>
          <li>To understand which pages are used, so we can improve the site.</li>
        </LegalList>
        <p>We do not sell your personal information, and we don't share it with advertisers.</p>
      </LegalSection>

      <LegalSection id="who-sees" title="Who can see what">
        <LegalList>
          <li>
            <strong>Everyone:</strong> store pages and products, the author name, rating, comment
            and date of reviews, and the listings you publish in Pre-Owned, BashaLagbe and Blood
            Donation.
          </li>
          <li>
            <strong>The seller of your order:</strong> the name, phone number, address and note you
            gave at checkout, so they can deliver.
          </li>
          <li>
            <strong>Only you and CampusCart admins:</strong> your e-mail address and your student ID
            number and card photo. Student ID photos are stored privately and shown to admins only
            through short-lived links.
          </li>
          <li>
            <strong>Blood donation:</strong> your phone number is shown only if you choose to share
            it; otherwise people contact you through CampusCart messages.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection id="services" title="Services we use">
        <p>CampusCart runs on these services, which process data on our behalf:</p>
        <LegalList>
          <li>Vercel, which hosts the website.</li>
          <li>MongoDB Atlas, which stores the marketplace database.</li>
          <li>Cloudinary, which stores uploaded photos.</li>
          <li>Google, for "Sign in with Google" and for sending e-mail through Gmail.</li>
          <li>
            Google Analytics, for usage statistics (which pages are visited and how). Google signals
            and ad personalisation are turned off. You can block it with a browser setting or
            extension and the site still works.
          </li>
        </LegalList>
        <p>
          Payments go directly from buyer to seller through bKash or Nagad. CampusCart never
          receives or stores your wallet PIN or card details.
        </p>
      </LegalSection>

      <LegalSection id="cookies" title="Cookies and storage on your device">
        <LegalList>
          <li>A sign-in cookie that keeps you logged in. Without it you can't sign in.</li>
          <li>
            Your cart, chosen campus and light/dark theme, saved in your browser so they are there
            next time.
          </li>
          <li>Google Analytics cookies, which count visits.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="keep-delete" title="How long we keep it, and deleting your account">
        <p>
          We keep your information while your account is open. You can delete your account yourself
          from your <Link to="/account">account page</Link>. Deleting it removes your profile,
          sign-in details, notifications, follows and your Pre-Owned, BashaLagbe and blood donation
          posts. Your reviews, reports and complaints stay but no longer show your name.
        </p>
        <p>
          Completed orders and chat messages are kept, because they are also the other person's
          record (and the seller's sales and fee records). An account with a store, or with orders
          still in progress, can't be deleted until those are closed: contact us and we will help.
        </p>
      </LegalSection>

      <LegalSection id="rights" title="Your choices">
        <LegalList>
          <li>
            See and correct your profile at any time on your <Link to="/account">account page</Link>
            .
          </li>
          <li>Ask us for a copy of the information we hold about you, or to correct it.</li>
          <li>Edit or remove your own listings and posts.</li>
        </LegalList>
      </LegalSection>

      <LegalSection id="security" title="Security">
        <p>
          The site is served only over HTTPS. Passwords are hashed, repeated failed sign-ins are
          slowed down, and private data such as student IDs is limited to the people listed above.
          No system is perfectly secure: use a password you don't use elsewhere, and tell us
          straight away if you think your account has been misused.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="Changes and contact">
        <p>
          If we change this policy we will update the date at the top of this page. Questions or
          requests about your data:
        </p>
        <SupportContact message="Hi CampusCart, I have a question about my data." />
      </LegalSection>
    </LegalPage>
  );
}
