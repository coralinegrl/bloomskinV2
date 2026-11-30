const CHRISTMAS_END = '2026-12-26T03:00:00.000Z';
const TIME_ZONE = 'America/Santiago';

function seasonStatus(operations, now = Date.now()) {
  const endsAt = operations.christmas_ends_at || CHRISTMAS_END;
  return {
    server_now: new Date(now).toISOString(),
    christmas_active: operations.christmas_enabled === true && now < Date.parse(endsAt),
    christmas_ends_at: endsAt,
    time_zone: TIME_ZONE,
  };
}

function expireChristmas(now = Date.now()) {
  const { readSettings, writeSettings } = require('./siteSettings');
  const settings = readSettings();
  if (!settings.operations.christmas_enabled || now < Date.parse(settings.operations.christmas_ends_at)) return false;
  require('./adminFiles').saveRevision(settings, null);
  settings.operations.christmas_enabled = false;
  writeSettings(settings);
  return true;
}

module.exports = { CHRISTMAS_END, TIME_ZONE, seasonStatus, expireChristmas };
