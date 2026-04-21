/**
 * src/middleware/errorHandler.js
 * Global Express error-handling middleware.
 */

'use strict';

const errorHandler = (err, req, res, _next) => {
  const statusCode = err.statusCode || 500;
  const isDev      = process.env.NODE_ENV === 'development';

  console.error(`[ERROR] ${req.method} ${req.path} →`, err.message);
  if (isDev) console.error(err.stack);

  res.status(statusCode).json({
    success: false,
    error  : err.message || 'Internal server error.',
    ...(isDev && { stack: err.stack }),
  });
};

module.exports = errorHandler;
