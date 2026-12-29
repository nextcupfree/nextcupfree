import type { OperatorDetails } from "./PolicyPage.tsx";

/** Privacy policy, German translation. The Russian text prevails. */
export function PolicyDe({ operator }: { operator: OperatorDetails }) {
  return (
    <>
      <p>Gültig ab {operator.effectiveDate}. Dies ist eine Übersetzung; maßgeblich ist die russische Fassung.</p>
      <h2>Wer die Daten verarbeitet</h2>
      <p>
        Verantwortlich für die Verarbeitung personenbezogener Daten ist {operator.name} ({operator.registration}), Anschrift: {operator.address}. Fragen und Anfragen zu Ihren
        Daten: {operator.contactEmail}.
      </p>
      <h2>Was wir speichern</h2>
      <ul>
        <li>Eine zufällige Gerätekennung in einem Cookie, um Ihre Karten wiederzuerkennen. Das Cookie ist bis zu 400 Tage gültig.</li>
        <li>Ihre Karten bei Betrieben: Gastnummer, Stempel und den Verlauf ihrer Gutschrift und Einlösung.</li>
        <li>Mehrfachkarten, falls Sie welche gekauft haben: Name, Preis, Rest und den Verlauf von Käufen, Abbuchungen und Erstattungen mit der Person, die sie erfasst hat. Zahlungsdaten haben wir nicht: Sie bezahlen an der Kasse des Betriebs.</li>
        <li>Eine Kopie Ihrer Karten auf Ihrem Gerät, um das Guthaben ohne Verbindung zu zeigen: Betrieb, Gastnummer, Guthaben, Rest Ihrer Mehrfachkarten, Programmregeln und, falls das Programm Stufen hat, Ihre Stufe mit der Anzahl oder Summe der Einkäufe, nach der sie berechnet wird. Name, Geburtstag und Einkaufsverlauf sind nicht enthalten. Die Kopie wird zusammen mit Ihren Daten gelöscht; auf einem weiteren Gerät, sobald die App dort wieder online ist.</li>
        <li>Ihr Benachrichtigungsabo, falls Sie Benachrichtigungen aktiviert haben: die Adresse, die Ihr Browser für die Zustellung der Benachrichtigungen vergeben hat.</li>
        <li>Einwilligungen in den Erhalt von Angeboten und Neuigkeiten: den Betrieb, die Version des Einwilligungstextes und den Zeitpunkt, zu dem Sie sie erteilt oder widerrufen haben.</li>
        <li>Wiederherstellungsmethoden, falls Sie welche hinzugefügt haben: den öffentlichen Schlüssel des Passkeys und die E-Mail-Adresse.</li>
        <li>
          Ein verknüpftes Telegram-, Yandex-ID- oder VK-ID-Konto, falls Sie eines verknüpft haben: nur einen Hash Ihrer Kennung beim Anbieter und das Datum der Verknüpfung. Name, Foto,
          Login und E-Mail-Adresse des Kontos erhalten und speichern wir nicht.
        </li>
        <li>Den Code Ihres Einladungslinks, falls Sie Freunde eingeladen haben, und einen Vermerk, über wessen Link Sie gekommen sind.</li>
        <li>
          Ihren Namen, falls Sie ihn auf der Karte eines Betriebs angegeben haben: mit Ihrer Einwilligung (Textversion und Zeitpunkt). Die Mitarbeitenden dieses Betriebs sehen ihn, um Sie an der Kasse anzusprechen. Sie können den Namen jederzeit auf der Karte löschen oder ändern.
        </li>
        <li>
          Tag und Monat Ihres Geburtstags, falls Sie sie auf der Karte eines Betriebs angegeben haben, um ein Geschenk zu erhalten: ohne Jahr, mit Ihrer Einwilligung (Textversion und
          Zeitpunkt). Das Kassenpersonal sieht das Datum nicht, nur dass die Geschenktage gekommen sind. Sie können das Datum jederzeit auf der Karte löschen und einmal im Jahr ändern.
        </li>
        <li>Feedback an den Inhaber, falls Sie welches gesendet haben: die Bewertung, die Gründe, den Text und den Zeitpunkt. Dazu wird gespeichert, welcher Kassierer Sie bedient hat, und die Notiz des Inhabers, was er unternommen hat. Das alles sieht nur der Inhaber des Betriebs; Feedback und Notiz werden mit Ihren Daten gelöscht.</li>
        <li>
          Ihre Antworten auf Umfragen eines Betriebs, falls Sie an einer teilgenommen haben: die gewählten Optionen, Bewertungen, den Text und den Zeitpunkt. Sie sieht nur der Inhaber des
          Betriebs; die Antworten werden mit Ihren Daten gelöscht.
        </li>
      </ul>
      <h2 id="partners">Partner der Betriebe</h2>
      <p>
        Ein Betrieb kann auf Ihrer Karte Angebote seiner Partner, also anderer Betriebe, anzeigen. Eine Karte bei einem Partner erhalten Sie nur selbst, indem Sie auf „Karte holen“
        tippen. Der Partner erfährt nichts über Sie: weder Ihre Gastnummer noch Ihre Stempel noch Ihre Einkäufe beim ersten Betrieb. Ihre Karte beim Partner ist eine eigene Karte,
        die mit Ihrer Karte beim ersten Betrieb in keiner Weise verbunden ist. Die Betriebe erfahren nur, dass über die Partnerschaft ein weiterer Gast gekommen ist: eine Zahl, ohne
        Daten über Sie. Sie können die Angebote auf der Karte ausblenden und in den Einstellungen wieder einblenden; diese Wahl wird nur auf Ihrem Gerät gespeichert.
      </p>
      <h2 id="wallet">Karten in Wallet</h2>
      <p>
        Sie können die Karte eines Betriebs zu Apple Wallet oder Google Wallet hinzufügen — nur Sie selbst, mit der Schaltfläche auf der Karte. Die Karte in Wallet enthält den Namen
        des Betriebs, Ihr Guthaben, den Kartencode für die Kasse und die Adressen der Standorte des Betriebs; Name, Telefonnummer und Kaufverlauf enthält sie nicht. Über Wallet senden wir
        nur Aktualisierungen der Karte, keine Werbung. Sie können die Karte in Wallet selbst entfernen.
      </p>
      <p>
        Apple Wallet speichert die Karte auf Ihrem Gerät. Um sie zu aktualisieren, speichern wir eine technische Gerätenummer und eine Aktualisierungsadresse, solange die Karte in Wallet
        ist. Google Wallet speichert die Karte in Ihrem Google-Konto, und zwar außerhalb Russlands: Google erhält den Inhalt der Karte beim Hinzufügen und bei jeder Änderung des Guthabens.
      </p>
      <p>Wenn Sie Ihre Daten löschen, werden Ihre Karten in Wallet ungültig: Der Kartencode funktioniert nicht mehr, und die Karte in Wallet zeigt, dass sie nicht mehr gilt.</p>
      <h2>Wonach wir nicht fragen</h2>
      <p>
        Wir fragen nicht nach Ihrer Telefonnummer oder Ihrem Geburtsjahr und verwenden keine Standortdaten. Ihren Namen nur, wenn Sie ihn selbst angeben möchten. Tag und Monat Ihres Geburtstags nur, wenn Sie sie selbst für
        ein Geschenk angeben. Die E-Mail-Adresse wird nur zur Wiederherstellung der Karten verwendet und nur, wenn Sie sie selbst angeben.
      </p>
      <h2>Wozu</h2>
      <p>
        Um Stempel gutzuschreiben, Sie an der Kasse mit Ihrem Namen anzusprechen, falls Sie ihn angegeben haben, die Einlösung von Prämien per Benachrichtigung zu bestätigen, Karten wiederherzustellen und, mit Ihrer Einwilligung, Angebote der Betriebe zu senden
        und Ihnen ein Geburtstagsgeschenk zu machen.
      </p>
      <h2>Wo die Daten gespeichert werden</h2>
      <p>
        Die Daten werden auf Servern in Russland gespeichert. Benachrichtigungen stellt der Benachrichtigungsdienst Ihres Browsers zu (zum Beispiel Apple, Google oder Mozilla); er
        erhält nur den verschlüsselten Inhalt der Benachrichtigung.
      </p>
      <p>Karten in Google Wallet speichert Google, siehe „Karten in Wallet“.</p>
      <h2>Wie lange wir sie speichern</h2>
      <p>
        Solange Sie Ihre Karten nutzen oder bis Sie Ihre Daten löschen. Ihren Namen und Ihren Geburtstag: bis Sie sie löschen. Nach dem Löschen bleiben die Vorgänge in den Berichten der Betriebe ohne
        Bezug zu Ihnen erhalten. Das gilt auch für Einträge zu verkauften Mehrfachkarten; nicht abgeholte Portionen verfallen.
      </p>
      <h2>Ihre Rechte</h2>
      <ul>
        <li>Die Einwilligung in Angebote eines Betriebs widerrufen – auf der Karte oder in den Einstellungen.</li>
        <li>Alle Daten löschen – mit der Schaltfläche „Meine Daten löschen“ in den Einstellungen. Die Stempel lassen sich danach nicht wiederherstellen.</li>
        <li>Auskunft über Ihre Daten oder deren Berichtigung verlangen – unter {operator.contactEmail}.</li>
      </ul>
    </>
  );
}
