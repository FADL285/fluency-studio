import { getDb, schema } from "@/lib/db";

/**
 * Adds a learner to the Local Demo Mode database (tests run without DATABASE_URL), so rows
 * that reference the user pass their foreign keys. Returns the id.
 */
export async function addDemoUser(id: string): Promise<string> {
  await getDb()
    .insert(schema.users)
    .values({ id, name: id, email: `${id}@test.invalid` })
    .onConflictDoNothing();
  return id;
}
