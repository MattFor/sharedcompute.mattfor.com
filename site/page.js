import { MACHINES, kept, verdict } from './place.js';
import { TRIP, mesh } from './sim.js';

const SPEED = 28; // px that time moves up in a second
const form = document.getElementById('try');
const flow = document.getElementById('flow');
const log = document.getElementById('log');
const say = document.getElementById('say');
const pause = document.getElementById('pause');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lane = Object.fromEntries(MACHINES.map((m, at) => [m.name, at]));
const make = (tag, className = '', text = '') =>
    Object.assign(document.createElement(tag), { className, textContent: text });
const ease = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2);

const sim = mesh();
const stream = make('div', 'stream');
const heads = MACHINES.map((m) => ({
    ...m,
    head: document.querySelector(`.machine.${m.name}`),
    cells: [...document.querySelectorAll(`.machine.${m.name} .cpus i`)],
    card: document.querySelector(`.score.${m.name}`),
    power: document.querySelector(`.machine.${m.name} button`),
    score: 0,
    goal: 0
}));
let drawn = []; // what is on the stream: { el, one, type }
let blocks = new Map(); // the log: block of the simulation -> its element
let ranking = null;

/** Puts what is new on the stream and moves the rest. */
function draw(seconds) {
    for (const one of sim.arrows.splice(0)) {
        const [a, b] = [lane[one.from], lane[one.to]];
        const el = make('p', `wire ${one.from} ${b < a ? 'left' : ''}`);
        el.append(make('span', '', one.text));
        el.style.cssText = `left:${(Math.min(a, b) + 0.5) * 25}%;width:${Math.abs(a - b) * 25}%;top:${one.at * SPEED}px`;
        drawn.push({ el, one, type: 'arrow' });
        stream.append(el);
    }
    for (const one of sim.bars.splice(0)) {
        const el = make('p', `bar ${one.node}`);
        el.append(make('span', '', one.text));
        el.style.cssText = `left:calc(${(lane[one.node] + 0.5) * 25}% + ${one.slot * 16}px);top:${one.at * SPEED}px`;
        drawn.push({ el, one, type: 'bar' });
        stream.append(el);
    }

    const height = flow.clientHeight;
    const oldest = sim.time - height / SPEED - 1;
    drawn = drawn.filter(({ el, one, type }) => {
        if (type === 'bar') {
            if (one.end !== null && one.end < oldest) return el.remove();
            if (!one.done) el.style.height = `${((one.end ?? sim.time) - one.at) * SPEED}px`;
            one.done = one.end !== null;
            if (one.lost && !el.matches('.lost')) {
                el.classList.add('lost');
                el.firstElementChild.textContent += ' lost';
            }
        } else {
            if (one.at < oldest) return el.remove();
            const way = ease(Math.min(1, (sim.time - one.at) / TRIP));
            // A label can be longer than its arrow
            const rest = `calc(${100 * (1 - way)}% - ${6 * way}rem)`;
            if (!one.done)
                el.style.clipPath = `inset(-3rem ${el.matches('.left') ? `-6rem -1rem ${rest}` : `${rest} -1rem -6rem`})`;
            one.done = way === 1;
        }
        return true;
    });
    stream.style.transform = `translateY(${height - 28 - sim.time * SPEED}px)`;

    if (sim.last !== ranking) rank();
    const { seat, off, loads } = sim.state();
    for (const m of heads) {
        const free = seat === m.name ? kept(m.cpus) : 0;
        const load = Math.round(loads[m.name]);
        m.head.classList.toggle('off', off.includes(m.name));
        m.cells.forEach((cell, at) => {
            const name = at < load ? 'busy' : at >= m.cpus - free ? 'kept' : '';
            if (cell.className !== name) cell.className = name;
        });
        m.score += (m.goal - m.score) * Math.min(1, seconds * 7);
        const text = m.out ? 'out' : m.score.toFixed(1);
        const number = m.card.firstElementChild;
        if (number.textContent !== text) number.textContent = text;
    }
    // An empty value cannot be set on the group itself
    if (form.elements.seat.value !== seat) for (const one of form.elements.seat) one.checked = one.value === seat;

    write();
}

/** The four scores of the newest job */
function rank() {
    const first = !ranking;
    ranking = sim.last;
    for (const m of heads) {
        const pick = ranking.ranked.find((one) => one.node === m.name);
        Object.assign(m, { goal: pick.score, out: pick.out });
        if (first) m.score = pick.score;
        m.card.classList.toggle('out', pick.out);
        m.card.classList.toggle('best', pick === ranking.ranked[0] && !pick.out);
        const notes = pick.notes.map((note) => line(note));
        m.card.replaceChildren(m.card.firstElementChild, ...notes);
        if (!calm && !first)
            for (const note of notes) note.animate({ opacity: [0, 1] }, { duration: 350, easing: 'ease-out' });
    }
    // A screen reader hears the answer to the visitor, not the whole simulation
    say.ariaLive = ranking.mine ? 'polite' : 'off';
    say.textContent = verdict(ranking.ranked);
}

