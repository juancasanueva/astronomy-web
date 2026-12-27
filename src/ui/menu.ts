/** Shows in the menu where on this page the visitor is. */
export function markMenu(id: string) {
  for (const a of document.querySelectorAll('.menu li a')) {
    if (a.getAttribute('href') === `#${id}`) a.setAttribute('aria-current', 'location');
    else a.removeAttribute('aria-current');
  }
}
