import type { OperatorDetails } from "./PolicyPage.tsx";

/** Privacy policy, English translation. The Russian text prevails. */
export function PolicyEn({ operator }: { operator: OperatorDetails }) {
  return (
    <>
      <p>Effective from {operator.effectiveDate}. This is a translation; the Russian version prevails.</p>
      <h2>Who processes the data</h2>
      <p>
        The personal data operator is {operator.name} ({operator.registration}), address: {operator.address}. Questions and data requests: {operator.contactEmail}.
      </p>
      <h2>What we store</h2>
      <ul>
        <li>A random device identifier in a cookie, to recognise your cards. The cookie lasts up to 400 days.</li>
        <li>Your cards at businesses: guest number, stamps and the history of earning and redeeming them.</li>
        <li>Prepaid packs, if you bought any: the name, the price, what is left and the history of purchases, uses and refunds with the staff member who recorded them. We have no payment data: you pay at the till of the business.</li>
        <li>A copy of your cards on your device, to show the balance without a connection: the business, guest number, balance, what is left in your prepaid packs, program rules and, if the program has levels, your level with the number or total of purchases it is based on. It holds no name, birthday or purchase history. The copy is erased together with your data; on another device of yours, once the app there is online again.</li>
        <li>Your notification subscription, if you turned notifications on: the address your browser issued for delivering them.</li>
        <li>Consents to receive offers and news: the business, the consent text version and when you gave or withdrew it.</li>
        <li>Recovery methods, if you added them: the passkey public key and the email.</li>
        <li>A linked Telegram, Yandex ID or VK ID account, if you linked one: only a hash of your id at the provider and the date it was linked. We do not receive or keep the account's name, photo, login or email.</li>
        <li>The code of your invitation link, if you invited friends, and a note of whose link brought you.</li>
        <li>
          Your name, if you entered it on a business card: with your consent (text version and time). The staff of that business see it so that they can address you at the register. You can delete or change the name on the card at any time.
        </li>
        <li>
          Your birthday (day and month), if you entered it on a business card to get a gift: no year, with your consent (text version and time). The cashier does not see the date, only that the gift days have come. You can delete the date on the card at any time and change it once a year.
        </li>
        <li>Feedback to the owner, if you sent any: the rating, the reasons, the text and the time. The cashier who served you and the owner's note about what was done are kept with it. Only the business owner sees all this; the feedback and the note are deleted with your data.</li>
        <li>Your answers to a business's surveys, if you took one: the chosen options, ratings, text and the time. Only the business owner sees them; the answers are deleted with your data.</li>
      </ul>
      <h2 id="partners">Partners of businesses</h2>
      <p>
        A business may show offers from its partners, other businesses, on your card. You get a card at a partner only yourself, by tapping “Get the card”. The partner learns nothing
        about you: not your guest number, your stamps or your purchases at the first business. Your card at the partner is a separate card, not linked to your card at the first
        business. The businesses learn only that one more guest came through the partnership: a number, with no data about you. You can hide the offers on the card and bring them back
        in settings; this choice is kept only on your device.
      </p>
      <h2 id="wallet">Wallet cards</h2>
      <p>
        You can add a business's card to Apple Wallet or Google Wallet — only yourself, by tapping the button on the card. The Wallet card holds the business name, your balance, the card
        code for the cashier and the addresses of the business's locations; it has no name, phone number or purchase history. Through Wallet we send only card updates, no advertising.
        You can remove the card in Wallet itself.
      </p>
      <p>
        Apple Wallet keeps the card on your device. To update it, we store a technical device number and an update address while the card is in Wallet. Google Wallet keeps the card in
        your Google account and stores it outside Russia: Google receives the card's contents when you add it and whenever your balance changes.
      </p>
      <p>When you delete your data, your Wallet cards are voided: the card code stops working and the Wallet card shows that it is no longer valid.</p>
      <h2>What we do not ask</h2>
      <p>We do not ask for your phone number or year of birth, and we do not use geolocation. Your name only if you choose to enter it. Your birthday (day and month) only if you enter it yourself for a gift. The email is used only to restore cards, and only if you enter it yourself.</p>
      <h2>Why</h2>
      <p>To add stamps, address you by name at the register if you entered it, confirm reward redemptions through a notification, restore cards and, with your consent, send offers from businesses and birthday gifts.</p>
      <h2>Where the data is stored</h2>
      <p>
        The data is stored on servers in Russia. Notifications are delivered by your browser's notification service (for example Apple, Google or Mozilla), which receives only the
        encrypted notification content.
      </p>
      <p>Google Wallet cards are stored by Google, see “Wallet cards”.</p>
      <h2>How long we keep it</h2>
      <p>While you use your cards or until you delete your data. Your name and birthday: until you delete them. After deletion, operations stay in business reports without any link to you. So do the records of packs sold, and servings you have not collected are lost.</p>
      <h2>Your rights</h2>
      <ul>
        <li>Withdraw consent to offers from a business — on the card or in settings.</li>
        <li>Delete all data — the “Delete my data” button in settings. Stamps cannot be restored afterwards.</li>
        <li>Request information about your data or its correction — at {operator.contactEmail}.</li>
      </ul>
    </>
  );
}
