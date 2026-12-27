const router=require('express').Router();
const {rateLimit}=require('express-rate-limit');
const {requireAdminAuth}=require('../middleware/auth');
const newsletter=require('../lib/newsletter');
const content=require('../lib/newsletterContent');
const wrap=handler=>async(req,res)=>{try{await handler(req,res);}catch(error){
  if(error.status&&error.status<500)return res.status(error.status).json({error:error.message});
  console.error('Newsletter:',error.code||error.name);res.status(503).json({error:'No pudimos completar la operación. Intenta nuevamente.'});
}};
router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
function pageHeaders(res){res.set('Referrer-Policy','no-referrer');res.set('X-Frame-Options','DENY');res.set('Content-Security-Policy',"default-src 'none'; img-src 'self' https://bloomskin.cl https://www.bloomskin.cl; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");}
router.get('/unsubscribe',(req,res)=>{
  pageHeaders(res);const token=String(req.query.token||'');
  res.type('html').send(content.subscriptionPage({token,state:/^[a-f0-9]{64}$/.test(token)?'confirm':'invalid'}));
});
router.post('/unsubscribe',wrap(async(req,res)=>{
  const token=String(req.body?.token||req.query.token||'');
  await newsletter.unsubscribe(token);
  if(req.is('application/x-www-form-urlencoded')&&req.body?.['List-Unsubscribe']!=='One-Click'){
    pageHeaders(res);return res.type('html').send(content.subscriptionPage({token,state:'done'}));
  }
  res.json({ok:true});
}));
router.use(requireAdminAuth);
router.get('/state',wrap(async(_req,res)=>res.json(await newsletter.state())));
router.get('/campaigns',wrap(async(_req,res)=>res.json(await newsletter.list())));
router.post('/campaigns',wrap(async(req,res)=>res.status(201).json(await newsletter.createCampaign(req.body||{},req.user.id))));
router.put('/campaigns/:id',wrap(async(req,res)=>res.json(await newsletter.updateCampaign(req.params.id,req.body||{}))));
router.post('/campaigns/:id/schedule',wrap(async(req,res)=>res.json(await newsletter.scheduleCampaign(req.params.id,req.body||{},req.user.id))));
router.post('/campaigns/:id/cancel',wrap(async(req,res)=>res.json(await newsletter.cancelCampaign(req.params.id,req.body||{}))));
router.post('/campaigns/:id/retry',wrap(async(req,res)=>res.json(await newsletter.retryCampaign(req.params.id,req.body||{}))));
router.get('/campaigns/:id/deliveries',wrap(async(req,res)=>res.json(await newsletter.deliveries(req.params.id))));
router.put('/welcome',wrap(async(req,res)=>res.json(await newsletter.saveWelcome(req.body||{},req.user.id))));
router.post('/preview',wrap(async(req,res)=>{
  const rendered=content.renderNewsletter(content.sanitizeContent(req.body?.content),{preview:true,browserPreview:true});
  res.json({html:rendered.html,text:rendered.text});
}));
router.post('/test',rateLimit({windowMs:60*60*1000,limit:10,standardHeaders:'draft-7',legacyHeaders:false,
  message:{error:'Alcanzaste el límite de pruebas. Espera antes de enviar otra.'}}),wrap(async(req,res)=>res.json(await newsletter.testMail(req.body||{}))));
router.post('/enviar',(_req,res)=>res.status(410).json({error:'Actualiza el panel y guarda la campaña antes de aprobar su envío.'}));
module.exports=router;
