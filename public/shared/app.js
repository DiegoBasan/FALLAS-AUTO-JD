/* Comportamiento de app (iPhone "Agregar a inicio" / Android "Instalar"):
   - barra de pestañas flotante estilo iOS 26 (cápsula de vidrio casi de lado a lado) igual en todas las secciones
   - service worker único (/sw.js) para que abra rápido y funcione sin señal
   - marca <html class="standalone"> cuando corre como app instalada
   Uso: <script src="/shared/app.js" defer></script>. Una página sin menú pone <body data-nonav>. */
(function(){
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  if(standalone) document.documentElement.classList.add('standalone');
  if(/iPhone|iPad|iPod/.test(navigator.userAgent)) document.documentElement.classList.add('ios');
  // sin zoom (pellizcar o doble toque), como en una app nativa. iOS ignora user-scalable=no, por eso también aquí.
  ['gesturestart','gesturechange','gestureend'].forEach(function(ev){ document.addEventListener(ev, function(e){ e.preventDefault(); }, {passive:false}); });
  document.addEventListener('touchmove', function(e){ if(e.touches && e.touches.length > 1) e.preventDefault(); }, {passive:false});
  // el doble toque ya no hace zoom por touch-action: manipulation (ui.css)

  if('serviceWorker' in navigator){
    addEventListener('load', function(){ navigator.serviceWorker.register('/sw.js', {scope:'/'}).catch(function(){}); });
    // al regresar la señal: bajar lo que haya cambiado o falte
    addEventListener('online', function(){ navigator.serviceWorker.ready.then(function(r){ r.active && r.active.postMessage('refrescar'); }); });
  }

  var I = {
    inicio:'<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
    kasalis:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
    mrb:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    cuenta:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    inv:'<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>'
  };
  /* versión de la app (la misma que CACHE en sw.js): se ve en una esquina para saber qué se está usando */
  var VERSION = 'v37';
  var ITEMS = [
    ['inicio','Inicio','/','var(--ink)'],
    ['kasalis','Kasalis','/buscador-kasalis/','#FF7F66'],
    ['mrb','MRB','/mrb/','#E5484D'],
    ['inv','Inventario','/inventario/','#0E8C7A'],
    ['cuenta','Cuenta','/cuenta/','var(--accent)']
  ];
  function activo(){
    var p = location.pathname, fijo = document.documentElement.dataset.tab;
    if(fijo) return fijo;
    if(p.indexOf('/buscador-kasalis')===0) return 'kasalis';
    if(p.indexOf('/mrb')===0) return 'mrb';
    if(p.indexOf('/fallas-linea')===0) return 'linea';
    if(p.indexOf('/inventario')===0) return 'inventario';
    if(p.indexOf('/mantenimiento')===0) return 'mant';
    if(p.indexOf('/cuenta')===0 || p.indexOf('/admin')===0) return 'cuenta';
    return 'inicio';
  }
  /* modo Test: barra superior azul Jabil con el logo a la izquierda, secciones al centro y, a la derecha,
     lo que la página marque con data-bar (modo oscuro, configuración…). Reemplaza la barra de abajo. */
  var TABS = [
    ['inicio','Inicio','/'], ['kasalis','Kasalis','/buscador-kasalis/'], ['linea','Fallas de línea','/fallas-linea/'],
    ['inventario','Inventario','/inventario/'], ['mrb','MRB','/mrb/'], ['mant','Mantenimientos','/mantenimiento/'], ['cuenta','Cuenta','/cuenta/']
  ];
  function barraTest(){
    var on = activo(), bar = document.createElement('header'); bar.className = 'jbar';
    var tit = (document.title || '').split(' · ')[0];
    bar.innerHTML = '<a class="jlogo" href="/" aria-label="Inicio"><img src="data:image/png;base64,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" alt="Jabil"></a>'+
      '<span class="jtit">'+tit+'</span><div class="jact"></div>';
    document.body.insertBefore(bar, document.body.firstChild);
    // lo que la página marca con data-bar se mueve a la barra (botones de arriba)
    document.querySelectorAll('[data-bar]').forEach(function(el){ bar.querySelector('.jact').appendChild(el); });
    // si la página no tiene botón de modo oscuro, la barra pone uno
    if(!bar.querySelector('[data-theme-toggle]')){
      var b = document.createElement('button'); b.type = 'button'; b.className = 'round'; b.setAttribute('data-theme-toggle', '');
      bar.querySelector('.jact').appendChild(b); if(window.JDTheme) window.JDTheme.paint();
    }
  }
  function montar(){
    barraTest(); version();   // la barra arriba; el menú flotante sigue abajo
    if(document.body.hasAttribute('data-nonav') || document.querySelector('.gnav')) return;
    var on = activo(), nav = document.createElement('nav');
    nav.className = 'gnav'; nav.setAttribute('aria-label','Secciones');
    nav.innerHTML = ITEMS.map(function(it){
      return '<a href="'+it[2]+'" data-k="'+it[0]+'" style="--c:'+it[3]+'"'+(it[0]===on?' class="on" aria-current="page"':'')+'>'+
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+I[it[0]]+'</svg><span>'+it[1]+'</span></a>';
    }).join('');
    // tocar la sección en la que ya estás = regresar a su inicio (como en las apps)
    // al tocar (antes de soltar) se precarga la sección: al soltar ya está lista
    nav.addEventListener('pointerdown', function(e){ var a = e.target.closest('a'); if(a && !a.classList.contains('on')) fetch(a.href, {credentials:'same-origin'}).catch(function(){}); }, {passive:true});
    nav.addEventListener('click', function(e){
      var a = e.target.closest('a'); if(!a) return;
      if(a.classList.contains('on') && a.pathname === location.pathname){ e.preventDefault(); if(location.hash){ location.hash=''; } window.scrollTo({top:0, behavior:'smooth'}); }
    });
    document.body.appendChild(nav);
  }
  function version(){ if(document.querySelector('.jver')) return; var v = document.createElement('div'); v.className = 'jver'; v.textContent = VERSION; document.body.appendChild(v); }
  // una página puede marcar otra pestaña después de cargar (p. ej. una instrucción de Línea)
  window.JDNav = { set: function(k){ document.documentElement.dataset.tab = k; document.querySelectorAll('.gnav a').forEach(function(a){ var on = a.dataset.k === k; a.classList.toggle('on', on); if(on) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); }); } };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})();
