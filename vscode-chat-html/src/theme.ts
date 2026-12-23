export const style = `
:root{color-scheme:light dark;--page:#f8faf9;--panel:#fff;--subtle:#f1f5f3;--user:#eaf4ef;--ink:#192823;--muted:#51665e;--line:#d7e3de;--accent:#17694f;--badge:#e3f2ea;--keyword:#852360;--literal:#8a3900;--string:#17694f;--mono:ui-monospace,SFMono-Regular,Consolas,monospace}
@media(prefers-color-scheme:dark){:root{--page:#121a17;--panel:#18231e;--subtle:#202e27;--user:#203a2e;--ink:#e6f0ea;--muted:#a6bcb0;--line:#34473c;--accent:#86dcb6;--badge:#223d31;--keyword:#f2a9d7;--literal:#ffc48c;--string:#9fe1b5}}
*{box-sizing:border-box}body{margin:0;background:var(--page);color:var(--ink);font:16px/1.72 system-ui,"Microsoft YaHei UI",sans-serif;overflow-wrap:anywhere}
a{color:var(--accent);text-underline-offset:.2em}.local-link{color:var(--muted);text-decoration:underline dotted}:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.masthead{background:var(--panel);border-bottom:1px solid var(--line)}.masthead-inner{max-width:1176px;margin:auto;padding:13px 28px;display:flex;align-items:center;justify-content:space-between;gap:12px}
.brand{font-size:.95rem;font-weight:750;display:flex;align-items:center;gap:9px}.brand-mark,.assistant-mark{display:inline-grid;place-items:center;width:32px;height:32px;background:var(--badge);color:var(--accent);border-radius:9px}.brand-mark svg{width:19px;height:19px}.offline{color:var(--muted);font-size:.78rem}.offline:before{content:'●';color:var(--accent);margin-right:.5em}
.shell{max-width:1176px;margin:auto;padding:32px 28px 64px;display:grid;grid-template-columns:224px minmax(0,1fr);grid-template-areas:'hero hero' 'rail thread';gap:28px 44px}
.hero{grid-area:hero;padding:6px 0 27px;border-bottom:1px solid var(--line)}.kicker{color:var(--accent);font:650 .73rem/1.4 var(--mono);letter-spacing:.1em}.hero h1{max-width:28ch;margin:9px 0 12px;font-size:clamp(26px,4vw,43px);line-height:1.22;letter-spacing:-.035em;text-wrap:pretty}
.meta,.muted{color:var(--muted);font-size:.8rem}.session-meta,.turn-head,.answer-meta{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px}.count,.round{color:var(--accent);background:var(--badge);font:650 .73rem/1.4 var(--mono);border-radius:6px;padding:4px 7px;white-space:nowrap}
.rail{grid-area:rail;position:sticky;top:20px;align-self:start;min-width:0}.outline>summary,.disclosure>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:10px;font-size:.83rem;font-weight:650}.outline>summary::-webkit-details-marker,.disclosure>summary::-webkit-details-marker{display:none}
.outline>summary{min-height:36px;justify-content:space-between}.outline>summary:after,.disclosure>summary:before{content:'';width:7px;height:7px;flex:none;border:solid var(--muted);border-width:0 1.5px 1.5px 0;transform:rotate(-45deg)}.outline[open]>summary:after,.disclosure[open]>summary:before{transform:rotate(45deg)}
nav{max-height:min(65vh,680px);overflow:auto;scrollbar-width:thin}nav ol{padding:0 4px 4px 0;margin:6px 0;display:grid;gap:3px;list-style:none}nav a{display:grid;grid-template-columns:auto minmax(0,1fr);gap:9px;padding:8px 9px;border-radius:8px;color:var(--muted);font-size:.82rem;line-height:1.48;text-decoration:none}nav a:hover{background:var(--subtle);color:var(--ink)}nav a[aria-current]{background:var(--badge);color:var(--accent);font-weight:650}.nav-number{font:.75rem/1.6 var(--mono);color:var(--accent)}.nav-label{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
main{grid-area:thread;min-width:0}article{padding-bottom:27px;margin-bottom:26px;border-bottom:1px solid var(--line);scroll-margin-top:18px}.user-message{width:fit-content;max-width:84%;min-width:0;margin-inline-start:auto}.user-message .turn-head{justify-content:flex-end}.turn-head{font-size:.88rem}.permalink{color:var(--muted);font-size:.78rem;text-decoration:none;padding:4px 7px;border-radius:6px}.permalink:hover{background:var(--subtle);color:var(--accent)}
.prompt{background:var(--user);border:1px solid var(--line);border-radius:16px 4px 16px 16px;padding:12px 17px;margin:8px 0 17px}.answer-head{margin-top:18px}.assistant-mark{width:29px;height:29px}.response{min-width:0}.response>:first-child{margin-top:10px}.prompt>:first-child,.detail-body>:first-child{margin-top:0}.prompt>:last-child,.detail-body>:last-child,.response>:last-child{margin-bottom:0}
.response :is(h1,h2,h3,h4),.prompt :is(h1,h2,h3){line-height:1.35;letter-spacing:-.015em;margin:1.25em 0 .45em}.response h1,.prompt h1{font-size:1.48rem}.response h2,.prompt h2{font-size:1.3rem}.response h3,.prompt h3{font-size:1.13rem}p,ul,ol{margin:.65em 0}
.disclosure{margin:7px 0;border:1px solid var(--line);border-radius:8px;background:var(--panel)}.disclosure>summary{padding:7px 11px}.disclosure>summary:hover{background:var(--subtle);border-radius:7px}.detail-body{border-top:1px solid var(--line);padding:10px 14px;font-size:.9rem;scroll-margin-top:18px}.tool.child{margin-inline-start:17px}.tool-state{color:var(--muted);font-size:.74rem;font-weight:500;margin-inline-start:.6em}.steps{border:0;background:transparent}.steps>.detail-body{border-top:0;border-inline-start:2px solid var(--line);padding:1px 0 1px 12px;margin-inline-start:13px}
.tool-payload{margin-top:12px;min-width:0}.tool-payload h4{font-size:.87rem;margin:0 0 5px}.tool-payload h5{font:600 .8rem var(--mono);margin:8px 0}.tool-payload .code-block{margin:5px 0 9px}.tool-payload pre{max-height:28rem}
code{font-family:var(--mono)}:not(pre)>code{background:var(--subtle);padding:.12em .3em;border-radius:4px;font-size:.88em}blockquote{border-inline-start:3px solid var(--line);margin:.85em 0;padding:.1em .9em;color:var(--muted);background:var(--subtle);border-radius:0 7px 7px 0}
.table-scroll{overflow:auto;margin:14px 0;border:1px solid var(--line);border-radius:9px;background:var(--panel)}table{width:100%;border-collapse:collapse;text-align:left;font-size:.89rem}td,th{padding:8px 12px;min-width:6ch;vertical-align:top}th{background:var(--subtle);font-weight:650}tbody tr{border-top:1px solid var(--line)}
.code-block{margin:13px 0;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--panel)}.code-bar{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:5px 11px 5px 15px;color:var(--muted);background:var(--subtle);border-bottom:1px solid var(--line);font:600 .77rem/1.4 var(--mono)}.code-block pre{overflow:auto;margin:0;padding:13px 15px;white-space:pre;font-size:.86rem;line-height:1.6;tab-size:4}.copy-code{cursor:pointer;font:600 .79rem/1.4 system-ui,sans-serif;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:5px 9px;min-height:30px}.copy-code:hover{color:var(--accent);border-color:var(--accent)}
.hljs-keyword,.hljs-selector-tag,.hljs-type{color:var(--keyword);font-weight:600}.hljs-string,.hljs-attr,.hljs-regexp{color:var(--string)}.hljs-number,.hljs-literal,.hljs-symbol{color:var(--literal)}.hljs-comment,.hljs-quote{color:var(--muted)}.hljs-title,.hljs-built_in,.hljs-variable,.hljs-meta{color:var(--accent)}
.chat-image{display:block;max-width:100%;max-height:70vh;object-fit:contain;margin:9px 0;border:1px solid var(--line);border-radius:8px}article:target .round{background:var(--accent);color:var(--page)}.disclosure:has(>.detail-body:target){outline:2px solid var(--accent)}.end-note{text-align:center}
@media(max-width:760px){.masthead-inner{padding:10px 16px}.shell{grid-template-columns:minmax(0,1fr);grid-template-areas:'hero' 'rail' 'thread';padding:22px 16px 40px;gap:16px}.hero{padding:0 0 17px}.rail{position:static}.outline{border:1px solid var(--line);border-radius:8px;background:var(--panel);padding:3px 11px}nav{max-height:14rem}.user-message{max-width:92%}.prompt{padding:10px 13px}}
`;

