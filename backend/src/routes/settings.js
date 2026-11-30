const router = require('express').Router();
const { requireAdminAuth } = require('../middleware/auth');
const { readSettings, writeSettings, sanitizeHomeSettings, sanitizeSiteSettings } = require('../lib/siteSettings');

router.get('/site', (_req, res) => {
  const site = readSettings();
  res.set('Cache-Control', 'no-store');
  res.json({ ...site, season: require('../lib/season').seasonStatus(site.operations) });
});

router.get('/home', (_req, res) => {
  const settings = readSettings();
  res.json(settings.home);
});

router.put('/site', requireAdminAuth, (req, res) => {
  try {
    const current = readSettings();
    const input = req.body || {};
    if(input.operations !== undefined && (!input.operations || typeof input.operations !== 'object' || Array.isArray(input.operations))) {
      return res.status(400).json({error:'La configuración de la tienda debe ser un objeto válido.'});
    }
    const site = sanitizeSiteSettings({ ...input, operations:{ ...current.operations, ...(input.operations === undefined ? {} : input.operations) } });
    require('../lib/adminFiles').saveRevision(current, req.user.id);
    writeSettings(site);
    res.json({ ok: true, site });
  } catch (error) {
    if (error.code === 'INVALID_SITE_SETTINGS') return res.status(400).json({ error: error.message });
    console.error(error);
    res.status(500).json({ error: 'No se pudo guardar la configuracion del sitio' });
  }
});

router.put('/home', requireAdminAuth, (req, res) => {
  try {
    const settings = readSettings();
    settings.home = sanitizeHomeSettings(req.body || {});
    writeSettings(settings);
    res.json({ ok: true, home: settings.home });
  } catch (error) {
    if (error.code === 'INVALID_SITE_SETTINGS') return res.status(400).json({ error: error.message });
    console.error(error);
    res.status(500).json({ error: 'No se pudo guardar la configuracion del home' });
  }
});

module.exports = router;
