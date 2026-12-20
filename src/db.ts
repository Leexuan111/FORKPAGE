import Dexie from "dexie";
import type { Book } from "./types";

/** 一次模型调用的 token 用量（由各协议响应的 usage 字段归一化） */
export type UsageRecord = {
  id?: number;
  ts: number;
  /** 关联书籍；测试连接等无书场景留空 */
  bookId?: string;
  kind: "turn" | "prepare" | "create" | "test";
  model: string;
  prompt: number;
  completion: number;
  total: number;
};

class ForkpageDB extends Dexie {
  books!: Dexie.Table<Book, string>;
  usage!: Dexie.Table<UsageRecord, number>;

  constructor() {
    super("forkpage");
    this.version(1).stores({ books: "id, updated" });
    this.version(2).stores({
      books: "id, updated",
      usage: "++id, ts, bookId, kind",
    });
  }
}

export const db = new ForkpageDB();
export const table = db.table<Book, string>("books");
export const usageTable = db.table<UsageRecord, number>("usage");