export const interaction = `
const outline=document.querySelector('.outline');
const compact=window.matchMedia('(max-width:760px)');
const fit=()=>outline.open=!compact.matches;
fit();compact.addEventListener('change',fit);
const links=[...outline.querySelectorAll('nav a')];
function mark(){const id=document.getElementById(location.hash.slice(1))?.closest('article')?.id;
  links.forEach((a,i)=>{if(id?a.hash==='#'+id:i===0)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');});}
mark();window.addEventListener('hashchange',mark);
outline.addEventListener('click',e=>{if(compact.matches&&e.target.closest('nav a'))outline.open=false;});
const timeouts=new WeakMap();
for(const button of document.querySelectorAll('.copy-code'))button.hidden=false;
document.addEventListener('click',async e=>{
  const button=e.target.closest('.copy-code');if(!button)return;
  const code=button.closest('.code-block').querySelector('code');let copied=false;
  try{await navigator.clipboard.writeText(code.textContent);copied=true;}
  catch{const range=document.createRange();range.selectNodeContents(code);const selection=window.getSelection();
    selection.removeAllRanges();selection.addRange(range);try{copied=document.execCommand('copy');}catch{}
    if(copied)selection.removeAllRanges();}
  button.textContent=copied?'已复制':'已选中，请按 Ctrl+C / ⌘C';
  clearTimeout(timeouts.get(button));timeouts.set(button,setTimeout(()=>button.textContent='复制代码',2400));
});
`;