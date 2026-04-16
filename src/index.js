import { Telegraf } from "telegraf";
import { AnalysisPeriod, Currency, SessionStep, TransactionType } from "./constants.js";
import { config } from "./config.js";
import { bullet, card, money } from "./formatting.js";
import { analysisKeyboard, mainMenu, subscriptionKeyboard } from "./keyboards.js";
import { FinanceService } from "./services/financeService.js";
import { GoogleSheetsRepository } from "./services/googleSheets.js";

const repository = new GoogleSheetsRepository({
  sheetsId: config.googleSheetsId,
  serviceAccountFile: config.googleServiceAccountFile,
  serviceAccountJson: config.googleServiceAccountJson
});

await repository.init();

const finance = new FinanceService({
  repository,
  timezone: config.timezone
});

const bot = new Telegraf(config.telegramBotToken);
const sessions = new Map();

function isAllowedUser(ctx) {
  return config.allowedUserIds.includes(String(ctx.from?.id || ""));
}

function createSession() {
  return {
    step: SessionStep.NONE,
    transactionType: null,
    subscriptionAction: null
  };
}

function ensureSession(ctx) {
  const key = String(ctx.from?.id || "anonymous");
  if (!sessions.has(key)) {
    sessions.set(key, createSession());
  }
  ctx.session = sessions.get(key);
  return ctx.session;
}

function clearSession(ctx) {
  const nextSession = createSession();
  sessions.set(String(ctx.from?.id || "anonymous"), nextSession);
  ctx.session = nextSession;
}

async function replyCard(ctx, title, lines, footer = "", extra = {}) {
  return ctx.reply(card(title, lines, footer), {
    parse_mode: "HTML",
    ...extra
  });
}

function parseCurrency(value) {
  const upper = String(value || "").toUpperCase();
  return Object.values(Currency).includes(upper) ? upper : null;
}

function parseTransactionInput(text, defaultCurrency) {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) {
    return null;
  }

  const amount = Number(parts[0].replace(",", "."));
  if (!Number.isFinite(amount)) {
    return null;
  }

  const maybeCurrency = parseCurrency(parts[1]);
  return {
    amount,
    currency: maybeCurrency || defaultCurrency,
    note: parts.slice(maybeCurrency ? 2 : 1).join(" ").trim() || ""
  };
}

function parseSubscriptionLine(text, defaultCurrency) {
  const parts = text
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length < 2) {
    return null;
  }

  const [name, amountRaw, currencyRaw, dayRaw] = parts;
  const amount = Number((amountRaw || "").replace(",", "."));
  const currency = parseCurrency(currencyRaw) || defaultCurrency;
  const day = Number(dayRaw || "");

  if (!name || !Number.isFinite(amount) || !Number.isInteger(day) || day < 1 || day > 28) {
    return null;
  }

  return { name, amount, currency, dayOfMonth: day };
}

async function saveTransaction(ctx, { type, amount, currency, note }) {
  const transaction = await finance.addTransaction({
    userId: ctx.from.id,
    username: ctx.from.username || ctx.from.first_name || "unknown",
    type,
    amount,
    currency,
    note
  });

  await replyCard(
    ctx,
    type === TransactionType.INCOME ? "💸 Gelir Kaydedildi" : "🧾 Gider Kaydedildi",
    [
      `Tutar: ${money(transaction.amount, transaction.currency)}`,
      `Aciklama: ${transaction.note || "-"}`,
      `Tarih: ${new Date(transaction.createdAt).toLocaleString("tr-TR")}`
    ],
    "Kayit Google Sheets'e yazildi.",
    mainMenu()
  );
}

async function showAnalysis(ctx, period) {
  const labels = {
    gunluk: "Gunluk",
    haftalik: "Haftalik",
    aylik: "Aylik",
    all: "Tum Zamanlar"
  };
  const result = await finance.analyze(period);
  const lines = Object.entries(result).map(
    ([currency, totals]) =>
      `${currency} | Gelir: ${money(totals.income, currency)} | Gider: ${money(
        totals.expense,
        currency
      )} | Net: ${money(totals.net, currency)}`
  );

  await replyCard(
    ctx,
    `📊 ${labels[period]} Analiz`,
    lines.length ? lines : ["Bu aralikta kayit bulunmuyor."],
    "Sonuc para birimi bazinda gruplandirildi.",
    mainMenu()
  );
}

