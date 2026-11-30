const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'bloomskin-christmas-test-'));
process.env.DATA_DIR=directory;process.env.SITE_SETTINGS_FILE=path.join(directory,'site.json');
after(()=>fs.rmSync(directory,{recursive:true,force:true}));
const {CHRISTMAS_END,TIME_ZONE,seasonStatus,expireChristmas}=require('./season');
const {sanitizeOperations}=require('./storeOperations');
const {readSettings,writeSettings}=require('./siteSettings');

test('Christmas is opt-in and ends exactly at midnight on December 26 in Chile',()=>{
  const config=sanitizeOperations();
  const boundary=Date.parse(CHRISTMAS_END);
  assert.equal(seasonStatus(config,boundary-1).christmas_active,false);
  config.christmas_enabled=true;
  assert.equal(seasonStatus(config,boundary-1).christmas_active,true);
  assert.equal(seasonStatus(config,boundary).christmas_active,false);
  assert.equal(seasonStatus(config,boundary+1).christmas_active,false);
  const parts=Object.fromEntries(new Intl.DateTimeFormat('es-CL',{timeZone:TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(CHRISTMAS_END)).map(p=>[p.type,p.value]));
  assert.deepEqual([parts.year,parts.month,parts.day,parts.hour,parts.minute],['2026','12','26','00','00']);
});

test('season configuration validates flags, dates and owner-written delivery notes',()=>{
  assert.throws(()=>sanitizeOperations({christmas_enabled:'true'}));
  assert.throws(()=>sanitizeOperations({christmas_ends_at:'2026-12-26'}));
  assert.throws(()=>sanitizeOperations({christmas_ends_at:'invalid'}));
  assert.equal(sanitizeOperations({christmas_delivery_note:'x'.repeat(500)}).christmas_delivery_note.length,240);
  assert.equal(sanitizeOperations({christmas_ends_at:'2026-12-26T00:00:00-03:00'}).christmas_ends_at,CHRISTMAS_END);
});

test('automatic expiration persists only the switch and preserves the complete original design',()=>{
  const before=readSettings();before.operations.christmas_enabled=true;
  before.home.hero.title='Portada original de prueba';before.about.founder_name='Dueña QA';
  writeSettings(before);
  assert.equal(expireChristmas(Date.parse(CHRISTMAS_END)-1),false);
  assert.equal(expireChristmas(Date.parse(CHRISTMAS_END)),true);
  const after=readSettings();
  assert.equal(after.operations.christmas_enabled,false);
  assert.deepEqual(after,{...before,operations:{...before.operations,christmas_enabled:false}});
  assert.equal(expireChristmas(Date.parse(CHRISTMAS_END)+1000),false);
  assert.equal(require('./adminFiles').revisions().length,1);
});
