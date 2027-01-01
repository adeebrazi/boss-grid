import SuperAdmins from '../components/legal/SuperAdmins';
import { MASKING } from '../lib/photos';

export default function PrivacyPage() {
  return (
    <section className="section legal">
      <div className="container">
        <h1>Privacy policy</h1>
        <h2>What we collect</h2>
        <p>Registering, by email or with Google, gives us your name and email address only. Passwords are handled by Firebase Authentication and we cannot see them. Buyers and sellers also give a display name, contact number, country and details of the account they list.</p>
        <p>If you set an alert, we also store the Town Hall and budget you pick, and we email you when an account that fits is listed. Each of those emails has a link that stops them and deletes your alerts.</p>
        <h2>Screenshots</h2>
        <p>{MASKING ? 'Names and tags are hidden in your browser before a screenshot is uploaded. ' : 'Screenshots are shown exactly as you upload them, so leave out anything private, such as names and tags. '}Check each picture before you keep it: it is shown with your listing without a separate photo approval. The team can remove a picture.</p>
        <h2>Pictures in chats</h2>
        <p>Only the people in a chat and the BOSS GRID team can open the pictures sent in it. They are deleted with the chat. Before you send a screenshot of a payment, hide anything you do not want to share.</p>
        <h2>Where it is stored</h2>
        <p>Account data and chats are stored with our database provider, MongoDB Atlas, authentication is handled by Firebase Auth, and photos are stored with Cloudinary. Player tags and contact numbers are encrypted.</p>
        <h2>What stays private</h2>
        <p>Player tags, the in-game and clan names you type in the form, seller identity and contacts, expected prices and payment details are not shown publicly. The super admins below can still read them.</p>
        <SuperAdmins />
        <h2>Payments</h2>
        <p>You pay from your own UPI, bank or PayPal app, so BOSS GRID never receives your card number, CVV or PIN. The payment shows us who sent it: usually your name, your UPI ID, bank account or PayPal email address, the amount and the payment reference. We keep the reference with your order. PayPal handles your details under <a href="https://www.paypal.com/in/legalhub/paypal/privacy-full" target="_blank" rel="noopener noreferrer">its own privacy policy</a>.</p>
        <p>We keep records of orders for 10 years, even if you ask us to delete your data.</p>
        <h2>Your choices</h2>
        <p>You can ask the BOSS GRID team for a copy of your data, or ask for it to be deleted.</p>
      </div>
    </section>
  );
}
