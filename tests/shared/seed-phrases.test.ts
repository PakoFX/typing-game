import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";

test("el corpus inicial solo usa letras, dígitos, espacios y signos permitidos", async () => {
  const db = new Database(":memory:");
  try {
    for (const file of ["0001_phrases.sql", "0002_seed_phrases.sql"]) {
      db.exec(await Bun.file(new URL(`../../db/migrations/${file}`, import.meta.url)).text());
    }
    const rows = db.query<{ text: string }, []>("SELECT text FROM phrases").all();
    expect(rows.length).toBeGreaterThan(0);
    for (const { text } of rows) expect(text).not.toMatch(/[^\p{L}0-9 .,;:'"¿?¡!()\-]/u);
  } finally {
    db.close();
  }
});
