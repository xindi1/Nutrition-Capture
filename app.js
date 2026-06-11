const STORAGE_KEY = 'nutritionCaptureEntries.v1';
const THEME_KEY = 'nutritionCaptureTheme.v1';

const lexicon = {
  supplements: ['coq10','co q10','methylfolate','methyl folate','omega-3','omega 3','vitamin d3','d3','magnesium','creatine'],
  beverages: ['coffee','tea','green tea','matcha','water','gatorade','soda','milk','smoothie','juice','coconut water'],
  proteins: ['ground beef','beef','chicken','turkey','salmon','sardines','eggs','egg','greek yogurt','yogurt','cottage cheese','pork','beans','lentils','tofu','tuna'],
  plants: ['salad','greens','spinach','lettuce','zucchini','carrots','carrot','pumpkin','garlic','onion','red onion','beets','beet','cabbage','broccoli','cauliflower','mushrooms','mushroom','tomato','avocado','berries','strawberries','blueberries','banana','kiwi','apple','lemon','lime','cucumber','pepper','shallot','brussels sprouts','sweet potato'],
  fiber: ['oatmeal','oats','beans','lentils','chickpeas','barley','salad','vegetables','greens','berries','apple','sweet potato','black beans','kidney beans'],
  additions: ['cinnamon','cardamom','himalayan salt','salt','cocoa powder','cacao powder','honey','half and half','half-and-half','olive oil','balsamic vinegar','vinegar','pumpkin','lemon','lime','soy sauce','paprika','pepper']
};

const foodHints = [...new Set([...lexicon.proteins, ...lexicon.plants, ...lexicon.fiber])];
const allHints = [...new Set([...foodHints, ...lexicon.beverages, ...lexicon.supplements, ...lexicon.additions])];

const $ = id => document.getElementById(id);
let recognition = null;
let isRecording = false;

