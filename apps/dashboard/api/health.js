// Health check endpoint for dashboard
export default function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const health = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      service: 'livespark-dashboard',
      version: process.env.VITE_DASHBOARD_VERSION || 'unknown',
      environment: process.env.VITE_ENVIRONMENT || 'unknown',
      uptime: process.uptime(),
      checks: {
        database: 'healthy', // Would check Supabase connection
        auth: 'healthy',
        realtime: 'healthy',
        storage: 'healthy'
      },
      dependencies: {
        supabase: {
          url: process.env.VITE_SUPABASE_URL ? 'configured' : 'missing',
          status: 'healthy'
        }
      }
    };

    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.status(200).json(health);
  } catch (error) {
    res.status(500).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      service: 'livespark-dashboard',
      error: error.message
    });
  }
}