async function showBalance(ctx) {
  const summary = await finance.getBalanceSummary();
  const lines = Object.entries(summary).map(
    ([currency, totals]) =>
      `${currency} | Gelir: ${money(totals.income, currency)} | Gider: ${money(
        totals.expense,
        currency
      )} | Net: ${money(totals.income - totals.expense, currency)}`
  );

  await replyCard(
    ctx,
    "💼 Bakiye Ozeti",
    lines.length ? lines : ["Henuz kayit bulunmuyor."],
    "Ozet para birimi bazinda hesaplandi.",
    mainMenu()
  );
}

async function showRecentTransactions(ctx) {
  const rows = await finance.recentTransactions();
  const lines = rows.map((row) => {
    const label = row.type === TransactionType.INCOME ? "Gelir" : "Gider";
    return `${new Date(row.created_at).toLocaleString("tr-TR")} | ${label} | ${money(
      row.amount,
      row.currency
    )} | ${row.note || "-"}`;
  });

  await replyCard(
    ctx,
    "🕘 Son Islemler",
    lines.length ? lines : ["Gosterilecek kayit yok."],
    "En yeni 5 kayit gosteriliyor.",
    mainMenu()
  );
}

async function showSubscriptions(ctx) {
  const rows = await finance.listSubscriptions();
  const upcoming = await finance.upcomingSubscriptions();
  const lines = rows.map(
    (row) => `${row.name} | ${money(row.amount, row.currency)} | Her ay ${row.day_of_month}. gun`
  );
  const footer = upcoming.length
    ? `Yaklasan odeme: ${upcoming[0].name} (${upcoming[0].next_due})`
    : "Yonetmek icin asagidaki butonlari kullan.";

  await replyCard(
    ctx,
    "🔁 Abonelikler",
    lines.length ? lines : ["Kayitli abonelik bulunmuyor."],
    footer,
    subscriptionKeyboard()
  );
}

async function openIncomeFlow(ctx) {
  ctx.session.transactionType = TransactionType.INCOME;
  ctx.session.step = SessionStep.ENTER_AMOUNT;
  await replyCard(ctx, "💸 Gelir Girisi", [
    `Tutari gonder. Varsayilan para birimi: ${config.defaultCurrency}`,
    "Ornek: 1250",
    "Ornek: 1250 USD freelance",
    "Aciklama istemiyorsan sadece tutar yazman yeterli."
  ]);
}

async function openExpenseFlow(ctx) {
  ctx.session.transactionType = TransactionType.EXPENSE;
  ctx.session.step = SessionStep.ENTER_AMOUNT;
  await replyCard(ctx, "🧾 Gider Girisi", [
    `Tutari gonder. Varsayilan para birimi: ${config.defaultCurrency}`,
    "Ornek: 350",
    "Ornek: 350 EUR plugin",
    "Aciklama istemiyorsan sadece tutar yazman yeterli."
  ]);
}

async function openSubscriptionAddFlow(ctx) {
  ctx.session.subscriptionAction = "add";
  ctx.session.step = SessionStep.ENTER_SUBSCRIPTION_NAME;
  await replyCard(ctx, "➕ Abonelik Ekle", [
    "Bilgileri tek satirda gonder.",
    "Format: Isim | Tutar | Para Birimi | Gun",
    "Ornek: Netflix | 229 | TRY | 12"
  ]);
}

async function openSubscriptionEditFlow(ctx) {
  ctx.session.subscriptionAction = "edit";
  ctx.session.step = SessionStep.ENTER_SUBSCRIPTION_NAME;
  await replyCard(ctx, "✏️ Abonelik Duzenle", [
    "Bilgileri tek satirda gonder.",
    "Format: Isim | Tutar | Para Birimi | Gun",
    "Ornek: Netflix | 249 | TRY | 12"
  ]);
}

async function openSubscriptionDeleteFlow(ctx) {
  ctx.session.subscriptionAction = "delete";
  ctx.session.step = SessionStep.ENTER_SUBSCRIPTION_NAME;
  await replyCard(ctx, "🗑️ Abonelik Sil", [
    "Sadece abonelik adini gonder.",
    "Ornek: Netflix"
  ]);
}

async function showHelp(ctx) {
  await replyCard(
    ctx,
    "✨ Komutlar",
    [
      bullet([
        "/gelir 1250",
        "/gelir 1250 USD freelance",
        "/gider 300",
        "/gider 480.75 TRY market",
        "/analiz gunluk",
        "/bakiye",
        "/sonislemler",
        "/abonelik ekle Netflix 229 TRY 12",
        "/abonelik duzenle Netflix 249 TRY 12",
        "/abonelik cikar Netflix"
      ])
    ],
    "Butonlari kullanman daha hizli olur.",
    mainMenu()
  );
}

