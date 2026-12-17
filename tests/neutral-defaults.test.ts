import { beforeAll, describe, expect, it } from "vitest";

beforeAll(async () => {
  const { ensureBootstrapOwner } = await import("../src/db/seed");
  await ensureBootstrapOwner();
});

async function createUser(name: string): Promise<number> {
  const { db } = await import("../src/db");
  const { users } = await import("../src/db/schema");
  const [user] = await db
    .insert(users)
    .values({ email: `${name}@example.test`, name, passwordHash: "x", role: "user" })
    .returning({ id: users.id });
  return user.id;
}

describe("defaults for new users", () => {
  it("start without monitoring topics and without regional categories", async () => {
    const { db } = await import("../src/db");
    const { interests, monitoringTopics } = await import("../src/db/schema");
    const { eq } = await import("drizzle-orm");
    const { seedUserDefaults } = await import("../src/db/seed");

    const userId = await createUser("neutral-new");
    await seedUserDefaults(userId);

    const topics = await db.select().from(monitoringTopics).where(eq(monitoringTopics.userId, userId));
    expect(topics).toHaveLength(0);

    const categories = await db.select().from(interests).where(eq(interests.userId, userId));
    const names = categories.map((c) => c.name);
    expect(names).toContain("Deutschland");
    expect(names.join(" ")).not.toMatch(/nordrhein|nrw/i);
  });

  it("the shared guest feed has no default monitoring topic", async () => {
    const { db } = await import("../src/db");
    const { monitoringTopics } = await import("../src/db/schema");
    const { eq } = await import("drizzle-orm");
    const { ensureBootstrapOwner } = await import("../src/db/seed");

    const ownerId = await ensureBootstrapOwner();
    const topics = await db.select().from(monitoringTopics).where(eq(monitoringTopics.userId, ownerId));
    expect(topics.filter((t) => t.isDefault)).toHaveLength(0);
  });
});

describe("migration of existing databases", () => {
  it("renames the NRW category and hides the old default topic from guests", async () => {
    const { db } = await import("../src/db");
    const { interests, monitoringTopics, sources } = await import("../src/db/schema");
    const { and, eq } = await import("drizzle-orm");
    const { ensureBootstrapOwner, seedSourcesIfEmpty } = await import("../src/db/seed");

    const ownerId = await ensureBootstrapOwner();
    await db.insert(interests).values({
      userId: ownerId,
      slug: "deutschland-nrw",
      name: "Deutschland & Nordrhein-Westfalen",
      description: "alt",
      priority: 8,
      sortOrder: 99,
      enabled: true,
    });
    await db.insert(monitoringTopics).values({
      userId: ownerId,
      slug: "ip-adressspeicherung-in-deutschland",
      title: "IP-Adressspeicherung in Deutschland",
      instructions: "alt",
      isDefault: true,
    });
    await db.update(sources).set({ categorySlug: "deutschland-nrw" }).where(eq(sources.name, "WDR Aktuell"));

    await seedSourcesIfEmpty();

    const legacy = await db
      .select()
      .from(interests)
      .where(and(eq(interests.userId, ownerId), eq(interests.slug, "deutschland-nrw")));
    expect(legacy).toHaveLength(0);

    const [topic] = await db
      .select()
      .from(monitoringTopics)
      .where(eq(monitoringTopics.slug, "ip-adressspeicherung-in-deutschland"));
    expect(topic.isDefault).toBe(false);

    const wdr = await db.select().from(sources).where(eq(sources.name, "WDR Aktuell"));
    expect(wdr[0].categorySlug).toBe("deutschland");
  });
});
