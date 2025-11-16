import { User } from '../models/index.js';

export async function attachAppUser(req, res, next) {
    try {
        const supabaseUser = req.user; // viene de requireAuth
        if (!supabaseUser?.email || !supabaseUser?.id) {
            return res.status(401).json({ message: 'No autenticado' });
        }

        const [appUser] = await User.findOrCreate({
            where: { id: supabaseUser.id },
            defaults: {
                id: supabaseUser.id,
                display_name: supabaseUser.user_metadata?.full_name || supabaseUser.email,
                avatar_url: supabaseUser.user_metadata?.avatar_url || null,
                role: 'user',
                active: true,
                created_at: new Date(),
                updated_at: new Date(),
                last_activity_at: new Date(),
            },
        });

        // Validar que el usuario esté activo
        if (!appUser.active) {
            return res.status(403).json({
                message: 'Tu cuenta ha sido desactivada. Contacta al administrador para más información.',
                error: 'ACCOUNT_DISABLED',
                userId: appUser.id
            });
        }

        appUser.last_activity_at = new Date();
        appUser.updated_at = new Date();
        await appUser.save();

        req.appUser = appUser;
        return next();
    } catch (err) {
        return next(err);
    }
}


