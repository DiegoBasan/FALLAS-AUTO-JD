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
    cuenta:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'
  };
  var ITEMS = [
    ['inicio','Inicio','/','var(--ink)'],
    ['kasalis','Kasalis','/buscador-kasalis/','#FF7F66'],
    ['mrb','MRB','/mrb/','#E5484D'],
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
    bar.innerHTML = '<a class="jlogo" href="/" aria-label="Inicio"><img src="/shared/jabil-blanco.png" alt="Jabil"></a>'+
      '<span class="jtit">'+tit+'</span><nav class="jnav" aria-label="Secciones">'+
      TABS.map(function(t){ var k = t[0]===on; return '<a href="'+t[2]+'"'+(k?' class="on" aria-current="page"':'')+'>'+t[1]+'</a>'; }).join('')+
      '</nav><div class="jact"></div>';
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
    if(document.documentElement.classList.contains('modo-test')){ barraTest(); return; }
    if(document.body.hasAttribute('data-nonav') || document.querySelector('.gnav')) return;
    var on = activo(), nav = document.createElement('nav');
    nav.className = 'gnav'; nav.setAttribute('aria-label','Secciones');
    nav.innerHTML = ITEMS.map(function(it){
      return '<a href="'+it[2]+'" data-k="'+it[0]+'" style="--c:'+it[3]+'"'+(it[0]===on?' class="on" aria-current="page"':'')+'>'+
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+I[it[0]]+'</svg><span>'+it[1]+'</span></a>';
    }).join('');
    // tocar la sección en la que ya estás = regresar a su inicio (como en las apps)
    nav.addEventListener('click', function(e){
      var a = e.target.closest('a'); if(!a) return;
      if(a.classList.contains('on') && a.pathname === location.pathname){ e.preventDefault(); if(location.hash){ location.hash=''; } window.scrollTo({top:0, behavior:'smooth'}); }
    });
    document.body.appendChild(nav);
  }
  // una página puede marcar otra pestaña después de cargar (p. ej. una instrucción de Línea)
  window.JDNav = { set: function(k){ document.documentElement.dataset.tab = k; document.querySelectorAll('.gnav a').forEach(function(a){ var on = a.dataset.k === k; a.classList.toggle('on', on); if(on) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); }); } };
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})();
