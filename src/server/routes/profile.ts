import { requireAuth } from '../auth';
import type { AppContext, AppServer } from '../context';
import { jsonResponse, rateLimit, readJson } from '../http';
import { serializeUser, updateProfile, updateSettings } from '../repositories/users';
import { updateProfileSchema, updateSettingsSchema } from '../validation';

export async function handleProfileRoutes(
  req: Request,
  url: URL,
  ctx: AppContext,
  server: AppServer,
): Promise<Response | null> {
  if (req.method === 'PATCH' && url.pathname === '/api/profile') {
    const auth = requireAuth(req, ctx.db);
    rateLimit(req, server, 'profile-update', 60, 60 * 1000, auth.user.id);
    const input = await readJson(req, updateProfileSchema);
    const updated = updateProfile(ctx.db, auth.user.id, input);
    return jsonResponse({ user: serializeUser(updated) });
  }

  if (req.method === 'PATCH' && url.pathname === '/api/settings') {
    const auth = requireAuth(req, ctx.db);
    rateLimit(req, server, 'settings-update', 60, 60 * 1000, auth.user.id);
    const input = await readJson(req, updateSettingsSchema);
    const updated = updateSettings(ctx.db, auth.user.id, input);
    return jsonResponse({
      settings: {
        language: updated.language,
        soundEnabled: updated.sound_enabled === 1,
        musicEnabled: updated.music_enabled === 1,
        reducedMotion: updated.reduced_motion === 1,
        showOnline: updated.show_online === 1,
      },
    });
  }

  return null;
}
