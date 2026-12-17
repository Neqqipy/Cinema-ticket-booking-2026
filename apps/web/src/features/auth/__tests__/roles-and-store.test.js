import { describe, expect, it, vi } from 'vitest';
import { createAuthStore } from '@/features/auth/auth-store';
import { createDevSession } from '@/features/auth/dev-sessions';
import { AREA_ROLES, hasAnyRole, isKnownRole, ROLES, USER_ROLES } from '@/features/auth/roles';

describe('roles and authStore', () => {
  it('recognizes all four authenticated roles and rejects unknown values', () => {
    expect(USER_ROLES).toEqual(['customer', 'staff', 'manager', 'admin']);
    expect(isKnownRole(ROLES.CUSTOMER)).toBe(true);
    expect(isKnownRole(ROLES.ADMIN)).toBe(true);
    expect(isKnownRole('guest')).toBe(false);
    expect(isKnownRole('superadmin')).toBe(false);
  });

  it('evaluates role hierarchy per area correctly', () => {
    const customer = { id: '1', role: ROLES.CUSTOMER };
    const staff = { id: '2', role: ROLES.STAFF };
    const manager = { id: '3', role: ROLES.MANAGER };
    const admin = { id: '4', role: ROLES.ADMIN };

    expect(hasAnyRole(null, AREA_ROLES.ops)).toBe(false);
    expect(hasAnyRole(customer, AREA_ROLES.account)).toBe(true);
    expect(hasAnyRole(customer, AREA_ROLES.ops)).toBe(false);
    expect(hasAnyRole(staff, AREA_ROLES.staff)).toBe(true);
    expect(hasAnyRole(staff, AREA_ROLES.manager)).toBe(false);
    expect(hasAnyRole(manager, AREA_ROLES.staff)).toBe(true);
    expect(hasAnyRole(manager, AREA_ROLES.manager)).toBe(true);
    expect(hasAnyRole(manager, AREA_ROLES.admin)).toBe(false);
    expect(hasAnyRole(admin, AREA_ROLES.admin)).toBe(true);
    expect(hasAnyRole(admin, AREA_ROLES.staff)).toBe(true);
  });

  it('stores session in memory and notifies subscribers on changes', () => {
    const store = createAuthStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    expect(store.getSession()).toBeNull();
    expect(store.getUser()).toBeNull();
    expect(store.getAccessToken()).toBeNull();

    store.setSession({
      accessToken: 'token-123',
      user: { id: 'u-1', role: ROLES.STAFF, fullName: 'Nhân viên A' },
    });

    expect(store.getUser()?.role).toBe(ROLES.STAFF);
    expect(store.getAccessToken()).toBe('token-123');
    expect(listener).toHaveBeenCalledTimes(1);

    store.clearSession();
    expect(store.getSession()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);

    // Calling clearSession when already null does not notify redundantly
    store.clearSession();
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    store.setSession(createDevSession(ROLES.CUSTOMER));
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('throws TypeError when setting an invalid session shape', () => {
    const store = createAuthStore();
    expect(() => store.setSession({ user: { id: 'u-1', role: 'unknown' } })).toThrow(TypeError);
    expect(() => store.setSession({ user: { role: ROLES.ADMIN } })).toThrow(TypeError);
  });

  it('builds dev sessions with cinemaId only for cinema-scoped roles', () => {
    expect(createDevSession(ROLES.STAFF).user.cinemaId).toBeTruthy();
    expect(createDevSession(ROLES.MANAGER).user.cinemaId).toBeTruthy();
    expect(createDevSession(ROLES.CUSTOMER).user.cinemaId).toBeNull();
    expect(createDevSession(ROLES.ADMIN).user.cinemaId).toBeNull();
    expect(() => createDevSession('invalid')).toThrow(TypeError);
  });
});
