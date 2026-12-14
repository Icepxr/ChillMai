// CHILLMAI light / dark switch (Claude, Dec 2026). The inline script in each page's <head> sets html.dark before the first paint;
// this file adds the round button to the header, remembers the choice (localStorage cm-theme) and fires 'cm:theme' on document
// so the map can change its own colours. With no saved choice the page follows the system setting, also when it changes.
;(()=>{
const root=document.documentElement,KEY='cm-theme',sys=matchMedia('(prefers-color-scheme: dark)')
const MOON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>'
const SUN='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-17.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>'
const saved=()=>{try{return localStorage.getItem(KEY)}catch(e){return null}}
const btn=Object.assign(document.createElement('button'),{type:'button',className:'theme-btn'})
function set(dark,save){
 root.classList.toggle('dark',dark)
 if(save)try{localStorage.setItem(KEY,dark?'dark':'light')}catch(e){}
 btn.innerHTML=dark?SUN:MOON;btn.title=dark?'เปลี่ยนเป็นโหมดสว่าง':'เปลี่ยนเป็นโหมดมืด'
 btn.setAttribute('aria-label',btn.title);btn.setAttribute('aria-pressed',String(dark))
 document.dispatchEvent(new CustomEvent('cm:theme',{detail:{dark}}))
}
btn.onclick=()=>set(!root.classList.contains('dark'),true)
sys.addEventListener?.('change',e=>{if(!saved())set(e.matches,false)})
// main map: before the CSV button; other pages: at the end of the header links
const host=document.querySelector('.site nav')||document.querySelector('header')
const csv=host&&host.querySelector(':scope>a[download]')
if(host)csv?host.insertBefore(btn,csv):host.appendChild(btn)
set(root.classList.contains('dark'),false)
window.isDark=()=>root.classList.contains('dark')
})()
