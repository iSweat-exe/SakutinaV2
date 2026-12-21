export interface LeaseStore {
  /** Takes or renews the lease for `ttlMs`; `false` while another holder's lease has not expired. */
  acquire(name: string, holder: string, ttlMs: number): Promise<boolean>;
  release(name: string, holder: string): Promise<void>;
}

/** Without a database there is a single process: the lease is always free. */
export const freeLease: LeaseStore = { acquire: async () => true, release: async () => undefined };
