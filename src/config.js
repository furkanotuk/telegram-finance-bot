import dotenv from "dotenv";

dotenv.config();

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Eksik ortam degiskeni: ${name}`);
  }
  return value;
}

export const config = {
  telegramBotToken: requireEnv("TELEGRAM_BOT_TOKEN"),
  googleSheetsId: requireEnv("GOOGLE_SHEETS_ID"),
  googleServiceAccountFile: process.env.GOOGLE_SERVICE_ACCOUNT_FILE || "",
  googleServiceAccountJson: process.env.GOOGLE_SERVICE_ACCOUNT_JSON || "",
  defaultCurrency: process.env.DEFAULT_CURRENCY || "TRY",
  timezone: process.env.TIMEZONE || "Europe/Istanbul",
  allowedUserIds: requireEnv("ALLOWED_USER_IDS")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
};

if (!config.googleServiceAccountFile && !config.googleServiceAccountJson) {
  throw new Error(
    "Eksik ortam degiskeni: GOOGLE_SERVICE_ACCOUNT_FILE veya GOOGLE_SERVICE_ACCOUNT_JSON"
  );
}
