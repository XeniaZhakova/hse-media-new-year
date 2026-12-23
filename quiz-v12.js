const app=document.querySelector('#app');let index=0,score=0,misses=new Set(),solved=false;let tg=null;
function initTelegram(){try{tg=window.Telegram?.WebApp||null;tg?.ready?.();tg?.expand?.()}catch(e){console.warn('Telegram integration unavailable:',e)}}
function haptic(type){try{tg?.HapticFeedback?.notificationOccurred?.(type)}catch(e){console.warn('Telegram vibration unavailable:',e)}}
// Keep tiny photos in memory, queue uploads two at a time, prioritize visible cards.
const imageCache=new Map(),photoQueue=[];let activePhotos=0,transitioning=false;
function assetPath(src){return src&&src.replace(/\.jpg$/i,'-v12.webp')}
function photoURL(src){const path=assetPath(src);return imageCache.get(path)?.objectURL||path}
function warmPhoto(src,priority='auto'){
 if(!src)return Promise.resolve(true);
 const path=assetPath(src),rank=priority==='high'?0:priority==='low'?2:1;
 let item=imageCache.get(path);
 if(item){item.rank=Math.min(rank,item.rank);pumpPhotos();return item.promise}
 item={path,rank,ready:false,objectURL:null,promise:null,settle:null};
 item.promise=new Promise(resolve=>{item.settle=resolve});
 imageCache.set(path,item);photoQueue.push(item);pumpPhotos();return item.promise;
}
function pumpPhotos(){
 photoQueue.sort((a,b)=>a.rank-b.rank);
 while(activePhotos<2&&photoQueue.length){
  const item=photoQueue.shift();activePhotos++;
  downloadPhoto(item).then(ok=>{
   if(ok)item.ready=true;else imageCache.delete(item.path);
   item.settle(ok);activePhotos--;pumpPhotos()
  })
 }
}
async function downloadPhoto(item){
 let timer,controller;
 try{
  // Local file preview uses ordinary images; hosted game uses memory-backed blobs.
  if(window.location?.protocol==='file:'||typeof fetch!=='function'||typeof URL.createObjectURL!=='function'){
   const img=new Image();item.img=img;
   return await new Promise(resolve=>{timer=setTimeout(()=>resolve(false),6000);img.onload=()=>resolve(true);img.onerror=()=>resolve(false);img.src=item.path});
  }
  controller=new AbortController();timer=setTimeout(()=>controller.abort(),6000);
  const response=await fetch(item.path,{cache:'force-cache',signal:controller.signal});
  if(!response.ok)throw Error('Photo '+response.status);
  const blob=await response.blob();if(!blob.type.startsWith('image/'))throw Error('Not a photo');
  item.objectURL=URL.createObjectURL(blob);
  const img=new Image();item.img=img;img.src=item.objectURL;return true;
 }catch(e){if(item.objectURL){URL.revokeObjectURL(item.objectURL);item.objectURL=null}return false}
 finally{clearTimeout(timer)}
}
function warmAround(n){
 const p=people[n];if(!p)return;
 warmPhoto(p.child,'high');warmPhoto(p.adult,'high');
 for(const src of(p.extra||[]))warmPhoto(src);
 const upcoming=people[n+1];if(upcoming){warmPhoto(upcoming.child);warmPhoto(upcoming.adult,'low')}
}
function warmAll(){
 for(const p of people){warmPhoto(p.child,'low');warmPhoto(p.adult,'low');for(const src of(p.extra||[]))warmPhoto(src,'low')}
}
function afterPhoto(src,action,button){
 if(transitioning)return;
 if(!src||imageCache.get(assetPath(src))?.ready){action();return}
 transitioning=true;
 const target=button||app.querySelector('.primary');
 if(target){target.disabled=true;target.textContent='Открываем фото…'}
 for(const b of app.querySelectorAll('button'))b.disabled=true;
 let timer;const timeout=new Promise(resolve=>{timer=setTimeout(()=>resolve(false),3500)});
 Promise.race([warmPhoto(src,'high'),timeout]).then(()=>{
  clearTimeout(timer);transitioning=false;action()
 });
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function carouselPhoto(p,i,lazy=false){
 const imgs=[p.child,...p.extra];
 return `<figure class="photo photo-carousel" data-carousel="${i}" data-count="${imgs.length}" aria-label="Детские фотографии">
 <div class="photo-track" tabindex="0" aria-label="Листайте детские фотографии" onscroll="syncCarousel(this)" onkeydown="carouselKey(event,this)">${imgs.map((src,j)=>`<img class="child-photo" loading="${lazy?'lazy':'eager'}" decoding="async" src="${esc(photoURL(src))}" alt="Детская фотография ${j+1} из ${imgs.length}" draggable="false">`).join('')}</div>
 <div class="photo-controls"><button type="button" disabled aria-label="Предыдущая фотография" onclick="moveCarousel(this,-1)">‹</button><span aria-live="polite">1 / ${imgs.length}</span><button type="button" aria-label="Следующая фотография" onclick="moveCarousel(this,1)">›</button></div>
 <figcaption>Тогда</figcaption></figure>`;
}
function syncCarousel(track){
 const figure=track.closest('.photo-carousel'), total=Number(figure.dataset.count);
 const n=Math.max(0,Math.min(total-1,Math.round(track.scrollLeft/(track.clientWidth||1))));
 figure.querySelector('.photo-controls span').textContent=`${n+1} / ${total}`;
 const buttons=figure.querySelectorAll('.photo-controls button');
 buttons[0].disabled=n===0;buttons[1].disabled=n===total-1;
}
function moveCarousel(el,delta){
 const figure=el.closest('.photo-carousel'),track=figure.querySelector('.photo-track');
 const n=Math.round(track.scrollLeft/(track.clientWidth||1));
 const next=Math.max(0,Math.min(Number(figure.dataset.count)-1,n+delta));
 track.scrollTo({left:next*track.clientWidth,behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}
function carouselKey(e,track){if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();moveCarousel(track,e.key==='ArrowLeft'?-1:1)}}
function photo(p,adult,i,lazy=false){if(!adult&&p.extra?.length)return carouselPhoto(p,i,lazy);let src=adult?p.adult:p.child;let color=['#a4b5c7','#c4a78c','#9da99b','#bca6b8'][i%4];return `<figure class="photo">${src?`<img loading="${lazy?'lazy':'eager'}" decoding="async" src="${esc(photoURL(src))}" class="${adult?'adult-photo':'child-photo'}" alt="${adult?'Современная':'Детская'} фотография">`:`<svg viewBox="0 0 160 200" role="img" aria-label="Условный портрет"><rect width="160" height="200" fill="${color}"/><circle cx="80" cy="${adult?67:78}" r="${adult?33:38}" fill="#e9d4b8"/><path d="M${adult?20:30} 200 Q25 120 80 120 Q135 120 ${adult?140:130} 200" fill="#344965"/><path d="M45 66 Q50 16 91 38 Q120 42 117 77 Q85 47 45 66" fill="#5c5049"/><text x="80" y="187" text-anchor="middle" fill="white" font-size="10">ДЕМО ${i+1}</text></svg>`}<figcaption>${adult?'Сейчас':'Тогда'}</figcaption></figure>`}
const projectIntro='Для спецпроекта «Когда ёлки были большими» мы попросили преподавателей Института медиа поделиться любимыми новогодними традициями, рассказать о планах на каникулы и посоветовать, что почитать, посмотреть и чем заняться в праздники.';
function teacherStatus(p){return `<div class="teacher-status">${p.status.map(t=>`<p>${esc(t)}</p>`).join('')}</div>`}
function recommendation(p){const paras=Array.isArray(p.tip)?p.tip:[p.tip];return paras.map((t,i)=>`<p>${esc(t)}</p>`).join('')}
function credits(){return `<section class="credits"><div class="eyebrow">Команда проекта</div><h2>Спасибо, что открыли наш фотоальбом!</h2><p>Благодарим преподавателей Института медиа, которые поделились детскими фотографиями, воспоминаниями и рекомендациями на каникулы.</p><dl><dt>Подготовка материалов</dt><dd>Студенты редакции Института медиа <span class="pending">— имена уточняются</span></dd><dt>Разработка интерактива</dt><dd>Ксения <span class="pending">— полное имя уточняется</span></dd><dt>Дизайн</dt><dd><span class="pending">Имя уточняется</span></dd></dl><p>С Новым годом!<br>Институт медиа НИУ ВШЭ</p></section>`}
function show(html){
 const old=app.querySelector?.('.photo-carousel');
 const oldTrack=old?.querySelector('.photo-track');
 const oldIndex=oldTrack?Math.round(oldTrack.scrollLeft/(oldTrack.clientWidth||1)):0;
 app.innerHTML=html;
 document.querySelector('main')?.classList?.toggle('home-screen',html.includes('cover-hero'));
 const current=app.querySelector?.('.photo-carousel');
 if(old&&current&&old.dataset.carousel===current.dataset.carousel){const track=current.querySelector('.photo-track');track.scrollLeft=oldIndex*track.clientWidth;syncCarousel(track)}
 window.scrollTo(0,0)
}function start(button){if(transitioning)return;index=0;score=0;misses=new Set();solved=false;warmAround(0);afterPhoto(people[0].child,question,button)}
function home(){show(`<div class="cover-hero"><h1 class="cover-fallback">Когда ёлки<br>были большими</h1><div class="cover-art" role="img" aria-label="Когда ёлки были большими — спецпроект Института медиа НИУ ВШЭ"><img src="cover-v12-1.webp" alt="" width="675" height="300" decoding="async" fetchpriority="high"><img src="cover-v12-2.webp" alt="" width="675" height="300" decoding="async"><img src="cover-v12-3.webp" alt="" width="675" height="300" decoding="async"></div><div class="cover-copy"><p>Угадайте преподавателей по детским фото и откройте их советы на каникулы.</p><p class="cover-count">${people.length} героев · около 8 минут</p><button class="primary" onclick="start(this)">Открыть фотоальбом →</button></div></div><small class="cover-note">Тестовая версия. Сравнение результатов с другими участниками пока демонстрационное.</small>`)}
function question(){let p=people[index];warmAround(index);show(`<div class="bar"><i style="width:${100*index/people.length}%"></i></div><div class="meta"><span>Герой ${index+1} из ${people.length}</span><span>Баллы: ${score}</span></div><div class="single">${photo(p,false,index)}</div><h2>Кто на фотографии?</h2>${p.options.map((n,j)=>`<button ${misses.has(j)?'disabled':''} onclick="answer(${j},this)">${esc(n)} ${misses.has(j)?' ×':''}</button>`).join('')}${misses.size?`<div class="hint"><b>Попробуйте ещё!</b><br>${p.hints.slice(0,misses.size).map((h,k)=>`<p>Подсказка ${k+1}: ${esc(h)}</p>`).join('')}</div>`:''}<small>Балл начисляется за ответ с первой попытки.</small>`)}
function answer(j,button){if(transitioning||solved||misses.has(j))return;let p=people[index];if(p.options[j]!==p.name){misses.add(j);haptic('error');question();return}solved=true;if(!misses.size)score++;haptic('success');afterPhoto(p.adult,()=>{show(`<div class="eyebrow">✳ ${misses.size?'Теперь угадали!':'Верно! +1 балл'}</div><h2>${esc(p.full)}</h2>${teacherStatus(p)}${p.demo?'<small>Демонстрационный герой</small>':''}<div class="photos">${photo(p,false,index)}${photo(p,true,index)}</div><div class="quote"><p class="project-intro">${esc(projectIntro)}</p>${recommendation(p)}</div><button class="primary" onclick="next(this)">${index===people.length-1?'Узнать результат':'Следующий герой'} →</button>`);confetti()},button)}
function next(button){if(transitioning)return;index++;misses=new Set();solved=false;if(index>=people.length){finish();return}warmAround(index);afterPhoto(people[index].child,question,button)}
function confetti(){for(let i=0;i<45;i++){let el=document.createElement('i');el.className='confetti';el.style.cssText=`left:${Math.random()*100}vw;background:${['#ffffff','#79bdff','#d8ac55'][i%3]};--drift:${Math.random()*160-80}px;animation-delay:${Math.random()*.35}s`;document.body.append(el);setTimeout(()=>el.remove(),2000)}}
// Synthetic score distribution, for layout testing only. No real participant data.
const demoCounts=[1,1,2,3,4,6,8,12,16,18,16,14,10,8,5,3,2];
function demoPercentile(s){return Math.round(100*demoCounts.slice(0,s).reduce((a,b)=>a+b,0)/demoCounts.reduce((a,b)=>a+b,0))}
function finish(){show(`<div class="eyebrow">Фотоальбом открыт!</div><h2>Ваш результат</h2><div class="score">${score}/${people.length}</div><p>Столько преподавателей вы узнали с первой попытки.</p><div class="percentile"><strong>${demoPercentile(score)>0?'Лучше, чем '+demoPercentile(score)+'% участников': 'Продолжайте знакомиться с героями!'}</strong><small>Пример на условной выборке. Реальных данных участников пока нет.</small></div><button class="primary" onclick="share()">Поделиться результатом ↗</button><button onclick="album()">Посмотреть все фотографии и советы →</button><button onclick="start(this)">Пройти ещё раз</button>${credits()}`)}
function share(){let url='https://t.me/hse_media_interactive_bot?startapp';let text=`Я угадал(а) ${score} из ${people.length} преподавателей Института медиа с первой попытки! Когда ёлки были большими — попробуйте и вы.`;let link='https://t.me/share/url?url='+encodeURIComponent(url)+'&text='+encodeURIComponent(text);if(tg?.initData){try{tg.openTelegramLink(link);return}catch(e){console.warn('Telegram share unavailable:',e)}}window.open(link,'_blank','noopener')}
function album(){show(`<div class="eyebrow">Все герои</div><h2>Семейный фотоальбом медиа</h2><p class="project-intro album-intro">${esc(projectIntro)}</p>${people.map((p,i)=>`<article class="album"><h3>${esc(p.full)}</h3>${teacherStatus(p)}${p.demo?'<small>Демонстрационный герой</small>':''}<div class="photos">${photo(p,false,i,true)}${photo(p,true,i,true)}</div><div class="album-tip">${recommendation(p)}</div></article>`).join('')}<button class="primary" onclick="finish()">Вернуться к результату</button>${credits()}`)}home();warmAround(0);warmAll();
// The quiz renders before loading the optional Telegram SDK.
if(window.Telegram?.WebApp){initTelegram()}else{try{const sdk=document.createElement('script');sdk.src='https://telegram.org/js/telegram-web-app.js';sdk.async=true;sdk.onload=initTelegram;document.head.appendChild(sdk)}catch(e){console.warn('Telegram SDK unavailable:',e)}}
