import { supabase } from '../config/supabase.js';

export async function requireAuth(req, res, next) {
    try {
        const authHeader = req.headers.authorization || '';
        const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

        if (!token) {
            return res.status(401).json({ message: 'No autenticado' });
        }
        console.log(">>> TOKEN RECIBIDO:", token);

        const { data, error } = await supabase.auth.getUser(token);
        
        console.log(">>> supabase.getUser() DATA:", data);
        console.log(">>> supabase.getUser() ERROR:", error);        
        if (error || !data?.user) {
            return res.status(401).json({ message: 'Token inválido' });
        }

        req.user = data.user;
        return next();
    } catch (err) {
        return next(err);
    }
}


