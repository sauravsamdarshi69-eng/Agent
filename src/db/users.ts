import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export type UserRole = 'admin' | 'manager' | 'kitchen_staff';

const INITIAL_ADMIN_EMAIL = 'sauravsamdarshi69@gmail.com';

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null,
) {
  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existing.length > 0) {
      const updated = await db
        .update(users)
        .set({
          email,
          displayName: displayName ?? existing[0].displayName,
        })
        .where(eq(users.uid, uid))
        .returning();
      return updated[0];
    }

    const [{ total }] = await db.select({ total: count() }).from(users);
    const assignedRole: UserRole =
      total === 0 || email.toLowerCase() === INITIAL_ADMIN_EMAIL.toLowerCase()
        ? 'admin'
        : 'manager';

    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? email.split('@')[0],
        role: assignedRole,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: displayName ?? undefined,
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Failed to sync user in database:', error);
    throw new Error('User profile synchronization failed.', { cause: error });
  }
}

export async function listUsers() {
  try {
    return await db.select().from(users);
  } catch (error) {
    console.error('Failed to fetch users:', error);
    throw new Error('Failed to load users.', { cause: error });
  }
}

export async function updateUserRole(userId: number, role: UserRole) {
  try {
    const result = await db
      .update(users)
      .set({ role })
      .where(eq(users.id, userId))
      .returning();
    return result[0];
  } catch (error) {
    console.error('Failed to update user role:', error);
    throw new Error('Failed to update user role.', { cause: error });
  }
}
