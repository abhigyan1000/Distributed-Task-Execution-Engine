function apiKeyAuth(req, res, next) {
  const headerKey = req.header('x-api-key');
  const queryKey = req.query.apiKey;
  const apiKey = headerKey || queryKey;

  if (!apiKey) {
    return res.status(401).json({ error: 'Missing API key' });
  }

  req.clientApiKey = apiKey;
  return next();
}

module.exports = apiKeyAuth;
