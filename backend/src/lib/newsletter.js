const crypto=require('node:crypto');
const {getPool,sql}=require('../config/db');
const mail=require('./mail');
const content=require('./newsletterContent');
const isEmail=require('validator').isEmail;
function problem(message,status=400){const error=new Error(message);error.status=status;error.code='NEWSLETTER_ERROR';throw error;}
function email(value){const normalized=String(value||'').trim().toLowerCase();if(normalized.length>150||!isEmail(normalized,{allow_utf8_local_part:false}))problem('Ingresa un correo válido.');return normalized;}
function id(value){const n=Number(value);if(!Number.isSafeInteger(n)||n<1||n>2147483647)problem('Identificador inválido.');return n;}
function revision(value){if(!Number.isInteger(value)||value<0)problem('Actualiza el panel antes de continuar.',409);return value;}
function query(source,text,values={}){
  const request=source instanceof sql.Transaction?new sql.Request(source):source.request();
  for(const [key,value]of Object.entries(values))request.input(key,value instanceof Date?sql.DateTime2:typeof value==='boolean'?sql.Bit:typeof value==='number'?sql.Int:sql.NVarChar(sql.MAX),value);
  return request.query(text);
}
async function atomic(pool,callback){const tx=new sql.Transaction(pool);await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);try{const result=await callback(tx);await tx.commit();return result;}catch(error){try{await tx.rollback();}catch{}throw error;}}
async function ensureNewsletterSchema(pool){
  await pool.request().batch(`
    IF OBJECT_ID('dbo.newsletter_config','U') IS NULL CREATE TABLE dbo.newsletter_config (
      id INT PRIMARY KEY, welcome_enabled BIT NOT NULL DEFAULT 0, content_json NVARCHAR(MAX) NOT NULL,
      revision INT NOT NULL DEFAULT 0, updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(), updated_by INT NULL);
    IF OBJECT_ID('dbo.newsletter_campaigns','U') IS NULL CREATE TABLE dbo.newsletter_campaigns (
      id INT IDENTITY PRIMARY KEY, request_id UNIQUEIDENTIFIER NOT NULL UNIQUE, content_json NVARCHAR(MAX) NOT NULL,
      status NVARCHAR(30) NOT NULL DEFAULT 'draft', scheduled_at DATETIME2 NULL, revision INT NOT NULL DEFAULT 1,
      created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(), updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
      created_by INT NULL, approved_by INT NULL, approved_at DATETIME2 NULL);
    IF OBJECT_ID('dbo.newsletter_deliveries','U') IS NULL CREATE TABLE dbo.newsletter_deliveries (
      id INT IDENTITY PRIMARY KEY, campaign_id INT NULL REFERENCES dbo.newsletter_campaigns(id),
      subscriber_id INT NOT NULL REFERENCES dbo.suscriptores(id), email NVARCHAR(150) NOT NULL, kind NVARCHAR(20) NOT NULL,
      content_json NVARCHAR(MAX) NULL, status NVARCHAR(20) NOT NULL DEFAULT 'pending', attempts INT NOT NULL DEFAULT 0,
      due_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(), claimed_at DATETIME2 NULL, claim_key UNIQUEIDENTIFIER NULL,
      message_key UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID(), unsubscribe_token VARCHAR(64) NOT NULL UNIQUE,
      error_code NVARCHAR(100) NULL, sent_at DATETIME2 NULL, created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME());
    IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('newsletter_deliveries') AND name='UX_newsletter_recipient')
      CREATE UNIQUE INDEX UX_newsletter_recipient ON dbo.newsletter_deliveries(campaign_id,subscriber_id) WHERE campaign_id IS NOT NULL;
    IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('newsletter_deliveries') AND name='UX_newsletter_welcome')
      CREATE UNIQUE INDEX UX_newsletter_welcome ON dbo.newsletter_deliveries(subscriber_id) WHERE kind='welcome';
    IF NOT EXISTS(SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID('newsletter_deliveries') AND name='IX_newsletter_pending')
      CREATE INDEX IX_newsletter_pending ON dbo.newsletter_deliveries(status,due_at,id);
  `);
  await query(pool,`IF NOT EXISTS(SELECT 1 FROM newsletter_config WHERE id=1)
    INSERT INTO newsletter_config(id,welcome_enabled,content_json) VALUES(1,0,@content)`,{content:JSON.stringify(content.defaultWelcome)});
}
function parseCampaign(row){if(!row)return null;const {content_json,...other}=row;return {...other,content:JSON.parse(content_json)};}
const campaignSelect=`SELECT c.*,COALESCE(d.total,0) total,COALESCE(d.sent,0) sent,COALESCE(d.failed,0) failed,
  COALESCE(d.uncertain,0) uncertain,COALESCE(d.pending,0) pending,COALESCE(d.cancelled,0) cancelled
  FROM newsletter_campaigns c OUTER APPLY(SELECT COUNT(*) total,
    SUM(CASE WHEN status='sent' THEN 1 ELSE 0 END) sent,SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) failed,
    SUM(CASE WHEN status='uncertain' THEN 1 ELSE 0 END) uncertain,SUM(CASE WHEN status IN('pending','sending') THEN 1 ELSE 0 END) pending,
    SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END) cancelled FROM newsletter_deliveries WHERE campaign_id=c.id) d`;
