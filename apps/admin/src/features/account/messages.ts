import { defineMessages } from "@nextcupfree/ui";

export const accountMessages = defineMessages({
  ru: {
    "account.title": "Аккаунт",
    "account.role.owner": "Владелец",
    "account.role.cashier": "Кассир",
    "account.business": "Бизнес: {name}",
    "passkey.title": "Вход по passkey",
    "passkey.text": "Passkey позволяет входить без письма — отпечатком пальца, лицом или PIN-кодом устройства.",
    "passkey.name": "Название устройства",
    "passkey.nameHint": "Например, «Планшет на кассе». Необязательно.",
    "passkey.add": "Добавить passkey",
    "passkey.added": "Passkey добавлен. В следующий раз войдите с ним.",
    "passkey.unavailable": "Passkey пока недоступен.",
    "passkey.unsupported": "Этот браузер не поддерживает passkey.",
    "signOut": "Выйти",
  },
  en: {
    "account.title": "Account",
    "account.role.owner": "Owner",
    "account.role.cashier": "Cashier",
    "account.business": "Business: {name}",
    "passkey.title": "Passkey sign-in",
    "passkey.text": "A passkey lets you sign in without an email, with your fingerprint, face or device PIN.",
    "passkey.name": "Device name",
    "passkey.nameHint": "For example, “Register tablet”. Optional.",
    "passkey.add": "Add a passkey",
    "passkey.added": "Passkey added. Use it next time you sign in.",
    "passkey.unavailable": "Passkeys are not available yet.",
    "passkey.unsupported": "This browser does not support passkeys.",
    "signOut": "Sign out",
  },
});
