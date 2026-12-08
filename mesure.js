// Opt-in integration point: aggregate these events only after enabling an approved receiver.
function signalVisit(action) {
  window.dispatchEvent(new CustomEvent('portfolio:mesure', {
    detail: { action, page: 'portfolio', langue: document.documentElement.lang }
  }));
}
window.addEventListener('pageshow', () => signalVisit('visite'));
document.addEventListener('click', event => {
  const link = event.target.closest('a[href]');
  if (!link) return;
  if (link.hostname === 'www.malt.fr') signalVisit('clic_malt');
  if (link.protocol === 'mailto:') signalVisit('clic_email');
});
