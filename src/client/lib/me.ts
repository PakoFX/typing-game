export interface Me {
  user: { id: string; username: string; role: string } | null;
  guest: boolean;
  guestId?: string;
  /** Qué formas de entrar tiene configuradas el servidor. */
  methods?: { google: boolean; email: boolean };
}
