import { Link } from "react-router-dom";

/**
 * Trash Lads Privacy Policy, version 1.0, effective December 2, 2026.
 * Generated word for word from docs/privacy-policy-v1.0.txt, which the owner confirmed is
 * lawyer-approved (Dec 2, 2026). Only the effective date ("Pending confirmation") was filled in,
 * on the owner's instruction. Don't edit the wording here; change the text file, get it
 * reviewed, keep the old version, and bump the version.
 */
export const PRIVACY = { version: "1.0", effectiveDate: "December 2, 2026" };

export function PrivacyPolicy() {
  return (
    <article className="card pad stack terms" style={{ maxWidth: 760 }}>
      <header>
        <h1 className="page-title">Trash Lads Privacy Policy</h1>
        <p className="muted">Version {PRIVACY.version}, effective {PRIVACY.effectiveDate}</p>
      </header>
      <section className="stack" aria-labelledby="p1">
        <h2 id="p1" className="sec-title">1. Introduction and Scope</h2>
        <p>Trash Lads respects your privacy and is committed to protecting your personal information.</p>
        <p>This Privacy Policy describes how Trash Lads collects, uses, stores, protects, and shares personal information when individuals access our mobile application, website, or doorstep waste collection services.</p>
        <p>This policy applies to customers, porters, and other individuals who interact with Trash Lads services.</p>
      </section>
      <section className="stack" aria-labelledby="p2">
        <h2 id="p2" className="sec-title">2. Information We Collect</h2>
        <p>Trash Lads may collect the following information:</p>
        <ul className="terms-list">
          <li>First and last name.</li>
          <li>Email address.</li>
          <li>Required mobile phone number.</li>
          <li>Account authentication information.</li>
          <li>Residential address, apartment community, and unit number.</li>
          <li>Payment and transaction information.</li>
          <li>Pickup requests and service history.</li>
          <li>Customer support communications.</li>
          <li>Pickup confirmation photographs.</li>
          <li>Device information and notification preferences.</li>
        </ul>
        <p>Customers must provide a valid email address and mobile phone number to facilitate account management, service notifications, transaction confirmations, refund updates, and customer support.</p>
        <p>Promotional communications through email, text messages, and push notifications are subject to applicable consent requirements. Customers may unsubscribe from promotional communications without losing access to essential service-related communications.</p>
      </section>
      <section className="stack" aria-labelledby="p3">
        <h2 id="p3" className="sec-title">3. How We Use Your Information</h2>
        <p>Trash Lads uses personal information for the following purposes:</p>
        <ul className="terms-list">
          <li>Creating, managing, and securing customer accounts.</li>
          <li>Scheduling, assigning, and completing trash pickup requests.</li>
          <li>Processing payments, refunds, and transaction confirmations.</li>
          <li>Providing customer support and resolving service-related disputes.</li>
          <li>Sending pickup reminders, arrival notifications, and service completion confirmations.</li>
          <li>Sending promotional offers, discounts, and announcements through email, text messages, and push notifications, subject to applicable consent requirements.</li>
          <li>Improving application functionality and service quality.</li>
          <li>Preventing fraud, unauthorized access, and misuse of our services.</li>
          <li>Complying with applicable legal and regulatory obligations.</li>
        </ul>
        <p>Customers may manage their promotional communication preferences through their account settings and unsubscribe from marketing communications at any time. Opting out of marketing communications does not affect eligibility for Trash Lads services.</p>
      </section>
      <section className="stack" aria-labelledby="p4">
        <h2 id="p4" className="sec-title">4. GPS and Location Information</h2>
        <p>Trash Lads collects GPS location information from authorized porters during active service hours to facilitate waste collection operations.</p>
        <p>Porter location information is used to:</p>
        <ul className="terms-list">
          <li>Verify arrival at participating residential communities.</li>
          <li>Automatically assign pickup requests.</li>
          <li>Send property-specific arrival notifications to customers.</li>
          <li>Improve route efficiency and service coordination.</li>
          <li>Verify service activity and investigate service-related disputes.</li>
        </ul>
        <p>Trash Lads does not require access to customers&apos; device GPS locations. Customer pickup locations are determined using their registered residential addresses, apartment communities, and unit numbers.</p>
        <p>Porter location tracking is limited to active service periods and may operate in the background when necessary to perform assigned duties.</p>
        <p>Location information is not sold to advertisers or used for unrelated advertising purposes.</p>
      </section>
      <section className="stack" aria-labelledby="p5">
        <h2 id="p5" className="sec-title">5. Payment Processing and Financial Information</h2>
        <p>Trash Lads uses Stripe, a third-party payment processing provider, to securely process customer payments, refunds, and recurring subscription payments, where applicable.</p>
        <p>Payment card information is collected and processed directly by Stripe. Trash Lads does not directly store full credit card numbers or card security codes.</p>
        <p>Trash Lads may retain limited transaction information, including:</p>
        <ul className="terms-list">
          <li>Transaction identification numbers.</li>
          <li>Payment amounts and dates.</li>
          <li>Payment and refund statuses.</li>
          <li>Payment method type and the last four digits of a payment card.</li>
          <li>Billing and subscription history.</li>
        </ul>
        <p>This information is used for transaction verification, customer support, accounting, fraud prevention, and compliance with applicable legal obligations.</p>
        <p>Customers may manage or remove saved payment methods through their account settings, subject to applicable payment obligations.</p>
        <p>Stripe&apos;s processing of personal and financial information is governed by its own Privacy Policy, available at <a href="https://stripe.com/privacy" target="_blank" rel="noreferrer">https://stripe.com/privacy</a>.</p>
      </section>
      <section className="stack" aria-labelledby="p6">
        <h2 id="p6" className="sec-title">6. Pickup Photographs and Proof of Service</h2>
        <p>Trash Lads requires authorized porters to capture photographs following completed waste collection services as proof of pickup.</p>
        <p>These photographs are used to verify service completion, provide customers with pickup confirmation, maintain service quality, and resolve service-related disputes.</p>
        <p>Porters are instructed to avoid capturing individuals, residential interiors, and unrelated personal belongings.</p>
        <p>Pickup photographs are securely stored and retained for 90 days following service completion, after which they are automatically deleted, unless extended retention is necessary to resolve an active dispute, investigate a claim, or comply with legal obligations.</p>
        <p>Access to pickup photographs is restricted to the associated customer, authorized Trash Lads personnel, and service providers with a legitimate operational need.</p>
        <p>Pickup photographs are not used for advertising or promotional purposes without separate authorization.</p>
      </section>
      <section className="stack" aria-labelledby="p7">
        <h2 id="p7" className="sec-title">7. Customer and Porter Communications</h2>
        <p>Trash Lads facilitates communication between customers and authorized porters to coordinate pickups, confirm service instructions, and resolve service-related issues.</p>
        <p>Customers and porters may communicate through direct phone calls and text messages using their actual phone numbers.</p>
        <p>By requesting or accepting a pickup, customers and porters acknowledge that their phone numbers may be shared with one another when necessary to complete the requested service.</p>
        <p>Phone numbers shared for service-related purposes must not be used for unauthorized marketing, harassment, solicitation, or unrelated personal communication.</p>
        <p>Trash Lads may retain communication records available through its systems for customer support, dispute resolution, service verification, and safety purposes.</p>
        <p>Customers and porters may report inappropriate communications through the Trash Lads customer support system.</p>
      </section>
      <section className="stack" aria-labelledby="p8">
        <h2 id="p8" className="sec-title">8. Third-Party Services and Data Sharing</h2>
        <p>Trash Lads is committed to protecting customer privacy. Trash Lads will never sell customers&apos; personal information to advertisers, data brokers, or other third parties.</p>
        <p>Trash Lads may share limited personal information with authorized third parties when necessary to provide, maintain, and secure its services.</p>
        <p>These third parties may include:</p>
        <ul className="terms-list">
          <li>Stripe for payment processing and refunds.</li>
          <li>Cloud hosting and database providers.</li>
          <li>Email, text messaging, and push notification providers.</li>
          <li>Authorized porters responsible for completing pickup requests.</li>
          <li>Customer support and application security providers.</li>
          <li>Government authorities when disclosure is legally required.</li>
        </ul>
        <p>Information shared with service providers is limited to what is reasonably necessary to perform their authorized functions.</p>
        <p>Trash Lads requires its service providers to protect personal information and restrict its use to authorized purposes.</p>
        <p>Customer phone numbers, email addresses, residential addresses, payment information, and service history will never be sold.</p>
        <p>Trash Lads does not authorize third parties to use customer information for their own unrelated advertising or marketing purposes.</p>
      </section>
      <section className="stack" aria-labelledby="p9">
        <h2 id="p9" className="sec-title">9. Data Retention and Security</h2>
        <p>Trash Lads retains personal information only for as long as reasonably necessary to provide services, maintain business records, resolve disputes, and comply with applicable legal obligations.</p>
        <p>The following retention periods apply:</p>
        <ul className="terms-list">
          <li>Customer pickup and service history: three years.</li>
          <li>Pickup photographs: 90 days.</li>
          <li>Porter GPS location history: 30 days.</li>
          <li>Customer account information: while the account remains active, subject to applicable retention requirements.</li>
          <li>Financial and transaction records: as required by applicable accounting, tax, and legal obligations.</li>
        </ul>
        <p>Information may be retained beyond these periods when necessary to resolve active disputes, investigate fraud, or comply with legal obligations.</p>
        <p>Trash Lads uses reasonable administrative, technical, and organizational safeguards to protect personal information, including secure authentication, encryption, restricted access, and secure data storage.</p>
        <p>Personal information is securely deleted or anonymized when it is no longer required.</p>
        <p>Although Trash Lads takes reasonable precautions to protect personal information, no electronic storage or transmission system can guarantee absolute security.</p>
      </section>
      <section className="stack" aria-labelledby="p10">
        <h2 id="p10" className="sec-title">10. Customer Privacy Rights and Account Deletion</h2>
        <p>Trash Lads respects customers&apos; rights to access, manage, correct, and request deletion of their personal information.</p>
        <p>Customers may:</p>
        <ul className="terms-list">
          <li>View and update their personal information.</li>
          <li>Manage their communication and marketing preferences.</li>
          <li>Request access to their personal information.</li>
          <li>Request corrections to inaccurate information.</li>
          <li>Permanently delete their accounts through the application&apos;s account settings.</li>
          <li>Contact customer support regarding privacy-related concerns.</li>
        </ul>
        <p>Upon account deletion, Trash Lads will deactivate the customer&apos;s account and delete or anonymize associated personal information, except where retention is reasonably necessary for outstanding transactions, dispute resolution, fraud prevention, or applicable legal obligations.</p>
        <p>Customers will be informed of the consequences of account deletion before confirming their request.</p>
        <p>Account deletion will not automatically eliminate outstanding payment obligations.</p>
        <p>Trash Lads will not discriminate against customers for exercising applicable privacy rights.</p>
      </section>
      <section className="stack" aria-labelledby="p11">
        <h2 id="p11" className="sec-title">11. Children&apos;s Privacy and Age Requirements</h2>
        <p>Trash Lads services are intended for individuals who are 18 years of age or older.</p>
        <p>Individuals under the age of 18 are not permitted to create accounts, request services, or make payments through the Trash Lads application.</p>
        <p>Trash Lads does not knowingly collect personal information from individuals under the age of 18.</p>
        <p>If Trash Lads becomes aware that personal information has been collected from an individual under the age of 18, appropriate steps will be taken to remove that information and terminate the associated account, subject to applicable legal obligations.</p>
        <p>Parents or legal guardians who believe their child&apos;s personal information has been collected may contact Trash Lads customer support to request its removal.</p>
      </section>
      <section className="stack" aria-labelledby="p12">
        <h2 id="p12" className="sec-title">12. Privacy Policy Updates and Contact Information</h2>
        <p>Trash Lads may update this Privacy Policy periodically to reflect changes in business operations, technology, services, or applicable legal requirements.</p>
        <p>Customers will be notified of material changes through email, in-app notifications, or other appropriate communication channels.</p>
        <p>The current Privacy Policy will remain accessible through the Trash Lads application and website.</p>
        <p>For questions, concerns, privacy-related complaints, or requests regarding personal information, customers may contact:</p>
        <p>Trash Lads</p>
        <p>Customer Support and Privacy Inquiries: <a href="mailto:support@trashlads.com">support@trashlads.com</a></p>
        <p>General Business Inquiries: <a href="mailto:hello@trashlads.com">hello@trashlads.com</a></p>
      </section>
      <footer className="muted small">
        See also the <Link to="/terms">Trash Lads Terms and Conditions</Link>.
      </footer>
    </article>
  );
}