async function campaign(pool,campaignId){const row=(await query(pool,campaignSelect+' WHERE c.id=@id',{id:id(campaignId)})).recordset[0];if(!row)problem('No encontramos esa campaña.',404);return parseCampaign(row);}
async function state(){const pool=await getPool();const row=(await query(pool,'SELECT * FROM newsletter_config WHERE id=1')).recordset[0];return {
  welcome:{enabled:Boolean(row.welcome_enabled),content:JSON.parse(row.content_json),revision:row.revision,
    stats:(await query(pool,`SELECT COUNT(*) total,COALESCE(SUM(CASE WHEN status='sent' THEN 1 ELSE 0 END),0) sent,
      COALESCE(SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END),0) pending,COALESCE(SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END),0) failed,
      COALESCE(SUM(CASE WHEN status='uncertain' THEN 1 ELSE 0 END),0) uncertain FROM newsletter_deliveries WHERE kind='welcome'`)).recordset[0],
    recent:(await query(pool,"SELECT TOP 10 email,status,error_code,sent_at,created_at FROM newsletter_deliveries WHERE kind='welcome' ORDER BY id DESC")).recordset},
  smtp_configured:Boolean(mail.createMailer()),active_subscribers:(await query(pool,'SELECT COUNT(*) total FROM suscriptores WHERE activo=1')).recordset[0].total,
  timezone:'America/Santiago',server_now:new Date().toISOString(),batch_size:10,
};}
async function list(){const pool=await getPool();return {campaigns:(await query(pool,campaignSelect+' ORDER BY c.created_at DESC OFFSET 0 ROWS FETCH NEXT 50 ROWS ONLY')).recordset.map(parseCampaign)};}
async function createCampaign(input,admin){
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(String(input.request_id||'')))problem('Actualiza el formulario para crear la campaña.');
  const data=content.sanitizeContent(input.content,{allowDraft:true}),pool=await getPool();
  const campaignId=await atomic(pool,async tx=>{
    const existing=(await query(tx,'SELECT id FROM newsletter_campaigns WITH(UPDLOCK,HOLDLOCK) WHERE request_id=@key',{key:input.request_id})).recordset[0];if(existing)return existing.id;
    return (await query(tx,'INSERT INTO newsletter_campaigns(request_id,content_json,created_by) OUTPUT INSERTED.id VALUES(@key,@content,@admin)',{key:input.request_id,content:JSON.stringify(data),admin:admin||null})).recordset[0].id;
  });return {campaign:await campaign(pool,campaignId)};
}
async function updateCampaign(campaignId,input){
  const data=content.sanitizeContent(input.content,{allowDraft:true}),pool=await getPool();
  const result=await query(pool,`UPDATE newsletter_campaigns SET content_json=@content,status='draft',scheduled_at=NULL,
    approved_at=NULL,approved_by=NULL,revision=revision+1,updated_at=SYSUTCDATETIME()
    OUTPUT INSERTED.id WHERE id=@id AND revision=@revision AND status IN('draft','scheduled')`,{id:id(campaignId),revision:revision(input.revision),content:JSON.stringify(data)});
  if(!result.recordset.length)problem('La campaña cambió o ya está en envío. Actualiza antes de editar.',409);return {campaign:await campaign(pool,campaignId)};
}
async function scheduleCampaign(campaignId,input,admin){
  if(input.approved!==true)problem('Confirma la campaña antes de programar el envío.');
  if(!mail.createMailer())problem('Configura el correo de la tienda antes de programar.',503);
  const scheduled=input.send_now===true?new Date():content.parseSchedule(input.local_datetime);
  const pool=await getPool();await atomic(pool,async tx=>{
    const row=(await query(tx,'SELECT * FROM newsletter_campaigns WITH(UPDLOCK,HOLDLOCK) WHERE id=@id',{id:id(campaignId)})).recordset[0];
    if(!row||row.revision!==revision(input.revision)||!['draft','scheduled'].includes(row.status))problem('La campaña cambió. Actualiza antes de programar.',409);
    content.sanitizeContent(JSON.parse(row.content_json));
    if(!(await query(tx,'SELECT TOP 1 id FROM suscriptores WHERE activo=1')).recordset.length)problem('No hay suscriptoras activas para esta campaña.');
    await query(tx,`UPDATE newsletter_campaigns SET status='scheduled',scheduled_at=@date,approved_at=SYSUTCDATETIME(),approved_by=@admin,
      revision=revision+1,updated_at=SYSUTCDATETIME() WHERE id=@id`,{id:row.id,date:scheduled,admin:admin||null});
  });return {campaign:await campaign(pool,campaignId)};
}
async function cancelCampaign(campaignId,input){
  const pool=await getPool();await atomic(pool,async tx=>{
    const result=await query(tx,`UPDATE newsletter_campaigns SET status='cancelled',revision=revision+1,updated_at=SYSUTCDATETIME()
      OUTPUT INSERTED.id WHERE id=@id AND revision=@revision AND status IN('draft','scheduled','sending')`,{id:id(campaignId),revision:revision(input.revision)});
    if(!result.recordset.length)problem('La campaña cambió o ya terminó. Actualiza antes de cancelar.',409);
    await query(tx,"UPDATE newsletter_deliveries SET status='cancelled',error_code='CAMPAIGN_CANCELLED' WHERE campaign_id=@id AND status='pending'",{id:id(campaignId)});
  });return {campaign:await campaign(pool,campaignId)};
}
async function retryCampaign(campaignId,input){
  if(!mail.createMailer())problem('Configura el correo antes de reintentar.',503);
  const pool=await getPool();await atomic(pool,async tx=>{
    const result=await query(tx,`UPDATE newsletter_campaigns SET status='sending',revision=revision+1,updated_at=SYSUTCDATETIME()
      OUTPUT INSERTED.id WHERE id=@id AND revision=@revision AND status='completed_with_errors'`,{id:id(campaignId),revision:revision(input.revision)});
    if(!result.recordset.length)problem('Actualiza la campaña antes de reintentar.',409);
    await query(tx,`UPDATE newsletter_deliveries SET status='pending',attempts=0,due_at=SYSUTCDATETIME(),error_code=NULL
      WHERE campaign_id=@id AND status='failed' AND EXISTS(SELECT 1 FROM suscriptores s WHERE s.id=subscriber_id AND s.activo=1)`,{id:id(campaignId)});
  });return {campaign:await campaign(pool,campaignId)};
}
async function saveWelcome(input,admin){
  if(typeof input.enabled!=='boolean')problem('Revisa el estado de la bienvenida.');
  const data=content.sanitizeContent(input.content),pool=await getPool();
  if(input.enabled&&!mail.createMailer())problem('Configura el correo antes de activar la bienvenida.',503);
  await atomic(pool,async tx=>{
    const result=await query(tx,`UPDATE newsletter_config SET welcome_enabled=@enabled,content_json=@content,revision=revision+1,
      updated_at=SYSUTCDATETIME(),updated_by=@admin OUTPUT INSERTED.id WHERE id=1 AND revision=@revision`,{enabled:input.enabled,content:JSON.stringify(data),admin:admin||null,revision:revision(input.revision)});
    if(!result.recordset.length)problem('La bienvenida cambió. Actualiza antes de guardar.',409);
    if(!input.enabled)await query(tx,"UPDATE newsletter_deliveries SET status='cancelled',error_code='WELCOME_PAUSED' WHERE kind='welcome' AND status='pending'");
    else await query(tx,"UPDATE newsletter_deliveries SET content_json=@content WHERE kind='welcome' AND status='pending'",{content:JSON.stringify(data)});
  });return {welcome:(await state()).welcome};
}
async function subscribe(value){
  const address=email(value),pool=await getPool();
  await atomic(pool,async tx=>{
    const existing=(await query(tx,'SELECT id,activo FROM suscriptores WITH(UPDLOCK,HOLDLOCK) WHERE email=@email',{email:address})).recordset[0];
    if(existing){if(!existing.activo)await query(tx,'UPDATE suscriptores SET activo=1 WHERE id=@id',{id:existing.id});return;}
    const subscriber=(await query(tx,'INSERT INTO suscriptores(email) OUTPUT INSERTED.id VALUES(@email)',{email:address})).recordset[0];
    const config=(await query(tx,'SELECT welcome_enabled,content_json FROM newsletter_config WHERE id=1')).recordset[0];
    if(config?.welcome_enabled)await query(tx,`INSERT INTO newsletter_deliveries(subscriber_id,email,kind,content_json,unsubscribe_token)
      VALUES(@id,@email,'welcome',@content,@token)`,{id:subscriber.id,email:address,content:config.content_json,token:crypto.randomBytes(32).toString('hex')});
  });return {ok:true};
}
async function unsubscribe(token){
  if(!/^[a-f0-9]{64}$/.test(String(token||'')))return {ok:true};
  const pool=await getPool();await atomic(pool,async tx=>{
    const row=(await query(tx,'SELECT subscriber_id FROM newsletter_deliveries WHERE unsubscribe_token=@token',{token})).recordset[0];if(!row)return;
    await query(tx,'UPDATE suscriptores SET activo=0 WHERE id=@id',{id:row.subscriber_id});
    await query(tx,"UPDATE newsletter_deliveries SET status='cancelled',error_code='UNSUBSCRIBED' WHERE subscriber_id=@id AND status='pending'",{id:row.subscriber_id});
  });return {ok:true};
}
async function deliveries(campaignId){const pool=await getPool();await campaign(pool,campaignId);const result=await query(pool,`SELECT TOP 100 email,status,error_code,sent_at FROM newsletter_deliveries WHERE campaign_id=@id ORDER BY id`,{id:id(campaignId)});return {deliveries:result.recordset,total:(await campaign(pool,campaignId)).total};}
function unsubscribeUrl(token){return new URL('/api/mensajes/newsletter/unsubscribe?token='+token,mail.storeBaseUrl()).href;}
async function testMail(input){const to=email(input.email),data=content.sanitizeContent(input.content),mailer=mail.createMailer();if(!mailer)problem('El correo de la tienda no está configurado.',503);
  const rendered=content.renderNewsletter(data,{preview:true});const result=await mailer.sendMail({from:process.env.SMTP_FROM||process.env.SMTP_USER,to,subject:'[Prueba] '+data.subject,...rendered});if(!result.accepted?.length)problem('El servidor no aceptó el correo de prueba.',503);return {ok:true};}
