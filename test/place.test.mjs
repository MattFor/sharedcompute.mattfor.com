// node --test test/place.test.mjs   Checks the ranking of the page against known answers of `shared-compute where`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JOBS, place, printed, verdict } from '../site/place.js';

const job = (id) => JOBS.find((one) => one.id === id);
const order = (id, now) => place(job(id), now).map((p) => (p.out ? `(${p.node})` : `${p.node} ${p.score.toFixed(1)}`));

test('machines rank by free CPUs, and a machine in use or on battery gets less', () => {
    assert.deepEqual(order('build'), ['desktop 12.9', 'server 7.4', 'laptop 2.8', '(phone)']);
    assert.deepEqual(order('build', { seat: 'desktop' }), ['server 7.4', 'desktop 6.9', 'laptop 2.8', '(phone)']);
    assert.deepEqual(order('build', { seat: 'desktop', battery: true, off: ['server'] }), [
        'desktop 6.9',
        'laptop -5.2',
        '(server)',
        '(phone)'
    ]);
});

test('a job goes only where its needs are, or to the machine that it names', () => {
    const windows = place(job('windows'));
    assert.deepEqual(
        windows.map((p) => p.out),
        [false, true, true, true]
    );
    assert.equal(printed(job('windows'), windows[0])[0], 'running on desktop via vm/windows/11 (score 12.9)');
    assert.equal(place(job('phone'))[0].node, 'phone');
    assert.equal(verdict(place(job('disk'), { off: ['server'] })), 'No machine takes a job with these needs now.');
});

test('the page without its script shows the first job as the script does', () => {
    const page = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8').replace(/<[^>]+>/g, '');
    const ranked = place(JOBS[0], { seat: 'laptop' });
    for (const line of [`shared-compute run ${JOBS[0].args}`, ...printed(JOBS[0], ranked[0]), verdict(ranked)])
        assert.ok(page.includes(line), line);
    for (const note of ranked.flatMap((p) => p.notes)) assert.ok(page.includes(note), note);
});
