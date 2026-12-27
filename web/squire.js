// The Knight's Squire wears its own gear. Neither a build code nor Path of Building holds it, so you paste each item
// and it is kept on this PC. Nothing here is calculated: there is no damage model for the Squire.
// shortcut: one set for all builds (a build code has no lasting id to file it under).
const SQUIRE=['Weapon 1','Weapon 2','Helmet','Body Armour','Gloves','Boots'].map(s=>'Squire '+s);
const MELEE=['Claw','Dagger','OneHandSword','OneHandAxe','OneHandMace','Spear','Flail','TwoHandSword','TwoHandAxe','TwoHandMace','Warstaff'];
const SHIELDS=['TowerShield','Targe','Buckler','CrestShield'];

// why an item of this class cannot go in this slot; '' when it can, or when the base is unknown
function squireReason(slot,cls){
  if(!cls)return '';
  const s=slot.replace('Squire ','');
  if(s==='Weapon 1')return MELEE.includes(cls)?'':'The Squire only uses melee weapons, not talismans.';
  if(s==='Weapon 2')return MELEE.includes(cls)||SHIELDS.includes(cls)?'':'The Squire only uses melee weapons or a shield here.';
  return cls===s.replace(' ','')?'':`That item is not ${/s$/.test(s)?'':'a '}${s.toLowerCase()}.`;
}

// text copied in game (or from Path of Building) as the lines the item card reads; null when it is not an item
function squireLines(text){
  const all=String(text||'').split('\n').map(l=>l.trim()).filter(l=>l&&!/^-+$/.test(l));
  if(!all.some(l=>/^Rarity:/i.test(l)))return null;
  const own=all.some(l=>/^Implicits:/i.test(l)), out=[], fixed=[], mods=[];
  for(const l of all.slice(all.findIndex(l=>/^Rarity:/i.test(l)))){
    if(own){out.push(l);continue}
    const q=l.match(/^Quality[^:]*:\s*\+?(\d+)/i);
    if(q){out.push('Quality: '+q[1]);continue}
    if(/^(Rarity|Item Level):/i.test(l)){out.push(l);continue}
    if(/^Grants Skill:/i.test(l)){fixed.push(l.replace(/\s*\(implicit\)$/i,''));continue}
    if(/^[A-Za-z ()']+:/.test(l)||/^Requires\b/i.test(l))continue; // properties and requirements: the card works them out
    const tag=(l.match(/\((implicit|rune|enchant)\)$/i)||[])[1];
    if(tag)fixed.push((tag==='implicit'?'':`{${tag.toLowerCase()}}`)+l.replace(/\s*\([a-z]+\)$/i,''));
    else if(/^(Corrupted|Mirrored)$/i.test(l))continue;
    else mods.push(l.replace(/^(.*?)\s*\((desecrated|crafted|fractured)\)$/i,(_,m,t)=>`{${t.toLowerCase()}}${m}`));
  }
  if(own)return out;
  // names come first; whatever is left over after them is the item's own mods
  const names=mods.splice(0,/^Rarity:\s*(rare|unique)/i.test(out[0])?2:1);
  return [out[0],...names,...out.slice(1),'Implicits: '+fixed.length,...fixed,...mods];
}

if(typeof module!=='undefined')module.exports={squireReason,squireLines};
else{
  const load=()=>{try{return JSON.parse(localStorage.getItem('squire'))||{}}catch(e){return {}}};
  window.squireGear=()=>/SquireCompanionPlayer/.test(window.XML||'')?Object.fromEntries(SQUIRE.map(s=>[s,squireLines(load()[s])])):{};

  const box=document.createElement('dialog'); box.className='sqbox'; document.body.append(box);
  const card=(t,head)=>`<div><h4>${head}</h4>${t?`<div class="tip">${t.html}</div>`:'<p class="hint">Nothing yet.</p>'}</div>`;
  function openSquire(slot){ // not "open": a function in this block also replaces window.open
    const now=squireLines(load()[slot]), cur=now&&tip(now);
    // the stats on the item you have, to search for more of
    const stats=(now||[]).map(l=>clean(l)).map(text=>({id:TS[modNorm(text)],text,v:nums(text)})).filter(m=>m.id&&!/^Rarity/.test(m.text));
    box.setAttribute('aria-label',slot);
    box.innerHTML=`<h3>${esc(slot)}</h3><textarea aria-label="Item text" rows="6" placeholder="Copy the item in game (Ctrl+C) and paste it here"></textarea><p class="err" role="status"></p>
      <div class="cmp">${card(cur,'Wearing')}<div class="new"></div></div>
      ${stats.length?`<fieldset><legend>Search trade for</legend>${stats.map((m,i)=>`<label><input type="checkbox" value="${i}" checked> ${esc(m.text)}</label>`).join('')}</fieldset>`:''}
      <p class="hint">Path of Building does not calculate the Squire, so there is no damage figure.</p>
      <div class="go"><button type="button" class="btn primary" data-save disabled>${cur?'Wear the new item':'Save'}</button>${stats.length?'<a class="btn" data-trade target="_blank" rel="noopener noreferrer">View on trade</a>':''}${cur?'<button type="button" class="btn" data-remove>Remove</button>':''}<button type="button" class="btn" data-shut>Close</button></div>`;
    const area=box.querySelector('textarea'), save=box.querySelector('[data-save]'), link=box.querySelector('[data-trade]');
    const keep=text=>{const all=load();if(text)all[slot]=text;else delete all[slot];localStorage.setItem('squire',JSON.stringify(all));box.close();drawInv()};
    area.oninput=()=>{
      const lines=squireLines(area.value), t=lines&&tip(lines), bs=t&&baseFor(t.name,t.base);
      const why=!area.value.trim()?'':!t?"That is not an item's text.":squireReason(slot,bs&&bs[0]);
      box.querySelector('.err').textContent=why; save.disabled=!t||!!why;
      box.querySelector('.new').innerHTML=t?card(t,'New'):'';
    };
    const search=()=>{
      const on=[...box.querySelectorAll('fieldset input:checked')].map(c=>stats[c.value]);
      const q={status:{option:'securable'},stats:[{type:'and',filters:on.map(m=>m.v.length===1?{id:m.id,value:{min:m.v[0]}}:{id:m.id})}]};
      const cat=CAT[(baseFor(cur.name,cur.base)||[])[0]]; if(cat)q.filters={type_filters:{filters:{category:{option:cat}}}};
      link.href=`https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(LEAGUE)}/${gzB64(JSON.stringify(q))}`;
    };
    if(link){box.querySelector('fieldset').onchange=search;search()}
    save.onclick=()=>keep(area.value);
    box.querySelector('[data-shut]').onclick=()=>box.close();
    const rm=box.querySelector('[data-remove]'); if(rm)rm.onclick=()=>keep('');
    box.showModal();
  }
  const slotOf=e=>!e.target.closest('.tip,.sqbox')&&e.target.closest('.slot[data-slot^="Squire "]');
  document.addEventListener('click',e=>{const s=slotOf(e);if(s)openSquire(s.dataset.slot)});
  document.addEventListener('keydown',e=>{const s=(e.key==='Enter'||e.key===' ')&&slotOf(e);if(s){e.preventDefault();openSquire(s.dataset.slot)}});
}