function failureState(error,attempts){
  const command=String(error?.command||'').toUpperCase(),code=String(error?.code||'SMTP_ERROR').replace(/[^A-Z0-9_-]/gi,'').slice(0,80);
  const safe=['CONN','EHLO','HELO','AUTH','MAIL FROM','RCPT TO'].includes(command)||(command==='DATA'&&Number(error.responseCode)>=400);
  return {status:!safe?'uncertain':attempts<3&&command==='CONN'?'pending':'failed',code};
}
let running=false;
async function runNewsletterQueue(options={}){
  if(running)return;running=true;
  try{
    const pool=options.pool||await getPool(),mailer=options.mailer||mail.createMailer();if(!mailer)return;
    // An interrupted SMTP exchange may already have been accepted. Never replay it automatically.
    await query(pool,`UPDATE newsletter_deliveries SET status='uncertain',error_code='PROCESS_INTERRUPTED'
      WHERE status='sending' AND claimed_at<DATEADD(MINUTE,-15,SYSUTCDATETIME())`);
    await atomic(pool,async tx=>{
      const due=(await query(tx,`SELECT TOP 3 id FROM newsletter_campaigns WITH(UPDLOCK,HOLDLOCK)
        WHERE status='scheduled' AND scheduled_at<=SYSUTCDATETIME() ORDER BY scheduled_at,id`)).recordset;
      for(const row of due){
        await query(tx,`UPDATE newsletter_campaigns SET status='sending',revision=revision+1,updated_at=SYSUTCDATETIME() WHERE id=@id;
          INSERT INTO newsletter_deliveries(campaign_id,subscriber_id,email,kind,unsubscribe_token)
          SELECT @id,s.id,s.email,'campaign',LOWER(CONVERT(VARCHAR(64),CRYPT_GEN_RANDOM(32),2)) FROM suscriptores s WHERE s.activo=1
          AND NOT EXISTS(SELECT 1 FROM newsletter_deliveries d WHERE d.campaign_id=@id AND d.subscriber_id=s.id)`,{id:row.id});
      }
    });
    const limit=Math.min(10,Math.max(1,Number(options.limit)||10));
    for(let i=0;i<limit;i++){
      const key=crypto.randomUUID();
      const delivery=(await query(pool,`;WITH next_delivery AS(SELECT TOP 1 * FROM newsletter_deliveries WITH(UPDLOCK,ROWLOCK)
        WHERE status='pending' AND attempts<3 AND due_at<=SYSUTCDATETIME()
        AND (kind='welcome' OR EXISTS(SELECT 1 FROM newsletter_campaigns c WHERE c.id=campaign_id AND c.status='sending')) ORDER BY id)
        UPDATE next_delivery SET status='sending',attempts=attempts+1,claimed_at=SYSUTCDATETIME(),claim_key=@key OUTPUT INSERTED.*`,{key})).recordset[0];
      if(!delivery)break;
      const bindings={id:delivery.id,key};
      const eligible=(await query(pool,`SELECT d.email,COALESCE(d.content_json,c.content_json) content_json FROM newsletter_deliveries d
        JOIN suscriptores s ON s.id=d.subscriber_id LEFT JOIN newsletter_campaigns c ON c.id=d.campaign_id
        WHERE d.id=@id AND d.claim_key=@key AND d.status='sending' AND s.activo=1
        AND ((d.kind='welcome' AND EXISTS(SELECT 1 FROM newsletter_config WHERE id=1 AND welcome_enabled=1)) OR c.status='sending')`,bindings)).recordset[0];
      if(!eligible){await query(pool,"UPDATE newsletter_deliveries SET status='cancelled',error_code='NO_LONGER_ELIGIBLE' WHERE id=@id AND claim_key=@key AND status='sending'",bindings);continue;}
      let accepted=false,smtpStarted=false;
      try{
        const to=email(eligible.email),data=content.sanitizeContent(JSON.parse(eligible.content_json)),url=unsubscribeUrl(delivery.unsubscribe_token);
        const rendered=content.renderNewsletter(data,{unsubscribeUrl:url});
        smtpStarted=true;
        const result=await mailer.sendMail({from:process.env.SMTP_FROM||process.env.SMTP_USER,to,subject:data.subject,
          ...rendered,messageId:`<bloomskin-newsletter-${delivery.message_key}@bloomskin.cl>`,
          headers:{'List-Unsubscribe':`<${url}>`,'List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}});
        accepted=Boolean(result.accepted?.length);
        const status=accepted?'sent':Array.isArray(result.rejected)&&result.rejected.length?'failed':'uncertain';
        await query(pool,`UPDATE newsletter_deliveries SET status=@status,sent_at=CASE WHEN @status='sent' THEN SYSUTCDATETIME() ELSE NULL END,
          error_code=CASE WHEN @status='sent' THEN NULL ELSE 'SMTP_NOT_ACCEPTED' END WHERE id=@id AND claim_key=@key AND status='sending'`,{...bindings,status});
      }catch(error){
        const failure=accepted?{status:'uncertain',code:'ACK_NOT_SAVED'}:!smtpStarted?{status:'failed',code:'INVALID_RECIPIENT_OR_CONTENT'}:failureState(error,delivery.attempts);
        await query(pool,`UPDATE newsletter_deliveries SET status=@status,error_code=@error,due_at=DATEADD(MINUTE,5,SYSUTCDATETIME())
          WHERE id=@id AND claim_key=@key AND status='sending'`,{...bindings,status:failure.status,error:failure.code});
      }
    }
    await query(pool,`UPDATE c SET status=CASE WHEN EXISTS(SELECT 1 FROM newsletter_deliveries d WHERE d.campaign_id=c.id AND d.status IN('failed','uncertain'))
        THEN 'completed_with_errors' ELSE 'sent' END,revision=revision+1,updated_at=SYSUTCDATETIME()
      FROM newsletter_campaigns c WHERE c.status='sending' AND NOT EXISTS(SELECT 1 FROM newsletter_deliveries d WHERE d.campaign_id=c.id AND d.status IN('pending','sending'))`);
  }finally{running=false;}
}
module.exports={ensureNewsletterSchema,state,list,createCampaign,updateCampaign,scheduleCampaign,cancelCampaign,retryCampaign,saveWelcome,subscribe,unsubscribe,deliveries,testMail,runNewsletterQueue,unsubscribeUrl,failureState,email};
