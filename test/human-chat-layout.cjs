const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium}=require('../.tmp/chat-browser-tools/node_modules/playwright-core');
const root=path.resolve(process.env.ALPHASTAR_SITE_TEST_ROOT||path.join(__dirname,'..'));let server,browser;
(async()=>{

  const chats=new Map(),requests=[],unexpected=[];
  let releaseCreate,holdCreate=true,number=0,failEnd=false,holdEnd=false,releaseEnd;
  const add=(chat,sender,text,name)=>chat.conversation.messages.push({id:crypto.randomBytes(32).toString('hex'),sender,text,name:name|| (sender==='system'?'System':'Synthetic Visitor'),time:new Date(Date.parse('2026-11-02T02:00:00Z')+number++*1000).toISOString()});
  async function handleChat(url,body,headers,respond,method){
    requests.push({path:url.pathname,headers,method,body});
    if(url.pathname==='/api/support/chats'&&method==='POST'){
      assert.equal(body.consent,true);assert.deepEqual(Object.keys(body).sort(),['consent','email','name']);
      if(holdCreate)await new Promise(resolve=>{releaseCreate=resolve;});
      const id=crypto.randomBytes(32).toString('hex'),token=crypto.randomBytes(32).toString('hex'),chat={token,conversation:{id,provider:'alphastar',status:'welcome',cycle:1,visitorName:body.name,messages:[],before:''}};
      add(chat,'system','Hello! 👋 Welcome to AlphaStar Clinic Support. Would you like to connect with a support assistant?');
      chats.set(id,chat);return respond({id,token,conversation:chat.conversation});
    }
    const parts=url.pathname.split('/'),id=parts[4],chat=chats.get(id),action=parts[5];assert.ok(chat);
    assert.equal(action==='exit'?body.token:headers['x-alphastar-chat-token'],chat.token);
    if(action==='request'){
      assert.equal(body.cycle,1);chat.conversation.status='waiting';
      add(chat,'visitor','Yes, connect me to support');add(chat,'system','Thank you! 😊 We’ve received your request. During busy periods, replies may take 24 hours or longer.');
    }else if(action==='messages'){
      assert.equal(body.cycle,1);assert.ok(['waiting','connected'].includes(chat.conversation.status));
      const id=crypto.createHash('sha256').update(body.clientId).digest('hex'),message={id,sender:'visitor',text:body.text,name:'Synthetic Visitor',time:new Date(Date.parse('2026-11-02T02:01:00Z')+number++*1000).toISOString()};
      if(!chat.conversation.messages.some(row=>row.id===id))chat.conversation.messages.push(message);
      return respond({message});
    }else if(action==='typing'){
      assert.equal(body.cycle,1);assert.equal(typeof body.isTyping,'boolean');assert.equal(Object.hasOwn(body,'text'),false);return respond({ok:true});
    }else if(action==='end'){
      assert.ok(body.rating===null||['up','down'].includes(body.rating));assert.equal(body.comment,body.rating==='up'?'Synthetic helpful support':body.rating===null?(body.comment?'Synthetic comment only':''):'');
      if(failEnd){failEnd=false;return respond({error:'Synthetic save unavailable'},503);}
      if(holdEnd)await new Promise(resolve=>{releaseEnd=resolve;});
      chat.feedback=body;chat.conversation.status='ended';add(chat,'system','This conversation has ended.');
    }else if(action==='exit'){chat.conversation.status='ended';}
    return respond(action==='heartbeat'||action==='exit'?{ok:true}:{conversation:chat.conversation});
  }
  server=http.createServer(async(req,res)=>{try{
    const url=new URL(req.url,'http://localhost');
    if(url.pathname.startsWith('/api/support/chats')){
      let raw='';for await(const chunk of req)raw+=chunk;
      return await handleChat(url,raw?JSON.parse(raw):undefined,req.headers,(data,status=200)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));},req.method);
    }
    const relative=decodeURIComponent(url.pathname).slice(1)||'index.html',file=path.resolve(root,relative);
    if(!file.startsWith(root+path.sep))throw Error();
    res.setHeader('Content-Type',({'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.html':'text/html; charset=utf-8'})[path.extname(file)]||'application/octet-stream');
    let content=await fs.readFile(file);
    // Route only this test's API traffic to its local synthetic HTTP server.
    // Using real HTTP also exercises pagehide/beacon delivery during reload.
    if(relative==='assets/js/human-chat.js')content=content.toString().replace('https://alphastar-mobile.onrender.com/api/support/chats','http://'+req.headers.host+'/api/support/chats');
    res.end(content);
  }catch(error){res.writeHead(500);res.end('Synthetic server failure');console.error(error);}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const context=await browser.newContext({viewport:{width:393,height:900},reducedMotion:'reduce'});
  const clinicClockOffset=Date.parse('2026-11-10T02:00:00Z')-Date.now();
  const clinicNow=()=>Date.now()+clinicClockOffset;
  await context.addInitScript(offset=>{
    const RealDate=Date;
    window.Date=class extends RealDate {
      constructor(...args){super(...(args.length?args:[RealDate.now()+offset]));}
      static now(){return RealDate.now()+offset;}
    };
  },clinicClockOffset);
  await context.route('https://**/*',async route=>{
    const url=new URL(route.request().url());if(url.origin===origin)return route.continue();
    if(/tawk/.test(url.hostname))unexpected.push(url.hostname);
    return route.abort();
  });
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin,{waitUntil:'networkidle'});
  await page.locator('#fab-main').click();await page.waitForFunction(()=>!document.querySelector('#fab-menu').classList.contains('is-connecting'));
  assert.equal(await page.evaluate(()=>document.body.classList.contains('chat-page-locked')),true);
  assert.equal(await page.evaluate(()=>document.elementFromPoint(10,10).classList.contains('chat-page-shield')),true);
  const scroll=await page.evaluate(()=>scrollY);await page.mouse.move(10,10);await page.mouse.wheel(0,600);await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>scrollY),scroll);
  await page.locator('#clinic-chat-input').fill('something completely unfamiliar');await page.locator('#clinic-chat-input').press('Enter');await page.waitForFunction(()=>document.querySelector('#clinic-chat-messages').getAttribute('aria-busy')==='false');
  await page.locator('#clinic-chat-topics').getByRole('button',{name:'Chat with staff',exact:true}).click();
  await page.locator('[name="name"]').fill('Synthetic Visitor');await page.locator('[name="email"]').fill('synthetic@example.test');await page.locator('.clinic-chat-support input[type="checkbox"]').check();
  const openedAt=Date.now();await page.locator('.clinic-chat-support').getByRole('button',{name:'Open staff chat',exact:true}).click();
  await page.locator('.native-chat-loading').waitFor();
  assert.equal(await page.locator('.native-chat-log').isVisible(),false);assert.equal(await page.locator('.clinic-chat-support').isVisible(),false);
  await page.waitForFunction(()=>!!document.querySelector('.native-chat-loading'));while(!releaseCreate)await new Promise(resolve=>setTimeout(resolve,10));
  holdCreate=false;releaseCreate();
  await page.getByRole('button',{name:'Yes, connect me to support',exact:true}).waitFor();assert.ok(Date.now()-openedAt>=950);
  const requestedAt=Date.now();await page.getByRole('button',{name:'Yes, connect me to support',exact:true}).click();
  await page.locator('.native-staff-chat').getByText('Alphastar Support is typing…',{exact:true}).waitFor();
  assert.equal(await page.locator('.native-chat-typing .native-chat-avatar').textContent(),'S');
  assert.equal(await page.locator('.native-chat-typing .native-chat-avatar img').count(),0);
  assert.equal(await page.evaluate(()=>{
    const row=document.querySelector('.native-chat-typing'),avatar=row.querySelector('.native-chat-avatar'),style=getComputedStyle(avatar),box=avatar.getBoundingClientRect();
    return row.parentElement===document.querySelector('.native-chat-log')&&style.borderRadius==='50%'&&parseFloat(style.borderTopWidth)>0&&box.width===30&&box.height===30&&getComputedStyle(row).backgroundColor==='rgba(0, 0, 0, 0)';
  }),true,'System typing uses the same circular avatar inside the scrollable conversation');
  assert.ok(await page.getByText('Alphastar Support (System Message)',{exact:true}).count()>=1);
  await fs.mkdir(path.join(root,'test-results/native-chat'),{recursive:true});
  await page.screenshot({path:path.join(root,'test-results/native-chat','system-typing.png')});
  await page.locator('.native-chat-composer textarea').waitFor();
  assert.ok(Date.now()-requestedAt>=950);
  assert.equal(await page.locator('.native-staff-chat > header').textContent(),'BackEnd conversation');
  assert.equal(page.url(),origin+'/');assert.equal(await page.locator('.native-chat-composer button').isDisabled(),true);
  await page.locator('.native-chat-composer textarea').fill('<script>Synthetic question</script>');await page.locator('.native-chat-composer button').click();
  await page.getByText('<script>Synthetic question</script>',{exact:true}).waitFor();assert.equal(await page.locator('.native-chat-log script').count(),0);
  const firstId=[...chats.keys()][0],chat=chats.get(firstId);
  await page.locator('.native-chat-composer textarea').fill('Draft remains while staff connect');
  const typingBefore=requests.filter(row=>row.path.endsWith('/typing')).length;
  await page.locator('.native-chat-composer textarea').evaluate(field=>field.blur());
  await page.waitForTimeout(9000);
  const renewed=requests.filter(row=>row.path.endsWith('/typing')).slice(typingBefore);
  assert.ok(renewed.length>=3);assert.ok(renewed.every(row=>row.body.isTyping===true),'Nonempty foreground drafts retain typing through pauses and field blur');
  await page.locator('.native-chat-composer textarea').fill('');
  await page.waitForTimeout(100);assert.equal(requests.filter(row=>row.path.endsWith('/typing')).at(-1).body.isTyping,false);
  await page.locator('.native-chat-composer textarea').fill('Draft remains while staff connect');
  chat.conversation.status='connected';add(chat,'staff','Synthetic staff answer','Synthetic <Staff>');
  await page.getByText('Synthetic staff answer',{exact:true}).waitFor({timeout:7000});
  assert.equal(await page.locator('.native-chat-composer textarea').inputValue(),'Draft remains while staff connect');
  assert.equal(await page.locator('.native-chat-log strong').getByText('Synthetic',{exact:true}).count(),3);
  assert.ok(await page.locator('.native-chat-message.is-mine .native-chat-avatar').getByText('Me',{exact:true}).count()>=1);
  chat.conversation.connectedName='Fredilito';chat.conversation.connectedAvatar='initials';chat.conversation.connectedInitials='FS';chat.conversation.typing={staff:{expiresAt:clinicNow()+8000}};
  await page.getByText('Fredilito is typing…',{exact:true}).waitFor({timeout:7000});
  const inputNode=await page.locator('.native-chat-composer textarea').evaluate(field=>{window.__savedComposer=field;return true;});assert.equal(inputNode,true);
  chat.conversation.typing={};await page.waitForFunction(()=>document.querySelector('.native-chat-typing').hidden);
  assert.equal(await page.locator('.native-chat-composer textarea').evaluate(field=>field===window.__savedComposer),true);
  chat.conversation.messages.push({id:crypto.randomBytes(32).toString('hex'),sender:'staff',name:'Fredilito',initials:'FS',avatar:'initials',text:'Account identity reply',time:new Date(clinicNow()).toISOString()});
  await page.getByText('Account identity reply',{exact:true}).waitFor({timeout:7000});assert.equal(await page.getByText('Just now',{exact:true}).count(),1);
  assert.equal(await page.locator('.native-chat-message .native-chat-avatar').getByText('FS',{exact:true}).count(),1);
  chat.conversation.messages.push({id:crypto.randomBytes(32).toString('hex'),sender:'staff',name:'Alphastar Staff',avatar:'clinic',text:'Clinic identity reply',time:new Date(clinicNow()-61000).toISOString()});
  await page.getByText('Clinic identity reply',{exact:true}).waitFor({timeout:7000});assert.equal(await page.getByText('1 minute ago',{exact:true}).count(),1);
  assert.equal(await page.locator('.native-chat-message .native-chat-avatar img').count(),1);
  assert.ok(await page.locator('.native-chat-log .native-chat-avatar').getByText('S',{exact:true}).count()>=1);
  assert.ok(await page.locator('time[title][datetime]').count()>=1);
  assert.ok(requests.some(row=>row.path.endsWith('/typing')&&row.body.isTyping===true));assert.ok(requests.some(row=>row.path.endsWith('/typing')&&row.body.isTyping===false));
  assert.equal(await page.locator('.native-chat-log strong img').count(),0);
  for(let i=0;i<24;i++)add(chat,'staff','Synthetic earlier message '+i+' for scrolling through a longer conversation.','Synthetic Staff');
  chat.conversation.connectedName='Fredilito';chat.conversation.connectedAvatar='initials';chat.conversation.connectedInitials='FS';chat.conversation.typing={staff:{expiresAt:clinicNow()+60000}};
  await page.getByText('Fredilito is typing…',{exact:true}).waitFor({timeout:7000});
  await page.waitForFunction(()=>document.querySelectorAll('.native-chat-message').length>24);
  assert.equal(await page.evaluate(()=>{
    const log=document.querySelector('.native-chat-log'),row=document.querySelector('.native-chat-typing');log.scrollTop=log.scrollHeight;
    return log.lastElementChild===row&&row.querySelector('.native-chat-avatar').textContent==='FS'&&getComputedStyle(row).position==='static';
  }),true,'Staff typing remains the final scrollable row after new messages');
  await page.screenshot({path:path.join(root,'test-results/native-chat','staff-typing-in-conversation.png')});
  await page.evaluate(()=>{document.querySelector('.native-chat-log').scrollTop=0;});
  add(chat,'staff','Synthetic new reply while the patient reads earlier messages.','Synthetic Staff');
  await page.waitForFunction(()=>document.querySelector('.native-chat-log').textContent.includes('Synthetic new reply while'));
  await page.waitForTimeout(1200);
  assert.equal(await page.evaluate(()=>{
    const log=document.querySelector('.native-chat-log'),row=document.querySelector('.native-chat-typing');
    return log.scrollTop===0&&row.getBoundingClientRect().top>=log.getBoundingClientRect().bottom&&row.parentElement===log;
  }),true,'Scrolling up hides the indicator naturally instead of retaining a sticky white strip');
  await page.screenshot({path:path.join(root,'test-results/native-chat','reading-earlier-no-sticky-indicator.png')});
  chat.conversation.connectedName='Alphastar Staff';chat.conversation.connectedAvatar='clinic';chat.conversation.connectedInitials='';
  await page.getByText('Alphastar Staff is typing…',{exact:true}).waitFor({timeout:7000});
  assert.equal(await page.evaluate(()=>{
    const avatar=document.querySelector('.native-chat-typing .native-chat-avatar'),style=getComputedStyle(avatar);
    return !!avatar.querySelector('img')&&style.borderRadius==='50%'&&parseFloat(style.borderTopWidth)>0;
  }),true,'Clinic-logo typing has a visible circle too');
  chat.conversation.typing={};await page.waitForFunction(()=>document.querySelector('.native-chat-typing').hidden);
  await fs.mkdir(path.join(root,'test-results/native-chat'),{recursive:true});
  for(const [width,height]of [[320,740],[393,900],[768,900],[1366,768]]){
    await page.setViewportSize({width,height});
    assert.equal(await page.evaluate(()=>{const panel=document.querySelector('#fab-menu'),chat=panel.querySelector('.native-staff-chat'),form=chat.querySelector('form');return panel.scrollWidth<=panel.clientWidth+1&&chat.scrollWidth<=chat.clientWidth+1&&form.scrollWidth<=form.clientWidth+1;}),true);
    await page.screenshot({path:path.join(root,'test-results/native-chat',width+'.png')});
  }
  await page.locator('.native-staff-chat > header').getByRole('button',{name:'Back',exact:true}).click();
  assert.equal(chat.conversation.status,'connected');assert.equal(await page.locator('.native-staff-chat').isVisible(),false);
  assert.equal(await page.locator('#clinic-chat-topics').getByRole('button',{name:'Security Settings',exact:true}).count(),0);
  assert.equal(await page.locator('#clinic-chat-topics').getByRole('button',{name:'Chat with staff',exact:true}).count(),1);
  assert.equal(await page.locator('#clinic-chat-messages > .clinic-chat-message:last-child').count(),1);
  assert.equal(await page.locator('#clinic-chat-messages > .clinic-chat-message:last-child .clinic-chat-feedback').count(),0,'Back opens Staff Support without Did this help');
  for(const width of [320,393,1366]){await page.setViewportSize({width,height:width===1366?768:740});assert.equal(await page.evaluate(()=>document.querySelector('#fab-menu').scrollWidth<=document.querySelector('#fab-menu').clientWidth+1),true);await page.screenshot({path:path.join(root,'test-results/native-chat','menu-return-'+width+'.png')});}
  await page.locator('#clinic-chat-topics').getByRole('button',{name:'Chat with staff',exact:true}).click();
  assert.equal(await page.locator('.native-chat-typing').isVisible(),true);
  await page.locator('.native-chat-composer textarea:enabled').waitFor();
  assert.equal(chats.size,1);assert.equal(await page.locator('.native-chat-composer textarea').inputValue(),'Draft remains while staff connect');
  await page.locator('#clinic-chat-close').click();await page.waitForTimeout(150);assert.equal(chat.conversation.status,'connected');
  await page.locator('#fab-main').click();await page.waitForFunction(()=>!document.querySelector('#fab-menu').classList.contains('is-connecting'));
  assert.equal(await page.locator('.native-staff-chat').isVisible(),true);assert.equal(chats.size,1);
  assert.equal(await page.locator('.native-chat-composer textarea').inputValue(),'Draft remains while staff connect');
  await page.getByRole('button',{name:'End conversation',exact:true}).click();
  assert.equal(await page.locator('.native-chat-typing').isVisible(),true);
  assert.equal(await page.locator('.native-chat-composer textarea').isVisible(),true);
  assert.equal(await page.locator('.native-chat-composer textarea').inputValue(),'Draft remains while staff connect');
  await page.getByText('Did this help?',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>{const prompt=document.querySelector('.native-chat-feedback .native-chat-message').getBoundingClientRect(),log=document.querySelector('.native-chat-log').getBoundingClientRect();return prompt.top>=log.top-1&&prompt.top<log.bottom;}),true,'The system feedback question starts in view');
  assert.equal(await page.locator('.native-chat-log').isVisible(),true);
  assert.equal(await page.locator('.native-chat-composer textarea').isDisabled(),true);
  await page.getByRole('button',{name:'Continue conversation',exact:true}).click();
  assert.equal(await page.locator('.native-chat-typing').isVisible(),true);
  assert.equal(await page.locator('.native-chat-composer textarea').inputValue(),'Draft remains while staff connect');
  await page.locator('.native-chat-composer textarea:enabled').waitFor();
  await page.locator('.native-staff-chat > header').getByRole('button',{name:'End conversation',exact:true}).click();
  await page.getByText('Did this help?',{exact:true}).waitFor();
  const submitFeedback=page.getByRole('button',{name:'Submit feedback',exact:true});assert.equal(await page.getByRole('button',{name:'End conversation',exact:true}).isEnabled(),true);
  const beforeSelection=requests.filter(row=>row.path.endsWith('/end')).length;
  await page.getByRole('textbox',{name:'Feedback comment',exact:true}).fill('  Synthetic helpful support  ');
  await page.getByRole('textbox',{name:'Feedback comment',exact:true}).evaluate(field=>{window.__savedFeedbackField=field;});
  await page.waitForTimeout(2200);
  assert.equal(await page.getByRole('textbox',{name:'Feedback comment',exact:true}).evaluate(field=>field===window.__savedFeedbackField),true);
  assert.equal(requests.filter(row=>row.path.endsWith('/end')).length,beforeSelection);assert.equal(chat.conversation.status,'connected');
  for(const width of [320,393,1366]){await page.setViewportSize({width,height:width===1366?768:740});assert.equal(await page.evaluate(()=>{const box=document.querySelector('#fab-menu'),[a,b]=[...document.querySelectorAll('.native-chat-rating button')].map(node=>node.getBoundingClientRect());return box.scrollWidth<=box.clientWidth+1&&a.width>80&&Math.abs(a.width-b.width)<1&&Math.abs(a.height-b.height)<1&&b.right<=innerWidth;}),true);await page.screenshot({path:path.join(root,'test-results/native-chat','feedback-'+width+'.png')});}
  for(const labels of [['Like','Dislike'],['Continue conversation','Submit feedback']]){const boxes=await Promise.all(labels.map(name=>page.getByRole('button',{name,exact:true}).boundingBox()));assert.ok(Math.abs(boxes[0].width-boxes[1].width)<1&&Math.abs(boxes[0].height-boxes[1].height)<1);}
  failEnd=true;await page.getByRole('button',{name:'Like',exact:true}).click();await page.getByText('Synthetic save unavailable',{exact:true}).waitFor();
  assert.equal(chat.conversation.status,'connected');assert.equal(await page.getByRole('button',{name:'Like',exact:true}).isEnabled(),true);
  assert.equal(await page.getByRole('textbox',{name:'Feedback comment',exact:true}).inputValue(),'  Synthetic helpful support  ');
  const endCount=requests.filter(row=>row.path.endsWith('/end')).length;holdEnd=true;
  await page.getByRole('button',{name:'Like',exact:true}).evaluate(button=>{button.click();button.click();});
  await page.waitForFunction(()=>document.querySelectorAll('.native-chat-rating button:disabled').length===2);
  while(!releaseEnd)await new Promise(resolve=>setTimeout(resolve,20));assert.equal(requests.filter(row=>row.path.endsWith('/end')).length,endCount+1);
  holdEnd=false;releaseEnd();await page.getByText('Thank you for your feedback. What would you like help with?',{exact:true}).waitFor();
  assert.equal(chat.conversation.status,'ended');assert.equal(await page.locator('.native-chat-composer textarea').isVisible(),false);
  assert.equal(chat.feedback.rating,'up');assert.equal(await page.locator('.native-staff-chat').isVisible(),false);assert.equal(await page.locator('#clinic-chat-topics > button').count(),6);
  async function openNewGuest(){
    await page.locator('#clinic-chat-topics').getByRole('button',{name:'Talk to Staff Support',exact:true}).click();
    await page.locator('#clinic-chat-topics').getByRole('button',{name:'Chat with staff',exact:true}).click();
    await page.locator('[name="name"]').fill('Synthetic Visitor');await page.locator('[name="email"]').fill('synthetic@example.test');await page.locator('.clinic-chat-support input[type="checkbox"]').check();
    await page.locator('.clinic-chat-support').getByRole('button',{name:'Open staff chat',exact:true}).click();
  }
  await openNewGuest();
  await page.getByRole('button',{name:'Yes, connect me to support',exact:true}).waitFor();
  assert.equal(chats.size,2);assert.equal(await page.getByText('Synthetic staff answer',{exact:true}).count(),0);
  await page.getByRole('button',{name:'Yes, connect me to support',exact:true}).click();await page.locator('.native-chat-composer').waitFor();
  const second=[...chats.values()][1];
  await page.getByRole('button',{name:'End conversation',exact:true}).click();await page.getByRole('button',{name:'Dislike',exact:true}).click();
  await page.locator('#clinic-chat-topics').getByRole('button',{name:'Talk to Staff Support',exact:true}).waitFor();assert.equal(second.feedback.rating,'down');assert.equal(second.conversation.status,'ended');
  await openNewGuest();await page.getByRole('button',{name:'Yes, connect me to support',exact:true}).click();await page.locator('.native-chat-composer').waitFor();
  const third=[...chats.values()][2];
  await page.locator('#clinic-chat-close').click();await page.waitForTimeout(150);
  assert.equal(third.conversation.status,'waiting');assert.equal(await page.evaluate(()=>document.body.classList.contains('chat-page-locked')),false);
  await page.locator('#fab-main').click();await page.waitForFunction(()=>!document.querySelector('#fab-menu').classList.contains('is-connecting'));
  assert.equal(chats.size,3);assert.equal(await page.locator('.native-chat-composer').isVisible(),true);
  await page.reload({waitUntil:'networkidle'});await page.waitForTimeout(150);assert.equal(third.conversation.status,'ended');
  assert.equal(await page.locator('.native-staff-chat').count(),0);assert.equal(await page.evaluate(()=>sessionStorage.getItem('alphastar-staff-chat-v1')),null);
  await page.locator('#fab-main').click();await page.waitForFunction(()=>!document.querySelector('#fab-menu').classList.contains('is-connecting'));
  for(const commentOnly of [false,true]){
    await openNewGuest();await page.getByRole('button',{name:'Yes, connect me to support',exact:true}).click();await page.locator('.native-chat-composer').waitFor();
    const currentChat=[...chats.values()].at(-1);
    await page.getByRole('button',{name:'End conversation',exact:true}).click();
    await page.getByText('Feedback is optional.',{exact:true}).waitFor();
    if(commentOnly)await page.getByRole('textbox',{name:'Feedback comment',exact:true}).fill('  Synthetic comment only  ');
    if(!commentOnly){
      failEnd=true;await page.getByRole('button',{name:'End conversation',exact:true}).click();await page.getByText('Synthetic save unavailable',{exact:true}).waitFor();
      await page.locator('.native-staff-chat > header').getByRole('button',{name:'Back',exact:true}).click();
      assert.equal(currentChat.conversation.status,'waiting');assert.equal(await page.locator('.native-staff-chat').isVisible(),false);
      assert.equal(await page.evaluate(()=>window.AlphastarHumanChat.resume()),true);
      await page.locator('.native-chat-composer textarea:enabled').waitFor();
      await page.locator('.native-staff-chat > header').getByRole('button',{name:'End conversation',exact:true}).click();
      await page.getByText('Feedback is optional.',{exact:true}).waitFor();
    }
    await page.getByRole('button',{name:commentOnly?'Submit feedback':'End conversation',exact:true}).click();
    await page.locator('#clinic-chat-topics').getByRole('button',{name:'Talk to Staff Support',exact:true}).waitFor();
    assert.equal(currentChat.conversation.status,'ended');assert.equal(currentChat.feedback.rating,null);assert.equal(currentChat.feedback.comment,commentOnly?'Synthetic comment only':'');
    assert.equal(await page.getByText(commentOnly?'Thank you for your feedback. What would you like help with?':'Conversation ended. What would you like help with?',{exact:true}).count()>0,true);
  }
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);assert.ok(requests.every(request=>![...chats.values()].some(chat=>request.path.includes(chat.token))));
  console.log('PASS: Circular system/staff/clinic typing avatars inside the message scroller, no sticky strip or forced jump while reading earlier messages, stable message ordering/drafts, one-second transitions, lifecycle actions and four responsive widths. No external chat requests.');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));});
