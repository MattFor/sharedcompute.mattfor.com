// node --test test/sim.test.mjs   Runs half an hour of the mesh and checks that it goes on and stays readable.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MACHINES } from '../site/place.js';
import { GAP, mesh } from '../site/sim.js';

const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

for (const seed of [3, 7, 11, 42, 99])
    test(`the mesh goes on, and no arrow or slot gets in the way of another (${seed})`, () => {
        const sim = mesh(seeded(seed));
        for (let at = 0; at < 30 * 60 * 30; at++) {
            sim.step(1 / 30);
            if (at === 9000) sim.kill('server');
            if (at === 18000) sim.start('server');
            const { busy, loads } = sim.state();
            for (const m of MACHINES)
                assert.ok(busy[m.name] <= m.slots && loads[m.name] <= m.cpus && loads[m.name] >= 0);
        }
        const starts = sim.arrows.map((one) => one.at);
        assert.ok(starts.length > 400, `${starts.length} arrows`);
        starts.slice(1).forEach((at, n) => assert.ok(at - starts[n] >= GAP - 1e-9));
        for (const bar of sim.bars)
            assert.ok(
                !starts.some((at) => at > bar.at + 1e-9 && at < bar.at + 1.8),
                'an arrow covers the name of a job'
            );
        assert.ok(sim.time - starts.at(-1) < 15, 'it stopped');
        assert.ok(
            sim.arrows
                .filter((one) => one.at > 301 && one.at < 599)
                .every((one) => ![one.from, one.to].includes('server'))
        );
        assert.ok(new Set(sim.bars.map((bar) => bar.node)).size >= 3, 'jobs run on too few machines');
        for (const bar of sim.bars)
            for (const other of sim.bars)
                if (bar !== other && bar.node === other.node && bar.slot === other.slot && bar.at <= other.at)
                    assert.ok(bar.end !== null && bar.end <= other.at, 'two jobs in one slot');
        assert.ok(sim.log.length <= 6);
    });

test('a power cut ends the jobs of a machine, and their agents send them again', () => {
    let failed = 0;
    for (const seed of [3, 7, 11, 42, 99]) {
        const sim = mesh(seeded(seed));
        const text = new Set();
        for (let at = 0; at < 30 * 300; at++) {
            sim.step(1 / 30);
            if (at % 1800 === 600) sim.kill('desktop');
            if (at % 1800 === 1200) sim.start('desktop');
            for (const block of sim.log) for (const line of block.lines) text.add(line);
            const { off, loads, busy } = sim.state();
            if (off.length) assert.equal(loads.desktop, 0);
            if (at % 1800 === 1000) assert.equal(busy.desktop, 0);
        }
        if (text.has('shared-compute: job failed: lost desktop for 60 s')) failed++;
        assert.ok(sim.time - sim.arrows.at(-1).at < 15, 'it stopped');
    }
    assert.ok(failed >= 3, `only ${failed} runs lost a job`);
});

test('nothing stops for good when every machine loses its power', () => {
    const sim = mesh(seeded(4));
    const names = MACHINES.map((m) => m.name);
    for (let at = 0; at < 300; at++) sim.step(1 / 30);
    names.forEach(sim.kill);
    for (let at = 0; at < 900; at++) sim.step(1 / 30);
    const arrows = sim.arrows.length;
    names.forEach(sim.start);
    for (let at = 0; at < 900; at++) sim.step(1 / 30);
    assert.ok(sim.arrows.length > arrows);
});

test('a job of the visitor goes next, from the laptop, and gets an answer when no machine fits', () => {
    const sim = mesh(seeded(3));
    for (let at = 0; at < 300; at++) sim.step(1 / 30);
    sim.kill('server');
    sim.send('disk');
    for (let at = 0; at < 90 && !sim.last?.mine; at++) sim.step(1 / 30);
    assert.ok(sim.last.mine && sim.last.ranked[0].out);
    assert.match(sim.log.at(-1).lines[0], /--disk 200G/);
});
