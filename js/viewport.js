/* Altura real da área visível (visualizadores com barra no topo medem 100dvh maior que o visível) */
(() => {
  const setAppHeight = () => {
    const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    document.documentElement.style.setProperty('--app-h', Math.round(h) + 'px');
    fitFrame();
  };

  /* Encaixa o quadro do dispositivo (390×844, 1024×768 ou 1080×1920) na janela, mantendo a proporção */
  const fitFrame = () => {
    const frame = document.querySelector('.device-frame');
    if (!frame) return;
    const clip = parseFloat(document.documentElement.style.getPropertyValue('--clip')) || 0;
    const vw = window.innerWidth;
    const vh = (window.visualViewport ? window.visualViewport.height : window.innerHeight) - clip;
    const fit = Math.min(vw / frame.offsetWidth, vh / frame.offsetHeight);
    frame.style.setProperty('--dev-fit', fit > 0 ? fit.toFixed(4) : 1);
  };
  window.fitDeviceFrame = fitFrame;
  setAppHeight();
  window.addEventListener('resize', setAppHeight);
  window.addEventListener('orientationchange', setAppHeight);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', setAppHeight);

  /* Quando a página roda dentro de um quadro (ex.: visualizador de artefato) que é mais alto
     que a área visível, a base fica cortada. Mede o corte (ou usa uma reserva no celular). */
  let ioClip = 0;
  const applyClip = () => {
    let inFrame = false;
    try { inFrame = window.self !== window.top; } catch (e) { inFrame = true; }
    const phone = window.matchMedia('(pointer: coarse)').matches && Math.min(window.innerWidth, window.innerHeight) <= 600;
    const clip = ioClip > 4 ? ioClip : (inFrame && phone ? 88 : 0);
    document.documentElement.style.setProperty('--clip', clip + 'px');
    fitFrame();
  };
  applyClip();
  if ('IntersectionObserver' in window) {
    const steps = []; for (let i = 0; i <= 100; i++) steps.push(i / 100);
    new IntersectionObserver(entries => {
      const e = entries[entries.length - 1];
      const c = e.isIntersecting ? Math.round(e.boundingClientRect.bottom - e.intersectionRect.bottom) : 0;
      ioClip = (c > 0 && c < window.innerHeight * 0.3) ? c : 0;
      applyClip();
    }, { threshold: steps }).observe(document.body);
  }
})();
