import { Markup } from "telegraf";

export function mainMenu() {
  return Markup.keyboard([
    ["Gelir Ekle", "Gider Ekle"],
    ["Analiz Gor", "Bakiye"],
    ["Abonelikler", "Son Islemler"],
    ["Yardim"]
  ]).resize();
}

export function currencyKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback("TRY", "currency:TRY"),
      Markup.button.callback("USD", "currency:USD"),
      Markup.button.callback("EUR", "currency:EUR")
    ]
  ]);
}

export function analysisKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback("Gunluk", "analysis:gunluk"),
      Markup.button.callback("Haftalik", "analysis:haftalik")
    ],
    [
      Markup.button.callback("Aylik", "analysis:aylik"),
      Markup.button.callback("Tum Zamanlar", "analysis:all")
    ]
  ]);
}

export function subscriptionKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback("Abonelik Ekle", "subscription:add")],
    [Markup.button.callback("Abonelik Duzenle", "subscription:edit")],
    [Markup.button.callback("Abonelik Sil", "subscription:delete")]
  ]);
}