bot.use((ctx, next) => {
  ensureSession(ctx);
  return next();
});

bot.use(async (ctx, next) => {
  if (!isAllowedUser(ctx)) {
    if (ctx.updateType === "message" || ctx.updateType === "callback_query") {
      await ctx.reply("⛔ Bu bot yalnizca yetkili kullanicilar icin acik.");
    }
    return;
  }
  return next();
});

bot.start(async (ctx) => {
  clearSession(ctx);
  await replyCard(
    ctx,
    "📌 OtukFinans",
    [
      "Kisisel finans kayitlarini Telegram uzerinden yonetebilirsin.",
      "Gelir, gider, abonelik ve analiz islemleri ana menuden erisilebilir.",
      `Varsayilan para birimi: ${config.defaultCurrency}`
    ],
    "Hazirsan ana menuden bir islem sec.",
    mainMenu()
  );
});

bot.command("yardim", showHelp);
bot.command("bakiye", showBalance);
bot.command("sonislemler", showRecentTransactions);

bot.command("gelir", async (ctx) => {
  const args = ctx.message.text.split(" ").slice(1);
  if (args.length) {
    const parsed = parseTransactionInput(args.join(" "), config.defaultCurrency);
    if (!parsed) {
      await replyCard(
        ctx,
        "Komut Formati",
        ["Ornek kullanim: /gelir 1250", "Ornek kullanim: /gelir 1250 TRY maas"],
        "",
        mainMenu()
      );
      return;
    }
    await saveTransaction(ctx, { type: TransactionType.INCOME, ...parsed });
    return;
  }
  await openIncomeFlow(ctx);
});

bot.command("gider", async (ctx) => {
  const args = ctx.message.text.split(" ").slice(1);
  if (args.length) {
    const parsed = parseTransactionInput(args.join(" "), config.defaultCurrency);
    if (!parsed) {
      await replyCard(
        ctx,
        "Komut Formati",
        ["Ornek kullanim: /gider 480.75", "Ornek kullanim: /gider 480.75 TRY market"],
        "",
        mainMenu()
      );
      return;
    }
    await saveTransaction(ctx, { type: TransactionType.EXPENSE, ...parsed });
    return;
  }
  await openExpenseFlow(ctx);
});

bot.command("analiz", async (ctx) => {
  const args = ctx.message.text.split(" ").slice(1);
  if (args[0] && Object.values(AnalysisPeriod).includes(args[0])) {
    await showAnalysis(ctx, args[0]);
    return;
  }
  await replyCard(ctx, "📊 Analiz Menusu", ["Bir zaman araligi sec."], "", analysisKeyboard());
});

bot.command("abonelik", async (ctx) => {
  const args = ctx.message.text.split(" ").slice(1);
  const action = args[0];

  if (action === "ekle" || action === "duzenle") {
    const name = args.slice(1, -3).join(" ");
    const amount = Number(args.at(-3)?.replace(",", "."));
    const currency = parseCurrency(args.at(-2));
    const day = Number(args.at(-1));

    if (!name || !Number.isFinite(amount) || !currency || !Number.isInteger(day) || day < 1 || day > 28) {
      await replyCard(
        ctx,
        "Komut Formati",
        [
          "/abonelik ekle Netflix 229 TRY 12",
          "/abonelik duzenle Netflix 249 TRY 12",
          "/abonelik cikar Netflix"
        ],
        "",
        mainMenu()
      );
      return;
    }

    if (action === "ekle") {
      await finance.addSubscription({ name, amount, currency, dayOfMonth: day });
      await replyCard(
        ctx,
        "✅ Abonelik Eklendi",
        [`${name} | ${money(amount, currency)} | Her ay ${day}. gun`],
        "",
        mainMenu()
      );
      return;
    }

    const updated = await finance.updateSubscription(name, { amount, currency, dayOfMonth: day });
    await replyCard(
      ctx,
      updated ? "✅ Abonelik Guncellendi" : "⚠️ Abonelik Bulunamadi",
      [
        updated
          ? `${name} | ${money(amount, currency)} | Her ay ${day}. gun`
          : "Duzenlemek icin once ayni adla kayit olustur."
      ],
      "",
      mainMenu()
    );
    return;
  }

  if (action === "cikar") {
    const name = args.slice(1).join(" ");
    const deleted = await finance.deleteSubscription(name);
    await replyCard(
      ctx,
      deleted ? "🗑️ Abonelik Silindi" : "⚠️ Abonelik Bulunamadi",
      [name || "Isim belirtilmedi."],
      deleted ? "Kayit listeden kaldirildi." : "Isim birebir eslesmeli.",
      mainMenu()
    );
    return;
  }

  await showSubscriptions(ctx);
});

