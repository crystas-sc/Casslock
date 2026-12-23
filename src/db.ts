import Dexie, { type Table } from "dexie";
import type { StoredFile, VaultSetting } from "./types";

class CPassDDatabase extends Dexie {
  credentials!: Table<StoredFile, string>;
  files!: Table<StoredFile, string>;
  settings!: Table<VaultSetting, string>;

  constructor() {
    super("cpassd-vault");
    this.version(1).stores({ credentials: "id" });
    this.version(2).stores({ credentials: "id", files: "id", settings: "id" });
  }
}

export const db = new CPassDDatabase();
