import { eq, sql } from 'drizzle-orm';
import { one } from './_util';
import { type Executor } from '../client';
import { users } from '../schema';

export type UserRow = typeof users.$inferSelect;
export type UserRole = UserRow['role'];

export function usersRepository(db: Executor) {
  return {
    async findById(id: string): Promise<UserRow | undefined> {
      return db.query.users.findFirst({ where: eq(users.id, id) });
    },
    async findByEmail(email: string): Promise<UserRow | undefined> {
      // Case-insensitive: Better Auth stores emails lower-case, older or seeded rows may not be.
      return db.query.users.findFirst({
        where: sql`lower(${users.email}) = ${email.toLowerCase()}`,
      });
    },
    /** A user without a password (no credential account); email stored lower-case. */
    async create(data: { email: string; name: string; role: UserRole }): Promise<UserRow> {
      return one(
        await db
          .insert(users)
          .values({ email: data.email.toLowerCase(), name: data.name, role: data.role })
          .returning(),
      );
    },
    async setPhone(id: string, phone: string): Promise<void> {
      await db.update(users).set({ phone }).where(eq(users.id, id));
    },
    async setRole(id: string, role: UserRole): Promise<UserRow | undefined> {
      const [row] = await db.update(users).set({ role }).where(eq(users.id, id)).returning();
      return row;
    },
  };
}
