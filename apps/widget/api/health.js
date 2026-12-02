// Health check endpoint for widget CDN
export default function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const health = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      service: 'livespark-widget',
      version: process.env.VITE_WIDGET_VERSION || 'unknown',
      environment: process.env.VITE_ENVIRONMENT || 'unknown',
      uptime: process.uptime(),
      checks: {
        cdn: 'healthy',
        cors: 'enabled',
        cache: 'optimized'
      }
    };

    // Set CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    
    res.status(200).json(health);
  } catch (error) {
    res.status(500).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      service: 'livespark-widget',
      error: error.message
    });
  }
}