// middleware/attachAppUser.js
import { User } from '../models/index.js';

export async function attachAppUser(req, res, next) {
    try {
        const supabaseUser = req.user; // viene de requireAuth

        console.log(">>> attachAppUser: supabaseUser:", {
            id: supabaseUser?.id,
            email: supabaseUser?.email
        });

        if (!supabaseUser?.email || !supabaseUser?.id) {
            console.log(">>> attachAppUser: usuario inválido");
            return res.status(401).json({ message: 'No autenticado' });
        }

        // 🔍 DEBUG: mostrar qué se va a buscar en BD
        console.log(">>> BUSCANDO User con id:", supabaseUser.id);

        const [appUser, created] = await User.findOrCreate({
            where: { id: supabaseUser.id }, // 👈 TIENE QUE COINCIDIR CON TU MODELO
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

        console.log(">>> appUser encontrado/creado:", {
            id: appUser?.id,
            active: appUser?.active,
            created
        });

        // Si existe pero está desactivado → bloquear
        if (!appUser.active) {
            return res.status(403).json({
                message: 'Tu cuenta ha sido desactivada.',
                error: 'ACCOUNT_DISABLED',
                userId: appUser.id
            });
        }

        // Actualizar actividad del usuario
        appUser.last_activity_at = new Date();
        appUser.updated_at = new Date();
        await appUser.save();

        req.appUser = appUser;
        return next();

    } catch (err) {
        console.error(">>> ERROR en attachAppUser:", err);
        return next(err);
    }
}
