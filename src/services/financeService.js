import { AnalysisPeriod, TransactionType } from "../constants.js";

function parseDate(value) {
  return new Date(value);
}

function parseNumber(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  const normalized = String(value ?? "")
    .trim()
    .replace(/\s+/g, "")
    .replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

function sameMonth(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

function normalizeRecord(record) {
  return {
    ...record,
    amount: parseNumber(record.amount),
    day_of_month:
      record.day_of_month === undefined || record.day_of_month === ""
        ? undefined
        : parseNumber(record.day_of_month)
  };
}

function isValidDate(date) {
  return date instanceof Date && !Number.isNaN(date.getTime());
}

export class FinanceService {
  constructor({ repository, timezone }) {
    this.repository = repository;
    this.timezone = timezone;
  }

  now() {
    return new Date();
  }

  async addTransaction({ userId, username, type, amount, currency, note }) {
    const createdAt = this.now().toISOString();
    await this.repository.appendRow("Transactions", [
      createdAt,
      String(userId),
      username || "unknown",
      type,
      amount,
      currency,
      note
    ]);
    return { createdAt, userId, username, type, amount, currency, note };
  }

  async addSubscription({ name, amount, currency, dayOfMonth }) {
    const createdAt = this.now().toISOString();
    await this.repository.appendRow("Subscriptions", [
      createdAt,
      name,
      amount,
      currency,
      dayOfMonth
    ]);
    return { createdAt, name, amount, currency, dayOfMonth };
  }

  async listTransactions() {
    const rows = await this.repository.readRows("Transactions");
    return rows.map(normalizeRecord);
  }

  async listSubscriptions() {
    const rows = await this.repository.readRows("Subscriptions");
    return rows.map(normalizeRecord);
  }

  async recentTransactions(limit = 5) {
    const rows = await this.listTransactions();
    return rows.sort((a, b) => parseDate(b.created_at) - parseDate(a.created_at)).slice(0, limit);
  }

  async getBalanceSummary() {
    const rows = await this.listTransactions();
    const totals = {};
    for (const row of rows) {
      totals[row.currency] ||= { income: 0, expense: 0 };
      if (row.type === TransactionType.INCOME) {
        totals[row.currency].income += row.amount;
      } else {
        totals[row.currency].expense += row.amount;
      }
    }
    return totals;
  }

  async analyze(period) {
    const rows = await this.listTransactions();
    const now = this.now();
    const filtered = rows.filter((row) => this.matchesPeriod(parseDate(row.created_at), now, period));
    const totals = {};

    for (const row of filtered) {
      totals[row.currency] ||= { income: 0, expense: 0, net: 0 };
      if (row.type === TransactionType.INCOME) {
        totals[row.currency].income += row.amount;
      } else {
        totals[row.currency].expense += row.amount;
      }
      totals[row.currency].net = totals[row.currency].income - totals[row.currency].expense;
    }

    return totals;
  }

  matchesPeriod(createdAt, now, period) {
    if (period === AnalysisPeriod.ALL) return true;

    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (period === AnalysisPeriod.DAILY) {
      return createdAt >= startOfToday;
    }

    if (period === AnalysisPeriod.WEEKLY) {
      const weekStart = new Date(startOfToday);
      weekStart.setDate(startOfToday.getDate() - ((startOfToday.getDay() + 6) % 7));
      return createdAt >= weekStart;
    }

    if (period === AnalysisPeriod.MONTHLY) {
      return sameMonth(createdAt, now);
    }

    return false;
  }

  async deleteSubscription(name) {
    const rows = await this.listSubscriptions();
    const filtered = rows.filter((row) => String(row.name || "").toLowerCase() !== name.toLowerCase());
    if (filtered.length === rows.length) return false;
    await this.repository.replaceRows(
      "Subscriptions",
      filtered.map((row) => ({
        created_at: row.created_at,
        name: row.name,
        amount: row.amount,
        currency: row.currency,
        day_of_month: row.day_of_month
      }))
    );
    return true;
  }

  async updateSubscription(name, { amount, currency, dayOfMonth }) {
    const rows = await this.listSubscriptions();
    let updated = false;
    const mapped = rows.map((row) => {
      if (String(row.name || "").toLowerCase() !== name.toLowerCase()) {
        return row;
      }
      updated = true;
      return {
        ...row,
        amount,
        currency,
        day_of_month: dayOfMonth
      };
    });

    if (!updated) return false;

    await this.repository.replaceRows(
      "Subscriptions",
      mapped.map((row) => ({
        created_at: row.created_at,
        name: row.name,
        amount: row.amount,
        currency: row.currency,
        day_of_month: row.day_of_month
      }))
    );
    return true;
  }

  async upcomingSubscriptions(withinDays = 7) {
    const rows = await this.listSubscriptions();
    const today = this.now();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());

    return rows
      .map((row) => {
        const day = Number(row.day_of_month);
        if (!Number.isInteger(day) || day < 1 || day > 28 || !row.name || !row.currency) {
          return null;
        }

        const due = new Date(start.getFullYear(), start.getMonth(), day);
        if (due < start) {
          due.setMonth(due.getMonth() + 1);
        }
        if (!isValidDate(due)) {
          return null;
        }
        return {
          ...row,
          next_due: due.toISOString().slice(0, 10),
          dueDiff: Math.round((due - start) / (1000 * 60 * 60 * 24))
        };
      })
      .filter(Boolean)
      .filter((row) => row.dueDiff <= withinDays)
      .sort((a, b) => a.dueDiff - b.dueDiff);
  }
}
