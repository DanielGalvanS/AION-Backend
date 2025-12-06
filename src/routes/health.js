import express from 'express';
import { supabase } from '../config/supabase.js';

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    // Probar conexión a Supabase
    const { error } = await supabase.from('logs').select('count');
    
    res.json({
      status: 'ok',
      message: 'Backend running',
      environment: process.env.NODE_ENV,
      database: error ? 'disconnected' : 'connected',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: error.message
    });
  }
});

export default router;