bot.action(/^analysis:(.+)$/, async (ctx) => {
  await ctx.answerCbQuery();
  await showAnalysis(ctx, ctx.match[1]);
});

bot.action(/^subscription:(add|edit|delete)$/, async (ctx) => {
  await ctx.answerCbQuery();
  if (ctx.match[1] === "add") {
    await openSubscriptionAddFlow(ctx);
    return;
  }
  if (ctx.match[1] === "edit") {
    await openSubscriptionEditFlow(ctx);
    return;
  }
  await openSubscriptionDeleteFlow(ctx);
});

bot.hears("Gelir Ekle", openIncomeFlow);
bot.hears("Gider Ekle", openExpenseFlow);
bot.hears("Analiz Gor", async (ctx) =>
  replyCard(ctx, "📊 Analiz Menusu", ["Bir zaman araligi sec."], "", analysisKeyboard())
);
bot.hears("Bakiye", showBalance);
bot.hears("Son Islemler", showRecentTransactions);
bot.hears("Abonelikler", showSubscriptions);
bot.hears("Yardim", showHelp);

bot.on("text", async (ctx) => {
  const text = ctx.message.text.trim();

  if (ctx.session.step === SessionStep.ENTER_AMOUNT) {
    const parsed = parseTransactionInput(text, config.defaultCurrency);
    if (!parsed) {
      await replyCard(ctx, "⚠️ Gecersiz Giris", [
        "Lutfen once tutari yaz.",
        "Ornek: 820",
        `Ornek: 820 ${config.defaultCurrency}`,
        "Ornek: 820 USD freelance"
      ]);
      return;
    }
    await saveTransaction(ctx, {
      type: ctx.session.transactionType,
      ...parsed
    });
    clearSession(ctx);
    return;
  }

  if (ctx.session.step === SessionStep.ENTER_SUBSCRIPTION_NAME) {
    if (ctx.session.subscriptionAction === "delete") {
      const deleted = await finance.deleteSubscription(text);
      await replyCard(
        ctx,
        deleted ? "🗑️ Abonelik Silindi" : "⚠️ Abonelik Bulunamadi",
        [text],
        deleted ? "Kayit listeden kaldirildi." : "Isim birebir eslesmeli.",
        mainMenu()
      );
      clearSession(ctx);
      return;
    }

    const parsed = parseSubscriptionLine(text, config.defaultCurrency);
    if (!parsed) {
      await replyCard(ctx, "⚠️ Format Hatasi", [
        "Lutfen bilgileri tek satirda gonder.",
        "Format: Isim | Tutar | Para Birimi | Gun",
        "Ornek: Netflix | 229 | TRY | 12"
      ]);
      return;
    }

    if (ctx.session.subscriptionAction === "edit") {
      const updated = await finance.updateSubscription(parsed.name, parsed);
      await replyCard(
        ctx,
        updated ? "✅ Abonelik Guncellendi" : "⚠️ Abonelik Bulunamadi",
        [
          updated
            ? `${parsed.name} | ${money(parsed.amount, parsed.currency)} | Her ay ${parsed.dayOfMonth}. gun`
            : "Duzenlemek icin once ayni adla kayit olustur."
        ],
        "",
        mainMenu()
      );
      clearSession(ctx);
      return;
    }

    await finance.addSubscription(parsed);
    await replyCard(
      ctx,
      "✅ Abonelik Eklendi",
      [`${parsed.name} | ${money(parsed.amount, parsed.currency)} | Her ay ${parsed.dayOfMonth}. gun`],
      "",
      mainMenu()
    );
    clearSession(ctx);
    return;
  }

  await replyCard(ctx, "🤔 Bilinmeyen Islem", ["Ana menu butonlarini ya da desteklenen komutlari kullan."], "", mainMenu());
});

bot.catch(async (error, ctx) => {
  console.error("Bot hatasi:", error);
  await replyCard(
    ctx,
    "🚨 Bir Hata Olustu",
    ["Islem sirasinda beklenmeyen bir hata alindi."],
    "Konfigurasyon ve Google Sheets erisimini kontrol et.",
    mainMenu()
  );
});

await bot.launch();
console.log("OtukFinans bot baslatildi.");
