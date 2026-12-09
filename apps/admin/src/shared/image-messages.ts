import { defineMessages } from "@nextcupfree/ui";

export const imageMessages = defineMessages({
  ru: {
    "image.empty": "Файл пустой.",
    "image.tooLarge": "Файл больше 256 КБ.",
    "image.type": "Нужна картинка PNG, JPEG или WebP.",
    "image.dimensions": "Картинка больше 1024 × 1024 px.",
    "image.quota": "Загружены все {limit} картинок. Удалите одну, чтобы загрузить другую.",
    "image.locked": "🔒 Доступно на платном тарифе",
    "image.uploading": "Загружаем…",
  },
  en: {
    "image.empty": "The file is empty.",
    "image.tooLarge": "The file is larger than 256 KB.",
    "image.type": "Use a PNG, JPEG or WebP image.",
    "image.dimensions": "The image is larger than 1024 × 1024 px.",
    "image.quota": "All {limit} images are uploaded. Delete one to upload another.",
    "image.locked": "🔒 Available on a paid plan",
    "image.uploading": "Uploading…",
  },
});
