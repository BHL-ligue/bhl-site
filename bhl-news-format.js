import {readRanking,createRankingElement} from './bhl-news-ranking-model.mjs?v=4';
import {readGrid,createGridElement} from './bhl-news-grid-model.mjs?v=1';
import {validBannerPath} from './bhl-news-banners.js?v=1';
export const ARTICLE_COLORS=['#191919','#626b75','#cc0000'];
const colorMap=new Map([['rgb(25,25,25)','#191919'],['rgb(98,107,117)','#626b75'],['rgb(204,0,0)','#cc0000'],...ARTICLE_COLORS.map(c=>[c,c])]);
export function articleColor(value){return colorMap.get(String(value).replace(/\s/g,'').toLowerCase())||null;}
// Render a deliberately small subset of rich article content, creating fresh DOM
// nodes. Only stored BHL images are allowed; event attributes, external images,
// raw HTML, scripts and unsafe URLs are removed.
const allowed=new Set(['P','BR','H2','H3','STRONG','B','EM','I','U','S','BLOCKQUOTE','UL','OL','LI','A','SPAN','IMG']);
const blocked=new Set(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','FORM','INPUT','BUTTON','TEXTAREA','TEMPLATE','VIDEO','AUDIO']);
export function safeLink(value){try{const u=new URL(String(value).trim());return ['https:','http:','mailto:'].includes(u.protocol)?u.href:null;}catch{return null;}}
export function richFragment(html){const parsed=new DOMParser().parseFromString(String(html),'text/html');const out=document.createDocumentFragment();
 function copy(source,parent){for(const child of source.childNodes){if(child.nodeType===3){parent.append(document.createTextNode(child.textContent.replace(/\u00a0/g,' ')));continue;}if(child.nodeType!==1||blocked.has(child.tagName))continue;
 if(child.tagName==='DIV'&&child.hasAttribute('data-bhl-ranking')){const value=readRanking(child.getAttribute('data-bhl-ranking'));if(value)parent.append(createRankingElement(value));continue;}
 if(child.tagName==='DIV'&&child.hasAttribute('data-bhl-grid')){const value=readGrid(child.getAttribute('data-bhl-grid'));if(value)parent.append(createGridElement(value));continue;}
 if(!allowed.has(child.tagName)){copy(child,parent);continue;}
 if(child.tagName==='IMG'&&validBannerPath(child.getAttribute('data-bhl-banner'))){const img=document.createElement('img');img.dataset.bhlBanner=child.getAttribute('data-bhl-banner');img.src=img.dataset.bhlBanner;img.alt=(child.getAttribute('alt')||'Bannière d’équipe').slice(0,200);img.className='bhl-team-banner';parent.append(img);continue;}
 if(child.tagName==='IMG'){const path=child.getAttribute('data-bhl-image');if(!/^[0-9a-f-]{36}\/[0-9a-f-]{36}[.]webp$/.test(path||''))continue;const img=document.createElement('img');img.dataset.bhlImage=path;img.alt=(child.getAttribute('alt')||'Photo de l’article').slice(0,200);img.className='bhl-inline-image';parent.append(img);continue;}
 const el=document.createElement(child.tagName.toLowerCase());
 if(child.tagName==='A'){const href=safeLink(child.getAttribute('href'));if(href){el.href=href;el.rel='noopener noreferrer';el.target='_blank';}}
 // The CSSOM parses values before this allowlist, rejecting invalid CSS syntax.
 const rawColor=child.style.color||child.getAttribute('data-bhl-color')||child.getAttribute('color')||'';const color=articleColor(rawColor);if(color){el.style.color=color;el.setAttribute('data-bhl-color',color);}
 const align=child.style.textAlign||[...child.classList].find(c=>/^ql-align-(center|right|justify)$/.test(c))?.slice(9);if(['left','center','right','justify'].includes(align))el.style.textAlign=align;
 copy(child,el);parent.append(el);
 }}copy(parsed.body,out);return out;}
export function cleanHTML(html){const holder=document.createElement('div');holder.append(richFragment(html));return holder.innerHTML;}
export function renderBody(target,body,format='plain'){target.classList.add('bhl-article-body');if(format==='html'){target.replaceChildren(richFragment(body));return;}const p=document.createElement('p');p.textContent=String(body);target.replaceChildren(p);}