function normalize(text){ return (text || '').toLowerCase().replace(/[.,;:!?]/g,' ').replace(/\s+/g,' ').trim(); }
function titleCase(s){
  const map = { 'coq10':'CoQ10','co q10':'CoQ10','omega-3':'Omega-3','omega 3':'Omega-3','d3':'Vitamin D3','vitamin d3':'Vitamin D3','methylfolate':'Methylfolate','methyl folate':'Methylfolate','half and half':'Half-and-half','half-and-half':'Half-and-half' };
  return map[s] || s.split(' ').map(w => w.charAt(0).toUpperCase()+w.slice(1)).join(' ');
}
function includesTerm(text, term){ return new RegExp(`(^|\\s)${term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}($|\\s)`).test(text); }
function unique(arr){ return [...new Set(arr.filter(Boolean))]; }
function findTerms(text, terms){ const n = normalize(text); return unique(terms.filter(t => includesTerm(n, normalize(t))).map(titleCase)); }
function extractUnknownFoods(text){
  const n = normalize(text);
  const chunks = n.split(/\b(?:then|and then|plus|with|took|i had|i ate|i drank|for breakfast|for lunch|for dinner|fourth|fifth|third|second|first)\b/).map(s=>s.trim()).filter(Boolean);
  return chunks.flatMap(c => c.split(/\band\b|,/).map(x=>x.trim())).filter(x => x.length > 3 && x.length < 35 && !allHints.some(t => includesTerm(x, normalize(t)))).slice(0,6).map(titleCase);
}
function parseTranscript(text){
  const proteins = findTerms(text, lexicon.proteins);
  const plants = findTerms(text, lexicon.plants);
  const fiber = findTerms(text, lexicon.fiber);
  const beverages = findTerms(text, lexicon.beverages);
  const supplements = findTerms(text, lexicon.supplements);
  const additions = findTerms(text, lexicon.additions);
  const unknownFoods = extractUnknownFoods(text);
  const foods = unique([...proteins, ...plants, ...fiber, ...unknownFoods]);
  const scoreParts = {
    protein: proteins.length > 0,
    plants: plants.length >= 2 || plants.includes('Salad'),
    fiber: fiber.length > 0,
    hydration: beverages.some(b => ['Water','Tea','Green Tea','Matcha','Coconut Water'].includes(b)) || beverages.length > 0
  };
  let score = 0;
  if(scoreParts.protein) score += 25;
  if(scoreParts.plants) score += 25;
  if(scoreParts.fiber) score += 25;
  if(scoreParts.hydration) score += beverages.includes('Coffee') && beverages.length === 1 ? 15 : 25;
  const sweeteners = additions.filter(a => ['Honey'].includes(a));
  if(sweeteners.length > 1) score -= 5;
  score = Math.max(0, Math.min(100, score));
  return {foods, beverages, supplements, additions, score, scoreParts};
}
function loadEntries(){ return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); }
function saveEntries(entries){ localStorage.setItem(STORAGE_KEY, JSON.stringify(entries)); render(); }
function makeEntry(){
  const transcript = $('transcriptInput').value.trim();
  if(!transcript) return alert('Add a transcript or food note first.');
  return { id: crypto.randomUUID(), createdAt: new Date().toISOString(), meal: $('mealSelect').value, rawTranscript: transcript, observation: $('observationInput').value.trim(), parsed: parseTranscript(transcript) };
}
function saveEntry(){ const entries = loadEntries(); entries.unshift(makeEntry()); saveEntries(entries); $('transcriptInput').value=''; $('observationInput').value=''; renderPreview(); }
function renderPreview(){
  const parsed = parseTranscript($('transcriptInput').value || '');
  $('parsedPreview').innerHTML = parsedBox('Foods', parsed.foods) + parsedBox('Beverages', parsed.beverages) + parsedBox('Supplements', parsed.supplements) + parsedBox('Additions', parsed.additions) + `<div class="parsed-box"><h3>Stability Score</h3><p>${parsed.score || 0}/100</p><p class="muted">Protein, plants, fiber, hydration.</p></div>`;
}
function parsedBox(title, items){ return `<div class="parsed-box"><h3>${title}</h3>${items.length ? `<ul>${items.map(i=>`<li>${i}</li>`).join('')}</ul>` : '<p class="muted">None detected yet.</p>'}</div>`; }
function formatDate(iso){ return new Date(iso).toLocaleString([], {month:'short', day:'numeric', hour:'2-digit', minute:'2-digit'}); }
function renderEntries(entries){
  const list = $('entriesList'); list.innerHTML = '';
  if(!entries.length){ list.innerHTML = '<p class="muted">No entries yet. Capture one meal and it will appear here.</p>'; return; }
  const tmpl = $('entryTemplate');
  entries.forEach(e => {
    const node = tmpl.content.cloneNode(true);
    node.querySelector('.entry-title').textContent = e.meal;
    node.querySelector('.entry-meta').textContent = formatDate(e.createdAt);
    node.querySelector('.score-line').textContent = `Stability Score: ${e.parsed?.score ?? 0}/100`;
    node.querySelector('.raw').textContent = e.rawTranscript;
    const chips = unique([...(e.parsed?.foods||[]), ...(e.parsed?.beverages||[]), ...(e.parsed?.supplements||[])]);
    node.querySelector('.chips').innerHTML = chips.map(c=>`<span class="chip">${c}</span>`).join('');
    const obs = node.querySelector('.observation');
    obs.textContent = e.observation || '';
    if(!e.observation) obs.style.display = 'none';
    node.querySelector('.delete-btn').onclick = () => saveEntries(loadEntries().filter(x => x.id !== e.id));
    list.appendChild(node);
  });
}
function renderToday(entries){
  const now = new Date();
  $('todayLabel').textContent = now.toLocaleDateString([], {weekday:'long', month:'long', day:'numeric'});
  const today = entries.filter(e => new Date(e.createdAt).toDateString() === now.toDateString());
  const avg = today.length ? Math.round(today.reduce((s,e)=>s+(e.parsed?.score||0),0)/today.length) : null;
  $('todayScore').textContent = avg == null ? 'No score yet' : `${avg}/100 average`;
  ['breakfast','lunch','dinner'].forEach(m => $(m+'Pill').classList.toggle('done', today.some(e => e.meal.toLowerCase() === m)));
}
function renderInsights(entries){
  const since = Date.now() - 7*24*60*60*1000;
  const recent = entries.filter(e => new Date(e.createdAt).getTime() >= since);
  const count = {};
  recent.forEach(e => [...(e.parsed?.foods||[]), ...(e.parsed?.beverages||[]), ...(e.parsed?.supplements||[])].forEach(i => count[i]=(count[i]||0)+1));
  const top = Object.entries(count).sort((a,b)=>b[1]-a[1]).slice(0,10);
  $('insights').innerHTML = top.length ? `<div class="chips">${top.map(([k,v])=>`<span class="chip">${k} × ${v}</span>`).join('')}</div>` : '<p class="muted">Seven-day patterns will appear after a few entries.</p>';
}
function render(){ const entries = loadEntries(); renderToday(entries); renderEntries(entries); renderInsights(entries); renderPreview(); }
function exportFile(name, mime, text){ const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([text],{type:mime})); a.download=name; a.click(); URL.revokeObjectURL(a.href); }
function exportJson(){ exportFile(`nutrition-capture-${new Date().toISOString().slice(0,10)}.json`, 'application/json', JSON.stringify(loadEntries(), null, 2)); }
function exportCsv(){
  const rows = [['createdAt','meal','score','foods','beverages','supplements','additions','transcript','observation']];
  loadEntries().forEach(e => rows.push([e.createdAt,e.meal,e.parsed?.score||0,(e.parsed?.foods||[]).join('|'),(e.parsed?.beverages||[]).join('|'),(e.parsed?.supplements||[]).join('|'),(e.parsed?.additions||[]).join('|'),e.rawTranscript,e.observation||'']));
  const csv = rows.map(r => r.map(v => '"'+String(v).replaceAll('"','""')+'"').join(',')).join('\n');
  exportFile(`nutrition-capture-${new Date().toISOString().slice(0,10)}.csv`, 'text/csv', csv);
}
function importJson(file){ const reader = new FileReader(); reader.onload = () => { try { const incoming = JSON.parse(reader.result); if(!Array.isArray(incoming)) throw new Error(); saveEntries([...incoming, ...loadEntries()]); } catch { alert('Import failed. Use a JSON export from this app.'); } }; reader.readAsText(file); }
function initVoice(){
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if(!SpeechRecognition){ $('voiceStatus').textContent = 'Voice capture is not supported in this browser. Use iPhone dictation in the text box, or use Chrome/Safari if available.'; return; }
  recognition = new SpeechRecognition(); recognition.continuous = true; recognition.interimResults = true; recognition.lang = 'en-US';
  recognition.onresult = e => { let text=''; for(let i=e.resultIndex;i<e.results.length;i++) text += e.results[i][0].transcript; $('transcriptInput').value = ($('transcriptInput').value + ' ' + text).replace(/\s+/g,' ').trim(); renderPreview(); };
  recognition.onend = () => { isRecording=false; $('recordBtn').textContent='🎤 Start Voice Capture'; $('recordBtn').classList.remove('recording'); };
}
function toggleRecord(){ if(!recognition) return; if(isRecording){ recognition.stop(); } else { recognition.start(); isRecording=true; $('recordBtn').textContent='■ Stop Recording'; $('recordBtn').classList.add('recording'); } }
function init(){
  if(localStorage.getItem(THEME_KEY)==='light') document.documentElement.classList.add('light');
  $('themeToggle').onclick=()=>{ document.documentElement.classList.toggle('light'); localStorage.setItem(THEME_KEY, document.documentElement.classList.contains('light')?'light':'dark'); };
  $('saveBtn').onclick=saveEntry; $('parseBtn').onclick=renderPreview; $('clearBtn').onclick=()=>{$('transcriptInput').value=''; $('observationInput').value=''; renderPreview();};
  $('transcriptInput').addEventListener('input', renderPreview); $('exportJsonBtn').onclick=exportJson; $('exportCsvBtn').onclick=exportCsv; $('importFile').onchange=e=> e.target.files[0] && importJson(e.target.files[0]);
  $('recordBtn').onclick=toggleRecord; initVoice(); render();
  if('serviceWorker' in navigator) navigator.serviceWorker.register('service-worker.js').catch(()=>{});
}
init();
