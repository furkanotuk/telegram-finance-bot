import { google } from "googleapis";

const HEADERS = {
  Transactions: ["created_at", "user_id", "username", "type", "amount", "currency", "note"],
  Subscriptions: ["created_at", "name", "amount", "currency", "day_of_month"]
};

export class GoogleSheetsRepository {
  constructor({ sheetsId, serviceAccountFile, serviceAccountJson }) {
    this.sheetsId = sheetsId;
    this.serviceAccountFile = serviceAccountFile;
    this.serviceAccountJson = serviceAccountJson;
    this.sheets = null;
  }

  async init() {
    const authConfig = {
      scopes: [
        "https://www.googleapis.com/auth/spreadsheets",
        "https://www.googleapis.com/auth/drive"
      ]
    };

    if (this.serviceAccountJson) {
      authConfig.credentials = JSON.parse(this.serviceAccountJson);
    } else {
      authConfig.keyFile = this.serviceAccountFile;
    }

    const auth = new google.auth.GoogleAuth(authConfig);
    const client = await auth.getClient();
    this.sheets = google.sheets({ version: "v4", auth: client });
    await this.ensureSheet("Transactions");
    await this.ensureSheet("Subscriptions");
  }

  async ensureSheet(title) {
    const meta = await this.sheets.spreadsheets.get({ spreadsheetId: this.sheetsId });
    const existing = meta.data.sheets?.find((sheet) => sheet.properties?.title === title);

    if (!existing) {
      await this.sheets.spreadsheets.batchUpdate({
        spreadsheetId: this.sheetsId,
        requestBody: {
          requests: [{ addSheet: { properties: { title } } }]
        }
      });
    }

    const range = `${title}!A1:G1`;
    const response = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.sheetsId,
      range
    });
    const current = response.data.values?.[0] || [];
    const expected = HEADERS[title];
    if (JSON.stringify(current) !== JSON.stringify(expected)) {
      await this.sheets.spreadsheets.values.update({
        spreadsheetId: this.sheetsId,
        range: `${title}!A1:${String.fromCharCode(64 + expected.length)}1`,
        valueInputOption: "RAW",
        requestBody: { values: [expected] }
      });
    }
  }

  async appendRow(sheet, row) {
    await this.sheets.spreadsheets.values.append({
      spreadsheetId: this.sheetsId,
      range: `${sheet}!A1`,
      valueInputOption: "RAW",
      requestBody: { values: [row] }
    });
  }

  async readRows(sheet) {
    const response = await this.sheets.spreadsheets.values.get({
      spreadsheetId: this.sheetsId,
      range: `${sheet}!A:Z`,
      valueRenderOption: "UNFORMATTED_VALUE"
    });
    const values = response.data.values || [];
    if (values.length <= 1) {
      return [];
    }
    const [headers, ...rows] = values;
    return rows
      .filter((row) => row.some((cell) => cell !== ""))
      .map((row) =>
        headers.reduce((acc, header, index) => {
          acc[header] = row[index] ?? "";
          return acc;
        }, {})
      );
  }

  async replaceRows(sheet, objects) {
    const headers = HEADERS[sheet];
    const values = [headers];
    for (const item of objects) {
      values.push(headers.map((header) => item[header] ?? ""));
    }
    await this.sheets.spreadsheets.values.clear({
      spreadsheetId: this.sheetsId,
      range: `${sheet}!A:Z`
    });
    await this.sheets.spreadsheets.values.update({
      spreadsheetId: this.sheetsId,
      range: `${sheet}!A1`,
      valueInputOption: "RAW",
      requestBody: { values }
    });
  }
}
