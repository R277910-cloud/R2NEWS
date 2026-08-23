const express = require('express');
const cors = require('cors');
const axios = require('axios');
const Parser = require('rss-parser');

const app = express();
const PORT = process.env.PORT || 3000;
const parser = new Parser({timeout: 12000, headers:{'User-Agent':'R2-News/1.0'}});
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

const sources = [
  {name:'في الجول', country:'مصر', url:'https://news.google.com/rss/search?q=site%3Afilgoal.com+%D9%83%D8%B1%D8%A9+%D9%82%D8%AF%D9%85&hl=ar&gl=EG&ceid=EG%3Aar'},
  {name:'يلا كورة', country:'مصر', url:'https://news.google.com/rss/search?q=site%3Ayallakora.com+%D9%83%D8%B1%D8%A9+%D9%82%D8%AF%D9%85&hl=ar&gl=EG&ceid=EG%3Aar'},
  {name:'اليوم السابع', country:'مصر', url:'https://news.google.com/rss/search?q=site%3Ayoum7.com+%D9%83%D8%B1%D8%A9+%D9%82%D8%AF%D9%85&hl=ar&gl=EG&ceid=EG%3Aar'},
  {name:'مصراوي', country:'مصر', url:'https://news.google.com/rss/search?q=site%3Amasrawy.com+%D9%83%D8%B1%D8%A9+%D9%82%D8%AF%D9%85&hl=ar&gl=EG&ceid=EG%3Aar'},
  {name:'الوطن', country:'مصر', url:'https://news.google.com/rss/search?q=site%3Aelwatannews.com+%D9%83%D8%B1%D8%A9+%D9%82%D8%AF%D9%85&hl=ar&gl=EG&ceid=EG%3Aar'},
  {name:'صدى البلد', country:'مصر', url:'https://news.google.com/rss/search?q=site%3Aelbalad.news+%D9%83%D8%B1%D8%A9+%D9%82%D8%AF%D9%85&hl=ar&gl=EG&ceid=EG%3Aar'},
  {name:'BBC Sport', country:'أوروبا', url:'https://news.google.com/rss/search?q=site%3Abbc.com%2Fsport+football&hl=en&gl=US&ceid=US%3Aen'},
  {name:'ESPN', country:'أوروبا', url:'https://news.google.com/rss/search?q=site%3Aespn.com%2Fsoccer+football&hl=en&gl=US&ceid=US%3Aen'},
  {name:'Sky Sports', country:'أوروبا', url:'https://news.google.com/rss/search?q=site%3Askysports.com+football&hl=en&gl=US&ceid=US%3Aen'},
  {name:'GOAL', country:'أوروبا', url:'https://news.google.com/rss/search?q=site%3Agoal.com+football&hl=en&gl=US&ceid=US%3Aen'},
  {name:'Al Jazeera Sport', country:'عالمي', url:'https://news.google.com/rss/search?q=site%3Aaljazeera.com%2Fsports+football&hl=en&gl=US&ceid=US%3Aen'}
];

const scoreLeagues = [
  ['eng.1','الدوري الإنجليزي'], ['esp.1','الدوري الإسباني'], ['ita.1','الدوري الإيطالي'],
  ['ger.1','الدوري الألماني'], ['fra.1','الدوري الفرنسي'], ['ksa.1','الدوري السعودي'],
  ['egy.1','الدوري المصري'], ['uefa.champions','دوري أبطال أوروبا']
];

const cache = {news:{at:0,data:[]}, scores:{at:0,data:[]}};
const CACHE_MS = 90000;