/** One block of the log for each command, the newest at the bottom */
function write() {
    const shown = sim.log.slice(-4);
    let grown = 0;
    for (const block of shown) {
        let el = blocks.get(block);
        if (!el) {
            el = make('span', `command ${block.from}`);
            blocks.set(block, el);
            log.append(el);
        }
        if (el.childElementCount === block.lines.length) continue;
        const before = log.scrollHeight;
        for (const text of block.lines.slice(el.childElementCount))
            el.append(line(text, !el.childElementCount && block.from));
        grown += log.scrollHeight - before;
    }
    for (const [block, el] of blocks)
        if (!shown.includes(block)) {
            blocks.delete(block);
            el.remove();
        }
    log.scrollTop = log.scrollHeight;
    if (grown > 0 && !calm)
        for (const el of blocks.values())
            el.animate(
                { transform: [`translateY(${grown}px)`, 'none'] },
                { duration: 450, easing: 'cubic-bezier(.2,.8,.2,1)' }
            );
}

function line(text, host) {
    const row = make('span');
    if (host) row.append(make('b', host, `${host}$ `));
    // Options and names stay whole at the end of a line
    for (const word of text.split(/(?<= )/))
        row.append(/[-+]/.test(word) && word.length < 25 ? make('i', '', word) : word);
    return row;
}

let running = !calm;
let seen = true;
let last = 0;
let frame = 0;
function tick(time) {
    const seconds = Math.min(0.1, (time - last) / 1000);
    last = time;
    sim.step(seconds);
    draw(seconds);
    frame = requestAnimationFrame(tick);
}
/** Runs only while somebody can see it */
function drive() {
    pause.textContent = running ? 'Pause' : 'Run';
    cancelAnimationFrame(frame);
    if (!running || !seen || document.hidden) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
}

for (const { name, power } of heads)
    power.addEventListener('click', () => {
        const on = sim.now.off.includes(name);
        sim[on ? 'start' : 'kill'](name);
        power.ariaPressed = `${on}`;
        if (name === 'laptop') for (const button of form.querySelectorAll('[data-job]')) button.disabled = !on;
        running = true;
        drive();
        draw(0);
    });
form.addEventListener('click', ({ target }) => {
    const job = target.closest('[data-job]')?.dataset.job;
    if (job) {
        sim.send(job);
        running = true;
        drive();
    }
});
form.addEventListener('change', ({ target }) => {
    if (target.name === 'seat') sim.wander = false;
    sim.now.seat = form.elements.seat.value;
    sim.now.battery = form.elements.battery.checked;
    draw(0);
});
pause.addEventListener('click', () => {
    running = !running;
    drive();
});
document.addEventListener('visibilitychange', drive);
new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    drive();
}).observe(document.querySelector('.diagram'));

// The page opens in the middle of the work, not with an empty diagram
for (let at = 0; at < 20 * 30; at++) sim.step(1 / 30);
for (const old of [...flow.children]) old.remove();
log.replaceChildren();
flow.append(stream);
draw(1);
drive();

// The arrows further down draw themselves when they come into view
if (!calm) {
    const enter = new IntersectionObserver(
        (entries) => {
            for (const { target, isIntersecting } of entries) {
                if (!isIntersecting) continue;
                enter.unobserve(target);
                [...target.children].forEach((el, at) => {
                    const [from, to] = [
                        el.matches('.left') ? 'inset(-3rem -1rem -1rem 100%)' : 'inset(-3rem 100% -1rem -1rem)',
                        'inset(-3rem -1rem -1rem -1rem)'
                    ];
                    el.animate(
                        el.matches('.wire')
                            ? { clipPath: [from, to] }
                            : { opacity: [0, 1], transform: ['translateY(-0.5rem)', 'none'] },
                        {
                            duration: el.matches('.wire') ? 800 : 450,
                            delay: at * 420,
                            easing: 'cubic-bezier(.45,0,.2,1)',
                            fill: 'backwards'
                        }
                    );
                });
                target.classList.remove('waits');
            }
        },
        { rootMargin: '0px 0px -22% 0px' }
    );
    for (const wires of document.querySelectorAll('.wires:not(#trip)'))
        if (wires.getBoundingClientRect().top > innerHeight) {
            wires.classList.add('waits');
            enter.observe(wires);
        }
}

// The table of rights prints the command that makes each change
const rights = document.getElementById('rights');
rights?.addEventListener('change', ({ target }) => {
    const boxes = [...target.closest('tr').querySelectorAll('input')];
    const list = (on) => boxes.filter(on).map((box) => box.name);
    const now = list((box) => box.checked);
    // The command puts a new right at the end of the list
    const after = target.checked ? [...now.filter((name) => name !== target.name), target.name] : now;
    const before = target.checked
        ? now.filter((name) => name !== target.name)
        : list((box) => box.checked || box === target);
    const peer = target.closest('tr').className;
    const words = (names) => names.join(',') || 'nothing';
    document
        .getElementById('granted')
        .replaceChildren(
            line(`shared-compute peer allow ${peer} ${target.checked ? '+' : '-'}${target.name}`, 'desktop'),
            line(`${peer} may do here: ${words(before)} before, ${words(after)} now`)
        );
});

// The version and the downloads: share/stats.sh writes them on the server. Without them, the numbers in the page stay
fetch('/stats.json')
    .then((answer) => answer.json())
    .then(({ version, downloads }) => {
        document.getElementById('version').textContent = version;
        document.getElementById('count').textContent = downloads.toLocaleString('en');
    })
    .catch(() => {});

for (const button of document.querySelectorAll('[data-copy]'))
    button.addEventListener('click', async () => {
        await navigator.clipboard.writeText(document.getElementById(button.dataset.copy).textContent.trim());
        button.textContent = 'Copied';
        setTimeout(() => (button.textContent = 'Copy'), 1500);
    });
