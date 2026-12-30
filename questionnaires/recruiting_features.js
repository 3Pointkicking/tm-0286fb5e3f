/* 3PK Recruiting: distance / state filters + alumni map (draft, Dec 30 2026).
   Client-side only. Lookup data (school_coords.json, geo_lookup.json) loads only when a distance search is used.
   Leaflet (BSD-2-Clause, vendored in vendor/leaflet) and alumni_map.json load only when the Alumni Map tab is opened. */
(function(){
'use strict';
var d={origin:null,label:'',radius:'',sort:false,coords:null,geo:null,loading:null,msg:'',err:false,missing:0,userSort:false};

function hav(a,b,c,e){
  var R=3958.7613,t=Math.PI/180;
  var dLat=(c-a)*t,dLng=(e-b)*t;
  var x=Math.sin(dLat/2)*Math.sin(dLat/2)+Math.cos(a*t)*Math.cos(c*t)*Math.sin(dLng/2)*Math.sin(dLng/2);
  return 2*R*Math.asin(Math.min(1,Math.sqrt(x)));
}
function normPlace(s){
  return String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[.'\u2019]/g,'').replace(/\s+/g,' ').trim();
}
function loadDistData(){
  if(d.loading) return d.loading;
  d.loading=Promise.all([
    fetch('school_coords.json').then(function(r){if(!r.ok)throw new Error('coords '+r.status);return r.json();}),
    fetch('geo_lookup.json').then(function(r){if(!r.ok)throw new Error('lookup '+r.status);return r.json();})
  ]).then(function(res){
    d.coords=res[0].coords||{};
    var g=res[1],z=g.zip,zip={},prev=0,lat=0,lng=0;
    for(var i=0;i<z.d.length;i++){
      prev+=z.d[i];lat+=z.a[i];lng+=z.o[i];
      zip[String(prev).padStart(5,'0')]=[lat/1000,lng/1000];
    }
    var places={};
    Object.keys(g.places).forEach(function(s){
      var p=g.places[s],m={};
      for(var j=0;j<p.n.length;j++) m[normPlace(p.n[j])]=[p.a[j],p.o[j]];
      places[s]=m;
    });
    var stName={};
    Object.keys(g.states).forEach(function(ab){stName[g.states[ab].toLowerCase()]=ab;});
    d.geo={zip:zip,places:places,stName:stName,states:g.states};
    return true;
  }).catch(function(e){d.loading=null;throw e;});
  return d.loading;
}
function stateAbbr(s){
  s=String(s||'').trim().replace(/\.$/,'');
  if(!s) return '';
  var up=s.toUpperCase();
  if(d.geo.states[up]) return up;
  return d.geo.stName[s.toLowerCase()]||'';
}
/* returns {ok:true,lat,lng,label} or {ok:false,msg} */
function geocode(q){
  q=String(q||'').trim();
  var mz=q.match(/^(\d{5})(?:-\d{4})?$/);
  if(mz){
    var c=d.geo.zip[mz[1]];
    return c?{ok:true,lat:c[0],lng:c[1],label:'ZIP '+mz[1]}:{ok:false,msg:'ZIP '+mz[1]+' was not found. Check the ZIP code.'};
  }
  if(/^\d+$/.test(q)) return {ok:false,msg:'Enter a 5-digit ZIP code.'};
  var city=q,stp='';
  var parts=q.split(',');
  if(parts.length>=2){city=parts.slice(0,-1).join(',');stp=parts[parts.length-1];}
  else{
    var w=q.split(/\s+/);
    if(w.length>=2){
      var last=w[w.length-1],ab=stateAbbr(last);
      if(ab){stp=last;city=w.slice(0,-1).join(' ');}
      else if(w.length>=3){
        var two=w.slice(-2).join(' ');ab=stateAbbr(two);
        if(ab){stp=two;city=w.slice(0,-2).join(' ');}
      }
    }
  }
  var cn=normPlace(city);
  if(!cn) return {ok:false,msg:'Enter a ZIP code or a city.'};
  if(stp){
    var st=stateAbbr(stp);
    if(!st) return {ok:false,msg:'"'+stp.trim()+'" is not a U.S. state. Try "City, ST", e.g. Austin, TX.'};
    var hit=d.geo.places[st]&&d.geo.places[st][cn];
    if(!hit && /^st /.test(cn)) hit=d.geo.places[st][cn.replace(/^st /,'saint ')];
    if(!hit && /^saint /.test(cn)) hit=d.geo.places[st][cn.replace(/^saint /,'st ')];
    return hit?{ok:true,lat:hit[0],lng:hit[1],label:city.trim()+', '+st}:{ok:false,msg:'Could not find '+city.trim()+', '+st+'. Check the spelling or use a ZIP code.'};
  }
  var found=[];
  Object.keys(d.geo.places).forEach(function(s){var h=d.geo.places[s][cn];if(h)found.push([s,h]);});
  if(found.length===1) return {ok:true,lat:found[0][1][0],lng:found[0][1][1],label:city.trim()+', '+found[0][0]};
  if(found.length>1) return {ok:false,msg:'More than one place is named '+city.trim()+'. Add a state, e.g. '+city.trim()+', '+found.slice(0,3).map(function(f){return f[0];}).join(' / ')+'.'};
  return {ok:false,msg:'Could not find "'+q+'". Try "City, ST" (e.g. Austin, TX) or a 5-digit ZIP code.'};
}
function schoolLL(s){var c=d.coords&&d.coords[s.school];return c||null;}
function distOf(s){
  if(!d.origin) return null;
  var c=schoolLL(s);if(!c) return null;
  return hav(d.origin.lat,d.origin.lng,c[0],c[1]);
}

/* ---- hook into existing filter ---- */
var _pf=pf;
pf=function(s){
  if(!_pf(s)) return false;
  if(d.origin&&d.radius){
    var x=distOf(s);
    if(x==null||x>Number(d.radius)) return false;
  }
  return true;
};
var _render=render;
render=function(){
  _render();
  afterRender();
};

function cardName(card){
  var n=card.querySelector('.name');if(!n) return '';
  return Array.prototype.filter.call(n.childNodes,function(x){return x.nodeType===3;}).map(function(x){return x.textContent;}).join('').trim()||n.textContent.trim();
}
function afterRender(){
  var note=$('#distnote');
  var T=D.filter(function(s){return s.tdiv===st.tab;});
  d.missing=d.coords?T.filter(function(s){return !schoolLL(s);}).length:0;
  if(note){
    var txt='';
    if(d.msg) txt=d.msg;
    else if(d.origin){
      txt='Distances are straight-line miles from '+d.label+'.';
      if(d.radius) txt+=' Showing schools within '+d.radius+' miles.';
      if(d.missing) txt+=' '+d.missing+' '+st.tab+' school'+(d.missing===1?' has':'s have')+' no map location and '+(d.missing===1?'is':'are')+' left out of distance results.';
    }
    note.textContent=txt;
    note.classList.toggle('err',!!d.err);
  }
  if(!d.origin||!d.coords) return;
  var byName={};
  D.forEach(function(s){byName[s.school]=s;});
  var list=$('#list');
  var cards=Array.prototype.slice.call(list.querySelectorAll('.card'));
  cards.forEach(function(c){
    var s=byName[cardName(c)];
    var x=s?distOf(s):null;
    c._dist=x;
    if(x!=null){
      var info=c.querySelector('.info');
      if(info&&!c.querySelector('.distmi')){
        var b=document.createElement('div');
        b.className='distmi';
        b.textContent=(x<10?x.toFixed(1):Math.round(x))+' mi from '+d.label;
        var meta=info.querySelector('.meta');
        if(meta&&meta.nextSibling) info.insertBefore(b,meta.nextSibling); else info.appendChild(b);
      }
    }
  });
  if(d.sort){
    var sorted=cards.slice().sort(function(a,b){return (a._dist==null?1e9:a._dist)-(b._dist==null?1e9:b._dist);});
    var sec=document.createElement('section');
    sec.className='conf distsorted';
    var h=document.createElement('h2');
    h.innerHTML='Nearest first <span class="dv">'+esc(d.label)+'</span><small>'+sorted.length+'</small>';
    var grid=document.createElement('div');grid.className='grid';
    sorted.forEach(function(c){grid.appendChild(c);});
    sec.appendChild(h);sec.appendChild(grid);
    list.innerHTML='';list.appendChild(sec);
  }
}

function setMsg(m,err){d.msg=m||'';d.err=!!err;var n=$('#distnote');if(n){n.textContent=d.msg;n.classList.toggle('err',d.err);}}

function applyLocation(){
  var q=$('#near').value.trim();
  if(!q){clearLocation(false);return;}
  setMsg('Looking up '+q+'\u2026',false);
  loadDistData().then(function(){
    var r=geocode(q);
    if(!r.ok){
      d.origin=null;d.label='';
      render();setMsg(r.msg,true);
      return;
    }
    d.origin={lat:r.lat,lng:r.lng};d.label=r.label;d.msg='';d.err=false;
    if(!d.userSort) d.sort=true;
    $('#distsort').checked=d.sort;
    render();
  }).catch(function(){
    d.origin=null;render();setMsg('Distance lookup could not load. Check your connection and try again.',true);
  });
}
function clearLocation(clearInput){
  d.origin=null;d.label='';d.msg='';d.err=false;
  if(clearInput!==false) $('#near').value='';
  if(!d.userSort) d.sort=false;
  $('#distsort').checked=d.sort;
  render();
}

function syncStateBar(){
  var a=$('#f-st'),b=$('#stbar');
  if(!a||!b) return;
  if(b.options.length<=1){
    Array.prototype.slice.call(a.options).forEach(function(o,i){if(i===0)return;var n=document.createElement('option');n.value=o.value;n.textContent=o.textContent;b.appendChild(n);});
    b.options[0].textContent='Any state';
  }
  b.value=st.f.st||'';
}

function initFilters(){
  var bar=document.createElement('div');
  bar.className='distbar';bar.id='distbar';
  bar.innerHTML='<label class="dl"><span>State</span><select id="stbar" aria-label="State"><option value="">Any state</option></select></label>'+
    '<label class="dl near"><span>Near (ZIP or city)</span><input id="near" type="search" placeholder="ZIP or city, e.g. 91364 or Austin, TX" autocomplete="off" aria-label="Near ZIP code or city"></label>'+
    '<label class="dl"><span>Within</span><select id="radius" aria-label="Distance radius"><option value="">Any distance</option><option value="25">25 miles</option><option value="50">50 miles</option><option value="100">100 miles</option><option value="250">250 miles</option><option value="500">500 miles</option></select></label>'+
    '<label class="dsort"><input type="checkbox" id="distsort"> Nearest first</label>'+
    '<button type="button" class="dclear" id="distclear">Clear location</button>'+
    '<div class="distnote" id="distnote" role="status" aria-live="polite"></div>';
  var controls=document.querySelector('.controls');
  controls.parentNode.insertBefore(bar,controls.nextSibling);
  syncStateBar();

  var near=$('#near');
  near.addEventListener('focus',function(){loadDistData().catch(function(){});},{once:true});
  near.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();applyLocation();}});
  near.addEventListener('search',function(){if(!near.value.trim())clearLocation(false);});
  var t=null;
  near.addEventListener('input',function(){
    clearTimeout(t);
    var v=near.value.trim();
    if(!v){clearLocation(false);return;}
    if(/^\d{5}$/.test(v)||/,/.test(v)) t=setTimeout(applyLocation,450);
  });
  near.addEventListener('change',function(){applyLocation();});
  $('#radius').addEventListener('change',function(e){
    d.radius=e.target.value;
    if(d.radius&&!d.origin&&near.value.trim()){applyLocation();return;}
    render();
  });
  $('#distsort').addEventListener('change',function(e){
    d.userSort=true;d.sort=e.target.checked;
    if(d.sort&&!d.origin&&near.value.trim()){applyLocation();return;}
    render();
  });
  $('#distclear').addEventListener('click',function(){clearLocation(true);d.radius='';$('#radius').value='';render();});
  $('#stbar').addEventListener('change',function(e){
    var v=e.target.value;
    st.f.st=v;
    var a=$('#f-st');if(a)a.value=v;
    render();
  });
  var a=$('#f-st');
  if(a) a.addEventListener('change',function(){syncStateBar();});
  var rs=$('#freset');
  if(rs) rs.addEventListener('click',function(){syncStateBar();});
  /* keep the bar's state in sync after tab switches / resets */
  var _r2=render;
  render=function(){_r2();syncStateBar();};
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',initFilters); else initFilters();

/* ---------------- Alumni map ---------------- */
var mapState={loaded:false,map:null,loading:null};
function loadScript(src){return new Promise(function(res,rej){var s=document.createElement('script');s.src=src;s.onload=res;s.onerror=function(){rej(new Error('load '+src));};document.head.appendChild(s);});}
function loadCss(href){var l=document.createElement('link');l.rel='stylesheet';l.href=href;document.head.appendChild(l);}
function levelLabel(a){return a.level==='D1'&&a.subdivision?'D1 '+a.subdivision:(a.level==='Pro'?(a.subdivision||'Pro'):a.level);}
function esc2(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
/* Pins closer than ~34px on screen are fanned out around their shared center, with a thin line back to the real spot. */
function spreadPins(map,markers){
  if(mapState.spreading) return;
  mapState.spreading=true;
  try{spreadPinsInner(map,markers);}finally{mapState.spreading=false;}
}
function spreadPinsInner(map,markers){
  (mapState.legs||[]).forEach(function(l){map.removeLayer(l);});
  mapState.legs=[];
  markers.forEach(function(m){m.setLatLng(m._amHome);});
  var pts=markers.map(function(m){return map.latLngToLayerPoint(m._amHome);});
  var used=markers.map(function(){return false;});
  var MIN=mapState.small?24:34;
  for(var i=0;i<markers.length;i++){
    if(used[i]) continue;
    var group=[i];used[i]=true;
    for(var gi=0;gi<group.length;gi++){
      for(var j=0;j<markers.length;j++){
        if(used[j]) continue;
        if(pts[group[gi]].distanceTo(pts[j])<MIN&&map.distance(markers[group[gi]]._amHome,markers[j]._amHome)<(mapState.small?260000:90000)){used[j]=true;group.push(j);}
      }
    }
    if(group.length<2) continue;
    var cx=0,cy=0;
    group.forEach(function(k){cx+=pts[k].x;cy+=pts[k].y;});
    cx/=group.length;cy/=group.length;
    var R=Math.max(mapState.small?18:26,group.length*MIN/(2*Math.PI)+6);
    group.forEach(function(k,n){
      var ang=-Math.PI/2+2*Math.PI*n/group.length;
      var np=window.L.point(cx+R*Math.cos(ang),cy+R*Math.sin(ang));
      var ll=map.layerPointToLatLng(np);
      markers[k].setLatLng(ll);
      var leg=window.L.polyline([markers[k]._amHome,ll],{color:'#FFD814',weight:1.5,opacity:.8,interactive:false}).addTo(map);
      mapState.legs.push(leg);
    });
  }
}
function buildMap(rows){
  var groups={},order=[];
  rows.forEach(function(a){
    if(typeof a.lat!=='number'||typeof a.lng!=='number') return;
    var k=a.current_team;
    if(!groups[k]){groups[k]={team:k,lat:a.lat,lng:a.lng,level:a.level,subdivision:a.subdivision,city:a.city_state,alums:[]};order.push(k);}
    groups[k].alums.push(a);
  });
  var el=document.getElementById('alummap');
  var map=window.L.map(el,{scrollWheelZoom:false,worldCopyJump:false});
  mapState.map=map;
  if(el.clientWidth<560){el.classList.add('am-sm');mapState.small=true;}
  window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'}).addTo(map);
  var bounds=[],markersAll=[];
  order.forEach(function(k){
    var g=groups[k],pro=g.level==='Pro';
    var icon=window.L.divIcon({className:'ampin'+(pro?' pro':''),html:'<span>'+g.alums.length+'</span>',iconSize:[30,30],iconAnchor:[15,15],popupAnchor:[0,-16]});
    var html='<div class="ampop"><div class="amt">'+esc2(g.team)+'</div><div class="aml">'+esc2(levelLabel(g))+(g.city?' &middot; '+esc2(g.city):'')+'</div><ul>'+
      g.alums.map(function(a){return '<li><b>'+esc2(a.name)+'</b> <span>'+esc2(a.position)+'</span></li>';}).join('')+'</ul></div>';
    var mk=window.L.marker([g.lat,g.lng],{icon:icon,title:g.team,alt:g.team,keyboard:true}).addTo(map).bindPopup(html,{maxWidth:280});
    markersAll.push(mk);mk._amHome=window.L.latLng(g.lat,g.lng);
    bounds.push([g.lat,g.lng]);
  });
  if(bounds.length) map.fitBounds(bounds,{padding:[30,30]});
  mapState.markers=markersAll;
  spreadPins(map,markersAll);
  map.on('zoomend',function(){spreadPins(map,markersAll);});
  map.on('moveend',function(){if(!mapState.spreading&&!map._popup) spreadPins(map,markersAll);});
  var nAlum=rows.length;
  var sum=document.getElementById('amsummary');
  if(sum){
    var c={fbs:0,fcs:0,d3:0,pro:0};
    rows.forEach(function(a){if(a.level==='Pro')c.pro++;else if(a.level==='D3')c.d3++;else if(a.subdivision==='FBS')c.fbs++;else if(a.subdivision==='FCS')c.fcs++;});
    sum.innerHTML='<b>'+nAlum+'</b> alums at <b>'+order.length+'</b> schools and teams &middot; '+c.fbs+' FBS &middot; '+c.fcs+' FCS &middot; '+c.d3+' D3 &middot; '+c.pro+' pro';
  }
  var lst=document.getElementById('amlist');
  if(lst){
    lst.innerHTML=order.map(function(k,i){var g=groups[k];return '<li><button type="button" data-ampin="'+i+'"><b>'+esc2(g.team)+'</b><span>'+g.alums.map(function(a){return esc2(a.name)+' ('+esc2(a.position)+')';}).join(', ')+'</span></button></li>';}).join('');
    var markers=[];map.eachLayer(function(l){if(l instanceof window.L.Marker)markers.push(l);});
    lst.querySelectorAll('[data-ampin]').forEach(function(b){b.addEventListener('click',function(){var m=markers[Number(b.dataset.ampin)];if(m){map.setView(m.getLatLng(),Math.max(map.getZoom(),6));m.openPopup();}});});
  }
}
function openMap(){
  if(mapState.loaded){setTimeout(function(){if(mapState.map)mapState.map.invalidateSize();},50);return;}
  if(mapState.loading) return;
  var status=document.getElementById('amstatus');
  if(status) status.textContent='Loading map\u2026';
  mapState.loading=Promise.all([
    window.L?Promise.resolve():(loadCss('vendor/leaflet/leaflet.css'),loadScript('vendor/leaflet/leaflet.js')),
    fetch('alumni_map.json').then(function(r){if(!r.ok)throw new Error('alumni_map '+r.status);return r.json();})
  ]).then(function(res){
    buildMap(res[1]);mapState.loaded=true;
    if(status) status.textContent='';
    setTimeout(function(){if(mapState.map)mapState.map.invalidateSize();},50);
  }).catch(function(e){mapState.loading=null;if(status) status.textContent='The alumni map could not load. Please try again later.';});
}
function initMapTab(){
  var btn=document.querySelector('[data-am]'),panel=document.getElementById('alummapsec');
  if(!btn||!panel) return;
  function hide(){btn.setAttribute('aria-selected','false');panel.hidden=true;}
  btn.addEventListener('click',function(){
    document.querySelectorAll('[data-tab],[data-cal],[data-xg],[data-cm]').forEach(function(t){t.setAttribute('aria-selected','false');});
    ['reccal','xguide','camps'].forEach(function(i){var e=document.getElementById(i);if(e)e.hidden=true;});
    btn.setAttribute('aria-selected','true');panel.hidden=false;
    document.body.classList.add('calmode');
    openMap();
  });
  document.querySelectorAll('[data-tab],[data-cal],[data-xg],[data-cm]').forEach(function(b){b.addEventListener('click',hide);});
  if(location.hash==='#alumni-map') btn.click();
}
if(document.readyState==='complete') initMapTab(); else window.addEventListener('load',initMapTab);
})();
