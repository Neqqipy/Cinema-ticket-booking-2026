import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAuthSession } from '@/features/auth/auth-session';
import { authStore, createAuthStore } from '@/features/auth/auth-store';
import { apiRequest, setAccessTokenRenewer } from '@/lib/api-client';

const USER = { id: 'u-1', role: 'customer', fullName: 'An' };

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const sessionResponse = (accessToken, user = USER) => json(200, { data: { accessToken, expiresIn: 900, user } });
const errorResponse = (status, code) => json(status, { error: { code, message: code } });

describe('auth session', () => {
  let fetchMock;

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    setAccessTokenRenewer(null);
    authStore.clearSession();
  });

  it('shares one refresh request between concurrent callers and never stores the token', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    fetchMock.mockImplementation(async () => sessionResponse('t1'));
    const store = createAuthStore();
    const session = getAuthSession(store);

    expect(await Promise.all([session.refresh(), session.refresh()])).toEqual([true, true]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST', credentials: 'include' });
    expect(store.getAccessToken()).toBe('t1');
    expect(JSON.stringify(setItem.mock.calls)).not.toMatch(/t1|u-1/);
    expect(localStorage).toHaveLength(0);
    setItem.mockRestore();
  });

  it('waits for a refresh abandoned by the previous page before sending the cookie again', async () => {
    localStorage.setItem('cinevn-auth-pending-since', String(Date.now() - 500));
    fetchMock.mockImplementation(async () => sessionResponse('t1'));
    const refreshing = getAuthSession(createAuthStore()).refresh();

    await vi.advanceTimersByTimeAsync(1_400);
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(await refreshing).toBe(true);
    expect(fetchMock.mock.calls[0][1].keepalive).toBe(true);
  });

  it('refreshes ahead of expiry', async () => {
    fetchMock.mockImplementationOnce(async () => sessionResponse('t1'));
    fetchMock.mockImplementationOnce(async () => sessionResponse('t2'));
    const store = createAuthStore();
    await getAuthSession(store).login({ email: 'a@b.vn', password: 'x' });

    await vi.advanceTimersByTimeAsync(839_000);
    expect(store.getAccessToken()).toBe('t1');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(store.getAccessToken()).toBe('t2');
  });

  it('ends the session on 401 but keeps it on 429 and network errors', async () => {
    const store = createAuthStore({ user: USER, accessToken: 't1' });
    const session = getAuthSession(store);

    fetchMock.mockImplementationOnce(async () => errorResponse(429, 'REFRESH_RATE_LIMITED'));
    await expect(session.refresh()).rejects.toMatchObject({ status: 429 });
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    await expect(session.refresh()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(store.getUser()).not.toBeNull();

    fetchMock.mockImplementationOnce(async () => errorResponse(401, 'REFRESH_TOKEN_INVALID'));
    expect(await session.refresh()).toBe(false);
    expect(store.getUser()).toBeNull();
  });

  it('runs login only after a pending refresh so the two never race on the cookie', async () => {
    let finishRefresh;
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => (finishRefresh = resolve)));
    fetchMock.mockImplementationOnce(async () => sessionResponse('from-login'));
    const store = createAuthStore();
    const session = getAuthSession(store);

    const refreshing = session.refresh();
    const loggingIn = session.login({ email: 'a@b.vn', password: 'x' });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    finishRefresh(errorResponse(401, 'REFRESH_TOKEN_INVALID'));
    expect(await refreshing).toBe(false);
    await loggingIn;
    expect(store.getAccessToken()).toBe('from-login');
  });

  describe('apiRequest renewal', () => {
    beforeEach(() => {
      authStore.setSession({ user: USER, accessToken: 'old' });
      setAccessTokenRenewer(getAuthSession(authStore).renewAccessToken);
    });

    function serve({ refreshedUser = USER, rejectAlways = false } = {}) {
      fetchMock.mockImplementation(async (url, init) => {
        if (url.endsWith('/auth/refresh')) return sessionResponse('new', refreshedUser);
        const token = init.headers.get('Authorization');
        return token === 'Bearer old' || rejectAlways
          ? errorResponse(401, 'ACCESS_TOKEN_EXPIRED')
          : json(200, { data: token });
      });
    }
    const countCalls = (path) => fetchMock.mock.calls.filter(([url]) => url.endsWith(path)).length;

    it('renews once for parallel requests and retries each with the new token', async () => {
      serve();
      const results = await Promise.all([apiRequest('/a'), apiRequest('/b')]);
      expect(results).toEqual([{ data: 'Bearer new' }, { data: 'Bearer new' }]);
      expect(countCalls('/auth/refresh')).toBe(1);
    });

    it('retries at most once', async () => {
      serve({ rejectAlways: true });
      await expect(apiRequest('/a')).rejects.toMatchObject({ code: 'ACCESS_TOKEN_EXPIRED' });
      expect(countCalls('/a')).toBe(2);
    });

    it('does not replay the request as another account', async () => {
      serve({ refreshedUser: { ...USER, id: 'u-2' } });
      await expect(apiRequest('/a', { method: 'POST', body: {} })).rejects.toMatchObject({ status: 401 });
      expect(countCalls('/a')).toBe(1);
    });
  });
});