function cleanTitle(t){ return (t||'').replace(/\s+-\s+(في الجول|يلا كورة|اليوم السابع|مصراوي|الوطن|صدى البلد|BBC Sport|ESPN|Sky Sports|GOAL).*$/i,'').trim(); }
function imageFromItem(item){
  return item.enclosure?.url || item['media:content']?.url || item['media:thumbnail']?.url || item.image?.url || null;
}
async function articleImage(url){
  if(!url) return null;
  try{
    const r=await axios.get(url,{timeout:7000,headers:{'User-Agent':'Mozilla/5.0 (R2 Football News)'}});
    const html=String(r.data||'');
    const m=html.match(/<meta[^>]+(?:property|name)=[\"'](?:og:image|twitter:image)[\"'][^>]+content=[\"']([^\"']+)[\"']/i) || html.match(/<meta[^>]+content=[\"']([^\"']+)[\"'][^>]+(?:property|name)=[\"'](?:og:image|twitter:image)[\"']/i);
    return m ? m[1].replace(/&amp;/g,'&') : null;
  }catch{return null;}
}
function fallbackImage(country){
  const q=country==='مصر'?'Egypt football stadium':country==='أوروبا'?'European football stadium':'football stadium';
  return 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?auto=format&fit=crop&w=1200&q=80';
}
async function translate(text){
  if(!text) return '';
  if(/[\u0600-\u06FF]/.test(text)) return text;
  try {
    const r = await axios.get('https://translate.googleapis.com/translate_a/single',{params:{client:'gtx',sl:'auto',tl:'ar',dt:'t',q:text},timeout:7000});
    return (r.data?.[0]||[]).map(x=>x?.[0]||'').join('') || text;
  } catch { return text; }
}
async function fetchFeed(src){
  try {
    const feed = await parser.parseURL(src.url);
    const rows = await Promise.all((feed.items||[]).slice(0,10).map(async item=>({
      id: Buffer.from((item.guid||item.link||item.title||'')+'').toString('base64').slice(0,40),
      title: (src.country==='عالمي' || src.country==='أوروبا') ? await translate(cleanTitle(item.title)) : cleanTitle(item.title),
      originalTitle: (src.country==='عالمي' || src.country==='أوروبا') ? cleanTitle(item.title) : null,
      source: src.name, country: src.country, link:item.link, image:imageFromItem(item) || await articleImage(item.link) || fallbackImage(src.country),
      publishedAt: item.isoDate || item.pubDate || new Date().toISOString(),
      description: (item.contentSnippet||item.content||'').replace(/<[^>]*>/g,'').slice(0,220)
    })));
    return rows;
  } catch(e){ return []; }
}

async function getNews(){
  if(Date.now()-cache.news.at<CACHE_MS && cache.news.data.length) return cache.news.data;
  const chunks = await Promise.all(sources.map(fetchFeed));
  let all = chunks.flat().filter(x=>x.link && x.title);
  const seen = new Set();
  all = all.filter(x=>{ const k=x.link; if(seen.has(k)) return false; seen.add(k); return true; });
  all.sort((a,b)=>new Date(b.publishedAt)-new Date(a.publishedAt));
  cache.news={at:Date.now(),data:all.slice(0,80)};
  return cache.news.data;
}

async function getScores(){
  if(Date.now()-cache.scores.at<CACHE_MS && cache.scores.data.length) return cache.scores.data;
  const today = new Date().toISOString().slice(0,10).replace(/-/g,'');
  const results=[];
  for(const [league,name] of scoreLeagues){
    try{
      const u=`https://site.api.espn.com/apis/site/v2/sports/soccer/${league}/scoreboard?dates=${today}`;
      const r=await axios.get(u,{timeout:9000});
      for(const ev of (r.data?.events||[])){
        const c=ev.competitions?.[0]; const teams=c?.competitors||[];
        if(teams.length<2) continue;
        const home=teams.find(t=>t.homeAway==='home')||teams[0], away=teams.find(t=>t.homeAway==='away')||teams[1];
        results.push({id:ev.id,league:name,time:ev.date,status:ev.status?.type?.name||'',statusText:ev.status?.type?.shortDetail||ev.status?.type?.detail||'',home:home.team?.displayName||home.team?.name,away:away.team?.displayName||away.team?.name,homeScore:home.score??'-',awayScore:away.score??'-',homeLogo:home.team?.logo||null,awayLogo:away.team?.logo||null});
      }
    }catch{}
  }
  results.sort((a,b)=>new Date(a.time)-new Date(b.time));
  cache.scores={at:Date.now(),data:results};
  return results;
}

app.get('/api/news', async (req,res)=>{ res.json({updatedAt:new Date().toISOString(),items:await getNews()}); });
app.get('/api/matches', async (req,res)=>{ res.json({updatedAt:new Date().toISOString(),items:await getScores()}); });
app.get('/api/today', async (req,res)=>{
  const scores=await getScores();
  const now=Date.now();
  const relevant=scores.filter(m=>new Date(m.time).getTime()+4*3600000>now);
  res.json({updatedAt:new Date().toISOString(),match:relevant[0]||scores[0]||null});
});
app.get('/api/health',(req,res)=>res.json({ok:true,name:'R2 Football News',time:new Date().toISOString()}));
app.get('*',(req,res)=>res.sendFile(require('path').join(__dirname,'public','index.html')));
app.listen(PORT,()=>console.log(`R2 News running on ${PORT}`));
