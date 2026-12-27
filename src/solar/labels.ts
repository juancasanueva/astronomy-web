import type { Mark } from './system';
import { familyOf, IDS, WORLDS, type WorldId } from './worlds';

/** Names floating beside the worlds. Clicking one flies there. */
export class Labels {
  private readonly tags = new Map<WorldId, HTMLButtonElement>();
  private readonly widths = new Map<WorldId, number>();

  constructor(box: HTMLElement, go: (id: WorldId) => void) {
    for (const id of IDS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.tabIndex = -1; // the list of worlds serves the keyboard
      b.className = WORLDS[id].parent === 'sun' || id === 'sun' ? 'mark' : 'mark mark--moon';
      b.textContent = WORLDS[id].name.replace('The ', '');
      b.dataset.id = id;
      b.addEventListener('click', () => go(id));
      box.append(b);
      this.tags.set(id, b);
    }
  }

  /** Lights a name up for a moment. */
  flash(id: WorldId) {
    this.tags.get(id)!.animate([{ color: 'var(--sodium)' }, { color: 'var(--sodium)', offset: 0.3 }, {}], { duration: 900 });
  }

  update(marks: readonly Mark[], focus: WorldId, quiet: boolean, words?: DOMRect) {
    const family = familyOf(focus);
    const taken: [number, number, number, number][] = words ? [[words.left - 12, words.top - 8, words.right, words.bottom + 8]] : [];
    const important = (m: Mark) => (m.id === focus ? 0 : WORLDS[m.id].parent === 'sun' || m.id === 'sun' ? 1 : 2);
    for (const m of [...marks].sort((a, b) => important(a) - important(b) || WORLDS[b.id].radius - WORLDS[a.id].radius)) {
      const tag = this.tags.get(m.id)!;
      const moon = important(m) === 2;
      let on = !quiet && m.shown && m.size < (m.id === focus ? 16 : 60) && m.x > 8 && m.x < innerWidth - 40 && m.y > 60 && m.y < innerHeight - 40;
      if (on && moon) {
        const host = marks.find((k) => k.id === WORLDS[m.id].parent)!;
        on = familyOf(m.id) === family && Math.hypot(m.x - host.x, m.y - host.y) > host.size + 22;
      }
      if (on) on = !marks.some((k) => k.distance < m.distance && k.shown && k.size > 6 && Math.hypot(k.x - m.x, k.y - m.y) < k.size * 0.97);
      const x = m.x + m.size + 9;
      if (on) {
        if (!this.widths.has(m.id)) this.widths.set(m.id, tag.offsetWidth);
        const w = this.widths.get(m.id)!;
        const box: [number, number, number, number] = [x - 6, m.y - 12, x + w + 4, m.y + 12];
        on = !taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1]);
        if (on) taken.push(box);
      }
      tag.classList.toggle('on', on);
      if (on) tag.style.transform = `translate(${x.toFixed(1)}px, ${m.y.toFixed(1)}px)`;
    }
  }
}
